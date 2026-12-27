import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/sim/actions';
import { TICKS_PER_DAY } from '../src/sim/constants';
import { createTower, stands } from '../src/sim/tower';
import { go, people, put, run, site, village } from './helpers';

describe('building', () => {
  it('starts with an empty pier: a hall, a spine stub and 1,500 glim', () => {
    const s = createTower(1);
    expect(s.modules.map((m) => m.kind)).toEqual(['hall']);
    expect(s.spines).toHaveLength(1);
    expect(s.cash).toBe(1500);
    expect(people(s)).toHaveLength(0);
  });

  it('nothing floats: spine first, then plating, then rooms', () => {
    const s = createTower(1);
    expect(applyAction(s, { type: 'module', kind: 'loft', floor: 2, x: 14 })).toMatch(/plating/);
    expect(applyAction(s, { type: 'plate', floor: 1, x0: 14, x1: 15 })).toMatch(/spine/);
    go(s, { type: 'spine', spine: 1, top: 2 }, { type: 'plate', floor: 1, x0: 14, x1: 15 }, { type: 'plate', floor: 2, x0: 14, x1: 15 }, { type: 'module', kind: 'loft', floor: 2, x: 14 });
    expect(applyAction(s, { type: 'unplate', floor: 1, x0: 14, x1: 15 })).toBeNull(); // two bays may hang
    expect(applyAction(s, { type: 'unplate', floor: 2, x0: 14, x1: 14 })).toMatch(/Remove/);
  });

  it('decks reach six bays from a spine and hang at most two past the deck below', () => {
    const s = createTower(1);
    s.cash = 1e5;
    go(s, { type: 'spine', spine: 1, top: 2 }, { type: 'plate', floor: 1, x0: 0, x1: 27 });
    expect(s.plates[1].toString(2).split('1').length - 1).toBe(12); // six each side
    expect(applyAction(s, { type: 'plate', floor: 1, x0: 20, x1: 20 })).toMatch(/holds/);
    go(s, { type: 'unplate', floor: 1, x0: 16, x1: 19 }, { type: 'plate', floor: 2, x0: 14, x1: 19 });
    expect(((s.plates[2] >>> 14) & 0b111111).toString(2)).toBe('1111'); // two over deck, two hanging
    expect(applyAction(s, { type: 'unplate', floor: 1, x0: 14, x1: 15 })).toMatch(/fall/);
    expect(stands(s)).toBe(true);
  });

  it('keeps turbines in the water and rooms out of spines and each other', () => {
    const s = site(3);
    expect(applyAction(s, { type: 'module', kind: 'turbine', floor: 1, x: 7 })).toMatch(/water/);
    expect(applyAction(s, { type: 'module', kind: 'fabricator', floor: 1, x: 12 })).toMatch(/spine/);
    put(s, 'fabricator', 1, 7);
    expect(applyAction(s, { type: 'module', kind: 'loft', floor: 1, x: 9 })).toMatch(/already/);
    expect(applyAction(s, { type: 'spine', spine: 1, top: 12 })).toMatch(/Lid/);
  });

  it('undo gives everything back while it is recent, then removal pays 80%', () => {
    const s = site(3), before = s.cash;
    const f = put(s, 'fabricator', 1, 7);
    go(s, { type: 'undo' });
    expect(s.cash).toBe(before);
    put(s, 'fabricator', 1, 7);
    run(s, 3000);
    s.today.income = 0;
    const cash = s.cash;
    expect(applyAction(s, { type: 'undo' })).toMatch(/recent/);
    go(s, { type: 'remove', module: s.modules[s.modules.length - 1].id });
    expect(s.cash - cash).toBeCloseTo(f.cost * 0.8);
  });

  it('undo steps back through spines, decks and lines in order', () => {
    const s = createTower(3), cash = s.cash;
    go(s, { type: 'spine', spine: 1, top: 2 }, { type: 'plate', floor: 1, x0: 12, x1: 15 }, { type: 'line', spine: 1, low: 0, high: 2 }, { type: 'cab', line: 3 });
    for (let i = 0; i < 4; i++) go(s, { type: 'undo' });
    expect([s.cash, s.spines[0].top, s.plates[1], s.lines.length]).toEqual([cash, 0, 0, 0]);
  });

  it('removing a home costs ten days of rent, so build and remove never profits', () => {
    const s = village();
    run(s, TICKS_PER_DAY * 2);
    const home = s.modules.find((m) => m.kind === 'loft' && m.arrivesAt < 0)!, cash = s.cash, lived = people(s).filter((a) => a.home === home.id).length;
    expect(lived).toBe(4);
    go(s, { type: 'remove', module: home.id });
    expect(cash - s.cash).toBe(160);
    s.cash = 100;
    expect(applyAction(s, { type: 'remove', module: s.modules.find((m) => m.kind === 'loft' && m.arrivesAt < 0)!.id })).toMatch(/Rehousing/);
    run(s, 2400);
    expect(people(s).some((a) => a.home === home.id)).toBe(false);
  });
});
