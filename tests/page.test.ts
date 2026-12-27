import { describe, expect, it } from 'vitest';
import { decodeSave, encodeSave, type SaveFile } from '../src/persist';
import { applyAction, type LoggedAction } from '../src/sim/actions';
import { TICKS_PER_DAY } from '../src/sim/constants';
import { hashState } from '../src/sim/hash';
import { newGame } from '../src/sim/scenarios';
import { runWithLog, tick } from '../src/sim/sim';
import type { SimState } from '../src/sim/types';
import { guideStep } from '../src/worker/guide';
import { inspect } from '../src/worker/inspect';
import { AGENT_STRIDE, CAR_STRIDE, POSE, ROOM_STRIDE, type FromSim } from '../src/worker/protocol';
import { SimHost } from '../src/worker/simHost';
import { takeHud, takeSnapshot, takeStructure } from '../src/worker/snapshot';

/** What the page is told: the worker, its pictures, the inspector and saves. */

function host() {
  const said: FromSim[] = [], kept = new Map<string, string>();
  const h = new SimHost((m) => said.push(m), {
    save: async (slot: string, s: SimState, log: LoggedAction[]) => { kept.set(slot, encodeSave(s, log, '')); },
    load: async (slot: string): Promise<SaveFile | null> => (kept.has(slot) ? decodeSave(kept.get(slot)!) : null),
  });
  const of = <T extends FromSim['type']>(type: T) => said.filter((m): m is Extract<FromSim, { type: T }> => m.type === type);
  h.handle({ type: 'new', scenario: 'pier', seed: 3, intensity: 1, slot: 'a' });
  return { h, said, of, kept };
}
const busy = (ticks: number): SimState => { const s = newGame('full', 4); for (let i = 0; i < ticks; i++) tick(s); return s; };

describe('the worker', () => {
  it('runs 20 ticks a second at 1x, none while paused and none while hidden', () => {
    const { h } = host();
    for (let i = 0; i < 100; i++) h.advance(10);
    expect(h.state.tick).toBe(20);
    h.handle({ type: 'pause', paused: true });
    h.advance(200);
    h.handle({ type: 'pause', paused: false });
    h.handle({ type: 'hidden', hidden: true });
    h.advance(200);
    expect(h.state.tick).toBe(20);
  });

  it('answers a refused action with a reason and leaves it out of the log', () => {
    const { h, of } = host();
    h.handle({ type: 'action', requestId: 7, action: { type: 'line', spine: 1, low: 0, high: 5 } });
    expect(of('result')[0]).toEqual({ type: 'result', requestId: 7, refused: 'The spine does not reach that far.' });
    expect(h.log).toHaveLength(0);
    h.handle({ type: 'action', requestId: 8, action: { type: 'spine', spine: 1, top: 2 } });
    expect(of('result')[1].refused).toBeNull();
    expect(h.log).toHaveLength(1);
  });

  it('sends a Tally at dawn and saves the tower', async () => {
    const { h, of, kept } = host();
    h.handle({ type: 'speed', speed: 200 });
    while (h.state.tick < TICKS_PER_DAY) h.advance(100);
    expect(of('tally')).toHaveLength(1);
    await Promise.resolve();
    expect(decodeSave(kept.get('a')!)!.state.tick).toBeGreaterThanOrEqual(TICKS_PER_DAY);
  });

  it('opens a saved tower where it was left, and says so when it cannot', async () => {
    const { h, of } = host();
    h.handle({ type: 'action', requestId: 1, action: { type: 'spine', spine: 1, top: 4 } });
    h.handle({ type: 'save' });
    await Promise.resolve();
    h.handle({ type: 'new', scenario: 'pier', seed: 9, intensity: 1, slot: 'b' });
    h.handle({ type: 'load', slot: 'a' });
    await new Promise((r) => setTimeout(r, 0));
    expect(h.state.spines[0].top).toBe(4);
    h.handle({ type: 'load', slot: 'nothing' });
    await new Promise((r) => setTimeout(r, 0));
    expect(of('loaded').map((m) => m.ok)).toEqual([true, false]);
  });

  it('keeps a log that replays to the same tower', () => {
    const { h } = host();
    h.handle({ type: 'action', requestId: 1, action: { type: 'spine', spine: 1, top: 3 } });
    for (let i = 0; i < 40; i++) h.advance(100);
    h.handle({ type: 'action', requestId: 2, action: { type: 'plate', floor: 1, x0: 14, x1: 18 } });
    for (let i = 0; i < 40; i++) h.advance(100);
    const again = newGame('pier', 3);
    runWithLog(again, h.log, h.state.tick);
    expect(hashState(again)).toBe(hashState(h.state));
  });
});

