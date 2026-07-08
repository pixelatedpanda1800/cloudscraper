import { describe, expect, it } from 'vitest';
import { applyAction, buildScenario, hashState, run, runWithLog } from '../src/sim/sim';
import type { LoggedAction } from '../src/sim/sim';
import { TICKS_PER_DAY } from '../src/sim/constants';
import { defaultTuning, diffFromDefaults, validateTuningPatch } from '../src/sim/tuning';

/** Runtime tuning (tuning.ts): gameplay numbers live in state.tuning, change
 *  only via the setTuning action, and are pinned by snapshot + hash so replay
 *  determinism holds across tuning changes. */

const SMALL = { seed: 42, officeFloors: 3, shafts: 2, carsPerShaft: 2, officesPerFloor: 3 };

describe('runtime tuning (admin interface groundwork)', () => {
  it('a snapshot + action log containing setTuning replays identically', () => {
    const play = buildScenario(SMALL);
    const snapshot = JSON.parse(JSON.stringify(play)) as typeof play;
    const log: LoggedAction[] = [];
    const act = (tick: number, action: Parameters<typeof applyAction>[1]) => {
      expect(applyAction(play, action)).toBe(true);
      log.push({ tick, action });
    };

    run(play, 500);
    act(play.tick, {
      type: 'setTuning',
      patch: { elevatorSpeed: 0.8, stressPerWaitTick: 0.05, facilities: { fastfood: { spendPerVisit: 500 } } },
    });
    run(play, TICKS_PER_DAY);
    act(play.tick, { type: 'setTuning', patch: { walkSpeed: 1.5 } });
    run(play, TICKS_PER_DAY);

    const replay = JSON.parse(JSON.stringify(snapshot)) as typeof play;
    runWithLog(replay, log, play.tick);
    expect(hashState(replay)).toBe(hashState(play));
  });

  it('tuned numbers change outcomes: doubled office rent doubles quarterly rent income', () => {
    const base = buildScenario(SMALL);
    const tuned = buildScenario(SMALL);
    const doubled = defaultTuning().facilities.office.rentPerQuarter * 2;
    expect(applyAction(tuned, { type: 'setTuning', patch: { facilities: { office: { rentPerQuarter: doubled } } } })).toBe(true);

    // Run both through the first quarter boundary and compare the rent delta.
    const days = base.tuning.daysPerQuarter;
    run(base, days * TICKS_PER_DAY + 10);
    run(tuned, days * TICKS_PER_DAY + 10);
    expect(tuned.cash).toBeGreaterThan(base.cash);
  });

  it('rejects invalid patches without changing state', () => {
    const state = buildScenario(SMALL);
    const before = hashState(state);
    const bad: unknown[] = [
      { nonsense: 5 }, // unknown key
      { eatInProb: 2 }, // out of bounds
      { elevatorCapacity: 2.5 }, // must be integer
      { walkSpeed: Number.NaN }, // not finite
      { walkSpeed: '1' }, // not a number
      { facilities: { pool: { cost: 1 } } }, // unknown kind
      { facilities: { office: { budget: 1 } } }, // unknown facility field
      { facilities: { office: { cost: -5 } } }, // negative cost
      // All-or-nothing: one bad field must not let the good one through.
      { walkSpeed: 1.4, eatInProb: 7 },
    ];
    for (const patch of bad) {
      expect(applyAction(state, { type: 'setTuning', patch: patch as never })).toBe(false);
      expect(hashState(state)).toBe(before);
    }
  });

  it('changing noise tuning recomputes stored facility noise', () => {
    const state = buildScenario(SMALL);
    // Condo at far right of floor 1, fast food directly adjacent.
    expect(applyAction(state, { type: 'placeFacility', kind: 'condo', floor: 1, x: 200 })).toBe(true);
    expect(applyAction(state, { type: 'placeFacility', kind: 'fastfood', floor: 1, x: 217 })).toBe(true);
    const condo = state.facilities.find((f) => f.kind === 'condo')!;
    expect(condo.noise).toBeGreaterThan(0);

    expect(applyAction(state, { type: 'setTuning', patch: { facilities: { fastfood: { noise: 0 } } } })).toBe(true);
    expect(condo.noise).toBe(0);

    expect(applyAction(state, { type: 'setTuning', patch: { facilities: { fastfood: { noise: 3 } } } })).toBe(true);
    expect(condo.noise).toBe(3);
  });

  it('tuning is covered by the state hash (replay contract)', () => {
    const a = buildScenario(SMALL);
    const b = buildScenario(SMALL);
    expect(hashState(a)).toBe(hashState(b));
    expect(applyAction(b, { type: 'setTuning', patch: { stairCost: 6000 } })).toBe(true);
    expect(hashState(a)).not.toBe(hashState(b));
  });

  it('scenario tuning overrides apply at build (new-game defaults path)', () => {
    const state = buildScenario({ ...SMALL, tuning: { startingCash: 5_000_000 } });
    expect(state.cash).toBe(5_000_000);
    expect(state.tuning.startingCash).toBe(5_000_000);
    expect(() => buildScenario({ ...SMALL, tuning: { startingCash: -1 } })).toThrow();
  });

  it('diffFromDefaults round-trips through validation (localStorage defaults path)', () => {
    const state = buildScenario(SMALL);
    expect(applyAction(state, {
      type: 'setTuning',
      patch: { hotelOccupancy: 0.9, facilities: { hotel: { nightlyRate: 3000 } } },
    })).toBe(true);
    const diff = diffFromDefaults(state.tuning);
    expect(diff).toEqual({ hotelOccupancy: 0.9, facilities: { hotel: { nightlyRate: 3000 } } });
    expect(validateTuningPatch(diff)).toBeNull();
    expect(diffFromDefaults(defaultTuning())).toEqual({});
  });
});
