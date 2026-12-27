import { CAST_BRAM, CAST_ODALYS, CAST_SURI } from './sim/people';
import { hashJitter } from './sim/rng';
import type { Agent, Behaviour, Cause, Clause, DayRecord, Module, ModuleKind, News, Pledge, SimState } from './sim/types';
import { ownShare } from './sim/charter';

/** Every word the player reads that comes out of the simulation. */

export const MODULE_NAMES: Record<ModuleKind, string> = {
  hall: 'Pier hall', loft: 'Capsule loft', workshop: 'Live-in workshop', stall: 'Repair stall', fabricator: 'Fabricator', noodle: 'Noodle counter',
  bathhouse: 'Bathhouse', tap: 'Grid tap', turbine: 'Tide turbine', battery: 'Battery vault', concourse: 'Concourse', crown: 'Lidbreaker',
};
export const MODULE_NOTES: Record<ModuleKind, string> = {
  hall: 'The way in from the city. Parts are sold here at dawn.',
  loft: 'Home for four. Cheap and cramped, so patience recovers slowly.',
  workshop: 'Three people live and work here. No commute, but noisy by day.',
  stall: 'Three shifts of one. Mends worn modules within 3 decks.',
  fabricator: 'Turns scrap into Parts. Heats the 2 decks above and is loud along its own.',
  noodle: 'Eight seats. Opens with 2 crew inside. Its sign keeps close neighbours awake.',
  bathhouse: 'The best rest there is. Cheap to run on the heat of a fabricator below.',
  tap: 'Buys up to 150 charge a day from Meridian Grid.',
  turbine: 'About 120 charge a day from the tide. Deck 1 only.',
  battery: 'Holds 400 charge for the short hours.',
  concourse: 'Room to change lines without a crush.',
  crown: 'Sixty Parts and one good push.',
};
export const COMMUNITY_NAMES = ['Tidefolk', 'Shiftworks'];
export const BEHAVIOUR_NAMES: Record<Behaviour, string> = { sweep: 'Sweep', shuttle: 'Shuttle', freight: 'Freight', balance: 'Balance' };
export const BEHAVIOUR_NOTES: Record<Behaviour, string> = {
  sweep: 'Runs end to end, stopping where asked.',
  shuttle: 'Runs between its two ends only. Good for crossing a tall tower.',
  freight: 'Crates only. Waits for a full load.',
  balance: 'Holds a climbing cab until another comes down, and gets more charge back.',
};
export const SHIFT_NAMES = ['Early shift', 'Late shift', 'Night shift'];
export const CLAUSES: Record<Exclude<Clause, 'none'>, { name: string; note: string }> = {
  openPier: { name: 'Open Pier', note: 'New homes fill faster and visitors pay 15% more.' },
  ownBoats: { name: 'Own Boats', note: 'Fabricators make half as many Parts again, but new homes fill slowly.' },
};
export const CAUSE_NAMES: Record<Cause, string> = {
  wait: 'waiting for a lift', stranded: 'no way through', crowd: 'changing lines in a corridor', late: 'missing the shift bell', hungry: 'missing a meal', heat: 'heat at home', noise: 'noise at home',
  glow: 'a bright sign outside', leak: 'leaks', dark: 'no power at home', wading: 'wading on deck 1', smog: 'smog outside', promise: 'a broken promise',
};

const FIRST = ['Ansa', 'Beck', 'Calla', 'Dov', 'Esme', 'Fenn', 'Gida', 'Hollis', 'Ines', 'Joss', 'Kiran', 'Lund', 'Maren', 'Nilo', 'Orla', 'Pim', 'Quill', 'Rada', 'Sefa', 'Tamsin', 'Ulla', 'Varro', 'Wren', 'Yana', 'Zeno', 'Imre', 'Lotte', 'Osei', 'Petra', 'Ravi'];
const LAST = ['Tarn', 'Voss', 'Calder', 'Mbeki', 'Hask', 'Oduya', 'Lind', 'Sorrel', 'Quay', 'Brandt', 'Iwu', 'Marsh', 'Teller', 'Nakash', 'Roe', 'Stroud', 'Vane', 'Okafor', 'Pike', 'Dunmore', 'Ferrow', 'Gant', 'Selby', 'Yarrow'];
const CAST: Record<number, string> = { [CAST_ODALYS]: 'Odalys Venn', [CAST_SURI]: 'Suri Tallow', [CAST_BRAM]: 'Bram Okonjo-Reyes' };
export function personName(s: SimState, a: Agent): string {
  if (a.crate) return 'Crate of Parts';
  if (a.cast >= 0) return CAST[a.cast];
  const key = a.id * 31 + a.since;
  return `${FIRST[Math.floor(hashJitter(s.seed, key, 0, 71) * FIRST.length)]} ${LAST[Math.floor(hashJitter(s.seed, key, 0, 72) * LAST.length)]}`;
}

