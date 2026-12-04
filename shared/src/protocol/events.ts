import type { ConflictRecord, PatchAck, StatePatch } from '../state/types';

export interface JoinPayload {
    sessionId: string;
    deviceId: string;
    deviceName: string;
    lastAckedVersion: number;
    role: 'owner' | 'editor' | 'viewer';
}
export interface JoinAck {
    ok: true;
    version: number;
    role: 'owner' | 'editor' | 'viewer';
    lastWriter: { deviceId: string; deviceName: string; at: number };
    devices: { deviceId: string; deviceName: string; lastSeenAt: number }[];
    missedPatches: { patch: StatePatch; version: number }[];
}
export interface JoinDenied { ok: false; reason: 'forbidden' | 'not-found' }

export interface StatePatchBroadcast { patch: StatePatch; version: number }
export interface SessionPeer {
    event: 'join' | 'leave';
    device: { deviceId: string; deviceName: string; lastSeenAt: number };
}
export interface StateResolvePayload {
    conflictId: string;
    resolution: { path: string; choice: 'local' | 'server'; mergedValue?: unknown }[];
}
export interface StateResolveAck {
    ok: boolean;
    version: number;
    appliedOps: { op: 'set' | 'del'; path: string; value?: unknown }[];
}

export interface ServerToClientEvents {
    'state:patch:broadcast': (e: StatePatchBroadcast) => void;
    'state:conflict': (e: { conflict: ConflictRecord }) => void;
    'session:peer': (e: SessionPeer) => void;
    'session:role': (e: { role: 'owner' | 'editor' | 'viewer' }) => void;
}
export interface ClientToServerEvents {
    'session:join': (p: JoinPayload, ack: (r: JoinAck | JoinDenied) => void) => void;
    'state:patch': (p: StatePatch, ack: (r: PatchAck) => void) => void;
    'state:resolve': (p: StateResolvePayload, ack: (r: StateResolveAck) => void) => void;
    'presence:ping': (p: Record<string, never>, ack: (r: { version: number }) => void) => void;
}