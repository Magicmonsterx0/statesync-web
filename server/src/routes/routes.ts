import { Router } from 'express';
import { SessionState } from '../models/SessionState';
import { PatchLog } from '../models/patchLog';
import { Conflict } from '../models/conflict';
import { applyPatch } from '../sync/applyPatch';
import { resolveConflict } from '../sync/resolveConflict';
import { requireAuth, signToken } from '../auth';
import { newId, seedState } from '@statesync/shared';

export const routes = Router();

routes.post('/api/auth/login', async (req, res) => {
    const name = String(req.body?.name || '').trim() || 'Developer';
    const userId = `u_${name.toLowerCase().replace(/\W+/g, '_') || 'dev'}`;
    res.json({ userId, token: signToken({ userId, name }) });
});

routes.post('/api/sessions', requireAuth, async (req, res) => {
    const existing = await SessionState.findOne({ ownerId: req.user!.userId });
    if (existing) return res.json({ sessionId: existing.sessionId, version: existing.version, state: existing.state });
    const sessionId = newId();
    const state = seedState();
    state.permissions = { role: 'owner', gates: { 'draft.edit': true } };
    await SessionState.create({
        sessionId, ownerId: req.user!.userId, version: 0, schemaVersion: state.schemaVersion, state,
        lastWriter: { deviceId: '', deviceName: '', at: new Date() }, devices: [],
    });
    res.json({ sessionId, version: 0, state });
});

routes.get('/api/sessions/:id/state', requireAuth, async (req, res) => {
    const s = await SessionState.findOne({ sessionId: req.params.id });
    if (!s) return res.status(404).json({ error: 'not found' });
    res.json({
        version: s.version, schemaVersion: s.schemaVersion, state: s.state,
        lastWriter: { deviceId: s.lastWriter.deviceId, deviceName: s.lastWriter.deviceName, at: s.lastWriter.at.getTime() },
        devices: s.devices.map((d) => ({ deviceId: d.deviceId, deviceName: d.deviceName, lastSeenAt: d.lastSeenAt.getTime() })),
        role: s.ownerId === req.user!.userId ? 'owner' : 'editor',
        needsFullState: false,
    });
});