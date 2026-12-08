import { useState } from 'react';
import { useStore } from '../store/store';

export function ResumeBanner() {
    const lastWriter = useStore((s) => s.runtime.lastWriter);
    const deviceId = useStore((s) => s.runtime.deviceId);
    const version = useStore((s) => s.runtime.version);
    const [dismissedAt, setDismissedAt] = useState<number | null>(null);

    if (!lastWriter || !lastWriter.deviceId) return null;
    if (lastWriter.deviceId === deviceId) return null;
    if (dismissedAt === lastWriter.at) return null;

    const label = lastWriter.deviceName || `Device ${lastWriter.deviceId.slice(0, 6)}`;
    const time = lastWriter.at
        ? new Date(lastWriter.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : '';

    return (
        <div className="bg-emerald-950/90 border-b border-emerald-700/60 px-6 py-2.5 flex items-center justify-between text-xs text-emerald-200">
            <div>
                <span className="font-bold text-emerald-400">Resumed from {label}</span>
                <span className="text-emerald-300/80 ml-2">
          Synced at v{version} {time ? `· ${time}` : ''}
        </span>
            </div>
            <button
                onClick={() => setDismissedAt(lastWriter.at)}
                className="text-emerald-300 hover:text-white underline"
            >
                Dismiss
            </button>
        </div>
    );
}