describe('pictures of the tower', () => {
  it('never change it', () => {
    const s = busy(3000), before = hashState(s);
    takeStructure(s, 1);
    takeSnapshot(s, 1, { type: 'agent', id: 5 });
    for (const m of s.modules) inspect(s, { type: 'module', id: m.id });
    for (const a of s.agents) inspect(s, { type: 'agent', id: a.id });
    expect(hashState(s)).toBe(before);
  });

  it('point every rider at a real cab and everyone in line at a real line', () => {
    const s = busy(3000), snap = takeSnapshot(s, 1, null), cabs = snap.cars.length / CAR_STRIDE;
    let riders = 0, queue = 0;
    for (let o = 0; o < snap.agents.length; o += AGENT_STRIDE) {
      if (snap.agents[o + 2] === POSE.riding) { riders++; expect(snap.agents[o + 4]).toBeLessThan(cabs); }
      if (snap.agents[o + 2] === POSE.queuing) { queue++; expect(snap.agents[o + 4]).toBeLessThan(s.lines.length); }
    }
    expect(riders).toBeGreaterThan(0);
    expect(queue).toBeGreaterThan(0);
    expect(snap.rooms).toHaveLength(s.modules.length * ROOM_STRIDE);
  });
});

describe('the inspector', () => {
  it('traces an unhappy person to a cause and links to it', () => {
    const s = busy(5000), sore = s.agents.find((a) => !a.gone && !a.crate && a.lost[0] > 3)!, v = inspect(s, { type: 'agent', id: sore.id })!;
    expect(v.note).toMatch(/Worn down today by/);
    expect(v.links.some((l) => l.to.type === 'line')).toBe(true);
  });
  it('names the fabricator that heats a home', () => {
    const s = newGame('pier');
    s.cash = 1e5;
    for (const a of [{ type: 'spine', spine: 1, top: 2 }, { type: 'plate', floor: 1, x0: 14, x1: 18 }, { type: 'plate', floor: 2, x0: 14, x1: 18 }, { type: 'line', spine: 1, low: 0, high: 2 }, { type: 'module', kind: 'tap', floor: 0, x: 16 }, { type: 'module', kind: 'fabricator', floor: 1, x: 14 }] as const) expect(applyAction(s, a)).toBeNull();
    for (let x = 14; x < 18; x++) applyAction(s, { type: 'module', kind: 'loft', floor: 2, x });
    let hot = false;
    for (let i = 0; i < TICKS_PER_DAY && !hot; i++) { tick(s); hot = s.modules.some((m) => m.kind === 'loft' && m.spill.heat > 0); }
    const v = inspect(s, { type: 'module', id: s.modules.find((m) => m.spill.heat > 0)!.id })!;
    expect(v.bad).toBe(true);
    expect(v.note).toMatch(/heat rises from the fabricator on deck 2/);
    expect(v.links.map((l) => l.label)).toContain('Go to the fabricator on deck 2');
  });
});

describe('the first ten minutes', () => {
  it('Odalys asks for a spine, a deck, a loft and a line, in that order', () => {
    const s = newGame('pier'), asked: string[] = [];
    const ask = () => { asked.push(guideStep(s)!.key); };
    ask(); applyAction(s, { type: 'spine', spine: 1, top: 2 });
    ask(); applyAction(s, { type: 'plate', floor: 1, x0: 14, x1: 17 }); applyAction(s, { type: 'plate', floor: 2, x0: 14, x1: 17 });
    ask(); applyAction(s, { type: 'module', kind: 'loft', floor: 1, x: 14 });
    ask(); applyAction(s, { type: 'line', spine: 1, low: 0, high: 2 });
    ask();
    expect(asked).toEqual(['spine', 'plate', 'loft', 'line', 'power']);
    for (let i = 0; i < 60 * 20 && takeHud(s).people === 0; i++) tick(s);
    expect(takeHud(s).people).toBeGreaterThan(0); // someone steps ashore within a minute
  });
});

describe('saves', () => {
  it('come back the same, and are refused when damaged or old', () => {
    const s = busy(500), json = encodeSave(s, [], 'x');
    expect(hashState(decodeSave(json)!.state)).toBe(hashState(s));
    expect(decodeSave(json.replace('"cash":', '"cash":1'))).toBeNull();
    expect(decodeSave(json.replace('"version":7', '"version":6'))).toBeNull();
    expect(decodeSave('not a save')).toBeNull();
  });
});
