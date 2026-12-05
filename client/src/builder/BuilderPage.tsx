import { useStore } from '../store/store';

export function BuilderPage() {
    const op = useStore((s) => s.operational);
    const applyLocal = useStore((s) => s.applyLocal);
    const editable = useStore((s) => s.runtime.role !== 'viewer');

    return (
        <main className="flex-1 p-8 overflow-y-auto">
            <div className="max-w-3xl">
                <h1 className="text-2xl font-bold mb-1">Dashboard builder</h1>
                <p className="text-sm text-slate-400 mb-6">Stage {op.workflow.stage} of 3 · step 1 (Layout)</p>

                <label className="block text-xs text-slate-400 mb-1">Dashboard title</label>
                <input
                    value={op.draft.title}
                    disabled={!editable}
                    onChange={(e) => applyLocal((s) => { s.draft.title = e.target.value; })}
                    className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 mb-4 focus:border-emerald-500 outline-none"
                />

                <div className="grid grid-cols-3 gap-3">
                    {op.draft.widgetOrder.map((id) => {
                        const w = op.draft.widgets[id];
                        return (
                            <div key={id} className="bg-slate-800 border border-slate-700 rounded p-3">
                                <label className="block text-[10px] text-slate-400 mb-1">Widget title</label>
                                <input
                                    value={w.title}
                                    disabled={!editable}
                                    onChange={(e) => applyLocal((s) => { s.draft.widgets[id].title = e.target.value; })}
                                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-sm focus:border-emerald-500 outline-none"
                                />
                                <div className="text-[10px] text-slate-500 mt-2">{w.type}</div>
                            </div>
                        );
                    })}
                </div>

                <div className="mt-6 flex gap-2">
                    <button
                        onClick={() => applyLocal((s) => { s.workflow.stage = s.workflow.stage === 3 ? 1 : (s.workflow.stage + 1) as 1 | 2 | 3; })}
                        className="bg-slate-700 hover:bg-slate-600 rounded px-4 py-2 text-sm"
                    >
                        Next stage →
                    </button>
                </div>
            </div>
        </main>
    );
}