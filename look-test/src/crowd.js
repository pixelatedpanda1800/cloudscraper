// Stand-in crowd for this look test only. The real game keeps its own simulation.
// One lift line with two cabs, one on each track of the spine.
import { feetY, SHAFT, TRACKS, PIER, TOWER, FLOORS } from './set.js';
import { CELL, FRAMES, LOOKS, POSE } from './cast.js';
const R = Math.random, pick = (a, b) => a + R() * (b - a);
const MID = SHAFT.x + SHAFT.w / 2, isLeft = p => p.x < MID;
const spot = (f, side = R() < .5) => side ? pick(354, 526) : pick(598, f === 1 ? 722 : 770); // deck 2 right end is vacant
export class Crowd {
  constructor(n) { this.cars = TRACKS.map((x, i) => ({ x, y: feetY(i * 3), f: i * 3, to: i * 3, hold: i, dir: 1, in: [] })); this.q = Array.from({ length: FLOORS }, () => []); this.set(n); }
  set(n) {
    for (const c of this.cars) c.in = []; this.q.forEach(q => q.length = 0); this.p = [];
    for (let i = 0; i < n; i++) { const out = i % 10 < 3, f = out ? 0 : i % FLOORS, x = out ? pick(PIER.x0 + 12, PIER.x1 - 12) : spot(f); this.p.push({ out, f, x, to: x, look: R() * LOOKS | 0, v: pick(13, 27), t: pick(0, 9), s: 'idle', d: R() < .5 ? 1 : -1, ph: R() * 6, w: 0, lane: pick(3, 8) | 0 }); }
  }
  step(dt) {
    for (const p of this.p) {
      if (p.s === 'idle' && (p.t -= dt) < 0) {
        if (p.out) { p.to = R() < .7 ? pick(PIER.x0 + 10, PIER.x1 - 10) : Math.min(PIER.x1 - 10, Math.max(PIER.x0 + 10, p.x + pick(-60, 60))); p.s = 'walk'; }
        else if (R() < .22 && this.q[p.f].length < 9) { p.goal = (p.f + 1 + (R() * (FLOORS - 1) | 0)) % FLOORS; this.q[p.f].push(p); p.s = 'line'; p.w = 0; }
        else { p.to = spot(p.f, isLeft(p)); if (R() < .7) p.to = p.x + (p.to - p.x) * .35; p.s = 'walk'; }
      }
      if (p.s === 'line') { const L = isLeft(p), k = this.q[p.f].filter(o => isLeft(o) === L).indexOf(p); p.k = k; p.to = L ? SHAFT.x - 8 - k * 9 : SHAFT.x + SHAFT.w + 8 + k * 9; p.w += dt; }
      if (p.s === 'walk' || p.s === 'line') { const d = p.to - p.x, m = p.v * dt; if (Math.abs(d) <= m) { p.x = p.to; p.go = 0; if (p.s === 'line') p.d = isLeft(p) ? 1 : -1; else { p.s = 'idle'; p.t = pick(1.5, 11); } } else { p.x += Math.sign(d) * m; p.d = Math.sign(d); p.go = 1; p.ph += dt * p.v * .36; } } else p.go = 0;
    }
    for (const c of this.cars) this.run(c, dt);
  }
  run(c, dt) {
    if (c.hold > 0) { c.hold -= dt; return; }
    const ty = feetY(c.to), d = ty - c.y;
    if (Math.abs(d) > .01) { const v = Math.min(62, 12 + Math.abs(d) * 2.4) * dt; c.y += Math.sign(d) * Math.min(v, Math.abs(d)); return; }
    c.f = c.to; const off = c.in.filter(p => p.goal === c.f); for (const p of off) { p.f = c.f; const left = R() < .5; p.x = left ? SHAFT.x - 3 : SHAFT.x + SHAFT.w + 3; p.s = 'walk'; p.to = spot(c.f, left); }
    c.in = c.in.filter(p => p.goal !== c.f); let board = 0;
    for (const p of this.q[c.f].filter(p => Math.abs(p.x - MID) < 70)) { if (c.in.length >= 8) break; this.q[c.f].splice(this.q[c.f].indexOf(p), 1); p.s = 'ride'; c.in.push(p); board++; }
    if (off.length || board) { c.hold = 1; return; }
    const want = f => c.in.some(p => p.goal === f) || this.q[f].length && !this.cars.some(o => o !== c && o.to === f);
    for (const dir of [c.dir, -c.dir]) for (let f = c.f + dir; f >= 0 && f < FLOORS; f += dir) if (want(f)) { c.to = f; c.dir = dir; return; }
  }
  // Waiting shows in the body first: checks wrist, slumps, sits down. The icon repeats it.
  mood(p) { return p.s !== 'line' || p.go || p.w < 9 ? 0 : p.w < 22 ? 1 : p.w < 40 ? 2 : 3; }
  draw(inside, street, props, P, wet, t) {
    for (const p of this.p) if (p.out) {
      const cover = p.x > TOWER.x0 && p.x < TOWER.x1 || p.x > 176 && p.x < 242, f = p.go ? p.ph % 6 | 0 : 6 + (Math.sin(t * 1.4 + p.ph) > .3 ? 1 : 0), u = wet > .25 && !cover && p.look % 4 ? 1 : 0;
      street.put(p.x - 11, feetY(0) + p.lane - 29, [(u * FRAMES + f) * CELL.w, p.look * CELL.h, CELL.w, CELL.h], p.d < 0 ? 1 : 0);
    } else {
      let x = p.x, y = feetY(p.f), flip = p.d < 0 ? 1 : 0; if (p.s === 'ride') { const c = this.cars.find(c => c.in.includes(p)), i = c.in.indexOf(p); x = c.x + 6 + (i * 4 + (i > 3 ? 2 : 0)) % 11; y = c.y; flip = i & 1; }
      const m = this.mood(p), idle = 6 + (Math.sin(t * 1.4 + p.ph) > .3 ? 1 : 0), f = p.go ? p.ph % 6 | 0 : m === 1 ? (Math.sin(t * .8 + p.ph) > 0 ? POSE.wrist : idle) : m ? [POSE.slump, POSE.sit][m - 2] : idle;
      inside.put(x - 11, y - 30, [f * CELL.w, p.look * CELL.h, CELL.w, CELL.h], flip);
      if (m && (m === 3 || p.k % 2 === 0)) props.put(x - 5, y - (m === 3 ? 29 : 34) + (Math.sin(t * 3 + p.ph) > 0 ? 1 : 0), P['mood' + m]);
    }
  }
}
