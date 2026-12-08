import { useStore, type SyncStatus } from '../store/store';
import { controller } from '../sync/controller';

const STATUS_STYLE: Record<SyncStatus, string> = {
    BOOTING: 'bg-slate-700 text-slate-200',
    HYDRATING: 'bg-blue-900 text-blue-200',
    ONLINE_SYNCED: 'bg-emerald-900 text-emerald-300',
    OFFLINE_QUEUED: 'bg-amber-900 text-amber-300',
    RECONNECTING: 'bg-purple-900 text-purple-200',
    FLUSHING_OUTBOX: 'bg-cyan-900 text-cyan-200',
    CONFLICT_BLOCKED: 'bg-red-900 text-red-200',
};

export function Inspector() {
    const rt = useStore((s) => s.runtime);
    const op = useStore((s) => s.operational);

    return (
        <aside className="w-96 shrink-0 border-l border-slate-800 bg-slate-900 h-screen overflow-y-auto text-xs font-mono">
            <div className="p-3 border-b border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-sm">StateSync Inspector</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${STATUS_STYLE[rt.syncStatus]}`}>
            {rt.syncStatus}
          </span>
                </div>

                <Row label="version" value={`v${rt.version}`} />
                <Row label="lastAcked" value={`v${rt.lastAckedVersion}`} />
                <Row label="outbox" value={String(rt.outboxDepth)} highlight={rt.outboxDepth > 0} />
                <Row label="device" value={`${rt.deviceName} · ${rt.deviceId.slice(0, 8)}`} />
                <Row label="role" value={rt.role} />
                <Row label="session" value={rt.sessionId.slice(0, 12)} />
                {rt.lastWriter?.deviceId && (
                    <Row
                        label="lastWriter"
                        value={rt.lastWriter.deviceName || rt.lastWriter.deviceId.slice(0, 8)}
                    />
                )}

                <button
                    onClick={() => controller.simulateDrop(8000)}
                    className="mt-2 w-full bg-amber-600 hover:bg-amber-500 text-black font-bold rounded px-2 py-1.5"
                >
                    Simulate network drop (8s)
                </button>
            </div>

            <div className="p-3 border-b border-slate-800">
                <div className="text-slate-400 mb-1">Peers ({rt.peers.length})</div>
                {rt.peers.length === 0 && <div className="text-slate-600">—</div>}
                {rt.peers.map((p) => (
                    <div key={p.deviceId}>
                        {p.deviceName} · {p.deviceId.slice(0, 6)}
                    </div>
                ))}
            </div>

            <div className="p-3 border-b border-slate-800 max-h-48 overflow-y-auto">
                <div className="text-slate-400 mb-1">Sync Event Log</div>
                {rt.log.length === 0 && <div className="text-slate-600">—</div>}
                {rt.log.map((l, i) => (
                    <div
                        key={i}
                        className={
                            l.startsWith('!')
                                ? 'text-amber-400'
                                : l.startsWith('✓')
                                    ? 'text-emerald-300 font-bold'
                                    : 'text-emerald-400'
                        }
                    >
                        {l}
                    </div>
                ))}
            </div>

            <div className="p-3">
                <div className="text-slate-400 mb-1">Operational State JSON</div>
                <pre className="whitespace-pre-wrap break-all text-[10px] leading-tight text-slate-300">
          {JSON.stringify(op, null, 1)}
        </pre>
            </div>
        </aside>
    );
}

function Row({
                 label,
                 value,
                 highlight = false,
             }: {
    label: string;
    value: string;
    highlight?: boolean;
}) {
    return (
        <div className="flex justify-between gap-2">
            <span className="text-slate-400">{label}</span>
            <span className={`truncate ${highlight ? 'text-amber-400 font-bold' : 'text-slate-100'}`}>
        {value}
      </span>
        </div>
    );
}