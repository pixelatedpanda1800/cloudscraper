import './ui/style.css';
import { MODULE_NAMES, MODULE_NOTES, glim, plural } from './names';
import { listSlots } from './persist';
import type { Action } from './sim/actions';
import { FLOORS, HIGH_WATER_DAY, MARKET_DAY, TICKS_PER_SECOND, TURN_DAYS } from './sim/constants';
import type { Tuning } from './sim/tuning';
import type { ModuleKind } from './sim/types';
import { Sound } from './sound';
import { $, choice, el, press } from './ui/dom';
import { drawSettings, drawTitle } from './ui/menu';
import { drawAsks, drawCharter, drawInspector, drawLines, drawTally, type Desk } from './ui/panels';
import { keepSettings, keyName, loadSettings } from './ui/settings';
import { plan, planText, type Plan, type Point, type Tool } from './ui/tools';
import { renderTuning, savedTuning } from './ui/tuningPanel';
import { TITLE } from './view/title';
import { LAYERS, TowerView, type Layer, type Spot } from './view/view';
import type { FromSim, Hud, InspectorView, NewsView, Selection, Structure, ToSim } from './worker/protocol';

/** The page: input, panels and the draw loop. The simulation lives in a worker;
 *  everything the player changes is sent there as an action. */

document.title = TITLE;
const canvas = $<HTMLCanvasElement>('view');

function fail(text: string, cause?: unknown): never {
  $('load').hidden = true;
  $('fail').hidden = false;
  $('fail').textContent = text;
  throw cause ?? new Error(text);
}

let view: TowerView;
try {
  view = new TowerView(canvas);
} catch (e) {
  fail('This browser could not start WebGL 2, which the game needs.', e);
}

// ---------- Settings and sound ----------
const settings = loadSettings();
const sound = new Sound();
function applySettings(): void {
  view.calm = settings.calm;
  view.mild = settings.mild;
  view.high = settings.high;
  document.documentElement.style.setProperty('--text', String(settings.text));
  document.body.classList.toggle('calm', settings.calm);
  sound.setLevels(settings.volume / 100, settings.music / 100);
}
applySettings();
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sound.wake(), { capture: true });

// ---------- The simulation worker ----------
const worker = new Worker(new URL('./worker/simWorker.ts', import.meta.url), { type: 'module' });
const send = (msg: ToSim): void => worker.postMessage(msg);
worker.onerror = () => { if (!structure) fail('The simulation could not start in this browser.'); };

let structure: Structure | null = null;
let hud: Hud | null = null;
let selection: Selection | null = null;
let inspected: InspectorView | null = null;
let charterOpen = false;
let playing = false; // false on the title page
let nextRequest = 0;

worker.onmessage = ({ data }: MessageEvent<FromSim>) => {
  switch (data.type) {
    case 'structure':
      structure = data.structure;
      view.setStructure(structure);
      if ((selection?.type === 'line' && !structure.lines.some((l) => l.id === selection!.id)) || (selection?.type === 'spine' && !structure.spines.some((p) => p.id === selection!.id))) select(null);
      if (!$('tuning').hidden) openTuning(structure.tuning);
      break;
    case 'snapshot':
      heed(data.snapshot.hud);
      view.setSnapshot(data.snapshot, performance.now());
      $('load').hidden = true;
      break;
    case 'inspect':
      if (!selection || selection.type === 'line' || selection.type === 'spine') break;
      inspected = data.view;
      if (!data.view) select(null);
      drawPanel();
      break;
    case 'result':
      if (data.refused) { note(data.refused, true); sound.refuse(); }
      else sound.build();
      break;
    case 'tally':
      if (!playing) break;
      showTally(data.tally);
      break;
    case 'news':
      if (playing) for (const item of data.items) tell(item);
      break;
    case 'loaded':
      if (data.ok) view.home();
      else { note('That tower could not be opened.', true); openTitle(); }
      break;
    case 'saved':
      note(data.ok ? 'Saved' : 'This browser would not save the tower.', !data.ok);
      break;
  }
};
const act = (action: Action): void => send({ type: 'action', requestId: ++nextRequest, action });

