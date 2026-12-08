import { create } from 'zustand';
import type { OperationalState, StatePatch, Role } from '@statesync/shared';
import { seedState, diff, newId } from '@statesync/shared';
import { db } from '../vault/db';

export type SyncStatus =
    | 'BOOTING'
    | 'HYDRATING'
    | 'ONLINE_SYNCED'
    | 'OFFLINE_QUEUED'
    | 'RECONNECTING'
    | 'FLUSHING_OUTBOX'
    | 'CONFLICT_BLOCKED';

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
    staleSession: { lastActiveAt: number } | null;
    lastError: string | null;
    log: string[];
}

export interface LocalApplyOptions {
    scope?: 'shared' | 'local';
    immediate?: boolean;
}

interface Store {
    operational: OperationalState;
    runtime: Runtime;
    applyLocal: (
        mutator: (s: OperationalState) => void,
        opts?: 'shared' | 'local' | LocalApplyOptions,
    ) => void;
    applyRemote: (updater: OperationalState | ((s: OperationalState) => void)) => void;
}

const COALESCE_MS = 400;
const flags = { suppressing: 0 };

let pendingScope: 'shared' | 'local' = 'shared';
let pendingImmediate = false;
let coalesceTimer: ReturnType<typeof setTimeout> | null = null;
let clientSeq = 0;

export const useStore = create<Store>((set) => ({
    operational: seedState(),
    runtime: {
        syncStatus: 'BOOTING',
        version: 0,
        lastAckedVersion: 0,
        lastWriter: null,
        peers: [],
        role: 'viewer',
        deviceId: '',
        deviceName: '',
        tabId: crypto.randomUUID().slice(0, 8),
        sessionId: '',
        hydrated: false,
        outboxDepth: 0,
        staleSession: null,
        lastError: null,
        log: [],
    },
    applyLocal: (mutator, opts) => {
        const resolved: LocalApplyOptions =
            typeof opts === 'string' ? { scope: opts } : opts ?? {};
        pendingScope = resolved.scope ?? 'shared';
        pendingImmediate = resolved.immediate ?? false;

        set((s) => {
            const next = structuredClone(s.operational);
            mutator(next);
            return { operational: next };
        });
    },
    applyRemote: (updater) => {
        if (coalesceTimer) {
            commitPendingDiff();
        }
        flags.suppressing++;
        set((s) => {
            const next =
                typeof updater === 'function'
                    ? (() => {
                        const c = structuredClone(s.operational);
                        updater(c);
                        return c;
                    })()
                    : updater;
            return { operational: next };
        });
    },
}));

export function updateRuntime(partial: Partial<Runtime>) {
    useStore.setState((s) => ({ runtime: { ...s.runtime, ...partial } }));
}

let baseline = useStore.getState().operational;

export function commitPendingDiff() {
    if (coalesceTimer) {
        clearTimeout(coalesceTimer);
        coalesceTimer = null;
    }

    const state = useStore.getState();
    if (state.operational === baseline) return;

    const ops = diff(baseline, state.operational);
    baseline = state.operational;
    if (ops.length === 0) return;

    const rt = state.runtime;
    if (!rt.sessionId) return;

    clientSeq += 1;
    const scope = pendingScope;
    pendingScope = 'shared';

    const patch: StatePatch = {
        patchId: newId(),
        sessionId: rt.sessionId,
        deviceId: rt.deviceId,
        tabId: rt.tabId,
        scope,
        baseVersion: rt.lastAckedVersion,
        clientSeq,
        clientTs: Date.now(),
        ops,
    };

    console.log('[patch]', { seq: clientSeq, base: patch.baseVersion, ops });

    db.outbox
        .add({
            patchId: patch.patchId,
            sessionId: patch.sessionId,
            clientSeq,
            patch,
            status: 'queued',
            createdAt: Date.now(),
        })
        .then(async () => {
            const depth = await db.outbox.where('status').equals('queued').count();
            updateRuntime({ outboxDepth: depth });
            const { controller } = await import('../sync/controller');
            controller.onLocalPatch(patch);
        });
}

useStore.subscribe((state, prevState) => {
    if (state.operational === prevState.operational) return;

    if (flags.suppressing > 0) {
        flags.suppressing--;
        baseline = state.operational;
        console.log('[apply]', { version: state.runtime.version });
        return;
    }

    if (pendingImmediate) {
        pendingImmediate = false;
        commitPendingDiff();
        return;
    }

    if (coalesceTimer) clearTimeout(coalesceTimer);
    coalesceTimer = setTimeout(commitPendingDiff, COALESCE_MS);
});

window.addEventListener('beforeunload', () => {
    if (coalesceTimer) commitPendingDiff();
});