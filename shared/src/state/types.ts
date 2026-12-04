export const STATE_SCHEMA_VERSION = 1;

export type Role = 'owner' | 'editor' | 'viewer';
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export interface WidgetDraft {
    id: string;
    type: 'bar' | 'line' | 'kpi' | 'table';
    title: string;
    datasetId: string | null;
    config: { x?: string; y?: string; aggregate?: 'sum' | 'avg' | 'count'; limit?: number };
    tempCalc: string | null;
    dirty: boolean;
}

export interface PendingAction {
    id: string;
    kind: 'publish' | 'delete-widget' | 'import';
    startedAt: number;
    step: string;
    payload?: JsonValue;
}

export interface OperationalState {
    schemaVersion: number;
    nav: { route: string; activeTab: 'layout' | 'calc' | 'review'; scroll: Record<string, number> };
    ui: { openModals: string[]; selectedWidgetId: string | null; inspectorOpen: boolean };
    workflow: { stage: 1 | 2 | 3; completedStages: number[] };
    draft: {
        dashboardId: string | null;
        title: string;
        widgets: Record<string, WidgetDraft>;
        widgetOrder: string[];
        filters: { dateRange: { from: string; to: string } | null; segment: string | null };
        formulas: Record<string, string>;
        dirtyPaths: string[];
    };
    pendingActions: PendingAction[];
    permissions: { role: Role; gates: Record<string, boolean> };
}

export type PatchScope = 'shared' | 'local';
export type PatchOp =
    | { op: 'set'; path: string; value: JsonValue }
    | { op: 'del'; path: string };

export interface StatePatch {
    patchId: string;
    sessionId: string;
    deviceId: string;
    tabId: string;
    scope: PatchScope;
    baseVersion: number;
    clientSeq: number;
    clientTs: number;
    ops: PatchOp[];
}

export type PatchAck =
    | { status: 'applied'; patchId: string; version: number; appliedPaths: string[] }
    | { status: 'duplicate'; patchId: string; version: number }
    | { status: 'conflict'; patchId: string; conflict: ConflictRecord }
    | { status: 'rejected'; patchId: string; reason: 'forbidden' | 'invalid' | 'too-large' };

export interface ConflictRecord {
    conflictId: string;
    patchId: string;
    checkedAgainstVersion: number;
    conflicts: { path: string; localValue: JsonValue | undefined; serverValue: JsonValue | undefined }[];
    pendingOps: PatchOp[];
    serverSnapshotVersion: number;
}

export type ConflictChoice = { path: string; choice: 'local' | 'server'; mergedValue?: JsonValue };