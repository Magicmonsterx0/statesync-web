export const ALLOWED_PATCH_ROOTS = new Set([
    'nav', 'ui', 'workflow', 'draft', 'pendingActions',
]);
export const FORBIDDEN_PATHS = new Set(['permissions', 'schemaVersion']);
export const MAX_OPS_PER_PATCH = 100;
export const MAX_PATCH_BYTES = 64 * 1024;
export const MAX_STATE_BYTES = 256 * 1024;
export const REMOTE_REORDER_BUFFER_CAP = 500;