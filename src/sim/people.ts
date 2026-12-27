import { dayOf, dayTick, isMarketDay, weatherOn } from './clock';
import { BELL_STEP, LANDING_X, SHIFT_START, SHIFT_TICKS, THINK_TICKS, TICKS_PER_DAY } from './constants';
import { pullOut } from './lines';
import { hashJitter } from './rng';
import { distance, nextLeg } from './routes';
import { SHAPE } from './tuning';
import { hallOf, isDeck, isFlooded, isPerson, isShuttered, moduleById, rampById, widthOf } from './tower';
import { CAUSES, SHIFTWORKS, TIDEFOLK, type Agent, type Cause, type Goal, type Module, type SimState } from './types';

/** One person's day (GDD §5). Resting people decide what to do next every half
 *  second; moving people follow one leg of their journey at a time. */

const roll = (s: SimState, a: Agent, day: number, salt: number): number => hashJitter(s.seed, a.id * 31 + a.since, day, salt);
const CAUSE = Object.fromEntries(CAUSES.map((c, i) => [c, i])) as Record<Cause, number>;

export function lose(a: Agent, cause: Cause, amount: number, blame = -1, floor = a.floor): void {
  if (a.crate) return;
  const c = CAUSE[cause];
  a.patience = Math.max(0, a.patience - amount);
  a.lost[c] += amount;
  if (blame >= 0) a.blame[c] = blame;
  a.blameFloor[c] = floor;
}
const gain = (a: Agent, amount: number): void => { a.patience = Math.min(100, a.patience + amount); };
/** What cost this person the most today, or -1 when nothing much did. */
export function worstCause(a: Agent): number {
  let best = -1;
  for (let c = 0; c < CAUSES.length; c++) if (a.lost[c] >= 1 && (best < 0 || a.lost[c] > a.lost[best])) best = c;
  return best;
}

/** Take a free slot, so the list never grows without end. id === index, always. */
function slot(s: SimState): number {
  const i = s.agents.findIndex((a) => a.gone);
  return i < 0 ? s.agents.length : i;
}
export function newAgent(s: SimState, props: Partial<Agent>): Agent {
  const id = slot(s);
  const a: Agent = {
    id, gone: false, crate: false, home: -1, work: -1, shift: 0, community: id % 2 === 0 ? TIDEFOLK : SHIFTWORKS, cast: -1, since: dayOf(s.tick), regular: false,
    act: 'away', goal: 'none', place: -1, floor: 0, x: LANDING_X, tx: LANDING_X, dest: 0, via: 'none', viaId: -1, toFloor: 0, ramp: 0, wait: 0,
    until: 0, seated: false, shun: -1, startAt: -1, endAt: -1, mealAt: -1, ate: true, bathAt: -1, clocked: false,
    tripStart: s.tick, tripFrom: 0, tripWait: 0, tripLine: -1, path: [], patience: 80,
    lost: CAUSES.map(() => 0), blame: CAUSES.map(() => -1), blameFloor: CAUSES.map(() => 0), ...props,
  };
  s.agents[id] = a;
  return a;
}

/** Choose the next shift, and the meal and bath that go with it. */
export function planShift(s: SimState, a: Agent): void {
  const job = moduleById(s, a.work), bell = (job?.bell ?? 0) * BELL_STEP;
  let day = Math.max(0, dayOf(s.tick) - 1);
  let start = -1;
  for (; ; day++) {
    start = day * TICKS_PER_DAY + SHIFT_START[a.shift] + bell;
    if (start > s.tick && !(a.work < 0 && isMarketDay(day))) break; // the city shuts on market day
  }
  // City hours are never all the same, so the lifts don't fill at one stroke.
  if (a.work < 0) start += Math.floor(roll(s, a, day, 1) * 1800);
  a.startAt = start; a.endAt = start + SHIFT_TICKS;
  a.ate = false;
  a.clocked = false;
  // A venue can't open with half its crew at lunch, so those crews eat afterwards.
  const break_ = a.work >= 0 && (!job || SHAPE[job.kind].needs < SHAPE[job.kind].crew[0]) && roll(s, a, day, 2) < 0.45;
  a.mealAt = break_ ? start + 700 + Math.floor(roll(s, a, day, 3) * 900) : a.endAt + 60 + Math.floor(roll(s, a, day, 3) * 700);
  a.bathAt = roll(s, a, day, 4) < 0.3 ? a.endAt + 200 : -1;
}

