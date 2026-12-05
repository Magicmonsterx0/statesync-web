import { SessionState } from '../models/SessionState';
import { PatchLog } from '../models/patchLog';
import { Conflict } from '../models/conflict';
import {
    isAllowedPath, getPath, setPath, delPath, pathsOverlap,
    MAX_OPS_PER_PATCH, MAX_PATCH_BYTES, deepEqual,
} from '@statesync/shared';
import type { StatePatch, PatchAck, ConflictRecord, Role, PatchOp } from '@statesync/shared';

export async function applyPatch(patch: StatePatch, role: Role): Promise<PatchAck> {
    if (role === 'viewer') return { status: 'rejected', patchId: patch.patchId, reason: 'forbidden' };
    if (patch.ops.length > MAX_OPS_PER_PATCH) return { status: 'rejected', patchId: patch.patchId, reason: 'too-large' };
    if (JSON.stringify(patch).length > MAX_PATCH_BYTES) return { status: 'rejected', patchId: patch.patchId, reason: 'too-large' };
    for (const op of patch.ops) if (!isAllowedPath(op.path)) return { status: 'rejected', patchId: patch.patchId, reason: 'forbidden' };

    const dup = await PatchLog.findOne({ patchId: patch.patchId });
    if (dup) return { status: 'duplicate', patchId: patch.patchId, version: dup.resultVersion ?? 0 };

    for (let attempt = 0; attempt < 3; attempt++) {
        const session = await SessionState.findOne({ sessionId: patch.sessionId });
        if (!session) return { status: 'rejected', patchId: patch.patchId, reason: 'invalid' };
        if (patch.baseVersion > session.version) return { status: 'rejected', patchId: patch.patchId, reason: 'invalid' };

        let ops: PatchOp[] = patch.ops;
        let status: 'applied' | 'rebased' = 'applied';

        if (patch.baseVersion < session.version) {
            const recent = await PatchLog.find({
                sessionId: patch.sessionId,
                resultVersion: { $gt: patch.baseVersion },
                deviceId: { $ne: patch.deviceId },
                status: { $in: ['applied', 'rebased'] },
            });
            const foreignPaths = new Set<string>();
            for (const r of recent) for (const p of r.appliedPaths) foreignPaths.add(p);

            const conflicts: ConflictRecord['conflicts'] = [];
            const pending: PatchOp[] = [];
            for (const op of ops) {
                const overlaps = [...foreignPaths].some((fp) => pathsOverlap(op.path, fp));
                if (!overlaps) { pending.push(op); continue; }
                const localValue = op.op === 'set' ? op.value : undefined;
                const serverValue = getPath(session.state, op.path);
                if (deepEqual(localValue, serverValue)) continue;
                conflicts.push({ path: op.path, localValue, serverValue: serverValue as any });
            }

            if (conflicts.length > 0) {
                const conflictId = `${patch.patchId}:c`;
                await Conflict.create({
                    conflictId, sessionId: patch.sessionId, patchId: patch.patchId, deviceId: patch.deviceId,
                    checkedAgainstVersion: session.version, pendingOps: pending, conflicts, status: 'open',
                });
                await PatchLog.create({
                    patchId: patch.patchId, sessionId: patch.sessionId, deviceId: patch.deviceId, tabId: patch.tabId,
                    scope: patch.scope, baseVersion: patch.baseVersion, resultVersion: session.version,
                    ops: patch.ops, appliedPaths: [], status: 'conflict', conflictId,
                });
                return {
                    status: 'conflict', patchId: patch.patchId,
                    conflict: {
                        conflictId, patchId: patch.patchId, checkedAgainstVersion: session.version,
                        conflicts, pendingOps: pending, serverSnapshotVersion: session.version,
                    },
                };
            }
            ops = pending;
            status = 'rebased';
        }

        const newState = structuredClone(session.state);
        for (const op of ops) {
            if (op.op === 'set') setPath(newState, op.path, op.value);
            else delPath(newState, op.path);
        }
        const expected = session.version;
        const resultVersion = expected + 1;
        const updated = await SessionState.findOneAndUpdate(
            { sessionId: patch.sessionId, version: expected },
            {
                $set: {
                    state: newState, lastPatchId: patch.patchId,
                    lastWriter: { deviceId: patch.deviceId, deviceName: '', at: new Date() },
                },
                $inc: { version: 1 },
            },
            { new: true },
        );
        if (!updated) continue;

        await PatchLog.create({
            patchId: patch.patchId, sessionId: patch.sessionId, deviceId: patch.deviceId, tabId: patch.tabId,
            scope: patch.scope, baseVersion: patch.baseVersion, resultVersion,
            ops: patch.ops, appliedPaths: ops.map((o) => o.path), status,
        });
        return { status: 'applied', patchId: patch.patchId, version: resultVersion, appliedPaths: ops.map((o) => o.path) };
    }
    return { status: 'rejected', patchId: patch.patchId, reason: 'invalid' };
}