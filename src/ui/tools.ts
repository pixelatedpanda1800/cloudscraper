import { MODULE_NAMES, deck, glim, plural, sentence } from '../names';
import { FLOORS, PLOT_BAYS, SPINE_GAP, SPINE_REACH, TRACKS } from '../sim/constants';
import type { Action } from '../sim/actions';
import { GLOW_REACH, HEAT_UP } from '../sim/spill';
import { spread, stands } from '../sim/tower';
import { SHAPE } from '../sim/tuning';
import type { ModuleKind } from '../sim/types';
import type { Footprint } from '../view/structure';
import type { Structure } from '../worker/protocol';

/** What a click or drag with a build tool would do: its outline, its price and
 *  why it can't be done. The simulation has the last word; this is the preview. */

export type Tool = 'spine' | 'deck' | 'line' | 'ramp' | 'remove' | ModuleKind;
export interface Point { bay: number; floor: number } // bay may be fractional
export interface Plan { print: Footprint; reach: Footprint[]; cost: number; text: string; refusal: string | null; action: Action }

const cell = (b: number): number => Math.max(0, Math.min(PLOT_BAYS - 1, Math.floor(b)));
const plated = (s: Structure, floor: number, bay: number): boolean => floor === 0 || (s.plates[floor] & (1 << bay)) !== 0;
const spineAt = (s: Structure, floor: number, bay: number) => s.spines.find((p) => p.bay === bay && p.top >= floor);
const taken = (s: Structure, floor: number, x: number, w: number): boolean =>
  s.modules.some((m) => m.kind !== 'crown' && m.floor === floor && m.x < x + w && x < m.x + m.width) || s.ramps.some((r) => (r.floor === floor || r.floor + 1 === floor) && r.x >= x && r.x < x + w);

export function plan(s: Structure, cash: number, tool: Tool, from: Point, to: Point = from): Plan | null {
  const made = draft(s, tool, from, to);
  if (made && !made.refusal && made.cost > cash) made.refusal = `That costs ${glim(made.cost)} and you have ${glim(cash)}.`;
  return made;
}

