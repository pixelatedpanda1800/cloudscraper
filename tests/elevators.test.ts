import { describe, expect, it } from 'vitest';
import { applyAction, buildScenario, hashState, run, runWithLog } from '../src/sim/sim';
import type { LoggedAction } from '../src/sim/sim';
import { TICKS_PER_DAY } from '../src/sim/constants';
import { isLobbyFloor, lobbyFloors, nextLobbyAbove, zoneBottom } from '../src/sim/tower';

/** Elevator placement rules + types + sky lobbies (GDD §7). All player-facing
 *  placement goes through the placeShaft / placeFacility(lobby) actions, so it
 *  must stay replay-deterministic. */

// 21-floor tower (0..20) so a sky lobby fits at floor 15.
const TALL = { seed: 5, officeFloors: 20, shafts: 1, carsPerShaft: 2, officesPerFloor: 4 };

/** A sky lobby is full-width, so the floor must be cleared of rooms first —
 *  exactly what a player does. Returns a log fragment that does the same, for
 *  the replay test (ids are deterministic for a given scenario). */
function floorFacilityIds(opts: typeof TALL & { tuning?: object }, floor: number): number[] {
  const scratch = buildScenario(opts);
  return scratch.facilities.filter((f) => f.floor === floor && f.kind !== 'lobby').map((f) => f.id);
}
function clearFloor(s: ReturnType<typeof buildScenario>, floor: number): void {
  for (const f of s.facilities.filter((f) => f.floor === floor && f.kind !== 'lobby')) {
    applyAction(s, { type: 'demolishFacility', facilityId: f.id });
  }
}

