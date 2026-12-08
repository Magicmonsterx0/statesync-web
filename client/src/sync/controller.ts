import { io, type Socket } from 'socket.io-client';
import { useStore, updateRuntime } from '../store/store';
import { db } from '../vault/db';
import type {
    StatePatch,
    PatchAck,
    JoinAck,
    JoinDenied,
    StatePatchBroadcast,
    ConflictRecord,
    PatchOp,
} from '@statesync/shared';
import { setPath, delPath } from '@statesync/shared';

function pushLog(entry: string) {
    const rt = useStore.getState().runtime;
    updateRuntime({ log: [...rt.log.slice(-49), entry] });
}

async function syncOutboxDepth() {
    const count = await db.outbox.count();
    updateRuntime({ outboxDepth: count });
}

class SyncController {
    private socket: Socket | null = null;
    private flushing = false;
    private offline = false;
    private dropTimer: ReturnType<typeof setTimeout> | null = null;
    private pending = new Map<number, { patch: StatePatch; version: number }>();

    connect(sessionId: string, token: string, deviceId: string, deviceName: string) {
        if (this.socket) {
            this.socket.disconnect();
        }
        const url = (import.meta.env.VITE_SOCKET_URL as string) || '';
        this.socket = io(url, { auth: { token }, autoConnect: false });

        this.socket.on('connect', async () => {
            updateRuntime({ syncStatus: 'RECONNECTING' });

            // Recover any rows left inflight if connection dropped mid-flush
            const inflight = await db.outbox.where('status').equals('inflight').toArray();
            for (const row of inflight) {
                await db.outbox.update(row.patchId, { status: 'queued' });
            }
            await syncOutboxDepth();

            const rt = useStore.getState().runtime;
            pushLog(`→ join {lastAcked: ${rt.lastAckedVersion}}`);

            this.socket!.emit(
                'session:join',
                {
                    sessionId,
                    deviceId,
                    deviceName,
                    lastAckedVersion: rt.lastAckedVersion,
                    role: rt.role,
                },
                (ack: JoinAck | JoinDenied) => {
                    if (!ack.ok) {
                        updateRuntime({ lastError: ack.reason });
                        pushLog(`← join denied {reason: ${ack.reason}}`);
                        return;
                    }

                    pushLog(`← ack {version: ${ack.version}, missed: ${ack.missedPatches.length}}`);
                    for (const m of ack.missedPatches) {
                        this.applyRemote(m.patch, m.version);
                    }

                    const hasOpenConflict = useStore.getState().runtime.syncStatus === 'CONFLICT_BLOCKED';
                    updateRuntime({
                        syncStatus: hasOpenConflict ? 'CONFLICT_BLOCKED' : 'ONLINE_SYNCED',
                        version: Math.max(useStore.getState().runtime.version, ack.version),
                        lastAckedVersion: ack.version,
                        lastWriter: ack.lastWriter,
                        peers: ack.devices,
                        role: ack.role,
                        lastError: null,
                    });

                    db.deviceMeta
                        .put({
                            sessionId,
                            deviceId,
                            deviceName,
                            lastAckedVersion: ack.version,
                            updatedAt: Date.now(),
                        })
                        .catch(() => {});

                    this.flush();
                },
            );
        });

        this.socket.on('state:patch:broadcast', (e: StatePatchBroadcast) => {
            const rt = useStore.getState().runtime;
            if (e.patch.deviceId === rt.deviceId && e.patch.tabId === rt.tabId) return;
            if (e.patch.scope !== 'shared') return;

            pushLog(`← broadcast {v${e.version}, ops: ${e.patch.ops.length}}`);
            this.applyRemote(e.patch, e.version);
        });

        this.socket.on('state:conflict', (e: { conflict: ConflictRecord }) => {
            this.onConflict(e.conflict);
        });

        this.socket.on('disconnect', () => {
            if (!this.offline) {
                updateRuntime({ syncStatus: 'OFFLINE_QUEUED' });
                pushLog('! disconnected → OFFLINE_QUEUED');
            }
        });

        this.socket.connect();
    }

    disconnect() {
        this.offline = true;
        if (this.dropTimer) clearTimeout(this.dropTimer);
        this.socket?.disconnect();
    }

    onLocalPatch(_patch: StatePatch) {
        if (!this.offline && this.socket?.connected) {
            this.flush();
        } else {
            updateRuntime({ syncStatus: 'OFFLINE_QUEUED' });
        }
    }

    simulateDrop(ms: number) {
        if (this.dropTimer) clearTimeout(this.dropTimer);
        this.offline = true;
        this.socket?.disconnect();
        updateRuntime({ syncStatus: 'OFFLINE_QUEUED' });
        pushLog(`! simulated network drop (${ms / 1000}s)`);

        this.dropTimer = setTimeout(() => {
            this.offline = false;
            updateRuntime({ syncStatus: 'RECONNECTING' });
            pushLog('↻ network restored → reconnecting');
            this.socket?.connect();
        }, ms);
    }

