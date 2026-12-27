import { newsText, tallyOf } from '../names';
import type { SaveFile } from '../persist';
import { applyAction, type LoggedAction } from '../sim/actions';
import { dayOf } from '../sim/clock';
import { TICKS_PER_SECOND } from '../sim/constants';
import { newGame } from '../sim/scenarios';
import { tick } from '../sim/sim';
import type { News, SimState } from '../sim/types';
import { inspect } from './inspect';
import type { FromSim, Hud, NewsView, Selection, ToSim } from './protocol';
import { takeHud, takeSnapshot, takeStructure } from './snapshot';

export interface SaveStore {
  save(slot: string, state: SimState, log: LoggedAction[]): Promise<void>;
  load(slot: string): Promise<SaveFile | null>;
}
const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
const MAX_CATCH_UP_MS = 250; // after a stall, skip ahead instead of racing
const MAX_TICKS_PER_ADVANCE = 2000;
const SNAPSHOT_GAP_MS = 30; // about 30 pictures a second is plenty
const PANEL_GAP_MS = 250;
const KEEP_LOG = 20_000; // the log is for replays; a very long game keeps the recent part

/** Owns the simulation inside the worker. It has no timers or browser calls of
 *  its own (simWorker.ts supplies those), so tests can drive it directly.
 *  Real time only decides how many whole ticks to run, never what a tick does. */
export class SimHost {
  state: SimState;
  readonly log: LoggedAction[] = [];
  private slot = '';
  private rev = 0;
  private speed = 1;
  private paused = false;
  private hidden = false;
  private selection: Selection | null = null;
  private pendingMs = 0;
  private sinceSnapshot = 0;
  private sincePanel = 0;
  private day = 0;
  private told = 0; // last news id sent
  private hud: Hud;

  constructor(private readonly post: (msg: FromSim) => void, private readonly store: SaveStore) {
    this.state = newGame('pier');
    this.hud = takeHud(this.state);
  }

  handle(msg: ToSim): void {
    switch (msg.type) {
      case 'new':
        this.slot = msg.slot;
        this.replace(newGame(msg.scenario, msg.seed, msg.intensity, msg.tuning), []);
        this.save();
        break;
      case 'load':
        this.store.load(msg.slot).then((file) => {
          if (file) { this.slot = msg.slot; this.replace(file.state, file.actionLog); }
          this.post({ type: 'loaded', ok: file !== null });
        }).catch(() => this.post({ type: 'loaded', ok: false }));
        break;
      case 'save': this.save(true); break;
      case 'action': {
        const refused = applyAction(this.state, msg.action);
        if (refused === null) {
          this.log.push({ tick: this.state.tick, action: msg.action });
          if (this.log.length > KEEP_LOG) this.log.shift();
          this.postStructure();
        }
        this.post({ type: 'result', requestId: msg.requestId, refused });
        this.postPanels();
        break;
      }
      case 'speed': this.speed = msg.speed; break;
      case 'pause': this.paused = msg.paused; break;
      case 'select':
        this.selection = msg.selection;
        this.postSnapshot(); // answer at once, even while paused
        this.postPanels();
        break;
      case 'hidden':
        this.hidden = msg.hidden;
        if (msg.hidden) this.save();
        break;
    }
  }

  /** Run whatever whole ticks `ms` of real time is worth at this speed. */
  advance(ms: number): void {
    if (this.hidden) return;
    const elapsed = Math.min(ms, MAX_CATCH_UP_MS);
    this.sinceSnapshot += elapsed;
    this.sincePanel += elapsed;
    if (this.paused) return;
    this.pendingMs += elapsed * this.speed;
    const due = Math.floor(this.pendingMs / MS_PER_TICK + 1e-9);
    if (due > 0) {
      // A machine that can't keep up runs slower. It never saves up a debt.
      this.pendingMs = due > MAX_TICKS_PER_ADVANCE ? 0 : Math.max(0, this.pendingMs - due * MS_PER_TICK);
      const before = this.state.modules.length;
      for (let i = Math.min(due, MAX_TICKS_PER_ADVANCE); i > 0; i--) tick(this.state);
      if (this.state.modules.length !== before) this.postStructure();
      const day = dayOf(this.state.tick);
      if (day !== this.day) {
        this.day = day;
        const tally = tallyOf(this.state);
        if (tally) this.post({ type: 'tally', tally });
        this.save();
      }
    }
    if (this.sincePanel >= PANEL_GAP_MS) this.postPanels();
    if (due > 0 && this.sinceSnapshot >= SNAPSHOT_GAP_MS) this.postSnapshot();
  }

  private replace(state: SimState, log: LoggedAction[]): void {
    this.state = state;
    this.log.length = 0;
    for (const entry of log) this.log.push(entry);
    this.selection = null;
    this.pendingMs = 0;
    this.day = dayOf(state.tick);
    this.told = state.news[state.news.length - 1]?.id ?? 0;
    this.hud = takeHud(state);
    this.postStructure();
  }
  private save(tell = false): void {
    if (!this.slot) return;
    this.store.save(this.slot, this.state, this.log).then(() => tell && this.post({ type: 'saved', ok: true })).catch(() => this.post({ type: 'saved', ok: false }));
  }
  private postStructure(): void {
    this.hud = takeHud(this.state);
    this.post({ type: 'structure', structure: takeStructure(this.state, ++this.rev) });
    this.postSnapshot();
  }
  private postSnapshot(): void {
    this.sinceSnapshot = 0;
    this.hud.hour = (6 + (this.state.tick % 7200) / 300) % 24;
    this.post({ type: 'snapshot', snapshot: takeSnapshot(this.state, this.rev, this.selection, this.hud) });
  }
  /** The slower part: dials, news and the inspector, a few times a second. */
  private postPanels(): void {
    this.sincePanel = 0;
    this.hud = takeHud(this.state);
    const fresh = this.state.news.filter((n) => n.id > this.told);
    if (fresh.length > 0) { this.told = fresh[fresh.length - 1].id; this.post({ type: 'news', items: fresh.map((n) => newsView(this.state, n)) }); }
    if (!this.selection || this.selection.type === 'line' || this.selection.type === 'spine') return;
    const view = inspect(this.state, this.selection);
    if (!view) this.selection = null;
    this.post({ type: 'inspect', view });
  }
}

const BAD = new Set<News['kind']>(['left', 'brownout', 'broken', 'worn', 'sitin', 'seized']);
const GOOD = new Set<News['kind']>(['kept', 'lit', 'test', 'signed', 'crown', 'through', 'party', 'repaid', 'regular']);
function newsView(s: SimState, n: News): NewsView {
  const module = (id: number): Selection | null => (s.modules.some((m) => m.id === id) ? { type: 'module', id } : null);
  const to = n.kind === 'left' || n.kind === 'worn' || n.kind === 'brownout' ? module(n.a) : n.kind === 'regular' && !s.agents[n.a]?.gone ? ({ type: 'agent', id: n.a } as const) : null;
  return { id: n.id, ...newsText(s, n), tone: BAD.has(n.kind) ? 'bad' : GOOD.has(n.kind) ? 'good' : 'plain', to };
}
