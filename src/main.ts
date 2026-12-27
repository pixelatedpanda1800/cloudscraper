import {
  applyAction,
  buildScenario,
  diffFromDefaults,
  facilityById,
  tick,
  unitComplaints,
  validateTuningPatch,
  FACILITY_KINDS,
  FACILITY_TUNING_FIELDS,
  TUNING_FIELDS,
} from './sim/sim';
import type { Action, LoggedAction, TuningPatch } from './sim/sim';
import { dayOf, ticksToSeconds } from './sim/clock';
import { loadNewest, saveLocal } from './persist';
import { CATALOG, tracksSatisfaction } from './sim/catalog';
import {
  LOT_WIDTH,
  STAIR_WIDTH,
  TICKS_PER_SECOND,
  TICKS_PER_HOUR,
  TICKS_PER_MINUTE,
} from './sim/constants';
import {
  canvasToFloor,
  canvasToTileX,
  hudStats,
  pickAgent,
  pickFacility,
  pickShaft,
  pickStair,
  render,
  sizeCanvas,
  type Selection,
} from './render/renderer';

/** M0 debug harness. Fixed-timestep accumulator drives the deterministic sim;
 *  rendering happens at display rate. Sim logic never touches wall-clock time.
 *  All build edits go through applyAction and are recorded in actionLog —
 *  the same snapshot+log model the server saves will use (GDD §12). */

/** Playtest tuning overrides saved from the admin panel — applied to every
 *  NEW game. Loaded games carry their own tuning inside the snapshot. */
const TUNING_DEFAULTS_KEY = 'cloudscraper-tuning-defaults';
function loadSavedTuningDefaults(): TuningPatch | undefined {
  try {
    const raw = localStorage.getItem(TUNING_DEFAULTS_KEY);
    if (!raw) return undefined;
    const patch = JSON.parse(raw) as TuningPatch;
    return validateTuningPatch(patch) === null ? patch : undefined;
  } catch {
    return undefined;
  }
}

// 20 office floors × 9 offices × 6 workers = 1,080 agents (≈ the M0 exit load),
// and 21 floors tall so a sky lobby fits at floor 15 — enough to exercise
// lobby zones and express elevators (GDD §7).
const SCENARIO = {
  seed: 20260706,
  officeFloors: 20,
  shafts: 6,
  carsPerShaft: 3,
  officesPerFloor: 9,
} as const;

let state = buildScenario({ ...SCENARIO, tuning: loadSavedTuningDefaults() });

const actionLog: LoggedAction[] = [];
function doAction(action: Action): void {
  if (applyAction(state, action)) actionLog.push({ tick: state.tick, action });
}

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
sizeCanvas(canvas, state);

let speed = 1;
let paused = false;
const sel: Selection = { agentId: null, shaftId: null, facilityId: null };

// ---------- HUD ----------
const hud = document.getElementById('hud')!;
const clockEl = document.createElement('span');
const cashEl = document.createElement('span');
const statsEl = document.createElement('span');
const pauseBtn = document.createElement('button');
pauseBtn.textContent = 'Pause';
pauseBtn.onclick = () => {
  paused = !paused;
  pauseBtn.textContent = paused ? 'Resume' : 'Pause';
};
hud.append(clockEl, cashEl, pauseBtn);
for (const s of [0.5, 1, 2, 4, 8, 32]) {
  const b = document.createElement('button');
  b.textContent = `${s}×`;
  b.classList.add('speed');
  if (s === 1) b.classList.add('active');
  b.onclick = () => {
    speed = s;
    hud.querySelectorAll('button.speed').forEach((x) => x.classList.remove('active'));
    if (paused) { paused = false; pauseBtn.textContent = 'Pause'; }
    b.classList.add('active');
  };
  hud.append(b);
}

