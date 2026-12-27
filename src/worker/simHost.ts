import type { SaveFile } from '../persist';
import { dayOf } from '../sim/clock';
import { TICKS_PER_SECOND } from '../sim/constants';
import { newGame } from '../sim/scenarios';
import { applyAction, tick } from '../sim/sim';
import type { LoggedAction, SimState } from '../sim/sim';
import { inspect } from './inspect';
import type { FromSim, Selection, ToSim } from './protocol';
import { takeSnapshot, takeStructure } from './snapshot';

export interface SaveStore {
  save(slot: string, state: SimState, log: LoggedAction[]): Promise<void>;
  loadNewest(slots: string[]): Promise<SaveFile | null>;
}

const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
const MAX_CATCH_UP_MS = 250; // after a stall, skip ahead instead of racing
const MAX_TICKS_PER_ADVANCE = 2000;
const SNAPSHOT_GAP_MS = 30; // at fast speeds, about 30 pictures a second is plenty
const INSPECT_GAP_MS = 500;

/** Owns the simulation inside the worker. It has no timers or browser calls of
 *  its own (simWorker.ts supplies those), so tests can drive it directly.
 *  Real time only decides how many whole ticks to run, never what a tick does. */
export class SimHost {
  state: SimState;
  readonly log: LoggedAction[] = [];
  private rev = 0;
  private speed = 1;
  private paused = false;
  private hidden = false;
  private selection: Selection | null = null;
  private pendingMs = 0;
  private sinceSnapshot = 0;
  private sinceInspect = 0;
  private day = 0;

  constructor(
    private readonly post: (msg: FromSim) => void,
    private readonly store: SaveStore,
  ) {
    this.state = newGame('pier');
  }

  handle(msg: ToSim): void {
    switch (msg.type) {
      case 'new':
        this.replace(newGame(msg.scenario, msg.tuning), []);
        break;
      case 'load':
        this.store
          .loadNewest(msg.slots)
          .then((file) => {
            if (file) this.replace(file.state, file.actionLog);
            this.note(file ? `Loaded day ${dayOf(file.state.tick) + 1}` : 'No saved tower found');
          })
          .catch(() => this.note('Loading failed'));
        break;
      case 'save':
        this.save(msg.slot, 'Saved');
        break;
      case 'action': {
        const ok = applyAction(this.state, msg.action);
        if (ok) {
          this.log.push({ tick: this.state.tick, action: msg.action });
          this.postStructure();
        }
        this.post({ type: 'result', requestId: msg.requestId, ok });
        this.postInspector();
        break;
      }
      case 'speed':
        this.speed = msg.speed;
        break;
      case 'pause':
        this.paused = msg.paused;
        break;
      case 'select':
        this.selection = msg.selection;
        // Answer at once, even while paused.
        this.postSnapshot();
        this.postInspector();
        break;
      case 'hidden':
        this.hidden = msg.hidden;
        if (msg.hidden) this.save('exit');
        break;
    }
  }

  /** Run whatever whole ticks `ms` of real time is worth at this speed. */
  advance(ms: number): void {
    if (this.hidden) return;
    const elapsed = Math.min(ms, MAX_CATCH_UP_MS);
    this.sinceSnapshot += elapsed;
    this.sinceInspect += elapsed;
    if (this.sinceInspect >= INSPECT_GAP_MS) this.postInspector();
    if (this.paused) return;

    this.pendingMs += elapsed * this.speed;
    const due = Math.floor(this.pendingMs / MS_PER_TICK + 1e-9);
    if (due === 0) return;
    // A machine that can't keep up runs slower. It never saves up a debt.
    this.pendingMs = due > MAX_TICKS_PER_ADVANCE ? 0 : Math.max(0, this.pendingMs - due * MS_PER_TICK);
    for (let i = Math.min(due, MAX_TICKS_PER_ADVANCE); i > 0; i--) tick(this.state);

    const day = dayOf(this.state.tick);
    if (day !== this.day) {
      this.day = day;
      this.save('autosave', 'Autosaved');
    }
    if (this.sinceSnapshot >= SNAPSHOT_GAP_MS) this.postSnapshot();
  }

  private replace(state: SimState, log: LoggedAction[]): void {
    this.state = state;
    this.log.length = 0;
    for (const entry of log) this.log.push(entry);
    this.selection = null;
    this.pendingMs = 0;
    this.day = dayOf(state.tick);
    this.postStructure();
  }

  private save(slot: string, done?: string): void {
    this.store
      .save(slot, this.state, this.log)
      .then(() => done && this.note(done))
      .catch(() => this.note('Saving failed'));
  }

  private note(text: string): void {
    this.post({ type: 'note', text });
  }

  private postStructure(): void {
    this.post({ type: 'structure', structure: takeStructure(this.state, ++this.rev) });
    this.postSnapshot();
  }

  private postSnapshot(): void {
    this.sinceSnapshot = 0;
    this.post({ type: 'snapshot', snapshot: takeSnapshot(this.state, this.rev, this.selection) });
  }

  private postInspector(): void {
    this.sinceInspect = 0;
    if (!this.selection) return;
    const view = inspect(this.state, this.selection);
    if (!view) this.selection = null;
    this.post({ type: 'inspect', view });
  }
}
