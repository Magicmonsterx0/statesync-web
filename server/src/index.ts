import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { env } from './env';
import { routes } from './routes/routes';
import { registerSocket } from './socket/socket';

async function main() {
    await mongoose.connect(env.mongoUri);
    console.log('[mongo] connected');

    const allowedOrigin =
        env.clientOrigin === '*' ? '*' : env.clientOrigin.replace(/\/+$/, '');

    const app = express();
    app.use(cors({ origin: allowedOrigin }));
    app.use(express.json({ limit: '1mb' }));
    app.use(routes);
    app.get('/api/health', (_, res) => res.json({ ok: true }));

    const http = createServer(app);
    const io = new Server(http, {
        cors: { origin: allowedOrigin, methods: ['GET', 'POST'] },
    });
    registerSocket(io);

    http.listen(env.port, '0.0.0.0', () => {
        console.log(`[server] listening on port ${env.port}`);
    });
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});