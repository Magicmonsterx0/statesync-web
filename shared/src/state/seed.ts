import type { OperationalState } from './types';
import { STATE_SCHEMA_VERSION } from './types';

export function seedState(): OperationalState {
    const w1 = {
        id: 'w1', type: 'bar' as const, title: 'Revenue by month', datasetId: 'ds-1',
        config: { x: 'month', y: 'revenue', aggregate: 'sum' as const }, tempCalc: null, dirty: false,
    };
    const w2 = {
        id: 'w2', type: 'kpi' as const, title: 'Active users', datasetId: 'ds-2',
        config: { aggregate: 'count' as const }, tempCalc: null, dirty: false,
    };
    const w3 = {
        id: 'w3', type: 'table' as const, title: 'Recent orders', datasetId: 'ds-3',
        config: {}, tempCalc: null, dirty: false,
    };
    return {
        schemaVersion: STATE_SCHEMA_VERSION,
        nav: { route: '/builder', activeTab: 'layout', scroll: {} },
        ui: { openModals: [], selectedWidgetId: null, inspectorOpen: false },
        workflow: { stage: 1, completedStages: [] },
        draft: {
            dashboardId: 'demo-dashboard',
            title: 'Untitled dashboard',
            widgets: { w1, w2, w3 },
            widgetOrder: ['w1', 'w2', 'w3'],
            filters: { dateRange: { from: '2024-01-01', to: '2024-12-31' }, segment: null },
            formulas: { w1: '', w2: '', w3: '' },
            dirtyPaths: [],
        },
        pendingActions: [],
        permissions: { role: 'owner', gates: { 'draft.edit': true } },
    };
}