// Build modes: clicks on the canvas either inspect, place something, or bulldoze.
type FacilityKind = keyof typeof CATALOG;
type ShaftMode = 'shaft-standard' | 'shaft-service' | 'shaft-express';
type BuildMode = 'inspect' | FacilityKind | 'stair' | 'demolish' | ShaftMode | 'skylobby';
let buildMode: BuildMode = 'inspect';
const modeButtons = new Map<BuildMode, HTMLButtonElement>();
function setMode(m: BuildMode): void {
  buildMode = buildMode === m ? 'inspect' : m;
  for (const [mode, btn] of modeButtons) btn.classList.toggle('active', mode === buildMode);
}
function modeLabel(mode: BuildMode): string {
  const k = (n: number) => `$${Math.round(n / 1000)}k`;
  if (mode === 'demolish') return 'bulldoze';
  if (mode === 'stair') return `+ stairs (${k(state.tuning.stairCost)})`;
  if (mode === 'shaft-standard') return `+ elevator (${k(state.tuning.shaftCost)})`;
  if (mode === 'shaft-service') return `+ service elev (${k(state.tuning.shaftCostService)})`;
  if (mode === 'shaft-express') return `+ express elev (${k(state.tuning.shaftCostExpress)})`;
  if (mode === 'skylobby') return `+ sky lobby (${k(state.tuning.skyLobbyCost)}, every ${state.tuning.skyLobbyInterval}F)`;
  if (mode === 'inspect') return 'inspect';
  const def = CATALOG[mode];
  const cost = state.tuning.facilities[mode].cost;
  return `+ ${mode} (${k(cost)}${def.minStar > 1 ? `, ${def.minStar}★` : ''})`;
}
const buildModes: BuildMode[] = (
  Object.values(CATALOG)
    .filter((d) => d.buildable)
    .map((d) => d.kind) as BuildMode[]
).concat(['shaft-standard', 'shaft-service', 'shaft-express', 'skylobby', 'stair', 'demolish']);
for (const mode of buildModes) {
  const b = document.createElement('button');
  b.textContent = modeLabel(mode);
  b.onclick = () => setMode(mode);
  modeButtons.set(mode, b);
  hud.append(b);
}
hud.append(statsEl);

/** Star-locked build buttons stay visible but disabled until unlocked;
 *  labels track tuned costs (the admin panel can change them mid-game). */
function refreshBuildLocks(): void {
  for (const [mode, btn] of modeButtons) {
    if (mode in CATALOG) {
      btn.disabled = CATALOG[mode as FacilityKind].minStar > state.star;
    }
    btn.textContent = modeLabel(mode);
  }
}
refreshBuildLocks();

// ---------- Save / load (GDD §9: autosave every sim-day + on close) ----------
const saveInfo = document.createElement('span');
saveInfo.className = 'hint';

function applySave(file: NonNullable<Awaited<ReturnType<typeof loadNewest>>>): void {
  state = file.state;
  actionLog.length = 0;
  actionLog.push(...file.actionLog);
  lastDay = dayOf(state.tick);
  sel.agentId = null;
  sel.shaftId = null;
  sel.facilityId = null;
  sizeCanvas(canvas, state);
  refreshBuildLocks();
  renderPanel();
  if (tuningPanel.classList.contains('open')) renderTuningPanel();
}

// New Game: reset to the base scenario (with any saved tuning defaults). A
// testing convenience — wipes the current tower and action log but keeps the
// admin panel's persisted new-game defaults.
const newGameBtn = document.createElement('button');
newGameBtn.textContent = 'New Game';
newGameBtn.onclick = () => {
  state = buildScenario({ ...SCENARIO, tuning: loadSavedTuningDefaults() });
  actionLog.length = 0;
  lastDay = dayOf(state.tick);
  sel.agentId = null;
  sel.shaftId = null;
  sel.facilityId = null;
  paused = false;
  pauseBtn.textContent = 'Pause';
  sizeCanvas(canvas, state);
  refreshBuildLocks();
  renderPanel();
  if (tuningPanel.classList.contains('open')) renderTuningPanel();
  saveInfo.textContent = ' new game';
};