    async flush() {
        if (this.flushing || this.offline || !this.socket?.connected) return;
        if (useStore.getState().runtime.syncStatus === 'CONFLICT_BLOCKED') return;

        const initialCount = await db.outbox.where('status').equals('queued').count();
        if (initialCount === 0) return;

        this.flushing = true;
        updateRuntime({ syncStatus: 'FLUSHING_OUTBOX' });

        try {
            while (!this.offline && this.socket?.connected) {
                const rows = await db.outbox.where('status').equals('queued').toArray();
                rows.sort((a, b) => a.clientSeq - b.clientSeq);
                if (!rows.length) break;

                const row = rows[0];
                await db.outbox.update(row.patchId, { status: 'inflight' });

                const baseVersion = useStore.getState().runtime.lastAckedVersion;
                const patch: StatePatch = { ...row.patch, baseVersion };
                pushLog(`→ patch #${row.clientSeq} {base: ${baseVersion}, ops: ${patch.ops.length}}`);

                const ack: PatchAck | null = await new Promise((resolve) => {
                    const timeout = setTimeout(() => resolve(null), 6000);
                    this.socket!.emit('state:patch', patch, (response: PatchAck) => {
                        clearTimeout(timeout);
                        resolve(response);
                    });
                });

                // Dropped mid-flight — requeue with identical patchId for idempotent retry
                if (!ack) {
                    await db.outbox.update(row.patchId, { status: 'queued' });
                    pushLog(`! patch #${row.clientSeq} timed out → requeued`);
                    break;
                }

                console.log('[sync]', {
                    seq: row.clientSeq,
                    status: ack.status,
                    version: 'version' in ack ? ack.version : null,
                });

                if (ack.status === 'applied' || ack.status === 'duplicate') {
                    await db.outbox.delete(row.patchId);
                    const rt = useStore.getState().runtime;
                    updateRuntime({
                        version: Math.max(rt.version, ack.version),
                        lastAckedVersion: ack.version,
                    });
                    await syncOutboxDepth();
                    pushLog(`← ${ack.status} {version: ${ack.version}}`);
                    db.deviceMeta
                        .update(row.sessionId, { lastAckedVersion: ack.version, updatedAt: Date.now() })
                        .catch(() => {});
                } else if (ack.status === 'conflict') {
                    await db.outbox.update(row.patchId, { status: 'queued' });
                    await this.onConflict(ack.conflict);
                    break;
                } else {
                    await db.outbox.delete(row.patchId);
                    await syncOutboxDepth();
                    pushLog(`← rejected {reason: ${ack.reason}}`);
                }
            }
        } finally {
            this.flushing = false;
            const curStatus = useStore.getState().runtime.syncStatus;
            if (curStatus !== 'CONFLICT_BLOCKED') {
                updateRuntime({
                    syncStatus: this.offline || !this.socket?.connected ? 'OFFLINE_QUEUED' : 'ONLINE_SYNCED',
                });
            }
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

        if (v - 1 > cur) {
            updateRuntime({ version: v - 1, lastAckedVersion: Math.max(useStore.getState().runtime.lastAckedVersion, v - 1) });
        }
    }

    private async onConflict(conflict: ConflictRecord) {
        const sid = useStore.getState().runtime.sessionId;
        await db.conflicts.put({
            conflictId: conflict.conflictId,
            sessionId: sid,
            conflict,
            resolved: 0,
            createdAt: Date.now(),
        });
        updateRuntime({ syncStatus: 'CONFLICT_BLOCKED' });
        pushLog(`! conflict ${conflict.conflictId.slice(0, 8)} (${conflict.conflicts.length} paths)`);
    }

    async resolve(
        conflictId: string,
        patchId: string,
        resolution: { path: string; choice: 'local' | 'server' | 'merge'; mergedValue?: unknown }[],
    ) {
        return new Promise<{ ok: boolean; version: number; appliedOps?: PatchOp[] }>((resolve) => {
            this.socket!.emit(
                'state:resolve',
                { conflictId, resolution },
                async (ack: { ok: boolean; version: number; appliedOps?: PatchOp[] }) => {
                    if (ack.ok) {
                        // Apply winning ops locally so Device A immediately matches the server
                        if (ack.appliedOps && ack.appliedOps.length > 0) {
                            useStore.getState().applyRemote((s) => {
                                for (const op of ack.appliedOps!) {
                                    if (op.op === 'set') setPath(s, op.path, op.value);
                                    else delPath(s, op.path);
                                }
                            });
                        }

                        // Remove the conflicted patch from outbox so flush() doesn't re-send it
                        await db.outbox.delete(patchId);
                        await db.conflicts.delete(conflictId);
                        await syncOutboxDepth();

                        const rt = useStore.getState().runtime;
                        updateRuntime({
                            syncStatus: 'ONLINE_SYNCED',
                            version: Math.max(rt.version, ack.version),
                            lastAckedVersion: ack.version,
                        });
                        pushLog(`✓ resolved ${conflictId.slice(0, 8)} → v${ack.version}`);
                        this.flush();
                    }
                    resolve(ack);
                },
            );
        });
    }
}

export const controller = new SyncController();