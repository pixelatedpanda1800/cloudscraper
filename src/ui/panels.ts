import { BEHAVIOUR_NAMES, BEHAVIOUR_NOTES, CLAUSES, COMMUNITY_NAMES, deck, glim, lineName, plural, sentence, type TallyView } from '../names';
import type { Action } from '../sim/actions';
import { FLOORS } from '../sim/constants';
import type { Behaviour, Clause } from '../sim/types';
import type { Hud, InspectorView, Selection, Structure } from '../worker/protocol';
import { act, el, redraw } from './dom';

/** The side panels. Each is drawn from the latest picture of the tower and
 *  sends actions back; none of them remembers anything about the game. */
export interface Desk { act: (a: Action) => void; select: (s: Selection | null, show?: boolean) => void; go: (floor: number) => void; close: () => void }

const head = (title: string, close: () => void): HTMLElement => el('div', { className: 'head' }, el('h2', { textContent: title }), act('close', 'Close', close));
const facts = (rows: [string, string][]): HTMLElement => el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
const seconds = (n: number): string => `${n.toFixed(1)} seconds`;

export function drawInspector(panel: HTMLElement, v: InspectorView, desk: Desk): void {
  redraw(panel, v, () => [
    head(v.title, desk.close),
    el('p', { className: v.bad ? 'why bad' : 'why', textContent: v.note }),
    v.links.length > 0 && el('div', { className: 'acts' }, ...v.links.map((l, i) => act(`link${i}`, l.label, () => desk.select(l.to, true), { className: 'link' }))),
    facts(v.rows),
    el('div', { className: 'acts' }, ...v.buttons.map((b, i) => act(`act${i}`, b.label, () => desk.act(b.action), { disabled: b.disabled }))),
  ]);
}

// ---------- Lines
const HOURS = Array.from({ length: 24 }, (_, i) => (i + 6) % 24);
function waitGraph(byHour: number[]): HTMLElement {
  const most = Math.max(20, ...byHour);
  return el('figure', {},
    el('figcaption', { textContent: 'Average wait by hour today, from dawn' }),
    el('div', { className: 'graph', role: 'img', ariaLabel: `Longest hourly average ${seconds(Math.max(...byHour))}` }, ...byHour.map((v, i) => {
      const bar = el('i', { title: `${HOURS[i]}:00, ${seconds(v)}`, className: v >= 16 ? 'bad' : v >= 8 ? 'mid' : '' });
      bar.style.height = `${(v / most) * 100}%`;
      return bar;
    })),
    el('div', { className: 'scale' }, ...['06', '12', '18', '00', `tallest ${seconds(Math.max(...byHour))}`].map((t) => el('span', { textContent: t }))));
}

