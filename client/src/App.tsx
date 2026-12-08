import { useBoot } from './boot/useBoot';
import { HydrationGate } from './ui/HydrationGate';
import { ResumeBanner } from './ui/ResumeBanner';
import { Inspector } from './ui/Inspector';
import { ConflictModal } from './ui/ConflictModal';
import { BuilderPage } from './builder/BuilderPage';

export default function App() {
    useBoot();
    return (
        <div className="min-h-screen flex">
            <HydrationGate>
                <div className="flex-1 flex flex-col min-w-0">
                    <ResumeBanner />
                    <BuilderPage />
                </div>
                <Inspector />
                <ConflictModal />
            </HydrationGate>
        </div>
    );
}