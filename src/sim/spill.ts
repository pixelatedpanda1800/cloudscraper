import { dayTick } from './clock';
import { PLOT_BAYS, TICKS_PER_HOUR } from './constants';
import { householdOf, isShuttered, newSpill, spineAt, widthOf } from './tower';
import type { Module, SimState } from './types';

/** Spill (GDD §4.5): heat rises, noise spreads along a deck, leaks fall, signs glow. */
export const HEAT_UP = 2; // decks
export const GLOW_REACH = 2; // bays

const covers = (a: Module, b: Module): boolean => a.x < b.x + widthOf(b.kind) && b.x < a.x + widthOf(a.kind);
export const isHot = (m: Module): boolean => m.kind === 'fabricator';
export const noiseOf = (m: Module): number => (m.kind === 'fabricator' ? 2 : m.kind === 'workshop' ? 1 : 0);
export const isHome = (m: Module): boolean => m.kind === 'loft' || m.kind === 'workshop';

/** Is anything making heat or noise in there? */
export function running(s: SimState, m: Module): boolean {
  if (m.dark || isShuttered(s, m)) return false;
  if (m.kind === 'workshop') { const h = dayTick(s.tick) / TICKS_PER_HOUR; return h >= 2 && h < 13 && m.arrivesAt < 0; }
  return m.open;
}
/** A fabricator's metal stays warm between shifts, so heat needs only a working day. */
const warm = (s: SimState, m: Module): boolean => isHot(m) && !isShuttered(s, m) && (m.open || m.workTicks > 0 || m.lastPaid > 0);

/** Recomputed each game hour and after every build. */
export function updateSpill(s: SimState): void {
  for (const m of s.modules) m.spill = newSpill();
  for (const m of s.modules) {
    if (warm(s, m)) for (const o of s.modules) if (o.floor > m.floor && o.floor <= m.floor + HEAT_UP && covers(m, o)) { o.spill.heat = Math.max(o.spill.heat, 1); o.spill.heatFrom = m.id; }
    const loud = running(s, m) ? noiseOf(m) : 0;
    if (loud > 0) for (const dir of [-1, 1]) {
      // Noise carries from room to room until a spine or an empty bay stops it.
      for (let bay = dir < 0 ? m.x - 1 : m.x + widthOf(m.kind); bay >= 0 && bay < PLOT_BAYS; bay += dir) {
        if (spineAt(s, m.floor, bay)) break;
        const o = s.modules.find((q) => q.floor === m.floor && bay >= q.x && bay < q.x + widthOf(q.kind));
        if (!o) break;
        if (loud > o.spill.noise) { o.spill.noise = loud; o.spill.noiseFrom = m.id; }
      }
    }
    if (m.kind === 'noodle' && m.open && !m.dark) for (const o of s.modules) {
      if (o.id === m.id || o.floor !== m.floor) continue;
      const gap = o.x > m.x ? o.x - (m.x + 1) : m.x - (o.x + widthOf(o.kind));
      if (gap < GLOW_REACH) { o.spill.glow = 1; o.spill.glowFrom = m.id; }
    }
    if (m.condition < s.tuning.leakBelow && m.kind !== 'hall') {
      // Drips fall until something catches them.
      let caught: Module | null = null;
      for (const o of s.modules) if (o.floor < m.floor && covers(m, o) && o.kind !== 'crown' && (!caught || o.floor > caught.floor)) caught = o;
      if (caught) { caught.spill.leak = 1; caught.spill.leakFrom = m.id; }
      m.spill.leak = 1; m.spill.leakFrom = m.id;
    }
  }
}

/** Venues and workplaces open when enough of their crew is inside. */
export function updateOpen(s: SimState, crewInside: Map<number, number>, needs: (m: Module) => number): void {
  for (const m of s.modules) m.open = needs(m) > 0 && !isShuttered(s, m) && (crewInside.get(m.id) ?? 0) >= needs(m);
}
export const isLivedIn = (s: SimState, m: Module): boolean => isHome(m) && householdOf(s, m).length > 0;
