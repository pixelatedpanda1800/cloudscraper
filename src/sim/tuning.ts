import type { ModuleKind } from './types';

/** Every gameplay number, with what it means. A tower keeps its own copy in
 *  state.tuning, changed only by the setTuning action, so a saved game replays
 *  with the numbers it was played with. */

export interface ModuleNumbers {
  cost: number; // glim
  pay: number; // glim each dawn when full, lit and reachable
  charge: number; // power used a day
  seats: number;
  price: number; // glim per visit
}
interface ModuleShape {
  width: number; // bays
  people: number; // who lives there
  crew: readonly [number, number, number]; // jobs on the early, late and night shifts
  needs: number; // crew inside to open
}
/** Structural facts: these never change at runtime. */
export const SHAPE: Record<ModuleKind, ModuleShape> = {
  hall: { width: 5, people: 0, crew: [0, 0, 0], needs: 0 },
  loft: { width: 1, people: 4, crew: [0, 0, 0], needs: 0 },
  workshop: { width: 2, people: 3, crew: [0, 0, 0], needs: 0 }, // residents work at home
  stall: { width: 1, people: 0, crew: [1, 1, 1], needs: 1 },
  fabricator: { width: 3, people: 0, crew: [3, 3, 0], needs: 1 },
  noodle: { width: 1, people: 0, crew: [2, 2, 0], needs: 2 },
  bathhouse: { width: 3, people: 0, crew: [2, 2, 0], needs: 1 },
  tap: { width: 1, people: 0, crew: [0, 0, 0], needs: 0 },
  turbine: { width: 1, people: 0, crew: [0, 0, 0], needs: 0 },
  battery: { width: 2, people: 0, crew: [0, 0, 0], needs: 0 },
  concourse: { width: 3, people: 0, crew: [0, 0, 0], needs: 0 },
  crown: { width: 1, people: 0, crew: [0, 0, 0], needs: 0 },
};
export const MODULE_KINDS = Object.keys(SHAPE) as ModuleKind[];
export const BUILDABLE: ModuleKind[] = ['loft', 'workshop', 'stall', 'fabricator', 'noodle', 'bathhouse', 'tap', 'turbine', 'battery', 'concourse'];
export const jobsOf = (k: ModuleKind): number => SHAPE[k].crew[0] + SHAPE[k].crew[1] + SHAPE[k].crew[2];

const MODULES: Record<ModuleKind, ModuleNumbers> = {
  hall: { cost: 0, pay: 0, charge: 0, seats: 0, price: 0 },
  loft: { cost: 80, pay: 16, charge: 5, seats: 0, price: 0 },
  workshop: { cost: 190, pay: 30, charge: 9, seats: 0, price: 0 },
  stall: { cost: 120, pay: 26, charge: 7, seats: 0, price: 0 },
  fabricator: { cost: 300, pay: 70, charge: 40, seats: 0, price: 0 },
  noodle: { cost: 150, pay: 0, charge: 9, seats: 8, price: 1 },
  bathhouse: { cost: 380, pay: 0, charge: 30, seats: 14, price: 2 },
  tap: { cost: 100, pay: 0, charge: 0, seats: 0, price: 0 },
  turbine: { cost: 300, pay: 0, charge: 0, seats: 0, price: 0 },
  battery: { cost: 450, pay: 0, charge: 0, seats: 0, price: 0 },
  concourse: { cost: 400, pay: 0, charge: 4, seats: 0, price: 0 },
  crown: { cost: 0, pay: 0, charge: 0, seats: 0, price: 0 },
};

