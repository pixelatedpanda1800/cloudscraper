import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/sim/actions';
import { dayOf } from '../src/sim/clock';
import { TICKS_PER_DAY } from '../src/sim/constants';
import { payOf } from '../src/sim/economy';
import { drawOf } from '../src/sim/power';
import { run, tick } from '../src/sim/sim';
import { CAUSES, type ModuleKind } from '../src/sim/types';
import { autoplay } from '../scripts/autoplay';
import { go, people, put, site, village } from './helpers';

const cause = (c: (typeof CAUSES)[number]) => CAUSES.indexOf(c);

describe('homes and work', () => {
  it('the first resident steps off a boat within a minute and moves in', () => {
    const s = site(3), home = put(s, 'loft', 2, 14);
    let landed = -1;
    for (let i = 0; i < 1200 && landed < 0; i++) { tick(s); if (people(s).length > 0) landed = s.tick; }
    expect(landed).toBeGreaterThan(0);
    run(s, 500);
    expect(people(s).filter((a) => a.home === home.id)).toHaveLength(4);
  });

  it('a home nobody can reach stays empty and pays nothing', () => {
    const s = site(4, false), home = put(s, 'loft', 4, 15);
    run(s, TICKS_PER_DAY + 10);
    expect(people(s)).toHaveLength(0);
    expect(payOf(s, home)).toEqual({ glim: 0, why: 'unreachable' });
    expect(home.lastWhy).toBe('unreachable');
  });

  it('cutting the only lift strands people, who lose patience, and the home stops paying', () => {
    const s = village();
    run(s, TICKS_PER_DAY);
    go(s, { type: 'removeLine', line: s.lines[0].id });
    run(s, TICKS_PER_DAY);
    expect(Math.max(...people(s).map((a) => a.lost[cause('stranded')]), 0) + s.modules.filter((m) => m.lastWhy === 'unreachable').length).toBeGreaterThan(5);
    expect(s.history[1].rent).toBe(0);
  });

  it('a counter needs two crew inside, seats eight, and earns per meal', () => {
    const s = village(), n = s.modules.find((m) => m.kind === 'noodle')!;
    let most = 0, openAlone = false;
    for (let i = 0; i < TICKS_PER_DAY * 3; i++) {
      tick(s);
      most = Math.max(most, n.guests);
      if (s.tick % 20 === 0 && n.open && people(s).filter((a) => a.work === n.id && a.goal === 'work' && a.act === 'stay').length < 2) openAlone = true;
      if (n.guests !== people(s).filter((a) => a.seated && a.place === n.id).length) throw new Error('a seat was lost');
    }
    expect(most).toBeGreaterThan(2);
    expect(most).toBeLessThanOrEqual(8);
    expect(openAlone).toBe(false);
    expect(s.history[2].visits).toBeGreaterThan(10);
  });

  it('a shift bell moves a crew, not the clock', () => {
    const start = (bell: -1 | 0 | 1) => { const s = village(), f = s.modules.find((m) => m.kind === 'fabricator')!; run(s, 4000); go(s, { type: 'bell', module: f.id, bell }); run(s, TICKS_PER_DAY * 2 - 4300); return people(s).filter((a) => a.work === f.id && a.shift === 0).map((a) => a.startAt); };
    const early = start(-1), late = start(1);
    expect(early.length).toBe(3);
    early.forEach((t, i) => expect(late[i] - t).toBe(600));
  });
});

