import { AGENT_STRIDE, CAR_STRIDE, POSE as DOING, type Snapshot, type Structure } from '../worker/protocol';
import { CELL, FRAMES, LOOKS, POSE, PROPS, WHO } from './cast';
import type { Sheet } from './gfx';
import { bayX, cabX, feetY, BAY, CAB_W } from './layout';
import type { Rect } from './paint';

/** The coats each community wears, as rows on the people sheet. */
const WARDROBE = [0, 1].map((c) => Array.from({ length: LOOKS }, (_, v) => v).filter((v) => WHO[v % 10] === c));
const scatter = (id: number): number => (Math.imul(id + 1, 0x9e3779b1) >>> 8) & 0xffff;

export interface Cab { x: number; y: number; line: number; open: boolean }

/** Patience bands of the design document (GDD §5.1), 0 = calm. */
export const moodOf = (patience: number): number => (patience >= 70 ? 0 : patience >= 40 ? 1 : patience >= 15 ? 2 : 3);

/** Draws the people and lifts of the live simulation. It blends between the two
 *  latest snapshots and eases small jumps, such as stepping into line. It never
 *  invents a person or a trip. */
export class Crowd {
  readonly cabs: Cab[] = [];
  /** Lines whose doors opened since the last frame, for their chimes. */
  readonly arrivals: number[] = [];
  private wasOpen: boolean[] = [];
  shown = 0;
  private prev: Snapshot | null = null;
  private cur: Snapshot | null = null;
  private arrived = 0;
  private gap = 50;
  private structure: Structure | null = null;
  // Per person: drawn position, last target, easing offset, stride, facing, on screen, moving.
  private n = 0;
  private px = new Float32Array(0); private py = new Float32Array(0);
  private tx = new Float32Array(0); private off = new Float32Array(0);
  private stride = new Float32Array(0); private face = new Int8Array(0); private seen = new Uint8Array(0); private going = new Uint8Array(0);

  setStructure(s: Structure): void { this.structure = s; }
  private bayOf(line: number): number { const l = this.structure!.lines[line]; return this.structure!.spines.find((p) => p.id === l.spine)?.bay ?? 0; }

  push(snap: Snapshot, now: number): void {
    const last = this.cur;
    // Only blend pictures of the same tower, a moment apart.
    const follows = last !== null && last.rev === snap.rev && snap.tick >= last.tick && last.agents.length === snap.agents.length;
    this.prev = follows ? last : snap;
    if (follows) this.gap = Math.min(150, Math.max(20, now - this.arrived));
    this.cur = snap; this.arrived = now;
    this.grow(snap.agents.length / AGENT_STRIDE);
  }

  private grow(n: number): void {
    if (n !== this.n) {
      this.n = n;
      const f = () => new Float32Array(n);
      this.px = f(); this.py = f(); this.tx = f(); this.off = f(); this.stride = f(); this.face = new Int8Array(n); this.seen = new Uint8Array(n); this.going = new Uint8Array(n);
    }
  }

  /** Work out where everyone is at this moment. */
  update(now: number, dt: number, speed: number): void {
    const { cur, prev, structure } = this;
    this.shown = 0; this.arrivals.length = 0;
    if (!cur || !prev || !structure || cur.rev !== structure.rev) return;
    const k = Math.min(1, (now - this.arrived) / this.gap);
    this.cabs.length = 0;
    for (let i = 0; i < cur.cars.length; i += CAR_STRIDE) {
      const pos = prev.cars[i + 1] + (cur.cars[i + 1] - prev.cars[i + 1]) * k;
      const line = cur.cars[i];
      this.cabs.push({ x: cabX(this.bayOf(line), structure.lines[line].track), y: feetY(pos), line, open: cur.cars[i + 3] > 0 });
      const c = i / CAR_STRIDE, open = cur.cars[i + 3] > 0;
      if (open && !this.wasOpen[c]) this.arrivals.push(line);
      this.wasOpen[c] = open;
    }
    const jump = 3 + 2 * speed, ease = 70 * Math.max(1, speed) * dt;
    for (let id = 0; id < this.n; id++) {
      const o = id * AGENT_STRIDE, A = cur.agents, B = prev.agents, what = A[o + 2];
      if (what === DOING.offsite) { this.seen[id] = 0; continue; }
      this.shown++;
      let x: number, y: number;
      if (what === DOING.riding) {
        const cab = this.cabs[A[o + 4]], i = A[o + 5];
        x = cab.x + 5 + ((i * 4 + (i > 3 ? 2 : 0)) % 12); y = cab.y;
      } else if (what === DOING.queuing) {
        const line = A[o + 4], left = bayX(this.bayOf(line)), slot = A[o + 5], up = slot >= 0, place = (up ? slot : -1 - slot) * 2 + structure.lines[line].track;
        const back = 9 + 9 * Math.min(place, 13) + 3 * Math.max(0, place - 13);
        x = up ? left - back : left + BAY + back; y = feetY(A[o + 1]);
      } else {
        const same = B[o + 2] === what && Math.abs(B[o + 1] - A[o + 1]) < 1;
        x = bayX(same ? B[o] + (A[o] - B[o]) * k : A[o]);
        y = feetY(same ? B[o + 1] + (A[o + 1] - B[o + 1]) * k : A[o + 1]);
      }
      // A step too long for one frame becomes a short walk instead of a jump.
      const known = this.seen[id] === 1 && Math.abs(y - this.py[id]) < 12;
      if (!known) this.off[id] = 0;
      else {
        const step = x - this.tx[id];
        if (Math.abs(step) > jump) this.off[id] -= step;
        if (Math.abs(this.off[id]) > 160 || speed >= 8) this.off[id] = 0;
        this.off[id] = Math.sign(this.off[id]) * Math.max(0, Math.abs(this.off[id]) - ease);
      }
      this.tx[id] = x;
      const at = x + this.off[id], moved = known ? at - this.px[id] : 0;
      if (Math.abs(moved) > .04) { this.face[id] = moved < 0 ? -1 : 1; this.stride[id] += Math.min(1.5, Math.abs(moved) * .3); }
      else if (what === DOING.queuing) this.face[id] = A[o + 5] >= 0 ? 1 : -1;
      else if (!known || this.face[id] === 0) this.face[id] = scatter(id) & 1 ? 1 : -1;
      this.px[id] = at; this.py[id] = y; this.seen[id] = 1; this.going[id] = Math.abs(moved) > .04 ? 1 : 0;
    }
  }