export function drawLines(panel: HTMLElement, s: Structure, hud: Hud, sel: Selection, desk: Desk): void {
  const spine = s.spines.find((p) => p.id === (sel.type === 'line' ? s.lines.find((l) => l.id === sel.id)?.spine : sel.id));
  if (!spine) return;
  const here = s.lines.map((l, i) => ({ l, i, n: hud.lines[i] })).filter((q) => q.l.spine === spine.id);
  const stage = hud.stage === 'signed' && !hud.crown;
  redraw(panel, { spine, here: here.map(({ l, n }) => [l, n && { ...n, spent: Math.round(n.spent), returned: Math.round(n.returned), waitSec: n.waitSec.toFixed(1), byHour: n.byHour.map((v) => v.toFixed(1)) }]), sel, stage, rich: hud.cash >= s.tuning.cabCost }, () => {
    const chosen = here.find((q) => q.l.id === sel.id && sel.type === 'line') ?? here[0];
    const out: (HTMLElement | false)[] = [
      head(`Spine, decks 1 to ${spine.top + 1}`, desk.close),
      here.length === 0 && el('p', { className: 'why', textContent: spine.top > 0 ? 'Two empty tracks. Choose Lift line, then drag along this spine.' : 'Extend it, then hang decks and lift lines on it.' }),
      stage && act('raise', spine.top >= FLOORS - 1 ? 'Raise the Lidbreaker here' : `Reach deck ${FLOORS} to raise the Lidbreaker here`, () => desk.act({ type: 'raise', spine: spine.id }), { disabled: spine.top < FLOORS - 1, className: 'main' }),
      here.length > 1 && el('div', { className: 'tabs' }, ...here.map(({ l, i }) => act(`tab${l.id}`, lineName(i), () => desk.select({ type: 'line', id: l.id }), { on: l === chosen?.l }))),
    ];
    if (!chosen) return out;
    const { l, i, n } = chosen, floors = Array.from({ length: l.high - l.low + 1 }, (_, k) => l.high - k);
    const reach = (low: number, high: number) => desk.act({ type: 'reach', line: l.id, low, high });
    out.push(
      el('h3', { textContent: `${lineName(i)}, ${deck(l.low)} to ${deck(l.high)}` }),
      n ? facts([['Waiting now', plural(n.waiting, 'person', 'people')], ['Average wait today', seconds(n.waitSec)], ['Charge spent', String(Math.round(n.spent))], ['Charge returned', String(Math.round(n.returned))]]) : false,
      n && n.boarded > 0 ? waitGraph(n.byHour) : false,
      el('h3', { textContent: 'How it runs' }),
      el('div', { className: 'tabs' }, ...(Object.keys(BEHAVIOUR_NAMES) as Behaviour[]).map((b) => act(`b-${b}`, BEHAVIOUR_NAMES[b], () => desk.act({ type: 'behaviour', line: l.id, behaviour: b }), { on: b === l.behaviour, title: BEHAVIOUR_NOTES[b] }))),
      el('p', { className: 'small', textContent: BEHAVIOUR_NOTES[l.behaviour] }),
      el('h3', { textContent: 'Stops, by deck' }),
      el('div', { className: 'stops' }, ...floors.map((f) => { const on = l.stops.includes(f), b = act(`stop${f}`, String(f + 1), () => desk.act({ type: 'stop', line: l.id, floor: f, on: !on }), { on, disabled: l.behaviour === 'shuttle' }); b.ariaLabel = `Stop at ${deck(f)}`; return b; })),
      el('h3', { textContent: 'Reach' }),
      el('div', { className: 'tabs' },
        act('up', 'Top up', () => reach(l.low, l.high + 1), { disabled: l.high >= spine.top }), act('down', 'Top down', () => reach(l.low, l.high - 1), { disabled: l.high - l.low < 2 }),
        act('lowdown', 'Bottom down', () => reach(l.low - 1, l.high), { disabled: l.low <= 0 }), act('lowup', 'Bottom up', () => reach(l.low + 1, l.high), { disabled: l.high - l.low < 2 })),
      el('h3', { textContent: `${sentence(plural(l.cabs, 'cab'))}` }),
      el('div', { className: 'tabs' }, act('cab', `Add a cab, ${glim(s.tuning.cabCost)}`, () => desk.act({ type: 'cab', line: l.id }), { disabled: hud.cash < s.tuning.cabCost }), act('nocab', 'Remove a cab', () => desk.act({ type: 'removeCab', line: l.id }), { disabled: l.cabs < 2 })),
      el('div', { className: 'acts' }, act('gone', 'Remove this line', () => desk.act({ type: 'removeLine', line: l.id }))),
    );
    return out;
  });
}

