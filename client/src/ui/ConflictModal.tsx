import { useEffect, useState } from 'react';
import { useStore } from '../store/store';
import { db } from '../vault/db';
import { controller } from '../sync/controller';
import type { ConflictRecord } from '@statesync/shared';

type Choice = 'local' | 'server' | 'merge';

function computeDefaultMerge(localVal: unknown, serverVal: unknown): unknown {
    if (typeof localVal === 'string' && typeof serverVal === 'string') {
        return `${serverVal} / ${localVal}`;
    }
    if (Array.isArray(localVal) && Array.isArray(serverVal)) {
        return Array.from(new Set([...serverVal, ...localVal]));
    }
    return localVal;
}

export function ConflictModal() {
    const blocked = useStore((s) => s.runtime.syncStatus === 'CONFLICT_BLOCKED');
    const [conflict, setConflict] = useState<ConflictRecord | null>(null);
    const [choices, setChoices] = useState<Record<string, Choice>>({});
    const [mergedValues, setMergedValues] = useState<Record<string, unknown>>({});
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!blocked) {
            setConflict(null);
            setChoices({});
            setMergedValues({});
            return;
        }

        db.conflicts
            .filter((c) => c.resolved === 0)
            .first()
            .then((row) => {
                if (!row) return;
                setConflict(row.conflict);
                const initChoices: Record<string, Choice> = {};
                const initMerged: Record<string, unknown> = {};
                for (const c of row.conflict.conflicts) {
                    initChoices[c.path] = 'local';
                    initMerged[c.path] = computeDefaultMerge(c.localValue, c.serverValue);
                }
                setChoices(initChoices);
                setMergedValues(initMerged);
            });
    }, [blocked]);

    if (!blocked || !conflict) return null;

    async function apply() {
        setSubmitting(true);
        try {
            const resolution = conflict!.conflicts.map((c) => {
                const choice = choices[c.path] || 'server';
                if (choice === 'merge') {
                    return {
                        path: c.path,
                        choice: 'merge' as const,
                        mergedValue: mergedValues[c.path],
                    };
                }
                return { path: c.path, choice };
            });

            await controller.resolve(conflict!.conflictId, conflict!.patchId, resolution);
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-red-700/60 rounded-lg max-w-2xl w-full max-h-[85vh] overflow-y-auto shadow-2xl">
                <div className="p-4 border-b border-slate-800">
                    <div className="text-lg font-bold text-red-400">
                        Sync Conflict — Resolve Per Path
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                        Another device modified the same path(s) while you were offline (checked against v
                        {conflict.checkedAgainstVersion}). Outbox is paused until resolved.
                    </div>
                </div>

                <div className="p-4 space-y-4">
                    {conflict.conflicts.map((c) => {
                        const selected = choices[c.path] || 'local';
                        const canMerge =
                            (typeof c.localValue === 'string' && typeof c.serverValue === 'string') ||
                            (Array.isArray(c.localValue) && Array.isArray(c.serverValue));
                        const isArrayMerge = Array.isArray(c.localValue) && Array.isArray(c.serverValue);

                        return (
                            <div key={c.path} className="bg-slate-800/60 border border-slate-700 rounded p-3 space-y-3">
                                <div className="text-xs font-mono text-amber-400 font-bold">{c.path}</div>

                                <div className={`grid gap-2 text-xs font-mono ${canMerge ? 'grid-cols-3' : 'grid-cols-2'}`}>
                                    <label
                                        className={`cursor-pointer p-2.5 rounded border ${
                                            selected === 'local'
                                                ? 'border-emerald-500 bg-emerald-950/40'
                                                : 'border-slate-700 bg-slate-900/50'
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name={c.path}
                                            checked={selected === 'local'}
                                            onChange={() => setChoices({ ...choices, [c.path]: 'local' })}
                                            className="mr-1.5"
                                        />
                                        <span className="text-slate-300 font-bold">Keep Local</span>
                                        <pre className="mt-1.5 whitespace-pre-wrap break-all text-slate-200">
                      {JSON.stringify(c.localValue)}
                    </pre>
                                    </label>

                                    <label
                                        className={`cursor-pointer p-2.5 rounded border ${
                                            selected === 'server'
                                                ? 'border-emerald-500 bg-emerald-950/40'
                                                : 'border-slate-700 bg-slate-900/50'
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name={c.path}
                                            checked={selected === 'server'}
                                            onChange={() => setChoices({ ...choices, [c.path]: 'server' })}
                                            className="mr-1.5"
                                        />
                                        <span className="text-slate-300 font-bold">Keep Server</span>
                                        <pre className="mt-1.5 whitespace-pre-wrap break-all text-slate-200">
                      {JSON.stringify(c.serverValue)}
                    </pre>
                                    </label>

                                    {canMerge && (
                                        <label
                                            className={`cursor-pointer p-2.5 rounded border ${
                                                selected === 'merge'
                                                    ? 'border-emerald-500 bg-emerald-950/40'
                                                    : 'border-slate-700 bg-slate-900/50'
                                            }`}
                                        >
                                            <input
                                                type="radio"
                                                name={c.path}
                                                checked={selected === 'merge'}
                                                onChange={() => setChoices({ ...choices, [c.path]: 'merge' })}
                                                className="mr-1.5"
                                            />
                                            <span className="text-slate-300 font-bold">Merge</span>
                                            <div className="mt-1.5 text-[11px] text-slate-400">
                                                {isArrayMerge ? 'Union of both arrays' : 'Edit combined text below'}
                                            </div>
                                        </label>
                                    )}
                                </div>

                                {selected === 'merge' && canMerge && (
                                    <div className="pt-1">
                                        {isArrayMerge ? (
                                            <pre className="bg-slate-950 border border-slate-700 rounded p-2 text-xs text-emerald-300 font-mono">
                        {JSON.stringify(mergedValues[c.path], null, 2)}
                      </pre>
                                        ) : (
                                            <textarea
                                                rows={2}
                                                value={String(mergedValues[c.path] ?? '')}
                                                onChange={(e) =>
                                                    setMergedValues({ ...mergedValues, [c.path]: e.target.value })
                                                }
                                                className="w-full bg-slate-950 border border-emerald-600 rounded p-2 text-xs font-mono text-slate-100 outline-none"
                                            />
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                <div className="p-4 border-t border-slate-800 flex justify-end">
                    <button
                        onClick={apply}
                        disabled={submitting}
                        className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold rounded px-5 py-2 text-sm"
                    >
                        {submitting ? 'Resolving...' : 'Apply Resolution'}
                    </button>
                </div>
            </div>
        </div>
    );
}