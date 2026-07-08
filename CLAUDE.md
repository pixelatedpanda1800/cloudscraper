# CloudScraper — project context

A web-based spiritual successor to SimTower (working title CloudScraper; folder named SimTower for historical reasons — never use "SimTower" in shipped names/art, it's an EA trademark).

**Read first:** `docs/project-plan.md` (current status, remaining work, decisions log — the source of truth for where the project stands), then `docs/game-design-document.md` (the spec — §16 has the decisions log) and `docs/simtower-research-brief.md` (why each design decision was made). GitHub: `pixelatedpanda1800/cloudscraper` (private).

## Current status

See **`docs/project-plan.md`** — it is updated with every commit and always reflects the actual state. Do not rely on this file for status.

## Architecture rules (do not break)

1. **Determinism is sacred.** All sim state is plain JSON data in `SimState`. No `Math.random()`, no `Date`, no wall-clock anywhere in `src/sim/` — randomness via seeded `rng.ts` (`nextFloat`) or order-independent `hashJitter` for per-agent daily values. Fixed iteration order (agents then shafts, by index). The determinism tests (`tests/determinism.test.ts`) must always pass; if a change breaks replay identity, the change is wrong.
2. **All mutations from outside the tick loop go through `applyAction`** (`src/sim/actions.ts`) and get recorded in an action log. Snapshot + action-log replay is the future server-save mechanism (GDD §12) — `runWithLog` proves it.
3. **One timebase:** 20 ticks/sec at 1×; 1 sim-day = 7200 ticks (`constants.ts`). 1 tick = 0.6 sim-seconds. Sim speed multipliers change tick *rate*, never tick *size*.
4. **Sim and render stay separated.** `src/sim/` must never import from `src/render/` or touch the DOM — it will move into a Web Worker (M2) and run on the server for validation (M3).

## Layout

- `src/sim/` — engine: `sim.ts` (tick/run/runWithLog, public API), `agents.ts` (schedules, movement, stress, route planning), `elevator.ts` (SCAN control, multi-car shafts, boarding), `actions.ts`, `tower.ts` (scenario builder), `catalog.ts` (per-facility structural data + default numbers), `tuning.ts` (runtime gameplay tunables — schema, defaults, validation), `economy.ts` (clock-driven income events), `hash.ts` (FNV state hash for replay checks), `clock.ts`, `rng.ts`, `constants.ts`, `types.ts`
- `src/render/renderer.ts` — Canvas2D pixel-art view (per-kind facades, stairs, elevator cars, agent sprites) + hit-testing; `src/main.ts` — harness, HUD, inspector panel, admin tuning panel
- `tests/` — Vitest; `scripts/bench.ts` — perf check (~110k ticks/sec on 1,008 agents; keep ≥100k)

## Commands

`npm run dev` (Vite), `npm test` (Vitest), `npm run build` (tsc + Vite), `npm run sim:bench`

## Conventions

TypeScript strict; no classes in sim state (plain data + functions); per-facility gameplay numbers live in the `catalog.ts` table, economy-wide and timing tunables in `constants.ts` — either way with a comment giving the sim-time/gameplay meaning. Those files are the **defaults**: at runtime every gameplay number is read from `state.tuning` (`tuning.ts`) and changed only via the `setTuning` action, so saves pin the exact numbers they were played with and replays stay deterministic. Structural values (timebase, geometry/widths, the 8-car cap, the 0–100 stress scale) stay hardcoded. Every new mechanic gets a determinism-safe test; commit messages describe player-visible behavior, not just code.

**Every commit updates `docs/project-plan.md`**: check off completed work, adjust the remaining-work list, add a progress-log line, and record any new key decisions. Include the plan update in the same commit where possible (a PostToolUse hook in `.claude/settings.json` reminds you if you forget).

## Design guardrails from the GDD

- Stress is the single legibility currency; individual visible sims are the emotional core — never aggregate them away.
- Elevators (GDD §7): three types — standard (intra-zone, ≤30 floors), service (staff/housekeeping only), express (full height, stops only at lobby floors = ground + sky lobbies every 15). Player places each at a chosen x via `placeShaft`; span is derived from the lobby zone (or full height for express). Placement rules — min horizontal spacing, per-zone count, express count, height cap — all live in `state.tuning`. Per the "no hard count cap" guardrail, the count caps default high and act as a tunable safety limit; the real constraints are cost + spacing + rentable space. 8 cars/shaft max is faithful and stays.
- Every complaint/metric must be inspectable to its cause (Inspector pattern).
- Pacing rule: player affords something meaningful every 5–10 min at 1×.
