// Every piece the player can build, painted once onto one sheet and reused.
// A room tile covers the 43 pixels between a deck's plate and its floor.
import { Surf, rng, text, glyph, mix, EXPOSED, INTERIOR, ARC, SIGN, BEACON, type Random, type Rect } from './paint';
import { INK, IRON, RUST, TARP, TEAL, SODIUM, CREAM, lamp as makeLamp } from './city';
import type { Light } from './gfx';
import { BAY, DECK } from './layout';
import { BOARD } from './title';
import { SHAPE } from '../sim/tuning';
import type { ModuleKind } from '../sim/types';

export const ROOM_H = 43;
/** A painted piece: its place on the sheet, and lights and steam relative to it. */
export interface Piece { uv: Rect; lights: Light[]; steam: [number, number][] }
export type RoomKind = Exclude<ModuleKind, 'crown'>;
export interface Pieces {
  art: Surf;
  rooms: Record<RoomKind, Piece[]>;
  walkway: Piece[];
  plate: Piece; post: Piece; rail: Piece; ramp: Piece;
  lane: Piece; laneOpen: Piece; laneTop: Piece; sill: Piece; stop: Piece; track: Piece;
  roof: Piece[]; board: Piece; signs: Piece[]; crown: Piece[]; banner: Piece;
}

const WARM = ['#362c2c', '#4c3c36', '#5e4c40'], TILED = ['#1c4248', '#24545a', '#2c666a'], COOL = ['#1a2a38', '#243848', '#304858'], DUSK = ['#2c2c40', '#3a3a50', '#4a4a60'];

/** One room being painted, with its own corner as the origin. */
class Room {
  lights: Light[] = []; steam: [number, number][] = []; readonly b: number;
  constructor(readonly s: Surf, readonly R: Random, readonly x: number, readonly y: number, readonly w: number) { this.b = y + ROOM_H; }
  lit(x: number, y: number, r: number, c: string, k = 1, o: Partial<Light> = {}): void { this.lights.push(makeLamp(x, y, r, c, { k, ext: 0, clip: [0, 0, this.w, ROOM_H + 5], ...o })); }
  lamp(x: number, c = SODIUM, k = 1, r = 56): void { this.s.r(this.x + x, this.y + 6, 1, 3, INK, 2).g(this.x + x - 4, this.y + 9, 9, 2, c, 1.1); this.lit(x, 12, r, c, k, { seg: [4, 0] }); }
  /** Patched iron plates, a pipe run and a doorway at each end. */
  shell(ramp = IRON, floor = '#5c6a72'): this {
    const { s, R, x, y, w, b } = this;
    s.pen({ flags: INTERIOR, gloss: 40 }).grad(x, y, w, ROOM_H, ramp);
    for (let i = x; i < x + w; i += 16) { s.r(i, y + 7, 1, 31, mix(ramp[0], INK, .4), -1); for (let k = 0; k < 3; k++) if (i + 2 < x + w) s.px(i + 2, y + 11 + k * 11, mix(ramp[2], '#ffffff', .15), 2); }
    for (let i = 0; i < w / 24; i++) if (R() > .4 && w > 30) { const c = R() > .5 ? RUST[R() * 3 | 0] : mix(ramp[2], '#ffffff', .1), pw = 7 + R() * 9 | 0, ph = 5 + R() * 8 | 0, px = x + 3 + R() * (w - pw - 6) | 0, py = y + 9 + R() * 20 | 0; s.r(px, py, pw, ph, mix(ramp[1], c, .5), 1).px(px + 1, py + 1, '#8a9aa4', 2).px(px + pw - 2, py + 1, '#8a9aa4', 2); }
    s.r(x, y, w, 2, INK, 3).r(x, b - 5, w, 2, ramp[0], 1).with({ gloss: 120 }).r(x, b - 3, w, 3, floor);
    s.with({ gloss: 110, metal: 7 }).box(x, y + 3, w, 3, '#4a5c68', '#76909a', '#202c38', 3); for (let i = x + 9; i < x + w - 3; i += 31) s.box(i, y + 2, 3, 5, '#5c7078', '#88a0a8', '#283640', 4);
    s.with({ gloss: 90, metal: 5 }).box(x, y, 2, 13, '#40525e', '#6c8490', '#1c2832', 5).r(x, y + 13, 1, 27, '#33434e', 3).box(x + w - 2, y, 2, 13, '#40525e', '#6c8490', '#1c2832', 5).r(x + w - 1, y + 13, 1, 27, '#1c2832', 3);
    s.with({ gloss: 50, metal: 0 }); return this;
  }
  awning(x: number, y: number, w: number, [c, hi, lo]: string[], drop = 6): void { for (let k = 0; k < w; k++) { const d = drop + Math.round(Math.sin(k * .55) * 1.2), X = this.x + x + k, Y = this.y + y; this.s.r(X, Y, 1, d, k % 12 < 6 ? c : mix(c, hi, .45), 6 - k % 6 * .4).px(X, Y, hi, 7).px(X, Y + d - 1, lo, 5); } }
  plant(x: number): void { const X = this.x + x, b = this.b - 3; this.s.box(X - 3, b - 5, 7, 5, '#5a5a5e', '#88888a', '#34363c', 3); for (let i = 0; i < 26; i++) { const a = this.R() * 3.14, d = 2 + this.R() * 8; this.s.px(X + Math.cos(a) * d * .8, b - 6 - Math.sin(a) * d, ['#1f5a4c', '#2f8a68', '#66c08a'][i % 3], 2 + i % 3); } }
  bench(x: number, w = 26): void { const X = this.x + x, b = this.b; this.s.with({ gloss: 80 }).box(X, b - 9, w, 3, '#8a6c4c', '#bc9870', '#4c3a2a', 5).r(X + 3, b - 6, 2, 3, '#5a4632', 4).r(X + w - 5, b - 6, 2, 3, '#5a4632', 4); }
}

