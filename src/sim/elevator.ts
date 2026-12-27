import { tickOfDay } from './clock';
import type { Agent, ElevatorCar, ElevatorShaft, SimState } from './types';

/** Classic collective control (SCAN) per car; cars in a shaft share the hall
 *  queues. Cars may pass each other (SimTower's model) — no shaft collision.
 *  Everything iterates in fixed order: shafts by index, cars by index.
 *  Speed/capacity/door timings come from state.tuning (tuning.ts). */

/** Per-car capacity/speed: express cars are bigger and faster (GDD §7 "huge
 *  capacity"), scaled off the base values by the express multipliers. */
function carCapacity(state: SimState, shaft: ElevatorShaft): number {
  return shaft.type === 'express'
    ? state.tuning.elevatorCapacity * state.tuning.expressCapacityMultiplier
    : state.tuning.elevatorCapacity;
}
function carSpeed(state: SimState, shaft: ElevatorShaft): number {
  return shaft.type === 'express'
    ? state.tuning.elevatorSpeed * state.tuning.expressSpeedMultiplier
    : state.tuning.elevatorSpeed;
}

function hasCallAt(shaft: ElevatorShaft, floor: number, dir: -1 | 1): boolean {
  const q = dir === 1 ? shaft.queueUp[floor] : shaft.queueDown[floor];
  return q !== undefined && q.length > 0;
}

function anyCall(shaft: ElevatorShaft, floor: number): boolean {
  return hasCallAt(shaft, floor, 1) || hasCallAt(shaft, floor, -1);
}

/** Is another car in this shaft already stopped (doors open) at this floor?
 *  Prevents two cars servicing the same call simultaneously. */
function floorClaimed(shaft: ElevatorShaft, car: ElevatorCar, floor: number): boolean {
  for (const other of shaft.cars) {
    if (other === car) continue;
    if (other.state === 'doors' && Math.round(other.pos) === floor) return true;
    if (other.state === 'moving' && other.target === floor && other.passengers.length === 0) return true;
  }
  return false;
}

/** Next stop in direction `dir` strictly beyond `from`: the nearest passenger
 *  destination or hall call going the same way. With neither, an empty car
 *  heads for the farthest call going the other way and turns round there, so
 *  it never stops for people it isn't going to carry. */
function nextStopInDir(
  state: SimState,
  shaft: ElevatorShaft,
  car: ElevatorCar,
  from: number,
  dir: -1 | 1,
): number | null {
  let best: number | null = null;
  for (const p of car.passengers) {
    if (dir === 1 ? p.dest > from : p.dest < from) {
      if (best === null || (dir === 1 ? p.dest < best : p.dest > best)) best = p.dest;
    }
  }
  let turn: number | null = null;
  const hasRoom = car.passengers.length < carCapacity(state, shaft);
  if (hasRoom) {
    for (let f = shaft.lowFloor; f <= shaft.highFloor; f++) {
      if (dir === 1 ? f <= from : f >= from) continue;
      if (!anyCall(shaft, f) || floorClaimed(shaft, car, f)) continue;
      if (hasCallAt(shaft, f, dir)) {
        if (best === null || (dir === 1 ? f < best : f > best)) best = f;
      } else if (turn === null || (dir === 1 ? f > turn : f < turn)) {
        turn = f;
      }
    }
  }
  return best ?? (car.passengers.length === 0 ? turn : null);
}

/** Which way a car stopped at `floor` will load, once `staying` riders remain:
 *  onward while there is any reason to go on, else whichever way people here
 *  are waiting to go (longest wait first when the car has no direction). */
function boardingDir(
  state: SimState,
  shaft: ElevatorShaft,
  car: ElevatorCar,
  floor: number,
  staying: number,
): -1 | 0 | 1 {
  const up = shaft.queueUp[floor] ?? [];
  const down = shaft.queueDown[floor] ?? [];
  if (car.dir !== 0) {
    if (staying > 0 || hasCallAt(shaft, floor, car.dir)) return car.dir;
    const other: -1 | 1 = car.dir === 1 ? -1 : 1;
    if (!hasCallAt(shaft, floor, other)) return car.dir;
    return nextStopInDir(state, shaft, car, floor, car.dir) === null ? other : car.dir;
  }
  if (up.length === 0 && down.length === 0) return 0;
  if (down.length === 0) return 1;
  if (up.length === 0) return -1;
  return state.agents[up[0]].waitTicks >= state.agents[down[0]].waitTicks ? 1 : -1;
}

