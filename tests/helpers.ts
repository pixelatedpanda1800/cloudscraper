import { applyAction, type Action } from '../src/sim/actions';
import { createTower } from '../src/sim/tower';
import { run } from '../src/sim/sim';
import type { ModuleKind, SimState } from '../src/sim/types';

export const go = (s: SimState, ...actions: Action[]): void => { for (const a of actions) { const no = applyAction(s, a); if (no) throw new Error(`${JSON.stringify(a)}: ${no}`); } };
export const put = (s: SimState, kind: ModuleKind, floor: number, x: number) => { go(s, { type: 'module', kind, floor, x }); return s.modules[s.modules.length - 1]; };
/** Pier Nine with a spine to `top`, full decks and money to spare. */
export function site(top = 4, line = true): SimState {
  const s = createTower(7);
  s.cash = 1e6;
  go(s, { type: 'spine', spine: 1, top });
  for (let f = 1; f <= top; f++) go(s, { type: 'plate', floor: f, x0: 7, x1: 19 });
  if (line) go(s, { type: 'line', spine: 1, low: 0, high: top });
  return s;
}
/** A small working neighbourhood. */
export function village(): SimState {
  const s = site(4);
  put(s, 'tap', 0, 17); put(s, 'turbine', 0, 0); put(s, 'noodle', 1, 14); put(s, 'stall', 1, 15); put(s, 'fabricator', 1, 7); put(s, 'bathhouse', 2, 7);
  for (let x = 14; x < 20; x++) { put(s, 'loft', 3, x); put(s, 'loft', 4, x); }
  return s;
}
export const people = (s: SimState) => s.agents.filter((a) => !a.gone && !a.crate);
export { run };
