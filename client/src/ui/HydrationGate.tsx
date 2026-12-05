import { useStore } from '../store/store';

export function HydrationGate({ children }: { children: React.ReactNode }) {
    const hydrated = useStore((s) => s.runtime.hydrated);
    const lastError = useStore((s) => s.runtime.lastError);
    if (lastError) return <div className="p-8 text-red-400">Boot failed: {lastError}</div>;
    if (!hydrated) return <div className="p-8 text-slate-400">Hydrating session…</div>;
    return <>{children}</>;
}