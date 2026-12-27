import { CATALOG } from './catalog';
import {
  CAR_COST,
  CLEAN_DURATION_TICKS,
  DAYS_PER_QUARTER,
  DEMOLISH_REFUND,
  DOOR_BASE_TICKS,
  DOOR_PER_PASSENGER_TICKS,
  EAT_IN_PROB,
  ELEVATOR_CAPACITY,
  ELEVATOR_SPEED,
  EXPRESS_CAPACITY_MULTIPLIER,
  EXPRESS_SPEED_MULTIPLIER,
  EST_ELEVATOR_WAIT_BASE,
  EST_ELEVATOR_WAIT_PER_QUEUED,
  EST_REMAINING_FLOOR,
  GUEST_DINE_PROB,
  HOTEL_OCCUPANCY,
  RESIDENT_EVENING_OUT_PROB,
  MAX_EXPRESS_SHAFTS,
  MAX_SERVICE_SPAN,
  MAX_SHAFTS_PER_ZONE,
  MAX_STANDARD_SPAN,
  MIN_SHAFT_SPACING,
  NOISE_ACTIVE_FROM_HOUR,
  NOISE_ACTIVE_TO_HOUR,
  NOISE_RADIUS_TILES,
  NOISE_STRESS_PER_TICK,
  RELET_DAYS,
  REFUND_WINDOW_TICKS,
  SAT_DAILY_ALPHA,
  SAT_INITIAL,
  SAT_LEAVE_BELOW,
  SAT_LEAVE_QUARTERS,
  SHAFT_COST,
  SHAFT_COST_EXPRESS,
  SHAFT_COST_SERVICE,
  SKY_LOBBY_COST,
  SKY_LOBBY_INTERVAL,
  STAIR_CLIMB_TICKS,
  STAIR_COST,
  STAR2_POP,
  STARTING_CASH,
  STRESS_PER_STAIR_FLIGHT,
  STRESS_PER_WAIT_TICK,
  STRESS_RECOVERY_PER_TICK,
  VACANT_UPKEEP_PER_QUARTER,
  WALK_SPEED,
} from './constants';
import type { FacilityKind } from './types';

/** Runtime gameplay tunables (the future admin-interface surface, GDD-plan
 *  M4). Everything here lives in `SimState.tuning` — plain JSON data — so a
 *  snapshot pins the exact numbers a game was played with and replay stays
 *  deterministic. Defaults come from `constants.ts` / `catalog.ts` (still the
 *  documented source of truth for what each number means); changes at runtime
 *  go through the `setTuning` action and are recorded in the action log.
 *
 *  Deliberately NOT tunable: the timebase (architecture rule: one timebase),
 *  tower/facility geometry (LOT_WIDTH, widths, STAIR_WIDTH — placement and
 *  hit-testing depend on it), the 8-cars-per-shaft cap (design guardrail),
 *  and the stress scale max of 100 (it's the unit definition). */

/** Per-facility-kind tunable numbers. Structural fields (width, minFloor,
 *  minStar, buildable, workerRole, noiseSensitive) stay in the catalog. */
export interface FacilityTuning {
  cost: number;
  rentPerQuarter: number; // negative = staff cost / upkeep
  salePrice: number;
  spendPerVisit: number;
  nightlyRate: number;
  noise: number;
  workers: number;
}