const saveBtn = document.createElement('button');
saveBtn.textContent = 'Save';
saveBtn.onclick = () => {
  saveLocal('manual', state, actionLog)
    .then(() => { saveInfo.textContent = ' saved'; })
    .catch(() => { saveInfo.textContent = ' save failed'; });
};
const loadBtn = document.createElement('button');
loadBtn.textContent = 'Load';
loadBtn.onclick = () => {
  loadNewest(['manual', 'autosave', 'exit'])
    .then((file) => {
      if (file) {
        applySave(file);
        saveInfo.textContent = ` loaded (day ${dayOf(file.state.tick) + 1})`;
      } else {
        saveInfo.textContent = ' no save found';
      }
    })
    .catch(() => { saveInfo.textContent = ' load failed'; });
};
hud.append(newGameBtn, saveBtn, loadBtn, saveInfo);

// ---------- Admin tuning panel (playtest tool; M4 grows this a backend) ----------
// Edits apply through the setTuning action, so they land in the action log
// and replay exactly. "New-game defaults" persist the diff to localStorage.
const tuningPanel = document.getElementById('tuning')!;
const tuningBtn = document.createElement('button');
tuningBtn.textContent = '⚙ tuning';
tuningBtn.onclick = () => {
  tuningPanel.classList.toggle('open');
  if (tuningPanel.classList.contains('open')) renderTuningPanel();
};
hud.append(tuningBtn);

/** Inputs are keyed by tuning path: "walkSpeed" or "facilities.hotel.nightlyRate". */
function tuningValueAt(path: string): number {
  const parts = path.split('.');
  if (parts.length === 1) return state.tuning[parts[0] as never] as number;
  return state.tuning.facilities[parts[1] as never][parts[2] as never] as number;
}

function renderTuningPanel(): void {
  tuningPanel.innerHTML = '<h3>Tuning (admin)</h3>';

  const groups = new Map<string, typeof TUNING_FIELDS[number][]>();
  for (const def of TUNING_FIELDS) {
    const g = groups.get(def.group);
    if (g) g.push(def);
    else groups.set(def.group, [def]);
  }
  for (const [group, defs] of groups) {
    tuningPanel.insertAdjacentHTML('beforeend', `<h4>${group}</h4>`);
    for (const def of defs) {
      const row = document.createElement('div');
      row.className = 'field';
      const label = document.createElement('span');
      label.textContent = def.label;
      const input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.dataset.path = def.key;
      input.value = String(tuningValueAt(def.key));
      input.oninput = () => input.classList.toggle('dirty', Number(input.value) !== tuningValueAt(def.key));
      row.append(label, input);
      tuningPanel.append(row);
    }
  }

  tuningPanel.insertAdjacentHTML('beforeend', '<h4>Facilities</h4>');
  const table = document.createElement('table');
  const head = document.createElement('tr');
  head.innerHTML = '<th></th>' + FACILITY_TUNING_FIELDS.map((f) => `<th>${f.label}</th>`).join('');
  table.append(head);
  for (const kind of FACILITY_KINDS) {
    if (!CATALOG[kind].buildable && kind !== 'lobby') continue;
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = kind;
    tr.append(th);
    for (const f of FACILITY_TUNING_FIELDS) {
      const td = document.createElement('td');
      const path = `facilities.${kind}.${f.key}`;
      const input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.dataset.path = path;
      input.value = String(tuningValueAt(path));
      input.oninput = () => input.classList.toggle('dirty', Number(input.value) !== tuningValueAt(path));
      td.append(input);
      tr.append(td);
    }
    table.append(tr);
  }
  tuningPanel.append(table);

  const msg = document.createElement('div');
  msg.className = 'msg';

  /** Collect edited fields into a validated patch. */
  function collectPatch(): TuningPatch | null {
    const patch: TuningPatch = {};
    let changed = false;
    for (const input of Array.from(tuningPanel.querySelectorAll<HTMLInputElement>('input[data-path]'))) {
      const v = Number(input.value);
      const path = input.dataset.path!;
      if (!Number.isFinite(v) || v === tuningValueAt(path)) continue;
      changed = true;
      const parts = path.split('.');
      if (parts.length === 1) {
        (patch as Record<string, number>)[parts[0]] = v;
      } else {
        patch.facilities ??= {};
        ((patch.facilities as Record<string, Record<string, number>>)[parts[1]] ??= {})[parts[2]] = v;
      }
    }
    return changed ? patch : null;
  }

  const applyBtn = document.createElement('button');
  applyBtn.textContent = 'Apply to game';
  applyBtn.onclick = () => {
    const patch = collectPatch();
    if (!patch) {
      msg.textContent = 'no changes';
      return;
    }
    const err = validateTuningPatch(patch);
    if (err !== null) {
      msg.textContent = err;
      return;
    }
    doAction({ type: 'setTuning', patch });
    renderTuningPanel(); // re-read applied values (rebuilds the panel)
    tuningPanel.querySelector('.msg')!.textContent = 'applied (recorded in action log)';
    refreshBuildLocks();
  };

  const saveDefaultsBtn = document.createElement('button');
  saveDefaultsBtn.textContent = 'Save as new-game defaults';
  saveDefaultsBtn.onclick = () => {
    localStorage.setItem(TUNING_DEFAULTS_KEY, JSON.stringify(diffFromDefaults(state.tuning)));
    msg.textContent = 'saved — applies to new games on next reload';
  };

  const clearDefaultsBtn = document.createElement('button');
  clearDefaultsBtn.textContent = 'Clear saved defaults';
  clearDefaultsBtn.onclick = () => {
    localStorage.removeItem(TUNING_DEFAULTS_KEY);
    msg.textContent = 'cleared — new games use built-in defaults';
  };

  tuningPanel.append(applyBtn, saveDefaultsBtn, clearDefaultsBtn, msg);
  tuningPanel.insertAdjacentHTML(
    'beforeend',
    '<div class="hint">Applied changes go through the action log (replay-safe) and are pinned in saves. Timebase, widths, and the 8-car cap are fixed by design.</div>',
  );
}