function setOff(s: SimState, a: Agent, goal: Goal, place: number, dest: number, tx: number): void {
  release(s, a);
  a.goal = goal; a.place = place; a.dest = dest; a.tx = tx;
  a.act = 'walk'; a.via = 'none'; a.viaId = -1;
  a.tripStart = s.tick; a.tripFrom = a.floor; a.tripWait = 0; a.tripLine = -1; a.path = [a.floor];
}
/** Give up a seat. */
function release(s: SimState, a: Agent): void {
  if (a.seated) { const v = moduleById(s, a.place); if (v) v.guests = Math.max(0, v.guests - 1); a.seated = false; }
}
/** Where in a module this person stands. */
const spotIn = (m: Module, a: Agent): number => m.x + 0.2 + ((a.id * 0.37) % 1) * (widthOf(m.kind) - 0.4);
export const isAt = (a: Agent, m: Module): boolean => a.act === 'stay' && a.place === m.id && a.floor === m.floor;

function toModule(s: SimState, a: Agent, goal: Goal, m: Module): void { setOff(s, a, goal, m.id, m.floor, spotIn(m, a)); }
function toCity(s: SimState, a: Agent, goal: 'city' | 'leave'): void { setOff(s, a, goal, -1, 0, LANDING_X + (a.id % 8) * 0.08); }

/** Send someone away for good. They walk out like anyone else. */
export function depart(s: SimState, a: Agent): void {
  if (a.gone) return;
  pullOut(s, a.id);
  release(s, a);
  a.home = -1; a.work = -1;
  if (a.act === 'away') { a.gone = true; return; }
  toCity(s, a, 'leave');
}
/** Someone's module was removed while they were in it or on the way. */
export function unsettle(s: SimState, moduleId: number): void {
  for (const a of s.agents) {
    if (a.gone) continue;
    if (a.crate) { if (a.place === moduleId) { pullOut(s, a.id); a.gone = true; } continue; }
    if (a.shun === moduleId) a.shun = -1;
    if (a.work === moduleId) { a.work = -1; a.endAt = Math.min(a.endAt, s.tick); if (a.home < 0) { depart(s, a); continue; } }
    if (a.home === moduleId) { depart(s, a); continue; }
    if (a.place === moduleId && a.act !== 'away') { a.seated = false; if (a.act === 'stay') a.goal = 'none'; else { pullOut(s, a.id); a.act = 'stay'; a.goal = 'none'; } a.place = -1; }
  }
}

/** The nearest open venue with a seat likely, or null. */
function venue(s: SimState, a: Agent, kind: 'noodle' | 'bathhouse'): Module | null {
  let best: Module | null = null, least = Infinity;
  for (const m of s.modules) {
    if (m.kind !== kind || !m.open || m.dark || m.id === a.shun) continue;
    const seats = s.tuning.modules[kind].seats;
    // A lit sign on your own deck is hard to walk past (GDD §4.5, glow).
    const cost = distance(s, false, a.floor, a.x, m.floor, m.x) + Math.abs(a.x - m.x) * 20 + (m.guests >= seats ? 400 : 0) - (m.floor === a.floor ? 60 : 0) + hashJitter(s.seed, a.id, m.id, 5) * 120;
    if (cost < least) { least = cost; best = m; }
  }
  return best;
}

