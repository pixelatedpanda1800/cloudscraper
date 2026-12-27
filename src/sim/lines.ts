import { CRATE_SPACE, CRATE_WEIGHT, TICKS_PER_HOUR } from './constants';
import { dayTick } from './clock';
import { landed } from './people';
import { spineById } from './tower';
import type { Cab, Line, SimState, Spine } from './types';

/** Lift lines (GDD §7). Cabs on one track cannot pass each other, so a line's
 *  cabs climb together and then come down together. One in the way moves aside,
 *  into the winch head above the top stop or the pit below the bottom one. */

const weightOf = (s: SimState, cab: Cab): number => cab.load.reduce((w, id) => w + (s.agents[id].crate ? CRATE_WEIGHT : 1), 0);
const spaceUsed = (s: SimState, cab: Cab): number => cab.load.reduce((w, id) => w + (s.agents[id].crate ? CRATE_SPACE : 1), 0);
const spaceIn = (s: SimState, l: Line): number => (l.behaviour === 'freight' ? s.tuning.freightSpace * CRATE_SPACE : s.tuning.cabSpace);
const fits = (s: SimState, l: Line, cab: Cab, id: number): boolean => spaceUsed(s, cab) + (s.agents[id].crate ? CRATE_SPACE : 1) <= spaceIn(s, l);
const queueAt = (l: Line, floor: number, dir: number): number[] => (dir > 0 ? l.up : l.down)[floor] ?? [];
export const waitingFor = (l: Line): number => l.stops.reduce((n, f) => n + l.up[f].length + l.down[f].length, 0);

/** Is a call at this floor for this cab, or will one ahead of it take it? */
function mine(s: SimState, l: Line, i: number, floor: number, dir: number): boolean {
  const q = queueAt(l, floor, dir);
  if (q.length === 0 || !fits(s, l, l.cabs[i], q[0])) return false;
  for (let j = i + dir; j >= 0 && j < l.cabs.length; j += dir) if (dir * (floor - l.cabs[j].pos) >= 0 && fits(s, l, l.cabs[j], q[0])) return false;
  return true;
}
/** Nearest stop ahead where this cab lets someone off or on. */
function nextStop(s: SimState, l: Line, i: number, dir: number): number | null {
  const cab = l.cabs[i];
  let best: number | null = null;
  const offer = (f: number) => { if (dir * (f - cab.pos) > 1e-9 && (best === null || dir * (f - best) < 0)) best = f; };
  for (const id of cab.load) offer(s.agents[id].toFloor);
  for (const f of l.stops) if (dir * (f - cab.pos) > 1e-9 && mine(s, l, i, f, dir)) offer(f);
  return best;
}

/** Doors open: let people off, then on. Returns how many moved. */
function exchange(s: SimState, l: Line, i: number, floor: number, dir: number): number {
  const cab = l.cabs[i], x = (spineById(s, l.spine)?.bay ?? 0) + 0.5;
  let moved = 0;
  const off = cab.load.filter((id) => s.agents[id].toFloor === floor);
  if (off.length > 0) {
    cab.load = cab.load.filter((id) => s.agents[id].toFloor !== floor);
    for (const id of off) landed(s, s.agents[id], floor, x);
    moved += off.length;
  }
  const q = queueAt(l, floor, dir), hour = Math.floor(dayTick(s.tick) / TICKS_PER_HOUR);
  while (q.length > 0 && fits(s, l, cab, q[0])) {
    const a = s.agents[q.shift()!];
    a.act = 'ride';
    cab.load.push(a.id);
    if (!a.crate) {
      l.boarded++; l.waited += a.wait; l.waitByHour[hour] += a.wait; l.boardedByHour[hour]++;
      s.today.boarded++; s.today.waited += a.wait;
      a.tripWait += a.wait;
    }
    moved++;
  }
  return moved;
}

function holds(s: SimState, l: Line, cab: Cab, spine: Spine): boolean {
  if (cab.load.length === 0) return false;
  if (l.behaviour === 'freight') return spaceUsed(s, cab) < spaceIn(s, l) && cab.hold < s.tuning.freightHold;
  if (l.behaviour === 'balance') return l.dir > 0 && !spine.falling && cab.hold < s.tuning.balanceHold;
  return false;
}

