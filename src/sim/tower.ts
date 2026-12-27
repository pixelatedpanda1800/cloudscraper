import { FLOORS, HALL_X, HIGH_WATER_DAY, OVERHANG, PLOT_BAYS, SPINE_REACH, STUB_BAY, TURN_DAYS } from './constants';
import { createRng } from './rng';
import { SHAPE, applyTuning, defaultTuning, type TuningPatch } from './tuning';
import { SUMP_COMMUNITIES, type Agent, type DayRecord, type Line, type Module, type ModuleKind, type News, type NewsKind, type Ramp, type SimState, type Spill, type Spine } from './types';

/** The shape of the tower: what stands where, and what holds it up (GDD §3.1). */

export const widthOf = (kind: ModuleKind): number => SHAPE[kind].width;
export const newSpill = (): Spill => ({ heat: 0, heatFrom: -1, noise: 0, noiseFrom: -1, glow: 0, glowFrom: -1, leak: 0, leakFrom: -1 });

export function newModule(state: SimState, kind: ModuleKind, floor: number, x: number, cost: number): Module {
  return {
    id: state.nextId++, kind, floor, x, cost, builtTick: state.tick, condition: 100, dark: false, darkTicks: 0, open: false, shedFirst: false, bell: 0,
    workTicks: 0, guests: 0, visits: 0, turnedAway: 0, takings: 0, making: 0, parts: 0,
    arrivesAt: SHAPE[kind].people > 0 ? state.tick : -1, unhappyDawns: 0, lastPaid: 0, lastWhy: 'new', spill: newSpill(),
  };
}
export const newRecord = (day: number): DayRecord => ({
  day, income: 0, rent: 0, work: 0, visits: 0, goods: 0, gridBill: 0, own: 0, bought: 0, good: 0, trips: 0, waited: 0, boarded: 0, patience: 100, trust: [], missedMeals: 0, dark: 0, people: 0,
});

/** An empty Pier Nine: the pier hall, one spine stub, and the starting glim. */
export function createTower(seed: number, intensity = 1, patch: TuningPatch = {}): SimState {
  const tuning = defaultTuning();
  applyTuning(tuning, patch);
  const state: SimState = {
    tick: 0, seed, rng: createRng(seed), intensity, cash: tuning.startingCash, nextId: 1, tuning,
    spines: [], plates: Array.from({ length: FLOORS }, () => 0), modules: [], ramps: [], lines: [], agents: [], undo: [], layout: 0,
    power: { stored: 0, lift: 0, demand: 0, own: 0, bought: 0, short: 0, brownout: false, plan: 'work' },
    parts: 0, reserve: 0, trust: Array.from({ length: SUMP_COMMUNITIES }, () => tuning.trustStart), promises: [],
    water: { plan: 'shutter', high: false }, sitin: null, party: null, advance: 0, seized: null,
    charter: { streak: [0, 0, 0], passed: [false, false, false], clause: 'none', stage: 'building', throughTick: -1 },
    today: newRecord(0), history: [], worst: [], news: [],
  };
  state.spines.push(newSpine(state, STUB_BAY));
  state.modules.push(newModule(state, 'hall', 0, HALL_X, 0));
  return state;
}
export const newSpine = (state: SimState, bay: number): Spine => ({ id: state.nextId++, bay, top: 0, draw: 0, climbing: false, falling: false });

// ---------- Lookups
export const moduleById = (s: SimState, id: number): Module | undefined => (id < 0 ? undefined : s.modules.find((m) => m.id === id));
export const lineById = (s: SimState, id: number): Line | undefined => (id < 0 ? undefined : s.lines.find((l) => l.id === id));
export const spineById = (s: SimState, id: number): Spine | undefined => s.spines.find((p) => p.id === id);
export const rampById = (s: SimState, id: number): Ramp | undefined => s.ramps.find((r) => r.id === id);
export const hallOf = (s: SimState): Module => s.modules[0];
/** Where a line's people stand to board: the middle of the spine. */
export const lineX = (s: SimState, l: Line): number => (spineById(s, l.spine)?.bay ?? 0) + 0.5;
export const isPerson = (a: Agent): boolean => !a.gone && !a.crate;
export const householdOf = (s: SimState, m: Module): Agent[] => s.agents.filter((a) => isPerson(a) && a.home === m.id);

