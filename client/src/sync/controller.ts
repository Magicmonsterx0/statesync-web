import { io, type Socket } from 'socket.io-client';
import { useStore, updateRuntime } from '../store/store';
import { db } from '../vault/db';
import type {
    StatePatch, PatchAck, JoinAck, JoinDenied, StatePatchBroadcast, ConflictRecord,
} from '@statesync/shared';
import { setPath, delPath } from '@statesync/shared';

class SyncController {
    private socket: Socket | null = null;
    private flushing = false;
    private offline = false;
    private pending = new Map<number, { patch: StatePatch; version: number }>();

    connect(sessionId: string, token: string, deviceId: string, deviceName: string) {
        const url = (import.meta.env.VITE_SOCKET_URL as string) || '';
        this.socket = io(url, { auth: { token }, autoConnect: false });

        this.socket.on('connect', () => {
            updateRuntime({ syncStatus: 'RECONNECTING' });
            const rt = useStore.getState().runtime;
            this.socket!.emit('session:join', {
                sessionId, deviceId, deviceName, lastAckedVersion: rt.lastAckedVersion, role: rt.role,
            }, (ack: JoinAck | JoinDenied) => {
                if (!ack.ok) { updateRuntime({ lastError: ack.reason }); return; }
                for (const m of ack.missedPatches) this.applyRemote(m.patch, m.version);
                updateRuntime({
                    syncStatus: 'ONLINE_SYNCED', version: ack.version, lastAckedVersion: ack.version,
                    lastWriter: ack.lastWriter, peers: ack.devices, role: ack.role, lastError: null,
                });
                db.deviceMeta.put({ sessionId, deviceId, deviceName, lastAckedVersion: ack.version, updatedAt: Date.now() }).catch(() => {});
                this.flush();
            });
        });

        this.socket.on('state:patch:broadcast', (e: StatePatchBroadcast) => {
            const rt = useStore.getState().runtime;
            if (e.patch.deviceId === rt.deviceId && e.patch.tabId === rt.tabId) return;
            if (e.patch.scope !== 'shared') return;
            this.applyRemote(e.patch, e.version);
        });

        this.socket.on('state:conflict', (e: { conflict: ConflictRecord }) => this.onConflict(e.conflict));
        this.socket.on('disconnect', () => {
            if (!this.offline) updateRuntime({ syncStatus: 'OFFLINE_QUEUED' });
        });

        this.socket.connect();
    }

    onLocalPatch(_patch: StatePatch) {
        if (!this.offline && this.socket?.connected) this.flush();
    }

    simulateDrop(ms: number) {
        this.offline = true;
        this.socket?.disconnect();
        updateRuntime({ syncStatus: 'OFFLINE_QUEUED' });
        setTimeout(() => { this.offline = false; this.socket?.connect(); }, ms);
    }

    async flush() {
        if (this.flushing) return;
        if (useStore.getState().runtime.syncStatus === 'CONFLICT_BLOCKED') return;
        this.flushing = true;
        updateRuntime({ syncStatus: 'FLUSHING_OUTBOX' });
        try {
            while (true) {
                const rows = await db.outbox.where('status').equals('queued').toArray();
                rows.sort((a, b) => a.createdAt - b.createdAt || a.clientSeq - b.clientSeq);
                if (!rows.length) break;
                const row = rows[0];
                await db.outbox.update(row.patchId, { status: 'inflight' });
                const baseVersion = useStore.getState().runtime.lastAckedVersion;
                const patch: StatePatch = { ...row.patch, baseVersion };
                const ack: PatchAck = await new Promise((res) => this.socket!.emit('state:patch', patch, res));
                console.log('[sync]', { seq: row.clientSeq, status: ack.status, version: 'version' in ack ? ack.version : null });
                if (ack.status === 'applied' || ack.status === 'duplicate') {
                    await db.outbox.delete(row.patchId);
                    const rt = useStore.getState().runtime;
                    updateRuntime({
                        version: Math.max(rt.version, ack.version), lastAckedVersion: ack.version,
                        outboxDepth: Math.max(0, rt.outboxDepth - 1),
                        log: [...rt.log.slice(-49), `→ patch ${row.clientSeq} ← ${ack.status} v${ack.version}`],
                    });
                    db.deviceMeta.update(row.sessionId, { lastAckedVersion: ack.version }).catch(() => {});
                } else if (ack.status === 'conflict') {
                    await db.outbox.update(row.patchId, { status: 'queued' });
                    this.onConflict(ack.conflict);
                    break;
                } else {
                    await db.outbox.delete(row.patchId);
                    const rt = useStore.getState().runtime;
                    updateRuntime({ log: [...rt.log.slice(-49), `→ patch ← ${ack.status}:${ack.reason}`] });
                }
            }
        } finally {
            this.flushing = false;
            if (useStore.getState().runtime.syncStatus !== 'CONFLICT_BLOCKED') updateRuntime({ syncStatus: 'ONLINE_SYNCED' });
        }
    }

    private applyRemote(patch: StatePatch, version: number) {
        const cur = useStore.getState().runtime.version;
        if (version <= cur) return;
        this.pending.set(version, { patch, version });
        let v = cur + 1;
        while (this.pending.has(v)) {
            const { patch: p } = this.pending.get(v)!;
            useStore.getState().applyRemote((s) => {
                for (const op of p.ops) {
                    if (op.op === 'set') setPath(s, op.path, op.value);
                    else delPath(s, op.path);
                }
            });
            this.pending.delete(v);
            v++;
        }
        updateRuntime({ version: v - 1 });
    }

    private async onConflict(conflict: ConflictRecord) {
        const sid = useStore.getState().runtime.sessionId;
        await db.conflicts.put({
            conflictId: conflict.conflictId, sessionId: sid, conflict, resolved: 0, createdAt: Date.now(),
        });
        const rt = useStore.getState().runtime;
        updateRuntime({
            syncStatus: 'CONFLICT_BLOCKED',
            log: [...rt.log.slice(-49), `! conflict ${conflict.conflictId.slice(0, 8)}`],
        });
    }

    async resolve(conflictId: string, resolution: { path: string; choice: 'local' | 'server'; mergedValue?: any }[]) {
        return new Promise<{ ok: boolean; version: number }>((res) => {
            this.socket!.emit('state:resolve', { conflictId, resolution }, (ack: { ok: boolean; version: number }) => {
                if (ack.ok) {
                    const rt = useStore.getState().runtime;
                    updateRuntime({ syncStatus: 'ONLINE_SYNCED', version: Math.max(rt.version, ack.version), lastAckedVersion: ack.version });
                    db.conflicts.delete(conflictId);
                    this.flush();
                }
                res(ack);
            });
        });
    }
}

export const controller = new SyncController();