let lastDay = dayOf(state.tick);
window.addEventListener('beforeunload', () => {
  void saveLocal('exit', state, actionLog); // best effort on close
});
// Browsers may kill a closing tab before the save above finishes. Hiding the
// tab happens first (and also covers switching away), so save then too.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void saveLocal('exit', state, actionLog);
});

document.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); pauseBtn.click(); }
  if (e.code === 'Escape') setMode('inspect');
});

// ---------- Canvas clicks: build, bulldoze, or inspect ----------
const SHAFT_MODE_TYPE: Record<ShaftMode, 'standard' | 'service' | 'express'> = {
  'shaft-standard': 'standard',
  'shaft-service': 'service',
  'shaft-express': 'express',
};

canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  const px = e.clientX - r.left;
  const py = e.clientY - r.top;

  if (buildMode === 'shaft-standard' || buildMode === 'shaft-service' || buildMode === 'shaft-express') {
    // Player picks the x (where capacity is needed) and the anchor floor;
    // the sim derives the span from the lobby zone (or full height for express)
    // and enforces the placement rules.
    const floor = canvasToFloor(canvas.height, py);
    const x = Math.max(0, Math.min(LOT_WIDTH - 3, Math.round(canvasToTileX(px))));
    const before = actionLog.length;
    doAction({ type: 'placeShaft', shaftType: SHAFT_MODE_TYPE[buildMode], x, floor });
    saveInfo.textContent = actionLog.length > before ? ' shaft placed' : ' placement blocked (rules/funds)';
    return;
  }
  if (buildMode === 'skylobby') {
    const floor = canvasToFloor(canvas.height, py);
    const before = actionLog.length;
    doAction({ type: 'placeFacility', kind: 'lobby', floor, x: 0 });
    saveInfo.textContent =
      actionLog.length > before ? ' sky lobby placed' : ` sky lobby needs a clear floor on a ×${state.tuning.skyLobbyInterval} level`;
    return;
  }
  if (buildMode !== 'inspect' && buildMode !== 'stair' && buildMode !== 'demolish') {
    const w = CATALOG[buildMode].width;
    const floor = canvasToFloor(canvas.height, py);
    const x = Math.max(0, Math.min(LOT_WIDTH - w, Math.round(canvasToTileX(px) - w / 2)));
    doAction({ type: 'placeFacility', kind: buildMode, floor, x });
    return;
  }
  if (buildMode === 'stair') {
    // The clicked floor is the stair's lower floor.
    const floorLow = canvasToFloor(canvas.height, py);
    const x = Math.max(
      0,
      Math.min(LOT_WIDTH - STAIR_WIDTH, Math.round(canvasToTileX(px) - STAIR_WIDTH / 2)),
    );
    doAction({ type: 'placeStair', floorLow, x });
    return;
  }
  if (buildMode === 'demolish') {
    const facilityId = pickFacility(state, canvas.height, px, py);
    if (facilityId !== null) {
      const before = actionLog.length;
      doAction({ type: 'demolishFacility', facilityId });
      const soldFor = facilityById(state, facilityId)?.soldFor ?? 0;
      if (actionLog.length === before && soldFor > 0) {
        saveInfo.textContent = ` rehousing the owners costs $${soldFor.toLocaleString('en-US')}`;
      }
      return;
    }
    const stairId = pickStair(state, canvas.height, px, py);
    if (stairId !== null) doAction({ type: 'removeStair', stairId });
    return;
  }

  const agent = pickAgent(state, canvas.height, px, py);
  sel.agentId = agent;
  sel.shaftId = agent === null ? pickShaft(state, px) : null;
  sel.facilityId =
    agent === null && sel.shaftId === null ? pickFacility(state, canvas.height, px, py) : null;
  renderPanel();
});