/** Things the page reacts to as they change, beyond drawing them. */
function heed(h: Hud): void {
  if (playing && hud && h.stage === 'through' && hud.stage !== 'through' && h.sinceThrough >= 0) {
    const crown = structure?.modules.find((m) => m.kind === 'crown');
    if (crown) view.showSelection({ type: 'module', id: crown.id });
    view.goTo(FLOORS - 1);
    setTool(null); select(null); setSpeed(1); sound.through();
    $('big').textContent = 'Oh. It’s blue.';
    $('big').hidden = false;
    setTimeout(() => { $('big').hidden = true; }, 9000);
  }
  hud = h;
}

let noteTimer = 0;
function note(text: string, bad = false): void {
  $('note').textContent = text;
  $('note').className = bad ? '' : 'plain';
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => { $('note').textContent = ''; }, 4500);
}
function tell(n: NewsView): void {
  const go = n.to && el('button', { type: 'button', className: 'link', textContent: 'Show me', onclick: () => select(n.to, true) });
  const item = el('li', { className: n.tone }, el('b', { textContent: n.who }), n.text, go);
  const list = $('news');
  list.append(item);
  while (list.childElementCount > 4) list.firstElementChild!.remove();
  setTimeout(() => item.remove(), 16_000);
  if (n.tone === 'good') sound.good(); else if (n.tone === 'bad') sound.bad();
}

// ---------- Build tools ----------
const GROUPS: [string, Tool[]][] = [
  ['Frame', ['spine', 'deck', 'line', 'ramp']], ['Homes', ['loft', 'workshop']], ['Work', ['stall', 'fabricator']], ['Venues', ['noodle', 'bathhouse', 'concourse']], ['Power', ['tap', 'turbine', 'battery']], ['Change', ['remove']],
];
const INFO: Partial<Record<Tool, { name: string; hint: string; cost?: (t: Tuning) => number }>> = {
  spine: { name: 'Spine', hint: 'Click above a spine to extend it, or on deck 1 to start another. Decks and lift lines hang on spines.', cost: (t) => t.spineCost },
  deck: { name: 'Deck', hint: 'Drag along a deck. It spreads 6 bays from a spine.', cost: (t) => t.plateCost },
  line: { name: 'Lift line', hint: 'Drag along a spine, from one end of the line to the other. Click for the whole spine.', cost: (t) => t.lineCost + t.cabCost },
  ramp: { name: 'Ramp', hint: 'Click the lower of the two decks it joins. Slow, but it needs no charge.', cost: (t) => t.rampCost },
  remove: { name: 'Remove', hint: 'Click a room or ramp, or drag along empty deck. Lines are removed from their own panel.' },
};
const nameOf = (t: Tool): string => INFO[t]?.name ?? MODULE_NAMES[t as ModuleKind];
const costOf = (t: Tool, n: Tuning): number => (INFO[t] ? INFO[t]!.cost?.(n) ?? 0 : n.modules[t as ModuleKind].cost);

let tool: Tool | null = null;
const toolButtons = new Map<Tool, { button: HTMLButtonElement; price: HTMLElement }>();
for (const [title, tools] of GROUPS) {
  $('build').append(el('h2', { textContent: title }));
  for (const id of tools) {
    const price = el('small'), button = el('button', { type: 'button', title: INFO[id]?.hint ?? MODULE_NOTES[id as ModuleKind], onclick: () => setTool(tool === id ? null : id) }, nameOf(id), price);
    toolButtons.set(id, { button, price });
    $('build').append(button);
  }
}
const undoButton = el('button', { type: 'button', textContent: 'Undo', onclick: () => act({ type: 'undo' }) });
const buildHint = el('p');
$('build').append(undoButton, buildHint);

function setTool(next: Tool | null): void {
  tool = next;
  for (const [id, { button }] of toolButtons) press(button, id === tool);
  canvas.classList.toggle('building', tool !== null);
  buildHint.textContent = tool === null ? '' : INFO[tool]?.hint ?? MODULE_NOTES[tool as ModuleKind];
  if (tool) buildHint.scrollIntoView({ block: 'nearest' });
  showTip(null);
}
function refreshBuild(h: Hud, t: Tuning): void {
  for (const [id, { button, price }] of toolButtons) {
    const cost = costOf(id, t), text = cost > 0 ? `${cost}${id === 'spine' || id === 'deck' ? ' each' : ''}` : '';
    if (price.textContent !== text) price.textContent = text;
    button.classList.toggle('dear', cost > h.cash);
  }
  undoButton.disabled = !h.undo;
}