/** What a resting person does next. */
function decide(s: SimState, a: Agent): void {
  const now = s.tick, home = moduleById(s, a.home), job = moduleById(s, a.work);
  if (a.goal === 'leave') { a.gone = true; return; }
  if (a.startAt < 0 || now >= a.endAt + SHIFT_TICKS) endOfCycle(s, a);

  // Finish what you are doing.
  if (a.goal === 'meal' || a.goal === 'bath') {
    const v = moduleById(s, a.place);
    if (v && a.act === 'stay') {
      if (!a.seated) {
        if (v.open && !v.dark && v.guests < s.tuning.modules[v.kind].seats) { takeSeat(s, a, v); return; }
        if (now < a.until) return;
        v.turnedAway++; a.shun = v.id; // remembered next time
      } else {
        if (now < a.until) return;
        release(s, a);
        if (a.goal === 'meal') a.ate = true;
      }
    }
    if (a.goal === 'bath') a.bathAt = -1;
    a.goal = 'none';
  }
  if (a.goal === 'sitin' && s.sitin) return;

  const lead = 300 + (a.id % 5) * 30; // when to set off so as to make the bell
  if (now >= a.startAt - lead && now < a.endAt) {
    if (job) {
      if (a.act === 'stay' && a.goal === 'work' && a.place === job.id && !isShuttered(s, job)) {
        if (!a.ate && now >= a.mealAt && a.mealAt < a.endAt) {
          const v = venue(s, a, 'noodle');
          if (v) { toModule(s, a, 'meal', v); return; }
          if (now > a.mealAt + 800) a.mealAt = a.endAt + 60;
        }
        return;
      }
      if (!isShuttered(s, job)) {
        if (a.act === 'away') appear(a);
        toModule(s, a, 'work', job);
        return;
      } // otherwise: a day off while the water is up
    } else {
      if (a.act !== 'away') toCity(s, a, 'city');
      return;
    }
  }

  // Off shift.
  if (!a.ate && now >= a.mealAt && a.act !== 'away') {
    const v = venue(s, a, 'noodle');
    if (v) { toModule(s, a, 'meal', v); return; }
  }
  if (now >= a.endAt && (a.bathAt >= 0 || a.patience < 65) && now >= a.bathAt && now < a.endAt + 1800 && a.act !== 'away' && home) {
    const v = venue(s, a, 'bathhouse');
    a.bathAt = -1;
    if (v) { toModule(s, a, 'bath', v); return; }
  }
  if (now >= a.endAt && a.act === 'stay' && a.goal === 'work' && a.work >= 0) a.goal = 'none';
  if (home) {
    if (!isAt(a, home)) enter(s, a, home);
  } else if (a.act !== 'away') toCity(s, a, 'city');
}
const appear = (a: Agent): void => { a.floor = 0; a.x = LANDING_X + (a.id % 8) * 0.08; };
function enter(s: SimState, a: Agent, home: Module): void { if (a.act === 'away') appear(a); toModule(s, a, 'home', home); }

/** Well after the shift: settle up for the day and look to the next one. */
function endOfCycle(s: SimState, a: Agent): void {
  if (a.startAt >= 0 && !a.ate && a.since < dayOf(s.tick)) {
    if (a.home >= 0 || a.work >= 0) { lose(a, 'hungry', s.tuning.hungryLoss, a.shun); s.today.missedMeals++; }
  }
  a.shun = -1;
  planShift(s, a);
}

function takeSeat(s: SimState, a: Agent, v: Module): void {
  const t = s.tuning, bath = v.kind === 'bathhouse';
  a.seated = true; v.guests++; v.visits++;
  a.until = s.tick + (bath ? t.bathTicks : t.mealTicks);
  const price = t.modules[v.kind].price * (isMarketDay(dayOf(s.tick)) ? 1.5 : 1) * (s.charter.clause === 'openPier' ? 1.15 : 1);
  v.takings += price;
  if (s.seized?.floor !== v.floor) { s.cash += price; s.today.visits += price; s.today.income += price; }
}

