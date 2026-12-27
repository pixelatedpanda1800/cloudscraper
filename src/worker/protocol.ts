import type { Action } from '../sim/actions';
import type { SumpWeather } from '../sim/clock';
import type { ScenarioName } from '../sim/scenarios';
import type { Tuning, TuningPatch } from '../sim/tuning';
import type { Behaviour, Clause, ModuleKind } from '../sim/types';
import type { TallyView } from '../names';

/** Messages between the page and the simulation worker. The page never holds
 *  the simulation state: it sends actions and draws what comes back. */

export interface Selection { type: 'agent' | 'module' | 'ramp' | 'spine' | 'line'; id: number }

export type ToSim =
  | { type: 'new'; scenario: ScenarioName; seed: number; intensity: number; slot: string; tuning?: TuningPatch }
  | { type: 'load'; slot: string }
  | { type: 'save' }
  | { type: 'action'; requestId: number; action: Action }
  | { type: 'speed'; speed: number }
  | { type: 'pause'; paused: boolean }
  | { type: 'select'; selection: Selection | null }
  /** Hidden tabs save and stand still, so leaving the game open earns nothing. */
  | { type: 'hidden'; hidden: boolean };

export type FromSim =
  | { type: 'structure'; structure: Structure }
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'inspect'; view: InspectorView | null }
  | { type: 'result'; requestId: number; refused: string | null }
  | { type: 'tally'; tally: TallyView }
  | { type: 'news'; items: NewsView[] }
  | { type: 'loaded'; ok: boolean }
  | { type: 'saved'; ok: boolean };

/** Everything that changes only through an action, a new game or a load. */
export interface Structure {
  rev: number;
  floors: number;
  spines: { id: number; bay: number; top: number }[];
  plates: number[];
  modules: { id: number; kind: ModuleKind; floor: number; x: number; width: number }[];
  ramps: { id: number; floor: number; x: number }[];
  lines: { id: number; spine: number; track: number; low: number; high: number; stops: number[]; behaviour: Behaviour; cabs: number }[];
  tuning: Tuning;
}

/** What a person is doing, as drawn. */
export const POSE = { offsite: 0, walking: 1, queuing: 2, riding: 3, climbing: 4, settled: 5, stranded: 6, sitting: 7 } as const;
/** Numbers per person: x (bays), y (floors, fractional on ramps), pose, patience,
 *  ref (index into cars when riding, into Structure.lines when queuing), slot
 *  (place in the cab or line; negative = waiting to go down, from -1),
 *  community, kind (0 person, 1 crate, 2 named or regular). */
export const AGENT_STRIDE = 8;
/** Numbers per cab: line index, floor (fractional), people aboard, doors open. */
export const CAR_STRIDE = 4;
/** Numbers per module, in Structure.modules order: flags, people inside, level
 *  (condition for most, Parts fitted for the Lidbreaker), average patience of
 *  the household (NO_MOOD when nobody lives there). */
export const ROOM_STRIDE = 4, NO_MOOD = 255;
export const ROOM_VACANT = 1, ROOM_DARK = 2, ROOM_HEAT = 4, ROOM_NOISE = 8, ROOM_GLOW = 16, ROOM_LEAK = 32, ROOM_CUT_OFF = 64, ROOM_OPEN = 128;

export interface LineStats { id: number; spent: number; returned: number; boarded: number; waitSec: number; waiting: number; byHour: number[] }
export interface PromiseView { id: number; community: number; text: string; voice: string; due: string; accepted: boolean; status: string }
export interface JourneyView { agent: number; who: string; text: string; path: number[] }
export interface Test { passed: boolean; streak: number; need: number; now: string; goal: string; share: number }
export interface Hud {
  day: number;
  turnDay: number;
  hour: number;
  cash: number;
  people: number;
  parts: number;
  reserve: number;
  waitSec: number;
  waiting: number;
  power: { demand: number; own: number; bought: number; short: number; stored: number; capacity: number; plan: 'work' | 'homes' | 'pay'; turbines: number };
  trust: number[];
  tests: [Test, Test, Test];
  stage: 'building' | 'signed' | 'through';
  clause: Clause;
  canSign: boolean;
  crown: { parts: number; need: number } | null;
  sinceThrough: number; // seconds, -1 before
  promises: PromiseView[];
  worst: JourneyView[];
  lines: LineStats[];
  water: { high: boolean; plan: 'shutter' | 'run'; days: number };
  weather: SumpWeather;
  forecast: { day: number; weather: SumpWeather; turn: number }[];
  party: { floor: number } | null;
  sitin: { floor: number; community: number; why: string } | null;
  seized: { floor: number; price: number } | null;
  advance: number;
  guide: { key: string; text: string; hint: string } | null;
  undo: boolean;
}
export interface Snapshot {
  rev: number; // matches the Structure it was taken with
  tick: number;
  agents: Float32Array;
  cars: Float32Array;
  rooms: Uint8Array;
  hud: Hud;
  /** Way ahead for the selected person: [x in bays, floor] points. */
  route: [number, number][];
}
export interface NewsView { id: number; who: string; text: string; tone: 'good' | 'bad' | 'plain'; to: Selection | null }
export interface InspectorView {
  title: string;
  note: string; // what is wrong, or that nothing is
  bad: boolean;
  rows: [string, string][];
  links: { label: string; to: Selection }[];
  buttons: { label: string; action: Action; disabled: boolean }[];
}