// ---- What fills each room. x offsets count from the room's left edge.
type Fill = (r: Room) => void;
/** Two rounded sleeping capsules, one above the other. */
function capsules(r: Room, x0: number, cw: number, ladder: boolean): void {
  const { s, R } = r, cs = [SODIUM, '#7fe6dc', '#ffd9a0', '#a9c4ff'];
  for (let j = 0; j < 2; j++) { const x = r.x + x0, y = r.y + 8 + j * 16, on = R() > .15, c = cs[R() * 4 | 0], inner = cw - 8;
    s.with({ gloss: 150, metal: 5 }).box(x, y, cw, 14, '#76889a', '#b8c8d0', '#3c4a58', 5); for (const [a, b] of [[0, 0], [cw - 1, 0], [0, 13], [cw - 1, 13]]) s.px(x + a, y + b, INK, 0);
    for (let k = 0; k < 10; k++) { const q = k < 1 || k > 8 ? 3 : k < 2 || k > 7 ? 1 : 0; if (on) s.g(x + 4 + q, y + 2 + k, inner - q * 2, 1, c, .58); else s.r(x + 4 + q, y + 2 + k, inner - q * 2, 1, k & 1 ? '#1c2836' : '#263444', 2); }
    if (on) { s.with({ metal: 0 }).r(x + 6, y + 8, inner - 4, 3, '#4a4654', 2).r(x + 7, y + 7, 4, 2, '#e8d8c8', 3); if (R() > .5 && cw > 24) { const t = TARP[R() * 4 | 0]; s.r(x + cw - 11, y + 2, 7, 10, t[0], 5).r(x + cw - 9, y + 2, 1, 10, t[2], 4); } r.lit(x0 + cw / 2, 14 + j * 16, 30, c, .95); }
    s.g(x + cw - 3, y + 11, 2, 1, on ? TEAL : '#50606a', .9); }
  if (!ladder) return;
  const X = r.x + x0 + cw + 3; s.with({ metal: 9, gloss: 120 }).r(X, r.y + 9, 1, 30, '#98a8ac', 7).r(X + 5, r.y + 9, 1, 30, '#98a8ac', 7); for (let k = 0; k < 9; k++) s.r(X, r.y + 11 + k * 3, 6, 1, '#b8c8cc', 8); s.with({ metal: 0 });
}
const cloth = (r: Room, x: number, y: number, n: number, w = 6, h = 13): void => { for (let i = 0; i < n; i++) { const t = TARP[(i + 1) % 4], X = r.x + x + i * (w + 1); r.s.r(X, r.y + y, w, h, t[0], 4).r(X, r.y + y, w, 1, t[1], 5).r(X + w - 1, r.y + y, 1, h, t[2], 3); } };
const loft: Fill = r => { capsules(r, 3, 32, true); if (r.R() > .5) r.s.box(r.x + 38, r.b - 9, 7, 6, '#7a5a78', '#ac88a4', '#4a3650', 5); };
/** Two rooms in one: a bunk and curtain, then a bench with a sewing arm. */
const shop = (v: number): Fill => r => { const { s, R } = r; capsules(r, 3, 30, false); s.r(r.x + 37, r.y + 8, 1, 32, INK, 3); cloth(r, 39, 9, 2, 6, 30);
  s.with({ metal: 5 }).box(r.x + 57, r.b - 14, 34, 3, '#8a6c4c', '#bc9870', '#4c3a2a', 6).r(r.x + 60, r.b - 11, 2, 8, '#5a4632', 4).r(r.x + 86, r.b - 11, 2, 8, '#5a4632', 4).box(r.x + 64, r.b - 21, 12, 7, v ? '#5a8a88' : '#a86a58', '#d8b098', '#503430', 7).r(r.x + 72, r.b - 23, 2, 9, '#c8d4d4', 8).with({ metal: 0 });
  for (let k = 0; k < 9; k++) s.r(r.x + 57 + k * 4, r.y + 14, 3, 4 + R() * 3, TARP[R() * 4 | 0][R() * 2 | 0], 5); s.r(r.x + 56, r.y + 21, 36, 1, '#8a9aa0', 6).g(r.x + 80, r.b - 19, 7, 5, v ? TEAL : CREAM, .8); r.lit(83, 26, 34, v ? TEAL : CREAM, .7); r.lamp(68, SODIUM, 1, 54); };
