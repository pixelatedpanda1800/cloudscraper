import { applyAction, type Action } from '../src/sim/actions';
import { canSign, crownReady, goodShare, ownShare } from '../src/sim/charter';
import { dayOf } from '../src/sim/clock';
import { FLOORS, TICKS_PER_DAY } from '../src/sim/constants';
import { worstCause } from '../src/sim/people';
import { canAccept } from '../src/sim/promises';
import { newGame } from '../src/sim/scenarios';
import { tick } from '../src/sim/sim';
import { CAUSES, type ModuleKind, type SimState } from '../src/sim/types';

/** Plays the chapter with a plain, sensible plan, to check that it can be won
 *  and how long that takes. Usage: npx tsx scripts/autoplay.ts [seed] [days] */

/** What goes on each deck, left of the spine (from the outside in), then right.
 *  Work below, bathhouse over its heat, homes above. */
const L = 'loft', N = 'noodle', S = 'stall';
type Row = [ModuleKind[], ModuleKind[]];
const DECKS: Record<number, Row> = {
  0: [[], []],
  1: [['fabricator', 'fabricator'], [N, S, 'fabricator']],
  2: [['bathhouse', 'battery', N], [L, L, L]],
  3: [[], []],
  4: [[L, L, L, L, L, L], [N, 'workshop', 'workshop']],
  5: [[L, L, L, L, L, L], [L, L, L, L, L, L]],
  6: [[L, L, L, L, L, L], [L, L, L, L, L, L]],
  7: [[L, L, L, L, L, S], [N, 'concourse', L, L]],
  8: [[L, L, L, L, L, L], [L, L, L, L, L, L]],
  9: [[L, L, L, L, L, L], [L, L, L, L, L, L]],
  10: [[L, L, L, L, L, S], [N, L, L, L, L, L]],
  11: [[L, L, L, L, L, L], [L, L, L, L, L, L]],
};
const WIDTH: Partial<Record<ModuleKind, number>> = { fabricator: 3, bathhouse: 3, battery: 2, workshop: 2, concourse: 3 };

/** The order things are bought in: cheap homes first, then what they need. */
function plan(): Action[] {
  const out: Action[] = [], at = (kind: ModuleKind, floor: number, x: number) => out.push({ type: 'module', kind, floor, x });
  const deck = (f: number, skip: ModuleKind[] = [], only?: ModuleKind[]) => {
    const [left, right] = DECKS[f];
    let x = 13;
    for (const k of [...left].reverse()) { x -= WIDTH[k] ?? 1; if (!skip.includes(k) && (!only || only.includes(k))) at(k, f, x); }
    x = 14;
    for (const k of right) { if (!skip.includes(k) && (!only || only.includes(k))) at(k, f, x); x += WIDTH[k] ?? 1; }
  };
  const lay = (f: number, a: number, b: number) => out.push({ type: 'plate', floor: f, x0: a, x1: b });
  const spine = (top: number) => out.push({ type: 'spine', spine: 1, top });
  const cab = (line: number) => out.push({ type: 'cab', line }), line = (low: number, high: number, sp = 1) => out.push({ type: 'line', spine: sp, low, high });
  spine(3); lay(1, 14, 19); lay(2, 14, 18); lay(3, 11, 15);
  line(0, 3); at('tap', 0, 16);
  for (const x of [14, 15, 16, 17]) at(L, 2, x);
  at(N, 1, 14); at(S, 1, 15);
  for (const x of [12, 14, 11, 15]) at(L, 3, x);
  at(L, 2, 18); cab(0); lay(3, 7, 19); at('turbine', 0, 0);
  for (const x of [10, 9, 8, 7, 16, 17, 18, 19]) at(L, 3, x);
  at('fabricator', 1, 16); at('turbine', 0, 1); lay(1, 7, 12); lay(2, 7, 12); at(N, 2, 12); at('bathhouse', 2, 7); at('fabricator', 1, 7);
  spine(5); lay(4, 7, 19); deck(4); at('turbine', 0, 2); at('tap', 0, 17); line(0, 5); cab(1); lay(5, 7, 19); deck(5); at('fabricator', 1, 10); at('battery', 2, 10);
  // A second spine before the tower gets tall, then both climb together.
  out.push({ type: 'newSpine', bay: 6 }); const two = -1;
  out.push({ type: 'spine', spine: two, top: 6 }); line(0, 6, two); cab(2); at('turbine', 0, 3);
  for (let f = 6; f < FLOORS; f++) {
    spine(f); if (f > 6) out.push({ type: 'spine', spine: two, top: f });
    lay(f, 7, 19); at('turbine', 0, f - 2);
    if (f === 7) { line(0, 7, two); cab(3); }
    if (f === 8) { at('tap', 0, 18); cab(0); cab(1); }
    if (f === 9) { cab(2); cab(3); at('battery', 0, 19); }
    deck(f);
  }
  return out;
}

