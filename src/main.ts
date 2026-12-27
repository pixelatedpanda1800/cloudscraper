import './ui/style.css';
import { CONCOURSE_NAME, LIFT_NAMES, MODULE_NAMES, deck, glim } from './names';
import { CATALOG } from './sim/catalog';
import { LOT_WIDTH, STAIR_WIDTH, TICKS_PER_SECOND } from './sim/constants';
import type { Action, Tuning } from './sim/sim';
import type { ScenarioName } from './sim/scenarios';
import type { FacilityKind, ShaftType } from './sim/types';
import { $, choice, el, press } from './ui/dom';
import { renderTuning, savedTuning } from './ui/tuningPanel';
import { SHAFT_TILES, isClear, type Footprint } from './view/structure';
import { TITLE } from './view/title';
import { TowerView, type Spot, type Weather } from './view/view';
import type { FromSim, Hud, InspectorView, Selection, Structure, ToSim } from './worker/protocol';

/** The page: input, panels and the draw loop. The simulation lives in a worker;
 *  everything the player changes is sent there as an action. */

document.title = $('title').textContent = TITLE;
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

// ---------- The simulation worker ----------
const worker = new Worker(new URL('./worker/simWorker.ts', import.meta.url), { type: 'module' });
const send = (msg: ToSim): void => worker.postMessage(msg);
worker.onerror = () => { if (!structure) fail('The simulation could not start in this browser.'); };

let structure: Structure | null = null;
let hud: Hud | null = null;
let selection: Selection | null = null;
let nextRequest = 0;
let fresh = false; // frame the whole tower when the next one arrives
const refusals = new Map<number, string>(); // what to say if the simulation refuses

worker.onmessage = ({ data }: MessageEvent<FromSim>) => {
  switch (data.type) {
    case 'structure': {
      structure = data.structure;
      view.setStructure(structure);
      if (fresh) { fresh = false; view.home(); }
      refreshBuild();
      if (!$('tuning').hidden) openTuning(structure.tuning);
      break;
    }
    case 'snapshot':
      hud = data.snapshot.hud;
      view.setSnapshot(data.snapshot, performance.now());
      $('load').hidden = true;
      break;
    case 'inspect':
      if (selection) renderInspector(data.view);
      if (!data.view) select(null);
      break;
    case 'result': {
      const why = refusals.get(data.requestId);
      refusals.delete(data.requestId);
      if (!data.ok && why) note(why);
      break;
    }
    case 'note':
      note(data.text);
      break;
  }
};

function act(action: Action, refusal = 'That is not possible right now.'): void {
  const requestId = ++nextRequest;
  refusals.set(requestId, refusal);
  send({ type: 'action', requestId, action });
}

let noteTimer = 0;
function note(text: string): void {
  $('note').textContent = text;
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => { $('note').textContent = ''; }, 4000);
}

// ---------- Build tools ----------
type Tool = FacilityKind | ShaftType | 'ramp' | 'remove';
interface ToolInfo { name: string; cost: (t: Tuning) => number; hint: string }
const LIFT_TYPES: ShaftType[] = ['standard', 'service', 'express'];
const isLift = (t: Tool): t is ShaftType => (LIFT_TYPES as Tool[]).includes(t);
const TOOLS = new Map<Tool, ToolInfo>();
for (const def of Object.values(CATALOG)) {
  if (def.buildable) TOOLS.set(def.kind, { name: MODULE_NAMES[def.kind], cost: (t) => t.facilities[def.kind].cost, hint: 'Click an empty stretch of deck to place it.' });
}
TOOLS.set('standard', { name: LIFT_NAMES.standard, cost: (t) => t.shaftCost, hint: 'Click where the lift should stand. It serves every deck between two halls.' });
TOOLS.set('service', { name: LIFT_NAMES.service, cost: (t) => t.shaftCostService, hint: 'Click where the crew lift should stand. Only crew and wash house staff ride it.' });
TOOLS.set('express', { name: LIFT_NAMES.express, cost: (t) => t.shaftCostExpress, hint: 'Click where the through lift should stand. It stops only at the pier hall and concourses.' });
TOOLS.set('lobby', { name: CONCOURSE_NAME, cost: (t) => t.skyLobbyCost, hint: '' });
TOOLS.set('ramp', { name: 'Ramp', cost: (t) => t.stairCost, hint: 'Click the lower of the two decks the ramp should join.' });
TOOLS.set('remove', { name: 'Remove', cost: () => 0, hint: 'Click a room or ramp to remove it. Lifts are removed from their own panel.' });

