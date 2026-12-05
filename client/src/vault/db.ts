import Dexie, { type Table } from 'dexie';
import type { StatePatch, OperationalState, ConflictRecord } from '@statesync/shared';

export interface OutboxRow {
    patchId: string; sessionId: string; clientSeq: number;
    patch: StatePatch; status: 'queued' | 'inflight'; createdAt: number;
}
export interface DeviceMetaRow {
    sessionId: string; deviceId: string; deviceName: string;
    lastAckedVersion: number; updatedAt: number;
}
export interface ConflictRow {
    conflictId: string; sessionId: string; conflict: ConflictRecord;
    resolved: 0 | 1; createdAt: number;
}
export interface SnapshotRow {
    sessionId: string; version: number; state: OperationalState; updatedAt: number;
}

class VaultDB extends Dexie {
    outbox!: Table<OutboxRow, string>;
    deviceMeta!: Table<DeviceMetaRow, string>;
    conflicts!: Table<ConflictRow, string>;
    snapshots!: Table<SnapshotRow, string>;
    constructor() {
        super('statesync');
        this.version(1).stores({
            outbox: '&patchId, sessionId, [sessionId+clientSeq], status, createdAt',
            deviceMeta: '&sessionId',
            conflicts: '&conflictId, sessionId, resolved, createdAt',
            snapshots: '&sessionId',
        });
    }
}
export const db = new VaultDB();