  draw(inside: Sheet, outside: Sheet, marks: Sheet, rain: number, flooded: boolean, t: number, view: { x: number; y: number; w: number; h: number }): void {
    const { cur, structure } = this;
    if (!cur || !structure) return;
    const ground = structure.modules.filter((m) => m.floor === 0).map((m) => [bayX(m.x), bayX(m.x + m.width)]);
    for (let id = 0; id < this.n; id++) {
      if (!this.seen[id]) continue;
      const o = id * AGENT_STRIDE, what = cur.agents[o + 2], x = this.px[id], y = this.py[id];
      if (x < view.x - 24 || x > view.x + view.w + 24 || y < view.y - 4 || y > view.y + view.h + 40) continue;
      if (cur.agents[o + 7] === 1) { marks.put(x - 7, y - 16, PROPS.trolley); continue; }
      const mood = moodOf(cur.agents[o + 3]), seed = scatter(id), coats = WARDROBE[cur.agents[o + 6]], look = coats[seed % coats.length];
      const still = !this.going[id];
      const idle = 6 + (Math.sin(t * 1.4 + seed) > .3 ? 1 : 0);
      const waiting = what === DOING.queuing || what === DOING.stranded;
      let frame = still || what === DOING.riding ? idle : this.stride[id] % 6 | 0;
      if (waiting && still && mood > 0) frame = mood === 1 ? (Math.sin(t * .8 + seed) > 0 ? POSE.wrist : idle) : mood === 2 ? POSE.slump : POSE.sit;
      if (what === DOING.sitting) frame = POSE.sit;
      const outdoors = y > feetY(0) - 1 && what !== DOING.riding && !ground.some(([a, b]) => x >= a && x < b);
      const brolly = outdoors && rain > .25 && seed % 4 && frame < 8 ? FRAMES : 0, lane = outdoors && !flooded ? 3 + seed % 6 : 0;
      const uv: Rect = [(brolly + frame) * CELL.w, look * CELL.h, CELL.w, CELL.h];
      (outdoors ? outside : inside).put(x - 11, y + lane - (outdoors ? 29 : 30), uv, this.face[id] < 0 ? 1 : 0);
      if (cur.agents[o + 7] === 2) marks.put(x - 2, y + lane - (frame === POSE.sit ? 27 : 33), PROPS.tag);
      if (mood > 0 && what !== DOING.riding && (mood === 3 || Math.abs(cur.agents[o + 5]) % 2 === 0)) marks.put(x - 5, y + lane - (frame === POSE.sit ? 29 : 37) + (Math.sin(t * 3 + seed) > 0 ? 1 : 0), PROPS['mood' + mood]);
    }
  }

  /** Where a person is drawn now, or null when they are out in the city. */
  where(id: number): { x: number; y: number } | null {
    return this.seen[id] ? { x: this.px[id], y: this.py[id] } : null;
  }

  pick(x: number, y: number): number | null {
    let best: number | null = null, near = 9;
    for (let id = 0; id < this.n; id++) {
      if (!this.seen[id]) continue;
      const dx = Math.abs(this.px[id] - x), up = this.py[id] - y;
      if (dx < near && up > -9 && up < 25) { near = dx; best = id; }
    }
    return best;
  }

  /** Index of the line whose cab covers this point, or null. */
  pickCab(x: number, y: number): number | null {
    const i = this.cabs.findIndex((c) => x >= c.x && x <= c.x + CAB_W && y <= c.y && y >= c.y - 40);
    return i < 0 || !this.cur ? null : this.cur.cars[i * CAR_STRIDE];
  }
}
