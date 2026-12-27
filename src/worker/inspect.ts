import { CAUSE_NAMES, COMMUNITY_NAMES, MODULE_NAMES, SHIFT_NAMES, deck, glim, lineName, payText, personName, plural, sentence } from '../names';
import { MEND_GLIM, MEND_PARTS, rehousing } from '../sim/actions';
import { ticksToSeconds } from '../sim/clock';
import { TICKS_PER_DAY } from '../sim/constants';
import { worstCause } from '../sim/people';
import { drawOf, tideAt } from '../sim/power';
import { reachable } from '../sim/routes';
import { isHome } from '../sim/spill';
import { householdOf, isPerson, isShuttered, moduleById } from '../sim/tower';
import { SHAPE, jobsOf } from '../sim/tuning';
import { CAUSES, type Agent, type Cause, type Module, type SimState } from '../sim/types';
import type { InspectorView, Selection } from './protocol';

/** The inspector opens with what is wrong, then why, then a link to the cause
 *  (GDD design pillar 4). */
export function inspect(s: SimState, sel: Selection): InspectorView | null {
  switch (sel.type) {
    case 'agent': { const a = s.agents[sel.id]; return a && !a.gone ? (a.crate ? crate(s, a) : person(s, a)) : null; }
    case 'module': { const m = moduleById(s, sel.id); return m ? room(s, m) : null; }
    case 'ramp': { const r = s.ramps.find((q) => q.id === sel.id); return r ? { title: 'Ramp', note: `Joins ${deck(r.floor)} and ${deck(r.floor + 1)}. Free to use.`, bad: false, rows: [], links: [], buttons: [{ label: 'Remove ramp', action: { type: 'removeRamp', ramp: r.id }, disabled: false }] } : null; }
    case 'line': case 'spine': return null; // the line editor shows these
  }
}
const label = (m: Module): string => `${MODULE_NAMES[m.kind].toLowerCase()} on ${deck(m.floor)}`;
const nameOfLine = (s: SimState, id: number): string => { const i = s.lines.findIndex((l) => l.id === id); return i < 0 ? 'a line that is gone' : lineName(i); };

/** Where the blame for a loss lies, as a link when it still exists. */
function blameLink(s: SimState, cause: Cause, id: number, floor: number): { label: string; to: Selection } | null {
  if (cause === 'wait' || cause === 'late' || cause === 'crowd') return s.lines.some((l) => l.id === id) ? { label: `Go to ${nameOfLine(s, id)}, ${deck(floor)}`, to: { type: 'line', id } } : null;
  const m = moduleById(s, id);
  return m ? { label: `Go to the ${label(m)}`, to: { type: 'module', id: m.id } } : null;
}

