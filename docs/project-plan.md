# CloudScraper — Project Plan & Status

> **Living document — update with every commit.** After each commit: check off completed work, adjust the remaining-work list, and record any new decisions in the log below. This is the first thing to read in a new session to know where the project stands. The full spec is [game-design-document.md](game-design-document.md); rationale is in [simtower-research-brief.md](simtower-research-brief.md).

**Last updated:** 2026-07-07 (pixel-art pass, M1 step 9)

---

## Where we are

**M1 (vertical slice) is functionally complete** — the game is playable: build/bulldoze, a working 1★→2★ economy, tenant satisfaction driven by stress, a fully deep-linked inspector, local save/load, and now a first pixel-art rendering pass over every core facility. **48 tests passing.** All that's left of M1 is the exit-criterion playtest.

## Roadmap (GDD §14)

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
- [ ] **M3 — Platform**: accounts, Paddle checkout, server saves, entitlements, demo slice, marketing site. Sim runs server-side for validation.
- [ ] **M4 — Beta & polish**: closed beta via comp keys, telemetry tuning, accessibility, 10k agents @60fps.
- [ ] **Launch**, then post-launch: scenario mode, weekly challenge seeds, Steam wrapper.

## Progress log

One line per commit (newest first), so a new session can trace how we got here. New entries are dated, not hashed — an entry ships inside the commit it describes, so it can't know its own hash (`git log` has them).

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

## Open questions

1. Price point — validate in beta (anchor $10–20).
2. Demo cap tuning — does 1★→2★ convert? Measure in beta.
3. Whether the procedural pixel-art pass (step 9) is enough polish to ship, or whether a contracted/purchased art pass still belongs before launch — GDD's "purchased bases + AI iteration" recommendation was aimed at avoiding solo art risk; current pass is fully procedural Canvas2D (no external assets), cheap to iterate but limited in visual richness. Revisit after the exit playtest.