const STALL: Fill[] = [
  r => { const { s, R } = r; r.awning(2, 8, 44, TARP[0], 7); s.with({ metal: 6 }); // bench with an arc lamp
    for (let k = 0; k < 16; k++) s.r(r.x + 4 + (k % 8) * 5, r.y + 17 + (k / 8 | 0) * 6, 3, 4, ['#b88858', '#68a8a8', '#a0aeb4', '#7c6a90'][R() * 4 | 0], 5);
    s.box(r.x + 4, r.b - 14, 40, 11, '#4a5a64', '#90a4aa', '#26323a', 5).box(r.x + 12, r.b - 20, 12, 6, '#b8c0b8', '#eef4e8', '#66706c', 7).g(r.x + 21, r.b - 18, 2, 2, TEAL, 1).with({ metal: 0 }).g(r.x + 34, r.b - 17, 2, 2, '#e8ffff', 1, ARC); r.lit(35, 26, 44, '#b8f0ff', 1.2, { group: ARC }); r.lamp(23, CREAM, .95, 50); },
  r => { const { s, R } = r; s.with({ metal: 6 }).box(r.x + 4, r.b - 14, 40, 3, '#8a9aa0', '#c8d8dc', '#46545c', 6).r(r.x + 7, r.b - 11, 2, 8, '#56646c', 4).r(r.x + 39, r.b - 11, 2, 8, '#56646c', 4); // tool wall
    for (let k = 0; k < 13; k++) s.r(r.x + 5 + k * 3, r.y + 10 + R() * 2, 1 + R() * 2, 4 + R() * 5, ['#a8b8bc', '#b08058', '#5a9a98'][R() * 3 | 0], 5);
    s.box(r.x + 12, r.b - 21, 12, 7, '#b0885c', '#e0bc88', '#6a4c34', 7).g(r.x + 29, r.b - 20, 10, 6, TEAL, .7).with({ metal: 0 }); r.lit(34, 24, 32, TEAL, .7); r.lamp(18, SODIUM, 1); },
];
/** Scrap goes in on the left, passes the furnace and the press, and leaves as crates. */
const fabricator: Fill = r => { const { s, R } = r;
  for (let k = 0; k < 34; k++) s.r(r.x + 4 + R() * 24, r.b - 4 - R() * R() * 15, 2 + R() * 4, 2, ['#7a5a44', '#54706c', '#8a989c', '#6a4636'][R() * 4 | 0], 4);
  s.with({ metal: 8, gloss: 120 }).box(r.x + 34, r.y + 9, 42, 31, '#3c4c58', '#7c929c', '#1c2830', 6).box(r.x + 38, r.y + 13, 26, 18, '#2a3640', '#54666e', '#141c22', 4);
  for (let k = 0; k < 13; k++) s.g(r.x + 40, r.y + 16 + k, 22, 1, k < 4 ? '#ffe8b0' : k < 9 ? '#ff9c50' : '#d8683c', .95 - k * .03); for (let k = 0; k < 3; k++) s.g(r.x + 68, r.y + 14 + k * 5, 3, 3, k ? TEAL : CREAM, 1);
  s.box(r.x + 80, r.b - 11, 60, 4, '#52646e', '#90a8b0', '#26323a', 6); for (let k = 0; k < 8; k++) s.r(r.x + 82 + k * 7, r.b - 10, 3, 2, '#1c2830', 6).r(r.x + 84 + k * 8, r.b - 7, 1, 4, '#3a4a54', 4);
  s.box(r.x + 86, r.y + 7, 16, 9, '#6a7a84', '#a8bcc4', '#36444c', 7).r(r.x + 92, r.y + 16, 4, 8, '#b8c8cc', 8).box(r.x + 87, r.y + 24, 14, 3, '#8a989c', '#d0dce0', '#46545c', 8).with({ metal: 0 });
  for (const q of [108, 124]) s.box(r.x + q, r.b - 21, 11, 10, '#96744a', '#ccac78', '#54402a', 7).r(r.x + q + 5, r.b - 20, 1, 8, '#6a5034', 8);
  s.g(r.x + 91, r.b - 14, 5, 2, '#ffd890', 1); r.lit(51, 24, 84, '#ff9448', 1.45); r.lit(94, 28, 36, '#ffd890', .7); r.lamp(124, CREAM, .8, 50); r.steam.push([44, 9], [68, 9]); };