export function autoplay(seed: number, days: number, log = false, intensity = 1): { state: SimState; won: number; signed: number; dry: number } {
  const s = newGame('pier', seed, intensity), todo = plan();
  let won = -1, signed = -1, dry = 0, last = 0;
  const done: { tick: number; action: Action }[] = [];
  const go = (a: Action): string | null => { const no = applyAction(s, a); if (!no) { done.push({ tick: s.tick, action: a }); } return no; };
  while (s.tick < days * TICKS_PER_DAY && won < 0) {
    if (s.tick % 40 === 0) {
      for (let guard = 0; guard < 30 && todo.length > 0; guard++) {
        let a = todo[0];
        if (a.type === 'cab') a = { type: 'cab', line: s.lines[a.line].id };
        if ('spine' in a && a.spine < 0) a = { ...a, spine: s.spines[1].id };
        const no = go(a);
        if (no?.startsWith('That costs')) break;
        if (no && log) console.log(`  refused ${JSON.stringify(a)}: ${no}`);
        if (!no) { dry = Math.max(dry, s.tick - last); last = s.tick; }
        todo.shift();
      }
      for (const p of s.promises) if (!p.accepted && canAccept(s) && ['meal', 'homes', 'bath', 'jobs', 'wait'].includes(p.kind)) go({ type: 'accept', promise: p.id });
      if (s.party?.answer === 'ask') go({ type: 'party', answer: 'fund' });
      if (s.seized) go({ type: 'buyBack' });
      if (canSign(s)) { go({ type: 'sign', clause: 'ownBoats' }); signed = s.tick; }
      if (s.charter.stage === 'signed') { go({ type: 'raise', spine: 1 }); if (crownReady(s)) { go({ type: 'drive' }); won = s.tick; } }
    }
    const day = dayOf(s.tick);
    tick(s);
    if (log && dayOf(s.tick) !== day) {
      const r = s.history[s.history.length - 1], causes = new Map<string, number>();
      for (const a of s.agents) if (!a.gone && !a.crate) { const c = worstCause(a); if (c >= 0) causes.set(CAUSES[c], (causes.get(CAUSES[c]) ?? 0) + 1); }
      console.log(`day ${String(day + 1).padStart(2)}  ${String(Math.round(s.cash)).padStart(5)} glim (+${r.income} rent ${r.rent} work ${r.work} visits ${Math.round(r.visits)} parts ${r.goods}, grid ${Math.round(r.gridBill)})  people ${r.people}  own ${Math.round(ownShare(r) * 100)}% of ${Math.round(r.own + r.bought)}  good ${Math.round(goodShare(r) * 100)}% of ${r.trips}  wait ${(r.waited / Math.max(1, r.boarded) / 20).toFixed(1)}s  patience ${r.patience.toFixed(0)}  trust ${s.trust.map((v) => v.toFixed(0)).join('/')}  dark ${Math.round(r.dark)}  hungry ${r.missedMeals}  passed ${s.charter.passed.map(Number).join('')} ${s.charter.stage}  left to buy ${todo.length}`);
    }
  }
  return { state: s, won, signed, dry };
}

declare const process: { argv: string[] };
if (process.argv[1]?.endsWith('autoplay.ts')) {
  const r = autoplay(Number(process.argv[2] ?? 20261227), Number(process.argv[3] ?? 30), true);
  console.log(`signed day ${r.signed < 0 ? 'never' : dayOf(r.signed) + 1}, through the Lid day ${r.won < 0 ? 'never' : dayOf(r.won) + 1}, longest time without a purchase ${Math.round(r.dry / 20)} seconds`);
}
