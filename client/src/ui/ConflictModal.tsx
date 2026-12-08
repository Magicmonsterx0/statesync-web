import { useStore } from '../store/store';
import { db } from '../vault/db';
import { controller } from '../sync/controller';
import { useEffect, useState } from 'react';
import type { ConflictRecord } from '@statesync/shared';

export function ConflictModal() {
    const blocked = useStore((s) => s.runtime.syncStatus === 'CONFLICT_BLOCKED');
    const [conflict, setConflict] = useState<ConflictRecord | null>(null);
    const [choices, setChoices] = useState<Record<string, 'local' | 'server'>>({});

    useEffect(() => {
        if (!blocked) { setConflict(null); return; }
        db.conflicts.filter((c) => c.resolved === 0).first().then((c) => setConflict(c?.conflict ?? null));
    }, [blocked]);

    if (!blocked || !conflict) return null;

    async function apply() {
        const resolution = conflict!.conflicts.map((c) => ({ path: c.path, choice: choices[c.path] || 'server' }));
        await controller.resolve(conflict!.conflictId, conflict!.patchId, resolution);
    }

    return (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-lg max-w-2xl w-full max-h-[80vh] overflow-y-auto">
                <div className="p-4 border-b border-slate-800">
                    <div className="text-lg font-bold">Conflict — pick per path</div>
                    <div className="text-xs text-slate-400">These paths were edited on another device while you were offline.</div>
                </div>
                <div className="p-4 space-y-3">
                    {conflict.conflicts.map((c) => (
                        <div key={c.path} className="bg-slate-800/50 rounded p-3">
                            <div className="text-xs text-amber-400 mb-2">{c.path}</div>
                            <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                                <label className={`cursor-pointer p-2 rounded border ${choices[c.path] !== 'server' ? 'border-amber-500 bg-amber-900/20' : 'border-slate-700'}`}>
                                    <input type="radio" name={c.path} checked={choices[c.path] !== 'server'}
                                           onChange={() => setChoices({ ...choices, [c.path]: 'local' })} className="mr-2" />
                                    <span className="text-slate-400">Local</span>
                                    <pre className="mt-1 whitespace-pre-wrap break-all">{JSON.stringify(c.localValue)}</pre>
                                </label>
                                <label className={`cursor-pointer p-2 rounded border ${choices[c.path] === 'server' ? 'border-amber-500 bg-amber-900/20' : 'border-slate-700'}`}>
                                    <input type="radio" name={c.path} checked={choices[c.path] === 'server'}
                                           onChange={() => setChoices({ ...choices, [c.path]: 'server' })} className="mr-2" />
                                    <span className="text-slate-400">Server</span>
                                    <pre className="mt-1 whitespace-pre-wrap break-all">{JSON.stringify(c.serverValue)}</pre>
                                </label>
                            </div>
                        </div>
                    ))}
                </div>
                <div className="p-4 border-t border-slate-800 flex gap-2 justify-end">
                    <button onClick={apply} className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded px-4 py-2">Apply</button>
                </div>
            </div>
        </div>
    );
}