export const glim = (n: number): string => `${Math.round(n).toLocaleString('en-US')} glim`;
/** Floor 0 is deck 1 (GDD §3.1). */
export const deck = (floor: number): string => `deck ${floor + 1}`;
export const lineName = (index: number): string => `Line ${String.fromCharCode(65 + (index % 26))}`;
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const sentence = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

export function promiseText(p: Pick<Pledge, 'kind' | 'floor' | 'n'>): string {
  switch (p.kind) {
    case 'meal': return `A noodle counter open within a deck of the homes on ${deck(p.floor)}`;
    case 'bath': return 'An open bathhouse that runs on waste heat';
    case 'wait': return 'A whole day when nobody waits 25 seconds for a lift';
    case 'quiet': return `A day with no heat, noise, glare or leaks in the homes on ${deck(p.floor)}`;
    case 'jobs': return `${p.n} people at work on the lowest three decks`;
    case 'light': return `${p.n} days running with every module lit`;
    case 'homes': return `${p.n} homes lived in`;
    case 'mend': return `Every module on deck 1 mended to ${p.n} or better`;
  }
}
export const PROMISE_VOICE: Record<Pledge['kind'], string> = {
  meal: '“We eat cold food standing up. Fix that.”', bath: '“My shoulders have not been warm since spring.”', wait: '“I gave the bell my morning. The lift took the rest.”', quiet: '“I would like to sleep. That is the whole request.”',
  jobs: '“Work by the water. It’s what we know.”', light: '“I can weld in the dark. I would rather not.”', homes: '“My cousins are still on a raft.”', mend: '“The tide leaves its marks. Rub them out.”',
};
export const DUE = (days: number): string => (days <= 1 ? 'by next dawn' : `within ${days} days`);

/** One line of news, spoken by whoever would say it. */
export function newsText(s: SimState, n: News): { who: string; text: string } {
  const c = COMMUNITY_NAMES[n.a] ?? 'Everyone';
  const p = { kind: n.text as Pledge['kind'], floor: n.b, n: 0 };
  switch (n.kind) {
    case 'left': return { who: 'Moth', text: `A household has left ${deck(Number(n.text))}. Reason given: ${CAUSE_NAMES[(['wait', 'stranded', 'crowd', 'late', 'hungry', 'heat', 'noise', 'glow', 'leak', 'dark', 'wading', 'smog', 'promise'] as Cause[])[n.b]] ?? 'they had lost faith in the tower'}.` };
    case 'brownout': return { who: 'Moth', text: `${sentence(plural(n.b, 'module'))} dark. ${n.b === 1 ? 'It has' : 'They have'} noticed.` };
    case 'lit': return { who: 'Moth', text: 'Lights on. All of them.' };
    case 'highwater': return { who: 'Odalys', text: n.a ? 'Water’s up. Turbines are running flat out. Mind your boots.' : 'Water’s up. Deck 1 is shuttered until tomorrow’s dawn.' };
    case 'receded': return { who: 'Odalys', text: n.a ? 'Water’s down. It left six crates of scrap, and a mess. Mend deck 1.' : 'Water’s down, and deck 1 stayed dry.' };
    case 'kept': return { who: c, text: `You said it and you did it. (${sentence(p.kind === 'homes' || p.kind === 'jobs' || p.kind === 'light' || p.kind === 'mend' ? KEPT[p.kind] : promiseText(p))})` };
    case 'broken': return { who: c, text: 'You gave your word, and the day came and went.' };
    case 'offer': return { who: c, text: 'We have something to ask.' };
    case 'worn': { const m = s.modules.find((q) => q.id === n.a); return { who: 'Moth', text: m ? `${MODULE_NAMES[m.kind]} on ${deck(m.floor)} is dripping on whatever is below it.` : 'Something was dripping. It is gone now.' }; }
    case 'sitin': return { who: c, text: `We are sitting down on ${deck(n.b)} until someone listens.` };
    case 'seized': return { who: 'Corwin Slate', text: `Meridian Grid is now looking after ${deck(n.a)} for you. Do buy it back when convenient.` };
    case 'repaid': return { who: 'Corwin Slate', text: 'Paid in full. How disappointing. Come back any time.' };
    case 'test': return { who: 'Odalys', text: `${['Power', 'Flow', 'Trust'][n.a]} test passed. Write that down.` };
    case 'signed': return { who: 'Odalys', text: 'Signed. Now we build something to put through that ceiling.' };
    case 'crown': return { who: 'Bram', text: 'She wants sixty Parts, and every one goes up by lift.' };
    case 'through': return { who: 'Everyone', text: 'Oh. It’s blue.' };
    case 'party': return { who: 'Suri', text: `They are putting lanterns up on ${deck(n.a)}. Somebody is going to ask you for money.` };
    case 'regular': { const a = s.agents[n.a]; return { who: 'Suri', text: a && !a.gone ? `${personName(s, a)} has been here twenty days now. That makes them a regular.` : 'One of the regulars has moved on.' }; }
    default: return { who: 'Moth', text: 'Noted.' };
  }
}
const KEPT: Record<string, string> = { homes: 'Homes for more families', jobs: 'Work near the water', light: 'The lights stayed on', mend: 'Deck 1 is mended' };

