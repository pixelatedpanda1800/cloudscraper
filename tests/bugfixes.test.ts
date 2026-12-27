import { describe, expect, it } from 'vitest';
import { applyAction, buildScenario, facilityById, hashState, run, tick, unitComplaints } from '../src/sim/sim';
import type { SimState } from '../src/sim/sim';
import { CATALOG } from '../src/sim/catalog';
import { ticksToSeconds } from '../src/sim/clock';
import { TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_SECOND } from '../src/sim/constants';
import { decodeSave, encodeSave } from '../src/persist';

/** Regression tests for the December 2026 review (money, elevators, saves). */

const at = (day: number, hour: number) => day * TICKS_PER_DAY + Math.floor((hour - 6) * TICKS_PER_HOUR);
const clone = (s: SimState): SimState => JSON.parse(JSON.stringify(s)) as SimState;

describe('rooms nobody can reach', () => {
  // Ten office floors and no way up at all.
  const CUT_OFF = { seed: 3, officeFloors: 10, shafts: 0, carsPerShaft: 1, officesPerFloor: 4 };

  it('earn no rent, upset their tenants, and say why', () => {
    const s = buildScenario(CUT_OFF);
    const cash = s.cash;
    run(s, at(0, 16));
    const office = s.facilities.find((f) => f.kind === 'office')!;
    const worker = s.agents.find((a) => a.homeFacilityId === office.id)!;
    expect(worker.stress).toBeGreaterThan(20);
    expect(worker.stressStrandedToday).toBeGreaterThan(20);
    expect(unitComplaints(s, office.id)[0].cause).toBe('no route');

    run(s, at(3, 1) - s.tick); // past the first rent day
    expect(s.cash).toBe(cash);
    expect(office.satisfaction).toBeLessThan(30);
  });

  it('stranded workers go home at the end of the shift instead of living in the lobby', () => {
    const s = buildScenario(CUT_OFF);
    run(s, at(0, 14));
    expect(s.agents.some((a) => a.activity === 'walking')).toBe(true);
    run(s, at(0, 19) - s.tick);
    expect(s.agents.every((a) => a.activity === 'offsite')).toBe(true);
  });

  it('lose their tenants, and only re-let once a route exists', () => {
    const s = buildScenario({ ...CUT_OFF, officeFloors: 1 });
    run(s, at(12, 1));
    const offices = s.facilities.filter((f) => f.kind === 'office');
    expect(offices.every((f) => f.vacant)).toBe(true);
    expect(applyAction(s, { type: 'placeStair', floorLow: 0, x: 150 })).toBe(true);
    run(s, TICKS_PER_DAY);
    expect(offices.every((f) => !f.vacant)).toBe(true);
  });

  it('a home cannot be sold until someone can get to it', () => {
    const s = buildScenario({ ...CUT_OFF, officeFloors: 1 });
    applyAction(s, { type: 'placeFacility', kind: 'condo', floor: 1, x: 200 });
    const condo = s.facilities[s.facilities.length - 1];
    const cash = s.cash;
    run(s, at(1, 1));
    expect(condo.sold).toBe(false);
    expect(s.cash).toBe(cash);
    applyAction(s, { type: 'placeStair', floorLow: 0, x: 150 });
    run(s, TICKS_PER_DAY);
    expect(condo.sold).toBe(true);
  });

  it('a room served only by a staff elevator is not reachable for tenants', () => {
    const s = buildScenario({ ...CUT_OFF, officeFloors: 3 });
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'service', x: 60, floor: 0 })).toBe(true);
    const cash = s.cash;
    run(s, at(3, 1));
    expect(s.cash).toBe(cash);
  });

  it('an express never carries people further from where they are going', () => {
    const s = buildScenario({ ...CUT_OFF, officeFloors: 20, tuning: { startingCash: 10_000_000 } });
    for (const f of s.facilities.filter((x) => x.floor === 15)) {
      applyAction(s, { type: 'demolishFacility', facilityId: f.id });
    }
    expect(applyAction(s, { type: 'placeFacility', kind: 'lobby', floor: 15, x: 0 })).toBe(true);
    expect(applyAction(s, { type: 'placeShaft', shaftType: 'express', x: 60, floor: 0 })).toBe(true);
    // Floors 1–7 are closer to the ground than to the sky lobby: riding up is no help.
    const low = new Set(s.facilities.filter((f) => f.kind === 'office' && f.floor <= 7).map((f) => f.id));
    for (let i = 0; i < at(0, 12); i++) {
      tick(s);
      for (const p of s.shafts[0].cars[0].passengers) {
        expect(low.has(s.agents[p.agentId].homeFacilityId)).toBe(false);
      }
    }
  });
});

