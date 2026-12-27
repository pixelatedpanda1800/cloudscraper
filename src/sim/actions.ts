import { canSign, crownReady } from './charter';
import { FLOORS, PLOT_BAYS, SPINE_GAP, TICKS_PER_DAY, TRACKS, UNDO_DEPTH, UNDO_TICKS } from './constants';
import { pullOut } from './lines';
import { depart, planShift, unsettle } from './people';
import { canAccept } from './promises';
import { isHome, updateSpill } from './spill';
import { householdOf, isPerson, isPlated, lineById, moduleById, newModule, newSpine, occupied, report, spineAt, spineById, spread, stands, widthOf } from './tower';
import { BUILDABLE, SHAPE, applyTuning, validateTuningPatch, type TuningPatch } from './tuning';
import type { Behaviour, Clause, Line, Module, ModuleKind, SimState, Undo } from './types';

/** Everything a player can do. Each action is plain data, so a game is its
 *  starting seed plus a list of these. */
export type Action =
  | { type: 'spine'; spine: number; top: number } // extend up to this floor
  | { type: 'newSpine'; bay: number }
  | { type: 'plate'; floor: number; x0: number; x1: number }
  | { type: 'unplate'; floor: number; x0: number; x1: number }
  | { type: 'module'; kind: ModuleKind; floor: number; x: number }
  | { type: 'ramp'; floor: number; x: number }
  | { type: 'remove'; module: number }
  | { type: 'removeRamp'; ramp: number }
  | { type: 'line'; spine: number; low: number; high: number; behaviour?: Behaviour }
  | { type: 'reach'; line: number; low: number; high: number }
  | { type: 'stop'; line: number; floor: number; on: boolean }
  | { type: 'behaviour'; line: number; behaviour: Behaviour }
  | { type: 'cab'; line: number }
  | { type: 'removeCab'; line: number }
  | { type: 'removeLine'; line: number }
  | { type: 'undo' }
  | { type: 'bell'; module: number; bell: -1 | 0 | 1 }
  | { type: 'shed'; module: number; first: boolean }
  | { type: 'mend'; module: number }
  | { type: 'brownout'; plan: 'work' | 'homes' | 'pay' }
  | { type: 'water'; plan: 'shutter' | 'run' }
  | { type: 'accept'; promise: number }
  | { type: 'decline'; promise: number }
  | { type: 'party'; answer: 'fund' | 'quiet' }
  | { type: 'advance' }
  | { type: 'buyBack' }
  | { type: 'reserve'; parts: number }
  | { type: 'sign'; clause: Clause }
  | { type: 'raise'; spine: number }
  | { type: 'drive' }
  | { type: 'tune'; patch: TuningPatch };
export interface LoggedAction { tick: number; action: Action }

const whole = (...n: number[]): boolean => n.every(Number.isInteger);
export const MEND_PARTS = 1;
export const MEND_GLIM = 40;
export const PARTY_GLIM = 60;

/** Do it, or say why not. Null means it was done; a refusal changes nothing. */
export function applyAction(s: SimState, a: Action): string | null {
  const why = act(s, a);
  if (why === null) { s.layout++; updateSpill(s); }
  return why;
}
function pay(s: SimState, cost: number): string | null {
  if (cost > s.cash) return `That costs ${Math.ceil(cost)} glim and you have ${Math.floor(s.cash)}.`;
  s.cash -= cost;
  return null;
}
function remember(s: SimState, u: Omit<Undo, 'tick'>): void { s.undo.push({ ...u, tick: s.tick }); if (s.undo.length > UNDO_DEPTH) s.undo.shift(); }
const refund = (s: SimState, cost: number, builtTick: number): number => (s.tick - builtTick <= TICKS_PER_DAY ? cost * s.tuning.refund : 0);

