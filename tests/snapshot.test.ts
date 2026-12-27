import { describe, expect, it } from 'vitest';
import { newGame } from '../src/sim/scenarios';
import { applyAction, hashState, run, tick } from '../src/sim/sim';
import { CATALOG } from '../src/sim/catalog';
import { TICKS_PER_HOUR } from '../src/sim/constants';
import { deckSpans, isClear, liftBanks } from '../src/view/structure';
import { inspect } from '../src/worker/inspect';
import { AGENT_STRIDE, CAR_STRIDE, POSE, ROOM_STRIDE } from '../src/worker/protocol';
import { routeOf, takeSnapshot, takeStructure } from '../src/worker/snapshot';

describe('starting towers', () => {
  it('Pier Nine opens with about 200 people, full funds and nothing refundable', () => {
    const s = newGame('pier');
    expect(s.agents.length).toBeGreaterThanOrEqual(190);
    expect(s.agents.length).toBeLessThanOrEqual(210);
    expect(s.cash).toBe(s.tuning.startingCash);
    expect([...s.facilities, ...s.shafts].every((p) => p.cost === 0)).toBe(true);
  });

  it('is the same tower every time', () => {
    expect(hashState(newGame('pier'))).toBe(hashState(newGame('pier')));
  });

  it('its lifts keep up: short average waits on the first day', () => {
    const s = newGame('pier');
    run(s, 17 * TICKS_PER_HOUR);
    expect(s.stats.boardedToday).toBeGreaterThan(300);
    expect(s.stats.totalWaitTicksToday / s.stats.boardedToday / 20).toBeLessThan(8);
  });
});