describe('spill', () => {
  it('heat rises two decks and warms homes too much and bathhouses for free', () => {
    const s = village(), bath = s.modules.find((m) => m.kind === 'bathhouse')!;
    expect(drawOf(s, bath)).toBe(30);
    const home = put(s, 'loft', 3, 8), high = put(s, 'loft', 4, 8);
    run(s, 2400);
    expect(drawOf(s, bath)).toBe(8);
    const f = s.modules.find((m) => m.kind === 'fabricator')!;
    expect(home.spill).toMatchObject({ heat: 1, heatFrom: f.id });
    expect(high.spill.heat).toBe(0);
  });

  it('noise runs along a deck until a spine or an empty bay stops it, and people know who to blame', () => {
    const s = village(), f = s.modules.find((m) => m.kind === 'fabricator')!;
    const near = put(s, 'loft', 1, 10), next = put(s, 'loft', 1, 11), counter = s.modules.find((m) => m.kind === 'noodle')!;
    run(s, 2700);
    expect([near.spill.noise, next.spill.noise, counter.spill.noise]).toEqual([2, 2, 0]);
    go(s, { type: 'remove', module: near.id });
    expect(next.spill.noise).toBe(0);
    const again = put(s, 'loft', 1, 10);
    run(s, TICKS_PER_DAY * 2 - s.tick - 100);
    const sore = people(s).filter((a) => a.home === again.id && a.lost[cause('noise')] > 0);
    expect(sore.length).toBeGreaterThan(0);
    expect(sore[0].blame[cause('noise')]).toBe(f.id);
  });

  it('worn rooms leak on whatever is below, and a crewed stall stops that happening', () => {
    const s = village(), above = s.modules.find((m) => m.kind === 'loft' && m.floor === 4 && m.x === 14)!, below = s.modules.find((m) => m.kind === 'loft' && m.floor === 3 && m.x === 14)!;
    above.condition = 20;
    run(s, 301);
    expect(below.spill).toMatchObject({ leak: 1, leakFrom: above.id });
    go(s, { type: 'mend', module: above.id });
    expect(below.spill.leak).toBe(0);
    run(s, TICKS_PER_DAY * 5);
    expect(Math.min(...s.modules.filter((m) => m.floor > 0).map((m) => m.condition))).toBeGreaterThan(75);
  });
});

describe('power', () => {
  it('uses the tide before the grid, and bills only the grid', () => {
    const s = village();
    run(s, TICKS_PER_DAY);
    const r = s.history[0];
    expect(r.own).toBeGreaterThan(r.bought);
    expect(r.gridBill).toBeCloseTo(r.bought * 0.2, 3);
  });

  it('a shortage darkens what the player chose, and nothing pays while dark', () => {
    const s = village();
    for (const m of s.modules.filter((q) => q.kind === 'tap')) go(s, { type: 'remove', module: m.id });
    s.tuning.turbineCharge = 60;
    go(s, { type: 'brownout', plan: 'work' });
    run(s, 4000);
    const lofts = () => s.modules.filter((m) => m.kind === 'loft' && m.dark).length;
    expect(s.power.brownout).toBe(true);
    const dim = lofts();
    go(s, { type: 'brownout', plan: 'homes' });
    run(s, 100);
    expect(lofts()).toBeGreaterThan(dim);
    expect(s.news.some((n) => n.kind === 'brownout')).toBe(true);
  });

  it('a vault carries spare tide into the short hours', () => {
    const s = village();
    for (const x of [1, 2, 3]) put(s, 'turbine', 0, x);
    put(s, 'battery', 2, 10);
    run(s, 3000);
    expect(s.power.stored).toBeGreaterThan(10);
  });
});

describe('the water', () => {
  it('comes up every sixth day: shutter deck 1, or run the turbines hard', () => {
    const flood = (plan: 'shutter' | 'run') => {
      const s = village(), t = s.modules.find((m) => m.kind === 'turbine')!;
      put(s, 'tap', 0, 18);
      run(s, TICKS_PER_DAY * 5 - 10);
      const worn = t.condition;
      expect(s.water.high).toBe(false);
      go(s, { type: 'water', plan });
      run(s, 1000);
      expect(s.water.high).toBe(true);
      const own = s.power.own;
      run(s, TICKS_PER_DAY);
      expect(s.water.high).toBe(false);
      return { own, worn: worn - t.condition, parts: s.parts, dark: s.history[5].dark };
    };
    const dry = flood('shutter'), wet = flood('run');
    expect(dry.own).toBeLessThan(5);
    expect(dry.dark).toBe(0); // the sealed grid tap keeps the lights on
    expect(wet.own).toBeGreaterThan(100);
    expect(wet.worn).toBeGreaterThan(dry.worn + 15);
  });
});