export interface Tuning {
  // Economy
  startingCash: number; // applied at scenario build only
  shaftCost: number; // standard shaft
  shaftCostService: number;
  shaftCostExpress: number;
  carCost: number;
  stairCost: number;
  skyLobbyCost: number;
  demolishRefund: number; // 0–1 fraction
  refundWindowTicks: number;
  daysPerQuarter: number;
  vacantUpkeepPerQuarter: number;
  // Elevator placement rules (GDD §7)
  maxStandardSpan: number; // floors a standard shaft may cover
  maxServiceSpan: number;
  minShaftSpacing: number; // min tile gap between adjacent shaft centers
  maxShaftsPerZone: number; // standard+service shafts per lobby-to-lobby zone
  maxExpressShafts: number; // express shafts tower-wide
  skyLobbyInterval: number; // floors between eligible sky-lobby positions
  // Agents & stress
  walkSpeed: number; // tiles per tick
  stressPerWaitTick: number;
  stressRecoveryPerTick: number;
  stressPerStairFlight: number;
  eatInProb: number; // 0–1
  residentEveningOutProb: number; // 0–1 — resident evening in-tower dining/shopping
  guestDineProb: number; // 0–1 — hotel guest evening in-tower dining
  // Noise
  noiseRadiusTiles: number;
  noiseStressPerTick: number;
  noiseActiveFromHour: number; // 0–24
  noiseActiveToHour: number; // 0–24
  // Satisfaction
  satInitial: number;
  satDailyAlpha: number; // 0–1
  satLeaveBelow: number;
  satLeaveQuarters: number;
  reletDays: number;
  // Hotels
  hotelOccupancy: number; // 0–1
  cleanDurationTicks: number;
  // Routing & stairs
  stairClimbTicks: number;
  estElevatorWaitBase: number;
  estElevatorWaitPerQueued: number;
  estRemainingFloor: number;
  // Elevators
  elevatorSpeed: number; // floors per tick
  elevatorCapacity: number;
  expressSpeedMultiplier: number; // express car speed = elevatorSpeed × this
  expressCapacityMultiplier: number; // express car capacity = elevatorCapacity × this
  doorBaseTicks: number;
  doorPerPassengerTicks: number;
  // Progression
  star2Pop: number;
  facilities: Record<FacilityKind, FacilityTuning>;
}

export type TuningPatch = Partial<Omit<Tuning, 'facilities'>> & {
  facilities?: Partial<Record<FacilityKind, Partial<FacilityTuning>>>;
};

/** One schema drives everything: defaults, validation bounds, hash order,
 *  and the admin panel's form. Order is FIXED — the state hash iterates it. */
export interface TuningFieldDef {
  key: keyof Omit<Tuning, 'facilities'>;
  group: string;
  label: string;
  min?: number;
  max?: number;
  integer?: boolean;
}