/** Why this module can't stand here, or null when it can. Ignores money. */
export function cannotPlace(s: SimState, kind: ModuleKind, floor: number, x: number): string | null {
  const w = widthOf(kind);
  if (!BUILDABLE.includes(kind)) return 'That is not something you can build.';
  if (!whole(floor, x) || floor < 0 || floor >= FLOORS || x < 0 || x + w > PLOT_BAYS) return 'That is off the plot.';
  if (kind === 'turbine' && floor !== 0) return 'A tide turbine needs the water. Put it on deck 1.';
  for (let b = x; b < x + w; b++) {
    if (spineAt(s, floor, b)) return 'A spine is in the way.';
    if (!isPlated(s, floor, b)) return 'Lay deck plating there first.';
  }
  return occupied(s, floor, x, w) ? 'Something already stands there.' : null;
}
export const rehousing = (s: SimState, m: Module): number => (isHome(m) && householdOf(s, m).length > 0 ? s.tuning.rehouseDays * s.tuning.modules[m.kind].pay : 0);

function newLine(s: SimState, spine: number, track: number, low: number, high: number, behaviour: Behaviour, cost: number): Line {
  const floors = <T>(f: () => T): T[] => Array.from({ length: FLOORS }, f), hours = () => Array.from({ length: 24 }, () => 0);
  return {
    id: s.nextId++, spine, track, low, high, behaviour, dir: 1, stops: stopsFor(low, high, behaviour), cabs: [{ pos: low, door: 0, hold: 0, load: [] }],
    up: floors((): number[] => []), down: floors((): number[] => []), spent: 0, returned: 0, boarded: 0, waited: 0, waitByHour: hours(), boardedByHour: hours(), cost, builtTick: s.tick,
  };
}
const stopsFor = (low: number, high: number, b: Behaviour): number[] => (b === 'shuttle' ? [low, high] : Array.from({ length: high - low + 1 }, (_, i) => low + i));
const clash = (s: SimState, spine: number, track: number, low: number, high: number, but = -1): boolean =>
  s.lines.some((l) => l.id !== but && l.spine === spine && l.track === track && l.low <= high && low <= l.high);
/** Everyone whose stop is gone steps off and thinks again. */
function clearStops(s: SimState, l: Line): void {
  for (const a of s.agents) if (!a.gone && a.via === 'line' && a.viaId === l.id && a.act !== 'walk' && !(l.stops.includes(a.toFloor) && (a.act === 'ride' || l.stops.includes(a.floor)))) pullOut(s, a.id);
}
function removeLine(s: SimState, l: Line): void {
  for (const a of s.agents) if (!a.gone && a.via === 'line' && a.viaId === l.id) pullOut(s, a.id);
  s.lines = s.lines.filter((q) => q !== l);
}
function removeModule(s: SimState, m: Module): void { unsettle(s, m.id); s.modules = s.modules.filter((q) => q !== m); }
function setReach(s: SimState, l: Line, low: number, high: number): void {
  const all = l.stops.length === l.high - l.low + 1 || l.behaviour === 'shuttle';
  const kept = l.stops.filter((f) => f >= low && f <= high), fresh = stopsFor(low, high, 'sweep').filter((f) => f < l.low || f > l.high);
  l.stops = all ? stopsFor(low, high, l.behaviour) : [...new Set([low, ...kept, ...fresh, high])].sort((a, b) => a - b);
  l.low = low; l.high = high;
  l.cabs.forEach((c, i) => { c.pos = Math.max(low + i, Math.min(high - (l.cabs.length - 1 - i), c.pos)); });
  // A short line with many cabs: stack them up from the bottom.
  l.cabs.forEach((c, i) => { if (i > 0) c.pos = Math.max(c.pos, l.cabs[i - 1].pos + 1); });
  clearStops(s, l);
}