describe('snapshots for the view', () => {
  it('drawing a game never changes how it plays', () => {
    const drawn = newGame('pier'), plain = newGame('pier');
    for (let i = 0; i < 4 * TICKS_PER_HOUR; i++) {
      tick(drawn);
      tick(plain);
      if (i % 7 === 0) {
        takeSnapshot(drawn, 1, { type: 'agent', id: i % drawn.agents.length });
        takeStructure(drawn, 1);
        inspect(drawn, { type: 'agent', id: i % drawn.agents.length });
      }
    }
    expect(JSON.stringify(drawn)).toBe(JSON.stringify(plain));
  });

  it('shows every person in the tower exactly once, doing what the simulation says', () => {
    const s = newGame('pier');
    applyAction(s, { type: 'placeStair', floorLow: 0, x: 120 });
    const seen = new Set<number>();
    for (let i = 0; i < 6 * TICKS_PER_HOUR; i++) {
      tick(s);
      if (i % 11 !== 0) continue;
      const snap = takeSnapshot(s, 1, null);
      expect(snap.agents.length).toBe(s.agents.length * AGENT_STRIDE);
      const slots = new Set<string>();
      for (const a of s.agents) {
        const [, , pose, stress, ref, slot] = snap.agents.subarray(a.id * AGENT_STRIDE);
        seen.add(pose);
        expect(pose === POSE.stranded ? POSE.walking : pose).toBe(POSE[a.activity]);
        expect(stress).toBeCloseTo(a.stress, 3);
        if (pose === POSE.riding) {
          const shaft = s.shafts[snap.cars[ref * CAR_STRIDE]];
          expect(shaft.cars.some((c) => c.passengers[slot]?.agentId === a.id)).toBe(true);
        }
        if (pose === POSE.queuing) {
          const queue = slot >= 0 ? s.shafts[ref].queueUp[a.floor] : s.shafts[ref].queueDown[a.floor];
          expect(queue[slot >= 0 ? slot : -1 - slot]).toBe(a.id);
          const key = `${ref} ${a.floor} ${slot}`; // nobody shares a place in line
          expect(slots.has(key)).toBe(false);
          slots.add(key);
        }
      }
      const count = (activity: string) => s.agents.filter((a) => a.activity === activity).length;
      expect(snap.hud).toMatchObject({ queuing: count('queuing'), riding: count('riding'), inTower: s.agents.length - count('offsite') });
    }
    expect([...seen]).toEqual(expect.arrayContaining([POSE.walking, POSE.queuing, POSE.riding, POSE.settled]));
  });

  it('counts the people inside each room', () => {
    const s = newGame('pier');
    run(s, 5 * TICKS_PER_HOUR); // 11:00, everyone at work
    const snap = takeSnapshot(s, 1, null), i = s.facilities.findIndex((f) => f.kind === 'office');
    expect(snap.rooms[i * ROOM_STRIDE + 1]).toBe(CATALOG.office.workers);
  });

  it('people climb a ramp from one deck to the next without a jump', () => {
    const s = newGame('pier');
    const a = s.agents[0];
    applyAction(s, { type: 'placeStair', floorLow: 0, x: 120 });
    Object.assign(a, { activity: 'climbing', floor: 0, x: 120, destFloor: 1, legVia: 'stair', legViaId: 0, legFloor: 1, climbTicksLeft: s.tuning.stairClimbTicks, arriveTick: 0, leaveTick: 7000 });
    let x = 120, floor = 0;
    while (a.activity === 'climbing') {
      tick(s);
      const at = takeSnapshot(s, 1, null).agents;
      expect(Math.abs(at[0] - x)).toBeLessThan(1);
      expect(at[1] - floor).toBeGreaterThanOrEqual(0);
      expect(at[1] - floor).toBeLessThan(0.1);
      [x, floor] = [at[0], at[1]];
    }
    expect([x, floor]).toEqual([120, 1]);
  });

  it('draws a route that starts at the person and ends where they are going', () => {
    const s = newGame('pier');
    let checked = 0;
    for (let i = 0; i < 4 * TICKS_PER_HOUR; i++) {
      tick(s);
      for (const a of s.agents) {
        const route = routeOf(s, a);
        if (route.length === 0) continue;
        expect(route[0]).toEqual([a.x, a.floor]);
        if (a.floor === a.destFloor && a.legVia === 'none') expect(route[route.length - 1]).toEqual([a.targetX, a.destFloor]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('inspector', () => {
  it('uses this game\'s own words and real seconds', () => {
    const s = newGame('pier');
    run(s, 3 * TICKS_PER_HOUR);
    const text = [
      ...s.agents.map((a) => inspect(s, { type: 'agent', id: a.id })),
      ...s.facilities.map((f) => inspect(s, { type: 'facility', id: f.id })),
      ...s.shafts.map((q) => inspect(s, { type: 'shaft', id: q.id })),
    ].map((v) => JSON.stringify([v?.title, v?.rows, v?.links.map((l) => l.label), v?.buttons.map((b) => b.label)])).join('\n');
    expect(text).not.toMatch(/elevator|office|condo|hotel|fastfood|lobby|stress|\$/i);
    expect(text).toMatch(/\d seconds/);
  });

  it('answers null for things that no longer exist', () => {
    const s = newGame('pier');
    for (const type of ['agent', 'facility', 'shaft', 'stair'] as const) expect(inspect(s, { type, id: 9999 })).toBeNull();
  });
});

describe('tower shapes', () => {
  const s = newGame('pier');
  const shape = () => takeStructure(s, 1);

  it('decks reach from the first piece to the last, and bare spine stays bare', () => {
    const spans = deckSpans(shape());
    expect(spans[1]).toEqual({ x0: 144, x1: 211 });
    expect(spans[7]).toEqual({ x0: 144, x1: 211 });
    expect(spans[8]).toBeNull();
    expect(spans[0]!.x0).toBeLessThanOrEqual(144);
  });

  it('lifts side by side share one bank', () => {
    const banks = liftBanks(shape());
    expect(banks).toHaveLength(2);
    expect(banks[0]).toMatchObject({ x0: 176, x1: 184, index: 0, count: 2 });
    expect(banks[1]).toMatchObject({ x0: 176, x1: 184, index: 1, count: 2 });
  });

  it('the build outline agrees with the simulation about free space', () => {
    const w = CATALOG.fastfood.width;
    for (let floor = 1; floor < 10; floor++) {
      for (let x = 130; x < 225; x += 3) {
        const trial = structuredClone(s);
        const ok = applyAction(trial, { type: 'placeFacility', kind: 'fastfood', floor, x });
        expect(isClear(shape(), { low: floor, high: floor, x, width: w, overDecks: false })).toBe(ok);
      }
    }
  });
});