function arrive(s: SimState, a: Agent): void {
  a.act = 'stay';
  if (a.crate) { deliver(s, a); return; }
  const m = moduleById(s, a.place);
  if (a.tripFrom !== a.floor) recordTrip(s, a);
  switch (a.goal) {
    case 'work':
      if (!a.clocked && s.tick > a.startAt + 60 && s.tick < a.startAt + 1500) lose(a, 'late', s.tuning.lateLoss, a.tripLine, a.tripFrom);
      a.clocked = true;
      break;
    case 'meal': case 'bath':
      a.until = s.tick + s.tuning.seatWait;
      if (m && m.open && !m.dark && m.guests < s.tuning.modules[m.kind].seats) takeSeat(s, a, m);
      break;
    case 'city': {
      a.act = 'away'; a.goal = 'none';
      if (weatherOn(s.seed, dayOf(s.tick)) === 'smog') lose(a, 'smog', s.tuning.smogLoss * (0.5 + s.intensity / 2));
      break;
    }
    case 'leave': a.gone = true; break;
    default: break;
  }
}
function recordTrip(s: SimState, a: Agent): void {
  const ticks = s.tick - a.tripStart, decks = Math.abs(a.floor - a.tripFrom);
  s.today.trips++;
  if (ticks <= s.tuning.goodTripTicks + decks * s.tuning.goodTripPerDeck) s.today.good++;
  else {
    s.worst.push({ agent: a.id, from: a.tripFrom, to: a.floor, ticks, wait: a.tripWait, line: a.tripLine, path: [...a.path], tick: s.tick });
    s.worst.sort((p, q) => q.ticks - p.ticks || p.agent - q.agent);
    if (s.worst.length > 6) s.worst.pop();
  }
}
function deliver(s: SimState, a: Agent): void {
  const m = moduleById(s, a.place);
  if (m?.kind === 'crown') m.parts++;
  else s.parts++;
  a.gone = true;
}

/** A crate of Parts sets off on its trolley. */
export function sendCrate(s: SimState, floor: number, x: number, to: Module): void {
  const a = newAgent(s, { crate: true, act: 'walk', goal: 'deliver', place: to.id, floor, x, dest: to.floor, home: -1, work: -1 });
  a.tx = to.kind === 'hall' ? to.x + 0.7 : to.x + 0.5;
  a.tripFrom = floor; a.path = [floor];
}

/** Out of a cab (lines.ts calls this). */
export function landed(s: SimState, a: Agent, floor: number, x: number): void {
  a.act = 'walk'; a.via = 'none'; a.floor = floor; a.x = x; a.wait = 0;
  a.path.push(floor);
  if (a.crate || floor === a.dest) return;
  // Changing lines without a concourse means standing in a corridor (GDD §7.4).
  if (!s.modules.some((m) => m.kind === 'concourse' && m.floor === floor && !m.dark)) lose(a, 'crowd', s.tuning.crowdLoss, a.viaId, floor);
}

function step(s: SimState, a: Agent, to: number): boolean {
  let pace = a.crate ? s.tuning.trolleySpeed : s.tuning.walkSpeed;
  if (!a.crate && isFlooded(s, a.floor) && s.water.plan === 'run') { pace *= s.tuning.wadeSpeed; lose(a, 'wading', s.tuning.wadeLoss, hallOf(s).id, 0); }
  const d = to - a.x;
  if (Math.abs(d) <= pace) { a.x = to; return true; }
  a.x += Math.sign(d) * pace;
  return false;
}