export const TUNING_FIELDS: readonly TuningFieldDef[] = [
  { key: 'startingCash', group: 'Economy', label: 'Starting funds (new game only)', min: 0 },
  { key: 'shaftCost', group: 'Economy', label: 'Lift cost', min: 0 },
  { key: 'shaftCostService', group: 'Economy', label: 'Crew lift cost', min: 0 },
  { key: 'shaftCostExpress', group: 'Economy', label: 'Through lift cost', min: 0 },
  { key: 'carCost', group: 'Economy', label: 'Extra cab cost', min: 0 },
  { key: 'stairCost', group: 'Economy', label: 'Ramp cost', min: 0 },
  { key: 'skyLobbyCost', group: 'Economy', label: 'Concourse cost', min: 0 },
  { key: 'demolishRefund', group: 'Economy', label: 'Refund share on removal', min: 0, max: 1 },
  { key: 'refundWindowTicks', group: 'Economy', label: 'Refund window (ticks)', min: 0, integer: true },
  { key: 'daysPerQuarter', group: 'Economy', label: 'Days per rent quarter', min: 1, integer: true },
  { key: 'vacantUpkeepPerQuarter', group: 'Economy', label: 'Vacant module upkeep per quarter', min: 0 },
  { key: 'maxStandardSpan', group: 'Lifts', label: 'Longest lift (decks)', min: 1, integer: true },
  { key: 'maxServiceSpan', group: 'Lifts', label: 'Longest crew lift (decks)', min: 1, integer: true },
  { key: 'minShaftSpacing', group: 'Lifts', label: 'Gap between lifts (tiles)', min: 1, integer: true },
  { key: 'maxShaftsPerZone', group: 'Lifts', label: 'Most lifts between halls', min: 1, integer: true },
  { key: 'maxExpressShafts', group: 'Lifts', label: 'Most through lifts', min: 0, integer: true },
  { key: 'skyLobbyInterval', group: 'Lifts', label: 'Concourse every N decks', min: 2, integer: true },
  { key: 'walkSpeed', group: 'People & patience', label: 'Walk speed (tiles/tick)', min: 0.05 },
  { key: 'stressPerWaitTick', group: 'People & patience', label: 'Patience lost per tick waiting', min: 0 },
  { key: 'stressRecoveryPerTick', group: 'People & patience', label: 'Patience regained per tick', min: 0 },
  { key: 'stressPerStairFlight', group: 'People & patience', label: 'Patience lost per ramp', min: 0 },
  { key: 'eatInProb', group: 'People & patience', label: 'Share of lunches eaten in-tower', min: 0, max: 1 },
  { key: 'residentEveningOutProb', group: 'People & patience', label: 'Resident evening outing chance', min: 0, max: 1 },
  { key: 'guestDineProb', group: 'People & patience', label: 'Guest dine-in chance', min: 0, max: 1 },
  { key: 'noiseRadiusTiles', group: 'Noise', label: 'Noise radius (tiles gap)', min: 0 },
  { key: 'noiseStressPerTick', group: 'Noise', label: 'Patience lost to noise per tick', min: 0 },
  { key: 'noiseActiveFromHour', group: 'Noise', label: 'Noise starts (hour)', min: 0, max: 24 },
  { key: 'noiseActiveToHour', group: 'Noise', label: 'Noise ends (hour)', min: 0, max: 24 },
  { key: 'satInitial', group: 'Satisfaction', label: 'Initial satisfaction', min: 0, max: 100 },
  { key: 'satDailyAlpha', group: 'Satisfaction', label: 'Nightly satisfaction pull (0–1)', min: 0, max: 1 },
  { key: 'satLeaveBelow', group: 'Satisfaction', label: 'Tenants leave below', min: 0, max: 100 },
  { key: 'satLeaveQuarters', group: 'Satisfaction', label: 'Bad quarters before leaving', min: 1, integer: true },
  { key: 'reletDays', group: 'Satisfaction', label: 'Days vacant before re-let', min: 0 },
  { key: 'hotelOccupancy', group: 'Guest berths', label: 'Nightly booking chance (0–1)', min: 0, max: 1 },
  { key: 'cleanDurationTicks', group: 'Guest berths', label: 'Berth clean time (ticks)', min: 1, integer: true },
  { key: 'stairClimbTicks', group: 'Routes & ramps', label: 'Ramp time (ticks)', min: 1, integer: true },
  { key: 'estElevatorWaitBase', group: 'Routes & ramps', label: 'Expected lift wait (ticks)', min: 0 },
  { key: 'estElevatorWaitPerQueued', group: 'Routes & ramps', label: 'Est. wait per queued person', min: 0 },
  { key: 'estRemainingFloor', group: 'Routes & ramps', label: 'Expected cost per deck left', min: 0 },
  { key: 'elevatorSpeed', group: 'Lifts', label: 'Lift speed (decks/tick)', min: 0.01 },
  { key: 'elevatorCapacity', group: 'Lifts', label: 'Cab capacity', min: 1, integer: true },
  { key: 'expressSpeedMultiplier', group: 'Lifts', label: 'Through lift speed ×', min: 1 },
  { key: 'expressCapacityMultiplier', group: 'Lifts', label: 'Through lift capacity ×', min: 1 },
  { key: 'doorBaseTicks', group: 'Lifts', label: 'Door open/close overhead (ticks)', min: 1, integer: true },
  { key: 'doorPerPassengerTicks', group: 'Lifts', label: 'Door ticks per passenger', min: 0 },
  { key: 'star2Pop', group: 'Progression', label: 'People needed for guest berths', min: 1, integer: true },
] as const;