// ---------- What is chosen, and the panel that shows it ----------
const desk: Desk = { act, select, go: (floor) => view.goTo(floor), close: () => { charterOpen = false; select(null); } };
function select(next: Selection | null, show = false): void {
  selection = next;
  inspected = null;
  if (next) { charterOpen = false; closeTuning(); }
  send({ type: 'select', selection });
  if (next && show) view.showSelection(next);
  drawPanel();
}
function drawPanel(): void {
  const panel = $('panel');
  if (charterOpen && hud && structure) { panel.hidden = false; drawCharter(panel, hud, structure, desk); return; }
  if (selection && (selection.type === 'line' || selection.type === 'spine') && hud && structure) { panel.hidden = false; drawLines(panel, structure, hud, selection, desk); return; }
  panel.hidden = !inspected;
  if (inspected) drawInspector(panel, inspected, desk);
}
function openCharter(on = !charterOpen): void {
  if (on) select(null);
  charterOpen = on;
  closeTuning();
  drawPanel();
}

// ---------- Bottom bar ----------
let speed = 1;
let paused = false;
const pauseButton = el('button', { type: 'button', textContent: 'Pause', onclick: () => setPaused(!paused) });
function setPaused(on: boolean): void {
  paused = on;
  press(pauseButton, on);
  send({ type: 'pause', paused });
}
const SPEEDS = [0.5, 1, 3, 8];
const speeds = choice('Speed', SPEEDS.map((s) => [s, s === 0.5 ? '½×' : `${s}×`] as const), speed, setSpeed);
speeds.node.querySelector('legend')!.after(pauseButton);
function setSpeed(s: number): void {
  speed = s;
  speeds.set(s);
  send({ type: 'speed', speed });
  if (paused) setPaused(false);
}
press(pauseButton, false);

const LAYER_NAMES: Record<Layer, string> = { none: 'Plain', flow: 'Flow', power: 'Power', spill: 'Spill', trust: 'Trust', goods: 'Goods' };
const LAYER_NOTES: Record<Layer, string> = {
  none: '', flow: 'Lines by average wait: teal under 8 seconds, amber under 16, red over. Red rooms can’t be reached.', power: 'Teal makes or stores charge, amber buys it, red is dark.',
  spill: 'Homes bothered by heat (red), noise (amber), or glare and leaks (blue).', trust: 'Homes by patience: teal is calm, amber is tired, red is close to leaving.', goods: 'Teal makes Parts or mends. Amber is worn, red is worn enough to leak.',
};
let layer: Layer = 'none';
const layers = choice('Show', LAYERS.map((l) => [l, LAYER_NAMES[l]] as const), layer, setLayer);
function setLayer(l: Layer): void { layer = l; layers.set(l); if (LAYER_NOTES[l]) note(LAYER_NOTES[l]); }

const looks = el('fieldset', {}, el('legend', {}, 'View'),
  el('button', { type: 'button', textContent: '−', ariaLabel: 'Zoom out', onclick: () => view.zoom(-1) }),
  el('button', { type: 'button', textContent: '+', ariaLabel: 'Zoom in', onclick: () => view.zoom(1) }),
  el('button', { type: 'button', textContent: 'Pier', onclick: () => view.home() }),
);
const tower = el('fieldset', {}, el('legend', {}, 'Tower'),
  el('button', { type: 'button', textContent: 'Save', onclick: () => send({ type: 'save' }) }),
  el('button', { type: 'button', textContent: 'Settings', onclick: () => openSettings(() => closeMenu()) }),
  el('button', { type: 'button', textContent: 'Menu', onclick: () => { send({ type: 'save' }); void openTitle(true); } }),
);
const hide = el('button', { type: 'button', className: 'keep', textContent: 'Hide panels', onclick: () => { hide.textContent = document.body.classList.toggle('bare') ? 'Show panels' : 'Hide panels'; } });
const meter = el('p', { id: 'speed' });
$('dock').append(speeds.node, layers.node, looks, tower, hide, meter);