/** key, default, least, most, group, label. */
const FIELDS = [
  ['startingCash', 1500, 0, 1e6, 'Money', 'Starting glim'],
  ['spineCost', 35, 0, 1e4, 'Money', 'Spine, per deck'],
  ['newSpineCost', 160, 0, 1e4, 'Money', 'New spine'],
  ['plateCost', 6, 0, 1e4, 'Money', 'Deck plating, per bay'],
  ['rampCost', 40, 0, 1e4, 'Money', 'Ramp'],
  ['lineCost', 60, 0, 1e4, 'Money', 'Lift line'],
  ['cabCost', 90, 0, 1e4, 'Money', 'Cab'],
  ['refund', 0.8, 0, 1, 'Money', 'Refund within a day'],
  ['rehouseDays', 10, 0, 100, 'Money', 'Rehousing, days of rent'],
  ['partPrice', 6, 0, 1e3, 'Money', 'Glim per crate sold'],
  ['advanceGiven', 500, 0, 1e5, 'Money', 'Grid advance'],
  ['advanceOwed', 600, 0, 1e5, 'Money', 'Advance repaid'],
  ['advanceDays', 10, 1, 100, 'Money', 'Days to repay'],

  ['tapCharge', 150, 0, 1e5, 'Power', 'Grid tap, charge a day'],
  ['gridPrice', 0.2, 0, 100, 'Power', 'Glim per charge'],
  ['emergencyPrice', 0.8, 0, 100, 'Power', 'Emergency glim per charge'],
  ['turbineCharge', 120, 0, 1e5, 'Power', 'Tide turbine, charge a day'],
  ['highWaterBoost', 2.2, 0, 20, 'Power', 'Turbine boost at high water'],
  ['batteryCharge', 400, 0, 1e5, 'Power', 'Battery vault holds'],
  ['warmBathCharge', 8, 0, 1e4, 'Power', 'Bathhouse on waste heat'],
  ['liftCharge', 0.1, 0, 10, 'Power', 'Charge per person per deck'],
  ['liftReturn', 0.6, 0, 1, 'Power', 'Returned coming down'],
  ['matchedReturn', 0.85, 0, 1, 'Power', 'Returned when balanced'],

  ['walkSpeed', 0.05, 0.001, 5, 'Movement', 'Walking, bays a tick'],
  ['trolleySpeed', 0.03, 0.001, 5, 'Movement', 'Crates, bays a tick'],
  ['wadeSpeed', 0.6, 0.05, 1, 'Movement', 'Pace while wading'],
  ['cabSpeed', 0.15, 0.001, 5, 'Movement', 'Cabs, decks a tick'],
  ['cabSpace', 8, 1, 100, 'Movement', 'People in a cab'],
  ['freightSpace', 4, 1, 50, 'Movement', 'Crates in a freight cab'],
  ['doorTicks', 9, 0, 1e3, 'Movement', 'Ticks at a stop'],
  ['boardTicks', 2, 0, 1e3, 'Movement', 'More per person'],
  ['rampTicks', 50, 1, 1e4, 'Movement', 'Ticks on a ramp'],
  ['drawLimit', 3.2, 0.1, 1e3, 'Movement', 'Draw limit of a spine'],
  ['freightHold', 400, 0, 1e4, 'Movement', 'Freight waits up to'],
  ['balanceHold', 160, 0, 1e4, 'Movement', 'Balance waits up to'],

  ['goodTripTicks', 400, 0, 1e5, 'Flow', 'A good trip takes'],
  ['goodTripPerDeck', 10, 0, 1e4, 'Flow', 'More per deck'],

  ['waitLoss', 0.014, 0, 10, 'Patience', 'Lost per tick waiting'],
  ['strandedLoss', 0.02, 0, 10, 'Patience', 'Lost per tick stranded'],
  ['crowdLoss', 2, 0, 100, 'Patience', 'Changing lines in a corridor'],
  ['lateLoss', 6, 0, 100, 'Patience', 'Missing the shift bell'],
  ['hungryLoss', 9, 0, 100, 'Patience', 'Missing a meal'],
  ['heatLoss', 0.009, 0, 10, 'Patience', 'Heat at home, per tick'],
  ['noiseLoss', 0.007, 0, 10, 'Patience', 'Noise at home, per tick'],
  ['glowLoss', 0.004, 0, 10, 'Patience', 'Sign glow at home, per tick'],
  ['leakLoss', 0.006, 0, 10, 'Patience', 'Leaks, per tick'],
  ['darkLoss', 0.007, 0, 10, 'Patience', 'No power at home, per tick'],
  ['wadeLoss', 0.02, 0, 10, 'Patience', 'Wading, per tick'],
  ['smogLoss', 3, 0, 100, 'Patience', 'A trip out in thick smog'],
  ['restGain', 0.009, 0, 10, 'Patience', 'Gained per tick at home'],
  ['loftGain', 0.0065, 0, 10, 'Patience', 'Gained per tick in a loft'],
  ['mealGain', 6, 0, 100, 'Patience', 'Gained from a meal'],
  ['bathGain', 24, 0, 100, 'Patience', 'Gained from a bath'],
  ['mealTicks', 300, 1, 1e4, 'Patience', 'A meal lasts'],
  ['bathTicks', 500, 1, 1e4, 'Patience', 'A bath lasts'],
  ['seatWait', 240, 0, 1e4, 'Patience', 'Waits for a seat'],

  ['trustStart', 40, 0, 100, 'Trust', 'Trust at the start'],
  ['trustPull', 0.07, 0, 1, 'Trust', 'Daily move toward patience'],
  ['promiseKept', 8, 0, 100, 'Trust', 'Promise kept'],
  ['promiseBroken', 12, 0, 100, 'Trust', 'Promise broken'],
  ['sitinBelow', 30, 0, 100, 'Trust', 'Sit-ins below'],
  ['leaveBelow', 15, 0, 100, 'Trust', 'Households leave below'],
  ['perkAbove', 70, 0, 100, 'Trust', 'Perk above'],

  ['wearPerDay', 4, 0, 100, 'Upkeep', 'Wear a day'],
  ['floodWear', 28, 0, 100, 'Upkeep', 'High water damage'],
  ['stallMends', 34, 0, 1e3, 'Upkeep', 'A stall mends a day'],
  ['leakBelow', 45, 0, 100, 'Upkeep', 'Leaks below'],
  ['partsPerDay', 5, 0, 1e3, 'Upkeep', 'Crates a fabricator makes'],

  ['ownShare', 0.5, 0, 1, 'Charter', 'Own charge needed'],
  ['flowShare', 0.85, 0, 1, 'Charter', 'Good trips needed'],
  ['trustNeeded', 55, 0, 100, 'Charter', 'Trust needed'],
  ['testDays', 2, 1, 100, 'Charter', 'Days running'],
  ['testTrips', 400, 0, 1e4, 'Charter', 'Least trips in a day'],
  ['testCharge', 400, 0, 1e5, 'Charter', 'Least charge used in a day'],
  ['crownParts', 60, 1, 1e4, 'Charter', 'Parts in the Lidbreaker'],
] as const;

