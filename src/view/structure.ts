import { PLOT_BAYS } from '../sim/constants';
import type { Structure } from '../worker/protocol';

/** Shapes the view derives from the built pieces. Pure, so tests can check it. */

export interface Span { x0: number; x1: number } // bays, x1 not included

/** Unbroken stretches of deck on each floor, spines included. The ground is open pier. */
export function deckSpans(s: Structure): Span[][] {
  return Array.from({ length: s.floors }, (_, f) => {
    const out: Span[] = [];
    if (f === 0) return out;
    let bits = s.plates[f];
    for (const p of s.spines) if (p.top >= f) bits |= 1 << p.bay;
    if (s.plates[f] === 0) return out; // a bare spine stays bare
    for (let b = 0; b < PLOT_BAYS; b++) if (bits & (1 << b)) { const last = out[out.length - 1]; if (last && last.x1 === b) last.x1++; else out.push({ x0: b, x1: b + 1 }); }
    return out;
  });
}
/** Highest floor with anything on it, 0 for an empty pier. */
export const topFloor = (s: Structure): number => Math.max(0, ...s.spines.map((p) => p.top), ...s.plates.map((p, f) => (p ? f : 0)));

/** What a tool would cover: floors low to high, bays x to x + width. */
export interface Footprint { low: number; high: number; x: number; width: number }
