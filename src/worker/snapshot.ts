import { CAUSE_NAMES, COMMUNITY_NAMES, DUE, PROMISE_VOICE, deck, lineName, personName, promiseText } from '../names';
import { FLOW, POWER, TRUST, canSign, goodShare, ownShare } from '../sim/charter';
import { dayOf, hourOf, ticksToSeconds, turnDay, weatherOn } from '../sim/clock';
import { waitingFor } from '../sim/lines';
import { isAt } from '../sim/people';
import { capacityOf } from '../sim/power';
import { homesCount } from '../sim/promises';
import { reachable } from '../sim/routes';
import { daysToHighWater, isShuttered, lineById, moduleById, rampById, spineById, widthOf } from '../sim/tower';
import { CAUSES, type Agent, type Pledge, type SimState } from '../sim/types';
import { guideStep } from './guide';
import { AGENT_STRIDE, CAR_STRIDE, NO_MOOD, POSE, ROOM_CUT_OFF, ROOM_DARK, ROOM_GLOW, ROOM_HEAT, ROOM_LEAK, ROOM_NOISE, ROOM_OPEN, ROOM_STRIDE, ROOM_VACANT, type Hud, type Selection, type Snapshot, type Structure, type Test } from './protocol';

/** Read-only pictures of the simulation for the view. Nothing here may change
 *  the state: drawing a game must never alter how it plays. */

export function takeStructure(s: SimState, rev: number): Structure {
  return {
    rev, floors: s.plates.length,
    spines: s.spines.map(({ id, bay, top }) => ({ id, bay, top })),
    plates: [...s.plates],
    modules: s.modules.map(({ id, kind, floor, x }) => ({ id, kind, floor, x, width: widthOf(kind) })),
    ramps: s.ramps.map(({ id, floor, x }) => ({ id, floor, x })),
    lines: s.lines.map(({ id, spine, track, low, high, stops, behaviour, cabs }) => ({ id, spine, track, low, high, stops: [...stops], behaviour, cabs: cabs.length })),
    tuning: structuredClone(s.tuning),
  };
}

const posture = (a: Agent): number => {
  if (a.gone || a.act === 'away') return POSE.offsite;
  if (a.goal === 'sitin') return POSE.sitting;
  if (a.act === 'walk') return a.via === 'none' && a.lost[1] > 0 && a.floor !== a.dest ? POSE.stranded : POSE.walking;
  return { queue: POSE.queuing, ride: POSE.riding, ramp: POSE.climbing, stay: POSE.settled }[a.act];
};

