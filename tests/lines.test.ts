import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/sim/actions';
import { newAgent } from '../src/sim/people';
import { distance } from '../src/sim/routes';
import { hashJitter } from '../src/sim/rng';
import { tick } from '../src/sim/sim';
import type { SimState } from '../src/sim/types';
import { go, put, run, site, village } from './helpers';

/** Someone who walks from one deck to another and then leaves the test alone. */
const traveller = (s: SimState, from: number, to: number, crate = false) =>
  newAgent(s, { crate, act: 'walk', goal: crate ? 'deliver' : 'sitin', floor: from, x: 13.5, dest: to, tx: 14.5, tripFrom: from, place: crate ? s.modules[0].id : -1, startAt: 1e9, endAt: 2e9 });

describe('lift lines', () => {
  it('cabs on one track never pass and everyone still gets there', () => {
    const s = site(11);
    for (let i = 0; i < 3; i++) go(s, { type: 'cab', line: s.lines[0].id });
    const all = Array.from({ length: 160 }, (_, i) => { const a = Math.floor(hashJitter(1, i, 0, 0) * 12), b = (a + 1 + Math.floor(hashJitter(1, i, 0, 1) * 11)) % 12; return traveller(s, a, b); });
    s.sitin = { community: 0, floor: 0, cause: -1 };
    for (let i = 0; i < 6000; i++) {
      tick(s);
      const cabs = s.lines[0].cabs;
      for (let k = 1; k < cabs.length; k++) if (cabs[k].pos - cabs[k - 1].pos < 1 - 1e-6) throw new Error(`cabs ${k - 1} and ${k} touch at tick ${s.tick}`);
      for (const c of cabs) if (c.load.length > s.tuning.cabSpace) throw new Error('overfull');
    }
    for (const a of all) expect([a.act, a.floor]).toEqual(['stay', a.dest]);
  });

  it('two lines may share a track end to end but not overlap', () => {
    const s = site(6, false), line = (low: number, high: number) => applyAction(s, { type: 'line', spine: 1, low, high });
    expect(line(0, 3)).toBeNull();
    expect(line(0, 6)).toBeNull(); // the second track
    expect(line(2, 5)).toMatch(/taken/);
    expect(line(4, 6)).toBeNull();
    expect(applyAction(s, { type: 'reach', line: s.lines[0].id, low: 0, high: 4 })).toMatch(/Another/);
  });

  it('people change lines, and mind it less where there is a concourse', () => {
    const trip = (concourse: boolean) => {
      const s = site(6, false);
      go(s, { type: 'line', spine: 1, low: 0, high: 3 }, { type: 'line', spine: 1, low: 3, high: 6 });
      put(s, 'tap', 0, 17);
      if (concourse) put(s, 'concourse', 3, 14);
      s.sitin = { community: 0, floor: 0, cause: -1 };
      const a = traveller(s, 0, 6);
      run(s, 700);
      expect([a.floor, a.act]).toEqual([6, 'stay']);
      return a.lost[2];
    };
    expect(trip(false)).toBeGreaterThan(0);
    expect(trip(true)).toBe(0);
  });

  it('a stop switched off is skipped, and nobody is lost when it goes', () => {
    const s = site(5), l = s.lines[0];
    s.sitin = { community: 0, floor: 0, cause: -1 };
    const a = traveller(s, 0, 4);
    run(s, 20);
    go(s, { type: 'stop', line: l.id, floor: 4, on: false });
    expect(distance(s, false, 0, 13.5, 4, 14.5)).toBe(Infinity);
    run(s, 200);
    expect(a.lost[1]).toBeGreaterThan(0); // stranded, and it shows
    go(s, { type: 'ramp', floor: 3, x: 16 });
    run(s, 600);
    expect(a.floor).toBe(4);
  });

  it('climbing spends charge, coming down returns 60%, and balance returns more', () => {
    const s = site(10), l = s.lines[0];
    s.sitin = { community: 0, floor: 0, cause: -1 };
    for (let i = 0; i < 4; i++) traveller(s, 0, 10);
    run(s, 400);
    expect(l.spent).toBeCloseTo(4, 5); // 4 people x 10 decks x 0.1
    expect(l.returned).toBe(0);
    for (let i = 0; i < 4; i++) traveller(s, 10, 0);
    run(s, 400);
    expect(l.returned).toBeCloseTo(2.4, 5);
  });

  it('freight carries only crates and waits for a full load', () => {
    const s = site(6);
    go(s, { type: 'line', spine: 1, low: 0, high: 6, behaviour: 'freight' });
    const freight = s.lines[1];
    s.sitin = { community: 0, floor: 0, cause: -1 };
    const crate = traveller(s, 5, 0, true), person = traveller(s, 0, 5);
    let rode = 0, heldWith = 0;
    for (let i = 0; i < 1500; i++) { tick(s); for (const c of freight.cabs) for (const id of c.load) { if (!s.agents[id].crate) rode++; else if (c.pos === 5 && c.hold > 0) heldWith++; } }
    expect(rode).toBe(0);
    expect(heldWith).toBeGreaterThan(100);
    expect(person.floor).toBe(5);
    expect(crate.gone).toBe(true); // delivered
    expect(freight.returned).toBeCloseTo(5 * 5 * 0.1 * 0.6, 5);
  });

  it('too much climbing on one spine slows its cabs', () => {
    const climb = (limit: number) => { const s = site(11); s.tuning.drawLimit = limit; s.sitin = { community: 0, floor: 0, cause: -1 }; for (let i = 0; i < 8; i++) traveller(s, 0, 11); let n = 0; while (s.agents.some((a) => a.act !== 'stay') && n < 5000) { tick(s); n++; } return n; };
    expect(climb(0.4)).toBeGreaterThan(climb(5) + 50);
  });

  it('a working village has no one stuck between decks', () => {
    const s = village();
    run(s, 7200 * 3);
    for (const a of s.agents) if (!a.gone && a.act === 'queue') expect(a.wait).toBeLessThan(1200);
    expect(s.history[2].good / s.history[2].trips).toBeGreaterThan(0.8);
  });
});
