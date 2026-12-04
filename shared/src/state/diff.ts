import type { JsonValue, PatchOp } from './types';
import { isAllowedPath } from './paths';

function isPlainObject(v: unknown): v is Record<string, unknown> {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

export function diff(prev: unknown, next: unknown, base = '', out: PatchOp[] = []): PatchOp[] {
    if (prev === next) return out;

    if (isPlainObject(prev) && isPlainObject(next)) {
        const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
        for (const k of keys) {
            const p = base ? `${base}.${k}` : k;
            if (k === 'permissions' || k === 'schemaVersion') continue;
            if (!(k in next)) out.push({ op: 'del', path: p });
            else diff(prev[k], next[k], p, out);
        }
        return out;
    }

    if (!base) return out;
    if (!isAllowedPath(base)) return out;
    if (JSON.stringify(prev) === JSON.stringify(next)) return out;
    out.push({ op: 'set', path: base, value: next as JsonValue });
    return out;
}