function draft(s: Structure, tool: Tool, from: Point, to: Point): Plan | null {
  const t = s.tuning, floor = Math.max(0, Math.min(FLOORS - 1, to.floor)), make = (low: number, high: number, x: number, width: number, cost: number, text: string, action: Action, refusal: string | null = null, reach: Footprint[] = []): Plan => ({ print: { low, high, x, width }, reach, cost, text, refusal, action });
  if (from.floor < 0 || from.floor >= FLOORS || to.bay < -1 || to.bay > PLOT_BAYS + 1) return null;
  const nearest = (reach: number) => s.spines.map((p) => ({ p, d: Math.abs(p.bay + 0.5 - from.bay) })).filter((q) => q.d <= reach).sort((a, b) => a.d - b.d)[0]?.p;

  switch (tool) {
    case 'spine': {
      const p = nearest(1.5), bay = cell(from.bay);
      if (p) {
        const top = Math.max(floor, Math.min(p.top + 1, FLOORS - 1)), n = top - p.top;
        const blocked = Array.from({ length: Math.max(0, n) }, (_, i) => p.top + 1 + i).some((f) => taken(s, f, p.bay, 1));
        return make(Math.min(p.top + 1, top), top, p.bay, 1, Math.max(0, n) * t.spineCost, `Extend the spine to ${deck(top)}`, { type: 'spine', spine: p.id, top }, n <= 0 ? 'The Lid is in the way. Pass the charter to go higher.' : blocked ? 'Something stands in its way.' : null);
      }
      const no = from.floor > 0 ? 'A new spine starts on deck 1.' : bay < 1 || bay >= PLOT_BAYS - 1 ? 'That is off the plot.' : s.spines.some((q) => Math.abs(q.bay - bay) < SPINE_GAP) ? `Spines need ${SPINE_GAP - 1} clear bays between them.` : taken(s, 0, bay, 1) ? 'Something already stands there.' : null;
      return make(floor, floor, bay, 1, t.newSpineCost, 'New spine', { type: 'newSpine', bay }, no);
    }
    case 'deck': {
      const f = Math.max(0, Math.min(FLOORS - 1, from.floor)), x0 = cell(Math.min(from.bay, to.bay)), x1 = cell(Math.max(from.bay, to.bay)), action: Action = { type: 'plate', floor: f, x0, x1 };
      if (f === 0) return make(0, 0, x0, x1 - x0 + 1, 0, 'Deck', action, 'Deck 1 is the pier. It needs no plating.');
      const bits = spread(s, f, x0, x1), n = Array.from({ length: PLOT_BAYS }, (_, b) => (bits >>> b) & 1).reduce((a, b) => a + b, 0);
      const no = n > 0 ? null : !s.spines.some((p) => p.top >= f) ? 'Extend a spine to this deck first.' : Array.from({ length: x1 - x0 + 1 }, (_, i) => x0 + i).every((b) => plated(s, f, b) || spineAt(s, f, b)) ? 'There is deck here already.' : `Nothing holds that up. Decks reach ${SPINE_REACH} bays from a spine, and 2 past the deck below.`;
      return make(f, f, x0, x1 - x0 + 1, n * t.plateCost, `${plural(n, 'bay')} of deck`, action, no);
    }
    case 'line': {
      const p = nearest(2.5);
      if (!p) return make(floor, floor, cell(to.bay), 1, 0, 'Lift line', { type: 'line', spine: -1, low: 0, high: 0 }, 'Lines run on a spine.');
      const a = Math.min(p.top, Math.max(0, from.floor)), b = Math.min(p.top, floor), whole = a === b, low = whole ? 0 : Math.min(a, b), high = whole ? p.top : Math.max(a, b);
      const free = Array.from({ length: TRACKS }, (_, i) => i).some((i) => !s.lines.some((l) => l.spine === p.id && l.track === i && l.low <= high && low <= l.high));
      return make(low, high, p.bay, 1, t.lineCost + t.cabCost, `Lift line, ${deck(low)} to ${deck(high)}`, { type: 'line', spine: p.id, low, high }, high === low ? 'Extend the spine first. A line needs at least two decks.' : free ? null : 'Both tracks are taken along that stretch. Shorten a line, or raise another spine.');
    }
    case 'ramp': {
      const x = cell(to.bay), f = Math.min(FLOORS - 2, floor), at = [f, f + 1];
      const no = at.some((g) => spineAt(s, g, x)) ? 'A spine is in the way.' : at.some((g) => !plated(s, g, x)) ? 'A ramp needs deck plating above and below.' : at.some((g) => taken(s, g, x, 1)) ? 'Something already stands there.' : null;
      return make(f, f + 1, x, 1, t.rampCost, 'Ramp', { type: 'ramp', floor: f, x }, no);
    }
    case 'remove': {
      const f = from.floor, x0 = cell(Math.min(from.bay, to.bay)), x1 = cell(Math.max(from.bay, to.bay)), m = s.modules.find((q) => q.floor === f && x0 >= q.x && x0 < q.x + q.width), r = s.ramps.find((q) => q.x === x0 && (q.floor === f || q.floor + 1 === f));
      if (m) return make(f, f, m.x, m.width, 0, `Remove the ${MODULE_NAMES[m.kind].toLowerCase()}`, { type: 'remove', module: m.id }, m.kind === 'hall' ? 'The pier hall stays. It is the way in.' : m.kind === 'crown' ? 'The Lidbreaker is bolted down.' : null);
      if (r) return make(r.floor, r.floor + 1, r.x, 1, 0, 'Remove the ramp', { type: 'removeRamp', ramp: r.id });
      if (f === 0 || !plated(s, f, x0)) return null;
      let bits = 0; for (let b = x0; b <= x1; b++) bits |= 1 << b;
      const plates = s.plates.map((p, i) => (i === f ? p & ~bits : p));
      return make(f, f, x0, x1 - x0 + 1, 0, 'Remove deck', { type: 'unplate', floor: f, x0, x1 }, taken(s, f, x0, x1 - x0 + 1) ? 'Remove what stands on it first.' : stands({ spines: s.spines, plates }) ? null : 'Something above or beyond it would fall.');
    }
    default: {
      const w = SHAPE[tool].width, x = Math.max(0, Math.min(PLOT_BAYS - w, Math.round(to.bay - w / 2))), bays = Array.from({ length: w }, (_, i) => x + i);
      const no = tool === 'turbine' && floor > 0 ? 'A tide turbine needs the water. Put it on deck 1.' : bays.some((b) => spineAt(s, floor, b)) ? 'A spine is in the way.' : bays.some((b) => !plated(s, floor, b)) ? 'Lay deck plating there first.' : taken(s, floor, x, w) ? 'Something already stands there.' : null;
      // Show who will feel the heat, or see the sign, before it is built.
      const reach: Footprint[] = tool === 'fabricator' && floor + 1 < FLOORS ? [{ low: floor + 1, high: Math.min(FLOORS - 1, floor + HEAT_UP), x, width: w }]
        : tool === 'noodle' ? [x - GLOW_REACH, x + 1].map((a) => ({ low: floor, high: floor, x: Math.max(0, a), width: Math.min(PLOT_BAYS, a + GLOW_REACH) - Math.max(0, a) })).filter((r) => r.width > 0) : [];
      return make(floor, floor, x, w, t.modules[tool].cost, MODULE_NAMES[tool], { type: 'module', kind: tool, floor, x }, no, no ? [] : reach);
    }
  }
}

export const planText = (p: Plan): string => (p.refusal ? p.refusal : p.cost > 0 ? `${sentence(p.text)}, ${glim(p.cost)}` : sentence(p.text));
