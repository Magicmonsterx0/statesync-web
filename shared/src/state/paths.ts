import { ALLOWED_PATCH_ROOTS, FORBIDDEN_PATHS } from './constants';

export function isAllowedPath(path: string): boolean {
    const [root] = path.split('.');
    if (!root) return false;
    if (FORBIDDEN_PATHS.has(root)) return false;
    return ALLOWED_PATCH_ROOTS.has(root);
}

export function pathsOverlap(a: string, b: string): boolean {
    if (a === b) return true;
    return a.startsWith(b + '.') || b.startsWith(a + '.');
}

export function getPath(obj: unknown, path: string): unknown {
    let cur: any = obj;
    for (const key of path.split('.')) {
        if (cur == null) return undefined;
        cur = cur[key];
    }
    return cur;
}

export function setPath(obj: any, path: string, value: unknown): void {
    const keys = path.split('.');
    let cur: any = obj;
    for (let i = 0; i < keys.length - 1; i++) {
        const k = keys[i];
        if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
        cur = cur[k];
    }
    cur[keys[keys.length - 1]] = value;
}

export function delPath(obj: any, path: string): void {
    const keys = path.split('.');
    let cur: any = obj;
    for (let i = 0; i < keys.length - 1; i++) {
        cur = cur?.[keys[i]];
        if (cur == null) return;
    }
    delete cur[keys[keys.length - 1]];
}