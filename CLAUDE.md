# Rise from the Sump: project context

An original cyberpunk tower management game for the browser. "Rise from the Sump" is the working title (chosen 2026-12-27, may change). The folder (SimTower) and repository (cloudscraper) keep older names for historical reasons. Never use "SimTower" or "CloudScraper" in shipped names or art.

**This is an original game, not a remake.** New modules, events and rules must come from this game's own world (GDD §16, originality rules). Do not add content because an older tower game had it.

**Read first:** `docs/project-plan.md` (current status and decisions), then `docs/game-design-document.md` (the approved spec; §17 mapped the old prototype to it and is now done for the Sump). `docs/archive/` and `docs/simtower-research-brief.md` are history, not guidance. GitHub: `pixelatedpanda1800/cloudscraper`.

**This repository is public.** Keep personal details out of files and commit messages: real names, email addresses, computer names, home folder paths, and links to private Claude pages or sessions. Commit as `pixelatedpanda1800` with its GitHub no-reply address.

## Current status

See **`docs/project-plan.md`** — it is updated with every commit and always reflects the actual state. Do not rely on this file for status.

## Architecture rules (do not break)

1. **Determinism is sacred.** All sim state is plain JSON data in `SimState`. No `Math.random()`, no `Date`, no wall-clock anywhere in `src/sim/` — randomness via seeded `rng.ts` (`nextFloat`) or order-independent `hashJitter` for per-agent daily values. Fixed iteration order (agents then shafts, by index). The determinism tests (`tests/determinism.test.ts`) must always pass; if a change breaks replay identity, the change is wrong.
2. **All mutations from outside the tick loop go through `applyAction`** (`src/sim/actions.ts`) and get recorded in an action log. Snapshot + action-log replay is the future server-save mechanism (GDD §12) — `runWithLog` proves it.
3. **One timebase:** 20 ticks/sec at 1×; 1 sim-day = 7200 ticks (`constants.ts`). 1 tick = 0.05 real seconds at 1×. Sim speed multipliers change tick *rate*, never tick *size*.
4. **Sim and render stay separated.** `src/sim/` must never import from `src/render/` or touch the DOM — it runs in a Web Worker today and will run on the server for validation later. The page never holds `SimState`: it sends actions and draws snapshots (`src/worker/protocol.ts`).

## Layout

- `src/sim/` — engine: `sim.ts` (tick, run, runWithLog), `types.ts` (the whole state), `actions.ts` (everything a player can do; each returns null or a reason), `tower.ts` (structure rules), `routes.ts` (who can get where), `lines.ts` (cabs, boarding, charge spent and returned), `people.ts` (shifts, trips, patience and its causes), `spill.ts` (heat, noise, glow, leaks), `power.ts`, `promises.ts` (promises, trust, sit-ins), `economy.ts` (dawn, Parts, wear, high water), `charter.ts`, `tuning.ts` (every gameplay number, with labels and limits), `constants.ts` (structure and time), `clock.ts`, `rng.ts`, `hash.ts`
- `src/sim/scenarios.ts` — an empty Pier Nine, and a full Sump of about 770 people for load tests
- `src/worker/` — `simHost.ts` owns the simulation, real-time pacing, action log and saves (no browser calls, so tests drive it directly); `simWorker.ts` is its worker shell; `snapshot.ts`, `inspect.ts` and `guide.ts` turn state into read-only data for the page; `protocol.ts` lists every message
- `src/view/` — the three.js picture: `gfx.ts` (sprites, lights, weather, glow), `city.ts` (skyline, neighbours, pier), `modules.ts` (one sheet with every buildable piece), `cast.ts` (people and props), `crowd.ts` (draws people and cabs from snapshots), `structure.ts` (pure shape rules), `view.ts` (camera, picking, overlays, sky and water), `layout.ts` (bays to pixels). Open the page with `#still` to draw frames by hand in browser tests
- `src/ui/` — `tools.ts` (pure build previews), `panels.ts` (inspector, line editor, charter, promises, Tally), `menu.ts` (title and settings), `settings.ts`, `tuningPanel.ts` (playtest numbers); `src/main.ts` — input and the draw loop; `src/sound.ts` — all music and sound, synthesised; `src/names.ts` — every name and line the player reads
- `look-test/` — the approved art direction as a standalone page, kept for comparison. The game's own drawing code is in `src/view/`
- `tests/` — Vitest; `scripts/bench.ts` — speed check on the full Sump (13,000 to 15,000 ticks/sec in a small cloud machine; the fastest play speed needs 160); `scripts/autoplay.ts` — plays the chapter and prints each day, for checking pacing after a balance change

## Commands

`npm run dev` (Vite), `npm test` (Vitest), `npm run build` (tsc + Vite), `npm run sim:bench`

## Conventions

TypeScript strict; no classes in sim state (plain data + functions); gameplay numbers live in `tuning.ts`, each with a label and limits. Those are the **defaults**: at runtime every one is read from `state.tuning` and changed only via the `tune` action, so saves pin the exact numbers they were played with and replays stay deterministic. Structural values (timebase, plot, module widths and crews) stay hardcoded. Every new mechanic gets a determinism-safe test; commit messages describe player-visible behavior, not just code.

**Every commit updates `docs/project-plan.md`**: check off completed work, adjust the remaining-work list, add a progress-log line, and record any new key decisions. Include the plan update in the same commit where possible (a PostToolUse hook in `.claude/settings.json` reminds you if you forget).

## Design guardrails from the GDD

- Every person stays individually simulated and visible. Patience shows through posture, pace and an icon, never by recolouring people (GDD §5).
- Every complaint, shortage or outage must be inspectable to its cause.
- What goes down pays for what goes up: lifts spend charge climbing and return some descending loaded (GDD §7).
- Players draw lift lines on spines and choose their own interchanges. Cabs are limited by a spine's draw limit, not a fixed count (GDD §7).
- Progress comes from charters testing Power, Flow and Trust. Population is never a goal (GDD §6).
- Show waits and trips in real seconds at 1× everywhere (20 ticks = 1 second), never in game-clock minutes (GDD §3.4).
- Pacing rule: the player can afford something meaningful every 5 minutes at 1×.