describe('homes cannot be farmed for sale money', () => {
  const OPTS = { seed: 11, officeFloors: 2, shafts: 2, carsPerShaft: 2, officesPerFloor: 3 };

  it('sell, demolish, rebuild loses money every time round', () => {
    const s = buildScenario({ ...OPTS, tuning: { daysPerQuarter: 1000 } }); // keep rent out of it
    let cash = s.cash;
    for (let day = 1; day <= 4; day++) {
      expect(applyAction(s, { type: 'placeFacility', kind: 'condo', floor: 2, x: 200 })).toBe(true);
      const condo = s.facilities[s.facilities.length - 1];
      run(s, at(day, 1) - s.tick);
      expect(condo.sold).toBe(true);
      expect(applyAction(s, { type: 'demolishFacility', facilityId: condo.id })).toBe(true);
      expect(s.cash).toBe(cash - CATALOG.condo.cost);
      cash = s.cash;
    }
  });

  it('charges what the home sold for, even if prices were tuned since, and refuses if unaffordable', () => {
    const s = buildScenario(OPTS);
    applyAction(s, { type: 'placeFacility', kind: 'condo', floor: 2, x: 200 });
    const condo = s.facilities[s.facilities.length - 1];
    run(s, at(1, 1));
    applyAction(s, { type: 'setTuning', patch: { facilities: { condo: { salePrice: 1 } } } });
    s.cash = CATALOG.condo.salePrice - 1;
    expect(applyAction(s, { type: 'demolishFacility', facilityId: condo.id })).toBe(false);
    expect(facilityById(s, condo.id)).toBe(condo);
    expect(s.cash).toBe(CATALOG.condo.salePrice - 1);
    s.cash = CATALOG.condo.salePrice;
    expect(applyAction(s, { type: 'demolishFacility', facilityId: condo.id })).toBe(true);
    expect(s.cash).toBe(0);
  });
});

describe('elevators', () => {
  it('never open their doors for nobody, and still get everyone home', () => {
    const s = buildScenario({ seed: 42, officeFloors: 14, shafts: 6, carsPerShaft: 3, officesPerFloor: 12 });
    let empty = 0;
    let opened = 0;
    while (s.tick < at(0, 23)) {
      const before = s.shafts.map((sh) => sh.cars.map((c) => c.state + c.passengers.map((p) => p.agentId).join()));
      tick(s);
      s.shafts.forEach((sh, i) =>
        sh.cars.forEach((c, j) => {
          if (c.state !== 'doors' || before[i][j].startsWith('doors')) return;
          opened++;
          if (before[i][j].replace(/^[a-z]+/, '') === c.passengers.map((p) => p.agentId).join()) empty++;
        }),
      );
    }
    expect(opened).toBeGreaterThan(500);
    expect(empty).toBe(0);
    expect(s.agents.filter((a) => a.activity === 'offsite').length).toBeGreaterThan(s.agents.length * 0.95);
  });

  it('a climbing car passes people who want to go down, and collects them on the way back', () => {
    const s = buildScenario({ seed: 1, officeFloors: 10, shafts: 1, carsPerShaft: 1, officesPerFloor: 1 });
    const sh = s.shafts[0];
    const queue = (id: number, floor: number, dest: number) => {
      const a = s.agents[id];
      Object.assign(a, { activity: 'queuing', floor, x: sh.x, shaftId: sh.id, destFloor: dest, targetX: 100, legVia: 'shaft', legViaId: sh.id, legFloor: dest, intent: 'leave', arriveTick: 1, leaveTick: 2 });
      (dest > floor ? sh.queueUp : sh.queueDown)[floor].push(id);
    };
    queue(0, 0, 9);
    queue(1, 4, 0);
    const stops: number[] = [];
    for (let i = 0; i < 300; i++) {
      const was = sh.cars[0].state;
      tick(s);
      if (sh.cars[0].state === 'doors' && was !== 'doors') stops.push(sh.cars[0].pos);
    }
    expect(stops).toEqual([0, 9, 4, 0]);
  });
});

describe('wait times', () => {
  it('a complaint quotes the same real seconds as the elevator panel', () => {
    expect(ticksToSeconds(TICKS_PER_SECOND * 55)).toBe(55);
    const s = buildScenario({ seed: 11, officeFloors: 14, shafts: 1, carsPerShaft: 1, officesPerFloor: 12 });
    run(s, at(0, 10.5));
    const office = s.facilities.find((f) => f.kind === 'office')!;
    const c = unitComplaints(s, office.id).find((x) => x.cause === 'elevator waits')!;
    const longest = Math.max(
      ...s.agents
        .filter((a) => a.homeFacilityId === office.id)
        .map((a) => Math.max(a.worstWaitTicks, a.activity === 'queuing' ? a.waitTicks : 0)),
    );
    expect(c.waitSec).toBe(Math.round(longest / TICKS_PER_SECOND));
  });
});