export interface FacilityFieldDef {
  key: keyof FacilityTuning;
  label: string;
  min?: number;
  integer?: boolean;
}

export const FACILITY_TUNING_FIELDS: readonly FacilityFieldDef[] = [
  { key: 'cost', label: 'cost', min: 0 },
  { key: 'rentPerQuarter', label: 'rent' }, // negative = staff cost
  { key: 'salePrice', label: 'sale', min: 0 },
  { key: 'spendPerVisit', label: 'per visit', min: 0 },
  { key: 'nightlyRate', label: 'per night', min: 0 },
  { key: 'noise', label: 'noise', min: 0 },
  { key: 'workers', label: 'people', min: 0, integer: true },
] as const;

/** Fixed kind order for hashing and the panel (matches catalog declaration). */
export const FACILITY_KINDS = Object.keys(CATALOG) as FacilityKind[];

export function defaultTuning(): Tuning {
  const facilities = {} as Record<FacilityKind, FacilityTuning>;
  for (const kind of FACILITY_KINDS) {
    const def = CATALOG[kind];
    facilities[kind] = {
      cost: def.cost,
      rentPerQuarter: def.rentPerQuarter,
      salePrice: def.salePrice,
      spendPerVisit: def.spendPerVisit,
      nightlyRate: def.nightlyRate,
      noise: def.noise,
      workers: def.workers,
    };
  }
  return {
    startingCash: STARTING_CASH,
    shaftCost: SHAFT_COST,
    shaftCostService: SHAFT_COST_SERVICE,
    shaftCostExpress: SHAFT_COST_EXPRESS,
    carCost: CAR_COST,
    stairCost: STAIR_COST,
    skyLobbyCost: SKY_LOBBY_COST,
    demolishRefund: DEMOLISH_REFUND,
    refundWindowTicks: REFUND_WINDOW_TICKS,
    daysPerQuarter: DAYS_PER_QUARTER,
    vacantUpkeepPerQuarter: VACANT_UPKEEP_PER_QUARTER,
    maxStandardSpan: MAX_STANDARD_SPAN,
    maxServiceSpan: MAX_SERVICE_SPAN,
    minShaftSpacing: MIN_SHAFT_SPACING,
    maxShaftsPerZone: MAX_SHAFTS_PER_ZONE,
    maxExpressShafts: MAX_EXPRESS_SHAFTS,
    skyLobbyInterval: SKY_LOBBY_INTERVAL,
    walkSpeed: WALK_SPEED,
    stressPerWaitTick: STRESS_PER_WAIT_TICK,
    stressRecoveryPerTick: STRESS_RECOVERY_PER_TICK,
    stressPerStairFlight: STRESS_PER_STAIR_FLIGHT,
    eatInProb: EAT_IN_PROB,
    residentEveningOutProb: RESIDENT_EVENING_OUT_PROB,
    guestDineProb: GUEST_DINE_PROB,
    noiseRadiusTiles: NOISE_RADIUS_TILES,
    noiseStressPerTick: NOISE_STRESS_PER_TICK,
    noiseActiveFromHour: NOISE_ACTIVE_FROM_HOUR,
    noiseActiveToHour: NOISE_ACTIVE_TO_HOUR,
    satInitial: SAT_INITIAL,
    satDailyAlpha: SAT_DAILY_ALPHA,
    satLeaveBelow: SAT_LEAVE_BELOW,
    satLeaveQuarters: SAT_LEAVE_QUARTERS,
    reletDays: RELET_DAYS,
    hotelOccupancy: HOTEL_OCCUPANCY,
    cleanDurationTicks: CLEAN_DURATION_TICKS,
    stairClimbTicks: STAIR_CLIMB_TICKS,
    estElevatorWaitBase: EST_ELEVATOR_WAIT_BASE,
    estElevatorWaitPerQueued: EST_ELEVATOR_WAIT_PER_QUEUED,
    estRemainingFloor: EST_REMAINING_FLOOR,
    elevatorSpeed: ELEVATOR_SPEED,
    elevatorCapacity: ELEVATOR_CAPACITY,
    expressSpeedMultiplier: EXPRESS_SPEED_MULTIPLIER,
    expressCapacityMultiplier: EXPRESS_CAPACITY_MULTIPLIER,
    doorBaseTicks: DOOR_BASE_TICKS,
    doorPerPassengerTicks: DOOR_PER_PASSENGER_TICKS,
    star2Pop: STAR2_POP,
    facilities,
  };
}

