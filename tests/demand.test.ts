import { describe, expect, it } from 'vitest';
import { applyAction, buildScenario, hashState, run, runWithLog } from '../src/sim/sim';
import type { LoggedAction, SimState } from '../src/sim/sim';
import { TICKS_PER_DAY } from '../src/sim/constants';

/** In-tower evening demand from residents and hotel guests (GDD §4): once home
 *  for the evening, some head to an in-tower commercial venue, spend, and
 *  return — the same "outing" machinery office-worker lunches use. Eat-in only:
 *  with no venue they simply stay in. */

// A resident's only source of a 'lunch-out' intent is a dining outing (they
// never take a work lunch), so counting those transitions isolates the feature.
function diningDeparturesByRole(
  s: SimState,
  role: string,
  ticks: number,
): Map<number, number> {
  const perAgent = new Map<number, number>();
  const last = new Map<number, string>();
  for (let t = 0; t < ticks; t++) {
    run(s, 1);
    for (const a of s.agents) {
      if (a.role !== role) continue;
      const prev = last.get(a.id) ?? '';
      if (a.intent === 'lunch-out' && prev !== 'lunch-out') {
        perAgent.set(a.id, (perAgent.get(a.id) ?? 0) + 1);
      }
      last.set(a.id, a.intent);
    }
  }
  return perAgent;
}

describe('resident evening demand (GDD §4)', () => {
  it('residents dine at an in-tower venue, at most once per day', () => {
    const s = buildScenario({
      seed: 4,
      officeFloors: 6,
      shafts: 3,
      carsPerShaft: 2,
      officesPerFloor: 2,
      tuning: { startingCash: 20_000_000, residentEveningOutProb: 1 }, // force the outing
    });
    applyAction(s, { type: 'placeFacility', kind: 'condo', floor: 2, x: 180 });
    applyAction(s, { type: 'placeFacility', kind: 'fastfood', floor: 4, x: 150 });

    const perAgent = diningDeparturesByRole(s, 'resident', TICKS_PER_DAY * 2);
    expect(perAgent.size).toBeGreaterThan(0); // someone dined
    for (const count of perAgent.values()) {
      expect(count).toBeLessThanOrEqual(2); // ≤ once per day over two days
    }
  });

  it('the outing is eat-in only: with no venue, residents make no dining trips', () => {
    const s = buildScenario({
      seed: 4,
      officeFloors: 6,
      shafts: 3,
      carsPerShaft: 2,
      officesPerFloor: 2,
      tuning: { startingCash: 20_000_000, residentEveningOutProb: 1 },
    });
    applyAction(s, { type: 'placeFacility', kind: 'condo', floor: 2, x: 180 });
    // No commercial venue placed.
    const perAgent = diningDeparturesByRole(s, 'resident', TICKS_PER_DAY);
    expect(perAgent.size).toBe(0);
  });

  it('residents dining is real income: a venue earns more with residents present', () => {
    // Two identical towers; one gets a resident-heavy condo, both get fast food.
    // The condo tower should collect strictly more fast-food spend over a day.
    const mk = (withCondo: boolean) => {
      const s = buildScenario({
        seed: 11,
        officeFloors: 6,
        shafts: 3,
        carsPerShaft: 2,
        officesPerFloor: 2,
        // No office lunches, so all venue spend here is resident dining.
        tuning: { startingCash: 20_000_000, residentEveningOutProb: 1, eatInProb: 0 },
      });
      if (withCondo) applyAction(s, { type: 'placeFacility', kind: 'condo', floor: 2, x: 180 });
      applyAction(s, { type: 'placeFacility', kind: 'fastfood', floor: 4, x: 150 });
      const before = s.cash;
      run(s, TICKS_PER_DAY); // one full day, no quarter boundary
      return s.cash - before;
    };
    // With eatInProb 0, office workers never spend; only condo residents do.
    expect(mk(true)).toBeGreaterThan(mk(false));
  });
});

describe('hotel guest evening demand (GDD §4)', () => {
  it('checked-in guests dine at an in-tower venue', () => {
    // 2★ tower (≥300 agents) so hotels are unlocked.
    const s = buildScenario({
      seed: 7,
      officeFloors: 10,
      shafts: 4,
      carsPerShaft: 2,
      officesPerFloor: 6,
      tuning: { startingCash: 50_000_000, guestDineProb: 1, hotelOccupancy: 1 },
    });
    expect(s.star).toBe(2);
    applyAction(s, { type: 'placeFacility', kind: 'hotel', floor: 5, x: 200 });
    applyAction(s, { type: 'placeFacility', kind: 'housekeeping', floor: 1, x: 200 });
    applyAction(s, { type: 'placeFacility', kind: 'fastfood', floor: 4, x: 150 });

    const perAgent = diningDeparturesByRole(s, 'hotelGuest', TICKS_PER_DAY * 2);
    expect(perAgent.size).toBeGreaterThan(0);
    for (const count of perAgent.values()) expect(count).toBeLessThanOrEqual(2);
  });
});

describe('determinism', () => {
  it('replays identically with resident + guest dining over two days', () => {
    const opts = {
      seed: 21,
      officeFloors: 10,
      shafts: 4,
      carsPerShaft: 2,
      officesPerFloor: 6,
      tuning: { startingCash: 50_000_000, residentEveningOutProb: 0.5, guestDineProb: 0.5 },
    };
    const log: LoggedAction[] = [
      { tick: 200, action: { type: 'placeFacility', kind: 'condo', floor: 2, x: 190 } },
      { tick: 300, action: { type: 'placeFacility', kind: 'fastfood', floor: 3, x: 150 } },
      { tick: 400, action: { type: 'placeFacility', kind: 'hotel', floor: 6, x: 200 } },
      { tick: 500, action: { type: 'placeFacility', kind: 'housekeeping', floor: 1, x: 200 } },
    ];
    const live = buildScenario(opts);
    runWithLog(live, log, 2 * TICKS_PER_DAY);
    const replay = buildScenario(opts);
    runWithLog(replay, log, 2 * TICKS_PER_DAY);
    expect(hashState(replay)).toBe(hashState(live));
    expect(JSON.stringify(replay)).toBe(JSON.stringify(live));
  });
});
