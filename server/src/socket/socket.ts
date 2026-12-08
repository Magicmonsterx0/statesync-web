import type { Server } from 'socket.io';
import { SessionState } from '../models/SessionState';
import { PatchLog } from '../models/patchLog';
import { applyPatch } from '../sync/applyPatch';
import { resolveConflict } from '../sync/resolveConflict';
import { verifyToken, type AuthUser } from '../auth';

export function registerSocket(io: Server) {
    io.use((socket, next) => {
        try {
            const t = socket.handshake.auth?.token;
            (socket as any).user = verifyToken(t);
            next();
        } catch {
            next(new Error('unauthorized'));
        }
    });

    io.on('connection', (socket) => {
        socket.on('session:join', async (payload, ack) => {
            try {
                const user = (socket as any).user as AuthUser;
                const session = await SessionState.findOne({ sessionId: payload.sessionId });
                if (!session) return ack({ ok: false, reason: 'not-found' });
                const role = session.ownerId === user.userId ? 'owner' : 'editor';

                const idx = session.devices.findIndex((d) => d.deviceId === payload.deviceId);
                const deviceEntry = {
                    deviceId: payload.deviceId,
                    deviceName: payload.deviceName,
                    lastSeenAt: new Date(),
                };
                if (idx >= 0) session.devices[idx] = deviceEntry;
                else session.devices.push(deviceEntry);

                await SessionState.updateOne(
                    { sessionId: payload.sessionId },
                    { $set: { devices: session.devices } },
                );

                let missedPatches: { patch: any; version: number }[] = [];
                if (payload.lastAckedVersion < session.version) {
                    const logs = await PatchLog.find({
                        sessionId: payload.sessionId,
                        resultVersion: { $gt: payload.lastAckedVersion },
                        status: { $in: ['applied', 'rebased', 'resolved'] },
                    }).sort({ resultVersion: 1 });

                    missedPatches = logs.map((l) => ({
                        patch: {
                            patchId: l.patchId,
                            sessionId: l.sessionId,
                            deviceId: l.deviceId,
                            tabId: l.tabId,
                            scope: l.scope,
                            baseVersion: l.baseVersion,
                            clientSeq: 0,
                            clientTs: 0,
                            ops: l.ops as any,
                        },
                        version: l.resultVersion ?? 0,
                    }));
                }

                socket.join(payload.sessionId);
                (socket as any).sessionId = payload.sessionId;
                (socket as any).deviceId = payload.deviceId;

                socket.broadcast.to(payload.sessionId).emit('session:peer', {
                    event: 'join',
                    device: {
                        deviceId: deviceEntry.deviceId,
                        deviceName: deviceEntry.deviceName,
                        lastSeenAt: deviceEntry.lastSeenAt.getTime(),
                    },
                });

                ack({
                    ok: true,
                    version: session.version,
                    role,
                    lastWriter: {
                        deviceId: session.lastWriter.deviceId,
                        deviceName: session.lastWriter.deviceName,
                        at: session.lastWriter.at.getTime(),
                    },
                    devices: session.devices.map((d) => ({
                        deviceId: d.deviceId,
                        deviceName: d.deviceName,
                        lastSeenAt: d.lastSeenAt.getTime(),
                    })),
                    missedPatches,
                });
            } catch (err) {
                console.error('[socket] session:join error', err);
                ack({ ok: false, reason: 'server-error' });
            }
        });

        socket.on('state:patch', async (patch, ack) => {
            try {
                const user = (socket as any).user as AuthUser;
                const session = await SessionState.findOne({ sessionId: patch.sessionId });
                if (!session) {
                    return ack({ status: 'rejected', patchId: patch.patchId, reason: 'invalid' });
                }
                const role = session.ownerId === user.userId ? 'owner' : 'editor';
                const result = await applyPatch(patch, role);

                if (result.status === 'applied') {
                    socket.broadcast.to(patch.sessionId).emit('state:patch:broadcast', {
                        patch,
                        version: result.version,
                    });
                }
                ack(result);
            } catch (err) {
                console.error('[socket] state:patch error', err);
                ack({ status: 'rejected', patchId: patch.patchId, reason: 'invalid' });
            }
        });

        socket.on('state:resolve', async (payload, ack) => {
            try {
                const sid = (socket as any).sessionId as string | undefined;
                const deviceId = ((socket as any).deviceId as string | undefined) || '';
                if (!sid) {
                    return ack({ ok: false, version: 0, appliedOps: [] });
                }

                const result = await resolveConflict(payload.conflictId, payload.resolution);

                if (result.ok) {
                    socket.broadcast.to(sid).emit('state:patch:broadcast', {
                        patch: {
                            patchId: `${payload.conflictId}:resolved`,
                            sessionId: sid,
                            deviceId,
                            tabId: '',
                            scope: 'shared',
                            baseVersion: result.version - 1,
                            clientSeq: 0,
                            clientTs: Date.now(),
                            ops: result.appliedOps ?? [],
                        },
                        version: result.version,
                    });
                }

                ack({ ...result, appliedOps: result.appliedOps ?? [] });
            } catch (err) {
                console.error('[socket] state:resolve error', err);
                ack({ ok: false, version: 0, appliedOps: [] });
            }
        });

        socket.on('presence:ping', async (_, ack) => {
            const sid = (socket as any).sessionId;
            if (!sid) return ack({ version: 0 });
            const s = await SessionState.findOne({ sessionId: sid });
            ack({ version: s?.version ?? 0 });
        });
    });
}