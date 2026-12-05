import { Schema, model, type Document } from 'mongoose';
import type { OperationalState } from '@statesync/shared';

export interface SessionStateDoc extends Document {
    sessionId: string;
    ownerId: string;
    version: number;
    schemaVersion: number;
    state: OperationalState;
    lastPatchId?: string;
    lastWriter: { deviceId: string; deviceName: string; at: Date };
    devices: { deviceId: string; deviceName: string; lastSeenAt: Date }[];
}

const LastWriterSchema = new Schema(
    { deviceId: String, deviceName: String, at: { type: Date, default: Date.now } },
    { _id: false },
);
const DeviceSchema = new Schema(
    { deviceId: String, deviceName: String, lastSeenAt: { type: Date, default: Date.now } },
    { _id: false },
);

const SessionStateSchema = new Schema<SessionStateDoc>(
    {
        sessionId: { type: String, unique: true, index: true, required: true },
        ownerId: { type: String, required: true },
        version: { type: Number, default: 0 },
        schemaVersion: { type: Number, default: 1 },
        state: { type: Schema.Types.Mixed, required: true },
        lastPatchId: String,
        lastWriter: LastWriterSchema,
        devices: { type: [DeviceSchema], default: [] },
    },
    { minimize: false, timestamps: true },
);

export const SessionState = model<SessionStateDoc>('SessionState', SessionStateSchema);