// ---------- Title, settings, Tally ----------
let heldBefore = false; // was the game paused before a page covered it?
function cover(): void {
  if ($('cover').hidden) heldBefore = paused;
  $('cover').hidden = false;
  if (playing) setPaused(true);
}
function closeMenu(): void {
  $('cover').hidden = true;
  document.body.classList.remove('title');
  view.resize();
  setPaused(heldBefore);
  canvas.focus();
}
function start(msg: ToSim): void {
  playing = true;
  heldBefore = false;
  hud = null;
  select(null); setTool(null); setLayer('none'); charterOpen = false;
  $('news').replaceChildren();
  $('tally').hidden = true;
  send(msg);
  setSpeed(1);
  closeMenu();
  view.home();
}
async function openTitle(back = false): Promise<void> {
  cover();
  const slots = await listSlots().catch(() => [null, null, null]);
  drawTitle($('menu'), slots, {
    begin: (slot, intensity) => start({ type: 'new', scenario: 'pier', seed: Math.floor(Math.random() * 2 ** 31), intensity, slot, tuning: savedTuning() }),
    resume: (slot) => start({ type: 'load', slot }),
    settings: () => openSettings(() => void openTitle(back)),
    back: back ? closeMenu : null,
  });
}
function openSettings(done: () => void): void {
  cover();
  const changed = () => { applySettings(); keepSettings(settings); };
  drawSettings($('menu'), settings, changed, () => { if (!playing || !structure) return; closeMenu(); openTuning(structure.tuning); }, done);
}
function openTuning(t: Tuning): void {
  charterOpen = false;
  if (selection) select(null);
  $('tuning').hidden = false;
  renderTuning($('tuning'), t, (patch) => { act({ type: 'tune', patch }); note('Applied to this tower'); }, closeTuning);
}
function closeTuning(): void { $('tuning').hidden = true; }

let heldForTally = false;
function showTally(t: Parameters<typeof drawTally>[1]): void {
  sound.dawn();
  drawTally($('tally'), t, settings.tally, (on) => { settings.tally = on; keepSettings(settings); }, closeTally);
  $('tally').hidden = false;
  if (settings.tally && !paused) { heldForTally = true; setPaused(true); }
  if (settings.tally) $('tally').querySelector('button')?.focus();
}
function closeTally(): void {
  $('tally').hidden = true;
  if (heldForTally) { heldForTally = false; setPaused(false); }
  canvas.focus();
}

// ---------- Mouse and keyboard ----------
let drag: { x: number; y: number; far: number; from: Spot | null } | null = null;
let hover: Spot | null = null;
const DRAWN: Tool[] = ['deck', 'line', 'remove']; // tools that are dragged rather than clicked
const planAt = (at: Point): Plan | null => (tool && structure && hud ? plan(structure, hud.cash, tool, drag?.from ?? at, at) : null);
function showTip(at: { x: number; y: number } | null): void {
  const tip = $('tip'), p = at && hover ? planAt(hover) : null;
  tip.hidden = !p;
  if (!p || !at) return;
  tip.textContent = planText(p);
  tip.className = p.refusal ? 'bad' : '';
  tip.style.transform = `translate(${Math.min(innerWidth - tip.offsetWidth - 8, at.x + 18)}px, ${Math.min(innerHeight - tip.offsetHeight - 8, at.y + 20)}px)`;
}
canvas.onpointerdown = (e) => {
  if (e.button > 1) return;
  const from = tool && DRAWN.includes(tool) && e.button === 0 ? view.spot(e.clientX, e.clientY) : null;
  drag = { x: e.clientX, y: e.clientY, far: 0, from };
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  hover = view.spot(e.clientX, e.clientY);
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.far += Math.hypot(dx, dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.far > 5 && !drag.from) {
      canvas.classList.add('dragging');
      view.pan(-dx, -dy);
    }
  }
  showTip(e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY });
};
canvas.onpointerup = (e) => {
  const at = view.spot(e.clientX, e.clientY), p = drag && (drag.from || drag.far <= 5) && e.button === 0 ? planAt(at) : null, click = drag !== null && drag.far <= 5 && e.button === 0;
  endDrag();
  if (tool) {
    if (p && !p.refusal) act(p.action);
    else if (p?.refusal) { note(p.refusal, true); sound.refuse(); }
  } else if (click) select(view.pick(at));
};
const endDrag = () => { drag = null; canvas.classList.remove('dragging'); };
canvas.onpointercancel = endDrag;
canvas.onpointerleave = () => { hover = null; showTip(null); };
canvas.oncontextmenu = (e) => { e.preventDefault(); setTool(null); };