function act(s: SimState, a: Action): string | null {
  const t = s.tuning;
  switch (a.type) {
    case 'spine': {
      const p = spineById(s, a.spine);
      if (!p || !whole(a.top) || a.top <= p.top) return 'Choose a deck above the top of the spine.';
      if (a.top >= FLOORS) return 'The Lid is in the way. Pass the charter to go higher.';
      for (let f = p.top + 1; f <= a.top; f++) if (occupied(s, f, p.bay, 1)) return `Clear bay ${p.bay + 1} of deck ${f + 1} first.`;
      const cost = (a.top - p.top) * t.spineCost, no = pay(s, cost);
      if (no) return no;
      const old = p.top;
      p.top = a.top;
      for (let f = old + 1; f <= a.top; f++) s.plates[f] &= ~(1 << p.bay);
      for (const l of s.lines) if (l.spine === p.id && l.high === old && l.behaviour !== 'shuttle' && old > 0) setReach(s, l, l.low, a.top);
      remember(s, { type: 'spine', id: p.id, a: old, b: a.top, cost });
      return null;
    }
    case 'newSpine': {
      if (!whole(a.bay) || a.bay < 1 || a.bay >= PLOT_BAYS - 1) return 'That is off the plot.';
      if (s.spines.some((p) => Math.abs(p.bay - a.bay) < SPINE_GAP)) return `Spines need ${SPINE_GAP - 1} clear bays between them.`;
      if (occupied(s, 0, a.bay, 1)) return 'Something already stands there.';
      const no = pay(s, t.newSpineCost);
      if (no) return no;
      const p = newSpine(s, a.bay);
      s.spines.push(p);
      remember(s, { type: 'spine', id: p.id, a: -1, b: 0, cost: t.newSpineCost });
      return null;
    }
    case 'plate': {
      if (!whole(a.floor, a.x0, a.x1) || a.floor < 1 || a.floor >= FLOORS) return a.floor === 0 ? 'Deck 1 is the pier. It needs no plating.' : 'That is off the plot.';
      const lo = Math.max(0, Math.min(a.x0, a.x1)), hi = Math.min(PLOT_BAYS - 1, Math.max(a.x0, a.x1));
      const bits = spread(s, a.floor, lo, hi);
      const n = countBits(bits);
      if (n === 0) return s.spines.some((p) => p.top >= a.floor) ? 'Nothing holds that up. Decks reach 6 bays from a spine, and 2 past the deck below.' : 'Extend a spine to this deck first.';
      const no = pay(s, n * t.plateCost);
      if (no) return no;
      s.plates[a.floor] |= bits;
      remember(s, { type: 'plate', id: -1, a: a.floor, b: bits, cost: n * t.plateCost });
      return null;
    }
    case 'unplate': {
      if (!whole(a.floor, a.x0, a.x1) || a.floor < 1 || a.floor >= FLOORS) return 'That is off the plot.';
      let bits = 0;
      for (let b = Math.max(0, Math.min(a.x0, a.x1)); b <= Math.min(PLOT_BAYS - 1, Math.max(a.x0, a.x1)); b++) bits |= (1 << b) & s.plates[a.floor];
      return liftPlates(s, a.floor, bits);
    }
    case 'module': {
      const no = cannotPlace(s, a.kind, a.floor, a.x) ?? pay(s, t.modules[a.kind].cost);
      if (no) return no;
      const m = newModule(s, a.kind, a.floor, a.x, t.modules[a.kind].cost);
      if (m.arrivesAt >= 0) {
        // The very first household is already in a boat. Later ones take a little longer to hear.
        const first = !s.modules.some(isHome), slow = s.charter.clause === 'ownBoats' ? 1.6 : s.charter.clause === 'openPier' ? 0.6 : 1;
        m.arrivesAt = s.tick + (first ? 200 : Math.round((400 + ((m.id * 7919) % 900)) * slow));
      }
      s.modules.push(m);
      remember(s, { type: 'module', id: m.id, a: 0, b: 0, cost: m.cost });
      return null;
    }
    case 'ramp': {
      if (!whole(a.floor, a.x) || a.floor < 0 || a.floor + 1 >= FLOORS || a.x < 0 || a.x >= PLOT_BAYS) return 'That is off the plot.';
      for (const f of [a.floor, a.floor + 1]) {
        if (spineAt(s, f, a.x)) return 'A spine is in the way.';
        if (!isPlated(s, f, a.x)) return 'A ramp needs deck plating above and below.';
        if (occupied(s, f, a.x, 1)) return 'Something already stands there.';
      }
      const no = pay(s, t.rampCost);
      if (no) return no;
      const r = { id: s.nextId++, floor: a.floor, x: a.x, cost: t.rampCost, builtTick: s.tick };
      s.ramps.push(r);
      remember(s, { type: 'ramp', id: r.id, a: 0, b: 0, cost: r.cost });
      return null;
    }
    case 'remove': {
      const m = moduleById(s, a.module);
      if (!m) return 'It is already gone.';
      if (m.kind === 'hall') return 'The pier hall stays. It is the way in.';
      if (m.kind === 'crown') return 'The Lidbreaker is bolted down.';
      const owed = rehousing(s, m), back = refund(s, m.cost, m.builtTick);
      if (owed > s.cash + back) return `Rehousing this household costs ${owed} glim.`;
      const people = householdOf(s, m);
      if (owed > 0) s.trust[people[0].community] = Math.max(0, s.trust[people[0].community] - 2);
      s.cash += back - owed;
      removeModule(s, m);
      return null;
    }
    case 'removeRamp': {
      const r = s.ramps.find((q) => q.id === a.ramp);
      if (!r) return 'It is already gone.';
      dropRamp(s, r.id);
      s.cash += refund(s, r.cost, r.builtTick);
      return null;
    }
    case 'line': {
      const p = spineById(s, a.spine);
      if (!p || !whole(a.low, a.high)) return 'Lines run on a spine.';
      const low = Math.min(a.low, a.high), high = Math.max(a.low, a.high);
      if (low < 0 || high > p.top) return 'The spine does not reach that far.';
      if (high === low) return 'A line needs at least two decks.';
      const track = Array.from({ length: TRACKS }, (_, i) => i).find((i) => !clash(s, p.id, i, low, high));
      if (track === undefined) return 'Both tracks are taken along that stretch. Shorten a line, or raise another spine.';
      const cost = t.lineCost + t.cabCost, no = pay(s, cost);
      if (no) return no;
      const l = newLine(s, p.id, track, low, high, a.behaviour ?? 'sweep', cost);
      s.lines.push(l);
      remember(s, { type: 'line', id: l.id, a: 0, b: 0, cost });
      return null;
    }
    case 'reach': {
      const l = lineById(s, a.line), p = l && spineById(s, l.spine);
      if (!l || !p || !whole(a.low, a.high) || a.low < 0 || a.high > p.top || a.high <= a.low) return 'The spine does not reach that far.';
      if (clash(s, l.spine, l.track, a.low, a.high, l.id)) return 'Another line uses that part of the track.';
      setReach(s, l, a.low, a.high);
      return null;
    }
    case 'stop': {
      const l = lineById(s, a.line);
      if (!l || !whole(a.floor) || a.floor < l.low || a.floor > l.high) return 'The line does not run there.';
      if (l.behaviour === 'shuttle') return 'A shuttle stops only at its two ends.';
      if (!a.on && l.stops.length <= 2) return 'A line needs at least two stops.';
      if (a.on === l.stops.includes(a.floor)) return null;
      l.stops = a.on ? [...l.stops, a.floor].sort((x, y) => x - y) : l.stops.filter((f) => f !== a.floor);
      clearStops(s, l);
      return null;
    }
    case 'behaviour': {
      const l = lineById(s, a.line);
      if (!l || !['sweep', 'shuttle', 'freight', 'balance'].includes(a.behaviour)) return 'That line is gone.';
      if (a.behaviour === 'shuttle' || l.behaviour === 'shuttle') l.stops = stopsFor(l.low, l.high, a.behaviour);
      const freight = a.behaviour === 'freight' && l.behaviour !== 'freight';
      l.behaviour = a.behaviour;
      if (freight) for (const q of s.agents) if (!q.gone && !q.crate && q.via === 'line' && q.viaId === l.id) pullOut(s, q.id);
      clearStops(s, l);
      return null;
    }
    case 'cab': {
      const l = lineById(s, a.line);
      if (!l) return 'That line is gone.';
      if (l.cabs.length > l.high - l.low) return 'The track is full. Cabs can’t pass each other.';
      const no = pay(s, t.cabCost);
      if (no) return no;
      // It joins from the winch head, above the others.
      l.cabs.push({ pos: Math.max(l.high, l.cabs[l.cabs.length - 1].pos + 1), door: 0, hold: 0, load: [] });
      remember(s, { type: 'cab', id: l.id, a: 0, b: 0, cost: t.cabCost });
      return null;
    }
    case 'removeCab': {
      const l = lineById(s, a.line);
      if (!l) return 'That line is gone.';
      if (l.cabs.length <= 1) return 'A line needs a cab. Remove the line instead.';
      for (const id of [...l.cabs[l.cabs.length - 1].load]) pullOut(s, id);
      l.cabs.pop();
      return null;
    }
    case 'removeLine': {
      const l = lineById(s, a.line);
      if (!l) return 'That line is gone.';
      removeLine(s, l);
      s.cash += refund(s, l.cost, l.builtTick);
      return null;
    }
    case 'undo': {
      const before = [...s.undo], no = undo(s);
      if (no) s.undo = before; // a refusal changes nothing
      return no;
    }
    case 'bell': {
      const m = moduleById(s, a.module);
      if (!m || ![-1, 0, 1].includes(a.bell) || SHAPE[m.kind].crew[0] === 0) return 'There is no shift bell there.';
      m.bell = a.bell;
      for (const q of s.agents) if (isPerson(q) && q.work === m.id && s.tick < q.startAt - 400) planShift(s, q);
      return null;
    }
    case 'shed': {
      const m = moduleById(s, a.module);
      if (!m) return 'It is already gone.';
      m.shedFirst = a.first === true;
      return null;
    }
    case 'mend': {
      const m = moduleById(s, a.module);
      if (!m || m.condition > 95) return 'It is in good order already.';
      if (s.parts >= MEND_PARTS) s.parts -= MEND_PARTS;
      else { const no = pay(s, MEND_GLIM); if (no) return no; }
      m.condition = 100;
      return null;
    }
    case 'brownout':
      if (!['work', 'homes', 'pay'].includes(a.plan)) return 'Choose what goes dark.';
      s.power.plan = a.plan;
      return null;
    case 'water':
      if (s.water.high) return 'The water is already up.';
      if (a.plan !== 'shutter' && a.plan !== 'run') return 'Choose one or the other.';
      s.water.plan = a.plan;
      return null;
    case 'accept': {
      const p = s.promises.find((q) => q.id === a.promise);
      if (!p || p.accepted) return 'That offer is gone.';
      if (!canAccept(s)) return 'You can hold three promises at once.';
      p.accepted = true;
      return null;
    }
    case 'decline':
      if (!s.promises.some((q) => q.id === a.promise && !q.accepted)) return 'That offer is gone.';
      s.promises = s.promises.filter((q) => q.id !== a.promise);
      return null;
    case 'party': {
      if (!s.party || s.party.answer !== 'ask') return 'The moment has passed.';
      if (a.answer === 'fund') {
        const no = pay(s, PARTY_GLIM);
        if (no) return no;
        s.trust = s.trust.map((v) => Math.min(100, v + 3));
      }
      const floor = s.party.floor;
      for (const q of s.agents) if (isPerson(q) && q.home >= 0 && moduleById(s, q.home)?.floor === floor) q.patience = Math.max(0, Math.min(100, q.patience + (a.answer === 'fund' ? 12 : -4)));
      s.party.answer = a.answer;
      return null;
    }
    case 'advance':
      if (s.advance > 0) return 'Meridian wants the first one back before lending again.';
      s.advance = t.advanceOwed;
      s.cash += t.advanceGiven;
      return null;
    case 'buyBack': {
      if (!s.seized) return 'Every deck is yours.';
      const no = pay(s, s.seized.price);
      if (no) return no;
      s.seized = null;
      return null;
    }
    case 'reserve':
      if (!whole(a.parts) || a.parts < 0 || a.parts > 999) return 'Choose from 0 to 999.';
      s.reserve = a.parts;
      return null;
    case 'sign':
      if (!canSign(s)) return 'The charter has tests left to pass.';
      if (a.clause !== 'openPier' && a.clause !== 'ownBoats') return 'Choose a clause.';
      s.charter.clause = a.clause;
      s.charter.stage = 'signed';
      report(s, 'signed');
      return null;
    case 'raise': {
      const p = spineById(s, a.spine);
      if (s.charter.stage !== 'signed') return 'Sign the charter first.';
      if (s.modules.some((m) => m.kind === 'crown')) return 'The Lidbreaker is already going up.';
      if (!p || p.top < FLOORS - 1) return `The Lidbreaker sits on a spine that reaches deck ${FLOORS}.`;
      s.modules.push(newModule(s, 'crown', FLOORS - 1, p.bay, 0));
      report(s, 'crown');
      return null;
    }
    case 'drive':
      if (s.charter.stage !== 'signed' || !crownReady(s)) return 'The Lidbreaker is not finished.';
      s.charter.stage = 'through';
      s.charter.throughTick = s.tick;
      s.trust = s.trust.map((v) => Math.min(100, v + 10));
      for (const q of s.agents) if (isPerson(q)) q.patience = Math.min(100, q.patience + 30);
      report(s, 'through');
      return null;
    case 'tune': {
      const no = validateTuningPatch(a.patch);
      if (no) return no;
      applyTuning(s.tuning, a.patch);
      return null;
    }
  }
}

