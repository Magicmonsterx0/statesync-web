import { useEffect, useState } from 'react';
import { controller } from './controller';

export type LeaderState = 'checking' | 'leader' | 'standby';

const LOCK_NAME = 'statesync:leader';
const CHANNEL_NAME = 'statesync:leader:bc';

export function useTabLeader() {
    const [status, setStatus] = useState<LeaderState>('checking');
    const [releaseFn, setReleaseFn] = useState<(() => void) | null>(null);

    async function claimLock(steal: boolean) {
        if (!('locks' in navigator)) {
            setStatus('leader');
            return;
        }

        if (steal) {
            const bc = new BroadcastChannel(CHANNEL_NAME);
            bc.postMessage({ type: 'TAKE_OVER' });
            bc.close();
        }

        navigator.locks
            .request(
                LOCK_NAME,
                steal ? { steal: true } : { ifAvailable: true },
                (lock) => {
                    if (!lock) {
                        setStatus('standby');
                        return;
                    }
                    setStatus('leader');
                    return new Promise<void>((resolve) => {
                        setReleaseFn(() => resolve);
                    });
                },
            )
            .catch(() => {
                setStatus('standby');
            });
    }

    useEffect(() => {
        claimLock(false);

        const bc = new BroadcastChannel(CHANNEL_NAME);
        bc.onmessage = (e) => {
            if (e.data?.type === 'TAKE_OVER') {
                controller.disconnect();
                setStatus('standby');
                setReleaseFn((prev) => {
                    prev?.();
                    return null;
                });
            }
        };

        return () => {
            bc.close();
            setReleaseFn((prev) => {
                prev?.();
                return null;
            });
        };
    }, []);

    return {
        status,
        takeOver: () => claimLock(true),
    };
}