function fieldOk(value: unknown, def: { min?: number; max?: number; integer?: boolean }): boolean {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (def.min !== undefined && value < def.min) return false;
  if (def.max !== undefined && value > def.max) return false;
  if (def.integer && !Number.isInteger(value)) return false;
  return true;
}

/** Validate a patch strictly: only known keys, only in-bounds finite numbers.
 *  Returns null when valid, else a human-readable reason (for the admin UI). */
export function validateTuningPatch(patch: TuningPatch): string | null {
  if (typeof patch !== 'object' || patch === null) return 'patch must be an object';
  const scalarDefs = new Map(TUNING_FIELDS.map((d) => [d.key as string, d]));
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'facilities') continue;
    const def = scalarDefs.get(key);
    if (!def) return `unknown tuning key: ${key}`;
    if (!fieldOk(value, def)) return `invalid value for ${key}: ${String(value)}`;
  }
  if (patch.facilities !== undefined) {
    if (typeof patch.facilities !== 'object' || patch.facilities === null) return 'facilities must be an object';
    const facDefs = new Map(FACILITY_TUNING_FIELDS.map((d) => [d.key as string, d]));
    for (const [kind, fields] of Object.entries(patch.facilities)) {
      if (!(kind in CATALOG)) return `unknown facility kind: ${kind}`;
      if (typeof fields !== 'object' || fields === null) return `facility patch for ${kind} must be an object`;
      for (const [fkey, fvalue] of Object.entries(fields)) {
        const def = facDefs.get(fkey);
        if (!def) return `unknown facility tuning key: ${kind}.${fkey}`;
        if (!fieldOk(fvalue, def)) return `invalid value for ${kind}.${fkey}: ${String(fvalue)}`;
      }
    }
  }
  return null;
}

/** Validate then merge a patch into a tuning object in place.
 *  All-or-nothing: an invalid patch changes nothing and returns false. */
export function applyTuningPatch(tuning: Tuning, patch: TuningPatch): boolean {
  if (validateTuningPatch(patch) !== null) return false;
  for (const def of TUNING_FIELDS) {
    const v = patch[def.key];
    if (v !== undefined) tuning[def.key] = v;
  }
  if (patch.facilities) {
    for (const kind of FACILITY_KINDS) {
      const fields = patch.facilities[kind];
      if (!fields) continue;
      for (const def of FACILITY_TUNING_FIELDS) {
        const v = fields[def.key];
        if (v !== undefined) tuning.facilities[kind][def.key] = v;
      }
    }
  }
  return true;
}

/** The subset of `tuning` that differs from defaults — what the admin panel
 *  persists as new-game overrides (survives future default changes). */
export function diffFromDefaults(tuning: Tuning): TuningPatch {
  const base = defaultTuning();
  const patch: TuningPatch = {};
  for (const def of TUNING_FIELDS) {
    if (tuning[def.key] !== base[def.key]) patch[def.key] = tuning[def.key];
  }
  for (const kind of FACILITY_KINDS) {
    for (const def of FACILITY_TUNING_FIELDS) {
      if (tuning.facilities[kind][def.key] !== base.facilities[kind][def.key]) {
        patch.facilities ??= {};
        (patch.facilities[kind] ??= {})[def.key] = tuning.facilities[kind][def.key];
      }
    }
  }
  return patch;
}