describe('elevator placement rules (GDD §7)', () => {
  it('a standard shaft placed in the ground zone spans the tower (no sky lobby yet)', () => {
    const s = buildScenario({ ...TALL, tuning: { startingCash: 10_000_000 } });
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 120, floor: 5 })).toBe(true);
    const sh = s.shafts[s.shafts.length - 1];
    expect(sh.type).toBe('standard');
    expect(sh.lowFloor).toBe(0);
    // Capped by maxStandardSpan (30) or top floor (20) — here the top floor.
    expect(sh.highFloor).toBe(20);
  });

  it('min spacing rule rejects a shaft placed too close to another', () => {
    const s = buildScenario({ ...TALL, tuning: { startingCash: 10_000_000, minShaftSpacing: 5 } });
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 120, floor: 1 })).toBe(true);
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 123, floor: 1 })).toBe(false); // gap 3 < 5
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 126, floor: 1 })).toBe(true); // gap 6 ≥ 5
  });

  it('per-zone shaft cap is enforced and tunable', () => {
    const s = buildScenario({ ...TALL, tuning: { startingCash: 100_000_000, maxShaftsPerZone: 3, minShaftSpacing: 4 } });
    // Scenario already built 1 shaft in the ground zone; cap is 3, so 2 more fit.
    // (x ≥ 130 keeps clear of the office band at x 80–118.)
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 130, floor: 1 })).toBe(true);
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 140, floor: 1 })).toBe(true);
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 150, floor: 1 })).toBe(false); // 4th > cap 3
  });

  it('placing a sky lobby opens a second zone; standard shafts span lobby-to-lobby', () => {
    const s = buildScenario({ ...TALL, tuning: { startingCash: 10_000_000 } });
    expect(lobbyFloors(s)).toEqual([0]);
    // Sky lobby only on a multiple of the interval (15), on a clear floor.
    expect(applyAction(s, { type: 'placeFacility', kind: 'lobby', floor: 15, x: 0 })).toBe(false); // floor 15 still has offices
    clearFloor(s, 15);
    expect(applyAction(s, { type: 'placeFacility', kind: 'lobby', floor: 15, x: 0 })).toBe(true);
    expect(applyAction(s, { type: 'placeFacility', kind: 'lobby', floor: 14, x: 0 })).toBe(false); // not on interval
    expect(lobbyFloors(s)).toEqual([0, 15]);
    expect(isLobbyFloor(s, 15)).toBe(true);
    expect(zoneBottom(s, 8)).toBe(0);
    expect(zoneBottom(s, 18)).toBe(15);
    expect(nextLobbyAbove(s, 0)).toBe(15);

    // A standard shaft anchored below the sky lobby now spans only [0,15].
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 120, floor: 5 })).toBe(true);
    const lower = s.shafts[s.shafts.length - 1];
    expect(lower.lowFloor).toBe(0);
    expect(lower.highFloor).toBe(15);
    // One anchored above spans [15,20].
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 128, floor: 18 })).toBe(true);
    const upper = s.shafts[s.shafts.length - 1];
    expect(upper.lowFloor).toBe(15);
    expect(upper.highFloor).toBe(20);
  });

  it('express spans full height and is capped tower-wide', () => {
    const s = buildScenario({ ...TALL, tuning: { startingCash: 100_000_000, maxExpressShafts: 1, minShaftSpacing: 4 } });
    // x=60 sits clear of the office band (80–118) on every floor the full-height express spans.
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'express', x: 60, floor: 0 })).toBe(true);
    const ex = s.shafts[s.shafts.length - 1];
    expect(ex.type).toBe('express');
    expect(ex.lowFloor).toBe(0);
    expect(ex.highFloor).toBe(20);
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'express', x: 68, floor: 0 })).toBe(false); // cap 1
  });

  it('the ground lobby can never be demolished; a sky lobby can', () => {
    const s = buildScenario({ ...TALL, tuning: { startingCash: 10_000_000 } });
    const ground = s.facilities.find((f) => f.kind === 'lobby' && f.floor === 0)!;
    expect(applyAction(s, { type: 'demolishFacility', facilityId: ground.id })).toBe(false);
    clearFloor(s, 15);
    expect(applyAction(s, { type: 'placeFacility', kind: 'lobby', floor: 15, x: 0 })).toBe(true);
    const sky = s.facilities.find((f) => f.kind === 'lobby' && f.floor === 15)!;
    expect(applyAction(s, { type: 'demolishFacility', facilityId: sky.id })).toBe(true);
    expect(lobbyFloors(s)).toEqual([0]);
  });

  it('replays identically through placeShaft, sky lobby, and express over two days', () => {
    const opts = { ...TALL, tuning: { startingCash: 50_000_000 } };
    // Clear floor 15 (deterministic ids), then place a sky lobby + shafts.
    const log: LoggedAction[] = [
      ...floorFacilityIds(opts, 15).map((id, i): LoggedAction => ({
        tick: 100 + i,
        action: { type: 'demolishFacility', facilityId: id },
      })),
      { tick: 300, action: { type: 'placeFacility', kind: 'lobby', floor: 15, x: 0 } },
      { tick: 400, action: { type: 'placeShaft', shaftType: 'standard', x: 120, floor: 3 } },
      { tick: 500, action: { type: 'placeShaft', shaftType: 'standard', x: 128, floor: 18 } },
      { tick: 600, action: { type: 'placeShaft', shaftType: 'express', x: 136, floor: 0 } },
      { tick: 700, action: { type: 'placeShaft', shaftType: 'service', x: 144, floor: 3 } },
    ];
    const live = buildScenario(opts);
    runWithLog(live, log, 2 * TICKS_PER_DAY);
    const replay = buildScenario(opts);
    runWithLog(replay, log, 2 * TICKS_PER_DAY);
    expect(hashState(replay)).toBe(hashState(live));
    expect(JSON.stringify(replay)).toBe(JSON.stringify(live));
  });

  it('express cars are bigger and faster than standard (GDD §7)', () => {
    const s = buildScenario({ ...TALL, tuning: { startingCash: 50_000_000, minShaftSpacing: 4 } });
    const ex = s.tuning.expressCapacityMultiplier;
    const spd = s.tuning.expressSpeedMultiplier;
    expect(ex).toBeGreaterThan(1);
    expect(spd).toBeGreaterThan(1);

    // A full express car crosses a fixed gap in fewer ticks than a standard car
    // would, and holds capacity× more riders. Check the movement math directly:
    // ticks to climb one floor = ceil(1 / speed).
    const standardTicksPerFloor = Math.ceil(1 / s.tuning.elevatorSpeed);
    const expressTicksPerFloor = Math.ceil(1 / (s.tuning.elevatorSpeed * spd));
    expect(expressTicksPerFloor).toBeLessThan(standardTicksPerFloor);

    // Express capacity is capacity× the base.
    expect(s.tuning.elevatorCapacity * ex).toBeGreaterThan(s.tuning.elevatorCapacity);
  });

  it('an express car actually loads beyond standard capacity under load', () => {
    // Tall, dense tower funnelling everyone through one express between two lobbies.
    const opts = { seed: 9, officeFloors: 20, shafts: 2, carsPerShaft: 2, officesPerFloor: 9 };
    const s = buildScenario({ ...opts, tuning: { startingCash: 100_000_000, minShaftSpacing: 4 } });
    clearFloor(s, 15);
    applyAction(s, { type: 'placeFacility', kind: 'lobby', floor: 15, x: 0 });
    applyAction(s, { type: 'placeShaft', shaftType: 'express', x: 70, floor: 0 });
    const express = s.shafts.find((sh) => sh.type === 'express')!;
    let peak = 0;
    for (let i = 0; i < 400; i++) {
      run(s, 25);
      for (const car of express.cars) peak = Math.max(peak, car.passengers.length);
    }
    // It should exceed the base standard capacity (20) at least once — proof the
    // bigger express car is actually being used, not just declared.
    expect(peak).toBeGreaterThan(s.tuning.elevatorCapacity);
    expect(peak).toBeLessThanOrEqual(s.tuning.elevatorCapacity * s.tuning.expressCapacityMultiplier);
  });

  it('express carries riders only between lobby floors', () => {
    const s = buildScenario({ ...TALL, tuning: { startingCash: 50_000_000, minShaftSpacing: 4 } });
    // Sky lobby + a standard shaft in each zone + an express connecting them.
    clearFloor(s, 15);
    applyAction(s, { type: 'placeFacility', kind: 'lobby', floor: 15, x: 0 });
    applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 120, floor: 3 });
    applyAction(s, { type: 'placeShaft', shaftType: 'standard', x: 128, floor: 18 });
    applyAction(s, { type: 'placeShaft', shaftType: 'express', x: 60, floor: 0 });
    const express = s.shafts.find((sh) => sh.type === 'express')!;
    // Run through a morning commute and confirm every express passenger both
    // boards and is bound for a lobby floor.
    const lobbies = new Set(lobbyFloors(s));
    for (let i = 0; i < 200; i++) {
      run(s, 50);
      for (const car of express.cars) {
        for (const p of car.passengers) {
          expect(lobbies.has(p.dest)).toBe(true);
        }
      }
    }
  });
});
