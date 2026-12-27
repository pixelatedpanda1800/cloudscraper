import { describe, expect, it } from 'vitest';
import { applyAction, type Action, type LoggedAction } from '../src/sim/actions';
import { TICKS_PER_DAY } from '../src/sim/constants';
import { hashState, run, runWithLog, tick } from '../src/sim/sim';
import { createRng, nextInt } from '../src/sim/rng';
import { createTower } from '../src/sim/tower';
import { BUILDABLE } from '../src/sim/tuning';
import { village } from './helpers';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('the same game always plays the same way', () => {
  it('two towers stay identical for two days', () => {
    const a = village(), b = village();
    for (let i = 0; i < TICKS_PER_DAY * 2; i++) { tick(a); tick(b); }
    expect(hashState(a)).toBe(hashState(b));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('a save made mid-day carries on exactly as the game would have', () => {
    const live = village();
    run(live, 4321);
    const saved = copy(live);
    run(live, 9000); run(saved, 9000);
    expect(JSON.stringify(saved)).toBe(JSON.stringify(live));
  });

  it('the hash notices a change in any field, however deep', () => {
    const s = village();
    run(s, 9000);
    const base = hashState(s);
    const probe = (o: Record<string, unknown>) => {
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (typeof v === 'number') { o[k] = v + 1; expect(hashState(s), k).not.toBe(base); o[k] = v; }
        else if (typeof v === 'boolean') { o[k] = !v; expect(hashState(s), k).not.toBe(base); o[k] = v; }
        else if (typeof v === 'string') { o[k] = `${v}?`; expect(hashState(s), k).not.toBe(base); o[k] = v; }
      }
    };
    for (const part of [s, s.power, s.water, s.charter, s.today, s.spines[0], s.modules[3], s.modules[3].spill, s.lines[0], s.lines[0].cabs[0], s.agents[5]]) probe(part as unknown as Record<string, unknown>);
    expect(hashState(s)).toBe(base);
  });

  it('a random player never breaks the rules, and their log replays exactly', () => {
    const seed = 99, s = createTower(seed), rng = createRng(5), log: LoggedAction[] = [];
    s.cash = 4000;
    const start = copy(s), n = (a: number, b: number) => nextInt(rng, a, b), id = <T extends { id: number }>(list: T[]) => list[n(0, Math.max(0, list.length - 1))]?.id ?? -1;
    const moves: (() => Action)[] = [
      () => ({ type: 'spine', spine: id(s.spines), top: n(1, 11) }), () => ({ type: 'newSpine', bay: n(0, 27) }),
      () => ({ type: 'plate', floor: n(0, 11), x0: n(0, 27), x1: n(0, 27) }), () => ({ type: 'plate', floor: n(1, 4), x0: 7, x1: 19 }), () => ({ type: 'unplate', floor: n(0, 11), x0: n(0, 27), x1: n(0, 27) }),
      ...Array.from({ length: 6 }, () => (): Action => ({ type: 'module', kind: BUILDABLE[n(0, BUILDABLE.length - 1)], floor: n(0, 5), x: n(0, 27) })),
      () => ({ type: 'ramp', floor: n(0, 6), x: n(5, 22) }), () => ({ type: 'remove', module: id(s.modules) }), () => ({ type: 'removeRamp', ramp: id(s.ramps) }),
      () => ({ type: 'line', spine: id(s.spines), low: n(0, 5), high: n(1, 11) }), () => ({ type: 'reach', line: id(s.lines), low: n(0, 4), high: n(1, 11) }),
      () => ({ type: 'stop', line: id(s.lines), floor: n(0, 11), on: n(0, 2) > 0 }), () => ({ type: 'behaviour', line: id(s.lines), behaviour: (['sweep', 'shuttle', 'freight', 'balance'] as const)[n(0, 3)] }),
      () => ({ type: 'cab', line: id(s.lines) }), () => ({ type: 'removeCab', line: id(s.lines) }), () => ({ type: 'removeLine', line: id(s.lines) }), () => ({ type: 'undo' }),
      () => ({ type: 'bell', module: id(s.modules), bell: (n(0, 2) - 1) as -1 | 0 | 1 }), () => ({ type: 'mend', module: id(s.modules) }), () => ({ type: 'accept', promise: id(s.promises) }), () => ({ type: 'advance' }),
      () => ({ type: 'water', plan: n(0, 1) ? 'run' : 'shutter' }), () => ({ type: 'brownout', plan: (['work', 'homes', 'pay'] as const)[n(0, 2)] }),
    ];
    let done = 0;
    for (let i = 0; i < 2600; i++) {
      const action = moves[n(0, moves.length - 1)](), before = hashState(s);
      if (applyAction(s, action) === null) { log.push({ tick: s.tick, action }); done++; } else if (i % 20 === 0) expect(hashState(s), JSON.stringify(action)).toBe(before);
      run(s, n(0, 24));
      s.agents.forEach((a, k) => { if (a.id !== k || !Number.isFinite(a.x) || !Number.isFinite(a.patience)) throw new Error(`broken person ${k}`); });
      // Everyone queuing or riding is in exactly one place.
      const held = new Map<number, number>();
      for (const l of s.lines) { for (const c of l.cabs) for (const q of c.load) held.set(q, (held.get(q) ?? 0) + 1); for (const q of [...l.up, ...l.down].flat()) held.set(q, (held.get(q) ?? 0) + 1); }
      for (const a of s.agents) if (!a.gone) expect(held.get(a.id) ?? 0, `person ${a.id} ${a.act} after ${JSON.stringify(action)}`).toBe(a.act === 'queue' || a.act === 'ride' ? 1 : 0);
      for (const q of held.keys()) expect(s.agents[q].gone).toBe(false);
    }
    expect(done).toBeGreaterThan(150);
    runWithLog(start, log, s.tick);
    expect(hashState(start)).toBe(hashState(s));
  }, 60_000);
});