/** Why a module paid what it did. */
export function payText(m: Module): string {
  switch (m.lastWhy) {
    case 'new': return m.lastPaid > 0 ? 'Part of a day' : 'Nothing yet';
    case 'empty': return 'Nobody lives there yet';
    case 'dark': return 'It was dark for part of the day';
    case 'unreachable': return 'Nobody can reach it';
    case 'crew': return 'Its crew was missing for part of the day';
    case 'worn': return 'It is too worn to earn in full';
    case 'seized': return 'Meridian Grid took it';
    default: return '';
  }
}

// ---------- The Tally: one thing better, one thing worse (GDD §2)
export interface Measure { key: string; name: string; of: (r: DayRecord) => number; show: (v: number) => string; up: boolean; scale: number }
export const MEASURES: Measure[] = [
  { key: 'flow', name: 'Good trips', of: (r) => (r.trips > 20 ? (r.good / r.trips) * 100 : NaN), show: (v) => `${Math.round(v)}%`, up: true, scale: 4 },
  { key: 'wait', name: 'Average wait for a lift', of: (r) => (r.boarded > 20 ? r.waited / r.boarded / 20 : NaN), show: (v) => `${v.toFixed(1)} seconds`, up: false, scale: 1 },
  { key: 'own', name: 'Charge the tower made itself', of: (r) => (r.own + r.bought > 1 ? ownShare(r) * 100 : NaN), show: (v) => `${Math.round(v)}%`, up: true, scale: 8 },
  { key: 'tide', name: 'Tidefolk trust', of: (r) => r.trust[0] ?? NaN, show: (v) => String(Math.round(v)), up: true, scale: 3 },
  { key: 'shift', name: 'Shiftworks trust', of: (r) => r.trust[1] ?? NaN, show: (v) => String(Math.round(v)), up: true, scale: 3 },
  { key: 'mood', name: 'Average patience', of: (r) => (r.people > 0 ? r.patience : NaN), show: (v) => String(Math.round(v)), up: true, scale: 4 },
  { key: 'meals', name: 'Meals missed', of: (r) => r.missedMeals, show: (v) => String(Math.round(v)), up: false, scale: 6 },
  { key: 'income', name: 'Income', of: (r) => r.income, show: (v) => glim(v), up: true, scale: 60 },
];
export interface TallyView { day: number; income: number; rent: number; work: number; visits: number; goods: number; gridBill: number; better: string; worse: string; people: number; tomorrow: string }
export function tallyOf(s: SimState): TallyView | null {
  const now = s.history[s.history.length - 1], before = s.history[s.history.length - 2];
  if (!now) return null;
  let best = 0.25, worst = -0.25, better = '', worse = '';
  if (before) for (const m of MEASURES) {
    const a = m.of(before), b = m.of(now), d = ((b - a) / m.scale) * (m.up ? 1 : -1);
    if (!Number.isFinite(d)) continue;
    const text = `${m.name}: ${m.show(a)} to ${m.show(b)}`;
    if (d > best) { best = d; better = text; }
    if (d < worst) { worst = d; worse = text; }
  }
  return { day: now.day + 1, income: now.income, rent: now.rent, work: now.work, visits: now.visits, goods: now.goods, gridBill: now.gridBill, people: now.people, better: better || 'Nothing stands out.', worse: worse || 'Nothing is getting worse.', tomorrow: '' };
}