/** Eight seats, a tank of steam and paper lamps in one bay. */
const counter = (v: number): Fill => r => { const { s, R } = r, c = v ? '#ff9a70' : '#ffa858';
  for (let k = 0; k < 13; k++) s.r(r.x + 4 + k * 3, r.y + 15 + R(), 2, 4, ['#d89858', '#6aa89c', '#e8d8b0', '#a87c98'][R() * 4 | 0], 5); s.r(r.x + 3, r.y + 19, 41, 1, '#8a6a4c', 6);
  s.with({ gloss: 140 }).box(r.x + 2, r.b - 15, 44, 3, '#b08a5c', '#ecc890', '#66482e', 6).box(r.x + 4, r.b - 12, 40, 9, v ? '#6a3c44' : '#2c5a5c', v ? '#a86a6c' : '#4c8a88', '#183436', 5); for (let k = 0; k < 8; k++) s.r(r.x + 6 + k * 5, r.b - 11, 2, 7, v ? '#84505a' : '#3a7070', 6);
  s.with({ metal: 8 }).box(r.x + 6, r.b - 21, 10, 6, '#90a0a4', '#d8e4e4', '#4c5a60', 7).box(r.x + 27, r.b - 19, 7, 4, '#90a0a4', '#d8e4e4', '#4c5a60', 7).with({ metal: 0 });
  for (const x of [8, 24, 40]) { s.r(r.x + x, r.y + 6, 1, 2, INK).g(r.x + x - 3, r.y + 8, 7, 5, c, 1).g(r.x + x - 1, r.y + 9, 3, 3, '#fff0c0', 1); } r.lit(24, 12, 62, '#ffa050', 1.25, { seg: [15, 0] }); r.steam.push([11, 21]); };
/** Tiled tubs, warm water and towels. */
const bath: Fill = r => { const { s, R } = r; s.with({ gloss: 190 }); for (let j = 0; j < 7; j++) for (let i = 0; i < r.w / 6 - 1; i++) s.r(r.x + 2 + i * 6 + (j & 1) * 3, r.y + 8 + j * 4, 5, 3, ['#2c7478', '#358488', '#286468'][R() * 3 | 0], 2);
  s.with({ metal: 6 }).box(r.x + 6, r.b - 14, 60, 11, '#5c8084', '#b0dcd8', '#2c4c50', 6).box(r.x + 72, r.b - 14, 34, 11, '#5c8084', '#b0dcd8', '#2c4c50', 6).with({ metal: 0 });
  for (const [q, n] of [[8, 56], [74, 30]]) for (let k = 0; k < 4; k++) s.g(r.x + q, r.b - 12 + k, n, 1, k ? '#46d8c8' : '#c0fff4', .75 - k * .12);
  for (const q of [22, 46, 88]) s.r(r.x + q, r.y + 9, 1, 12, '#a0b8bc', 7).r(r.x + q - 2, r.y + 9, 5, 2, '#c8dcdc', 7); r.lit(36, 30, 62, '#48e8d4', 1.2, { seg: [26, 0] }); r.lit(88, 30, 44, '#48e8d4', 1, { seg: [12, 0] });
  cloth(r, 113, 13, 4); s.r(r.x + 111, r.y + 12, 31, 1, '#a0aeb0', 6); r.bench(113, 26); r.lamp(126, CREAM, .85, 50); r.steam.push([18, 26], [46, 26], [88, 26]); };
/** A Meridian Grid cabinet: neat, sealed and not from round here. */
const tap: Fill = r => { const { s } = r; s.with({ metal: 7, gloss: 170 }).box(r.x + 8, r.y + 9, 32, 31, '#c0c8cc', '#f0f6f8', '#6a767c', 7).box(r.x + 12, r.y + 13, 24, 11, '#16222c', '#46606c', '#0a1016', 8); for (let k = 0; k < 5; k++) s.g(r.x + 14 + k * 4, r.y + 21 - (k * 7 % 5), 3, 2 + k * 7 % 5, '#8cc8ff', 1);
  for (let k = 0; k < 4; k++) s.r(r.x + 13 + k * 6, r.y + 28, 4, 8, '#8a969c', 8).r(r.x + 13 + k * 6, r.y + 28, 4, 1, '#e0e8ea', 8); for (const q of [4, 42]) s.r(r.x + q, r.y + 6, 2, 34, '#2c3a44', 5).r(r.x + q, r.y + 6, 1, 34, '#64788a', 6); s.with({ metal: 0 }); r.lit(24, 18, 44, '#8cc8ff', 1); };
