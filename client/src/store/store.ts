import { create } from 'zustand';
import type { OperationalState, StatePatch, Role } from '@statesync/shared';
import { seedState, diff, newId } from '@statesync/shared';
import { db } from '../vault/db';

export type SyncStatus =
    | 'BOOTING' | 'HYDRATING' | 'ONLINE_SYNCED' | 'OFFLINE_QUEUED'
    | 'RECONNECTING' | 'FLUSHING_OUTBOX' | 'CONFLICT_BLOCKED';

export interface Runtime {
    syncStatus: SyncStatus;
    version: number;
    lastAckedVersion: number;
    lastWriter: { deviceId: string; deviceName: string; at: number } | null;
    peers: { deviceId: string; deviceName: string; lastSeenAt: number }[];
    role: Role;
    deviceId: string;
    deviceName: string;
    tabId: string;
    sessionId: string;
    hydrated: boolean;
    outboxDepth: number;
    lastError: string | null;
    log: string[];
}

interface Store {
    operational: OperationalState;
    runtime: Runtime;
    applyLocal: (mutator: (s: OperationalState) => void, scope?: 'shared' | 'local') => void;
    applyRemote: (updater: OperationalState | ((s: OperationalState) => void)) => void;
}

const flags = { suppressing: 0 };
let lastScope: 'shared' | 'local' = 'shared';

export const useStore = create<Store>((set) => ({
    operational: seedState(),
    runtime: {
        syncStatus: 'BOOTING', version: 0, lastAckedVersion: 0, lastWriter: null, peers: [],
        role: 'viewer', deviceId: '', deviceName: '', tabId: crypto.randomUUID().slice(0, 8),
        sessionId: '', hydrated: false, outboxDepth: 0, lastError: null, log: [],
    },
    applyLocal: (mutator, scope = 'shared') => {
        lastScope = scope;
        set((s) => {
            const next = structuredClone(s.operational);
            mutator(next);
            return { operational: next };
        });
    },
    applyRemote: (updater) => {
        flags.suppressing++;
        set((s) => {
            const next = typeof updater === 'function'
                ? (() => { const c = structuredClone(s.operational); (updater as any)(c); return c; })()
                : updater;
            return { operational: next };
        });
    },
}));

export function updateRuntime(partial: Partial<Runtime>) {
    useStore.setState((s) => ({ runtime: { ...s.runtime, ...partial } }));
}

let prev = useStore.getState().operational;
let clientSeq = 0;

useStore.subscribe((state) => {
    if (state.operational === prev) return;
    if (flags.suppressing > 0) { flags.suppressing--; prev = state.operational; return; }
    const ops = diff(prev, state.operational);
    prev = state.operational;
    if (ops.length === 0) return;
    const rt = state.runtime;
    if (!rt.sessionId) return;

    clientSeq += 1;
    const patch: StatePatch = {
        patchId: newId(), sessionId: rt.sessionId, deviceId: rt.deviceId, tabId: rt.tabId,
        scope: lastScope, baseVersion: rt.lastAckedVersion, clientSeq, clientTs: Date.now(), ops,
    };
    db.outbox.add({
        patchId: patch.patchId, sessionId: patch.sessionId, clientSeq,
        patch, status: 'queued', createdAt: Date.now(),
    }).then(async () => {
        updateRuntime({ outboxDepth: await db.outbox.where('status').equals('queued').count() });
        const { controller } = await import('../sync/controller');
        controller.onLocalPatch(patch);
    });
    lastScope = 'shared';
});