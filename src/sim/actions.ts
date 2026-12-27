import { clearLeg, departTenants, spawnTenants } from './agents';
import { CATALOG } from './catalog';
import { LOT_WIDTH, MAX_CARS_PER_SHAFT, STAIR_WIDTH } from './constants';
import { updateStar } from './economy';
import { invalidateFacilityIndex, isLobbyFloor, nextLobbyAbove, zoneBottom } from './tower';
import { applyTuningPatch } from './tuning';
import type { TuningPatch } from './tuning';
import type { ElevatorCar, ElevatorShaft, Facility, ShaftType, SimState } from './types';

/** A shaft renders ~3 tiles wide at its x; placement/overlap use this. */
const SHAFT_TILE_WIDTH = 3;

/** Player actions. Applied between ticks; recorded with their tick so a save
 *  can be reconstructed as snapshot + action log (GDD §12). Every mutation of
 *  sim state that originates outside the tick loop MUST go through here.
 *  Actions that build charge state.cash and fail (return false) when the
 *  player can't afford them; demolition refunds 80% of what was paid if the
 *  thing was built within the last sim-day (GDD §9). Demolishing a sold home
 *  instead costs a rehousing payment equal to its sale price, and fails when
 *  the player can't afford it. Gameplay numbers come
 *  from state.tuning (tuning.ts) — setTuning is how they change, so replays
 *  see the same values at the same ticks. */

export type Action =
  | { type: 'addShaft'; service?: boolean } // auto-placed standard/service shaft (convenience)
  | { type: 'placeShaft'; shaftType: ShaftType; x: number; floor: number } // player-directed
  | { type: 'removeShaft'; shaftId: number }
  | { type: 'addCar'; shaftId: number }
  | { type: 'removeCar'; shaftId: number }
  | { type: 'placeFacility'; kind: Facility['kind']; floor: number; x: number }
  | { type: 'demolishFacility'; facilityId: number }
  | { type: 'placeStair'; floorLow: number; x: number }
  | { type: 'removeStair'; stairId: number }
  | { type: 'setTuning'; patch: TuningPatch };

export interface LoggedAction {
  tick: number;
  action: Action;
}

function newCar(pos: number): ElevatorCar {
  return { pos, state: 'idle', dir: 0, target: 0, doorTicks: 0, passengers: [] };
}

/** Dump a car's passengers into the tower at the car's current floor; their
 *  walking logic re-plans the rest of the trip next tick. */
function dumpPassengers(state: SimState, shaft: ElevatorShaft, car: ElevatorCar): void {
  const floor = Math.max(shaft.lowFloor, Math.min(shaft.highFloor, Math.round(car.pos)));
  for (const p of car.passengers) {
    const agent = state.agents[p.agentId];
    agent.activity = 'walking';
    agent.floor = floor;
    agent.x = shaft.x;
    agent.shaftId = -1;
    clearLeg(agent);
  }
  car.passengers = [];
}

/** Refund for demolishing something built within the refund window. */
function refundFor(state: SimState, builtTick: number, cost: number): number {
  return state.tick - builtTick <= state.tuning.refundWindowTicks
    ? Math.round(cost * state.tuning.demolishRefund)
    : 0;
}

/** Recompute stored noise for every sensitive unit (GDD §4 adjacency:
 *  emitters reach ±1 floor and noiseRadiusTiles of horizontal gap).
 *  O(n²) but only runs on place/demolish/setTuning, never in the tick loop. */
function recomputeNoise(state: SimState): void {
  for (const f of state.facilities) {
    if (!CATALOG[f.kind].noiseSensitive) {
      f.noise = 0;
      continue;
    }
    let n = 0;
    for (const e of state.facilities) {
      const emitted = state.tuning.facilities[e.kind].noise;
      if (emitted <= 0 || Math.abs(e.floor - f.floor) > 1) continue;
      const gap =
        e.x >= f.x + f.width ? e.x - (f.x + f.width) : f.x >= e.x + e.width ? f.x - (e.x + e.width) : 0;
      if (gap <= state.tuning.noiseRadiusTiles) n += emitted;
    }
    f.noise = n;
  }
}