/** The wheel itself turns, so view.ts draws it. */
const turbine: Fill = r => { const { s } = r; s.with({ metal: 6 }).grad(r.x + 2, r.y + 8, 44, 32, ['#101c26', '#0c1820', '#0a2028']).box(r.x + 1, r.y + 34, 46, 3, '#54686c', '#90b0b0', '#283438', 5).box(r.x + 2, r.y + 8, 5, 26, '#4a5e68', '#7c98a0', '#26343c', 6).box(r.x + 41, r.y + 8, 5, 26, '#4a5e68', '#7c98a0', '#26343c', 6); for (let k = 0; k < 3; k++) s.g(r.x + 3, r.y + 12 + k * 6, 2, 2, TEAL, 1); s.with({ metal: 0 }); r.lit(24, 24, 40, TEAL, .8); };
const vault: Fill = r => { const { s } = r; for (let i = 0; i < 4; i++) { const X = r.x + 6 + i * 22; s.with({ metal: 8, gloss: 160 }).box(X, r.y + 10, 17, 30, '#4a5a68', '#90a8b4', '#26323c', 6).box(X + 5, r.y + 7, 7, 3, '#a88858', '#e0c088', '#5a4428', 7).box(X + 3, r.y + 14, 11, 20, '#14202a', '#3c5460', '#0a1016', 7).with({ metal: 0 }); for (let k = 0; k < 5; k++) s.g(X + 5, r.y + 30 - k * 4, 7, 2, k > 3 ? CREAM : TEAL, .95 - k * .1); r.lit(6 + i * 22 + 8, 24, 26, TEAL, .75); } s.sag(r.x + 12, r.y + 7, r.x + 84, r.y + 7, 2, '#a86a48'); };
/** The way in: arrivals board, benches, scales for the Parts. */
const pier: Fill = r => { const { s, R } = r; s.with({ gloss: 120, metal: 4 }).box(r.x + 10, r.y + 9, 60, 14, '#1c2c38', '#52707c', '#0e1820', 4); script(s, r.x + 14, r.y + 11, 8, TEAL, R); s.g(r.x + 14, r.y + 19, 40, 1, CREAM, .8); r.lit(40, 18, 60, TEAL, .9, { seg: [20, 0] });
  s.box(r.x + 154, r.y + 9, 44, 14, '#1c2c38', '#52707c', '#0e1820', 4); script(s, r.x + 158, r.y + 11, 5, SODIUM, R); r.lit(176, 18, 52, SODIUM, .9); s.with({ metal: 0 }); r.bench(16); r.bench(50); r.bench(200, 30); r.plant(86); r.plant(236);
  s.with({ metal: 6 }).box(r.x + 152, r.b - 8, 30, 5, '#6a7a84', '#a8bcc4', '#36444c', 5).r(r.x + 182, r.b - 24, 2, 21, '#8a9aa4', 6).g(r.x + 179, r.b - 28, 8, 5, CREAM, 1).with({ metal: 0 }); for (const [q, k] of [[156, 18], [168, 18]]) s.box(r.x + q, r.b - k, 11, 10, '#96744a', '#ccac78', '#54402a', 6); r.lamp(70, CREAM, .8, 60); r.lamp(214, CREAM, .8, 60); };
const concourse = (v: number): Fill => r => { for (let q = 0; q < 3; q++) r.lamp(24 + q * 48, (q + v) & 1 ? CREAM : SODIUM, .9); r.bench(12, 28); r.bench(100, 28); r.plant(52); r.plant(92); r.s.with({ metal: 5 }).box(r.x + 60, r.b - 22, 22, 19, '#1c2c38', '#52707c', '#0e1820', 6).with({ metal: 0 }); for (let k = 0; k < 4; k++) r.s.g(r.x + 63, r.b - 19 + k * 4, 6 + r.R() * 10, 2, k & 1 ? CREAM : TEAL, .9); r.lit(71, 30, 40, TEAL, .8);
  for (let k = 0; k < 14; k++) { const y = r.y + 13 + Math.sin((k + .5) / 14 * Math.PI) * 5, t = TARP[(k + v) % 4]; for (let q = 0; q < 5; q++) r.s.r(r.x + 4 + k * 10 + q * .5, y + q, 5 - q, 1, t[q > 2 ? 0 : 1], 4); } };
