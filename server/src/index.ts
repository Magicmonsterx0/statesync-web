import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { env } from './env';
import { SessionState } from './models/SessionState';
import { PatchLog } from './models/patchLog';
import { Conflict } from './models/conflict';
import { applyPatch } from './sync/applyPatch';
import { resolveConflict } from './sync/resolveConflict';
import { routes } from './routes/routes';
import { registerSocket } from './socket/socket';

async function main() {
    await mongoose.connect(env.mongoUri);
    console.log('[mongo] connected');

    const app = express();
    app.use(cors({ origin: env.clientOrigin }));
    app.use(express.json({ limit: '1mb' }));
    app.use(routes);
    app.get('/api/health', (_, res) => res.json({ ok: true }));

    const http = createServer(app);
    const io = new Server(http, { cors: { origin: env.clientOrigin } });
    registerSocket(io);

    http.listen(env.port, () => console.log(`[server] http://localhost:${env.port}`));
}

main().catch((e) => { console.error(e); process.exit(1); });