export function tickAgent(s: SimState, a: Agent): void {
  if (a.gone) return;
  const t = s.tuning;
  switch (a.act) {
    case 'away':
      if ((s.tick + a.id) % THINK_TICKS === 0) { gain(a, 0.004 * THINK_TICKS); decide(s, a); }
      return;
    case 'stay':
      if ((s.tick + a.id) % THINK_TICKS === 0) { if (!a.crate) { rest(s, a); decide(s, a); } }
      return;
    case 'walk': {
      if (a.via === 'none') {
        if (a.floor === a.dest && distance(s, a.crate, a.floor, a.x, a.dest, a.tx) === 0) { if (step(s, a, a.tx)) arrive(s, a); return; }
        const leg = nextLeg(s, a.crate, a.floor, a.x, a.dest, a.tx);
        if (!leg) { stranded(s, a); return; }
        a.via = leg.via; a.viaId = leg.id; a.toFloor = leg.toFloor; a.ramp = 0;
      }
      if (a.via === 'line') {
        const l = s.lines.find((q) => q.id === a.viaId), x = l && s.spines.find((p) => p.id === l.spine);
        if (!l || !x || !l.stops.includes(a.floor) || !l.stops.includes(a.toFloor)) { a.via = 'none'; return; }
        if (step(s, a, x.bay + 0.5)) { a.act = 'queue'; a.wait = 0; (a.toFloor > a.floor ? l.up : l.down)[a.floor].push(a.id); }
      } else {
        const r = rampById(s, a.viaId);
        if (!r) { a.via = 'none'; return; }
        if (step(s, a, r.x + 0.1)) { a.act = 'ramp'; a.ramp = t.rampTicks; }
      }
      return;
    }
    case 'queue':
      a.wait++;
      // A few seconds is nothing. After that it grates.
      if (a.wait > 100 && !a.crate) lose(a, 'wait', t.waitLoss, a.viaId);
      if (a.wait > 20 && a.tripLine < 0) a.tripLine = a.viaId;
      return;
    case 'ramp':
      if (--a.ramp <= 0) { a.floor = a.toFloor; a.act = 'walk'; a.via = 'none'; a.path.push(a.floor); }
      return;
    case 'ride': return; // the line carries them
  }
}

/** No way there. It wears on people exactly as waiting does (GDD §5.1). */
function stranded(s: SimState, a: Agent): void {
  if (a.crate) { if ((s.tick + a.id) % 200 === 0 && !isDeck(s, a.floor, Math.floor(a.x))) a.gone = true; return; }
  lose(a, 'stranded', s.tuning.strandedLoss, a.place);
  if (s.tick - a.tripStart < 600) return;
  // Give up. Someone who can't get home sleeps in the city; the rest try again later.
  if (a.goal === 'leave') { a.gone = true; return; }
  if (a.floor === 0) { a.act = 'away'; a.goal = 'none'; a.startAt = s.tick < a.startAt ? a.startAt : -1; if (a.startAt < 0) planShift(s, a); }
  else { a.act = 'stay'; a.goal = 'none'; a.tripStart = s.tick; }
}

/** Half a second of staying put: rest at home, or suffer the neighbours. */
function rest(s: SimState, a: Agent): void {
  const t = s.tuning, k = THINK_TICKS;
  if (a.seated) {
    const v = moduleById(s, a.place);
    if (v?.kind === 'bathhouse') gain(a, (t.bathGain * k) / t.bathTicks); else gain(a, (t.mealGain * k) / t.mealTicks);
    return;
  }
  const here = moduleById(s, a.place);
  if (!here || here.floor !== a.floor) return;
  if (a.goal === 'work') { here.workTicks += k; if (here.spill.leak > 0) lose(a, 'leak', t.leakLoss * k, here.spill.leakFrom); return; }
  if (here.id !== a.home) return;
  const w = here.spill;
  let sore = false;
  const suffer = (level: number, cause: Cause, rate: number, from: number) => { if (level > 0) { lose(a, cause, level * rate * k, from); sore = true; } };
  suffer(w.heat, 'heat', t.heatLoss, w.heatFrom);
  suffer(w.noise, 'noise', t.noiseLoss, w.noiseFrom);
  suffer(w.glow, 'glow', t.glowLoss, w.glowFrom);
  suffer(w.leak, 'leak', t.leakLoss, w.leakFrom);
  if (here.dark) { lose(a, 'dark', t.darkLoss * k, here.id); sore = true; }
  gain(a, (here.kind === 'loft' ? t.loftGain : t.restGain) * k * (sore ? 0.4 : 1));
}