type Key = (typeof FIELDS)[number][0];
export type Tuning = Record<Key, number> & { modules: Record<ModuleKind, ModuleNumbers> };
export type TuningPatch = Partial<Record<Key, number>> & { modules?: Partial<Record<ModuleKind, Partial<ModuleNumbers>>> };
export interface Field { key: Key; min: number; max: number; group: string; label: string }
export const TUNING_FIELDS: Field[] = FIELDS.map(([key, , min, max, group, label]) => ({ key, min, max, group, label }));
export const MODULE_FIELDS: { key: keyof ModuleNumbers; label: string }[] = [
  { key: 'cost', label: 'Cost' }, { key: 'pay', label: 'Pays' }, { key: 'charge', label: 'Charge' }, { key: 'seats', label: 'Seats' }, { key: 'price', label: 'Per visit' },
];

export function defaultTuning(): Tuning {
  const t = { modules: {} } as Tuning;
  for (const [key, value] of FIELDS) t[key] = value;
  for (const k of MODULE_KINDS) t.modules[k] = { ...MODULES[k] };
  return t;
}

/** Null when the patch is safe, else what is wrong with it. */
export function validateTuningPatch(patch: TuningPatch): string | null {
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'modules') continue;
    const f = TUNING_FIELDS.find((q) => q.key === key);
    if (!f) return `Unknown number: ${key}`;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < f.min || value > f.max) return `${f.label} must be from ${f.min} to ${f.max}`;
  }
  for (const [kind, fields] of Object.entries(patch.modules ?? {})) {
    if (!MODULE_KINDS.includes(kind as ModuleKind)) return `Unknown module: ${kind}`;
    for (const [key, value] of Object.entries(fields ?? {})) {
      if (!MODULE_FIELDS.some((q) => q.key === key)) return `Unknown number: ${key}`;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e6) return `${key} must be from 0 to 1,000,000`;
    }
  }
  return null;
}
/** Call validateTuningPatch first. */
export function applyTuning(t: Tuning, patch: TuningPatch): void {
  const { modules, ...flat } = patch;
  Object.assign(t, flat);
  for (const [kind, fields] of Object.entries(modules ?? {})) Object.assign(t.modules[kind as ModuleKind], fields);
}
/** The smallest patch that turns the defaults into these numbers. */
export function diffFromDefaults(t: Tuning): TuningPatch {
  const base = defaultTuning(), out: TuningPatch = {};
  for (const { key } of TUNING_FIELDS) if (t[key] !== base[key]) out[key] = t[key];
  for (const k of MODULE_KINDS) for (const { key } of MODULE_FIELDS) if (t.modules[k][key] !== base.modules[k][key]) ((out.modules ??= {})[k] ??= {})[key] = t.modules[k][key];
  return out;
}
