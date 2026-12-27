import type { Action, Tuning, TuningPatch } from '../sim/sim';
import type { ScenarioName } from '../sim/scenarios';
import type { FacilityKind, ShaftType } from '../sim/types';

/** Messages between the page and the simulation worker. The page never holds
 *  the simulation state: it sends actions and draws what comes back. */

export interface Selection {
  type: 'agent' | 'shaft' | 'facility' | 'stair';
  id: number;
}

export type ToSim =
  | { type: 'new'; scenario: ScenarioName; tuning?: TuningPatch }
  | { type: 'load'; slots: string[] }
  | { type: 'save'; slot: string }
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
  | { type: 'result'; requestId: number; ok: boolean }
  | { type: 'note'; text: string };

/** Everything that changes only through an action, a new game or a load. */
export interface Structure {
  rev: number;
  floors: number;
  facilities: { id: number; kind: FacilityKind; floor: number; x: number; width: number }[];
  shafts: { id: number; x: number; low: number; high: number; type: ShaftType }[];
  stairs: { id: number; floorLow: number; x: number }[];
  tuning: Tuning;
}

/** What a person is doing, as drawn. */
export const POSE = { offsite: 0, walking: 1, queuing: 2, riding: 3, climbing: 4, settled: 5, stranded: 6 } as const;

/** Numbers per person in Snapshot.agents:
 *  x (tiles), y (decks, fractional on ramps), pose, stress 0-100,
 *  ref (index into Snapshot.cars when riding, index into Structure.shafts when
 *  queuing), slot (place in the cab or in the line; negative = waiting to go
 *  down, counted from -1), role (AGENT_ROLES index). */
export const AGENT_STRIDE = 7;
/** Numbers per cab: shaft index, deck (fractional), riders, doors open. */
export const CAR_STRIDE = 4;
/** Numbers per module, in Structure.facilities order: flags, people inside. */
export const ROOM_STRIDE = 2;
export const ROOM_VACANT = 1;
export const ROOM_DIRTY = 2;
export const ROOM_NOISY = 4;

export interface Hud {
  day: number;
  hour: number; // fractional
  workday: boolean;
  cash: number;
  star: number;
  pop: number;
  inTower: number;
  queuing: number;
  riding: number;
  avgWaitSec: number;
  longestLine: number;
}

export interface Snapshot {
  rev: number; // matches the Structure it was taken with
  tick: number;
  agents: Float32Array;
  cars: Float32Array;
  rooms: Uint8Array;
  hud: Hud;
  /** Way ahead for the selected person: [x in tiles, deck] points. */
  route: [number, number][];
}

export interface InspectorView {
  title: string;
  rows: [string, string][];
  links: { label: string; to: Selection }[];
  buttons: { label: string; action: Action; disabled: boolean }[];
}
