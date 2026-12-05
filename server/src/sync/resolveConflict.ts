import { SessionState } from '../models/SessionState';
import { PatchLog } from '../models/patchLog';
import { Conflict } from '../models/conflict';
import { getPath, setPath, delPath } from '@statesync/shared';
import type { PatchOp, ConflictChoice } from '@statesync/shared';

export async function resolveConflict(
    conflictId: string,
    resolution: ConflictChoice[],
): Promise<{ ok: boolean; version: number; appliedOps: PatchOp[] }> {
    const conflict = await Conflict.findOne({ conflictId, status: 'open' });
    if (!conflict) return { ok: false, version: 0, appliedOps: [] };

    const session = await SessionState.findOne({ sessionId: conflict.sessionId });
    if (!session) return { ok: false, version: 0, appliedOps: [] };

    const ops: PatchOp[] = [...(conflict.pendingOps as PatchOp[])];
    for (const r of resolution) {
        const serverVal = getPath(session.state, r.path);
        const localVal = r.mergedValue !== undefined
            ? r.mergedValue
            : conflict.conflicts.find((c: any) => c.path === r.path)?.localValue;
        ops.push({ op: 'set', path: r.path, value: (r.choice === 'server' ? serverVal : localVal) as any });
    }

    const newState = structuredClone(session.state);
    for (const op of ops) {
        if (op.op === 'set') setPath(newState, op.path, op.value);
        else delPath(newState, op.path);
    }
    const expected = session.version;
    const resultVersion = expected + 1;
    const updated = await SessionState.findOneAndUpdate(
        { sessionId: session.sessionId, version: expected },
        { $set: { state: newState, lastWriter: { deviceId: conflict.deviceId, deviceName: '', at: new Date() } }, $inc: { version: 1 } },
        { new: true },
    );
    if (!updated) return { ok: false, version: session.version, appliedOps: [] };

    await Conflict.updateOne({ conflictId }, { $set: { status: 'resolved', resolution, resolvedAt: new Date() } });
    await PatchLog.create({
        patchId: `${conflictId}:resolved`, sessionId: session.sessionId, deviceId: conflict.deviceId,
        tabId: '', scope: 'shared', baseVersion: expected, resultVersion,
        ops, appliedPaths: ops.map((o) => o.path), status: 'applied',
    });
    return { ok: true, version: resultVersion, appliedOps: ops };
}