// ---------- Ground and decks
export const spineAt = (s: SimState, floor: number, bay: number): Spine | undefined => s.spines.find((p) => p.bay === bay && p.top >= floor);
export const isPlated = (s: SimState, floor: number, bay: number): boolean => floor === 0 || ((s.plates[floor] >>> bay) & 1) === 1;
/** Can someone stand here? */
export const isDeck = (s: SimState, floor: number, bay: number): boolean =>
  bay >= 0 && bay < PLOT_BAYS && floor >= 0 && floor < FLOORS && (isPlated(s, floor, bay) || spineAt(s, floor, bay) !== undefined);

/** The bare frame of a tower. The page works out previews from this alone. */
export interface Frame { spines: { bay: number; top: number }[]; plates: number[] }

/** Bays of this floor that may carry a deck: within reach of a spine, joined to
 *  it without a gap, and no more than two bays past whatever stands below. */
export function supported(s: Frame, floor: number, plates = s.plates[floor]): number {
  if (floor === 0) return (1 << PLOT_BAYS) - 1;
  const below = floor === 1 ? (1 << PLOT_BAYS) - 1 : s.plates[floor - 1];
  const spineBits = (f: number) => s.spines.reduce((bits, p) => (p.top >= f ? bits | (1 << p.bay) : bits), 0);
  const base = below | spineBits(floor - 1);
  let out = 0;
  for (const p of s.spines) {
    if (p.top < floor) continue;
    for (const dir of [-1, 1]) {
      let hanging = 0;
      for (let d = 1; d <= SPINE_REACH; d++) {
        const bay = p.bay + dir * d, bit = 1 << bay;
        if (bay < 0 || bay >= PLOT_BAYS) break;
        if ((base & bit) === 0 && ++hanging > OVERHANG) break;
        out |= bit;
        if ((plates & bit) === 0) break; // the next bay out would have a gap before it
      }
    }
  }
  return out & ~spineBits(floor);
}
/** New plates, one bit per bay, that dragging from lo to hi would lay. Plating
 *  spreads out from the spine bay by bay. */
export function spread(s: Frame, floor: number, lo: number, hi: number): number {
  let plates = s.plates[floor], added = 0;
  for (let grew = true; grew;) {
    grew = false;
    const ok = supported(s, floor, plates);
    for (let b = lo; b <= hi; b++) { const bit = 1 << b; if ((plates & bit) === 0 && (ok & bit) !== 0) { plates |= bit; added |= bit; grew = true; } }
  }
  return added;
}
/** Would everything still stand with these plates and spines? */
export function stands(s: Frame): boolean {
  for (let f = 1; f < FLOORS; f++) if ((s.plates[f] & ~supported(s, f)) !== 0) return false;
  return true;
}

/** Modules and ramps in these bays, on this floor. */
export function occupied(s: SimState, floor: number, x: number, width: number): boolean {
  const hit = (a: number, w: number) => x < a + w && a < x + width;
  return s.modules.some((m) => m.floor === floor && m.kind !== 'crown' && hit(m.x, widthOf(m.kind))) || s.ramps.some((r) => (r.floor === floor || r.floor + 1 === floor) && hit(r.x, 1));
}
export function moduleAt(s: SimState, floor: number, bay: number): Module | undefined {
  return s.modules.find((m) => m.floor === floor && bay >= m.x && bay < m.x + widthOf(m.kind));
}

// ---------- News
export function report(s: SimState, kind: NewsKind, a = -1, b = -1, text = ''): void {
  s.news.push({ id: s.nextId++, tick: s.tick, kind, a, b, text } satisfies News);
  if (s.news.length > 24) s.news.shift();
}

export const isFlooded = (s: SimState, floor: number): boolean => floor === 0 && s.water.high;
/** Shuttered modules on deck 1 stand still, dry, until the water drops. */
export const isShuttered = (s: SimState, m: Module): boolean => m.floor === 0 && s.water.high && s.water.plan === 'shutter' && m.kind !== 'hall';
export const daysToHighWater = (day: number): number => (HIGH_WATER_DAY - (day % TURN_DAYS) + TURN_DAYS) % TURN_DAYS;
