# StateSync Web

A deterministic, offline-first operational state synchronization engine built with React, TypeScript, Zustand, Dexie (IndexedDB), Socket.IO, Express, and MongoDB.

StateSync Web keeps complex multi-step workspace state—drafts, widgets, formulas, workflow stages, open modals, scroll position, and in-flight pending actions—continuously synchronized across tabs, refreshes, crashes, network drops, and devices with **no Save button required**.

---

Live link: https://client-dusky-two-87.vercel.app

## Core Capabilities

* **Zero-Save Operational Sync:** Every local edit mutates an optimistic Zustand store and emits minimal JSON path diffs (`set` / `del`) against a versioned operational state schema.
* **400ms Keystroke Coalescing:** Rapid typing in titles and formula editors is batched into a single patch after 400ms of inactivity, while structural actions (adding widgets, switching stages, toggling modals) flush immediately.
* **Crash & Reload Recovery:** Unacknowledged patches persist in an IndexedDB outbox (`Dexie`) and survive hard tab closes (`Ctrl + W`). Any `inflight` patches interrupted mid-flush automatically reset to `queued` on boot and replay in chronological order.
* **Cross-Device Hydration & Resume Banner:** Opening an active session URL on another device or Incognito window hydrates the exact operational state—including workflow stage, open modals (`ui.openModals`), scroll offset (`nav.scroll.builder`), and a Resume Banner showing which device last edited the session.
* **Offline Queue & Flapping Resilience:** Built-in network drop simulation (`Simulate network drop (8s)`) queues edits locally (`OFFLINE_QUEUED`), reconnects via `session:join` with `missedPatches` catch-up, and drains the outbox sequentially without duplicating patches during flapping connections.
* **Deterministic Conflict Resolution:** Non-overlapping concurrent edits silently rebase on the server. Same-path concurrent edits trigger a structured `ConflictModal` allowing per-path resolution (**Keep Local**, **Take Server**, or **Merge**) with immediate convergence across all connected peers.
* **Multi-Tab Leader Election:** Prevents split-brain IndexedDB outbox writes when the same session is opened in multiple tabs within the same browser. Secondary tabs enter a standby screen with one-click **Take Over This Tab** handoff.
* **Stale Session Guard:** Detects sessions inactive for more than 72 hours (testable via `&simulateStale=1`) and prompts the user to **Resume** or **Start Fresh**.
* **Live StateSync Inspector:** Built-in developer panel displaying sync status (`BOOTING` → `ONLINE_SYNCED` / `OFFLINE_QUEUED` / `FLUSHING_OUTBOX` / `CONFLICT_BLOCKED`), `version`, `acked`, `outbox` depth, active peers, live event log, and raw operational State JSON.

---

## Architecture & Tech Stack

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Shared (`@statesync/shared`)** | TypeScript | Operational state types, `seedState()`, path diffing (`diff`), path appliers (`setPath`, `delPath`), patch validation |
| **Client (`@statesync/client`)** | React, Vite, Tailwind CSS, Zustand, Dexie, Socket.IO Client | 3-step Dashboard Builder, 400ms coalescer, IndexedDB outbox & snapshot vault, multi-tab leader lock, Inspector & Conflict Modal |
| **Server (`@statesync/server`)** | Node.js, Express, Socket.IO, Mongoose, MongoDB Atlas | Authoritative versioned state store (`SessionState`), immutable `PatchLog`, optimistic concurrency, rebase/conflict engine, peer broadcast |

### Sync Data Flow

1. **Local Edit:** UI calls `applyLocal(mutator, opts)` on the Zustand store (`client/src/store/store.ts`).
2. **Coalesce & Persist:** The subscriber computes a diff against the previous baseline (immediately or after 400ms) and writes a `StatePatch` into Dexie `db.outbox`.
3. **Transmit:** `controller.ts` sends queued patches over Socket.IO (`state:patch`) with `baseVersion` and `patchId`.
4. **Apply or Detect Conflict:** Server `applyPatch.ts` verifies role permissions and version continuity. Clean or non-overlapping edits increment `version`, log to `PatchLog`, and broadcast `state:patch:broadcast` to peers. Overlapping same-path edits return a conflict payload.
5. **Converge:** Acknowledged patches are removed from `db.outbox`. Conflicts open `ConflictModal`, and `state:resolve` commits the winning ops to MongoDB and broadcasts them to all peers.

### Monorepo Structure

The codebase follows a **folder-by-concern** structure with explicit file imports (no barrel exports):

```text
statesync-web/
├── client/
│   └── src/
│       ├── boot/         # Session auth, hydration, inflight recovery, stale check
│       ├── builder/      # 3-step Dashboard Builder (Layout, Calculations, Review)
│       ├── lib/          # REST API client
│       ├── store/        # Zustand operational + runtime store & 400ms coalescer
│       ├── sync/         # Socket.IO SyncController & multi-tab leader election
│       ├── ui/           # HydrationGate, ResumeBanner, Inspector, ConflictModal
│       ├── vault/        # Dexie IndexedDB schema (outbox, snapshots, deviceMeta)
│       └── App.tsx
├── server/
│   └── src/
│       ├── models/       # Mongoose schemas (SessionState, PatchLog)
│       ├── sync/         # applyPatch, resolveConflict, rebase logic
│       ├── auth.ts       # Token signing & verification
│       ├── socket.ts     # Socket.IO session:join, state:patch, state:resolve
│       └── index.ts      # Express + Socket.IO server entry
├── shared/
│   └── src/              # Shared types, seedState, diff, path utilities
├── DECISIONS.md          # Architecture Decision Records (ADRs)
└── README.md
