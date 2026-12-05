import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { env } from './env';

export interface AuthUser { userId: string; name: string }
export function signToken(u: AuthUser): string {
    return jwt.sign(u, env.jwtSecret, { expiresIn: env.jwtExpiresIn as any });
}
export function verifyToken(t: string): AuthUser {
    return jwt.verify(t, env.jwtSecret) as AuthUser;
}
declare module 'express-serve-static-core' {
    interface Request { user?: AuthUser }
}
export function requireAuth(req: Request, res: Response, next: NextFunction) {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return res.status(401).json({ error: 'unauthorized' });
    try { req.user = verifyToken(h.slice(7)); next(); }
    catch { res.status(401).json({ error: 'invalid token' }); }
}