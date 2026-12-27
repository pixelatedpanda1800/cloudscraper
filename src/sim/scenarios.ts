import { applyAction, type Action } from './actions';
import { FLOORS, SHIFT_START } from './constants';
import { run } from './sim';
import { createTower } from './tower';
import type { ModuleKind, SimState } from './types';
import type { TuningPatch } from './tuning';

/** Starting towers. 'pier' is the game. 'full' is a finished Sump for testing
 *  the simulation and the picture under load. */
export type ScenarioName = 'pier' | 'full';

export const DEFAULT_SEED = 20261227;

export function newGame(name: ScenarioName, seed = DEFAULT_SEED, intensity = 1, tuning?: TuningPatch): SimState {
  const s = createTower(seed, intensity, tuning);
  if (name === 'full') buildFull(s);
  return s;
}

/** Every deck in use, placed with the player's own actions. */
function buildFull(s: SimState): void {
  const cash = s.cash;
  s.cash = 1e9;
  const go = (a: Action): void => { const no = applyAction(s, a); if (no) throw new Error(`full tower: ${JSON.stringify(a)}: ${no}`); };
  const lay = (floor: number, x: number, row: ModuleKind[], widths: number[]): void => { row.forEach((kind, i) => { go({ type: 'module', kind, floor, x }); x += widths[i]; }); };
  go({ type: 'newSpine', bay: 6 });
  go({ type: 'newSpine', bay: 20 });
  const top = FLOORS - 1;
  for (const p of s.spines) go({ type: 'spine', spine: p.id, top });
  for (let f = 1; f <= top; f++) go({ type: 'plate', floor: f, x0: 0, x1: 26 });
  lay(0, 0, ['turbine', 'turbine', 'turbine', 'turbine', 'turbine'], [1, 1, 1, 1, 1]);
  lay(0, 16, ['tap', 'tap', 'tap', 'tap'], [1, 1, 1, 1]);
  lay(0, 21, ['tap', 'tap', 'turbine', 'turbine', 'turbine', 'turbine'], [1, 1, 1, 1, 1, 1]);
  for (let f = 1; f <= top; f++) {
    // Work low and beside the spines, homes above it, a counter every other deck.
    if (f === 1) { lay(f, 0, ['fabricator', 'fabricator'], [3, 3]); lay(f, 7, ['stall', 'noodle', 'fabricator', 'noodle'], [1, 1, 3, 1]); lay(f, 14, ['fabricator', 'fabricator'], [3, 3]); lay(f, 21, ['fabricator', 'fabricator'], [3, 3]); }
    else if (f === 2) { lay(f, 0, ['bathhouse', 'bathhouse'], [3, 3]); lay(f, 7, ['noodle', 'stall', 'bathhouse', 'noodle'], [1, 1, 3, 1]); lay(f, 14, ['bathhouse', 'battery', 'noodle'], [3, 2, 1]); lay(f, 21, ['noodle', 'stall', 'battery', 'battery'], [1, 1, 2, 2]); }
    else for (const [x0, x1] of [[0, 6], [7, 13], [14, 20], [21, 27]]) for (let x = x0; x < x1; x++) go({ type: 'module', kind: f % 2 === 0 && x === x1 - 1 ? 'noodle' : f % 4 === 1 && x === x0 ? 'stall' : 'loft', floor: f, x });
  }
  for (const p of s.spines) for (const [low, high] of [[0, top], [0, 6]]) {
    go({ type: 'line', spine: p.id, low, high });
    go({ type: 'cab', line: s.lines[s.lines.length - 1].id });
  }
  s.undo = [];
  for (const m of s.modules) { m.cost = 0; if (m.arrivesAt >= 0) m.arrivesAt = 1; }
  s.cash = cash;
  run(s, SHIFT_START[0]); // everyone moves in before the first shift
}
