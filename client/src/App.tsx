import { useBoot } from './boot/useBoot';
import { useTabLeader } from './sync/leader';
import { useStore, updateRuntime } from './store/store';
import { seedState } from '@statesync/shared';
import { HydrationGate } from './ui/HydrationGate';
import { ResumeBanner } from './ui/ResumeBanner';
import { Inspector } from './ui/Inspector';
import { ConflictModal } from './ui/ConflictModal';
import { BuilderPage } from './builder/BuilderPage';

function StaleSessionPrompt() {
    const stale = useStore((s) => s.runtime.staleSession);
    const applyLocal = useStore((s) => s.applyLocal);

    if (!stale) return null;

    const daysAgo = Math.max(
        3,
        Math.floor((Date.now() - stale.lastActiveAt) / (1000 * 60 * 60 * 24)),
    );

    return (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-slate-700 rounded-lg max-w-md w-full p-5 space-y-4">
                <div className="text-base font-bold text-slate-100">
                    Stale Session Detected
                </div>
                <p className="text-sm text-slate-400">
                    This dashboard was last active {daysAgo} days ago. Would you like to
                    resume your unsaved operational state or start fresh?
                </p>
                <div className="flex justify-end gap-2 pt-2">
                    <button
                        onClick={() => {
                            const fresh = seedState();
                            applyLocal(
                                (s) => {
                                    s.draft = fresh.draft;
                                    s.workflow = fresh.workflow;
                                    s.ui = fresh.ui;
                                    s.nav = fresh.nav;
                                    s.pendingActions = [];
                                },
                                { immediate: true },
                            );
                            updateRuntime({ staleSession: null });
                        }}
                        className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-4 py-2 rounded"
                    >
                        Start Fresh
                    </button>
                    <button
                        onClick={() => updateRuntime({ staleSession: null })}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2 rounded"
                    >
                        Resume
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function App() {
    const { status, takeOver } = useTabLeader();
    useBoot(status === 'leader');

    if (status === 'checking') {
        return <div className="p-8 text-slate-400">Checking active tabs...</div>;
    }

    if (status === 'standby') {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-950 p-6">
                <div className="bg-slate-900 border border-slate-700 rounded-lg max-w-md w-full p-6 text-center space-y-4">
                    <h1 className="text-lg font-bold text-slate-100">
                        Session Open in Another Tab
                    </h1>
                    <p className="text-sm text-slate-400">
                        To prevent split-brain IndexedDB outbox writes, only one tab per
                        browser can own the sync lock at a time.
                    </p>
                    <button
                        onClick={takeOver}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm px-5 py-2.5 rounded-lg"
                    >
                        Take Over This Tab
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex">
            <HydrationGate>
                <div className="flex-1 flex flex-col min-w-0">
                    <ResumeBanner />
                    <BuilderPage />
                </div>
                <Inspector />
                <ConflictModal />
                <StaleSessionPrompt />
            </HydrationGate>
        </div>
    );
}