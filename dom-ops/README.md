# DOM-Ops & Reconciliation Benchmark Suite (`dom-ops/`)

This standalone client-side benchmark harness mirrors the exact DOM-operation, deep-tree, concurrent-interruption, and V8 heap workloads used in **`facebook/react#38863`** (Sebastian McKenzie — permanent fiber tree + resumable renders) and **`aidenybai/react#1`** (Aiden Bai — zero-field direct mount/partial list edit optimizations), allowing apples-to-apples comparisons across **WebUI (Light & Shadow DOM)**, **stock React**, **custom local React PR builds**, **Preact**, **Vue 3**, **Solid 2**, **Svelte 5**, and **Vanilla DOM**.

It is intentionally isolated from the frozen `todo/` 17-row SSR & visual-parity headline matrix.

## Quick Start

```bash
# Quick 1-round smoke run across all default frameworks
pnpm run bench:dom-ops:quick

# Standard 3-round interleaved fresh-browser benchmark
pnpm run bench:dom-ops

# Focused WebUI vs React comparison (5 rounds)
pnpm run bench:dom-ops -- --frameworks webui-light,webui-shadow,react,react-memo,vanilla --rounds 5

# Compare WebUI vs stock React vs a local build of facebook/react#38863 or aidenybai/react#1
pnpm run bench:dom-ops -- \
  --frameworks webui-light,react,vanilla \
  --react-override react-38863=E:\path\to\react\build\node_modules \
  --rounds 5
```

## Operations Covered (19 Timing Cases + CDP Heap)

| Category | Cases |
|---|---|
| **10,000-row keyed list** | `create10k`, `update1RowOf10k`, `updateAll10k`, `updateParent10k`, `clear10k` |
| **1,000-row keyed list** | `clear1k`, `swap1k`, `replace1k`, `append1k`, `prepend1k`, `removeOne1k`, `update10th1k`, `select1k` |
| **Deep component tree** | `deep200` (update leaf state inside a verified 200-level deep tree) |
| **Small lists** | `small2`, `small4`, `small8`, `small16` |
| **Concurrent / interrupted** | `interrupted8Times` (open a 2,000-row rich card view while interrupted 8× by urgent input updates) |
| **V8 JS Heap (3× CDP GC)** | `heapBaselineMB`, `heapAfterUpdate10kMB`, `heapUpdate10kDeltaMB`, `heapAfterClear10kMB`, `heapClear10kDeltaMB` |

## Measurement Methodology

- **Production builds only**: Every framework is bundled in production mode (`NODE_ENV="production"`, `__WEBUI_DEV__=false`, minified ESM) from the repository's pinned dependencies.
- **High-resolution timers**: Served over local HTTP with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` (`crossOriginIsolated === true` verified in-page) so Chromium provides ~5 µs `performance.now()` resolution.
- **Fresh Chromium per framework per round**: Each framework runs in its own freshly launched Chromium process (`--js-flags=--expose-gc`) in deterministically shuffled round order to eliminate cross-framework JIT/GC carryover.
- **Two honest timing metrics per case**:
  1. **`jsMs`** — Framework reconciliation + DOM commit time (directly comparable to React PR #38863 numbers). Sub-millisecond cases (`deep200`, `small2/4/8/16`) average a pre-built sequential commit batch to avoid timer quantization.
  2. **`paintMs`** — Full end-to-end time through `requestAnimationFrame` + post-paint `MessageChannel` (catches deferred style/layout/paint work).
- **Programmatic correctness assertions**: After every operation, the driver verifies exact row counts, first/middle/last row IDs and text, keyed DOM node identity (including `swap1k` verifying the exact `<tr>` nodes swapped and reporting whether focus was preserved via `moveBefore`), exact 200-level `.deep-node` ancestor depth, and all 2,000 rich cards + final `"urgent-8"` text.
- **Fair `interrupted8Times` accounting**: React uses `React.startTransition` for opening the 2,000-row rich view and `flushSync` for the 8 urgent updates interleaved via FIFO `MessageChannel` ticks (matching React's Scheduler queue). Non-concurrent frameworks run their idiomatic reactive update; the report records both `jsMs`/`paintMs` (time to open the rich view) AND `urgentMaxDelayMs` (worst-case main-thread input latency during the open).
