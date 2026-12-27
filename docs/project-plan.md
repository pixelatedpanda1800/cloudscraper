# Rise from the Sump — Project Plan & Status

> **Living document — update with every commit.** After each commit: check off completed work, adjust the remaining-work list, and record any new decisions in the log below. This is the first thing to read in a new session to know where the project stands. The full spec is [game-design-document.md](game-design-document.md). The earlier spec is in [archive/](archive/game-design-document-v1.1.md).

**Last updated:** 2026-12-27 (simulation connected to the three.js view)

---

## New direction (approved 2026-12-27)

The version 1 design in the [design document](game-design-document.md) is approved: an original cyberpunk tower game called **Rise from the Sump** (working title), drawn with three.js. Steps, from GDD §14:

- [x] Rewrite the design document
- [x] **1. Look test:** one lit three.js scene with six decks, one line, 200 people and rain, at 60 frames a second
- [x] **2. Solid simulation:** fix the review's bugs, each with a test (floating rooms move to step 4 with spines, venue seats and staffing to step 4 with modules)
- [x] **3. Connect:** simulation in a worker, new renderer, zoom and pan
- [ ] **4. Sump:** empty pier, spines, lines, first modules, patience, trust, promises, Charter 1, sound, menus
- [ ] **5. Rainbelt:** water, weight and return at scale, storms, Charter 2
- [ ] **6. Drift and Clear:** remaining modules, events, clauses, the Long Night
- [ ] **7. Release:** accounts, payments, server saves, demo, beta

**Everything below this section describes the July 2026 prototype and its old plan.** It is kept to explain the current code. Where it conflicts with the design document, the design document wins.

## Where the prototype is (July 2026)

**M1 (vertical slice) is functionally complete** — the game is playable: build/bulldoze, a working 1★→2★ economy, tenant satisfaction driven by stress, a fully deep-linked inspector, local save/load, and a first pixel-art rendering pass over every core facility. Several systems were pulled forward from later milestones: the **admin tuning layer** (every gameplay number lives in `state.tuning`, editable in-game via the ⚙ panel, replay-safe), the **full elevator transit model** (player-placed standard/service/express shafts with sky-lobby zones and placement rules — GDD §7), and the **first M2 demand-web slice** (residents/hotel guests dine in-tower in the evening). **86 tests passing.** All that's left of M1 itself is the exit-criterion playtest.

## Old roadmap (superseded)

- [x] **M0 — Sim core**: deterministic tick engine, agents, pathfinding, one elevator type, debug renderer. *Exit met: 1,000 agents commuting believably; replay determinism verified; ~120k ticks/sec on 1,008 agents.*
- [ ] **M1 — Vertical slice**: 1★→2★ content, pixel-art pass on core set, stress + inspector, save/load local. *Exit: a stranger plays 30 min unaided and can explain why tenants are angry.*
  - [x] Playable economy: build & bulldoze via action system, funds, quarterly rent
  - [x] Facility set: offices, condos, fast food, hotels, stairs (catalog-driven, star-gated)
  - [x] Stress → satisfaction → rent consequences (tenants leave / complain)
  - [x] 1★→2★ star gate on population (`economy.ts`, `STAR2_POP`)
  - [x] Inspector deep-links — every complaint clickable to its cause (step 7)
  - [x] Local save/load (step 8)
  - [x] CloudScraper trademark/domain check — cleared (expired record only, no conflict); domain **cloudscraper.uk** available
  - [x] Pixel-art pass on core facility set (step 9): `debugRenderer.ts` → `renderer.ts` — per-kind facades (office windows, condo curtains, fast food awning, hotel window+dirty tick, housekeeping/security signage, lobby checkerboard), blocky staircase, parted elevator doors, two-tone agent sprites. Hit-testing geometry untouched.
  - [ ] Exit playtest: 30-min unaided stranger test ← next up