let tool: Tool | null = null;
const toolButtons = new Map<Tool, { button: HTMLButtonElement; price: HTMLElement }>();
for (const [id, info] of TOOLS) {
  const price = el('small');
  const button = el('button', { type: 'button', onclick: () => setTool(tool === id ? null : id) }, info.name, price);
  toolButtons.set(id, { button, price });
  $('build').append(button);
}
const buildHint = el('p');
$('build').append(buildHint);

function setTool(next: Tool | null): void {
  tool = next;
  for (const [id, { button }] of toolButtons) press(button, id === tool);
  canvas.classList.toggle('building', tool !== null);
  const every = structure?.tuning.skyLobbyInterval ?? 0;
  buildHint.textContent = tool === null ? '' : tool === 'lobby' ? `Click an empty deck ${every + 1}, ${every * 2 + 1} or another step of ${every}. It needs the whole deck.` : TOOLS.get(tool)!.hint;
}

const locked = (t: Tool): boolean => hud !== null && t in CATALOG && CATALOG[t as FacilityKind].minStar > hud.star;
function refreshBuild(): void {
  if (!structure || !hud) return;
  for (const [id, { button, price }] of toolButtons) {
    const cost = TOOLS.get(id)!.cost(structure.tuning), shut = locked(id);
    button.disabled = shut || cost > hud.cash;
    price.textContent = shut ? `${structure.tuning.star2Pop} people` : cost > 0 ? `${cost.toLocaleString('en-US')}` : '';
    if (button.disabled && tool === id) setTool(null);
  }
}

/** Which tiles and decks the current tool would cover at this spot. */
function footprint(at: Spot): Footprint | null {
  if (!structure || tool === null || tool === 'remove') return null;
  const place = (width: number) => Math.max(0, Math.min(LOT_WIDTH - width, Math.round(at.tile - width / 2)));
  if (isLift(tool)) {
    const halls = [0, ...structure.facilities.filter((f) => f.kind === 'lobby' && f.floor > 0).map((f) => f.floor)].sort((a, b) => a - b);
    const top = structure.floors - 1, reach = tool === 'service' ? structure.tuning.maxServiceSpan : structure.tuning.maxStandardSpan;
    const low = tool === 'express' ? 0 : Math.max(...halls.filter((h) => h <= Math.max(0, at.floor)));
    const high = tool === 'express' ? top : Math.min(top, low + reach, ...halls.filter((h) => h > low));
    return { low, high, x: place(SHAFT_TILES), width: SHAFT_TILES, overDecks: true };
  }
  if (tool === 'ramp') return { low: at.floor, high: at.floor + 1, x: place(STAIR_WIDTH), width: STAIR_WIDTH, overDecks: true };
  if (tool === 'lobby') return { low: at.floor, high: at.floor, x: 0, width: LOT_WIDTH, overDecks: false };
  return { low: at.floor, high: at.floor, x: place(CATALOG[tool].width), width: CATALOG[tool].width, overDecks: false };
}
function allowed(p: Footprint): boolean {
  if (!structure || !tool) return false;
  if (isLift(tool) && structure.shafts.some((s) => Math.abs(s.x - p.x) < structure!.tuning.minShaftSpacing)) return false;
  if (tool === 'lobby') return p.low > 0 && p.low % structure.tuning.skyLobbyInterval === 0 && !structure.facilities.some((f) => f.floor === p.low);
  return isClear(structure, p);
}

function build(at: Spot): void {
  if (!tool) return;
  if (tool === 'remove') {
    const hit = view.pick(at), target = hit?.type === 'agent' ? null : hit;
    // People stand in front of rooms, so look past them.
    const room = target ?? roomAt(at);
    if (room?.type === 'facility') act({ type: 'demolishFacility', facilityId: room.id }, 'The pier hall stays. A sold home can go once you can pay to rehouse its owners.');
    else if (room?.type === 'stair') act({ type: 'removeStair', stairId: room.id });
    else if (room?.type === 'shaft') select(room);
    return;
  }
  const p = footprint(at);
  if (!p) return;
  const why = 'Something is in the way there.';
  if (isLift(tool)) act({ type: 'placeShaft', shaftType: tool, x: p.x, floor: Math.max(0, at.floor) }, `A lift needs a clear column, ${structure!.tuning.minShaftSpacing} tiles from the next lift.`);
  else if (tool === 'ramp') act({ type: 'placeStair', floorLow: p.low, x: p.x }, why);
  else act({ type: 'placeFacility', kind: tool, floor: p.low, x: p.x }, tool === 'lobby' ? `A concourse needs a whole empty deck, such as ${deck(structure!.tuning.skyLobbyInterval)}.` : p.low < 1 ? 'Modules start on deck 2, above the pier.' : why);
}
function roomAt(at: Spot): Selection | null {
  const f = structure?.facilities.find((q) => q.floor === at.floor && at.tile >= q.x && at.tile < q.x + q.width && (q.kind !== 'lobby' || q.floor > 0));
  if (f) return { type: 'facility', id: f.id };
  const st = structure?.stairs.find((q) => (at.floor === q.floorLow || at.floor === q.floorLow + 1) && at.tile >= q.x && at.tile < q.x + STAIR_WIDTH);
  return st ? { type: 'stair', id: st.id } : null;
}

