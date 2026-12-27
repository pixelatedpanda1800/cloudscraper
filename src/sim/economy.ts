import { dayOf, hourOf, isHighWater, isMarketDay, weatherOn } from './clock';
import { LANDING_X, SHIFT_TICKS, TICKS_PER_DAY } from './constants';
import { depart, sendCrate, worstCause } from './people';
import { dawnPromises } from './promises';
import { distance } from './routes';
import { isHome } from './spill';
import { hallOf, householdOf, isPerson, newRecord, report } from './tower';
import { SHAPE } from './tuning';
import type { Agent, Module, PayReason, SimState } from './types';

/** The accounts, the wear and the mood of the tower, all settled at dawn. */

/** What a home or workplace pays this dawn, and why it isn't more. */
export function payOf(s: SimState, m: Module): { glim: number; why: PayReason } {
  const full = s.tuning.modules[m.kind].pay;
  if (full === 0) return { glim: 0, why: 'full' };
  if (distance(s, false, 0, LANDING_X, m.floor, m.x) === Infinity) return { glim: 0, why: 'unreachable' };
  if (isHome(m)) {
    if (m.arrivesAt >= 0) return { glim: 0, why: 'empty' };
  }
  const age = Math.min(1, (s.tick - m.builtTick) / TICKS_PER_DAY), lit = 1 - Math.min(1, m.darkTicks / TICKS_PER_DAY);
  let glim = full * age * lit, why: PayReason = age < 1 ? 'new' : lit < 0.95 ? 'dark' : 'full';
  if (!isHome(m)) {
    const crew = SHAPE[m.kind].crew.reduce((a, b) => a + b, 0) * SHIFT_TICKS, share = Math.min(1, m.workTicks / (crew * 0.85) / Math.max(age, 0.01));
    glim *= share;
    if (share < 0.8) why = 'crew';
  }
  if (m.condition < 40) { glim /= 2; why = 'worn'; }
  return { glim: Math.round(glim), why };
}

function collect(s: SimState): void {
  for (const m of s.modules) {
    const { glim, why } = payOf(s, m);
    m.lastPaid = glim; m.lastWhy = why;
    if (s.seized?.floor === m.floor) { m.lastPaid = 0; m.lastWhy = 'seized'; continue; }
    s.cash += glim; s.today.income += glim;
    if (isHome(m)) s.today.rent += glim; else s.today.work += glim;
  }
  s.cash -= s.today.gridBill;
  if (s.advance > 0) { const due = Math.min(s.advance, s.tuning.advanceOwed / s.tuning.advanceDays); s.advance -= due; s.cash -= due; if (s.advance <= 0) report(s, 'repaid'); }
  if (s.cash < 0 && !s.seized) {
    // Meridian takes the best-paying deck until it is bought back. Never the end of the game.
    const earned = new Map<number, number>();
    for (const m of s.modules) if (m.floor > 0) earned.set(m.floor, (earned.get(m.floor) ?? 0) + m.lastPaid);
    const floor = [...earned].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    if (floor !== undefined) { s.seized = { floor, price: Math.ceil(-s.cash) + 100 }; s.cash = 0; report(s, 'seized', floor); }
  }
}