export function takeSnapshot(s: SimState, rev: number, selection: Selection | null, hud: Hud = takeHud(s)): Snapshot {
  const agents = new Float32Array(s.agents.length * AGENT_STRIDE), cars: number[] = [], rooms = new Uint8Array(s.modules.length * ROOM_STRIDE), index = new Map(s.modules.map((m, i) => [m.id, i]));
  s.modules.forEach((m, i) => {
    const w = m.spill, cut = m.kind !== 'crown' && !reachable(s, m.floor, m.x);
    rooms[i * ROOM_STRIDE] = (m.arrivesAt >= 0 ? ROOM_VACANT : 0) | (m.dark || isShuttered(s, m) ? ROOM_DARK : 0) | (w.heat > 0 ? ROOM_HEAT : 0) | (w.noise > 0 ? ROOM_NOISE : 0) | (w.glow > 0 ? ROOM_GLOW : 0) | (w.leak > 0 ? ROOM_LEAK : 0) | (cut ? ROOM_CUT_OFF : 0) | (m.open ? ROOM_OPEN : 0);
    rooms[i * ROOM_STRIDE + 2] = Math.min(255, m.kind === 'crown' ? m.parts : m.condition);
  });
  const mood = new Float32Array(s.modules.length), homes = new Uint8Array(s.modules.length);
  for (const a of s.agents) {
    const o = a.id * AGENT_STRIDE, h = a.gone ? undefined : index.get(a.home);
    if (h !== undefined) { mood[h] += a.patience; homes[h]++; }
    agents[o] = a.x; agents[o + 1] = a.floor; agents[o + 2] = posture(a); agents[o + 3] = a.patience; agents[o + 6] = a.community; agents[o + 7] = a.crate ? 1 : a.cast >= 0 || a.regular ? 2 : 0;
    if (a.act === 'ramp') {
      const r = rampById(s, a.viaId), done = 1 - a.ramp / s.tuning.rampTicks;
      if (r) { const t = a.toFloor > a.floor ? done : 1 - done; agents[o] = r.x + 0.08 + (1 - Math.abs(2 * t - 1)) * 0.84; agents[o + 1] = r.floor + t; }
    }
    const m = a.act === 'stay' ? moduleById(s, a.place) : undefined;
    if (m && isAt(a, m)) { const i = index.get(m.id)! * ROOM_STRIDE + 1; rooms[i] = Math.min(255, rooms[i] + 1); }
  }
  s.modules.forEach((_, i) => { rooms[i * ROOM_STRIDE + 3] = homes[i] > 0 ? Math.round(mood[i] / homes[i]) : NO_MOOD; });
  s.lines.forEach((l, k) => {
    for (const cab of l.cabs) {
      const c = cars.length / CAR_STRIDE;
      cars.push(k, cab.pos, cab.load.length, cab.door > 0 ? 1 : 0);
      cab.load.forEach((id, slot) => { agents[id * AGENT_STRIDE + 4] = c; agents[id * AGENT_STRIDE + 5] = slot; });
    }
    for (const f of l.stops) {
      l.up[f].forEach((id, slot) => { agents[id * AGENT_STRIDE + 4] = k; agents[id * AGENT_STRIDE + 5] = slot; });
      l.down[f].forEach((id, slot) => { agents[id * AGENT_STRIDE + 4] = k; agents[id * AGENT_STRIDE + 5] = -1 - slot; });
    }
  });
  return { rev, tick: s.tick, agents, cars: Float32Array.from(cars), rooms, hud, route: selection?.type === 'agent' ? routeOf(s, s.agents[selection.id]) : [] };
}