describe('save check', () => {
  const busy = () => {
    const s = buildScenario({ seed: 5, officeFloors: 9, shafts: 2, carsPerShaft: 2, officesPerFloor: 6 });
    applyAction(s, { type: 'placeFacility', kind: 'condo', floor: 2, x: 200 });
    applyAction(s, { type: 'placeStair', floorLow: 0, x: 160 });
    run(s, at(0, 9));
    return s;
  };

  it('notices a change to any single value anywhere in the save', () => {
    const s = busy();
    const base = hashState(s);
    const missed: string[] = [];
    const swaps: Record<string, string[]> = {
      kind: ['lobby', 'office', 'condo', 'fastfood', 'hotel', 'housekeeping', 'security'],
      activity: ['offsite', 'walking', 'queuing', 'riding', 'climbing', 'settled'],
      intent: ['work', 'leave', 'lunch-out', 'lunch-back', 'lunch-back-pending', 'service', 'none'],
      role: ['officeWorker', 'resident', 'staff', 'hotelGuest', 'housekeeper'],
      legVia: ['none', 'shaft', 'stair'],
      state: ['idle', 'moving', 'doors'],
      type: ['standard', 'service', 'express'],
    };
    const probe = (o: Record<string, unknown>, path: string) => {
      for (const [k, v] of Object.entries(o)) {
        const alts: unknown[] =
          typeof v === 'number' ? [v + 1] : typeof v === 'boolean' ? [!v] : typeof v === 'string' ? swaps[k].filter((x) => x !== v) : [];
        for (const alt of alts) {
          o[k] = alt;
          if (hashState(s) === base) missed.push(`${path}.${k}: ${String(v)} → ${String(alt)}`);
          o[k] = v;
        }
      }
    };
    const rec = (o: unknown) => o as Record<string, unknown>;
    probe(rec(s), 'state');
    probe(rec(s.stats), 'stats');
    probe(rec(s.facilities[3]), 'facility');
    probe(rec(s.agents[7]), 'agent');
    probe(rec(s.stairs[0]), 'stair');
    probe(rec(s.shafts[0]), 'shaft');
    probe(rec(s.shafts[0].cars[0]), 'car');
    expect(missed).toEqual([]);
  });

  it('notices large cash edits that used to wrap around to the same value', () => {
    const s = busy();
    const h = hashState(s);
    s.cash += 4_194_304;
    expect(hashState(s)).not.toBe(h);
  });

  it('notices a schedule change inside a save file', () => {
    const s = busy();
    const file = JSON.parse(encodeSave(s, [], '2026-12-27T00:00:00Z'));
    file.state.agents[0].leaveTick += 60;
    expect(decodeSave(JSON.stringify(file))).toBeNull();
  });
});

describe('former tenants', () => {
  it('are reused, so tenants coming and going never grow the save', () => {
    const s = buildScenario({ seed: 9, officeFloors: 3, shafts: 2, carsPerShaft: 2, officesPerFloor: 3 });
    const start = s.agents.length;
    for (let i = 0; i < 10; i++) {
      applyAction(s, { type: 'placeFacility', kind: 'office', floor: 3, x: 200 });
      run(s, 3000);
      applyAction(s, { type: 'demolishFacility', facilityId: s.facilities[s.facilities.length - 1].id });
      run(s, 3000); // time to walk out
    }
    expect(s.agents.length).toBeLessThanOrEqual(start + CATALOG.office.workers);
    s.agents.forEach((a, i) => expect(a.id).toBe(i));
  });

  it('are not reused while still walking out, and leave nothing behind', () => {
    const s = buildScenario({ seed: 9, officeFloors: 3, shafts: 2, carsPerShaft: 2, officesPerFloor: 3 });
    run(s, at(0, 11));
    const n = s.agents.length;
    const office = s.facilities.find((f) => f.kind === 'office' && f.floor === 3)!;
    applyAction(s, { type: 'demolishFacility', facilityId: office.id });
    applyAction(s, { type: 'placeFacility', kind: 'office', floor: 3, x: 200 });
    expect(s.agents.length).toBe(n + CATALOG.office.workers); // old ones still inside
    run(s, 2000);
    const snapshot = clone(s);
    applyAction(s, { type: 'placeFacility', kind: 'office', floor: 2, x: 200 });
    const unit = s.facilities[s.facilities.length - 1];
    const hires = s.agents.filter((a) => a.homeFacilityId === unit.id);
    expect(s.agents.length).toBe(snapshot.agents.length);
    for (const h of hires) {
      expect(h.stress).toBe(0);
      expect(h.peakStressToday).toBe(0);
      expect(h.worstWaitShaftId).toBe(-1);
    }
  });
});
