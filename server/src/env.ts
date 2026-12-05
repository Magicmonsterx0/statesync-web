import 'dotenv/config';
export const env = {
    port: Number(process.env.PORT ?? 4000),
    clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
    mongoUri: process.env.MONGO_URI ?? 'mongodb://localhost:27017/statesync',
    jwtSecret: process.env.JWT_SECRET ?? 'dev-only-change-me',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
};