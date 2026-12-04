import type { OperationalState } from '../state/types';

export interface HydrateResponse {
    version: number;
    schemaVersion: number;
    state: OperationalState;
    lastWriter: { deviceId: string; deviceName: string; at: number };
    devices: { deviceId: string; deviceName: string; lastSeenAt: number }[];
    role: 'owner' | 'editor' | 'viewer';
    needsFullState: boolean;
    missedPatches?: { patch: unknown; version: number }[];
}

export interface CreateSessionResponse {
    sessionId: string;
    version: number;
    state: OperationalState;
}

export interface LoginResponse {
    userId: string;
    token: string;
    sessionIds: string[];
}