const countBits = (v: number): number => { let n = 0; for (let b = v; b; b &= b - 1) n++; return n; };

function liftPlates(s: SimState, floor: number, bits: number): string | null {
  if (bits === 0) return 'There is no plating there.';
  for (let b = 0; b < PLOT_BAYS; b++) if (bits & (1 << b) && occupied(s, floor, b, 1)) return 'Remove what stands on it first.';
  const plates = [...s.plates];
  plates[floor] &= ~bits;
  if (!stands({ spines: s.spines, plates })) return 'Something above or beyond it would fall.';
  s.plates = plates;
  for (const q of s.agents) if (!q.gone && q.floor === floor && q.act !== 'ride' && bits & (1 << Math.floor(q.x))) q.x = nearestSpine(s, floor, q.x);
  return null;
}
const nearestSpine = (s: SimState, floor: number, x: number): number =>
  s.spines.filter((p) => p.top >= floor).reduce((best: number, p) => (Math.abs(p.bay + 0.5 - x) < Math.abs(best - x) ? p.bay + 0.5 : best), Infinity);
function dropRamp(s: SimState, id: number): void {
  for (const q of s.agents) if (!q.gone && q.via === 'ramp' && q.viaId === id) pullOut(s, q.id);
  s.ramps = s.ramps.filter((q) => q.id !== id);
}

