import { describe, expect, it } from 'vitest';
import { decodeSave, encodeSave } from '../src/persist';
import type { SaveFile } from '../src/persist';
import { newGame } from '../src/sim/scenarios';
import { hashState, run, runWithLog } from '../src/sim/sim';
import type { FromSim, Snapshot } from '../src/worker/protocol';
import { SimHost, type SaveStore } from '../src/worker/simHost';

/** A host with an in-memory save store and every message it posts. */
function makeHost() {
  const posts: FromSim[] = [];
  const saves = new Map<string, SaveFile>();
  const store: SaveStore = {
    save: async (slot, state, log) => {
      const file = decodeSave(encodeSave(state, log, new Date(0).toISOString()));
      if (file) saves.set(slot, file);
    },
    loadNewest: async (slots) => slots.map((s) => saves.get(s)).find((f) => f !== undefined) ?? null,
  };
  const host = new SimHost((m) => posts.push(m), store);
  const snapshots = () => posts.filter((m) => m.type === 'snapshot').map((m) => (m as { snapshot: Snapshot }).snapshot);
  return { host, posts, saves, snapshots };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('simulation host (the worker without the worker)', () => {
  it('turns real time into whole ticks: 20 a second at 1x, scaled by speed', () => {
    const { host } = makeHost();
    for (let i = 0; i < 100; i++) host.advance(10);
    expect(host.state.tick).toBe(20);
    host.handle({ type: 'speed', speed: 4 });
    for (let i = 0; i < 100; i++) host.advance(10);
    expect(host.state.tick).toBe(100);
  });

  it('uneven timing never changes the outcome', () => {
    const smooth = makeHost().host, rough = makeHost().host;
    smooth.handle({ type: 'speed', speed: 32 });
    rough.handle({ type: 'speed', speed: 32 });
    for (let i = 0; i < 600; i++) smooth.advance(10);
    for (const ms of [3, 27, 70, 100]) for (let i = 0; i < 30; i++) rough.advance(ms);
    const target = 3900;
    while (smooth.state.tick < target) smooth.advance(1);
    while (rough.state.tick < target) rough.advance(1);
    const direct = newGame('pier');
    run(direct, target);
    // Each advance(1) at 32x is under one tick, so both stop exactly on target.
    expect([smooth.state.tick, rough.state.tick]).toEqual([target, target]);
    expect(hashState(smooth.state)).toBe(hashState(direct));
    expect(hashState(rough.state)).toBe(hashState(direct));
  });

  it('stands still while paused or hidden, and saves when hidden', async () => {
    const { host, saves } = makeHost();
    host.handle({ type: 'pause', paused: true });
    host.advance(200);
    expect(host.state.tick).toBe(0);
    host.handle({ type: 'pause', paused: false });
    host.handle({ type: 'hidden', hidden: true });
    host.advance(200);
    expect(host.state.tick).toBe(0);
    await settle();
    expect(saves.has('exit')).toBe(true);
    host.handle({ type: 'hidden', hidden: false });
    host.advance(200);
    expect(host.state.tick).toBe(4);
  });

  it('logs accepted actions so the game replays exactly, and reports refusals', () => {
    const { host, posts } = makeHost();
    host.handle({ type: 'speed', speed: 32 });
    for (let i = 0; i < 50; i++) host.advance(10);
    const room = { type: 'placeFacility', kind: 'office', floor: 8, x: 150 } as const;
    host.handle({ type: 'action', requestId: 1, action: room });
    host.handle({ type: 'action', requestId: 2, action: room }); // same spot: refused
    for (let i = 0; i < 50; i++) host.advance(10);
    expect(posts.filter((m) => m.type === 'result').map((m) => m.type === 'result' && m.ok)).toEqual([true, false]);
    expect(host.log).toHaveLength(1);
    const replay = newGame('pier');
    runWithLog(replay, host.log, host.state.tick);
    expect(hashState(replay)).toBe(hashState(host.state));
  });

  it('sends the new structure before any picture taken with it', () => {
    const { host, posts } = makeHost();
    host.handle({ type: 'new', scenario: 'pier' });
    host.handle({ type: 'action', requestId: 1, action: { type: 'placeStair', floorLow: 0, x: 100 } });
    host.advance(100);
    let rev = -1;
    for (const m of posts) {
      if (m.type === 'structure') rev = m.structure.rev;
      if (m.type === 'snapshot') expect(m.snapshot.rev).toBe(rev);
    }
    expect(rev).toBe(2);
  });

  it('keeps at most about 33 pictures a second at top speed', () => {
    const { host, snapshots } = makeHost();
    host.handle({ type: 'speed', speed: 32 });
    for (let i = 0; i < 100; i++) host.advance(10);
    expect(snapshots().length).toBeLessThanOrEqual(34);
    expect(snapshots().length).toBeGreaterThan(20);
  });

  it('saves and loads back the same tower', async () => {
    const { host } = makeHost();
    host.handle({ type: 'speed', speed: 32 });
    for (let i = 0; i < 100; i++) host.advance(10);
    const saved = hashState(host.state);
    host.handle({ type: 'save', slot: 'manual' });
    await settle();
    host.handle({ type: 'new', scenario: 'pier' });
    expect(hashState(host.state)).not.toBe(saved);
    host.handle({ type: 'load', slots: ['manual'] });
    await settle();
    expect(hashState(host.state)).toBe(saved);
  });

  it('drops the inspector when the selected thing is removed', () => {
    const { host, posts } = makeHost();
    const id = host.state.facilities.find((f) => f.kind === 'office')!.id;
    host.handle({ type: 'select', selection: { type: 'facility', id } });
    host.handle({ type: 'action', requestId: 1, action: { type: 'demolishFacility', facilityId: id } });
    const views = posts.filter((m) => m.type === 'inspect').map((m) => m.type === 'inspect' && m.view);
    expect(views[0]).toMatchObject({ title: 'Workshop' });
    expect(views[views.length - 1]).toBeNull();
  });
});
