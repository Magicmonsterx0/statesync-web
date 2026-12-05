import { Schema, model } from 'mongoose';

const ConflictSchema = new Schema(
    {
        conflictId: { type: String, unique: true, index: true },
        sessionId: String,
        patchId: String,
        deviceId: String,
        checkedAgainstVersion: Number,
        pendingOps: [Schema.Types.Mixed],
        conflicts: [Schema.Types.Mixed],
        status: String,
        resolution: [Schema.Types.Mixed],
        resolvedAt: Date,
    },
    { timestamps: true, minimize: false },
);

export const Conflict = model('Conflict', ConflictSchema);