/** Take back the latest build, in full, while it is still recent. */
function undo(s: SimState): string | null {
  while (s.undo.length > 0) {
    const u = s.undo[s.undo.length - 1];
    if (s.tick - u.tick > UNDO_TICKS) { s.undo = []; break; }
    let done = false;
    if (u.type === 'module') {
      const m = moduleById(s, u.id);
      if (m) {
        for (const q of householdOf(s, m)) { depart(s, q); }
        removeModule(s, m); done = true;
      }
    } else if (u.type === 'ramp') { if (s.ramps.some((r) => r.id === u.id)) { dropRamp(s, u.id); done = true; } }
    else if (u.type === 'line') { const l = lineById(s, u.id); if (l) { removeLine(s, l); done = true; } }
    else if (u.type === 'cab') { const l = lineById(s, u.id); if (l && l.cabs.length > 1) { for (const id of [...l.cabs[l.cabs.length - 1].load]) pullOut(s, id); l.cabs.pop(); done = true; } }
    else if (u.type === 'plate') { const no = liftPlates(s, u.a, u.b & s.plates[u.a]); if (no && no !== 'There is no plating there.') return no; done = no === null; }
    else {
      const p = spineById(s, u.id);
      if (p) {
        const spines = u.a < 0 ? s.spines.filter((q) => q !== p) : s.spines.map((q) => (q === p ? { ...q, top: u.a } : q));
        if (!stands({ spines, plates: s.plates }) || s.modules.some((m) => m.kind === 'crown' && m.x === p.bay)) return 'Something is resting on that spine.';
        for (const l of s.lines) if (l.spine === p.id) { if (u.a < 1 || l.low >= u.a) removeLine(s, l); else if (l.high > u.a) setReach(s, l, l.low, u.a); }
        for (const q of s.agents) if (!q.gone && q.floor > Math.max(0, u.a) && Math.floor(q.x) === p.bay && q.act !== 'ride') { q.floor = Math.max(0, u.a); q.via = 'none'; if (q.act !== 'stay') q.act = 'walk'; }
        if (u.a < 0) s.spines = s.spines.filter((q) => q !== p); else p.top = u.a;
        done = true;
      }
    }
    s.undo.pop();
    if (done) { s.cash += u.cost; return null; }
  }
  return 'There is nothing recent to undo.';
}