// ---------- Inspector ----------
function select(next: Selection | null, show = false): void {
  selection = next;
  send({ type: 'select', selection });
  if (!next) $('panel').hidden = true;
  else {
    $('tuning').hidden = true;
    press(tuningButton, false);
    if (show) view.showSelection(next);
  }
}

let inspected = '';
function renderInspector(v: InspectorView | null): void {
  const panel = $('panel');
  panel.hidden = v === null;
  if (!v) return;
  const same = JSON.stringify(v);
  if (same === inspected && panel.childElementCount > 0) return;
  inspected = same;
  // Rebuilding would drop keyboard focus, so hand it back to the same button.
  const focused = document.activeElement instanceof HTMLElement && panel.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
  const button = (key: string, label: string, className: string, onclick: () => void, disabled = false) => {
    const b = el('button', { type: 'button', textContent: label, className, onclick, disabled });
    b.dataset.key = key;
    return b;
  };
  panel.replaceChildren(
    el('div', { className: 'head' }, el('h2', { textContent: v.title }), button('close', 'Close', '', () => select(null))),
    el('dl', {}, ...v.rows.flatMap(([k, val]) => [el('dt', { textContent: k }), el('dd', { textContent: val })])),
    el('div', { className: 'acts' },
      ...v.links.map((l, i) => button(`link${i}`, l.label, 'link', () => select(l.to, true))),
      ...v.buttons.map((b, i) => button(`act${i}`, b.label, '', () => act(b.action), b.disabled)),
    ),
  );
  if (focused) panel.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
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
const SPEEDS = [0.5, 1, 2, 4, 8, 32];
const speeds = choice('Speed', SPEEDS.map((s) => [s, `${s}×`]), speed, setSpeed);
speeds.node.querySelector('legend')!.after(pauseButton);
function setSpeed(s: number): void {
  speed = s;
  speeds.set(s);
  send({ type: 'speed', speed });
  if (paused) setPaused(false);
}
press(pauseButton, false);

const weather = choice<Weather>('Weather', [['smog', 'Smog'], ['rain', 'Rain'], ['storm', 'Acid storm'], ['sun', 'Sun breaks through']], 'rain', (w) => { view.weather = w; });
function toggle(label: string, on: boolean, set: (on: boolean) => void): HTMLButtonElement {
  const b = el('button', { type: 'button', textContent: label });
  const apply = (v: boolean) => { press(b, v); set(v); };
  b.onclick = () => apply(b.getAttribute('aria-pressed') !== 'true');
  apply(on);
  return b;
}
const looks = el('fieldset', {}, el('legend', {}, 'View'),
  el('button', { type: 'button', textContent: 'Zoom out', onclick: () => view.zoom(-1) }),
  el('button', { type: 'button', textContent: 'Zoom in', onclick: () => view.zoom(1) }),
  el('button', { type: 'button', textContent: 'Whole tower', onclick: () => view.home() }),
  toggle('Fewer flashes', matchMedia('(prefers-reduced-motion: reduce)').matches, (v) => { view.calm = v; }),
  toggle('High detail', true, (v) => { view.high = v; }),
);

const newGame = (scenario: ScenarioName) => () => {
  select(null);
  setPaused(false);
  send({ type: 'new', scenario, tuning: savedTuning() });
  fresh = true;
  note(scenario === 'pier' ? 'A new tower on Pier Nine' : 'The test tower: 1,080 people');
};
const tuningButton = el('button', { type: 'button', textContent: 'Tuning', onclick: () => ($('tuning').hidden && structure ? openTuning(structure.tuning) : closeTuning()) });
const tower = el('fieldset', {}, el('legend', {}, 'Tower'),
  el('button', { type: 'button', textContent: 'Save', onclick: () => send({ type: 'save', slot: 'manual' }) }),
  el('button', { type: 'button', textContent: 'Load', onclick: () => { select(null); fresh = true; send({ type: 'load', slots: ['manual', 'autosave', 'exit'] }); } }),
  el('button', { type: 'button', textContent: 'New', onclick: newGame('pier') }),
  el('button', { type: 'button', textContent: 'Test 1,080 people', onclick: newGame('stress') }),
  tuningButton,
);
const hide = el('button', { type: 'button', className: 'keep', textContent: 'Hide panels', onclick: () => { hide.textContent = document.body.classList.toggle('bare') ? 'Show panels' : 'Hide panels'; } });
const meter = el('p', { id: 'speed' });
$('dock').append(speeds.node, weather.node, looks, tower, hide, meter);

function openTuning(t: Tuning): void {
  $('panel').hidden = true;
  if (selection) select(null);
  $('tuning').hidden = false;
  press(tuningButton, true);
  renderTuning($('tuning'), t, (patch) => { act({ type: 'setTuning', patch }); note('Applied to this tower'); }, closeTuning);
}
function closeTuning(): void {
  $('tuning').hidden = true;
  press(tuningButton, false);
}

// ---------- Mouse and keyboard ----------
let drag: { x: number; y: number; far: number } | null = null;
let hover: Spot | null = null;
canvas.onpointerdown = (e) => {
  drag = { x: e.clientX, y: e.clientY, far: 0 };
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  hover = view.spot(e.clientX, e.clientY);
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.far += Math.hypot(dx, dy);
  drag.x = e.clientX;
  drag.y = e.clientY;
  if (drag.far > 5) {
    canvas.classList.add('dragging');
    view.pan(-dx, -dy);
  }
};
canvas.onpointerup = (e) => {
  const click = drag !== null && drag.far <= 5;
  endDrag();
  if (!click || e.button !== 0) return;
  const at = view.spot(e.clientX, e.clientY);
  if (tool) build(at);
  else select(view.pick(at));
};
const endDrag = () => { drag = null; canvas.classList.remove('dragging'); };
canvas.onpointercancel = endDrag;
canvas.onpointerleave = () => { hover = null; };

let wheel = 0;
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  wheel += e.deltaY;
  if (Math.abs(wheel) < 60) return;
  view.zoom(wheel < 0 ? 1 : -1, e.clientX, e.clientY);
  wheel = 0;
}, { passive: false });

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] };
document.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement;
  if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input')) return;
  const onButton = target.closest('button') !== null;
  if (ARROWS[e.key]) { e.preventDefault(); view.pan(...ARROWS[e.key]); }
  else if (e.key === ' ' && !onButton) { e.preventDefault(); setPaused(!paused); }
  else if (e.key === 'Escape') { if (tool) setTool(null); else if (selection) select(null); }
  else if (e.key === '+' || e.key === '=') view.zoom(1);
  else if (e.key === '-') view.zoom(-1);
  else if (e.key === 'x') setTool(tool === 'remove' ? null : 'remove');
  else if (['1', '2', '3', '4'].includes(e.key)) setSpeed([1, 2, 4, 8][Number(e.key) - 1]);
});

