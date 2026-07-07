# CloudScraper — Project Plan & Status

> **Living document — update with every commit.** After each commit: check off completed work, adjust the remaining-work list, and record any new decisions in the log below. This is the first thing to read in a new session to know where the project stands. The full spec is [game-design-document.md](game-design-document.md); rationale is in [simtower-research-brief.md](simtower-research-brief.md).

**Last updated:** 2026-07-07 (commit: plan document + post-commit update hook)

---

## Where we are

**M1 (vertical slice) is nearly done** — the game is playable: build/bulldoze, a working 1★→2★ economy, tenant satisfaction driven by stress, a fully deep-linked inspector, and local save/load. **48 tests passing.** What's left of M1 is the pixel-art pass (still on the debug renderer) and the exit-criterion playtest.

## Roadmap (GDD §14)

- [x] **M0 — Sim core**: deterministic tick engine, agents, pathfinding, one elevator type, debug renderer. *Exit met: 1,000 agents commuting believably; replay determinism verified; ~120k ticks/sec on 1,008 agents.*
- [ ] **M1 — Vertical slice**: 1★→2★ content, pixel-art pass on core set, stress + inspector, save/load local. *Exit: a stranger plays 30 min unaided and can explain why tenants are angry.*
  - [x] Playable economy: build & bulldoze via action system, funds, quarterly rent
  - [x] Facility set: offices, condos, fast food, hotels, stairs (catalog-driven, star-gated)
  - [x] Stress → satisfaction → rent consequences (tenants leave / complain)
  - [x] 1★→2★ star gate on population (`economy.ts`, `STAR2_POP`)
  - [x] Inspector deep-links — every complaint clickable to its cause (step 7)
  - [x] Local save/load (step 8)
  - [ ] **Pixel-art pass on core facility set** ← next up (step 9)
  - [ ] CloudScraper trademark/domain check — required **before art lock** (GDD §16)
  - [ ] Exit playtest: 30-min unaided stranger test
- [ ] **M2 — Full ladder**: all facilities, express/service elevators, events, economy tuning, star ladder to TOWER. Sim moves into a Web Worker.
- [ ] **M3 — Platform**: accounts, Paddle checkout, server saves, entitlements, demo slice, marketing site. Sim runs server-side for validation.
- [ ] **M4 — Beta & polish**: closed beta via comp keys, telemetry tuning, accessibility, 10k agents @60fps.
- [ ] **Launch**, then post-launch: scenario mode, weekly challenge seeds, Steam wrapper.

## Progress log

One line per commit (newest first), so a new session can trace how we got here. New entries are dated, not hashed — an entry ships inside the commit it describes, so it can't know its own hash (`git log` has them).

- 2026-07-07 — This plan document + post-commit hook that keeps it current; CLAUDE.md now defers to it for status
- `f0bdc43` — M1 step 8: local save/load
- `880a2c2` — M1 step 7: inspector deep-links — every complaint clickable to its cause
- `3bf700c` — M1: playable economy — build & bulldoze, stairs, condos, fast food, hotels, tenant satisfaction
- `41456a1` — CLAUDE.md project context
- `75ef630` — M0: action system + inspector UI
- `b2ae03f` — M0: deterministic sim core + debug renderer
- `bd14a1b` — Initial commit: design docs, README

## Key decisions

Decisions that shape work across sessions. Product/business decisions are canonical in GDD §16; architecture rules are canonical in [CLAUDE.md](../CLAUDE.md). Summarized here so one document answers "why is it like this?" — add new session-level decisions to the bottom of this list with a date.

**Product (GDD §16, July 2026):**
- Name is **CloudScraper**; never ship "SimTower" in names/art (EA trademark). Trademark/domain search still pending — blocks M1 art lock.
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

## Open questions

1. Price point — validate in beta (anchor $10–20).
2. CloudScraper trademark/domain availability — **do before M1 art lock** (next up).
3. Demo cap tuning — does 1★→2★ convert? Measure in beta.
4. Art sourcing for M1 — purchased pixel-art bases + AI-assisted iteration vs. from scratch (GDD recommends the former for solo risk).
