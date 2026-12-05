import { Schema, model } from 'mongoose';

const PatchLogSchema = new Schema(
    {
        patchId: { type: String, unique: true, index: true },
        sessionId: { type: String, index: true },
        deviceId: String,
        tabId: String,
        scope: String,
        baseVersion: Number,
        resultVersion: Number,
        ops: [Schema.Types.Mixed],
        appliedPaths: [String],
        status: String,
        conflictId: String,
    },
    { timestamps: { createdAt: 'serverTs', updatedAt: false } },
);

export const PatchLog = model('PatchLog', PatchLogSchema);