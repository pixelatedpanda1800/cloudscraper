// Every piece the player can build, painted once onto one sheet and reused.
// A room tile covers the 43 pixels between a deck's plate and its floor.
import { Surf, rng, text, glyph, mix, EXPOSED, INTERIOR, ARC, SIGN, BEACON, type Random, type Rect } from './paint';
import { INK, IRON, RUST, TARP, TEAL, SODIUM, CREAM, lamp as makeLamp } from './city';
import type { Light } from './gfx';
import { BAY, DECK, LANE_W, TILE } from './layout';
import { BOARD } from './title';
import { STAIR_WIDTH } from '../sim/constants';
import { CATALOG } from '../sim/catalog';
import type { FacilityKind } from '../sim/types';

export const ROOM_H = 43;
/** A painted piece: its place on the sheet, and lights and steam relative to it. */
export interface Piece { uv: Rect; lights: Light[]; steam: [number, number][] }
type RoomKind = Exclude<FacilityKind, 'lobby'>;
export interface Pieces {
  art: Surf;
  rooms: Record<RoomKind, Piece[]>;
  hall: Piece[]; concourse: Piece[]; walkway: Piece[];
  plate: Piece; post: Piece; rail: Piece; ramp: Piece;
  lane: Record<'standard' | 'service' | 'express', Piece>; laneOpen: Piece; laneTop: Piece; sill: Piece;
  roof: Piece[]; board: Piece; signs: Piece[]; notice: Piece;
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
const WORK: Fill[] = [
  r => { const { s, R } = r; r.awning(3, 8, 48, TARP[0], 7); s.with({ metal: 6 }); // repair bench with an arc lamp
    for (let k = 0; k < 18; k++) s.r(r.x + 5 + (k % 9) * 5, r.y + 17 + (k / 9 | 0) * 6, 3, 4, ['#b88858', '#68a8a8', '#a0aeb4', '#7c6a90'][R() * 4 | 0], 5);
    s.box(r.x + 5, r.b - 14, 44, 11, '#4a5a64', '#90a4aa', '#26323a', 5).box(r.x + 14, r.b - 20, 12, 6, '#b8c0b8', '#eef4e8', '#66706c', 7).g(r.x + 23, r.b - 18, 2, 2, TEAL, 1).with({ metal: 0 }).g(r.x + 37, r.b - 17, 2, 2, '#e8ffff', 1, ARC); r.lit(38, 26, 46, '#b8f0ff', 1.2, { group: ARC }); r.lamp(27, CREAM, .95, 50); },
  r => { const { s, R } = r; s.with({ metal: 6 }).box(r.x + 6, r.b - 14, 42, 3, '#8a9aa0', '#c8d8dc', '#46545c', 6).r(r.x + 9, r.b - 11, 2, 8, '#56646c', 4).r(r.x + 43, r.b - 11, 2, 8, '#56646c', 4); // tool wall
    for (let k = 0; k < 14; k++) s.r(r.x + 6 + k * 3, r.y + 10 + R() * 2, 1 + R() * 2, 4 + R() * 5, ['#a8b8bc', '#b08058', '#5a9a98'][R() * 3 | 0], 5);
    s.box(r.x + 14, r.b - 21, 12, 7, '#b0885c', '#e0bc88', '#6a4c34', 7).g(r.x + 32, r.b - 20, 10, 6, TEAL, .7).with({ metal: 0 }); r.lit(37, 24, 32, TEAL, .7); r.lamp(20, SODIUM, 1); },
  r => { const { s } = r; s.with({ metal: 8, gloss: 120 }).box(r.x + 5, r.y + 9, 44, 31, '#3c4c58', '#7c929c', '#1c2830', 6).box(r.x + 9, r.y + 13, 28, 17, '#2a3640', '#54666e', '#141c22', 4); // small press
    for (let k = 0; k < 11; k++) s.g(r.x + 11, r.y + 17 + k, 24, 1, k < 4 ? '#ffe0a0' : k < 8 ? '#ff9c50' : '#d8683c', .95 - k * .03); s.r(r.x + 19, r.y + 13, 8, 7, '#8a989c', 7).r(r.x + 15, r.y + 20, 16, 2, '#b8c8cc', 8);
    for (let k = 0; k < 3; k++) s.g(r.x + 40, r.y + 14 + k * 4, 2, 2, k ? TEAL : CREAM, 1); for (let k = 0; k < 4; k++) s.r(r.x + 40, r.y + 28 + k * 3, 7, 1, '#1c2830', 5); s.with({ metal: 0 }); r.lit(23, 22, 66, '#ff9448', 1.35); r.steam.push([41, 10]); },
  r => { const { s, R } = r; s.with({ gloss: 140, metal: 3 }); // signal desk: a wall of small screens
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { const c = [TEAL, '#ffd890', '#a9c4ff'][R() * 3 | 0], X = r.x + 6 + i * 11, Y = r.y + 10 + j * 9; s.box(X, Y, 10, 8, '#1c2c38', '#52707c', '#0e1820', 4).g(X + 1, Y + 1, 8, 5, c, .32); for (let q = 0; q < 2; q++) s.g(X + 2, Y + 2 + q * 2, 2 + R() * 5, 1, c, 1); }
    s.box(r.x + 5, r.b - 13, 44, 3, '#6c7a8a', '#a8b8c4', '#3a4450', 6).with({ metal: 0 }).r(r.x + 8, r.b - 10, 2, 7, '#3a4450', 4).r(r.x + 44, r.b - 10, 2, 7, '#3a4450', 4).box(r.x + 17, r.b - 8, 7, 5, '#7a5a78', '#ac88a4', '#4a3650', 6); r.lit(27, 20, 52, '#8fe4e0', 1); r.lamp(42, CREAM, .7, 46); },
];
const counter: Fill = r => { const { s, R } = r; // eight seats at the counter, a tank of steam and paper lamps
  for (let k = 0; k < 8; k++) s.r(r.x + 5 + k * 6, r.y + 17, 4, 3, '#8a6a4c', 4); for (let k = 0; k < 17; k++) s.r(r.x + 5 + k * 2.8, r.y + 13 + R(), 2, 4, ['#d89858', '#6aa89c', '#e8d8b0', '#a87c98'][R() * 4 | 0], 5);
  s.with({ gloss: 140 }).box(r.x + 3, r.b - 16, 54, 3, '#b08a5c', '#ecc890', '#66482e', 6).box(r.x + 5, r.b - 13, 50, 10, '#2c5a5c', '#4c8a88', '#183436', 5); for (let k = 0; k < 9; k++) s.r(r.x + 7 + k * 5, r.b - 12, 3, 8, k & 1 ? '#3a7070' : '#224a4c', 6);
  s.with({ metal: 8 }).box(r.x + 9, r.b - 22, 10, 6, '#90a0a4', '#d8e4e4', '#4c5a60', 7).box(r.x + 34, r.b - 20, 7, 4, '#90a0a4', '#d8e4e4', '#4c5a60', 7).with({ metal: 0 });
  for (const q of [64, 74, 84]) s.box(r.x + q, r.b - 10, 6, 2, '#b08a5c', '#ecc890', '#66482e', 5).r(r.x + q + 2, r.b - 8, 2, 5, '#5a4632', 4); script(s, r.x + 62, r.y + 14, 4, CREAM, R); r.lit(76, 18, 40, CREAM, .6);
  for (const x of [14, 44, 80]) { s.r(r.x + x, r.y + 6, 1, 2, INK).g(r.x + x - 3, r.y + 8, 7, 5, '#ffa858', 1).g(r.x + x - 1, r.y + 9, 3, 3, '#fff0c0', 1); r.lit(x, 12, 50, '#ffa050', 1); } r.steam.push([14, 20]); };
const wash: Fill = r => { const { s, R } = r; s.with({ gloss: 190 }); for (let j = 0; j < 7; j++) for (let i = 0; i < r.w / 6 - 1; i++) s.r(r.x + 2 + i * 6 + (j & 1) * 3, r.y + 8 + j * 4, 5, 3, ['#2c7478', '#358488', '#286468'][R() * 3 | 0], 2);
  for (const q of [6, 27, 48]) { s.with({ metal: 6 }).box(r.x + q, r.b - 17, 18, 14, '#5c8084', '#b0dcd8', '#2c4c50', 6).with({ metal: 0 }); for (let y = -4; y <= 4; y++) { const n = Math.sqrt(16 - y * y) | 0; s.g(r.x + q + 9 - n, r.b - 9 + y, n * 2 + 1, 1, '#56f0dc', .6); } } r.lit(36, 32, 54, '#48e8d4', 1.2, { seg: [24, 0] });
  for (let i = 0; i < 3; i++) { const t = TARP[i + 1], X = r.x + 66 + i * 7; s.r(X, r.y + 14, 6, 13, t[0], 4).r(X, r.y + 14, 6, 1, t[1], 5).r(X + 5, r.y + 14, 1, 13, t[2], 3); } s.r(r.x + 64, r.y + 13, 23, 1, '#a0aeb0', 6); r.lamp(76, CREAM, .8, 50); r.steam.push([15, 24], [57, 24]); };
const warden: Fill = r => { const { s, R } = r; for (let i = 0; i < 4; i++) { const X = r.x + 5 + i * 9; s.with({ metal: 7, gloss: 120 }).box(X, r.y + 12, 8, 28, '#485864', '#80949c', '#222e36', 5).r(X + 5, r.y + 24, 1, 4, '#c8d4d4', 7); for (let k = 0; k < 3; k++) s.r(X + 2, r.y + 15 + k * 2, 4, 1, '#1c2830', 4); }
  s.with({ metal: 0 }).box(r.x + 46, r.y + 10, 38, 15, '#1c2c38', '#52707c', '#0e1820', 4); for (let k = 0; k < 6; k++) s.g(r.x + 49 + k * 5, r.y + 21 - R() * 7, 3, 2 + R() * 3, k % 3 ? TEAL : CREAM, .9); r.lit(65, 18, 46, TEAL, .9); s.box(r.x + 48, r.b - 13, 34, 3, '#8a6c4c', '#bc9870', '#4c3a2a', 6).r(r.x + 51, r.b - 10, 2, 7, '#5a4632', 4).r(r.x + 77, r.b - 10, 2, 7, '#5a4632', 4); r.lamp(24, CREAM, .9, 50); };
const hall = (i: number): Fill => r => { const { s, R } = r; s.with({ gloss: 120, metal: 4 }).box(r.x + 6, r.y + 10, 36, 13, '#1c2c38', '#52707c', '#0e1820', 4); script(s, r.x + 9, r.y + 12, 4, i % 2 ? CREAM : TEAL, R); s.g(r.x + 9, r.y + 19, 12 + R() * 16, 1, i % 2 ? TEAL : CREAM, .8); r.lit(24, 18, 44, i % 2 ? SODIUM : TEAL, .9); s.with({ metal: 0 }); r.bench(9); if (i === 1) s.box(r.x + 38, r.b - 10, 8, 7, '#a07c50', '#d0a874', '#5c462e', 6); };
const concourse = (i: number): Fill => r => { r.lamp(24, i & 1 ? CREAM : SODIUM, .85); r.bench(8, 22); r.plant(38); for (let k = 0; k < 4; k++) { const y = r.y + 16 + Math.sin((k + .5) / 4 * Math.PI) * 4, t = TARP[(k + i) % 4]; for (let q = 0; q < 5; q++) r.s.r(r.x + 6 + k * 10 + q * .5, y + q, 5 - q, 1, t[q > 2 ? 0 : 1], 4); } };
/** Bare deck between modules: people cross it, nobody has moved in. */
const walkway = (i: number): Fill => r => { const { s, R } = r; s.speck(r.x, r.y + 8, r.w, 34, '#1c2833', 70, R); if (i) s.line(r.x + 30, r.b - 3, r.x + 34, r.y + 14, '#7c6448', 5).line(r.x + 40, r.b - 3, r.x + 35, r.y + 14, '#645038', 5); else s.box(r.x + 8, r.b - 12, 13, 9, '#6a5238', '#94764e', '#3a2c1e', 4); r.lamp(24, CREAM, .5, 44); };
function script(s: Surf, x: number, y: number, n: number, c: string, R: Random): void { for (let i = 0; i < n; i++) glyph(s, x + i * 6.5, y, c, R, .95); }

export function paintPieces(): Pieces {
  const s = new Surf(768, 560), R = rng(77); let X = 0, Y = 0, row = 0;
  const cell = (w: number, h: number, fn: (x: number, y: number, p: Piece) => void): Piece => {
    if (X + w > s.w) { X = 0; Y += row; row = 0; }
    if (Y + h > s.h) throw new Error('module sheet is full');
    const p: Piece = { uv: [X, Y, w, h], lights: [], steam: [] }; s.pen(); fn(X, Y, p); X += w + 1; row = Math.max(row, h + 1); return p; };
  const room = (w: number, ramp: string[], fill: Fill): Piece => cell(w, ROOM_H, (x, y, p) => { const r = new Room(s, R, x, y, w).shell(ramp); fill(r); p.lights = r.lights; p.steam = r.steam; });
  const width = (k: RoomKind) => CATALOG[k].width * TILE, both = (a: string[], b: string[], f: Fill, w: number) => [room(w, a, f), room(w, b, f)];
  const iron = { flags: EXPOSED, gloss: 130, metal: 7 };

  const rooms: Pieces['rooms'] = {
    office: WORK.flatMap((f, i) => both([IRON, DUSK, IRON, COOL][i], [WARM, COOL, DUSK, DUSK][i], f, width('office'))),
    condo: [DUSK, WARM, IRON, DUSK, WARM].map(ramp => room(width('condo'), ramp, r => { capsules(r, 4, 31, true); capsules(r, 52, 31, true); })),
    fastfood: both(WARM, DUSK, counter, width('fastfood')),
    hotel: [WARM, DUSK, IRON, COOL].map(ramp => room(width('hotel'), ramp, r => capsules(r, 2, 20, false))),
    housekeeping: both(TILED, COOL, wash, width('housekeeping')),
    security: both(COOL, IRON, warden, width('security')),
  };
  const lane = (track: string): Piece => cell(LANE_W, DECK, (x, y) => { s.pen({ flags: INTERIOR, gloss: 120, metal: 6 }).grad(x, y, LANE_W, DECK, ['#0e1a24', '#14222e', '#1a2a36']); for (let j = 0; j < DECK; j += 12) s.line(x + 4, y + j, x + 23, y + j + 11, '#24384a', 1); for (const [q, c] of [[7, '#4c7a84'], [10, '#7a5c44'], [19, '#54506c']] as [number, string][]) s.r(x + q, y, 1, DECK, c, 3); for (const q of [2, 25]) s.r(x + q, y, 1, DECK, track, 5).r(x + q + 1, y, 1, DECK, '#4a6472', 5); s.g(x, y + 18, 2, 3, TEAL, .9); });
  return {
    rooms,
    hall: [0, 1, 2].map(i => room(BAY, WARM, hall(i))), concourse: [0, 1, 2].map(i => room(BAY, DUSK, concourse(i))), walkway: [0, 1].map(i => room(BAY, IRON, walkway(i))),
    plate: cell(BAY, 5, (x, y) => { s.pen(iron).box(x, y, BAY, 5, '#48606c', '#8cb0b8', '#1c2a34', 6); for (let i = 0; i < 2; i++) if (R() > .3) s.r(x + i * 24, y + 1, 12 + R() * 11, 3, RUST[R() * 3 | 0], 6.4); for (let i = 4; i < BAY; i += 16) s.px(x + i, y + 2, '#1c2a34', 4); }),
    post: cell(6, DECK, (x, y) => { s.pen(iron).grad(x, y, 6, DECK, ['#5c7480', '#46596a', '#344450'], 5).r(x, y, 1, DECK, '#8cacb4', 3).r(x + 5, y, 1, DECK, '#1c2a34', 3); for (let j = 9; j < DECK; j += 12) s.px(x + 3, y + j, '#a0bcc4', 7); s.r(x, y + 20, 6, 8, RUST[0], 6).r(x, y + 38, 6, 4, RUST[2], 6); }),
    rail: cell(BAY, 7, (x, y) => { s.pen({ flags: EXPOSED, gloss: 140, metal: 8 }).r(x, y + 6, BAY, 1, '#8cacb4', 4).r(x + 24, y, 1, 6, '#64808a', 5); }),
    ramp: cell(STAIR_WIDTH * TILE, DECK * 2 - 5, (x, y) => { // two flights that double back at a landing
      const w = STAIR_WIDTH * TILE, h = DECK * 2 - 5, r = new Room(s, R, x, y, w); new Room(s, R, x, y, w).shell(IRON); s.pen({ flags: INTERIOR, gloss: 40 }).grad(x, y + ROOM_H, w, 5, IRON); new Room(s, R, x, y + DECK, w).shell(IRON);
      s.pen({ flags: INTERIOR, gloss: 110, metal: 7 }); for (let k = 0; k < w - 4; k++) { const t = k / (w - 6), low = y + h - Math.min(24, Math.round(t * 24)) - 1, high = y + h - DECK + Math.min(24, Math.round(t * 24)) - 1; for (const Y0 of [low, high]) s.r(x + 1 + k, Y0, 1, 3, k % 5 === 0 ? '#b8c8cc' : '#6c828a', 6).px(x + 1 + k, Y0 + 3, '#1c2830', 4); if (k % 9 === 4) s.r(x + 1 + k, low - 8, 1, 8, '#7c9094', 6).r(x + 1 + k, high - 8, 1, 8, '#7c9094', 6); s.px(x + 1 + k, low - 8, '#94a8ac', 6).px(x + 1 + k, high - 8, '#94a8ac', 6); }
      s.pen({ flags: INTERIOR }).g(x + w - 6, y + 60, 3, 5, CREAM, 1); r.lights.push(makeLamp(w - 5, 62, 60, SODIUM, { ext: 0, k: .9, clip: [0, 0, w, h] })); }),
    lane: { standard: lane('#80a0ac'), service: lane('#80b494'), express: lane('#d0a868') },
    laneOpen: cell(LANE_W, DECK, (x, y) => { s.pen(iron); for (const q of [1, 24]) s.r(x + q, y, 1, DECK, '#8cacb4', 5).r(x + q + 1, y, 2, DECK, '#4c6470', 5); for (let j = 0; j < DECK; j += 16) s.r(x + 1, y + j, 26, 2, '#54707c', 6).line(x + 4, y + j + 15, x + 23, y + j + 2, '#3c5460', 4); }),
    laneTop: cell(LANE_W, 14, (x, y) => { s.pen(iron).box(x, y + 6, LANE_W, 8, '#54707c', '#8cb0b8', '#24343e', 7).r(x + 11, y + 1, 6, 5, '#7a5c48', 6).pen({ flags: EXPOSED }).g(x + 12, y, 4, 2, TEAL, 1, BEACON); }),
    sill: cell(LANE_W, 3, (x, y) => { s.pen({ flags: EXPOSED, gloss: 140, metal: 8 }).box(x, y, LANE_W, 3, '#587480', '#a0c4cc', '#24343e', 7); }),
    roof: [
      cell(74, 34, (x, y, p) => { for (let k = 0; k < 74; k++) { const q = y + 1 + Math.abs(k - 30) * .16 + (Math.sin(k * .3) + 1) * .7; s.pen({ flags: EXPOSED, gloss: 100 }).r(x + k, q, 1, 7, k % 18 < 9 ? TARP[0][0] : TARP[0][1], 7 - k % 9 * .3).px(x + k, q + 7, TARP[0][2], 6); } for (const q of [3, 70]) s.r(x + q, y + 13, 2, 21, '#6a5a44', 5); s.box(x + 12, y + 22, 14, 12, '#a07c50', '#d0a874', '#5c462e', 5).box(x + 30, y + 26, 12, 8, '#7c8c90', '#a8bcbc', '#40505a', 5).g(x + 38, y + 14, 5, 4, CREAM, 1); p.lights.push(makeLamp(40, 19, 70, SODIUM, { k: 1.1 })); p.steam.push([36, 24]); }),
      cell(32, 38, (x, y) => { s.pen(iron).box(x + 2, y + 4, 28, 28, '#6a5a50', '#a08c78', '#3a302c', 6); for (let i = 0; i < 4; i++) s.r(x + 2 + i * 8, y + 4, 1, 28, '#4a3e38', 4); s.box(x, y, 32, 4, '#54706c', '#8cb0a8', '#2a3c3c', 7).line(x + 5, y + 32, x + 3, y + 37, '#5a6c74', 4).line(x + 26, y + 32, x + 28, y + 37, '#5a6c74', 4); }),
      cell(52, 20, (x, y) => { const r = new Room(s, R, x, y + 20 - ROOM_H + 3, 52); s.pen({ flags: EXPOSED, gloss: 70 }); for (const q of [9, 25, 41]) r.plant(q); }),
    ],
    board: cell(82, 40, (x, y, p) => { const h = BOARD.length * 14 + 4; s.pen(iron); for (let i = 0; i < 4; i++) s.r(x + 6 + i * 22, y, 2, 40, '#3e545e', 3); s.box(x, y, 82, h, '#101c24', '#547078', '#080e14', 6); BOARD.forEach((l, i) => text(s, l, x + (82 - l.length * 8 + 2) / 2 | 0, y + 5 + i * 14, i ? TEAL : SODIUM, 1, 2, SIGN + 1)); for (const [q, c] of [[8, SODIUM], [24, TEAL]] as [number, string][]) p.lights.push(makeLamp(41, q, 110, c, { k: .75, seg: [29, 0], group: SIGN + 1, z: 24 })); }),
    signs: [[5, SODIUM, 2], [4, TEAL, 3]].map(([n, c, g]) => cell(24, (n as number) * 14 + 6, (x, y, p) => { const h = (n as number) * 14 + 6; s.pen({ flags: EXPOSED, gloss: 150, metal: 6 }).r(x, y + 8, 24, 2, '#3a4a54', 4).r(x, y + h - 10, 24, 2, '#3a4a54', 4).box(x + 3, y, 18, h, '#14202a', '#587078', '#0a1016', 7); for (let i = 0; i < (n as number); i++) glyph(s, x + 7, y + 4 + i * 14, c as string, R, 1, 2, SIGN + (g as number)); p.lights.push(makeLamp(12, h / 2, 120, c as string, { k: .95, seg: [0, h / 2 - 8], group: SIGN + (g as number), z: 22 })); })),
    notice: cell(9, 7, (x, y) => { s.pen({ flags: INTERIOR }).box(x, y, 9, 7, '#2a2018', '#6a5034', '#140e0a', 8).g(x + 2, y + 2, 5, 1, SODIUM, 1).g(x + 2, y + 4, 3, 1, SODIUM, 1); }),
    art: s.finish(),
  };
}