document.addEventListener('visibilitychange', () => send({ type: 'hidden', hidden: document.hidden }));
addEventListener('pagehide', () => send({ type: 'save', slot: 'exit' }));

// ---------- Top bar ----------
const partOfDay = (h: number): string => (h < 5 || h >= 20.5 ? 'Night' : h < 8 ? 'Dawn' : h < 17 ? 'Day' : 'Dusk');
function renderBar(h: Hud): void {
  const hh = Math.floor(h.hour), mm = Math.floor((h.hour - hh) * 60);
  $('clock').textContent = `${partOfDay(h.hour)}, day ${h.day + 1}, ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}${h.workday ? '' : ', rest day'}`;
  $('funds').textContent = glim(h.cash);
  $('people').textContent = `${h.pop} belong here, ${h.inTower} in the tower`;
  $('lifts').textContent = `${h.queuing} waiting for lifts, average wait ${h.avgWaitSec.toFixed(1)} seconds`;
}
setInterval(() => { if (hud) { renderBar(hud); refreshBuild(); } }, 200);

// ---------- Draw loop ----------
new ResizeObserver(() => view.resize()).observe(canvas);
let last = 0, frames = 0, since = 0;
function draw(ms: number, dt: number): void {
  const p = hover && !drag?.far ? footprint(hover) : null;
  view.frame(ms, dt, paused ? 0 : speed, { selection, ghost: p && { ...p, ok: allowed(p) } });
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
if (location.hash === '#still') Object.assign(window, { game: { view, draw, send, select, tickMs: 1000 / TICKS_PER_SECOND } });
else requestAnimationFrame(loop);

send({ type: 'new', scenario: 'pier', tuning: savedTuning() });
