import { clockOf, tickOfDay, ticksToSeconds } from '../sim/clock';
import { STAIR_WIDTH, TICKS_PER_HOUR } from '../sim/constants';
import { shaftById, stairById } from '../sim/tower';
import { AGENT_ROLES } from '../sim/types';
import type { Agent, SimState } from '../sim/types';
import {
  AGENT_STRIDE,
  CAR_STRIDE,
  POSE,
  ROOM_DIRTY,
  ROOM_NOISY,
  ROOM_STRIDE,
  ROOM_VACANT,
  type Hud,
  type Selection,
  type Snapshot,
  type Structure,
} from './protocol';

/** Read-only pictures of the simulation for the view. Nothing here may change
 *  the state: drawing a game must never alter how it plays. */

export function takeStructure(state: SimState, rev: number): Structure {
  return {
    rev,
    floors: state.floors,
    facilities: state.facilities.map(({ id, kind, floor, x, width }) => ({ id, kind, floor, x, width })),
    shafts: state.shafts.map(({ id, x, lowFloor, highFloor, type }) => ({ id, x, low: lowFloor, high: highFloor, type })),
    stairs: state.stairs.map(({ id, floorLow, x }) => ({ id, floorLow, x })),
    tuning: structuredClone(state.tuning),
  };
}

export function takeSnapshot(state: SimState, rev: number, selection: Selection | null): Snapshot {
  const agents = new Float32Array(state.agents.length * AGENT_STRIDE);
  const cars: number[] = [];
  const rooms = new Uint8Array(state.facilities.length * ROOM_STRIDE);
  const roomIndex = new Map<number, number>();
  state.facilities.forEach((f, i) => {
    roomIndex.set(f.id, i);
    rooms[i * ROOM_STRIDE] = (f.vacant ? ROOM_VACANT : 0) | (f.dirty ? ROOM_DIRTY : 0) | (f.noise > 0 ? ROOM_NOISY : 0);
  });

  const hud: Hud = { ...clockHud(state), pop: 0, inTower: 0, queuing: 0, riding: 0 };
  for (const a of state.agents) {
    const o = a.id * AGENT_STRIDE;
    if (a.homeFacilityId >= 0) hud.pop++;
    if (a.activity !== 'offsite') hud.inTower++;
    agents[o] = a.x;
    agents[o + 1] = a.floor;
    agents[o + 2] = POSE[a.activity];
    agents[o + 3] = a.stress;
    agents[o + 6] = AGENT_ROLES.indexOf(a.role);
    if (a.activity === 'walking' && isStranded(a)) agents[o + 2] = POSE.stranded;
    if (a.activity === 'climbing') climbPosition(state, a, agents, o);
    if (a.activity === 'settled') {
      for (const id of [a.homeFacilityId, a.visitFacilityId]) {
        const i = roomIndex.get(id);
        if (i === undefined) continue;
        const f = state.facilities[i];
        if (f.floor !== a.floor || a.x < f.x || a.x > f.x + f.width) continue;
        rooms[i * ROOM_STRIDE + 1] = Math.min(255, rooms[i * ROOM_STRIDE + 1] + 1);
        break;
      }
    }
  }

  state.shafts.forEach((shaft, s) => {
    for (const car of shaft.cars) {
      const c = cars.length / CAR_STRIDE;
      cars.push(s, car.pos, car.passengers.length, car.state === 'doors' ? 1 : 0);
      car.passengers.forEach((p, slot) => {
        const o = p.agentId * AGENT_STRIDE;
        agents[o + 4] = c;
        agents[o + 5] = slot;
        hud.riding++;
      });
    }
    for (let f = shaft.lowFloor; f <= shaft.highFloor; f++) {
      const up = shaft.queueUp[f] ?? [];
      const down = shaft.queueDown[f] ?? [];
      hud.queuing += up.length + down.length;
      up.forEach((id, k) => setSlot(agents, id, s, k));
      down.forEach((id, k) => setSlot(agents, id, s, -1 - k));
    }
  });

  const route = selection?.type === 'agent' ? routeOf(state, state.agents[selection.id]) : [];
  return { rev, tick: state.tick, agents, cars: Float32Array.from(cars), rooms, hud, route };
}

function setSlot(agents: Float32Array, id: number, shaft: number, slot: number): void {
  agents[id * AGENT_STRIDE + 4] = shaft;
  agents[id * AGENT_STRIDE + 5] = slot;
}

/** On the wrong deck with no lift or ramp to take. */
function isStranded(a: Agent): boolean {
  return a.floor !== a.destFloor && a.legVia === 'none' && a.stressStrandedToday > 0;
}

/** Ramps double back at a halfway landing, so people leave them where the
 *  simulation says they do: at the ramp's left edge, one deck on. */
function climbPosition(state: SimState, a: Agent, out: Float32Array, o: number): void {
  const stair = stairById(state, a.legViaId);
  if (!stair) return;
  const done = 1 - a.climbTicksLeft / state.tuning.stairClimbTicks;
  const t = Math.max(0, Math.min(1, a.legFloor > a.floor ? done : 1 - done));
  out[o] = stair.x + (1 - Math.abs(2 * t - 1)) * (STAIR_WIDTH - 1);
  out[o + 1] = stair.floorLow + t;
}

/** Where someone goes next: along the deck, by lift or ramp, to the door. */
export function routeOf(state: SimState, a: Agent | undefined): [number, number][] {
  if (!a || a.activity === 'offsite' || a.activity === 'settled') return [];
  const via =
    a.legVia === 'shaft' ? shaftById(state, a.legViaId)?.x : a.legVia === 'stair' ? stairById(state, a.legViaId)?.x : undefined;
  if (a.floor === a.destFloor && a.legVia === 'none') return [[a.x, a.floor], [a.targetX, a.destFloor]];
  if (via === undefined) return [];
  return [
    [a.x, a.floor],
    [via, a.floor],
    [via, a.legFloor],
    // Beyond this leg the lift is not chosen yet, so show only the last stretch.
    ...(a.legFloor === a.destFloor ? [[a.targetX, a.destFloor] as [number, number]] : []),
  ];
}

function clockHud(state: SimState): Omit<Hud, 'pop' | 'inTower' | 'queuing' | 'riding'> {
  const c = clockOf(state.tick);
  const { boardedToday, totalWaitTicksToday, maxQueueToday } = state.stats;
  return {
    day: c.day,
    hour: tickOfDay(state.tick) / TICKS_PER_HOUR,
    workday: c.isWorkday,
    cash: state.cash,
    star: state.star,
    avgWaitSec: boardedToday > 0 ? ticksToSeconds(totalWaitTicksToday / boardedToday) : 0,
    longestLine: maxQueueToday,
  };
}