// ---------- Inspector panel ----------
const panel = document.getElementById('panel')!;

function fmtTod(t: number): string {
  if (t < 0) return '—';
  const h = Math.floor(t / TICKS_PER_HOUR);
  const m = Math.floor((t % TICKS_PER_HOUR) / TICKS_PER_MINUTE);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function kv(label: string, value: string): string {
  return `<div class="kv"><span>${label}</span><span>${value}</span></div>`;
}

/** Deep-link helpers: complaints and route lines jump to their culprit. */
function selectShaft(id: number): void {
  sel.agentId = null;
  sel.facilityId = null;
  sel.shaftId = id;
  renderPanel();
}
function selectFacility(id: number): void {
  sel.agentId = null;
  sel.shaftId = null;
  sel.facilityId = id;
  renderPanel();
}
function jumpButton(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = onClick;
  return b;
}

function renderPanel(): void {
  if (sel.agentId !== null) {
    const a = state.agents[sel.agentId];
    const home = facilityById(state, a.homeFacilityId);
    // Current trip, spelled out leg by leg (the drawn route mirrors this).
    let trip = '—';
    if (a.activity !== 'offsite' && a.activity !== 'settled') {
      const goal = `${a.intent !== 'none' ? a.intent : 'trip'} → F${a.destFloor}`;
      const via =
        a.legVia === 'shaft'
          ? ` via shaft #${a.legViaId} to F${a.legFloor}`
          : a.legVia === 'stair'
            ? ` via stairs to F${a.legFloor}`
            : '';
      trip = goal + via;
    }
    panel.innerHTML =
      `<h3>Person #${a.id}</h3>` +
      kv('Doing', a.activity) +
      kv('Trip', trip) +
      kv('Floor', String(a.floor)) +
      kv('Stress', `${a.stress.toFixed(1)} / 100 (peak today ${a.peakStressToday.toFixed(0)})`) +
      kv(
        'From',
        `waits ${a.stressWaitToday.toFixed(1)} · noise ${a.stressNoiseToday.toFixed(1)} · stairs ${a.stressClimbToday.toFixed(1)} · no route ${a.stressStrandedToday.toFixed(1)}`,
      ) +
      kv('Waiting', a.activity === 'queuing' ? `${ticksToSeconds(a.waitTicks).toFixed(0)}s` : '—') +
      kv('Role', a.role) +
      kv('Home', home ? `${home.kind}, floor ${home.floor}` : 'demolished — departed') +
      kv('Arrives', fmtTod(a.arriveTick)) +
      kv('Lunch', fmtTod(a.lunchTick)) +
      kv('Leaves', fmtTod(a.leaveTick));
    if (home) panel.append(jumpButton('→ home unit', () => selectFacility(home.id)));
    const rideShaft = a.shaftId >= 0 ? a.shaftId : a.legVia === 'shaft' ? a.legViaId : -1;
    if (rideShaft >= 0) panel.append(jumpButton(`→ shaft #${rideShaft}`, () => selectShaft(rideShaft)));
    if (a.worstWaitShaftId >= 0) {
      panel.append(
        jumpButton(
          `→ worst wait (${Math.round(ticksToSeconds(a.worstWaitTicks))}s, shaft #${a.worstWaitShaftId})`,
          () => selectShaft(a.worstWaitShaftId),
        ),
      );
    }
    return;
  }

  if (sel.facilityId !== null) {
    const f = facilityById(state, sel.facilityId);
    if (!f) { sel.facilityId = null; renderPanel(); return; }
    const def = CATALOG[f.kind];
    const tenants = state.agents.filter((a) => a.homeFacilityId === f.id).length;
    let html =
      `<h3>${f.kind} (floor ${f.floor})</h3>` +
      kv('Tenants', f.vacant ? 'vacant' : `${tenants}`) +
      kv('Noise', f.noise > 0 ? `${f.noise} (stressing residents)` : '—');
    if (f.soldFor > 0) html += kv('Rehousing cost', `$${f.soldFor.toLocaleString('en-US')} to demolish`);
    if (tracksSatisfaction(def)) html += kv('Satisfaction', `${f.satisfaction.toFixed(0)} / 100`);
    if (f.kind === 'hotel') html += kv('Room', f.dirty ? 'dirty — needs housekeeping' : 'clean');
    panel.innerHTML = html;
    if (tracksSatisfaction(def)) {
      // Top complaints, each deep-linking to its culprit (GDD §5 Inspector).
      const complaints = unitComplaints(state, f.id).slice(0, 3);
      if (complaints.length === 0) {
        panel.insertAdjacentHTML('beforeend', kv('Complaints', 'none'));
      }
      for (const c of complaints) {
        if (c.cause === 'elevator waits' && c.shaftId !== undefined) {
          panel.append(
            jumpButton(`waits ~${c.waitSec}s at shaft #${c.shaftId}, F${c.floor}, ${c.bucket}`, () =>
              selectShaft(c.shaftId!),
            ),
          );
        } else if (c.cause === 'noise' && c.emitterFacilityId !== undefined) {
          const emitter = facilityById(state, c.emitterFacilityId);
          panel.append(
            jumpButton(`noise from the ${emitter?.kind ?? 'neighbor'} next door`, () =>
              selectFacility(c.emitterFacilityId!),
            ),
          );
        } else if (c.cause === 'no route') {
          panel.insertAdjacentHTML('beforeend', kv('No way to get here', `stuck on floor ${c.floor}`));
        } else {
          panel.insertAdjacentHTML('beforeend', kv('Complaint', c.cause));
        }
      }
    }
    panel.insertAdjacentHTML('beforeend', `<div class="hint">Click empty space to deselect.</div>`);
    return;
  }

  if (sel.shaftId !== null) {
    const shaft = state.shafts.find((s) => s.id === sel.shaftId);
    if (!shaft) { sel.shaftId = null; renderPanel(); return; }
    let queued = 0;
    for (let f = shaft.lowFloor; f <= shaft.highFloor; f++) {
      queued += shaft.queueUp[f].length + shaft.queueDown[f].length;
    }
    const riding = shaft.cars.reduce((n, c) => n + c.passengers.length, 0);
    const avgWait =
      shaft.boardedToday > 0
        ? `${ticksToSeconds(shaft.waitTicksToday / shaft.boardedToday).toFixed(0)}s over ${shaft.boardedToday} riders`
        : '—';
    panel.innerHTML =
      `<h3>Shaft #${shaft.id} (${shaft.type})</h3>` +
      kv('Cars', String(shaft.cars.length)) +
      kv('Riding', String(riding)) +
      kv('Queued', String(queued)) +
      kv('Avg wait today', avgWait) +
      kv(
        'Serves',
        shaft.type === 'express'
          ? `lobbies only, F${shaft.lowFloor}–${shaft.highFloor}`
          : `floors ${shaft.lowFloor}–${shaft.highFloor}`,
      );
    const addCar = document.createElement('button');
    addCar.textContent = '+ car';
    addCar.disabled = shaft.cars.length >= 8;
    addCar.onclick = () => { doAction({ type: 'addCar', shaftId: shaft.id }); renderPanel(); };
    const rmCar = document.createElement('button');
    rmCar.textContent = '− car';
    rmCar.disabled = shaft.cars.length <= 1;
    rmCar.onclick = () => { doAction({ type: 'removeCar', shaftId: shaft.id }); renderPanel(); };
    const rmShaft = document.createElement('button');
    rmShaft.textContent = 'demolish shaft';
    rmShaft.disabled = state.shafts.length <= 1;
    rmShaft.onclick = () => {
      doAction({ type: 'removeShaft', shaftId: shaft.id });
      sel.shaftId = null;
      renderPanel();
    };
    panel.append(addCar, rmCar, rmShaft);
    return;
  }

  panel.innerHTML =
    `<h3>Inspector</h3>` +
    `<div class="hint">Click a person, shaft, or unit to inspect it.</div>` +
    `<div class="hint">Elevators: pick a type up top (standard / service / express), then click where on a floor to place it. Standard &amp; service serve one lobby zone; express spans the tower, stopping only at lobby floors. Add a sky lobby (every ${state.tuning.skyLobbyInterval} floors) to open a new zone.</div>`;
  const logInfo = document.createElement('div');
  logInfo.className = 'hint';
  logInfo.textContent = `${actionLog.length} actions logged this session`;
  panel.append(logInfo);
}
renderPanel();

// Keep live numbers fresh while something is selected; re-check star locks.
setInterval(() => {
  refreshBuildLocks();
  if (sel.agentId !== null || sel.shaftId !== null || sel.facilityId !== null) renderPanel();
}, 500);

// ---------- Fixed-timestep loop ----------
let last = performance.now();
let acc = 0;
const MS_PER_TICK = 1000 / TICKS_PER_SECOND;

function frame(now: number) {
  const dt = Math.min(now - last, 250); // clamp tab-switch spikes
  last = now;
  if (!paused) {
    acc += dt * speed;
    let steps = 0;
    while (acc >= MS_PER_TICK && steps < 2000) {
      tick(state);
      acc -= MS_PER_TICK;
      steps++;
    }
    // Autosave once per sim-day, right after midnight ticks over.
    const d = dayOf(state.tick);
    if (d !== lastDay) {
      lastDay = d;
      saveLocal('autosave', state, actionLog)
        .then(() => { saveInfo.textContent = ` autosaved day ${d}`; })
        .catch(() => { saveInfo.textContent = ' autosave failed'; });
    }
  }
  render(ctx, state, sel);
  const s = hudStats(state);
  clockEl.textContent = s.clockText;
  cashEl.textContent = ` $${state.cash.toLocaleString('en-US')} `;
  statsEl.textContent = ` ${'★'.repeat(s.star)} pop ${s.pop} | in tower: ${s.inTower} | queuing: ${s.queuing} | riding: ${s.riding} | avg wait today: ${s.avgWaitSec}s | worst queue: ${s.maxQueue}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