// ---------- The charter
const TESTS = ['Power', 'Flow', 'Trust'];
export function drawCharter(panel: HTMLElement, hud: Hud, s: Structure, desk: Desk): void {
  const tall = s.spines.find((p) => p.top >= FLOORS - 1);
  redraw(panel, [hud.tests, hud.stage, hud.clause, hud.canSign, hud.crown, tall?.id, hud.worst, hud.lines.length], () => {
    const clause = CLAUSES[hud.clause as Exclude<Clause, 'none'>];
    return [
      head(hud.stage === 'through' ? 'Charter 1, kept' : 'Charter 1: break the Lid', desk.close),
      ...(hud.stage === 'building' ? hud.tests.map((t, i) => el('section', { className: t.passed ? 'test done' : 'test' },
        el('h3', { textContent: t.passed ? `${TESTS[i]}, passed` : t.need > 1 ? `${TESTS[i]}, ${t.streak} of ${t.need} days` : TESTS[i] }),
        el('p', { textContent: t.goal }), el('p', { className: 'small', textContent: `${t.now}.` }))) : []),
      hud.stage === 'building' && !hud.canSign && el('p', { className: 'why', textContent: 'Pass all three, then sign the charter and choose one clause.' }),
      ...(hud.canSign ? [el('p', { className: 'why', textContent: 'All three passed. Choose one clause. It lasts for good.' }),
        ...(Object.keys(CLAUSES) as (keyof typeof CLAUSES)[]).map((c) => el('div', { className: 'acts' }, act(`sign-${c}`, `Sign with ${CLAUSES[c].name}`, () => desk.act({ type: 'sign', clause: c }), { className: 'main' }), el('p', { className: 'small', textContent: CLAUSES[c].note })))] : []),
      clause ? el('p', { className: 'small', textContent: `${clause.name}: ${clause.note}` }) : false,
      ...(hud.stage === 'signed' ? [
        el('p', { className: 'why', textContent: hud.crown ? 'Fabricators send Parts up to the Lidbreaker. Every crate rides a lift.' : `The Lidbreaker sits on a spine that reaches deck ${FLOORS}.` }),
        hud.crown ? el('progress', { max: hud.crown.need, value: hud.crown.parts, ariaLabel: 'Parts fitted' }) : false,
        hud.crown ? el('p', { textContent: `${hud.crown.parts} of ${hud.crown.need} Parts fitted` }) : false,
        hud.crown ? act('drive', 'Drive it through the Lid', () => desk.act({ type: 'drive' }), { className: 'main', disabled: hud.crown.parts < hud.crown.need }) : act('raise', 'Raise the Lidbreaker', () => tall && desk.act({ type: 'raise', spine: tall.id }), { className: 'main', disabled: !tall }),
      ] : []),
      hud.stage === 'through' && el('p', { className: 'why', textContent: 'The Sump has daylight. The Rainbelt is above, and that is the next chapter. This tower is yours to keep running.' }),
      hud.worst.length > 0 && el('h3', { textContent: 'Worst journeys today' }),
      el('div', { className: 'acts' }, ...hud.worst.slice(0, 4).map((j, i) => act(`j${i}`, `${j.who}: ${j.text}`, () => desk.select({ type: 'agent', id: j.agent }, true), { className: 'link' }))),
    ];
  });
}

