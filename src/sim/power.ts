import { dayTick } from './clock';
import { POWER_STEPS_PER_DAY, TICKS_PER_DAY } from './constants';
import { isHome } from './spill';
import { isShuttered, report } from './tower';
import type { Module, SimState } from './types';

/** Charge (GDD §4.4, §7.2). The tide comes first, then what the vaults hold,
 *  then Meridian Grid. When all three fall short, something goes dark. */

export const tideAt = (s: SimState): number => {
  if (s.water.high) return s.water.plan === 'run' ? s.tuning.highWaterBoost : 0;
  return 1 + 0.4 * Math.sin((dayTick(s.tick) / TICKS_PER_DAY) * Math.PI * 4); // two tides a day
};
/** Charge a day this module draws as things stand. */
export function drawOf(s: SimState, m: Module): number {
  if (isShuttered(s, m) || m.arrivesAt >= 0) return 0;
  if (m.kind === 'bathhouse' && m.spill.heat > 0) return s.tuning.warmBathCharge;
  return s.tuning.modules[m.kind].charge;
}
export const capacityOf = (s: SimState): number => s.modules.filter((m) => m.kind === 'battery').length * s.tuning.batteryCharge;
export const tideCharge = (s: SimState): number =>
  s.modules.reduce((n, m) => (m.kind === 'turbine' ? n + s.tuning.turbineCharge * tideAt(s) * (m.condition < 30 ? 0.5 : 1) : n), 0);
const taps = (s: SimState): number => s.modules.filter((m) => m.kind === 'tap').length; // sealed, so high water never cuts them

/** First to go dark comes first. */
function sheddingOrder(s: SimState): Module[] {
  const rank = (m: Module): number => (m.kind === 'hall' ? 9 : m.shedFirst ? 0 : isHome(m) === (s.power.plan === 'homes') ? 1 : 2);
  return s.modules.filter((m) => drawOf(s, m) > 0).sort((a, b) => rank(a) - rank(b) || drawOf(s, b) - drawOf(s, a) || a.id - b.id);
}

export function stepPower(s: SimState): void {
  const p = s.power, k = 1 / POWER_STEPS_PER_DAY, t = s.tuning;
  const need = s.modules.reduce((n, m) => n + drawOf(s, m), 0) * k;
  const lift = p.lift; // may be negative: a falling load makes charge
  p.lift = 0;
  let want = need + Math.max(0, lift);
  const tide = tideCharge(s) * k + Math.max(0, -lift), cap = capacityOf(s);
  p.stored = Math.min(p.stored, cap);
  const demand = want;
  const own = Math.min(want, tide);
  want -= own;
  if (tide > own) p.stored = Math.min(cap, p.stored + tide - own);
  const drained = Math.min(want, p.stored);
  p.stored -= drained;
  want -= drained;
  const grid = Math.min(want, taps(s) * t.tapCharge * k);
  want -= grid;
  const price = t.gridPrice * (s.advance > 0 ? 1.1 : 1);
  s.today.gridBill += grid * price;
  let extra = 0;
  if (want > 1e-9 && p.plan === 'pay' && taps(s) > 0) { extra = want; want = 0; s.today.gridBill += extra * t.emergencyPrice; }
  // Shed modules until the rest can stay lit.
  let shed = want;
  const dark = new Set<number>();
  if (shed > 1e-9) for (const m of sheddingOrder(s)) { if (shed <= 1e-9) break; dark.add(m.id); shed -= drawOf(s, m) * k; }
  for (const m of s.modules) {
    m.dark = dark.has(m.id);
    if (m.dark) { m.darkTicks += TICKS_PER_DAY * k; s.today.dark += TICKS_PER_DAY * k; }
  }
  const served = Math.max(0, demand - want);
  s.today.own += Math.max(0, served - grid - extra);
  s.today.bought += grid + extra;
  p.demand = demand / k; p.own = (own + drained) / k; p.bought = (grid + extra) / k; p.short = want / k;
  if (want > 1e-9 && !p.brownout) { p.brownout = true; report(s, 'brownout', dark.values().next().value ?? -1, dark.size); }
  else if (want <= 1e-9 && p.brownout) { p.brownout = false; report(s, 'lit'); }
}
