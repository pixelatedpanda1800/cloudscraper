import { FACILITY_KINDS, FACILITY_TUNING_FIELDS, TUNING_FIELDS } from './tuning';
import { AGENT_ACTIVITIES, AGENT_INTENTS, AGENT_ROLES, CAR_STATES, LEG_VIAS, SHAFT_TYPES } from './types';
import type { SimState } from './types';

/** FNV-1a over every field of the sim state (tests/bugfixes.test.ts probes each
 *  one, so a new field that isn't mixed in here fails a test). Two states with equal
 *  hashes over a long run are, for our purposes, identical — this is the
 *  determinism/replay check (GDD §12), not a cryptographic guarantee. */
export function hashState(state: SimState): number {
  let h = 0x811c9dc5;
  const mix = (n: number) => {
    // Quantize floats so -0/+0 and representation noise can't differ, then mix
    // both 32-bit halves: cash alone overflows one.
    const q = Math.round(n * 1024);
    mix32(q | 0);
    mix32(Math.floor(q / 4294967296) | 0);
  };
  const mix32 = (v: number) => {
    h ^= v & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 16) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 24) & 0xff;
    h = Math.imul(h, 0x01000193);
  };

  mix(state.tick);
  mix(state.seed);
  mix(state.floors);
  mix(state.rng.s);
  mix(state.cash);
  mix(state.star);
  // Tuning is part of the replay contract: a save must replay against the
  // exact numbers it was played with. Fixed schema order (tuning.ts).
  for (const def of TUNING_FIELDS) mix(state.tuning[def.key]);
  for (const kind of FACILITY_KINDS) {
    for (const def of FACILITY_TUNING_FIELDS) mix(state.tuning.facilities[kind][def.key]);
  }
  mix(state.stats.boardedToday);
  mix(state.stats.totalWaitTicksToday);
  mix(state.stats.maxQueueToday);
  mix(state.facilities.length);
  for (const f of state.facilities) {
    mix(f.id);
    mix(FACILITY_KINDS.indexOf(f.kind));
    mix(f.floor);
    mix(f.x);
    mix(f.width);
    mix(f.builtTick);
    mix(f.cost);
    mix(f.sold ? 1 : 0);
    mix(f.soldFor);
    mix(f.noise);
    mix(f.satisfaction);
    mix(f.lowSatQuarters);
    mix(f.vacant ? 1 : 0);
    mix(f.vacantSinceTick);
    mix(f.dirty ? 1 : 0);
    mix(f.assignedTo);
  }
  mix(state.agents.length);
  for (const a of state.agents) {
    mix(a.id);
    mix(AGENT_ROLES.indexOf(a.role));
    mix(a.homeFacilityId);
    mix(AGENT_ACTIVITIES.indexOf(a.activity));
    mix(AGENT_INTENTS.indexOf(a.intent));
    mix(a.floor);
    mix(a.x);
    mix(a.targetX);
    mix(a.destFloor);
    mix(a.shaftId);
    mix(LEG_VIAS.indexOf(a.legVia));
    mix(a.legViaId);
    mix(a.legFloor);
    mix(a.climbTicksLeft);
    mix(a.visitFacilityId);
    mix(a.stress);
    mix(a.waitTicks);
    mix(a.peakStressToday);
    mix(a.stressWaitToday);
    mix(a.stressNoiseToday);
    mix(a.stressClimbToday);
    mix(a.stressStrandedToday);
    mix(a.worstWaitTicks);
    mix(a.worstWaitShaftId);
    mix(a.worstWaitFloor);
    mix(a.worstWaitTod);
    mix(a.arriveTick);
    mix(a.lunchTick);
    mix(a.leaveTick);
  }
  mix(state.stairs.length);
  for (const st of state.stairs) {
    mix(st.id);
    mix(st.floorLow);
    mix(st.x);
    mix(st.builtTick);
    mix(st.cost);
  }
  mix(state.shafts.length);
  for (const s of state.shafts) {
    mix(s.id);
    mix(s.x);
    mix(s.lowFloor);
    mix(s.highFloor);
    mix(SHAFT_TYPES.indexOf(s.type));
    mix(s.builtTick);
    mix(s.cost);
    mix(s.boardedToday);
    mix(s.waitTicksToday);
    mix(s.cars.length);
    for (const car of s.cars) {
      mix(CAR_STATES.indexOf(car.state));
      mix(car.pos);
      mix(car.target);
      mix(car.dir);
      mix(car.doorTicks);
      mix(car.passengers.length);
      for (const p of car.passengers) {
        mix(p.agentId);
        mix(p.dest);
      }
    }
    for (let f = s.lowFloor; f <= s.highFloor; f++) {
      for (const q of [s.queueUp[f] ?? [], s.queueDown[f] ?? []]) {
        mix(q.length);
        for (const id of q) mix(id);
      }
    }
  }
  return h >>> 0;
}