describe('money', () => {
  it('Meridian lends once at a time, and running out costs a deck, not the game', () => {
    const s = village();
    s.cash = 0;
    go(s, { type: 'advance' });
    expect(s.cash).toBe(500);
    expect(applyAction(s, { type: 'advance' })).toMatch(/first one back/);
    run(s, TICKS_PER_DAY - 10);
    s.cash = -500;
    run(s, 20);
    expect(s.seized).not.toBeNull();
    expect(s.cash).toBe(0);
    const { floor, price } = s.seized!;
    run(s, TICKS_PER_DAY);
    expect(s.modules.filter((m) => m.floor === floor).every((m) => m.lastPaid === 0)).toBe(true);
    s.cash = price;
    go(s, { type: 'buyBack' });
    expect([s.seized, s.cash]).toEqual([null, 0]);
  });
});

describe('trust and promises', () => {
  it('a kept promise earns 8 trust and a broken one costs 12', () => {
    const s = village(), offer = (id: number, floor: number, n: number) => s.promises.push({ id, kind: 'homes', community: 0, floor, n, due: dayOf(s.tick) + 1, accepted: false, progress: 0 });
    run(s, 1500);
    offer(900, 0, 2);
    let before = s.trust[0];
    go(s, { type: 'accept', promise: 900 });
    run(s, 300);
    expect(s.trust[0] - before).toBeCloseTo(8);
    offer(901, 0, 999); offer(902, 0, 999);
    go(s, { type: 'accept', promise: 901 });
    s.tuning.trustPull = 0;
    before = s.trust[0];
    run(s, TICKS_PER_DAY);
    expect(before - s.trust[0]).toBeCloseTo(12); // the unaccepted one costs nothing
  });

  it('a community that has lost faith sits down, then moves out and says why', () => {
    const s = village();
    run(s, TICKS_PER_DAY + 100);
    s.tuning.trustPull = 0;
    s.trust = [20, 20];
    run(s, TICKS_PER_DAY);
    expect(s.sitin).not.toBeNull();
    s.trust = [5, 5];
    run(s, TICKS_PER_DAY);
    expect(s.news.some((n) => n.kind === 'left')).toBe(true);
  });
});

describe('the first charter', () => {
  it('can be won by a plain, sensible plan in a few hours of play', () => {
    const { state, won, signed } = autoplay(20261227, 45);
    expect(state.charter.stage).toBe('through');
    expect(dayOf(signed)).toBeGreaterThan(9);
    expect(dayOf(won)).toBeLessThan(40);
    const kinds: ModuleKind[] = ['loft', 'workshop', 'stall', 'fabricator', 'noodle', 'bathhouse', 'tap', 'turbine', 'battery', 'concourse', 'crown'];
    for (const k of kinds) expect(state.modules.some((m) => m.kind === k), k).toBe(true);
  }, 60_000);

  it('cannot be signed early, and the Lidbreaker needs its Parts', () => {
    const s = site(11);
    expect(applyAction(s, { type: 'sign', clause: 'openPier' })).toMatch(/tests/);
    s.charter.passed = [true, true, true];
    go(s, { type: 'sign', clause: 'openPier' }, { type: 'raise', spine: 1 });
    expect(applyAction(s, { type: 'drive' })).toMatch(/finished/);
    s.parts = 60;
    run(s, 7199);
    const firstDay = s.lines[0].spent; // the count starts again each dawn
    run(s, 5801);
    expect(s.modules.find((m) => m.kind === 'crown')!.parts).toBe(60);
    // Every crate rode the lift: 60 crates, each the weight of 5 people, up 11 decks.
    expect(firstDay + s.lines[0].spent).toBeCloseTo(60 * 5 * 11 * s.tuning.liftCharge, 0);
    go(s, { type: 'drive' });
    expect(s.charter.stage).toBe('through');
  });
});
