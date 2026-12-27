import { boats, fillJobs, isAt, tickAgent } from './people';
import { dawnCharter } from './charter';
import { dayTick } from './clock';
import { POWER_STEP, TICKS_PER_HOUR } from './constants';
import { dawn, makeParts, moveParts } from './economy';
import { tickLines } from './lines';
import { stepPower } from './power';
import { settle } from './promises';
import { SHAPE } from './tuning';
import { updateOpen, updateSpill } from './spill';
import { moduleById } from './tower';
import { applyAction, type LoggedAction } from './actions';
import type { SimState } from './types';

export { applyAction };
export type { Action, LoggedAction } from './actions';
export type { SimState } from './types';
export { hashState } from './hash';

/** Who is at their post right now. */
function crews(s: SimState): Map<number, number> {
  const inside = new Map<number, number>();
  for (const a of s.agents) {
    if (a.gone || a.work < 0 || a.goal !== 'work') continue;
    const m = moduleById(s, a.work);
    if (m && isAt(a, m)) inside.set(m.id, (inside.get(m.id) ?? 0) + 1);
  }
  return inside;
}

/** Advance the simulation exactly one tick. The order of everything here is
 *  part of the rules: change it and old games no longer replay. */
export function tick(s: SimState): void {
  s.tick++;
  const now = dayTick(s.tick), hourly = now % TICKS_PER_HOUR === 0;
  if (now === 0) { dawn(s); dawnCharter(s); }
  if (s.tick % 20 === 0) { boats(s); updateOpen(s, crews(s), (m) => SHAPE[m.kind].needs); }
  if (hourly) { fillJobs(s); updateSpill(s); makeParts(s, 1); settle(s); }
  if (s.tick % 80 === 0) moveParts(s);
  if (s.tick % POWER_STEP === 0) stepPower(s);
  for (let i = 0; i < s.agents.length; i++) tickAgent(s, s.agents[i]);
  tickLines(s);
}
export function run(s: SimState, ticks: number): void { for (let i = 0; i < ticks; i++) tick(s); }

/** Replay: run to `until`, applying logged actions at their ticks. */
export function runWithLog(s: SimState, log: LoggedAction[], until: number): void {
  let i = 0;
  const due = () => { while (i < log.length && log[i].tick === s.tick) applyAction(s, log[i++].action); };
  while (s.tick < until) { due(); tick(s); }
  due();
}