function wear(s: SimState): void {
  const t = s.tuning, day = dayOf(s.tick) - 1, drips = weatherOn(s.seed, day) === 'drips';
  const top = new Map<number, number>(); // highest module over each bay, for drips from the Lid
  for (const m of s.modules) if (m.kind !== 'crown') for (let b = m.x; b < m.x + SHAPE[m.kind].width; b++) top.set(b, Math.max(top.get(b) ?? 0, m.floor));
  for (const m of s.modules) {
    if (m.kind === 'hall' || m.kind === 'crown') continue;
    const wet = drips && top.get(m.x) === m.floor ? 2 : 1;
    m.condition = Math.max(0, m.condition - t.wearPerDay * wet);
  }
  // Each crewed stall mends the worst modules within three decks.
  for (const stall of s.modules) {
    if (stall.kind !== 'stall') continue;
    let work = t.stallMends * Math.min(1, stall.workTicks / (3 * SHIFT_TICKS * 0.7));
    const near = s.modules.filter((m) => Math.abs(m.floor - stall.floor) <= 3 && m.condition < 100 && m.kind !== 'crown').sort((a, b) => a.condition - b.condition || a.id - b.id);
    for (const m of near) { if (work <= 0) break; const fix = Math.min(work, 100 - m.condition); m.condition += fix; work -= fix; }
  }
  for (const m of s.modules) if (m.condition < t.leakBelow && m.condition + t.wearPerDay >= t.leakBelow) report(s, 'worn', m.id);
}

/** Parts leave the hall: up to the crown when it is being built, else to market. */
export function moveParts(s: SimState): void {
  const crown = s.modules.find((m) => m.kind === 'crown'), hall = hallOf(s);
  if (!crown || crown.parts >= s.tuning.crownParts || s.parts < 1) return;
  const coming = s.agents.filter((a) => !a.gone && a.crate && a.place === crown.id).length;
  if (coming >= 8 || crown.parts + coming >= s.tuning.crownParts) return;
  s.parts--;
  sendCrate(s, 0, hall.x + 0.7, crown);
}
function sellParts(s: SimState): void {
  const spare = Math.max(0, s.parts - s.reserve);
  if (spare === 0 || s.modules.some((m) => m.kind === 'crown')) return;
  const glim = spare * s.tuning.partPrice * (isMarketDay(dayOf(s.tick) - 1) ? 2 : 1);
  s.parts -= spare; s.cash += glim; s.today.goods += glim; s.today.income += glim;
}
/** Fabricators finish crates through the day while crewed (called hourly). */
export function makeParts(s: SimState, hours: number): void {
  const crown = s.modules.find((m) => m.kind === 'crown' && m.parts < s.tuning.crownParts);
  for (const m of s.modules) {
    if (m.kind !== 'fabricator' || !m.open || m.dark) continue;
    m.making += (s.tuning.partsPerDay * hours * (s.charter.clause === 'ownBoats' ? 1.5 : 1)) / 16; // two eight-hour shifts
    while (m.making >= 1) { m.making--; sendCrate(s, m.floor, m.x + 1.5, crown && distance(s, true, m.floor, m.x, crown.floor, crown.x) < Infinity ? crown : hallOf(s)); }
  }
}

function mood(s: SimState): void {
  const t = s.tuning;
  const people = s.agents.filter(isPerson);
  s.today.people = people.length;
  s.today.patience = people.length > 0 ? people.reduce((n, a) => n + a.patience, 0) / people.length : 100;
  for (let c = 0; c < s.trust.length; c++) {
    const own = people.filter((a) => a.community === c);
    if (own.length > 0) s.trust[c] += (own.reduce((n, a) => n + a.patience, 0) / own.length - s.trust[c]) * t.trustPull;
  }
  // Households leave when their community has given up on you, or when home is unbearable.
  let gone = 0;
  for (const m of s.modules) {
    if (!isHome(m) || m.arrivesAt >= 0) continue;
    const house = householdOf(s, m);
    if (house.length === 0) { m.arrivesAt = s.tick + TICKS_PER_DAY; continue; }
    const low = house.reduce((n, a) => n + a.patience, 0) / house.length < 15;
    m.unhappyDawns = low ? m.unhappyDawns + 1 : 0;
    if (m.unhappyDawns < 2 && !(s.trust[house[0].community] < t.leaveBelow && gone < 2)) continue;
    gone++;
    report(s, 'left', m.id, worstOf(house), String(m.floor));
    for (const a of house) depart(s, a);
    m.arrivesAt = s.tick + TICKS_PER_DAY;
    s.trust[house[0].community] = Math.max(0, s.trust[house[0].community] - 2);
  }
  // Commuters who can't bear it take another boat. Their job is filled again within the hour.
  for (const a of people) if (!a.gone && a.home < 0 && a.patience < 8 && a.act === 'away') a.gone = true;
}
/** The cause that hurt a group most today. */
export function worstOf(group: Agent[]): number {
  const sum = new Map<number, number>();
  for (const a of group) { const c = worstCause(a); if (c >= 0) sum.set(c, (sum.get(c) ?? 0) + a.lost[c]); }
  return [...sum].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? -1;
}

