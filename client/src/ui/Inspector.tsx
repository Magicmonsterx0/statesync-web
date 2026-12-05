import { useStore } from '../store/store';
import { controller } from '../sync/controller';

export function Inspector() {
    const rt = useStore((s) => s.runtime);
    const op = useStore((s) => s.operational);
    return (
        <aside className="w-96 shrink-0 border-l border-slate-800 bg-slate-900 overflow-y-auto text-xs font-mono">
            <div className="p-3 border-b border-slate-800">
                <div className="font-bold text-sm mb-2">StateSync Inspector</div>
                <Row label="status" value={rt.syncStatus} />
                <Row label="version" value={String(rt.version)} />
                <Row label="acked" value={String(rt.lastAckedVersion)} />
                <Row label="outbox" value={String(rt.outboxDepth)} />
                <Row label="device" value={`${rt.deviceName} · ${rt.deviceId.slice(0, 8)}`} />
                <Row label="role" value={rt.role} />
                <Row label="session" value={rt.sessionId.slice(0, 12)} />
                {rt.lastWriter && (
                    <Row label="lastWriter" value={`${rt.lastWriter.deviceName} · v${rt.lastWriter.at ? '' : ''}`} />
                )}
                <button
                    onClick={() => controller.simulateDrop(8000)}
                    className="mt-2 w-full bg-amber-600 hover:bg-amber-500 text-black font-bold rounded px-2 py-1"
                >
                    Simulate network drop (8s)
                </button>
            </div>
            <div className="p-3 border-b border-slate-800">
                <div className="text-slate-400 mb-1">Peers</div>
                {rt.peers.length === 0 && <div className="text-slate-600">—</div>}
                {rt.peers.map((p) => (
                    <div key={p.deviceId}>{p.deviceName} · {p.deviceId.slice(0, 6)}</div>
                ))}
            </div>
            <div className="p-3 border-b border-slate-800 max-h-40 overflow-y-auto">
                <div className="text-slate-400 mb-1">Log</div>
                {rt.log.length === 0 && <div className="text-slate-600">—</div>}
                {rt.log.map((l, i) => <div key={i} className="text-emerald-400">{l}</div>)}
            </div>
            <div className="p-3">
                <div className="text-slate-400 mb-1">State JSON</div>
                <pre className="whitespace-pre-wrap break-all text-[10px] leading-tight">{JSON.stringify(op, null, 1)}</pre>
            </div>
        </aside>
    );
}

function Row({ label, value }: { label: string; value: string }) {
    return <div className="flex justify-between gap-2"><span className="text-slate-400">{label}</span><span className="text-slate-100 truncate">{value}</span></div>;
}