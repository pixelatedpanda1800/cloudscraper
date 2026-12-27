import { applyAction } from './actions';
import type { Action } from './actions';
import { CATALOG } from './catalog';
import { buildScenario } from './tower';
import type { TuningPatch } from './tuning';
import type { FacilityKind, SimState } from './types';

/** Starting towers. Interim until the empty pier of roadmap step 4. */
export type ScenarioName = 'pier' | 'stress';

/** Pace for a view where one deck is 48 pixels and people are 20 tall: walking
 *  reads as walking and a lift can be followed by eye. The engine's own
 *  defaults (constants.ts) are far faster and stay as they are for the tests.
 *  Routing estimates follow, so people judge ramps against lifts correctly. */
export const VISIBLE_PACE: TuningPatch = {
  walkSpeed: 0.4, // tiles per tick = 1 bay a second
  elevatorSpeed: 0.15, // 3 decks a second
  stairClimbTicks: 40, // 2 seconds a flight
  estElevatorWaitBase: 80,
  estRemainingFloor: 60,
};

const PIER_SEED = 20261227;
/** Tiles: four bays of modules, a one-bay spine, four bays of modules. */
export const PIER = { left: 144, spine: 176, right: 184, end: 216 } as const;

/** Decks above the ground, bottom to top: modules left of the spine, then right.
 *  Work 9 tiles, lofts and counters 16, so each side of 32 tiles stays full. */
const PIER_DECKS: [FacilityKind[], FacilityKind[]][] = [
  [['fastfood', 'office'], ['office', 'office', 'office']],
  [['office', 'office', 'office'], ['office', 'office', 'office']],
  [['office', 'office', 'office'], ['condo', 'condo']],
  [['condo', 'office'], ['office', 'office', 'office']],
  [['office', 'office', 'office'], ['office', 'fastfood']],
  [['office', 'office', 'office'], ['office', 'office', 'office']],
  [['condo', 'condo'], ['office', 'office', 'office']],
];

/** Pier Nine with eight decks and about 200 people. Every piece is placed with
 *  the player's own actions, so the start obeys the same rules as play. */
function buildPier(tuning?: TuningPatch): SimState {
  const state = buildScenario({
    seed: PIER_SEED,
    officeFloors: 20,
    shafts: 0,
    carsPerShaft: 1,
    officesPerFloor: 0,
    tuning: { ...VISIBLE_PACE, ...tuning },
  });
  const cash = state.cash;
  state.cash = Number.MAX_SAFE_INTEGER; // the starting tower is a gift
  const place = (action: Action): void => {
    if (!applyAction(state, action)) throw new Error(`pier scenario: refused ${JSON.stringify(action)}`);
  };
  for (const x of [PIER.spine, PIER.spine + 5]) place({ type: 'placeShaft', shaftType: 'standard', x, floor: 0 });
  for (const shaft of state.shafts) place({ type: 'addCar', shaftId: shaft.id });
  PIER_DECKS.forEach((sides, i) => {
    sides.forEach((kinds, side) => {
      let x: number = side === 0 ? PIER.left : PIER.right;
      for (const kind of kinds) {
        place({ type: 'placeFacility', kind, floor: i + 1, x });
        x += CATALOG[kind].width;
      }
    });
  });
  // Scenario-built pieces were never paid for, so removing them refunds nothing.
  for (const f of state.facilities) f.cost = 0;
  for (const s of state.shafts) s.cost = 0;
  state.cash = cash;
  return state;
}

export function newGame(name: ScenarioName, tuning?: TuningPatch): SimState {
  if (name === 'pier') return buildPier(tuning);
  // 1,080 people on 21 decks: the heavy test for the simulation and the view.
  return buildScenario({
    seed: 20260706,
    officeFloors: 20,
    shafts: 6,
    carsPerShaft: 3,
    officesPerFloor: 9,
    tuning: { ...VISIBLE_PACE, ...tuning },
  });
}