/** Return queued agents to 'walking'; they immediately re-queue on a live shaft. */
function dumpQueues(state: SimState, shaft: ElevatorShaft): void {
  for (let f = shaft.lowFloor; f <= shaft.highFloor; f++) {
    for (const q of [shaft.queueUp[f], shaft.queueDown[f]]) {
      for (const agentId of q) {
        const agent = state.agents[agentId];
        agent.activity = 'walking';
        agent.shaftId = -1;
        clearLeg(agent);
      }
      q.length = 0;
    }
  }
}

function shaftCostOf(state: SimState, type: ShaftType): number {
  return type === 'express'
    ? state.tuning.shaftCostExpress
    : type === 'service'
      ? state.tuning.shaftCostService
      : state.tuning.shaftCost;
}

/** Compute a shaft's vertical span for a given type + anchor floor (GDD §7):
 *  express runs the full tower; standard/service serve one lobby-to-lobby zone,
 *  capped at the type's max span. */
function shaftSpanFor(state: SimState, type: ShaftType, anchorFloor: number): { low: number; high: number } {
  if (type === 'express') return { low: 0, high: state.floors - 1 };
  const maxSpan = type === 'service' ? state.tuning.maxServiceSpan : state.tuning.maxStandardSpan;
  const low = zoneBottom(state, anchorFloor);
  const nextLobby = nextLobbyAbove(state, low);
  const high = nextLobby !== null ? Math.min(nextLobby, low + maxSpan) : Math.min(state.floors - 1, low + maxSpan);
  return { low, high };
}

/** Place a shaft of `type` at tile `x`, anchored at `anchorFloor`, enforcing
 *  the GDD §7 rules: span/height cap (via shaftSpanFor), min horizontal
 *  spacing (proximity), per-zone density (standard/service) or tower-wide
 *  express count, no overlap with rooms/stairs, funds. Shared by the
 *  player-directed placeShaft action and the auto-placing addShaft. */
function placeShaftCore(state: SimState, type: ShaftType, x: number, anchorFloor: number): boolean {
  const t = state.tuning;
  if (!Number.isInteger(x) || x < 0 || x + SHAFT_TILE_WIDTH > LOT_WIDTH) return false;

  const { low, high } = shaftSpanFor(state, type, anchorFloor);
  if (high - low < 1) return false; // a shaft must connect at least two floors

  // Proximity: keep shaft centers at least minShaftSpacing tiles apart.
  for (const s of state.shafts) {
    if (Math.abs(s.x - x) < t.minShaftSpacing) return false;
  }

  // Count limits. Express is capped tower-wide; standard/service are capped
  // per lobby-to-lobby zone (both default high — the real limit is spacing +
  // cost + rentable space, per the guardrail).
  if (type === 'express') {
    if (state.shafts.filter((s) => s.type === 'express').length >= t.maxExpressShafts) return false;
  } else {
    const inZone = state.shafts.filter(
      (s) => s.type !== 'express' && zoneBottom(state, s.lowFloor) === low,
    ).length;
    if (inZone >= t.maxShaftsPerZone) return false;
  }

  // No overlap with rooms (they'd swallow the shaft) or stairs. Lobbies are
  // pierced by shafts, so they don't block.
  for (const f of state.facilities) {
    if (f.kind === 'lobby') continue;
    if (f.floor >= low && f.floor <= high && x < f.x + f.width && f.x < x + SHAFT_TILE_WIDTH) return false;
  }
  for (const st of state.stairs) {
    if (st.floorLow + 1 >= low && st.floorLow <= high && x < st.x + STAIR_WIDTH && st.x < x + SHAFT_TILE_WIDTH)
      return false;
  }

  const cost = shaftCostOf(state, type);
  if (state.cash < cost) return false;

  const id = state.shafts.length === 0 ? 0 : Math.max(...state.shafts.map((s) => s.id)) + 1;
  const queueUp: Record<number, number[]> = {};
  const queueDown: Record<number, number[]> = {};
  for (let f = low; f <= high; f++) {
    queueUp[f] = [];
    queueDown[f] = [];
  }
  state.cash -= cost;
  state.shafts.push({
    id,
    x,
    lowFloor: low,
    highFloor: high,
    cars: [newCar(low)],
    type,
    builtTick: state.tick,
    cost,
    boardedToday: 0,
    waitTicksToday: 0,
    queueUp,
    queueDown,
  });
  return true;
}