const DOING: Record<Agent['goal'], string> = { none: 'Taking a moment', home: 'Going home', work: 'Going to work', meal: 'Off to eat', bath: 'Off to the baths', city: 'Heading into the city', leave: 'Leaving for good', sitin: 'Sitting in', deliver: 'On a trolley' };
function doing(a: Agent): string {
  if (a.act === 'away') return 'Out in the city';
  if (a.act === 'queue') return `Waiting for a lift, ${Math.round(ticksToSeconds(a.wait))} seconds so far`;
  if (a.act === 'stay') return a.goal === 'home' ? 'At home' : a.goal === 'work' ? 'At work' : a.goal === 'meal' ? (a.seated ? 'Eating' : 'Waiting for a seat') : a.goal === 'bath' ? (a.seated ? 'In the baths' : 'Waiting for a place in the baths') : DOING[a.goal];
  return DOING[a.goal];
}
function person(s: SimState, a: Agent): InspectorView {
  const home = moduleById(s, a.home), job = moduleById(s, a.work), worst = worstCause(a), cause = CAUSES[worst];
  const lost = CAUSES.map((c, i) => [c, a.lost[i]] as const).filter(([, v]) => v >= 1).sort((p, q) => q[1] - p[1]);
  const links: InspectorView['links'] = [];
  for (const [c] of lost.slice(0, 2)) { const i = CAUSES.indexOf(c), to = blameLink(s, c, a.blame[i], a.blameFloor[i]); if (to && !links.some((l) => l.label === to.label)) links.push(to); }
  if (home) links.push({ label: `Go to their ${label(home)}`, to: { type: 'module', id: home.id } });
  if (job && job !== home) links.push({ label: `Go to their work, ${label(job)}`, to: { type: 'module', id: job.id } });
  const stuck = a.act === 'walk' && a.via === 'none' && a.lost[1] > 0 && a.floor !== a.dest;
  return {
    title: personName(s, a),
    note: stuck ? `Stuck on ${deck(a.floor)}. There is no lift or ramp to ${deck(a.dest)}.` : cause ? `Worn down today by ${CAUSE_NAMES[cause]}.` : a.patience >= 70 ? 'Getting on fine.' : 'Tired, but nothing went wrong today.',
    bad: stuck || a.patience < 40,
    rows: [
      ['Doing', doing(a)], ['Patience', `${Math.round(a.patience)} of 100`],
      ...lost.slice(0, 4).map(([c, v]): [string, string] => [sentence(CAUSE_NAMES[c]), `−${Math.round(v)}`]),
      ['Community', COMMUNITY_NAMES[a.community]], ['Lives', home ? sentence(deck(home.floor)) : 'Across the water'], ['Works', job ? `${MODULE_NAMES[job.kind]}, ${SHIFT_NAMES[a.shift].toLowerCase()}` : 'In the city'],
    ],
    links, buttons: [],
  };
}
function crate(s: SimState, a: Agent): InspectorView {
  const to = moduleById(s, a.place);
  return {
    title: 'Crate of Parts', bad: false, note: 'Weighs as much as five people. Coming down, it gives charge back.',
    rows: [['On', sentence(deck(a.floor))], ['Bound for', to ? MODULE_NAMES[to.kind] : 'Nowhere']], links: to ? [{ label: `Go to the ${label(to)}`, to: { type: 'module', id: to.id } }] : [], buttons: [],
  };
}

