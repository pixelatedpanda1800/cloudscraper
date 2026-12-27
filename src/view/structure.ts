import type { Structure } from '../worker/protocol';
import { LOT_WIDTH, STAIR_WIDTH } from '../sim/constants';

/** Shapes the view derives from the built pieces. Pure, so tests can check it. */

export const SHAFT_TILES = 3;

export interface Span { x0: number; x1: number } // tiles

/** The deck each floor needs: from its leftmost piece to its rightmost. Lifts
 *  count only where something else stands, so a bare spine stays bare. */
export function deckSpans(s: Structure): (Span | null)[] {
  const spans: (Span | null)[] = Array.from({ length: s.floors }, () => null);
  const add = (floor: number, x0: number, x1: number) => {
    const d = spans[floor];
    if (d === undefined) return;
    if (d === null) spans[floor] = { x0, x1 };
    else { d.x0 = Math.min(d.x0, x0); d.x1 = Math.max(d.x1, x1); }
  };
  for (const f of s.facilities) if (f.floor > 0) add(f.floor, f.x, f.x + f.width);
  for (const st of s.stairs) for (const floor of [st.floorLow, st.floorLow + 1]) if (floor > 0) add(floor, st.x, st.x + STAIR_WIDTH);
  for (const sh of s.shafts) for (let f = Math.max(1, sh.low); f <= sh.high; f++) if (spans[f]) add(f, sh.x - 1, sh.x + SHAFT_TILES + 1);
  // The hall stands under the whole tower. The rest of the ground floor is open pier.
  let hall: Span | null = null;
  for (const d of spans) if (d) hall = hall ? { x0: Math.min(hall.x0, d.x0), x1: Math.max(hall.x1, d.x1) } : { ...d };
  for (const sh of s.shafts) if (sh.low === 0) {
    const a = sh.x - 6, b = sh.x + SHAFT_TILES + 6;
    hall = hall ? { x0: Math.min(hall.x0, a), x1: Math.max(hall.x1, b) } : { x0: a, x1: b };
  }
  for (const st of s.stairs) if (st.floorLow === 0) hall = hall ? { x0: Math.min(hall.x0, st.x), x1: Math.max(hall.x1, st.x + STAIR_WIDTH) } : { x0: st.x, x1: st.x + STAIR_WIDTH };
  spans[0] = hall && { x0: Math.max(0, hall.x0), x1: Math.min(LOT_WIDTH, hall.x1) };
  return spans;
}

/** Lifts standing side by side share their waiting people, who line up at the
 *  outer edges. Returns, for each shaft, its group's edges and its place in it. */
export interface Bank { x0: number; x1: number; index: number; count: number }
export function liftBanks(s: Structure): Bank[] {
  const order = s.shafts.map((_, i) => i).sort((a, b) => s.shafts[a].x - s.shafts[b].x);
  const banks: Bank[] = [];
  let group: number[] = [];
  const close = () => {
    group.forEach((i, index) => { banks[i] = { x0: s.shafts[group[0]].x, x1: s.shafts[group[group.length - 1]].x + SHAFT_TILES, index, count: group.length }; });
    group = [];
  };
  for (const i of order) {
    if (group.length > 0 && s.shafts[i].x - s.shafts[group[group.length - 1]].x > 7) close();
    group.push(i);
  }
  close();
  return banks;
}

/** What a build tool would cover: floors low to high, tiles x to x + width. */
export interface Footprint { low: number; high: number; x: number; width: number; overDecks: boolean }

/** A quick answer for the build outline. The simulation has the final say. */
export function isClear(s: Structure, p: Footprint): boolean {
  if (p.x < 0 || p.x + p.width > LOT_WIDTH || p.low < 0 || p.high >= s.floors) return false;
  const hit = (x: number, w: number) => p.x < x + w && x < p.x + p.width;
  for (const f of s.facilities) {
    if (f.kind === 'lobby' && p.overDecks) continue; // lifts and ramps may pierce a hall
    if (f.floor >= p.low && f.floor <= p.high && hit(f.x, f.width)) return false;
  }
  for (const sh of s.shafts) if (sh.low <= p.high && sh.high >= p.low && hit(sh.x, SHAFT_TILES)) return false;
  for (const st of s.stairs) if (st.floorLow <= p.high && st.floorLow + 1 >= p.low && hit(st.x, STAIR_WIDTH)) return false;
  return true;
}
