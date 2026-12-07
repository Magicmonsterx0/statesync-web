import { useEffect } from 'react';
import { api } from '../lib/api';
import { useStore, updateRuntime } from '../store/store';
import { db } from '../vault/db';
import { controller } from '../sync/controller';
import { setPath, delPath } from '@statesync/shared';

export function useBoot() {
    useEffect(() => {
        (async () => {
            try {
                let token = localStorage.getItem('token');
                if (!token) {
                    const name = prompt('Your name?') || 'Developer';
                    const res = await api.login(name);
                    token = res.token;
                    localStorage.setItem('token', token);
                }

                let deviceId = localStorage.getItem('deviceId');
                if (!deviceId) { deviceId = crypto.randomUUID(); localStorage.setItem('deviceId', deviceId); }
                const ua = navigator.userAgent;
                const deviceName = ua.includes('Firefox') ? 'Firefox' : ua.includes('Safari') && !ua.includes('Chrome') ? 'Safari' : 'Chrome';

                const params = new URLSearchParams(location.search);
                let sessionId = params.get('session') || localStorage.getItem('sessionId') || '';
                if (!sessionId) {
                    const created = await api.createSession(token);
                    sessionId = created.sessionId;
                    localStorage.setItem('sessionId', sessionId);
                    history.replaceState({}, '', `?session=${sessionId}`);
                }

                updateRuntime({ syncStatus: 'HYDRATING', deviceId, deviceName, sessionId });

                const hydrated = await api.getState(sessionId, token);
                useStore.getState().applyRemote(hydrated.state);

                updateRuntime({
                    hydrated: true, version: hydrated.version, lastAckedVersion: hydrated.version,
                    lastWriter: hydrated.lastWriter, peers: hydrated.devices, role: hydrated.role,
                    syncStatus: 'ONLINE_SYNCED',
                });

                await db.snapshots.put({ sessionId, version: hydrated.version, state: hydrated.state, updatedAt: Date.now() });
                await db.deviceMeta.put({ sessionId, deviceId, deviceName, lastAckedVersion: hydrated.version, updatedAt: Date.now() });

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

                controller.connect(sessionId, token, deviceId, deviceName);
            } catch (e) {
                console.error('[boot]', e);
                updateRuntime({ lastError: String(e) });
            }
        })();
    }, []);
}