// ---------- Jobs and households

/** Fill empty jobs: residents first, then people from across the water. */
export function fillJobs(s: SimState): void {
  const crew = new Map<number, number[]>();
  for (const a of s.agents) if (isPerson(a) && a.work >= 0) { let c = crew.get(a.work); if (!c) crew.set(a.work, (c = [0, 0, 0])); c[a.shift]++; }
  const free = s.agents.filter((a) => isPerson(a) && a.home >= 0 && a.work < 0 && a.goal !== 'leave' && moduleById(s, a.home)?.kind !== 'workshop');
  const dawn = dayTick(s.tick) === 0;
  for (const m of s.modules) {
    const need = SHAPE[m.kind].crew;
    if (need[0] + need[1] + need[2] === 0 || distance(s, false, 0, LANDING_X, m.floor, m.x) === Infinity) continue;
    for (let shift = 0; shift < 3; shift++) {
      const have = crew.get(m.id)?.[shift] ?? 0;
      for (let k = have; k < need[shift]; k++) {
        const near = free.shift();
        if (near) hire(s, near, m, shift);
        else hire(s, newAgent(s, { community: m.kind === 'fabricator' ? SHIFTWORKS : m.kind === 'stall' ? TIDEFOLK : (m.id + k) % 2, patience: 75 }), m, shift);
      }
    }
  }
  if (!dawn) return;
  // Living where you work beats the boat: residents take over jobs from commuters.
  for (const a of s.agents) {
    if (free.length === 0) break;
    if (!isPerson(a) || a.home >= 0 || a.work < 0 || a.act !== 'away' || a.cast >= 0) continue;
    const m = moduleById(s, a.work);
    if (m) { hire(s, free.shift()!, m, a.shift); a.work = -1; a.gone = true; }
  }
}
function hire(s: SimState, a: Agent, m: Module, shift: number): void {
  a.work = m.id; a.shift = shift;
  if (a.startAt < 0 || s.tick < a.startAt - 400 || a.act === 'away') planShift(s, a);
  // The named cast take real jobs in the first modules of their kind.
  const cast = m.kind === 'noodle' ? CAST_SURI : m.kind === 'fabricator' ? CAST_BRAM : -1;
  if (cast >= 0 && !s.agents.some((q) => !q.gone && q.cast === cast)) a.cast = cast;
}
export const CAST_ODALYS = 0;
export const CAST_SURI = 1;
export const CAST_BRAM = 2;

/** Boats bring a household to each empty home that people can reach. */
export function boats(s: SimState): void {
  for (const m of s.modules) {
    if (m.arrivesAt < 0 || s.tick < m.arrivesAt) continue;
    if (distance(s, false, 0, LANDING_X, m.floor, m.x) === Infinity) continue;
    m.arrivesAt = -1; m.unhappyDawns = 0;
    const community = hashJitter(s.seed, m.id, dayOf(s.tick), 21) < 0.5 ? TIDEFOLK : SHIFTWORKS;
    for (let k = 0; k < SHAPE[m.kind].people; k++) {
      const shop = m.kind === 'workshop';
      const a = newAgent(s, { home: m.id, work: shop ? m.id : -1, community: shop ? SHIFTWORKS : community, shift: hashJitter(s.seed, m.id, k, 22) < 0.7 ? 0 : 1 });
      appear(a);
      a.x -= k * 0.35;
      planShift(s, a);
      toModule(s, a, 'home', m);
    }
  }
}