function openDoorsAt(state: SimState, shaft: ElevatorShaft, car: ElevatorCar, floor: number): void {
  car.pos = floor;
  car.state = 'doors';

  // Alight: this leg is done; the walking logic plans the next one (if any).
  let moved = 0;
  const remaining: typeof car.passengers = [];
  for (const p of car.passengers) {
    if (p.dest === floor) {
      const agent = state.agents[p.agentId];
      agent.activity = 'walking';
      agent.floor = floor;
      agent.x = shaft.x;
      agent.shaftId = -1;
      agent.legVia = 'none';
      agent.legViaId = -1;
      agent.legFloor = -1;
      moved++;
    } else {
      remaining.push(p);
    }
  }
  car.passengers = remaining;

  const dir = boardingDir(state, shaft, car, floor, car.passengers.length);
  if (dir !== 0) {
    const queue = dir === 1 ? shaft.queueUp[floor] : shaft.queueDown[floor];
    const cap = carCapacity(state, shaft);
    while (queue.length > 0 && car.passengers.length < cap) {
      const agentId = queue.shift()!;
      const agent = state.agents[agentId];
      // Ride to the current leg's floor — with transfers this may not be the
      // trip's final destination.
      car.passengers.push({ agentId, dest: agent.legFloor });
      agent.activity = 'riding';
      state.stats.boardedToday++;
      state.stats.totalWaitTicksToday += agent.waitTicks;
      shaft.boardedToday++;
      shaft.waitTicksToday += agent.waitTicks;
      // Complaint evidence (GDD §5): remember the worst wait — where and when.
      if (agent.waitTicks > agent.worstWaitTicks) {
        agent.worstWaitTicks = agent.waitTicks;
        agent.worstWaitShaftId = shaft.id;
        agent.worstWaitFloor = floor;
        agent.worstWaitTod = tickOfDay(state.tick);
      }
      agent.waitTicks = 0;
      moved++;
    }
    car.dir = dir;
  }

  car.doorTicks = state.tuning.doorBaseTicks + moved * state.tuning.doorPerPassengerTicks;
}

/** Would opening the doors here let anyone on or off? */
function hasBusinessAt(state: SimState, shaft: ElevatorShaft, car: ElevatorCar, floor: number): boolean {
  let staying = 0;
  for (const p of car.passengers) {
    if (p.dest === floor) return true;
    staying++;
  }
  if (staying >= carCapacity(state, shaft)) return false;
  const dir = boardingDir(state, shaft, car, floor, staying);
  return dir !== 0 && hasCallAt(shaft, floor, dir);
}

function tickCar(state: SimState, shaft: ElevatorShaft, car: ElevatorCar): void {
  if (car.state === 'doors') {
    car.doorTicks--;
    if (car.doorTicks > 0) return;
    car.state = 'idle'; // choose next move below
  }

  if (car.state === 'moving') {
    const d = car.target - car.pos;
    const step = Math.sign(d) * Math.min(Math.abs(d), carSpeed(state, shaft));
    car.pos += step;
    if (Math.abs(car.target - car.pos) < 1e-9) {
      car.pos = car.target;
      // Another car may have emptied the queue first, or this may just be an
      // idle car parking: with nobody to let on or off, keep the doors shut.
      if (hasBusinessAt(state, shaft, car, car.target)) openDoorsAt(state, shaft, car, car.target);
      else car.state = 'idle';
    }
    return;
  }

  // idle: decide next target
  const here = Math.round(car.pos);

  if (
    car.passengers.length === 0 &&
    !floorClaimed(shaft, car, here) &&
    hasBusinessAt(state, shaft, car, here)
  ) {
    openDoorsAt(state, shaft, car, here);
    return;
  }

  const dirs: (-1 | 1)[] = car.dir === -1 ? [-1, 1] : [1, -1];
  for (const dir of dirs) {
    const stop = nextStopInDir(state, shaft, car, car.pos, dir);
    if (stop !== null) {
      car.dir = dir;
      car.target = stop;
      car.state = 'moving';
      return;
    }
  }

  // Nothing to do: an idle empty car drifts back toward the ground lobby.
  car.dir = 0;
  if (here !== shaft.lowFloor && car.passengers.length === 0 && !floorClaimed(shaft, car, shaft.lowFloor)) {
    car.target = shaft.lowFloor;
    car.state = 'moving';
  }
}

export function tickShaft(state: SimState, shaft: ElevatorShaft): void {
  for (let c = 0; c < shaft.cars.length; c++) {
    tickCar(state, shaft, shaft.cars[c]);
  }
}

/** Agent joins `shaft`'s hall queue on their current floor, riding toward the
 *  current leg's floor. The shaft was already chosen by planNextLeg. */
export function enqueueAgent(state: SimState, agent: Agent, shaft: ElevatorShaft): void {
  const dir: -1 | 1 = agent.legFloor > agent.floor ? 1 : -1;
  const q = dir === 1 ? shaft.queueUp[agent.floor] : shaft.queueDown[agent.floor];
  q.push(agent.id);
  agent.activity = 'queuing';
  agent.shaftId = shaft.id;
  if (q.length > state.stats.maxQueueToday) state.stats.maxQueueToday = q.length;
}
