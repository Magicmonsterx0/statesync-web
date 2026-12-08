import { useEffect, useRef } from 'react';
import { useStore } from '../store/store';

const WIDGET_TYPES = ['kpi', 'bar', 'line', 'table'] as const;
type WidgetType = (typeof WIDGET_TYPES)[number];

export function BuilderPage() {
    const op = useStore((s) => s.operational);
    const hydrated = useStore((s) => s.runtime.hydrated);
    const applyLocal = useStore((s) => s.applyLocal);
    const editable = useStore((s) => s.runtime.role !== 'viewer');

    const scrollRef = useRef<HTMLElement | null>(null);
    const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const restoredScroll = useRef(false);

    const stage = op.workflow.stage;
    const selectedId = op.ui.selectedWidgetId;
    const selectedWidget = selectedId ? op.draft.widgets[selectedId] : null;
    const openModals = op.ui.openModals ?? [];
    const configModalOpen = openModals.includes('widget-config');
    const pendingPublish = (op.pendingActions ?? []).find(
        (a) => a.kind === 'publish',
    );
    const savedScroll = op.nav?.scroll?.builder ?? 0;

    // Restore scroll position once after hydration
    useEffect(() => {
        if (!hydrated || restoredScroll.current) return;
        if (scrollRef.current && savedScroll > 0) {
            scrollRef.current.scrollTop = savedScroll;
        }
        restoredScroll.current = true;
    }, [hydrated, savedScroll]);

    // Clear pending scroll timer on unmount
    useEffect(() => {
        return () => {
            if (scrollTimer.current) clearTimeout(scrollTimer.current);
        };
    }, []);

    function handleScroll() {
        if (!scrollRef.current) return;
        const top = Math.round(scrollRef.current.scrollTop);
        if (scrollTimer.current) clearTimeout(scrollTimer.current);
        scrollTimer.current = setTimeout(() => {
            applyLocal(
                (s) => {
                    if (!s.nav.scroll) s.nav.scroll = {};
                    s.nav.scroll.builder = top;
                },
                { scope: 'local' },
            );
        }, 300);
    }

    function setStage(next: 1 | 2 | 3) {
        applyLocal(
            (s) => {
                s.workflow.stage = next;
            },
            { immediate: true },
        );
    }

    function toggleModal(modalId: string, open: boolean) {
        applyLocal(
            (s) => {
                const list = s.ui.openModals ?? [];
                if (open && !list.includes(modalId)) {
                    s.ui.openModals = [...list, modalId];
                } else if (!open) {
                    s.ui.openModals = list.filter((m) => m !== modalId);
                }
            },
            { immediate: true },
        );
    }

    function addWidget() {
        applyLocal(
            (s) => {
                const id = crypto.randomUUID().slice(0, 4);
                s.draft.widgets[id] = {
                    id,
                    type: 'kpi',
                    title: 'New widget',
                    datasetId: null,
                    config: {},
                    tempCalc: null,
                    dirty: false,
                };
                s.draft.widgetOrder.push(id);
                s.ui.selectedWidgetId = id;
            },
            { immediate: true },
        );
    }

    function removeWidget(id: string) {
        applyLocal(
            (s) => {
                delete s.draft.widgets[id];
                if (s.draft.formulas) delete s.draft.formulas[id];
                s.draft.widgetOrder = s.draft.widgetOrder.filter((wId) => wId !== id);
                if (s.ui.selectedWidgetId === id) {
                    s.ui.selectedWidgetId = s.draft.widgetOrder[0] ?? null;
                }
                s.ui.openModals = (s.ui.openModals ?? []).filter(
                    (m) => m !== 'widget-config',
                );
            },
            { immediate: true },
        );
    }

    function handlePublish() {
        if (pendingPublish || !editable) return;
        const actionId = crypto.randomUUID().slice(0, 8);

        applyLocal(
            (s) => {
                s.pendingActions = [
                    ...(s.pendingActions ?? []),
                    {
                        id: actionId,
                        kind: 'publish',
                        step: `Publishing "${s.draft.title || 'Untitled'}"`,
                        startedAt: Date.now(),
                    },
                ];
            },
            { immediate: true },
        );

        setTimeout(() => {
            applyLocal(
                (s) => {
                    s.pendingActions = (s.pendingActions ?? []).filter(
                        (a) => a.id !== actionId,
                    );
                },
                { immediate: true },
            );
        }, 2000);
    }

    return (
        <main
            ref={scrollRef}
            onScroll={handleScroll}
            className="flex-1 p-8 overflow-y-auto h-screen"
        >
            <div className="max-w-3xl pb-64">
                {/* Header + Step Switcher */}
                <div className="flex items-center justify-between mb-6">
                    <div>
                        <h1 className="text-2xl font-bold">Dashboard Builder</h1>
                        <p className="text-sm text-slate-400">
                            Stage {stage} of 3 · Operational State Synced
                        </p>
                    </div>

                    <div className="flex gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800">
                        {[
                            { num: 1 as const, label: '1. Layout' },
                            { num: 2 as const, label: '2. Calculations' },
                            { num: 3 as const, label: '3. Review' },
                        ].map((step) => (
                            <button
                                key={step.num}
                                onClick={() => setStage(step.num)}
                                className={`px-3 py-1.5 rounded text-xs font-medium transition ${
                                    stage === step.num
                                        ? 'bg-emerald-600 text-white'
                                        : 'text-slate-400 hover:text-slate-200'
                                }`}
                            >
                                {step.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Active Pending Action Banner */}
                {pendingPublish && (
                    <div className="mb-6 flex items-center justify-between bg-amber-950/60 border border-amber-500/60 text-amber-200 rounded-lg px-4 py-3 text-sm">
                        <span>Publishing... ({pendingPublish.step})</span>
                        <button
                            onClick={() =>
                                applyLocal(
                                    (s) => {
                                        s.pendingActions = (s.pendingActions ?? []).filter(
                                            (a) => a.id !== pendingPublish.id,
                                        );
                                    },
                                    { immediate: true },
                                )
                            }
                            className="text-xs underline text-amber-300 hover:text-white"
                        >
                            Dismiss
                        </button>
                    </div>
                )}

                {/* STEP 1: LAYOUT */}
                {stage === 1 && (
                    <section className="space-y-6">
                        <div>
                            <label className="block text-xs text-slate-400 mb-1">
                                Dashboard Title
                            </label>
                            <input
                                value={op.draft.title}
                                disabled={!editable}
                                onChange={(e) => {
                                    const nextTitle = e.target.value;
                                    applyLocal((s) => {
                                        s.draft.title = nextTitle;
                                    });
                                }}
                                placeholder="Quarterly Operations Overview"
                                className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 focus:border-emerald-500 outline-none"
                            />
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-400">
                  Widgets ({op.draft.widgetOrder.length})
                </span>
                                <div className="flex gap-2">
                                    {selectedWidget && (
                                        <button
                                            onClick={() => toggleModal('widget-config', true)}
                                            className="bg-slate-700 hover:bg-slate-600 text-slate-100 text-xs font-semibold px-3 py-1.5 rounded"
                                        >
                                            Configure Widget
                                        </button>
                                    )}
                                    <button
                                        onClick={addWidget}
                                        disabled={!editable}
                                        className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold px-3 py-1.5 rounded"
                                    >
                                        + Add Widget
                                    </button>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-3">
                                {op.draft.widgetOrder.map((id) => {
                                    const w = op.draft.widgets[id];
                                    if (!w) return null;
                                    const isSelected = selectedId === id;
                                    return (
                                        <div
                                            key={id}
                                            onClick={() =>
                                                applyLocal(
                                                    (s) => {
                                                        s.ui.selectedWidgetId = id;
                                                    },
                                                    { immediate: true },
                                                )
                                            }
                                            className={`cursor-pointer rounded p-3 border transition ${
                                                isSelected
                                                    ? 'bg-slate-800 border-emerald-500'
                                                    : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                                            }`}
                                        >
                                            <div className="text-sm font-semibold truncate">
                                                {w.title || 'Untitled'}
                                            </div>
                                            <div className="text-[11px] text-slate-400 mt-1 uppercase">
                                                {w.type} · #{id}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Extra height blocks so scroll restoration is easy to test and demo */}
                        <div className="pt-8 space-y-3 border-t border-slate-800/70">
                            <div className="text-xs text-slate-500 uppercase tracking-wide">
                                Layout Preview Canvas
                            </div>
                            {[1, 2, 3].map((row) => (
                                <div
                                    key={row}
                                    className="h-32 rounded-lg border border-dashed border-slate-800 bg-slate-900/40 flex items-center justify-center text-xs text-slate-600"
                                >
                                    Grid Slot Row {row} · Scroll synced via nav.scroll.builder (
                                    {savedScroll}px)
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {/* STEP 2: CALCULATIONS */}
                {stage === 2 && (
                    <section className="space-y-4">
                        <div className="flex items-center justify-between">
                            <p className="text-xs text-slate-400">
                                400ms coalescer batches rapid keystrokes into a single patch.
                            </p>
                            {selectedWidget && (
                                <button
                                    onClick={() => toggleModal('widget-config', true)}
                                    className="bg-slate-700 hover:bg-slate-600 text-xs px-3 py-1.5 rounded"
                                >
                                    Configure Selected Widget
                                </button>
                            )}
                        </div>
                        {op.draft.widgetOrder.map((id) => {
                            const w = op.draft.widgets[id];
                            if (!w) return null;
                            const formula = op.draft.formulas?.[id] ?? '';
                            return (
                                <div
                                    key={id}
                                    className="bg-slate-900 border border-slate-800 rounded-lg p-4"
                                >
                                    <label className="block text-sm font-semibold mb-1">
                                        {w.title}{' '}
                                        <span className="text-xs text-slate-500 font-mono">
                      ({w.type} · #{id})
                    </span>
                                    </label>
                                    <textarea
                                        rows={3}
                                        value={formula}
                                        disabled={!editable}
                                        placeholder="e.g. SUM(revenue) / COUNT(orders)"
                                        onChange={(e) => {
                                            const nextFormula = e.target.value;
                                            applyLocal((s) => {
                                                if (!s.draft.formulas) s.draft.formulas = {};
                                                s.draft.formulas[id] = nextFormula;
                                            });
                                        }}
                                        className="w-full bg-slate-800 border border-slate-700 rounded p-2.5 text-sm font-mono focus:border-emerald-500 outline-none"
                                    />
                                </div>
                            );
                        })}
                    </section>
                )}

                {/* STEP 3: REVIEW & PUBLISH */}
                {stage === 3 && (
                    <section className="space-y-5">
                        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-3">
                            <div className="flex justify-between text-sm">
                                <span className="text-slate-400">Dashboard Title</span>
                                <span className="font-semibold">
                  {op.draft.title || 'Untitled'}
                </span>
                            </div>
                            <div className="flex justify-between text-sm">
                                <span className="text-slate-400">Total Widgets</span>
                                <span className="font-semibold">
                  {op.draft.widgetOrder.length}
                </span>
                            </div>
                            <div className="border-t border-slate-800 pt-3 space-y-2">
                                {op.draft.widgetOrder.map((id) => {
                                    const w = op.draft.widgets[id];
                                    if (!w) return null;
                                    return (
                                        <div
                                            key={id}
                                            className="flex justify-between text-xs font-mono bg-slate-950/60 px-3 py-2 rounded"
                                        >
                      <span>
                        {w.title} ({w.type})
                      </span>
                                            <span className="text-slate-400 truncate max-w-xs">
                        {op.draft.formulas?.[id] || 'No formula'}
                      </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <button
                            onClick={handlePublish}
                            disabled={!editable || Boolean(pendingPublish)}
                            className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold px-5 py-2.5 rounded-lg"
                        >
                            {pendingPublish ? 'Publishing...' : 'Publish Dashboard'}
                        </button>
                    </section>
                )}

                {/* Footer Navigation */}
                <div className="mt-8 pt-4 border-t border-slate-800 flex justify-between">
                    <button
                        onClick={() => setStage((stage - 1) as 1 | 2 | 3)}
                        disabled={stage === 1}
                        className="bg-slate-800 hover:bg-slate-700 disabled:opacity-30 rounded px-4 py-2 text-sm"
                    >
                        Back
                    </button>
                    {stage < 3 && (
                        <button
                            onClick={() => setStage((stage + 1) as 1 | 2 | 3)}
                            className="bg-slate-700 hover:bg-slate-600 rounded px-4 py-2 text-sm"
                        >
                            Next Stage
                        </button>
                    )}
                </div>
            </div>

            {/* Synced Configure Widget Modal (driven by ui.openModals) */}
            {configModalOpen && selectedWidget && (
                <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-40">
                    <div className="bg-slate-900 border border-slate-700 rounded-lg max-w-md w-full p-5 space-y-4">
                        <div className="flex items-center justify-between">
                            <h2 className="text-base font-bold text-emerald-400">
                                Configure Widget (#{selectedWidget.id})
                            </h2>
                            <button
                                onClick={() => toggleModal('widget-config', false)}
                                className="text-xs text-slate-400 hover:text-white"
                            >
                                Close
                            </button>
                        </div>

                        <div>
                            <label className="block text-xs text-slate-400 mb-1">
                                Widget Title
                            </label>
                            <input
                                value={selectedWidget.title}
                                disabled={!editable}
                                onChange={(e) => {
                                    const nextTitle = e.target.value;
                                    const targetId = selectedWidget.id;
                                    applyLocal((s) => {
                                        if (s.draft.widgets[targetId]) {
                                            s.draft.widgets[targetId].title = nextTitle;
                                        }
                                    });
                                }}
                                className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-sm focus:border-emerald-500 outline-none"
                            />
                        </div>

                        <div>
                            <label className="block text-xs text-slate-400 mb-1">
                                Widget Type
                            </label>
                            <select
                                value={selectedWidget.type}
                                disabled={!editable}
                                onChange={(e) => {
                                    const nextType = e.target.value as WidgetType;
                                    const targetId = selectedWidget.id;
                                    applyLocal(
                                        (s) => {
                                            if (s.draft.widgets[targetId]) {
                                                s.draft.widgets[targetId].type = nextType;
                                            }
                                        },
                                        { immediate: true },
                                    );
                                }}
                                className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-sm focus:border-emerald-500 outline-none"
                            >
                                {WIDGET_TYPES.map((t) => (
                                    <option key={t} value={t}>
                                        {t.toUpperCase()}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex justify-between pt-2 border-t border-slate-800">
                            <button
                                onClick={() => removeWidget(selectedWidget.id)}
                                disabled={!editable}
                                className="text-xs text-red-400 hover:text-red-300"
                            >
                                Delete Widget
                            </button>
                            <button
                                onClick={() => toggleModal('widget-config', false)}
                                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-1.5 rounded"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </main>
    );
}