export function applyAction(state: SimState, action: Action): boolean {
  switch (action.type) {
    case 'addShaft': {
      // Convenience auto-placement (dev/test): standard or service, anchored
      // at the ground zone, dropped just right of the rightmost shaft.
      const x = state.shafts.length === 0 ? 30 : Math.max(...state.shafts.map((s) => s.x)) + 6;
      return placeShaftCore(state, action.service ? 'service' : 'standard', x, 0);
    }

    case 'placeShaft': {
      return placeShaftCore(state, action.shaftType, action.x, action.floor);
    }

    case 'removeShaft': {
      const idx = state.shafts.findIndex((s) => s.id === action.shaftId);
      if (idx < 0 || state.shafts.length <= 1) return false; // keep at least one shaft
      const shaft = state.shafts[idx];
      for (const car of shaft.cars) dumpPassengers(state, shaft, car);
      dumpQueues(state, shaft);
      state.cash += refundFor(state, shaft.builtTick, shaft.cost);
      state.shafts.splice(idx, 1);
      return true;
    }

    case 'addCar': {
      const shaft = state.shafts.find((s) => s.id === action.shaftId);
      if (!shaft || shaft.cars.length >= MAX_CARS_PER_SHAFT) return false;
      if (state.cash < state.tuning.carCost) return false;
      state.cash -= state.tuning.carCost;
      shaft.cars.push(newCar(shaft.lowFloor));
      return true;
    }

    case 'removeCar': {
      const shaft = state.shafts.find((s) => s.id === action.shaftId);
      if (!shaft || shaft.cars.length <= 1) return false;
      // Prefer removing an empty idle car; else the lightest-loaded one.
      let idx = shaft.cars.findIndex((c) => c.state === 'idle' && c.passengers.length === 0);
      if (idx < 0) {
        idx = 0;
        for (let i = 1; i < shaft.cars.length; i++) {
          if (shaft.cars[i].passengers.length < shaft.cars[idx].passengers.length) idx = i;
        }
      }
      dumpPassengers(state, shaft, shaft.cars[idx]);
      // No refund: cars aren't individually cost-tracked. Revisit with the
      // M1 transit rework if it turns out players use cars as a piggy bank.
      shaft.cars.splice(idx, 1);
      return true;
    }

    case 'placeFacility': {
      if (action.kind === 'lobby') {
        // Sky lobby (GDD §7): a full-width transfer floor on an eligible
        // interval floor, clear of other facilities. Creates a new elevator
        // zone and an express stop.
        const { floor } = action;
        if (floor <= 0 || floor >= state.floors) return false;
        if (floor % state.tuning.skyLobbyInterval !== 0) return false;
        if (isLobbyFloor(state, floor)) return false;
        if (state.facilities.some((f) => f.floor === floor)) return false; // full width needs a clear floor
        if (state.cash < state.tuning.skyLobbyCost) return false;
        state.cash -= state.tuning.skyLobbyCost;
        const id = state.facilities.reduce((m, f) => Math.max(m, f.id), -1) + 1;
        state.facilities.push({
          id,
          kind: 'lobby',
          floor,
          x: 0,
          width: LOT_WIDTH,
          builtTick: state.tick,
          cost: state.tuning.skyLobbyCost,
          sold: false,
          soldFor: 0,
          noise: 0,
          satisfaction: state.tuning.satInitial,
          lowSatQuarters: 0,
          vacant: false,
          vacantSinceTick: 0,
          dirty: false,
          assignedTo: -1,
        });
        invalidateFacilityIndex(state);
        return true;
      }
      const def = CATALOG[action.kind];
      const cost = state.tuning.facilities[action.kind].cost;
      if (!def.buildable) return false;
      if (def.minStar > state.star) return false; // not unlocked yet (GDD §6)
      if (state.cash < cost) return false;
      const { floor, x } = action;
      if (floor < def.minFloor || floor >= state.floors) return false;
      if (!Number.isInteger(x) || x < 0 || x + def.width > LOT_WIDTH) return false;
      for (const f of state.facilities) {
        if (f.floor === floor && x < f.x + f.width && f.x < x + def.width) return false;
      }
      for (const s of state.shafts) {
        // Shafts render ~3 tiles wide at s.x; don't let rooms swallow them.
        if (floor >= s.lowFloor && floor <= s.highFloor && x < s.x + 3 && s.x < x + def.width)
          return false;
      }
      for (const st of state.stairs) {
        // A stair occupies its footprint on both floors it connects.
        if (
          (floor === st.floorLow || floor === st.floorLow + 1) &&
          x < st.x + STAIR_WIDTH &&
          st.x < x + def.width
        )
          return false;
      }
      state.cash -= cost;
      const id = state.facilities.reduce((m, f) => Math.max(m, f.id), -1) + 1;
      const facility: Facility = {
        id,
        kind: def.kind,
        floor,
        x,
        width: def.width,
        builtTick: state.tick,
        cost,
        sold: false,
        soldFor: 0,
        noise: 0,
        satisfaction: state.tuning.satInitial,
        lowSatQuarters: 0,
        vacant: false,
        vacantSinceTick: 0,
        dirty: false,
        assignedTo: -1,
      };
      state.facilities.push(facility);
      invalidateFacilityIndex(state);
      recomputeNoise(state);
      // Tenants move in immediately; their schedule fills in on the next tick,
      // so a mid-morning build staffs up right away.
      spawnTenants(state, facility);
      updateStar(state);
      return true;
    }

    case 'demolishFacility': {
      const idx = state.facilities.findIndex((f) => f.id === action.facilityId);
      if (idx < 0) return false;
      const fac = state.facilities[idx];
      if (fac.kind === 'lobby' && fac.floor === 0) return false; // the ground lobby is forever
      // (sky lobbies can be removed; shafts keep their span, express loses a stop)
      if (state.cash < fac.soldFor) return false; // can't afford to rehouse the owners
      state.cash += refundFor(state, fac.builtTick, fac.cost) - fac.soldFor;
      state.facilities.splice(idx, 1);
      invalidateFacilityIndex(state);
      recomputeNoise(state);
      departTenants(state, fac.id);
      return true;
    }

    case 'placeStair': {
      if (state.cash < state.tuning.stairCost) return false;
      const { floorLow, x } = action;
      if (floorLow < 0 || floorLow + 1 >= state.floors) return false;
      if (!Number.isInteger(x) || x < 0 || x + STAIR_WIDTH > LOT_WIDTH) return false;
      for (const f of state.facilities) {
        if (f.kind === 'lobby') continue; // the lobby spans the lot; stairs may pierce it
        if (
          (f.floor === floorLow || f.floor === floorLow + 1) &&
          x < f.x + f.width &&
          f.x < x + STAIR_WIDTH
        )
          return false;
      }
      for (const s of state.shafts) {
        if (s.lowFloor <= floorLow + 1 && s.highFloor >= floorLow && x < s.x + 3 && s.x < x + STAIR_WIDTH)
          return false;
      }
      for (const st of state.stairs) {
        if (
          Math.abs(st.floorLow - floorLow) <= 1 &&
          x < st.x + STAIR_WIDTH &&
          st.x < x + STAIR_WIDTH
        )
          return false;
      }
      state.cash -= state.tuning.stairCost;
      const id = state.stairs.length === 0 ? 0 : Math.max(...state.stairs.map((s) => s.id)) + 1;
      state.stairs.push({ id, floorLow, x, builtTick: state.tick, cost: state.tuning.stairCost });
      return true;
    }

    case 'removeStair': {
      const idx = state.stairs.findIndex((s) => s.id === action.stairId);
      if (idx < 0) return false;
      const stair = state.stairs[idx];
      // Anyone mid-flight steps off at the lower floor and re-plans.
      for (const agent of state.agents) {
        if (agent.activity === 'climbing' && agent.legVia === 'stair' && agent.legViaId === stair.id) {
          agent.floor = stair.floorLow;
          agent.x = stair.x;
          agent.activity = 'walking';
          clearLeg(agent);
        }
      }
      state.cash += refundFor(state, stair.builtTick, stair.cost);
      state.stairs.splice(idx, 1);
      return true;
    }

    case 'setTuning': {
      // All-or-nothing validated merge; an invalid patch changes nothing.
      if (!applyTuningPatch(state.tuning, action.patch)) return false;
      // Stored noise depends on emission levels and radius — refresh it so
      // the per-tick stress path keeps reading plain state.
      recomputeNoise(state);
      return true;
    }
  }
}