let wheel = 0;
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  wheel += e.deltaY;
  if (Math.abs(wheel) < 60) return;
  view.zoom(wheel < 0 ? 1 : -1, e.clientX, e.clientY);
  wheel = 0;
}, { passive: false });
$('strip').onclick = (e) => {
  const r = $('strip').getBoundingClientRect();
  if (e.detail > 0) view.goTo(((r.bottom - e.clientY) / r.height - 0.06) / 0.85 * FLOORS);
  else view.goTo(FLOORS - 1); // pressed from the keyboard: look at the Lid
};

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] };
document.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement;
  if (!$('cover').hidden) { if (e.key === 'Escape' && playing) closeMenu(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input')) return;
  const onButton = target.closest('button') !== null, key = e.key.length === 1 ? e.key.toLowerCase() : e.key, k = settings.keys;
  if (ARROWS[key]) { e.preventDefault(); view.pan(...ARROWS[key]); }
  else if (key === 'Escape') { if (!$('tally').hidden) closeTally(); else if (tool) setTool(null); else desk.close(); }
  else if (onButton && (key === ' ' || key === 'Enter' || key === 'Tab')) return; // buttons and Tab keep their usual meaning
  else if (key === k.pause) { e.preventDefault(); setPaused(!paused); }
  else if (key === k.layers) { e.preventDefault(); setLayer(LAYERS[(LAYERS.indexOf(layer) + (e.shiftKey ? LAYERS.length - 1 : 1)) % LAYERS.length]); }
  else if (key === k.build) $('build').querySelector('button')?.focus();
  else if (key === k.lines) setTool(tool === 'line' ? null : 'line');
  else if (key === k.remove) setTool(tool === 'remove' ? null : 'remove');
  else if (key === k.undo) act({ type: 'undo' });
  else if (key === k.charter) openCharter();
  else if (key === '+' || key === '=') view.zoom(1);
  else if (key === '-') view.zoom(-1);
  else if (['1', '2', '3', '4'].includes(key)) setSpeed(SPEEDS[Number(key) - 1]);
});

document.addEventListener('visibilitychange', () => { send({ type: 'hidden', hidden: document.hidden }); sound.sleep(document.hidden); });
addEventListener('pagehide', () => { if (playing) send({ type: 'save' }); });

// ---------- Top bar ----------
const dials = ['Power', 'Flow', 'Trust'].map((name) => {
  const now = el('span'), bar = el('i'), button = el('button', { type: 'button', onclick: () => openCharter() }, el('b', { textContent: name }), now, bar);
  $('dials').append(button);
  return { button, now, bar };
});
const strip = { sea: el('i', { className: 'sea' }), lid: el('i', { className: 'lid' }), built: el('i', { className: 'built' }), seen: el('i', { className: 'seen' }) };
$('strip').append(strip.sea, strip.lid, strip.built, strip.seen);