function room(s: SimState, m: Module): InspectorView {
  const t = s.tuning, n = t.modules[m.kind], rows: InspectorView['rows'] = [], links: InspectorView['links'] = [], buttons: InspectorView['buttons'] = [], wrong: string[] = [], w = m.spill;
  const blame = (id: number, text: (from: string) => string) => {
    const from = moduleById(s, id);
    if (!from) return;
    wrong.push(text(label(from)));
    if (from !== m && !links.some((l) => l.to.id === from.id)) links.push({ label: `Go to the ${label(from)}`, to: { type: 'module', id: from.id } });
  };
  const home = isHome(m), house = home ? householdOf(s, m) : [], crew = jobsOf(m.kind) > 0 ? s.agents.filter((a) => isPerson(a) && a.work === m.id) : [];
  const cut = m.kind !== 'crown' && !reachable(s, m.floor, m.x);
  if (cut) wrong.push('Nobody can reach it. It needs a lift stop or a ramp on this deck.');
  if (s.seized?.floor === m.floor) wrong.push('Meridian Grid holds this deck and takes what it earns.');
  if (isShuttered(s, m)) wrong.push(m.kind === 'tap' ? 'Sealed against high water, and still working.' : 'Shuttered until the water drops.');
  else if (m.dark) wrong.push('No power. The tower is using more charge than it can get.');
  if (home || jobsOf(m.kind) > 0) blame(w.leakFrom, (f) => (w.leakFrom === m.id ? 'It is worn enough to leak.' : `Water is dripping in from the ${f}.`));
  if (home && w.heat > 0) blame(w.heatFrom, (f) => `Too hot to sleep. The heat rises from the ${f}.`);
  if (home && w.noise > 0) blame(w.noiseFrom, (f) => `Noise carries along the deck from the ${f}.`);
  if (home && w.glow > 0) blame(w.glowFrom, (f) => `The sign of the ${f} shines in all evening.`);
  if (SHAPE[m.kind].needs > 0 && !cut && !m.open && !m.dark && !isShuttered(s, m)) wrong.push(crew.length === 0 ? 'Closed. It has no crew yet.' : `Closed for now. It opens with ${plural(SHAPE[m.kind].needs, 'crew member')} inside.`);
  if (m.turnedAway > 0) wrong.push(`${sentence(plural(m.turnedAway, 'person', 'people'))} gave up waiting for a seat today.`);
  if (m.kind === 'bathhouse' && w.heat === 0) wrong.push('Heating its own water. A fabricator one or two decks below would do that for free.');

  if (home) {
    rows.push(['Lived in by', house.length > 0 ? `${plural(house.length, 'person', 'people')}, ${COMMUNITY_NAMES[house[0].community]}` : cut ? 'Nobody' : 'A boat is on its way']);
    if (house.length > 0) rows.push(['Average patience', `${Math.round(house.reduce((q, a) => q + a.patience, 0) / house.length)} of 100`]);
    const low = [...house].sort((a, b) => a.patience - b.patience)[0];
    if (low && low.patience < 70) links.unshift({ label: `Meet ${personName(s, low)}, patience ${Math.round(low.patience)}`, to: { type: 'agent', id: low.id } });
  }
  if (jobsOf(m.kind) > 0) rows.push(['Crew', `${crew.length} of ${jobsOf(m.kind)}, ${crew.filter((a) => a.act === 'stay' && a.goal === 'work').length} here now`]);
  if (n.seats > 0) rows.push(['Seats taken', `${m.guests} of ${n.seats}`], ['Visits today', `${m.visits}, ${glim(m.takings)}`]);
  if (n.pay > 0) rows.push(['Paid at dawn', `${m.lastPaid} of ${n.pay} glim`]);
  if (n.pay > 0 && payText(m)) rows.push(['Because', payText(m)]);
  if (m.kind === 'hall') {
    rows.push(['Parts in store', String(s.parts)], ['Kept back from sale', String(s.reserve)]);
    buttons.push({ label: 'Keep 20 more Parts', action: { type: 'reserve', parts: s.reserve + 20 }, disabled: false }, { label: 'Sell every spare Part', action: { type: 'reserve', parts: 0 }, disabled: s.reserve === 0 });
  }
  if (m.kind === 'crown') rows.push(['Parts fitted', `${m.parts} of ${t.crownParts}`]);
  if (m.kind === 'turbine') rows.push(['Making now', `${Math.round(t.turbineCharge * tideAt(s) * (m.condition < 30 ? 0.5 : 1))} charge a day`]);
  if (m.kind === 'tap') rows.push(['Can buy', `${t.tapCharge} charge a day`]);
  if (m.kind === 'battery') rows.push(['All vaults hold', `${Math.round(s.power.stored)} charge`]);
  if (n.charge > 0) rows.push(['Uses', `${Math.round(drawOf(s, m))} charge a day`]);
  if (m.kind !== 'hall' && m.kind !== 'crown') {
    rows.push(['Condition', `${Math.round(m.condition)} of 100`]);
    if (SHAPE[m.kind].crew[0] > 0) for (const [bell, text] of [[-1, 'earlier'], [0, 'on time'], [1, 'later']] as const) if (m.bell !== bell) buttons.push({ label: bell === 0 ? 'Ring its shift bell on time' : `Ring its shift bell 15 seconds ${text}`, action: { type: 'bell', module: m.id, bell }, disabled: false });
    if (m.condition < 90) buttons.push({ label: s.parts >= MEND_PARTS ? 'Mend it with 1 crate of Parts' : `Mend it for ${MEND_GLIM} glim`, action: { type: 'mend', module: m.id }, disabled: s.parts < MEND_PARTS && s.cash < MEND_GLIM });
    if (n.charge > 0) buttons.push({ label: m.shedFirst ? 'Keep it lit with the rest' : 'Let it go dark first', action: { type: 'shed', module: m.id, first: !m.shedFirst }, disabled: false });
    const owed = rehousing(s, m), back = s.tick - m.builtTick <= TICKS_PER_DAY ? Math.round(m.cost * t.refund) : 0;
    buttons.push({ label: owed > 0 ? `Remove, rehousing costs ${owed} glim` : back > 0 ? `Remove, returns ${back} glim` : 'Remove', action: { type: 'remove', module: m.id }, disabled: owed > s.cash + back });
  }
  const bad = wrong.length > 0 && !(wrong.length === 1 && /Closed|Heating|Sealed/.test(wrong[0]));
  return { title: `${MODULE_NAMES[m.kind]}, ${deck(m.floor)}`, note: wrong.length > 0 ? wrong.slice(0, 3).join(' ') : 'All is well here.', bad, rows, links: links.slice(0, 4), buttons };
}