function sitIns(s: SimState): void {
  s.sitin = null;
  for (const a of s.agents) if (a.goal === 'sitin') a.goal = 'none';
  const c = s.trust.findIndex((v) => v < s.tuning.sitinBelow);
  if (c < 0) return;
  const angry = s.agents.filter((a) => isPerson(a) && a.home >= 0 && a.community === c && a.act === 'stay').sort((a, b) => a.patience - b.patience || a.id - b.id).slice(0, 8);
  if (angry.length < 3) return;
  const cause = worstOf(angry), floor = angry[0].floor;
  s.sitin = { community: c, floor, cause };
  for (const a of angry) if (a.floor === floor) a.goal = 'sitin';
  report(s, 'sitin', c, floor, String(cause));
}

function party(s: SimState): void {
  s.party = null;
  if (dayOf(s.tick) < 4 || s.sitin) return;
  for (let f = 1; f < s.plates.length; f++) {
    const here = s.agents.filter((a) => isPerson(a) && a.home >= 0 && s.modules.find((m) => m.id === a.home)?.floor === f);
    if (here.length < 8 || here.reduce((n, a) => n + a.patience, 0) / here.length < 82) continue;
    if ((dayOf(s.tick) + f) % 5 !== 0) continue;
    s.party = { floor: f, answer: 'ask' };
    report(s, 'party', f);
    return;
  }
}

function highWater(s: SimState): void {
  const was = s.water.high, now = isHighWater(dayOf(s.tick));
  if (now === was) return;
  s.water.high = now;
  if (now) { report(s, 'highwater', s.water.plan === 'run' ? 1 : 0); return; }
  if (s.water.plan === 'run') {
    for (const m of s.modules) if (m.floor === 0 && m.kind !== 'hall') m.condition = Math.max(0, m.condition - s.tuning.floodWear * (0.6 + 0.4 * s.intensity));
    s.parts += 6; // scrap the water left behind
  }
  report(s, 'receded', s.water.plan === 'run' ? 1 : 0);
  s.water.plan = 'shutter';
}

/** Dawn pays the accounts, then judges the day (order matters for replays). */
export function dawn(s: SimState): void {
  sellParts(s);
  collect(s);
  s.today.trust = [...s.trust];
  mood(s);
  dawnPromises(s);
  s.today.trust = [...s.trust];
  s.history.push(s.today);
  if (s.history.length > 30) s.history.shift();
  wear(s);
  sitIns(s);
  party(s);
  // The game notices ordinary people too (GDD §5.4).
  const regular = s.agents.find((a) => isPerson(a) && !a.regular && a.cast < 0 && dayOf(s.tick) - a.since >= 20);
  if (regular) { regular.regular = true; report(s, 'regular', regular.id); }
  for (const m of s.modules) { m.darkTicks = 0; m.workTicks = 0; m.visits = 0; m.turnedAway = 0; m.takings = 0; }
  for (const l of s.lines) { l.spent = 0; l.returned = 0; l.boarded = 0; l.waited = 0; l.waitByHour.fill(0); l.boardedByHour.fill(0); }
  for (const a of s.agents) if (!a.gone) { a.lost.fill(0); a.blame.fill(-1); }
  s.worst = [];
  s.today = newRecord(dayOf(s.tick));
  highWater(s);
}
export const isNight = (tick: number): boolean => { const h = hourOf(tick); return h >= 21 || h < 5; };
