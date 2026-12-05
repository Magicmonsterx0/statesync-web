import { useBoot } from './boot/useBoot';
import { HydrationGate } from './ui/HydrationGate';
import { Inspector } from './ui/Inspector';
import { ConflictModal } from './ui/ConflictModal';
import { BuilderPage } from './builder/BuilderPage';

export default function App() {
    useBoot();
    return (
        <div className="min-h-screen flex">
            <HydrationGate>
                <BuilderPage />
                <Inspector />
                <ConflictModal />
            </HydrationGate>
        </div>
    );
}