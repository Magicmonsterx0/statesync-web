import { useEffect } from 'react';
import { api } from '../lib/api';
import { useStore, updateRuntime } from '../store/store';
import { db } from '../vault/db';
import { controller } from '../sync/controller';
import { setPath, delPath } from '@statesync/shared';

const STALE_THRESHOLD_MS = 72 * 60 * 60 * 1000; // 72 hours

export function useBoot(enabled = true) {
    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;

        (async () => {
            try {
                let token = localStorage.getItem('token');
                if (!token) {
                    const name = prompt('Your name?') || 'Developer';
                    const res = await api.login(name);
                    if (cancelled) return;
                    token = res.token;
                    localStorage.setItem('token', token);
                }

                let deviceId = localStorage.getItem('deviceId');
                if (!deviceId) {
                    deviceId = crypto.randomUUID();
                    localStorage.setItem('deviceId', deviceId);
                }

                const ua = navigator.userAgent;
                const deviceName = ua.includes('Firefox')
                    ? 'Firefox'
                    : ua.includes('Safari') && !ua.includes('Chrome')
                        ? 'Safari'
                        : 'Chrome';

                const params = new URLSearchParams(location.search);
                let sessionId = params.get('session') || localStorage.getItem('sessionId') || '';
                if (!sessionId) {
                    const created = await api.createSession(token);
                    if (cancelled) return;
                    sessionId = created.sessionId;
                    localStorage.setItem('sessionId', sessionId);
                    history.replaceState({}, '', `?session=${sessionId}`);
                }

                updateRuntime({ syncStatus: 'HYDRATING', deviceId, deviceName, sessionId });

                const hydrated = await api.getState(sessionId, token);
                if (cancelled) return;

                useStore.getState().applyRemote(hydrated.state);

                const lastAt = hydrated.lastWriter?.at ?? 0;
                const isStale =
                    params.get('simulateStale') === '1' ||
                    (lastAt > 0 && Date.now() - lastAt > STALE_THRESHOLD_MS);

                updateRuntime({
                    hydrated: true,
                    version: hydrated.version,
                    lastAckedVersion: hydrated.version,
                    lastWriter: hydrated.lastWriter,
                    peers: hydrated.devices,
                    role: hydrated.role,
                    staleSession: isStale
                        ? { lastActiveAt: lastAt || Date.now() - STALE_THRESHOLD_MS }
                        : null,
                    syncStatus: 'ONLINE_SYNCED',
                });

                await db.snapshots.put({
                    sessionId,
                    version: hydrated.version,
                    state: hydrated.state,
                    updatedAt: Date.now(),
                });
                await db.deviceMeta.put({
                    sessionId,
                    deviceId,
                    deviceName,
                    lastAckedVersion: hydrated.version,
                    updatedAt: Date.now(),
                });

                const outbox = await db.outbox.where('sessionId').equals(sessionId).toArray();
                outbox.sort((a, b) => a.createdAt - b.createdAt || a.clientSeq - b.clientSeq);

                for (const row of outbox) {
                    if (row.status === 'inflight') {
                        await db.outbox.update(row.patchId, { status: 'queued' });
                    }
                    useStore.getState().applyRemote((s) => {
                        for (const op of row.patch.ops) {
                            if (op.op === 'set') setPath(s, op.path, op.value);
                            else delPath(s, op.path);
                        }
                    });
                }
                updateRuntime({ outboxDepth: outbox.length });

                if (!cancelled) {
                    controller.connect(sessionId, token, deviceId, deviceName);
                }
            } catch (e) {
                if (!cancelled) {
                    console.error('[boot]', e);
                    updateRuntime({ lastError: String(e) });
                }
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [enabled]);
}