/** Where someone goes next: along the deck, by lift or ramp, to the door. */
export function routeOf(s: SimState, a: Agent | undefined): [number, number][] {
  if (!a || a.gone || a.act === 'away' || a.act === 'stay') return [];
  if (a.via === 'none') return a.floor === a.dest ? [[a.x, a.floor], [a.tx, a.dest]] : [];
  const line = a.via === 'line' ? lineById(s, a.viaId) : undefined, x = line ? (spineById(s, line.spine)?.bay ?? 0) + 0.5 : (rampById(s, a.viaId)?.x ?? 0) + 0.5;
  // Beyond this leg the way is not chosen yet, so show only the last stretch.
  return [[a.x, a.floor], [x, a.floor], [x, a.toFloor], ...(a.toFloor === a.dest ? [[a.tx, a.dest] as [number, number]] : [])];
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;
function promiseStatus(s: SimState, p: Pledge): string {
  switch (p.kind) {
    case 'homes': return `${homesCount(s)} of ${p.n} homes`;
    case 'light': case 'wait': case 'quiet': return p.accepted ? `${p.progress} of ${p.n} clean days` : '';
    default: return '';
  }
}

export function takeHud(s: SimState): Hud {
  const t = s.tuning, c = s.charter, day = dayOf(s.tick), r = s.today, last = s.history[s.history.length - 1];
  const own = ownShare(r), good = goodShare(r), used = r.own + r.bought, low = Math.min(...s.trust);
  const test = (i: number, share: number, now: string, goal: string, need: number): Test => ({ passed: c.passed[i], streak: c.streak[i], need, now, goal, share });
  let people = 0;
  for (const a of s.agents) if (!a.gone && !a.crate) people++;
  const waiting = s.lines.reduce((n, l) => n + waitingFor(l), 0);
  return {
    day, turnDay: turnDay(day), hour: hourOf(s.tick), cash: s.cash, people, parts: s.parts, reserve: s.reserve, waiting,
    waitSec: r.boarded > 0 ? ticksToSeconds(r.waited / r.boarded) : 0,
    power: { demand: s.power.demand, own: s.power.own, bought: s.power.bought, short: s.power.short, stored: s.power.stored, capacity: capacityOf(s), plan: s.power.plan, turbines: s.modules.filter((m) => m.kind === 'turbine').length },
    trust: [...s.trust],
    tests: [
      test(POWER, own, used > 0 ? `${pct(own)} your own today, ${Math.round(used)} charge used${last ? `. Yesterday ${pct(ownShare(last))} of ${Math.round(last.own + last.bought)}` : ''}` : 'No charge used yet today', `Make ${pct(t.ownShare)} of your own charge for ${t.testDays} days running, with no lights out. Counts on days that use at least ${t.testCharge} charge.`, t.testDays),
      test(FLOW, good, r.trips > 0 ? `${pct(good)} good trips today, ${r.trips} so far${last ? `. Yesterday ${pct(goodShare(last))} of ${last.trips}` : ''}` : 'No trips yet today', `${pct(t.flowShare)} good trips for ${t.testDays} days running. Counts on days with at least ${t.testTrips} trips between decks. A good trip takes under ${t.goodTripTicks / 20} seconds, plus 1 for every ${20 / t.goodTripPerDeck} decks.`, t.testDays),
      test(TRUST, low / 100, s.trust.map((v, i) => `${COMMUNITY_NAMES[i]} ${Math.round(v)}`).join(', '), `Tidefolk and Shiftworks both at ${t.trustNeeded} or more at dawn.`, 1),
    ],
    stage: c.stage, clause: c.clause, canSign: canSign(s),
    crown: (() => { const m = s.modules.find((q) => q.kind === 'crown'); return m ? { parts: m.parts, need: t.crownParts } : null; })(),
    sinceThrough: c.throughTick < 0 ? -1 : ticksToSeconds(s.tick - c.throughTick),
    promises: s.promises.map((p) => ({ id: p.id, community: p.community, text: promiseText(p), voice: PROMISE_VOICE[p.kind], due: DUE(p.due - day), accepted: p.accepted, status: promiseStatus(s, p) })),
    worst: s.worst.filter((j) => !s.agents[j.agent].gone).map((j) => {
      const at = s.lines.findIndex((l) => l.id === j.line);
      return { agent: j.agent, who: personName(s, s.agents[j.agent]), path: j.path, text: `${deck(j.from)} to ${deck(j.to)} in ${Math.round(ticksToSeconds(j.ticks))} seconds${at >= 0 ? `, ${Math.round(ticksToSeconds(j.wait))} of them waiting for ${lineName(at)}` : ''}` };
    }),
    lines: s.lines.map((l) => ({ id: l.id, spent: l.spent, returned: l.returned, boarded: l.boarded, waiting: waitingFor(l), waitSec: l.boarded > 0 ? ticksToSeconds(l.waited / l.boarded) : 0, byHour: l.waitByHour.map((w, i) => (l.boardedByHour[i] > 0 ? ticksToSeconds(w / l.boardedByHour[i]) : 0)) })),
    water: { high: s.water.high, plan: s.water.plan, days: daysToHighWater(day) },
    weather: weatherOn(s.seed, day),
    // Tidefolk who trust you read the sky a day further (GDD §5.2).
    forecast: Array.from({ length: s.trust[0] > t.perkAbove ? 4 : 3 }, (_, i) => ({ day: day + i, weather: weatherOn(s.seed, day + i), turn: turnDay(day + i) })),
    party: s.party?.answer === 'ask' ? { floor: s.party.floor } : null,
    sitin: s.sitin && { floor: s.sitin.floor, community: s.sitin.community, why: CAUSES[s.sitin.cause] ? CAUSE_NAMES[CAUSES[s.sitin.cause]] : 'broken trust' },
    seized: s.seized, advance: s.advance, guide: guideStep(s), undo: s.undo.length > 0,
  };
}