export function tickLine(s: SimState, l: Line, spine: Spine, speed: number, tally: { draw: number; climbing: boolean; falling: boolean }): void {
  const t = s.tuning, { cabs } = l, n = cabs.length, dir = l.dir;
  const first = dir > 0 ? n - 1 : 0, last = dir > 0 ? 0 : n - 1;
  let busy = false, working = false;
  const goal: (number | null)[] = cabs.map(() => null);
  for (let i = first; i >= 0 && i < n; i -= dir) {
    const cab = cabs[i];
    if (cab.door > 0) { cab.door--; busy = working = true; goal[i] = null; continue; }
    const here = Math.round(cab.pos), at = Math.abs(cab.pos - here) < 1e-9 && l.stops.includes(here);
    if (at && (cab.load.some((id) => s.agents[id].toFloor === here) || mine(s, l, i, here, dir))) {
      const moved = exchange(s, l, i, here, dir);
      cab.pos = here;
      cab.door = t.doorTicks + moved * t.boardTicks;
      busy = working = true;
      continue;
    }
    if (at && holds(s, l, cab, spine)) { cab.hold++; busy = working = true; continue; }
    goal[i] = nextStop(s, l, i, dir);
    if (goal[i] !== null) busy = working = true;
  }
  if (!working) {
    // Nothing left in this direction: go to the far end of whatever is waiting, then turn.
    let high = -1, low = -1;
    for (const f of l.stops) { if (l.down[f].length > 0) high = f; if (low < 0 && l.up[f].length > 0) low = f; }
    if (high >= 0 || low >= 0) {
      busy = true;
      if (dir > 0) { if (high > cabs[n - 1].pos) goal[n - 1] = high; else { l.dir = -1; return; } }
      else if (low >= 0 && low < cabs[0].pos) goal[0] = low;
      else { l.dir = 1; return; }
    }
  }
  if (busy) {
    // Push idle cabs out of the way, working outward.
    for (let i = last; i >= 0 && i < n; i += dir) {
      const j = i + dir, g = goal[i];
      if (g === null || j < 0 || j >= n || goal[j] !== null || cabs[j].door > 0 || cabs[j].load.length > 0) continue;
      if (dir * (cabs[j].pos - g) < 1) goal[j] = g + dir;
    }
  } else for (let i = 0; i < n; i++) if (Math.abs(cabs[i].pos - (l.low + i)) > 1e-9) goal[i] = l.low + i; // wait at the bottom
  for (let i = first; i >= 0 && i < n; i -= dir) {
    const cab = cabs[i], g = goal[i];
    if (g === null || cab.door > 0) continue;
    const way = Math.sign(g - cab.pos), step = Math.min(Math.abs(g - cab.pos), speed);
    let to = step === Math.abs(g - cab.pos) ? g : cab.pos + way * step;
    const near = cabs[i + way]; // keep a deck apart
    if (near && way * (near.pos - to) < 1) to = way > 0 ? Math.max(cab.pos, near.pos - 1) : Math.min(cab.pos, near.pos + 1);
    const far = Math.abs(to - cab.pos), w = weightOf(s, cab);
    if (far > 0) {
      cab.hold = 0;
      if (way > 0) {
        l.spent += w * t.liftCharge * far; s.power.lift += w * t.liftCharge * far;
        tally.draw += 0.4 + 0.06 * w;
        if (w > 0) tally.climbing = true;
      } else if (w > 0) {
        const back = w * t.liftCharge * far * (spine.climbing ? t.matchedReturn : t.liftReturn);
        l.returned += back; s.power.lift -= back;
        tally.falling = true;
      }
    }
    cab.pos = to;
  }
}

/** Every line on every spine. Too much climbing at once dims the lights and
 *  slows every cab on that spine; a brownout slows them all. */
export function tickLines(s: SimState): void {
  for (const spine of s.spines) {
    const speed = s.tuning.cabSpeed * Math.min(1, s.tuning.drawLimit / Math.max(0.001, spine.draw)) * (s.power.short > 0 ? 0.5 : 1);
    const tally = { draw: 0, climbing: false, falling: false };
    for (const l of s.lines) if (l.spine === spine.id) tickLine(s, l, spine, speed, tally);
    spine.draw = tally.draw; spine.climbing = tally.climbing; spine.falling = tally.falling;
  }
}

/** Take someone out of a queue or cab, wherever the cab is. */
export function pullOut(s: SimState, id: number): void {
  const a = s.agents[id], l = s.lines.find((q) => q.id === a.viaId);
  if (l && a.act === 'queue') for (const q of [l.up[a.floor], l.down[a.floor]]) { const i = q.indexOf(id); if (i >= 0) q.splice(i, 1); }
  if (l && a.act === 'ride') for (const cab of l.cabs) {
    const i = cab.load.indexOf(id);
    if (i < 0) continue;
    cab.load.splice(i, 1);
    a.floor = Math.max(l.low, Math.min(l.high, Math.round(cab.pos)));
    a.x = (spineById(s, l.spine)?.bay ?? 0) + 0.5;
  }
  if (a.act === 'queue' || a.act === 'ride' || a.act === 'ramp') a.act = 'walk';
  a.via = 'none'; a.viaId = -1; a.wait = 0; a.ramp = 0;
}