// ---------- Right-hand column: what people ask for and what needs an answer
export function drawAsks(panel: HTMLElement, hud: Hud, s: Structure, desk: Desk): void {
  const { power: p, water: w } = hud, held = hud.promises.filter((q) => q.accepted).length, broke = hud.cash < 120 && hud.advance === 0;
  const short = p.short > 1, soon = !w.high && w.days <= 1;
  redraw(panel, [hud.guide, hud.promises, held, hud.party, hud.sitin, hud.seized, hud.advance > 0, broke, short, short && Math.round(p.short / 10), p.plan, soon, w.days, w.plan, hud.cash >= (hud.seized?.price ?? 0)], () => {
    const cards: (HTMLElement | false)[] = [];
    const card = (who: string, text: string, bad: boolean, ...rest: (HTMLElement | false)[]) => cards.push(el('section', { className: bad ? 'card bad' : 'card' }, el('h3', { textContent: who }), el('p', { textContent: text }), ...rest));
    const pick = (...b: HTMLElement[]) => el('div', { className: 'tabs' }, ...b);
    if (hud.guide) card('Odalys Venn', `“${hud.guide.text}”`, false, el('p', { className: 'small', textContent: hud.guide.hint }));
    if (short) card('Not enough charge', `The tower wants ${Math.round(p.short)} more charge a day than it has. What goes dark?`, true, pick(
      act('br-work', 'Workplaces first', () => desk.act({ type: 'brownout', plan: 'work' }), { on: p.plan === 'work' }), act('br-homes', 'Homes first', () => desk.act({ type: 'brownout', plan: 'homes' }), { on: p.plan === 'homes' }), act('br-pay', 'Buy it dear', () => desk.act({ type: 'brownout', plan: 'pay' }), { on: p.plan === 'pay' })));
    if (soon) card('High water', `${w.days === 0 ? 'It comes today.' : 'It comes at next dawn.'} Shutter deck 1 to keep it dry, or leave it open: turbines run at double strength, but everything there gets soaked.`, false, pick(
      act('w-shut', 'Shutter deck 1', () => desk.act({ type: 'water', plan: 'shutter' }), { on: w.plan === 'shutter' }), act('w-run', 'Leave it open', () => desk.act({ type: 'water', plan: 'run' }), { on: w.plan === 'run' })));
    if (hud.sitin) card(`${COMMUNITY_NAMES[hud.sitin.community]} are sitting in`, `They have sat down on ${deck(hud.sitin.floor)} over ${hud.sitin.why}. They will get up when their trust recovers.`, true, act('sit', 'Show me', () => desk.go(hud.sitin!.floor)));
    if (hud.party) card('Suri Tallow', `“They want lanterns on ${deck(hud.party.floor)} tonight. Sixty glim and everyone remembers it.”`, false, pick(act('party', 'Pay for it', () => desk.act({ type: 'party', answer: 'fund' }), { disabled: hud.cash < 60 }), act('quiet', 'Ask for quiet', () => desk.act({ type: 'party', answer: 'quiet' }))));
    if (hud.seized) card('Corwin Slate', `Meridian Grid holds ${deck(hud.seized.floor)} and keeps what it earns.`, true, act('buy', `Buy it back, ${glim(hud.seized.price)}`, () => desk.act({ type: 'buyBack' }), { disabled: hud.cash < hud.seized.price }));
    if (broke) card('Corwin Slate', `“Short this week? Take ${glim(s.tuning.advanceGiven)}. Meridian only wants ${glim(s.tuning.advanceOwed)} back, within ${s.tuning.advanceDays} days.”`, false, act('adv', 'Take the advance', () => desk.act({ type: 'advance' })));
    if (hud.promises.length > 0) cards.push(el('h2', { textContent: `Promises, ${held} of 3 held` }));
    for (const q of hud.promises) card(COMMUNITY_NAMES[q.community], q.text, false, el('p', { className: 'small', textContent: `${q.accepted ? '' : `${q.voice} `}${sentence(q.due)}${q.status ? `. ${sentence(q.status)}` : ''}.` }),
      !q.accepted && pick(act(`yes${q.id}`, 'Promise it', () => desk.act({ type: 'accept', promise: q.id }), { disabled: held >= 3 }), act(`no${q.id}`, 'Not now', () => desk.act({ type: 'decline', promise: q.id }))));
    return cards;
  });
}

// ---------- The Tally: the dawn page of a neighbourhood newsletter
export function drawTally(panel: HTMLElement, t: TallyView, stop: boolean, setStop: (on: boolean) => void, done: () => void): void {
  const box = el('input', { type: 'checkbox', checked: stop, onchange: () => setStop(box.checked) });
  const parts = ([['Rent', t.rent], ['Work', t.work], ['Visits', t.visits], ['Parts sold', t.goods], ['Grid bill', -t.gridBill]] as [string, number][]).filter(([, v]) => Math.round(v) !== 0);
  panel.replaceChildren(
    el('header', {}, el('h2', { textContent: 'The Tally' }), el('p', { textContent: `Pier Nine, dawn after day ${t.day}` })),
    el('p', { className: 'sum' }, `${glim(t.income)} in`, el('span', { textContent: plural(t.people, 'person belongs', 'people belong') + ' here' })),
    facts(parts.map(([k, v]) => [k, `${v < 0 ? '−' : ''}${Math.abs(Math.round(v)).toLocaleString('en-US')}`])),
    el('p', { className: 'better' }, el('b', { textContent: 'Better ' }), t.better), el('p', { className: 'worse' }, el('b', { textContent: 'Worse ' }), t.worse),
    el('footer', {}, act('go', 'Start the day', done, { className: 'main' }), el('label', {}, box, 'Pause for the Tally')),
  );
}
