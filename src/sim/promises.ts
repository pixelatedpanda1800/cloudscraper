import { dayOf, dayTick, turnDay } from './clock';
import { MARKET_DAY, MAX_PROMISES, TICKS_PER_DAY, TURN_DAYS } from './constants';
import { nextFloat } from './rng';
import { isHome } from './spill';
import { isPerson, report } from './tower';
import { SUMP_COMMUNITIES, TIDEFOLK, type Pledge, type PromiseKind, type SimState } from './types';

/** Promises (GDD §5.3): something specific, by a day, for one community.
 *  Offers cost nothing to ignore. */

const jobsNearWater = (s: SimState): number => s.agents.filter((a) => isPerson(a) && a.work >= 0 && (s.modules.find((m) => m.id === a.work)?.floor ?? 99) <= 2).length;
export const homesCount = (s: SimState): number => s.modules.filter((m) => isHome(m) && m.arrivesAt < 0).length;
const sore = (s: SimState, floor: number): number => s.modules.filter((m) => m.floor === floor && isHome(m) && (m.spill.heat > 0 || m.spill.noise > 0 || m.spill.glow > 0 || m.spill.leak > 0)).length;
const DAILY: PromiseKind[] = ['wait', 'light', 'quiet']; // kept by a clean day, not by building something

/** Is it done right now? Used for the ones you keep by building. */
export function isMet(s: SimState, p: Pledge): boolean {
  switch (p.kind) {
    case 'meal': return s.modules.some((m) => m.kind === 'noodle' && m.open && Math.abs(m.floor - p.floor) <= 1);
    case 'bath': return s.modules.some((m) => m.kind === 'bathhouse' && m.open && m.spill.heat > 0);
    case 'jobs': return jobsNearWater(s) >= p.n;
    case 'homes': return homesCount(s) >= p.n;
    case 'mend': return s.modules.every((m) => m.floor > 0 || m.condition >= 70);
    case 'wait': case 'light': case 'quiet': return p.progress >= p.n;
  }
}
/** Did today spoil a promise that needs a clean day? */
function spoiled(s: SimState, p: Pledge): boolean {
  switch (p.kind) {
    case 'wait': return s.worst.some((j) => j.wait > 500); // 25 seconds
    case 'light': return s.today.dark > 0;
    case 'quiet': return sore(s, p.floor) > 0;
    default: return false;
  }
}

/** What people would ask for, given what they have. */
function wishes(s: SimState): { kind: PromiseKind; floor: number; n: number; community: number; days: number }[] {
  const out: ReturnType<typeof wishes> = [], any = (k: PromiseKind) => s.promises.some((p) => p.kind === k);
  const homes = s.modules.filter((m) => isHome(m) && m.arrivesAt < 0), day = dayOf(s.tick), either = () => Math.floor(nextFloat(s.rng) * SUMP_COMMUNITIES);
  const add = (kind: PromiseKind, floor: number, n: number, community: number, days: number) => { if (!any(kind)) out.push({ kind, floor, n, community, days }); };
  const hungry = homes.find((h) => !s.modules.some((m) => m.kind === 'noodle' && Math.abs(m.floor - h.floor) <= 1));
  const market = (MARKET_DAY - turnDay(day) + TURN_DAYS) % TURN_DAYS;
  if (hungry) add('meal', hungry.floor, 1, either(), market >= 2 ? market : 3);
  if (homes.length >= 4 && !s.modules.some((m) => m.kind === 'bathhouse' && m.spill.heat > 0)) add('bath', 0, 1, 1, 4);
  const loud = homes.find((h) => sore(s, h.floor) > 0);
  if (loud) add('quiet', loud.floor, 1, either(), 4);
  if (jobsNearWater(s) < 24) add('jobs', 0, jobsNearWater(s) + 6, TIDEFOLK, 4);
  if (homes.length >= 3) add('homes', 0, homes.length + 3, either(), 3);
  if (s.today.trips > 30) add('wait', 0, 1, 1, 3);
  if (s.today.dark > 0) add('light', 0, 2, either(), 4);
  if (s.modules.some((m) => m.floor === 0 && m.condition < 70)) add('mend', 0, 70, TIDEFOLK, 3);
  return out;
}

/** Each dawn: judge what is due, drop stale offers, and hear a new one. */
export function dawnPromises(s: SimState): void {
  const today = dayOf(s.tick);
  for (const p of s.promises) if (p.accepted && DAILY.includes(p.kind)) p.progress = spoiled(s, p) ? 0 : p.progress + 1;
  settle(s);
  s.promises = s.promises.filter((p) => {
    if (today < p.due) return true;
    if (p.accepted) {
      s.trust[p.community] = Math.max(0, s.trust[p.community] - s.tuning.promiseBroken);
      report(s, 'broken', p.community, p.floor, p.kind);
    }
    return false;
  });
  if (today < 1 || s.promises.filter((p) => !p.accepted).length >= 2) return;
  const list = wishes(s);
  if (list.length === 0) return;
  const w = list[Math.floor(nextFloat(s.rng) * list.length)];
  s.promises.push({ id: s.nextId++, kind: w.kind, community: w.community, floor: w.floor, n: w.n, due: today + w.days, accepted: false, progress: 0 });
  report(s, 'offer', w.community, w.floor, w.kind);
}
/** Checked every hour, so a promise is thanked soon after it is kept. */
export function settle(s: SimState): void {
  s.promises = s.promises.filter((p) => {
    if (!p.accepted || !isMet(s, p)) return true;
    s.trust[p.community] = Math.min(100, s.trust[p.community] + s.tuning.promiseKept);
    report(s, 'kept', p.community, p.floor, p.kind);
    return false;
  });
}
export const canAccept = (s: SimState): boolean => s.promises.filter((p) => p.accepted).length < MAX_PROMISES;
export const daysLeft = (s: SimState, p: Pledge): number => p.due - (s.tick - dayTick(s.tick)) / TICKS_PER_DAY;
