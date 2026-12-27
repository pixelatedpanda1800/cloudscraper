import type { RngState } from './rng';
import type { Tuning } from './tuning';

/** Everything here is plain JSON: no classes, no functions. It is what gets
 *  saved, replayed and, later, checked by the server (GDD §12). */

export type ModuleKind =
  | 'hall' | 'loft' | 'workshop' | 'stall' | 'fabricator' | 'noodle' | 'bathhouse'
  | 'tap' | 'turbine' | 'battery' | 'concourse' | 'crown';

/** The five communities of GDD §5.2. Only the first two live under the Lid. */
export const TIDEFOLK = 0;
export const SHIFTWORKS = 1;
export const SUMP_COMMUNITIES = 2;

export interface Spine {
  id: number;
  bay: number;
  top: number; // highest floor it reaches
  /** Load climbing right now. Above the draw limit, every cab here slows. */
  draw: number;
  /** A loaded cab climbed / came down here in the last tick. */
  climbing: boolean;
  falling: boolean;
}

/** How one module spoils (or warms) another: the strength and the module to blame. */
export interface Spill { heat: number; heatFrom: number; noise: number; noiseFrom: number; glow: number; glowFrom: number; leak: number; leakFrom: number }

export interface Module {
  id: number;
  kind: ModuleKind;
  floor: number;
  x: number; // leftmost bay
  cost: number; // what was paid
  builtTick: number;
  condition: number; // 100 = new
  dark: boolean; // no power right now
  darkTicks: number; // today
  open: boolean; // venues and stalls: enough crew inside
  /** Goes dark first when charge runs short. */
  shedFirst: boolean;
  bell: -1 | 0 | 1; // shift bell, in steps
  workTicks: number; // crew time today
  guests: number; // seats taken
  visits: number; // today
  turnedAway: number; // today
  takings: number; // glim today from visits
  making: number; // progress on the next crate of Parts, 0-1
  parts: number; // crown only: Parts fitted
  /** Homes: when the next household steps off a boat; -1 when lived in. */
  arrivesAt: number;
  unhappyDawns: number;
  /** What it paid at the last dawn, and why it was not the full amount. */
  lastPaid: number;
  lastWhy: PayReason;
  spill: Spill;
}
export type PayReason = 'full' | 'new' | 'empty' | 'dark' | 'unreachable' | 'crew' | 'worn' | 'seized';

export interface Ramp { id: number; floor: number; x: number; cost: number; builtTick: number } // joins floor and floor + 1

export type Behaviour = 'sweep' | 'shuttle' | 'freight' | 'balance';
export interface Cab {
  pos: number; // floor, fractional. May overrun the ends while waiting out of the way
  door: number; // ticks until the doors close
  hold: number; // ticks spent waiting for a full load or a balancing cab
  load: number[]; // agent ids
}
export interface Line {
  id: number;
  spine: number;
  track: number;
  low: number;
  high: number;
  stops: number[]; // floors, ascending
  behaviour: Behaviour;
  dir: -1 | 1; // cabs on one track cannot pass, so they climb and fall together
  cabs: Cab[]; // lowest first
  up: number[][]; // people waiting to climb, by floor
  down: number[][];
  spent: number; // charge today
  returned: number;
  boarded: number; // today
  waited: number; // ticks, today
  waitByHour: number[]; // ticks, today, by hour since dawn
  boardedByHour: number[];
  cost: number;
  builtTick: number;
}

export type Activity = 'away' | 'walk' | 'queue' | 'ride' | 'ramp' | 'stay';
export type Goal = 'none' | 'home' | 'work' | 'meal' | 'bath' | 'city' | 'leave' | 'sitin' | 'deliver';
export type Via = 'none' | 'line' | 'ramp';

/** Why patience was lost. Index into Agent.lost. */
export const CAUSES = ['wait', 'stranded', 'crowd', 'late', 'hungry', 'heat', 'noise', 'glow', 'leak', 'dark', 'wading', 'smog', 'promise'] as const;
export type Cause = (typeof CAUSES)[number];