/** Bare deck between modules: people cross it, nobody has moved in. */
const walkway = (i: number): Fill => r => { const { s, R } = r; s.speck(r.x, r.y + 8, r.w, 34, '#1c2833', 70, R); if (i) s.line(r.x + 30, r.b - 3, r.x + 34, r.y + 14, '#7c6448', 5).line(r.x + 40, r.b - 3, r.x + 35, r.y + 14, '#645038', 5); else s.box(r.x + 8, r.b - 12, 13, 9, '#6a5238', '#94764e', '#3a2c1e', 4); r.lamp(24, CREAM, .5, 44); };
function script(s: Surf, x: number, y: number, n: number, c: string, R: Random): void { for (let i = 0; i < n; i++) glyph(s, x + i * 6.5, y, c, R, .95); }

export function paintPieces(): Pieces {
  const s = new Surf(768, 720), R = rng(77); let X = 0, Y = 0, row = 0;
  const cell = (w: number, h: number, fn: (x: number, y: number, p: Piece) => void): Piece => {
    if (X + w > s.w) { X = 0; Y += row; row = 0; }
    if (Y + h > s.h) throw new Error('module sheet is full');
    const p: Piece = { uv: [X, Y, w, h], lights: [], steam: [] }; s.pen(); fn(X, Y, p); X += w + 1; row = Math.max(row, h + 1); return p; };
  const room = (w: number, ramp: string[], fill: Fill): Piece => cell(w, ROOM_H, (x, y, p) => { const r = new Room(s, R, x, y, w).shell(ramp); fill(r); p.lights = r.lights; p.steam = r.steam; });
  const set = (k: RoomKind, ...looks: [string[], Fill][]) => looks.map(([ramp, fill]) => room(SHAPE[k].width * BAY, ramp, fill));
  const iron = { flags: EXPOSED, gloss: 130, metal: 7 };

  const rooms: Pieces['rooms'] = {
    hall: set('hall', [WARM, pier]),
    loft: set('loft', ...[DUSK, WARM, IRON, DUSK, WARM, COOL].map((ramp): [string[], Fill] => [ramp, loft])),
    workshop: set('workshop', [WARM, shop(0)], [DUSK, shop(1)], [IRON, shop(0)]),
    stall: set('stall', [IRON, STALL[0]], [WARM, STALL[1]], [COOL, STALL[0]]),
    fabricator: set('fabricator', [IRON, fabricator], [COOL, fabricator]),
    noodle: set('noodle', [WARM, counter(0)], [DUSK, counter(1)], [WARM, counter(1)]),
    bathhouse: set('bathhouse', [TILED, bath]),
    tap: set('tap', [COOL, tap]), turbine: set('turbine', [IRON, turbine]), battery: set('battery', [COOL, vault]), concourse: set('concourse', [DUSK, concourse(0)], [WARM, concourse(1)]),
  };
  return {
    rooms, walkway: [0, 1].map(i => room(BAY, IRON, walkway(i))),
    plate: cell(BAY, 5, (x, y) => { s.pen(iron).box(x, y, BAY, 5, '#48606c', '#8cb0b8', '#1c2a34', 6); for (let i = 0; i < 2; i++) if (R() > .3) s.r(x + i * 24, y + 1, 12 + R() * 11, 3, RUST[R() * 3 | 0], 6.4); for (let i = 4; i < BAY; i += 16) s.px(x + i, y + 2, '#1c2a34', 4); }),
    post: cell(6, DECK, (x, y) => { s.pen(iron).grad(x, y, 6, DECK, ['#5c7480', '#46596a', '#344450'], 5).r(x, y, 1, DECK, '#8cacb4', 3).r(x + 5, y, 1, DECK, '#1c2a34', 3); for (let j = 9; j < DECK; j += 12) s.px(x + 3, y + j, '#a0bcc4', 7); s.r(x, y + 20, 6, 8, RUST[0], 6).r(x, y + 38, 6, 4, RUST[2], 6); }),
    rail: cell(BAY, 7, (x, y) => { s.pen({ flags: EXPOSED, gloss: 140, metal: 8 }).r(x, y + 6, BAY, 1, '#8cacb4', 4).r(x + 24, y, 1, 6, '#64808a', 5); }),
    ramp: cell(BAY, DECK * 2 - 5, (x, y) => { // two flights that double back at a landing
      const w = BAY, h = DECK * 2 - 5, r = new Room(s, R, x, y, w); new Room(s, R, x, y, w).shell(IRON); s.pen({ flags: INTERIOR, gloss: 40 }).grad(x, y + ROOM_H, w, 5, IRON); new Room(s, R, x, y + DECK, w).shell(IRON);
      s.pen({ flags: INTERIOR, gloss: 110, metal: 7 }); for (let k = 0; k < w - 4; k++) { const t = k / (w - 6), low = y + h - Math.min(24, Math.round(t * 24)) - 1, high = y + h - DECK + Math.min(24, Math.round(t * 24)) - 1; for (const Y0 of [low, high]) s.r(x + 1 + k, Y0, 1, 3, k % 5 === 0 ? '#b8c8cc' : '#6c828a', 6).px(x + 1 + k, Y0 + 3, '#1c2830', 4); if (k % 9 === 4) s.r(x + 1 + k, low - 8, 1, 8, '#7c9094', 6).r(x + 1 + k, high - 8, 1, 8, '#7c9094', 6); s.px(x + 1 + k, low - 8, '#94a8ac', 6).px(x + 1 + k, high - 8, '#94a8ac', 6); }
      s.pen({ flags: INTERIOR }).g(x + w - 6, y + 60, 3, 5, CREAM, 1); r.lights.push(makeLamp(w - 5, 62, 60, SODIUM, { ext: 0, k: .9, clip: [0, 0, w, h] })); }),
    // A spine: two tracks between three posts, with the bundled cables running down the middle.
    lane: cell(BAY, DECK, (x, y) => { s.pen({ flags: INTERIOR, gloss: 120, metal: 6 }).grad(x, y, BAY, DECK, ['#0e1a24', '#14222e', '#1a2a36']); for (const o of [2, 25]) { for (let j = 0; j < DECK; j += 12) s.line(x + o, y + j, x + o + 20, y + j + 11, '#24384a', 1); for (const [q, c] of [[6, '#4c7a84'], [14, '#7a5c44']] as [number, string][]) s.r(x + o + q, y, 1, DECK, c, 3); }
      for (const q of [0, 23, 46]) s.r(x + q, y, 1, DECK, '#80a0ac', 5).r(x + q + 1, y, 1, DECK, '#4a6472', 5); s.g(x + 23, y + 18, 2, 3, TEAL, .9); }),
    laneOpen: cell(BAY, DECK, (x, y) => { s.pen(iron); for (const q of [0, 22, 45]) s.r(x + q, y, 1, DECK, '#8cacb4', 5).r(x + q + 1, y, 2, DECK, '#4c6470', 5); for (let j = 0; j < DECK; j += 16) s.r(x, y + j, BAY, 2, '#54707c', 6).line(x + 3, y + j + 15, x + 21, y + j + 2, '#3c5460', 4).line(x + 44, y + j + 15, x + 26, y + j + 2, '#3c5460', 4); }),
    laneTop: cell(BAY, 14, (x, y) => { s.pen(iron).box(x, y + 6, BAY, 8, '#54707c', '#8cb0b8', '#24343e', 7); for (const q of [8, 31]) s.r(x + q, y + 1, 8, 5, '#7a5c48', 6).r(x + q, y + 1, 8, 1, '#ac8868', 7); s.pen({ flags: EXPOSED }).g(x + 22, y, 4, 2, TEAL, 1, BEACON); }),
    sill: cell(BAY, 3, (x, y) => { s.pen({ flags: EXPOSED, gloss: 140, metal: 8 }).box(x, y, BAY, 3, '#587480', '#a0c4cc', '#24343e', 7); }),
    stop: cell(5, 5, (x, y) => { s.pen({ flags: EXPOSED }).r(x, y, 5, 5, INK, 8).g(x + 1, y + 1, 3, 3, SODIUM, 1); }),
    track: cell(2, DECK, (x, y) => { s.pen({ flags: EXPOSED }).g(x, y, 2, DECK, SODIUM, .7); }),
    roof: [
      cell(74, 34, (x, y, p) => { for (let k = 0; k < 74; k++) { const q = y + 1 + Math.abs(k - 30) * .16 + (Math.sin(k * .3) + 1) * .7; s.pen({ flags: EXPOSED, gloss: 100 }).r(x + k, q, 1, 7, k % 18 < 9 ? TARP[0][0] : TARP[0][1], 7 - k % 9 * .3).px(x + k, q + 7, TARP[0][2], 6); } for (const q of [3, 70]) s.r(x + q, y + 13, 2, 21, '#6a5a44', 5); s.box(x + 12, y + 22, 14, 12, '#a07c50', '#d0a874', '#5c462e', 5).box(x + 30, y + 26, 12, 8, '#7c8c90', '#a8bcbc', '#40505a', 5).g(x + 38, y + 14, 5, 4, CREAM, 1); p.lights.push(makeLamp(40, 19, 70, SODIUM, { k: 1.1 })); p.steam.push([36, 24]); }),
      cell(32, 38, (x, y) => { s.pen(iron).box(x + 2, y + 4, 28, 28, '#6a5a50', '#a08c78', '#3a302c', 6); for (let i = 0; i < 4; i++) s.r(x + 2 + i * 8, y + 4, 1, 28, '#4a3e38', 4); s.box(x, y, 32, 4, '#54706c', '#8cb0a8', '#2a3c3c', 7).line(x + 5, y + 32, x + 3, y + 37, '#5a6c74', 4).line(x + 26, y + 32, x + 28, y + 37, '#5a6c74', 4); }),
      cell(52, 20, (x, y) => { const r = new Room(s, R, x, y + 20 - ROOM_H + 3, 52); s.pen({ flags: EXPOSED, gloss: 70 }); for (const q of [9, 25, 41]) r.plant(q); }),
    ],
    board: cell(82, 40, (x, y, p) => { const h = BOARD.length * 14 + 4; s.pen(iron); for (let i = 0; i < 4; i++) s.r(x + 6 + i * 22, y, 2, 40, '#3e545e', 3); s.box(x, y, 82, h, '#101c24', '#547078', '#080e14', 6); BOARD.forEach((l, i) => text(s, l, x + (82 - l.length * 8 + 2) / 2 | 0, y + 5 + i * 14, i ? TEAL : SODIUM, 1, 2, SIGN + 1)); for (const [q, c] of [[8, SODIUM], [24, TEAL]] as [number, string][]) p.lights.push(makeLamp(41, q, 110, c, { k: .75, seg: [29, 0], group: SIGN + 1, z: 24 })); }),
    signs: [[5, SODIUM, 2], [4, TEAL, 3]].map(([n, c, g]) => cell(24, (n as number) * 14 + 6, (x, y, p) => { const h = (n as number) * 14 + 6; s.pen({ flags: EXPOSED, gloss: 150, metal: 6 }).r(x, y + 8, 24, 2, '#3a4a54', 4).r(x, y + h - 10, 24, 2, '#3a4a54', 4).box(x + 3, y, 18, h, '#14202a', '#587078', '#0a1016', 7); for (let i = 0; i < (n as number); i++) glyph(s, x + 7, y + 4 + i * 14, c as string, R, 1, 2, SIGN + (g as number)); p.lights.push(makeLamp(12, h / 2, 120, c as string, { k: .95, seg: [0, h / 2 - 8], group: SIGN + (g as number), z: 22 })); })),
    // The Lidbreaker in five stages, 144 x 96, standing on its spine.
    crown: [0, 1, 2, 3, 4].map(n => cell(144, 96, (x, y, p) => { const { r, box, line, g } = { r: s.r.bind(s), box: s.box.bind(s), line: s.line.bind(s), g: s.g.bind(s) }, b = y + 96;
      s.pen(iron); box(x + 8, b - 10, 128, 10, '#54707c', '#a0c4cc', '#24343e', 6); for (let i = 0; i < 8; i++) r(x + 14 + i * 16, b - 8, 3, 6, '#b0885c', 7);
      const ribs = [0, 2, 4, 6, 8][n]; for (let i = 0; i < ribs; i++) { const side = i & 1 ? 1 : -1, k = i >> 1; for (let t = 0; t <= 40; t++) { const q = t / 40, X = x + 72 + side * (60 - k * 15) * (1 - q * q * .82), Yy = b - 10 - q * (58 + k * 6); r(X, Yy, 4 - (q * 2 | 0), 3, k & 1 ? '#6a7a84' : '#8a6448', 7).px(X, Yy, k & 1 ? '#c0d4dc' : '#d0a078', 8); } }
      if (n < 4) for (const q of [4, 138]) { r(x + q, y + 14, 2, 82, '#7c6448', 5); for (let j = 20; j < 90; j += 14) line(x + q - 3, y + j, x + q + 5, y + j + 6, '#a08460', 6); }
      if (n > 1) for (let j = 0; j < 3; j++) r(x + 40 - j * 3 + n * 2, b - 26 - j * 16, 64 + j * 6 - n * 4, 2, '#a0b4bc', 8);
      if (n > 2) { box(x + 60, b - 74, 24, 64, '#3c4c58', '#8ca4ae', '#1c2830', 7); for (let k = 0; k < 7; k++) g(x + 65, b - 68 + k * 8, 14, 3, k & 1 ? '#ffd890' : '#ffb060', 1); p.lights.push(makeLamp(72, 52, 120, SODIUM, { k: 1.2, seg: [0, 22] })); }
      if (n > 3) { for (let k = 0; k < 22; k++) { const w = 1 + k * .55; r(x + 72 - w, y + k, w * 2, 1, k % 5 < 2 ? '#e8d8a8' : '#b89858', 9); } for (const q of [22, 122]) g(x + q, b - 14, 4, 4, TEAL, 1, BEACON); p.lights.push(makeLamp(72, 12, 90, CREAM, { k: 1 })); } })),
    banner: cell(46, 12, (x, y) => { s.pen({ flags: EXPOSED, gloss: 50 }).box(x, y, 46, 12, '#e0d4b8', '#fff4d8', '#9c8c6c', 7); for (let i = 0; i < 6; i++) glyph(s, x + 3 + i * 7, y + 3, '#a83c30', R, .5); }),
    art: s.finish(),
  };
}