const WEATHER = { haze: 'haze', smog: 'thick smog', drips: 'drips' };
const text = (id: string, value: string): void => { if ($(id).textContent !== value) $(id).textContent = value; };
function renderBar(h: Hud, s: Structure): void {
  const hh = Math.floor(h.hour), mm = Math.floor((h.hour - hh) * 6) * 10, goals = [s.tuning.ownShare, s.tuning.flowShare, s.tuning.trustNeeded / 100];
  text('clock', `Day ${h.day + 1}, ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}${h.turnDay === MARKET_DAY ? ', market day' : h.turnDay === HIGH_WATER_DAY ? ', high water' : ''}`);
  text('sky', h.stage === 'through' ? 'Daylight through the Lid' : `${WEATHER[h.weather][0].toUpperCase()}${WEATHER[h.weather].slice(1)}, then ${WEATHER[h.forecast[1].weather]}. ${h.water.days === 0 ? 'Water is up' : `High water in ${plural(h.water.days, 'day')}`}`);
  $('sky').title = h.forecast.map((f) => `Day ${f.day + 1}: ${WEATHER[f.weather]}${f.turn === TURN_DAYS - 1 ? ', high water' : f.turn === MARKET_DAY ? ', market' : ''}`).join('\n');
  text('charge', h.power.short > 1 ? `${Math.round(h.power.short)} charge short` : `${Math.round(h.power.demand)} charge a day${h.power.capacity > 0 ? `, ${Math.round(h.power.stored)} stored` : ''}`);
  $('charge').className = h.power.short > 1 ? 'short' : '';
  text('people', `${plural(h.people, 'person', 'people')}, ${h.waiting} waiting`);
  text('funds', glim(h.cash));
  $('funds').className = h.cash < 100 ? 'low' : '';
  h.tests.forEach((t, i) => {
    const d = dials[i], met = t.passed || t.share >= goals[i];
    d.now.textContent = t.passed ? 'Passed' : `${Math.round(t.share * 100)}${i < 2 ? '%' : ''}`;
    d.button.className = met ? 'met' : '';
    d.button.title = t.goal;
    d.bar.style.setProperty('--at', String(Math.min(1, t.share)));
    d.bar.style.setProperty('--goal', String(goals[i]));
  });
  const at = (f: number): number => 6 + (Math.max(0, Math.min(FLOORS, f)) / FLOORS) * 85, top = Math.max(0, ...s.spines.map((p) => p.top)) + 1, [low, high] = view.visible;
  strip.built.style.height = `${at(top) - 6}%`;
  strip.seen.style.bottom = `${at(low)}%`;
  strip.seen.style.height = `${Math.max(3, at(high) - at(low))}%`;
  strip.lid.classList.toggle('open', h.stage === 'through');
}
setInterval(() => {
  if (!hud || !structure || !playing) return;
  renderBar(hud, structure);
  refreshBuild(hud, structure.tuning);
  drawAsks($('asks'), hud, structure, desk);
  if (charterOpen || selection?.type === 'line' || selection?.type === 'spine') drawPanel();
  sound.listen({ queue: Math.min(1, hud.waitSec / 20), dark: hud.power.short > 1, through: hud.stage === 'through', rain: hud.stage !== 'through' && hud.weather === 'drips' ? 1 : 0 });
}, 200);

// ---------- Draw loop ----------
new ResizeObserver(() => view.resize()).observe(canvas);
let last = 0, frames = 0, since = 0;
function draw(ms: number, dt: number): void {
  const p = hover && tool && !canvas.classList.contains('dragging') ? planAt(hover) : null;
  view.frame(ms, dt, paused ? 0 : speed, { selection, ghost: p && { ...p.print, ok: !p.refusal }, reach: p?.reach ?? [], layer });
  for (const line of view.crowd.arrivals) if (playing && speed <= 3) sound.chime(line);
}
function loop(ms: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (ms - last) / 1000 || 0);
  last = ms;
  if (!structure) return;
  draw(performance.now(), dt);
  frames++;
  if (ms - since > 1000) {
    meter.textContent = `${Math.round((frames * 1000) / (ms - since))} frames a second, ${view.crowd.shown} people on screen`;
    frames = 0;
    since = ms;
  }
}
// #still stops the loop so a test can draw exactly the frames it wants.
if (location.hash === '#still') Object.assign(window, { game: { view, draw, send, act, select, start, setLayer, setTool, get hud() { return hud; }, get structure() { return structure; }, tickMs: 1000 / TICKS_PER_SECOND } });
else requestAnimationFrame(loop);

send({ type: 'new', scenario: 'pier', seed: 9, intensity: 1, slot: '' });
void openTitle();
$('build').setAttribute('aria-keyshortcuts', keyName(settings.keys.build));