/** A person, or a crate of Parts on its trolley: both walk, queue and ride. */
export interface Agent {
  id: number;
  gone: boolean; // slot is free
  crate: boolean;
  home: number; // module id, -1 = lives in the city
  work: number; // module id, -1 = works in the city
  shift: number;
  community: number;
  cast: number; // named character, -1 for everyone else
  since: number; // day they arrived
  regular: boolean;
  act: Activity;
  goal: Goal;
  place: number; // module the goal is about, -1 = none
  floor: number;
  x: number;
  tx: number;
  dest: number; // floor
  via: Via;
  viaId: number;
  toFloor: number; // where this leg ends
  ramp: number; // ticks left on a ramp
  wait: number; // ticks in the present queue
  until: number; // tick a meal, bath or wait for a seat ends
  seated: boolean;
  shun: number; // venue that turned them away last time
  startAt: number; // next or present shift
  endAt: number;
  clocked: boolean; // reached work this shift
  mealAt: number;
  ate: boolean;
  bathAt: number; // -1 = not today
  tripStart: number;
  tripFrom: number;
  tripWait: number;
  tripLine: number; // line of the longest wait
  path: number[]; // floors changed at
  patience: number;
  lost: number[]; // today, by cause
  blame: number[]; // module or line id, by cause
  blameFloor: number[];
}

export type PromiseKind = 'meal' | 'bath' | 'wait' | 'quiet' | 'jobs' | 'light' | 'homes' | 'mend';
/** Named to stay clear of the language's own Promise. */
export interface Pledge {
  id: number;
  kind: PromiseKind;
  community: number;
  floor: number;
  n: number;
  due: number; // day, judged at its dawn
  accepted: boolean;
  /** Promises about a stretch of time count the clean days so far. */
  progress: number;
}

/** One journey for the "worst journeys" list. */
export interface Journey { agent: number; from: number; to: number; ticks: number; wait: number; line: number; path: number[]; tick: number }

export interface DayRecord {
  day: number;
  income: number;
  rent: number;
  work: number;
  visits: number;
  goods: number;
  gridBill: number;
  own: number; // charge used that the tower made itself
  bought: number;
  good: number; // good trips
  trips: number;
  waited: number;
  boarded: number;
  patience: number; // average
  trust: number[];
  missedMeals: number;
  dark: number; // module-ticks without power
  people: number;
}

export type NewsKind =
  | 'arrived' | 'left' | 'brownout' | 'lit' | 'highwater' | 'receded' | 'kept' | 'broken' | 'offer' | 'worn' | 'full'
  | 'sitin' | 'seized' | 'repaid' | 'test' | 'signed' | 'crown' | 'through' | 'party' | 'regular' | 'dim';
export interface News { id: number; tick: number; kind: NewsKind; a: number; b: number; text: string }

export type Clause = 'none' | 'openPier' | 'ownBoats';
export interface Charter {
  /** Running streaks and passed tests: power, flow, trust. */
  streak: number[];
  passed: boolean[];
  clause: Clause;
  /** building: tests under way. signed: raise the crown. through: the Lid is broken. */
  stage: 'building' | 'signed' | 'through';
  throughTick: number;
}

export interface Undo { type: 'module' | 'ramp' | 'line' | 'cab' | 'plate' | 'spine'; id: number; a: number; b: number; cost: number; tick: number }

export interface SimState {
  tick: number;
  seed: number;
  rng: RngState;
  intensity: number; // 0 gentle, 1 standard, 2 wild
  cash: number;
  nextId: number;
  tuning: Tuning;
  spines: Spine[];
  plates: number[]; // per floor, one bit per bay. Floor 0 is all pier.
  modules: Module[];
  ramps: Ramp[];
  lines: Line[];
  agents: Agent[];
  undo: Undo[];
  /** Counts structural changes, so derived routes know when to rebuild. */
  layout: number;
  power: {
    stored: number;
    lift: number; // net charge lifts used since the last step
    demand: number; // rates per day, for the dial
    own: number;
    bought: number;
    short: number;
    brownout: boolean;
    plan: 'work' | 'homes' | 'pay';
  };
  parts: number; // in the pier hall
  reserve: number; // keep this many before selling
  trust: number[];
  promises: Pledge[];
  water: { plan: 'shutter' | 'run'; high: boolean };
  sitin: { community: number; floor: number; cause: number } | null;
  party: { floor: number; answer: 'ask' | 'fund' | 'quiet' } | null;
  advance: number; // glim still owed to Meridian Grid
  seized: { floor: number; price: number } | null;
  charter: Charter;
  today: DayRecord;
  history: DayRecord[];
  worst: Journey[]; // today, longest first
  news: News[];
}
