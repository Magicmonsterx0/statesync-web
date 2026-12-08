# Architectural Decision Records (ADRs) — StateSync Web

## ADR-001: Send Window = 1 (Sequential Outbox Drain)
- **Decision:** Flush queued patches from IndexedDB strictly one at a time (`clientSeq` order), waiting for each `PatchAck` before sending the next.
- **Why:** Prevents out-of-order version skew on the server and simplifies idempotency (`patchId` deduplication) and conflict halting. When a conflict occurs on patch N, patch N+1 never leaks through.
- **Trade-off:** Slightly higher round-trip latency on large offline backlogs, mitigated by the 400ms client-side coalescer.

## ADR-002: Arrays Are Atomic
- **Decision:** The state diff engine treats arrays (e.g., `draft.widgetOrder`, `ui.openModals`) as atomic replacement values rather than index-based operational transforms.
- **Why:** Avoids index-shift corruption during offline concurrent edits while keeping the diff/patch engine deterministic and auditable. Conflict resolution supports set-union merging for arrays.

## ADR-003: Atomic Conflict Rejection
- **Decision:** If any op in a patch overlaps a foreign path modified since `baseVersion`, the entire patch is rejected as a conflict; non-overlapping ops from the same patch are stored as `pendingOps` and applied once the user resolves the overlapping paths.
- **Why:** Prevents half-applied operational states (e.g., a widget added to `widgetOrder` whose config failed to apply).

## ADR-004: `scope: 'local'` for Scroll and Ephemeral UI
- **Decision:** High-frequency viewport state (`nav.scroll`) is tagged `scope: 'local'`. The server persists it in `SessionState` for cold cross-device hydration, but `socket.ts` skips live broadcasts to already-open peer sessions.
- **Why:** Opening Device B restores the exact scroll position without yanking an active peer's screen while they are scrolling.

## ADR-005: Capture via Store Subscription + Suppression Flag
- **Decision:** Operational edits flow through `applyLocal`, diffed against a baseline in a single Zustand subscription with a 400ms coalescer. Remote updates increment a `suppressing` counter inside `applyRemote` so incoming patches are never re-emitted as local diffs.
- **Why:** Eliminates echo loops and keeps UI components free of sync boilerplate.

## ADR-006: No MongoDB Multi-Document Transactions on the Hot Path
- **Decision:** Use single-document Compare-And-Swap (`findOneAndUpdate({ sessionId, version: expected }, { $inc: { version: 1 } })`) with up to 3 retries instead of multi-document transactions.
- **Why:** Works on any standalone or free-tier Atlas cluster, avoids transaction lock contention, and keeps patch application fast and deterministic.

## ADR-007: Multi-Tab Takeover Fallback (Web Locks + BroadcastChannel)
- **Decision:** Elect a single active leader tab per browser profile using `navigator.locks.request('statesync:leader')`. Secondary tabs render a blocking screen with a `[Take Over]` button that steals the lock and disconnects the displaced tab.
- **Why:** Prevents two tabs sharing one IndexedDB outbox from racing each other on flush.

## ADR-008: Folder-by-Concern, Direct Imports (No Barrels)
- **Decision:** Organize backend code by responsibility (`models/`, `sync/`) and import modules directly rather than through `index.ts` barrels (keeping a single boundary barrel only in `@statesync/shared`).
- **Why:** Eliminates Node.js ESM circular initialization crashes (`Cannot access before initialization`) and keeps the dependency graph strictly one-way (`models ← sync ← socket/routes`).