- [ ] **M2 — Full ladder**: all facilities, express/service elevators, events, economy tuning, star ladder to TOWER. Sim moves into a Web Worker.
  - [x] **Elevator transit model** (pulled forward 2026-07-08): three types — standard (intra-zone ≤30 floors), service (staff/housekeeping only), express (full height, stops only at lobby floors, and now **×3 capacity / ×2 speed** — 60 riders/car at 1.0 floors/tick — for the GDD §7 "huge capacity" tier; both multipliers tunable). Player places each at a chosen x via `placeShaft`; span derives from the lobby zone or full height. Sky lobbies placeable every 15 floors (`placeFacility` kind `lobby`) create new zones. Rules — min spacing, per-zone count, express count, height cap — all in `state.tuning`.
  - [~] **Facility interdependency web** — broaden the demand chains beyond what M1 proved. **First slice done (2026-07-08): residents and hotel guests now take evening in-tower dining outings** (reusing the lunch "outing" machinery; eat-in only, so commercial earns off residential/hotel traffic, not just office lunches; probabilities tunable). Still to do: a distinct **shopper** role and the 3★ commercial venues (restaurant / retail / cinema); rubbish → basement recycling else garbage-truck noise (4★); service elevators carry garbage; failed-service stress (couldn't reach lunch, no parking); medical center as stress relief; parking easing lobby congestion. The architecture supports these — each is a catalog row + a schedule rule, not engine work.
- [ ] **M3 — Platform**: accounts, Paddle checkout, server saves, entitlements, demo slice, marketing site. Sim runs server-side for validation.
  - [ ] **Real art pass** — replaces the M1 procedural Canvas2D facades with purchased/contracted pixel art (GDD's original solo-risk mitigation, deferred out of M1). Blocked on trademark clearance (done) and a settled visual style.
  - [ ] **Login/account system** — purchase-first flow: Paddle checkout email auto-creates the account, magic-link sign-in (GDD §16 decision #6).
  - [ ] **Menu/UI system** — title screen, save-slot management, settings; currently the game boots straight into the canvas with no wrapper UI at all.
  - *These three are tracked as one bundle: they're the "wrap the sim in a shippable product" layer, distinct from sim/economy work, and touch overlapping surface (the art pass likely reskins whatever menu chrome gets built). Sequence and scope together rather than picking them up independently.*
- [ ] **M4 — Beta & polish**: closed beta via comp keys, telemetry tuning, accessibility, 10k agents @60fps.
  - [ ] **Admin tuning interface — backend persistence** (the local version already shipped, 2026-07-08): tuning presets save to the backend account (M3 infra) instead of localStorage, so playtest configurations sync across devices and can be shared/versioned. The hard part is done — all gameplay tunables (costs, rents/wages, per-visit prices, speeds, door times, cleaning duration, stress rates, noise radii, star thresholds, quarter length, refund rules) live in `state.tuning` (`src/sim/tuning.ts`), are editable in-game via the ⚙ tuning panel, change only through the recorded `setTuning` action, and are pinned by every save's snapshot + hash — so replays always run against the exact numbers they were played with.
- [ ] **Launch**, then post-launch: scenario mode, weekly challenge seeds, Steam wrapper.

## Progress log

One line per commit (newest first), so a new session can trace how we got here. New entries are dated, not hashed — an entry ships inside the commit it describes, so it can't know its own hash (`git log` has them).

- 2026-12-27 — Roadmap step 3, Connect. The simulation runs in a web worker and the three.js view draws it: every person, line, cab, room and ramp on screen is the live game. Zoom, pan, building, removing, inspecting with links to causes, route overlay, tuning, saving and speeds all work in the new view, and the 2D canvas renderer is gone. The light follows the game's clock, and rooms glow when people are in them. New starting tower on Pier Nine with 199 people, plus the 1,080-person test tower. Everything on screen uses this game's own names. In software rendering a frame costs about 10% more than the look test at the same size. 107 tests (21 new)
- 2026-12-27 — Removed personal details from every file. The repository stays public by choice, so none belong in files or commit messages (rule added to CLAUDE.md).
- 2026-12-27 — Look test source added in `look-test/`: a standalone three.js scene of Pier Nine for judging the art direction and frame rate. It uses a stand-in crowd, not the game's simulation (see `look-test/README.md`).
- 2026-12-27 — Simulation bug fixes from the December review, each with a test (`tests/bugfixes.test.ts`). Rooms nobody can reach earn no rent, can't be sold or re-let, complain "no route", and lose their tenants after two quarters; stranded people gain stress like people in a queue and go home when their shift ends. Demolishing a sold home costs its sale price as a rehousing payment. Elevators stop only for calls in their direction of travel and never open for nobody (about 1 opening in 5 before); average waits in the default tower fell from 10.9s to 7.7s. Express cars no longer carry people away from their destination. All waits show real seconds at 1×. The save check covers every field, the game also saves when the tab is hidden, and former tenants' slots are reused so saves stop growing. SAVE_VERSION → 6 (older saves won't load). 86 tests
- 2026-12-27 — New version 1 design document, working title and direction; README and CLAUDE.md updated to match
- 2026-07-08 — Fixed the office-worker repeat-lunch loop (flagged in the dining slice): `lunchTick` is now consumed (reset to -1) when the `lunch-back` trip arrives home, so lunch fires at most once/day instead of ~5× (each `lunch-out` credited `spendPerVisit`, so fast food had earned ~5× intended). Verified ~41% of workers lunch once, matching the "~50%" schedule intent; `spendPerVisit` stays 300 (single-visit model was always the documented intent). The one-line fix (all roles) supersedes the dining slice's role-restricted consume — the two mechanics now converge. 70 tests green. *(Built in a spawned worktree session, cherry-picked to main.)*
- 2026-07-08 — M2 demand-web slice 1: residents take evening in-tower dining/shopping outings and checked-in hotel guests dine in-tower, reusing the lunch "outing" machinery (eat-in only; single outing/day; probabilities tunable). So fast food now earns off residential/hotel traffic, not only office lunches. Found & flagged (separate task) a pre-existing office-worker repeat-lunch loop (~5×/day). Excluded `.claude/worktrees` from vitest so spawned-task copies don't double the run. SAVE_VERSION → 5. 70 tests (5 new), bench ~105k ticks/sec
- 2026-07-08 — Express elevators differentiated as the "huge capacity" tier: ×3 car capacity (20→60 riders) and ×2 speed (0.5→1.0 floors/tick), both tunable multipliers off the base; router prefers express for its faster ride. SAVE_VERSION → 4. 65 tests (2 new proving the bigger car actually loads >20 under traffic), bench ~104k ticks/sec
- 2026-07-08 — Player elevator placement + full transit model (pulled forward from M2): `service` bool → `type` (standard/service/express); new `placeShaft` action places at a chosen x with span derived from the lobby zone (express = full height, stops only at lobby floors); sky lobbies placeable every 15 floors open new zones; rules (min spacing, per-zone/express counts, height cap) all tunable; HUD gains placement modes + a New Game reset; base tower grew to 21 floors/1080 agents so a sky lobby fits. SAVE_VERSION → 3. 63 tests, bench ~105k ticks/sec
- 2026-07-08 — Runtime tuning layer + admin panel: all gameplay numbers moved into `state.tuning` (new `src/sim/tuning.ts` schema — 33 scalars + 7 per-facility fields), changed via the recorded `setTuning` action; ⚙ tuning panel in the HUD edits them live and can save new-game defaults to localStorage; state hash + saves pin tuning (SAVE_VERSION → 2, old saves invalid); 55 tests, bench ~110k ticks/sec
- 2026-07-07 — Scoped the M2 facility interdependency web (evening food/shopping demand, rubbish→recycling, failed-service stress) and added an M4 admin tuning interface (web UI over catalog/constants tunables, backend-persisted, determinism-safe) for playtesting refinement
- 2026-07-07 — Confirmed a real (purchased/contracted) art pass is required before launch — the M1 procedural pass is dev/placeholder only. Tracked as a bundle with the login and menu systems under M3.
- 2026-07-07 — M1 step 9: first pixel-art rendering pass (`src/render/debugRenderer.ts` renamed to `renderer.ts`) — per-kind facades, blocky stairs, parted elevator doors, agent sprites; 48 tests + typecheck still clean, verified live in browser preview
- 2026-07-07 — Trademark search cleared (one expired record, no conflict) and domain cloudscraper.uk confirmed available — M1 art lock unblocked
- 2026-07-07 — This plan document + post-commit hook that keeps it current; CLAUDE.md now defers to it for status
- `f0bdc43` — M1 step 8: local save/load
- `880a2c2` — M1 step 7: inspector deep-links — every complaint clickable to its cause
- `3bf700c` — M1: playable economy — build & bulldoze, stairs, condos, fast food, hotels, tenant satisfaction
- `41456a1` — CLAUDE.md project context
- `75ef630` — M0: action system + inspector UI
- `b2ae03f` — M0: deterministic sim core + debug renderer
- `bd14a1b` — Initial commit: design docs, README

## Key decisions

**December 2026 (current):**
- 2026-12-27 — Working title is **Rise from the Sump**; CloudScraper is dropped because a tower-building game called Cloudscrapers launched on Steam in September 2026. No trademark or domain check has been done for the new title.
- 2026-12-27 — Version 1 design approved. It replaces the star ladder, population gates, elevator types, sky lobbies, room list, quarterly rent and events. See GDD §16 and §17.
- 2026-12-27 — three.js replaces PixiJS.
- 2026-12-27 — The look test's art direction is approved, and it holds 60 frames a second with 200 people.
- 2026-12-27 — A bay is 8 simulation tiles, so a tile is 6 pixels. New towers walk at 1 bay a second and lifts climb 3 decks a second (`VISIBLE_PACE`), because the engine defaults were too fast to watch. The defaults themselves are unchanged.
- 2026-12-27 — Interim until step 4: the prototype's room kinds keep their rules but are shown as this world's places (workshop, capsule lofts, noodle counter, guest berth, wash house, warden post). Weather is only a picture so far; it does not affect play.
- 2026-12-27 — The view never changes the simulation. A hidden tab saves and stands still.
- 2026-12-27 — Interim rule for homes until daily payments arrive (design doc §8.1): the one-time sale stays, and demolishing a sold home pays the full sale price back. The design's "10 days' rent" can't apply yet because homes pay no rent. Floating rooms and venue seats/staffing from the review are left to the spine and module work in the new design.

**July 2026 (superseded where they conflict):**

Decisions that shape work across sessions. Product/business decisions are canonical in GDD §16; architecture rules are canonical in [CLAUDE.md](../CLAUDE.md). Summarized here so one document answers "why is it like this?" — add new session-level decisions to the bottom of this list with a date.

**Product (GDD §16, July 2026):**
- Name is **CloudScraper**; never ship "SimTower" in names/art (EA trademark). Trademark search cleared (one expired record, no live conflict); domain **cloudscraper.uk** confirmed available. M1 art lock unblocked.
- Premium browser game, Paddle merchant-of-record, purchase-first accounts (magic link), free sandboxed 1★ demo that imports on purchase.
- Server-authoritative saves post-M3; 24h offline grace, server wins on reconnect.
- Solo dev + Claude; roadmap re-based to ~14–18 months; cut-line is shipping the ladder to 5★ and patching TOWER-tier later.

**Architecture (CLAUDE.md — inviolable):**
- Determinism is sacred: no `Math.random`/`Date`/wall-clock in `src/sim/`; seeded RNG + `hashJitter`; fixed iteration order; determinism tests must always pass.
- All external mutations go through `applyAction` and the action log (snapshot + replay is the future server-save mechanism).
- One timebase: 20 ticks/sec, 7200 ticks/day; speed changes tick *rate* never tick *size*.
- Sim never imports render or touches the DOM (Web Worker in M2, server in M3).
- Per-facility numbers in `catalog.ts`, economy/timing tunables in `constants.ts`, always with a gameplay-meaning comment.

**Design guardrails (GDD):**
- Stress is the single legibility currency; individual visible sims are the emotional core — never aggregate them away.
- Every complaint/metric inspectable to its cause; no hard elevator-count caps (8 cars/shaft stays); player affords something meaningful every 5–10 min at 1×.

**Session-level decisions:**
- 2026-07-07 — This plan document is the cross-session source of truth for status; a PostToolUse hook in `.claude/settings.json` reminds Claude to update it after every `git commit`.
- 2026-07-07 — Trademark/domain cleared: one expired trademark record, no conflict; **cloudscraper.uk** available as the domain. M1 art lock is unblocked.
- 2026-07-07 — The M1 pixel-art pass is confirmed placeholder, not launch-final. A real (purchased/contracted) art pass is required before launch and is tracked under M3 as one bundle alongside the login/account system and the menu/UI system — all three are "wrap the sim in a shippable product" work, sequenced and scoped together rather than picked up independently.
- 2026-07-07 — An admin tuning interface (M4) will manage gameplay tunables (costs, wages, speeds, radii, thresholds) via a backend-persisted web UI instead of code edits. Consequence for earlier milestones: tunables should migrate from hardcoded constants toward a loadable config object sooner rather than later, and saves must pin the tuning version they were played with to keep replay determinism.
- 2026-07-08 — Tuning architecture (implemented): gameplay numbers live in `state.tuning` (plain data inside the snapshot, hashed); `constants.ts`/`catalog.ts` remain the documented defaults; changes only via the validated all-or-nothing `setTuning` action (recorded in the action log); structural values (timebase, geometry, 8-car cap, stress scale) deliberately NOT tunable. Local admin panel pulled forward from M4 (open question 4 → resolved yes); M4 keeps only the backend-persistence half. SAVE_VERSION bumped to 2 — pre-tuning saves are invalid, acceptable pre-release.
- 2026-07-08 — Elevator placement rules vs. the "no hard elevator-count cap" guardrail: reconciled by framing the count rules as **spatial + tunable**, not arbitrary walls. Min-shaft-spacing is a pure spatial constraint (GDD §7 endorses spatial limits); the per-zone and express counts default high and tune down for playtests, so the real limits stay cost + spacing + rentable space. Standard/service tie to one lobby zone (≤30 floors); express is full-height and stops only at lobby floors — a genuine tradeoff, not a strictly-better standard, which required making sky lobbies placeable (every 15 floors) so express has zones to connect. Base tower grew to 21 floors so a sky lobby fits in the harness.

## Open questions

1. Price point — validate in beta (anchor $10–20).
2. Demo cap tuning — does 1★→2★ convert? Measure in beta.
3. Sequencing within the M3 art/login/menu bundle — which of the three to design first (the menu system likely constrains the art pass's scope, e.g. does it need a title-screen illustration, HUD chrome, etc.).
