// The scene itself: six Sump decks on Pier Nine, the drowned street and the skyline.
import { Surf, rng, text, glyph, mix, EXPOSED, PUDDLE, INTERIOR, BACKDROP, BLINK, SCAN, SIGN, ADVERT, ARC, BEACON } from './paint.js';
import { BOARD } from './title.js';

// One bay is 48 pixels wide and one deck 48 pixels high, as in the design document.
export const W = 1120, H = 530, GROUND = 450, FH = 48, BAY = 48, FLOORS = 6, SEA = 468, FLOOD = 440;
export const TOWER = { x0: 340, x1: 784 }, SHAFT = { x: 538, w: 48 }, TRACKS = [540, 563], ROOF = GROUND - FH * FLOORS;
export const PIER = { x0: 150, x1: 985 }, WHEEL = { x: 813, y: 462 };
export const feetY = f => GROUND - f * FH;
export const lights = [], rooms = [], steam = [];
const light = (x, y, r, c, o = {}) => lights.push({ x, y, z: 14, r, c, k: 1, group: 0, seg: [0, 0], clip: [-999, -999, 9999, 9999], ext: 1, ...o });
const INK = '#080d16', TEAL = '#4ce8d0', SODIUM = '#ffb060', CREAM = '#ffe9c0';
const IRON = ['#22303e', '#2e3f4e', '#3a4c5a'], RUST = ['#6a4636', '#8a5a40', '#54382f'], TARP = [['#2c7a78', '#58b0a4', '#1a4c50'], ['#8a7a58', '#c0ac7c', '#54483a'], ['#46608a', '#7c98bc', '#2a3a58'], ['#7a5a78', '#ac88a4', '#4a3650']];

// A module's back wall: patched iron plates, a pipe run and a doorway to the next module.
function shell(s, R, f, bay, bays, group, name, ramp = IRON, floor = '#5c6a72') {
  const x = bay < 4 ? 346 + bay * BAY : SHAFT.x + SHAFT.w + (bay - 4) * BAY, w = bays * BAY, b = feetY(f), y = b - 43;
  const r = { x, y, w, b, f, group, name, clip: [x, y, x + w, b + 5] }; rooms.push(r);
  s.pen({ flags: INTERIOR, group, gloss: 40 }).grad(x, y, w, 43, ramp);
  for (let i = x; i < x + w; i += 16) { s.r(i, y + 7, 1, 31, mix(ramp[0], INK, .4), -1); for (let k = 0; k < 3; k++) s.px(i + 2, y + 11 + k * 11, mix(ramp[2], '#ffffff', .15), 2); }
  for (let i = 0; i < bays * 2; i++) if (R() > .4) { const c = R() > .5 ? RUST[R() * 3 | 0] : mix(ramp[2], '#ffffff', .1), pw = 7 + R() * 9 | 0, ph = 5 + R() * 8 | 0, px = x + 3 + R() * (w - pw - 6) | 0, py = y + 9 + R() * 20 | 0; s.r(px, py, pw, ph, mix(ramp[1], c, .5), 1); s.px(px + 1, py + 1, '#8a9aa4', 2).px(px + pw - 2, py + 1, '#8a9aa4', 2); }
  s.r(x, y, w, 2, INK, 3).r(x, b - 5, w, 2, ramp[0], 1).with({ gloss: 120 }).r(x, b - 3, w, 3, floor);
  s.with({ gloss: 110, metal: 7 }).box(x, y + 3, w, 3, '#4a5c68', '#76909a', '#202c38', 3); for (let i = x + 9; i < x + w; i += 31) s.box(i, y + 2, 3, 5, '#5c7078', '#88a0a8', '#283640', 4);
  if (bay % 4) s.with({ gloss: 90, metal: 5 }).box(x - 2, y, 4, 13, '#40525e', '#6c8490', '#1c2832', 5).r(x - 2, y + 13, 1, 27, '#33434e', 3).r(x + 1, y + 13, 1, 27, '#1c2832', 3);
  s.with({ gloss: 50, metal: 0 }); return r;
}
const lit = (r, x, y, rad, c, k = 1, o = {}) => light(r.x + x, r.y + y, rad, c, { k, group: r.group, clip: r.clip, ext: 0, ...o });
function lamp(s, r, x, c = SODIUM, k = 1, rad = 56) { s.r(r.x + x, r.y + 6, 1, 3, INK, 2).g(r.x + x - 4, r.y + 9, 9, 2, c, 1.1); lit(r, x, 12, rad, c, k, { seg: [4, 0] }); }
const plant = (s, x, b, R, c = ['#1f5a4c', '#2f8a68', '#66c08a']) => { s.box(x - 3, b - 5, 7, 5, '#5a5a5e', '#88888a', '#34363c', 3); for (let i = 0; i < 26; i++) { const a = R() * 3.14, d = 2 + R() * 8; s.px(x + Math.cos(a) * d * .8, b - 6 - Math.sin(a) * d, c[i % 3], 2 + i % 3); } };
function awning(s, x, y, w, [c, hi, lo], drop = 6) { for (let k = 0; k < w; k++) { const d = drop + Math.round(Math.sin(k * .55) * 1.2), a = k % 12 < 6 ? c : mix(c, hi, .45); s.r(x + k, y, 1, d, a, 6 - k % 6 * .4).px(x + k, y, hi, 7).px(x + k, y + d - 1, lo, 5); } }
function script(s, x, y, n, c, R, scale = 1, g) { for (let i = 0; i < n; i++) glyph(s, x + i * 6.5 * scale, y, c, R, .95, scale, g); }

// Module painters. r is the module's rectangle; every module is a whole number of bays.
const M = {
  loft(s, R, r) { // two rounded sleeping capsules, a locker and a ladder
    const cs = [SODIUM, '#7fe6dc', '#ffd9a0', '#a9c4ff'];
    for (let j = 0; j < 2; j++) { const x = r.x + 4, y = r.y + 8 + j * 16, on = R() > .22, c = cs[R() * 4 | 0];
      s.with({ gloss: 150, metal: 5 }).box(x, y, 31, 14, '#76889a', '#b8c8d0', '#3c4a58', 5); for (const [a, b] of [[0, 0], [30, 0], [0, 13], [30, 13]]) s.px(x + a, y + b, INK, 0);
      for (let k = 0; k < 10; k++) { const q = k < 1 || k > 8 ? 3 : k < 2 || k > 7 ? 1 : 0; if (on) s.g(x + 4 + q, y + 2 + k, 23 - q * 2, 1, c, .58); else s.r(x + 4 + q, y + 2 + k, 23 - q * 2, 1, k & 1 ? '#1c2836' : '#263444', 2); }
      if (on) { s.with({ metal: 0 }).r(x + 6, y + 8, 19, 3, '#4a4654', 2).r(x + 7, y + 7, 4, 2, '#e8d8c8', 3); if (R() > .4) s.r(x + 11, y + 7, 11, 2, '#3c5468', 4); if (R() > .5) { const t = TARP[R() * 4 | 0]; s.r(x + 20, y + 2, 7, 10, t[0], 5).r(x + 22, y + 2, 1, 10, t[2], 4).r(x + 25, y + 2, 1, 10, t[2], 4); } lit(r, 19, 14 + j * 16, 30, c, .95); }
      s.g(x + 28, y + 11, 2, 1, on ? TEAL : '#50606a', .9); }
    s.with({ metal: 9, gloss: 120 }).r(r.x + 38, r.y + 9, 1, 30, '#98a8ac', 7).r(r.x + 43, r.y + 9, 1, 30, '#98a8ac', 7); for (let k = 0; k < 9; k++) s.r(r.x + 38, r.y + 11 + k * 3, 6, 1, '#b8c8cc', 8); s.with({ metal: 0 }); },
  workshop(s, R, r) { // bed on one side, bench on the other
    s.box(r.x + 6, r.b - 11, 30, 8, '#7a6248', '#b0906a', '#44362a', 5).r(r.x + 14, r.b - 14, 22, 4, '#3c7a80', 6).box(r.x + 7, r.b - 14, 7, 3, '#f0e4d0', '#ffffff', '#a89c8c', 7); awning(s, r.x + 4, r.y + 9, 34, TARP[R() * 4 | 0], 7);
    s.with({ metal: 6 }).box(r.x + 48, r.b - 14, 42, 3, '#8a9aa0', '#c8d8dc', '#46545c', 6).r(r.x + 51, r.b - 11, 2, 8, '#56646c', 4).r(r.x + 85, r.b - 11, 2, 8, '#56646c', 4);
    for (let k = 0; k < 14; k++) s.r(r.x + 48 + k * 3, r.y + 10 + R() * 2, 1 + R() * 2, 4 + R() * 5, ['#a8b8bc', '#b08058', '#5a9a98'][R() * 3 | 0], 5);
    s.box(r.x + 56, r.b - 21, 12, 7, '#b0885c', '#e0bc88', '#6a4c34', 7); s.g(r.x + 73, r.b - 20, 10, 6, TEAL, .7).with({ metal: 0 }); lit(r, 78, 24, 32, TEAL, .7); plant(s, r.x + 42, r.b - 3, R); lamp(s, r, 20, SODIUM, .95); lamp(s, r, 66, CREAM, .85); },
  stall(s, R, r) { awning(s, r.x + 3, r.y + 8, 42, TARP[0], 7); s.with({ metal: 6 }); for (let k = 0; k < 16; k++) s.r(r.x + 5 + (k % 8) * 5, r.y + 17 + (k >> 3) * 6, 3, 4, ['#b88858', '#68a8a8', '#a0aeb4', '#7c6a90'][R() * 4 | 0], 5);
    s.box(r.x + 4, r.b - 14, 40, 11, '#4a5a64', '#90a4aa', '#26323a', 5).box(r.x + 12, r.b - 20, 12, 6, '#b8c0b8', '#eef4e8', '#66706c', 7).g(r.x + 21, r.b - 18, 2, 2, TEAL, 1).with({ metal: 0 }); s.g(r.x + 33, r.b - 17, 2, 2, '#e8ffff', 1, ARC); lit(r, 34, 26, 46, '#b8f0ff', 1.4, { group: ARC }); lamp(s, r, 24, CREAM, .95, 46); },
  fabricator(s, R, r) { // scrap hopper, press and part rack; hot and loud
    s.with({ metal: 8, gloss: 120 }).box(r.x + 6, r.y + 9, 26, 12, '#6a5248', '#a48068', '#3a2c28', 6); for (let k = 0; k < 9; k++) s.r(r.x + 10 + k, r.y + 21 + k, 18 - k * 2, 1, '#54423c', 5); for (let k = 0; k < 16; k++) s.r(r.x + 8 + R() * 20, r.y + 7 + R() * 3, 3, 2, RUST[k % 3], 7);
    s.box(r.x + 38, r.y + 9, 50, 31, '#3c4c58', '#7c929c', '#1c2830', 6).box(r.x + 42, r.y + 13, 28, 17, '#2a3640', '#54666e', '#141c22', 4); for (let k = 0; k < 11; k++) s.g(r.x + 44, r.y + 17 + k, 24, 1, k < 4 ? '#ffe0a0' : k < 8 ? '#ff9c50' : '#d8683c', .95 - k * .03); s.r(r.x + 52, r.y + 13, 8, 7, '#8a989c', 7).r(r.x + 48, r.y + 20, 16, 2, '#b8c8cc', 8);
    lit(r, 56, 22, 76, '#ff9448', 1.45); for (let k = 0; k < 3; k++) s.g(r.x + 74 + k * 4, r.y + 14, 2, 2, k ? TEAL : CREAM, 1); for (let k = 0; k < 4; k++) s.r(r.x + 74, r.y + 20 + k * 3, 10, 1, '#1c2830', 5);
    s.box(r.x + 88, r.b - 9, 30, 3, '#5a6870', '#98a8ac', '#2c383e', 6); for (let k = 0; k < 4; k++) s.box(r.x + 89 + k * 7, r.b - 14, 5, 5, '#c08c58', '#ecc890', '#6c4c34', 7);
    s.box(r.x + 122, r.y + 14, 19, 26, '#485864', '#80949c', '#222e36', 5); for (let k = 0; k < 4; k++) { s.r(r.x + 124, r.y + 16 + k * 6, 15, 4, '#1a252c', 3); for (let q = 0; q < 3; q++) if (R() > .2) s.box(r.x + 125 + q * 5, r.y + 17 + k * 6, 4, 3, '#a88458', '#d8b888', '#64482e', 6); } s.with({ metal: 0 }); lamp(s, r, 104, SODIUM, .8); lamp(s, r, 132, SODIUM, .6); steam.push([r.x + 78, r.y + 10]); },
  noodle(s, R, r) { for (let k = 0; k < 4; k++) s.r(r.x + 5 + k * 10, r.y + 17, 8, 3, '#8a6a4c', 4); for (let k = 0; k < 14; k++) s.r(r.x + 5 + k * 2.8, r.y + 13 + R() * 1, 2, 4, ['#d89858', '#6aa89c', '#e8d8b0', '#a87c98'][R() * 4 | 0], 5);
    s.with({ gloss: 140 }).box(r.x + 3, r.b - 16, 42, 3, '#b08a5c', '#ecc890', '#66482e', 6).box(r.x + 5, r.b - 13, 38, 10, '#2c5a5c', '#4c8a88', '#183436', 5); for (let k = 0; k < 7; k++) s.r(r.x + 7 + k * 5, r.b - 12, 3, 8, k & 1 ? '#3a7070' : '#224a4c', 6); s.with({ metal: 8 }).box(r.x + 9, r.b - 22, 10, 6, '#90a0a4', '#d8e4e4', '#4c5a60', 7).box(r.x + 24, r.b - 20, 7, 4, '#90a0a4', '#d8e4e4', '#4c5a60', 7).with({ metal: 0 });
    for (const x of [12, 34]) { s.r(r.x + x, r.y + 6, 1, 2, INK).g(r.x + x - 3, r.y + 8, 7, 5, '#ffa858', 1).g(r.x + x - 1, r.y + 9, 3, 3, '#fff0c0', 1); lit(r, x, 12, 48, '#ffa050', 1); } steam.push([r.x + 14, r.b - 23]); },
  bathhouse(s, R, r) { s.with({ gloss: 190 }); for (let j = 0; j < 7; j++) for (let i = 0; i < r.w / 6 - 1; i++) s.r(r.x + 2 + i * 6 + (j & 1) * 3, r.y + 8 + j * 4, 5, 3, ['#2c7478', '#358488', '#286468'][R() * 3 | 0], 2);
    for (let i = 0; i < 24; i++) { const y = 20 + Math.sin(i * .5) * 5; s.r(r.x + 16 + i * 4, r.y + y, 4, 3, '#a8e0d4', 3); }
    s.box(r.x + 10, r.b - 13, 92, 10, '#4c8c8c', '#b0e8e0', '#285458', 6); s.g(r.x + 13, r.b - 11, 86, 5, '#56f0dc', .72); for (let k = 0; k < 14; k++) s.g(r.x + 14 + R() * 80, r.b - 11 + (R() * 4 | 0), 4, 1, '#d8fff4', .9);
    for (const q of [28, 52, 80]) s.r(r.x + q, r.b - 17, 5, 5, ['#d89a70', '#a86a48', '#f0c8a0'][q % 3], 7).r(r.x + q - 1, r.b - 18, 6, 2, ['#2a2236', '#e8e0d8', '#5a3428'][q % 3], 8).r(r.x + q - 2, r.b - 12, 9, 1, '#d8a888', 7);
    lit(r, 56, 32, 60, '#48e8d4', 1.35, { seg: [36, 0] }); for (const q of [110, 122, 134]) s.with({ gloss: 60 }).box(r.x + q, r.b - 15 - (q % 5), 9, 12 + q % 5, ['#e8dcc8', '#b0c8c4', '#c8a88c'][q % 3], '#ffffff', '#887c70', 4); awning(s, r.x + 106, r.y + 9, 36, TARP[1], 5); lamp(s, r, 60, CREAM, .55, 70); lamp(s, r, 124, SODIUM, .9); for (const q of [24, 48, 72, 92]) steam.push([r.x + q, r.b - 13]); },
  hall(s, R, r) { // the pier hall, the tower's door to the city
    const n = r.w / BAY; for (let i = 0; i < n; i++) { const x = r.x + i * BAY; s.with({ gloss: 120, metal: 4 }).box(x + 6, r.y + 10, 36, 13, '#1c2c38', '#52707c', '#0e1820', 4); script(s, x + 9, r.y + 12, 4, i % 2 ? CREAM : TEAL, R); s.g(x + 9, r.y + 19, 12 + R() * 16, 1, i % 2 ? TEAL : CREAM, .8); lit(r, i * BAY + 24, 18, 44, i % 2 ? SODIUM : TEAL, .9); s.with({ metal: 0, gloss: 80 }).box(x + 9, r.b - 9, 26, 3, '#8a6c4c', '#bc9870', '#4c3a2a', 5).r(x + 12, r.b - 6, 2, 3, '#5a4632', 4).r(x + 31, r.b - 6, 2, 3, '#5a4632', 4); }
    for (let i = 0; i < n; i++) if (R() > .3) s.box(r.x + i * BAY + 38, r.b - 10, 8, 7, '#a07c50', '#d0a874', '#5c462e', 6); },
  tap(s, R, r) { s.with({ metal: 7, gloss: 140 }).box(r.x + 7, r.y + 10, 34, 30, '#3a4854', '#7c929c', '#1a242c', 6); for (let i = 0; i < 3; i++) { s.box(r.x + 11 + i * 10, r.y + 14, 7, 9, '#141e26', '#4c5e68', '#0a1016', 5); s.g(r.x + 12 + i * 10, r.y + 21 - i * 2, 5, 1 + i * 2, CREAM, .8); s.r(r.x + 13 + i * 10, r.y + 27, 3, 9, '#a8743c', 8); } s.with({ metal: 0 }); for (let i = 0; i < 4; i++) s.sag(r.x + 2 + i * 4, r.y + 7, r.x + 14 + i * 8, r.y + 12, 5, ['#54808a', '#886848', '#3c4c58', '#6a5474'][i]); lamp(s, r, 24, '#d8e8ff', .85, 46); },
  turbine(s, R, r) { s.with({ metal: 8, gloss: 150 }); for (let y = -14; y <= 14; y++) { const q = Math.sqrt(196 - y * y) | 0; s.r(r.x + 24 - q, r.y + 25 + y, q * 2, 1, y < -6 ? '#6c949a' : y < 6 ? '#4a6c74' : '#2c444c', 6 - Math.abs(y) * .2); } for (let y = -8; y <= 8; y++) { const q = Math.sqrt(64 - y * y) | 0; s.g(r.x + 24 - q, r.y + 25 + y, q * 2, 1, TEAL, .35 + (y + 8) * .03); } for (let a = 0; a < 6; a++) s.line(r.x + 24, r.y + 25, r.x + 24 + Math.cos(a * 1.047) * 9, r.y + 25 + Math.sin(a * 1.047) * 9, '#a8c4c8', 8); s.box(r.x + 38, r.y + 22, 10, 5, '#6c8088', '#a8bcc0', '#34444a', 7).with({ metal: 0 }); lit(r, 24, 25, 52, TEAL, 1.25); },
  vault(s, R, r) { for (let i = 0; i < 5; i++) { const x = r.x + 5 + i * 18; s.with({ metal: 7, gloss: 170 }).box(x, r.y + 10, 15, 30, '#2c404c', '#7498a0', '#14222a', 6).r(x + 1, r.y + 11, 2, 28, '#587884', 6); const n = 2 + R() * 4 | 0; for (let k = 0; k < 5; k++) if (k < n) s.g(x + 5, r.y + 34 - k * 5, 7, 3, TEAL, .9); else s.r(x + 5, r.y + 34 - k * 5, 7, 3, '#122028', 4); if (i % 2 === 0) lit(r, 13 + i * 18, 28, 42, TEAL, .85); } s.with({ metal: 0 }); for (let i = 0; i < 4; i++) s.sag(r.x + 12 + i * 18, r.y + 9, r.x + 30 + i * 18, r.y + 9, -3, '#a8743c'); },
  concourse(s, R, r) { const n = r.w / BAY; for (let i = 0; i < n; i++) { lamp(s, r, i * BAY + 24, i & 1 ? CREAM : SODIUM, .85); s.with({ gloss: 80 }).box(r.x + i * BAY + 8, r.b - 9, 22, 3, '#8a6c4c', '#bc9870', '#4c3a2a', 5).r(r.x + i * BAY + 10, r.b - 6, 2, 3, '#5a4632', 4).r(r.x + i * BAY + 26, r.b - 6, 2, 3, '#5a4632', 4); plant(s, r.x + i * BAY + 38, r.b - 3, R); }
    for (let k = 0; k < r.w - 20; k += 9) { const y = r.y + 16 + Math.sin(k / (r.w - 20) * Math.PI * n) ** 2 * 5, t = TARP[(k / 9 | 0) % 4]; for (let q = 0; q < 5; q++) s.r(r.x + 10 + k + q * .5, y + q, 5 - q, 1, t[q > 2 ? 0 : 1], 4); } },
  vacant(s, R, r) { s.speck(r.x, r.y + 8, r.w, 34, '#1c2833', 90, R).box(r.x + 8, r.b - 12, 13, 9, '#6a5238', '#94764e', '#3a2c1e', 4).line(r.x + 30, r.b - 3, r.x + 34, r.y + 14, '#7c6448', 5).line(r.x + 40, r.b - 3, r.x + 35, r.y + 14, '#645038', 5); lamp(s, r, 24, CREAM, .6, 44); },
};
const WARM = ['#362c2c', '#4c3c36', '#5e4c40'], TILE = ['#1c4248', '#24545a', '#2c666a'], COOL = ['#1a2a38', '#243848', '#304858'], DUSK = ['#2c2c40', '#3a3a50', '#4a4a60'];
// Deck, first bay (0 to 3 left of the spine, 4 to 7 right), width in bays, painter, name, wall colours.
const PLAN = [
  [0, 0, 1, 'tap', 'Grid tap', COOL], [0, 1, 3, 'hall', 'Pier hall', WARM], [0, 4, 2, 'hall', 'Pier hall', WARM], [0, 6, 1, 'stall', 'Repair stall', IRON], [0, 7, 1, 'turbine', 'Tide turbine', COOL],
  [1, 0, 2, 'workshop', 'Live-in workshop', DUSK], [1, 2, 1, 'stall', 'Repair stall', IRON], [1, 3, 1, 'noodle', 'Noodle counter', WARM], [1, 4, 3, 'fabricator', 'Fabricator', IRON], [1, 7, 1, 'vacant', 'Vacant loft', IRON],
  [2, 0, 1, 'loft', 'Capsule loft', DUSK], [2, 1, 1, 'loft', 'Capsule loft', WARM], [2, 2, 1, 'loft', 'Capsule loft', IRON], [2, 3, 1, 'loft', 'Capsule loft', DUSK], [2, 4, 2, 'vault', 'Battery vault', COOL], [2, 6, 1, 'loft', 'Capsule loft', WARM], [2, 7, 1, 'loft', 'Capsule loft', DUSK],
  [3, 0, 1, 'loft', 'Capsule loft', IRON], [3, 1, 1, 'loft', 'Capsule loft', DUSK], [3, 2, 2, 'workshop', 'Live-in workshop', WARM], [3, 4, 3, 'bathhouse', 'Bathhouse', TILE], [3, 7, 1, 'noodle', 'Noodle counter', WARM],
  [4, 0, 3, 'concourse', 'Concourse', DUSK], [4, 3, 1, 'noodle', 'Noodle counter', WARM], [4, 4, 1, 'loft', 'Capsule loft', DUSK], [4, 5, 1, 'loft', 'Capsule loft', IRON], [4, 6, 2, 'workshop', 'Live-in workshop', DUSK],
  [5, 0, 2, 'workshop', 'Live-in workshop', IRON], [5, 2, 1, 'loft', 'Capsule loft', WARM], [5, 3, 1, 'loft', 'Capsule loft', DUSK], [5, 4, 1, 'stall', 'Repair stall', IRON], [5, 5, 1, 'loft', 'Capsule loft', WARM], [5, 6, 1, 'loft', 'Capsule loft', IRON], [5, 7, 1, 'loft', 'Capsule loft', DUSK],
];
export const VACANT = PLAN.findIndex(p => p[3] === 'vacant') + 1, BACKUP = PLAN.flatMap((p, i) => p[3] === 'vault' || p[3] === 'turbine' ? [i + 1] : []), ROOMS = PLAN.length;

function brick(s, x, y, w, h, ramp, R, dh = 0) {
  s.grad(x, y, w, h, ramp, dh);
  for (let j = 0; j < h; j += 4) { for (let i = (j / 4 & 1) * 4; i < w; i += 9) s.px(x + i, y + j + 1, ramp[0], dh - 1); s.r(x, y + j, w, 1, mix(ramp[0], ramp[1], .3), dh - .6); }
  s.speck(x, y, w, h, ramp[2] || ramp[1], w * h / 60, R);
}
function blade(s, n, x, y, c, R, o = {}) { // hanging sign in the invented script
  const h = n * 14 + 6, w = 18, group = SIGN + (o.g || 0);
  s.pen({ flags: EXPOSED, gloss: 150, metal: 6 }).box(x, y, w, h, '#14202a', '#587078', '#0a1016', 7).r(x + (o.left ? w : -6), y + 8, 6, 2, '#3a4a54', 4).r(x + (o.left ? w : -6), y + h - 10, 6, 2, '#3a4a54', 4);
  for (let i = 0; i < n; i++) glyph(s, x + 4, y + 4 + i * 14, c, R, 1, 2, group);
  light(x + w / 2, y + h / 2, o.r || 120, c, { k: o.k || .95, seg: [0, h / 2 - 8], group, z: 22 });
}

export function paintSet() {
  const s = new Surf(W, H), R = rng(77), wet = { flags: EXPOSED, gloss: 70 }, iron = { flags: EXPOSED, gloss: 130, metal: 7 };
  // Drowned neighbours, left and right of the pier
  s.pen(wet); brick(s, 0, 214, 214, 254, ['#141c28', '#1e2a38', '#2a3846'], R); brick(s, 214, 300, 96, 168, ['#1c2028', '#2a3038', '#383e44'], R, 1); brick(s, 842, 176, 278, 292, ['#121e2a', '#1b2c3a', '#283c4a'], R);
  s.with({ gloss: 110 }).box(0, 209, 220, 6, '#364652', '#647a84', '#1a242c', 5).box(210, 296, 104, 5, '#404a50', '#727e80', '#20262c', 5).box(836, 171, 284, 6, '#324450', '#647c88', '#182430', 5);
  const win = (x, y, w, h, c) => { s.pen({ flags: EXPOSED, gloss: 200, metal: 2 }).box(x - 2, y - 2, w + 4, h + 4, '#2c3a46', '#546672', '#141e28', 3);
    if (c) { s.g(x, y, w, h, c, .5, 0); s.pen(wet).r(x + w / 2, y, 1, h, '#1c2834', 2); if (R() > .5) for (let i = 0; i < h; i += 2) s.r(x, y + i, w, 1, mix(c, '#0c141c', .75), 1); if (R() > .55) light(x + w / 2, y + h, 34, c, { k: .4 }); }
    else s.grad(x, y, w, h, ['#16283a', '#0c1824']); };
  const WC = [SODIUM, '#ffd8a0', '#80dcd8', CREAM];
  for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) win(12 + i * 28, 226 + j * 32, 14, 17, j < 5 && R() > .55 ? WC[R() * 4 | 0] : 0);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 9; i++) win(860 + i * 28, 188 + j * 33, 13, 18, j < 7 && R() > .6 ? WC[R() * 4 | 0] : 0);
  // Tide marks: weed and rust left on the walls by high water
  s.pen({ flags: EXPOSED, gloss: 150 }); for (const [a, b] of [[0, 310], [842, W]]) for (let x = a; x < b; x++) { const t = 436 + Math.sin(x * .07) * 3 + R() * 5; for (let y = t; y < SEA; y++) if (R() < (y - t) / 22 + .12) s.px(x, y, ['#1c4a40', '#2a6450', '#16342f'][R() * 3 | 0], 1); }
  // Fire stair, pipes and cooling units
  s.pen({ flags: EXPOSED, gloss: 120, metal: 9 });
  for (let k = 0; k < 4; k++) { const y = 318 + k * 30; s.box(222, y, 70, 2, '#4c5a62', '#8ca0a4', '#263038', 6); for (let i = 0; i < 12; i++) s.r(223 + i * 6, y - 8, 1, 8, '#5c6c74', 6); s.r(222, y - 9, 70, 1, '#7c9094', 6); if (k < 3) for (let i = 0; i < 14; i++) s.r((k & 1 ? 230 + i * 4 : 282 - i * 4), y + 2 + i * 2, 5, 1, '#6c7c84', 6); }
  for (const [x, y, h] of [[206, 230, 214], [300, 250, 200], [848, 200, 250]]) { s.r(x, y, 1, h, '#5a6c74', 3).r(x + 1, y, 2, h, '#465660', 5).r(x + 3, y, 1, h, '#243038', 3); for (let k = 0; k < h; k += 34) s.box(x - 1, y + k, 6, 3, '#7a5c48', '#a88868', '#40322a', 6); }
  for (const [x, y] of [[164, 246], [100, 310], [1010, 236], [900, 300], [1062, 334]]) { s.box(x, y, 20, 12, '#5c7078', '#94a8ac', '#303e46', 7); for (let i = 0; i < 6; i++) s.r(x + 2 + i * 2, y + 3, 1, 7, '#2e3c44', 6); s.r(x + 14, y + 3, 4, 6, '#26323a', 5); }
  // Tower frame and modules
  const { x0, x1 } = TOWER; s.pen(iron);
  for (const x of [x0, x1 - 6]) { s.grad(x, ROOF, 6, GROUND - ROOF, ['#5c7480', '#46596a', '#344450'], 5); s.r(x, ROOF, 1, GROUND - ROOF, '#8cacb4', 3).r(x + 5, ROOF, 1, GROUND - ROOF, '#1c2a34', 3); for (let y = ROOF + 9; y < GROUND; y += 12) s.px(x + 3, y, '#a0bcc4', 7); for (let k = 0; k < 9; k++) s.r(x, ROOF + 8 + R() * 270, 6, 3 + R() * 9, RUST[R() * 3 | 0], 6); }
  PLAN.forEach(([f, bay, n, fn, name, ramp], i) => M[fn](s, R, shell(s, R, f, bay, n, i + 1, name, ramp)));
  for (let f = 1; f <= FLOORS; f++) { const y = feetY(f); s.pen(iron).box(x0 - 4, y, x1 - x0 + 8, 5, '#48606c', '#8cb0b8', '#1c2a34', 6);
    for (let x = x0; x < x1; x += 24) if (R() > .55) s.r(x, y + 1, 12 + R() * 12, 3, RUST[R() * 3 | 0], 6.4); for (let x = x0 + 4; x < x1; x += 16) s.px(x, y + 2, '#1c2a34', 4); s.with({ metal: 0 }); s.r(x0, y + 5, x1 - x0, 1, '#1c2830', 4); }
  // The spine: one bay wide, two lift tracks
  s.pen({ flags: INTERIOR, gloss: 120, metal: 6 }).grad(SHAFT.x, ROOF, SHAFT.w, GROUND - ROOF, ['#0e1a24', '#14222e', '#1a2a36']);
  for (let y = ROOF; y < GROUND; y += 12) s.line(SHAFT.x + 3, y, SHAFT.x + 22, y + 12, '#24384a', 1).line(SHAFT.x + 45, y, SHAFT.x + 26, y + 12, '#24384a', 1);
  for (const x of [0, 23, 46]) s.r(SHAFT.x + x, ROOF, 1, GROUND - ROOF, '#80a0ac', 5).r(SHAFT.x + x + 1, ROOF, 1, GROUND - ROOF, '#4a6472', 5);
  for (const x of [6, 9, 12, 38, 41]) s.r(SHAFT.x + x, ROOF, 1, GROUND - ROOF, ['#4c7a84', '#7a5c44', '#54506c'][x % 3], 3); // bundled cables
  for (let f = 0; f < FLOORS; f++) { s.g(SHAFT.x - 3, feetY(f) - 30, 2, 3, TEAL, .9, 0).g(SHAFT.x + 49, feetY(f) - 30, 2, 3, TEAL, .9, 0); s.box(SHAFT.x, feetY(f), 48, 2, '#4c6470', '#84a4ac', '#243440', 4); }
  // The spine keeps climbing above the roof, waiting for the next deck
  s.pen(iron); for (const x of [0, 22, 45]) s.r(SHAFT.x + x, 96, 1, ROOF - 96, '#8cacb4', 5).r(SHAFT.x + x + 1, 96, 2, ROOF - 96, '#4c6470', 5); for (let y = 98; y < ROOF; y += 16) { s.r(SHAFT.x, y, 48, 2, '#54707c', 6); s.line(SHAFT.x + 3, y + 16, SHAFT.x + 22, y + 2, '#3c5460', 4).line(SHAFT.x + 25, y + 2, SHAFT.x + 45, y + 16, '#3c5460', 4); }
  s.line(SHAFT.x + 24, 88, SHAFT.x + 92, 96, '#8a7a58', 6).line(SHAFT.x + 24, 89, SHAFT.x + 92, 97, '#54483a', 6).line(SHAFT.x + 24, 96, SHAFT.x + 60, 93, '#54483a', 5).r(SHAFT.x + 86, 97, 1, 28, '#38464e', 4).box(SHAFT.x + 80, 125, 13, 9, '#a07c50', '#d8b07c', '#5c462e', 6); s.g(SHAFT.x + 22, 85, 4, 3, TEAL, 1, BEACON); light(SHAFT.x + 24, 86, 60, TEAL, { group: BEACON });
  // Roof: tarpaulin shelter, tanks, washing, pots
  for (let k = 0; k < 74; k++) { const y = 134 + Math.abs(k - 30) * .16 + Math.sin(k * .3); s.pen({ flags: EXPOSED, gloss: 100 }).r(664 + k, y, 1, 7, k % 18 < 9 ? TARP[0][0] : TARP[0][1], 7 - k % 9 * .3).px(664 + k, y + 7, TARP[0][2], 6); } for (const x of [667, 734]) s.r(x, 143, 2, 19, '#6a5a44', 5); s.box(676, 150, 14, 12, '#a07c50', '#d0a874', '#5c462e', 5).box(692, 154, 12, 8, '#7c8c90', '#a8bcbc', '#40505a', 5); s.g(700, 143, 5, 4, CREAM, 1); light(702, 147, 70, SODIUM, { k: 1.1 });
  s.pen(iron).box(746, 128, 28, 28, '#6a5a50', '#a08c78', '#3a302c', 6); for (let i = 0; i < 4; i++) s.r(746 + i * 8, 128, 1, 28, '#4a3e38', 4); s.box(744, 124, 32, 4, '#54706c', '#8cb0a8', '#2a3c3c', 7).line(749, 156, 747, 162, '#5a6c74', 4).line(770, 156, 772, 162, '#5a6c74', 4);
  s.pen(wet); for (const x of [356, 366, 502, 516, 600, 614, 630]) plant(s, x, ROOF, R); s.sag(594, 132, 664, 138, 8, '#5a6a72'); for (let i = 0; i < 6; i++) { const t = TARP[i % 4], x = 600 + i * 10, y = 138 + Math.sin((i + .6) / 6.6 * 3.14) * 6; s.r(x, y, 7, 9, t[0], 4).r(x, y, 7, 1, t[1], 5).r(x + 5, y, 1, 9, t[2], 3); }
  steam.push([700, 152], [318, 446], [830, 446]);
  // Name board
  const bw = Math.max(...BOARD.map(l => l.length)) * 8 + 10, bh = BOARD.length * 14 + 4, bx = 434 - bw / 2 | 0, by = ROOF - 6 - bh;
  s.pen(iron); for (let i = 0; i < 4; i++) s.r(bx + 6 + i * (bw - 14) / 3, by, 2, ROOF - by, '#3e545e', 3); s.box(bx, by, bw, bh, '#101c24', '#547078', '#080e14', 6);
  BOARD.forEach((l, i) => text(s, l, bx + (bw - l.length * 8 + 2) / 2 | 0, by + 5 + i * 14, i ? TEAL : SODIUM, 1, 2, SIGN + 1)); light(bx + bw / 2, by + 8, 110, SODIUM, { k: .7, seg: [bw / 2 - 12, 0], group: SIGN + 1, z: 24 }); light(bx + bw / 2, by + 24, 110, TEAL, { k: .8, seg: [bw / 2 - 12, 0], group: SIGN + 1, z: 24 });
  // Signs
  blade(s, 5, 790, 318, SODIUM, R, { g: 2 }); blade(s, 4, 316, 306, TEAL, R, { g: 3, left: 1 }); blade(s, 3, 822, 384, CREAM, R, { g: 4, r: 95, left: 1 });
  s.pen({ flags: EXPOSED, gloss: 150, metal: 5 }).box(50, 176, 124, 34, '#101c24', '#4c646c', '#080e14', 6); for (let i = 0; i < 9; i++) glyph(s, 57 + i * 12.6, 186, i % 3 === 1 ? SODIUM : TEAL, R, 1, 2, SIGN + 5); light(112, 193, 140, TEAL, { k: .95, seg: [50, 0], group: SIGN + 5, z: 24 });
  s.pen({ flags: EXPOSED, gloss: 150, metal: 5 }).box(916, 108, 92, 62, '#101c24', '#54707a', '#080e14', 6); // screen: a remembered sun over water
  for (let y = -15; y <= 15; y++) { const q = Math.sqrt(225 - y * y) | 0; if (y < 4 || y % 3) s.g(962 - q, 136 + y, q * 2, 1, '#ffd890', .95, ADVERT); } for (let i = 0; i < 9; i++) s.g(920 + i * 2 + R() * 6, 150 + i * 2, 80 - i * 4 - R() * 8, 1, i % 2 ? '#58c8d0' : '#ffd890', .7, ADVERT + SCAN);
  light(962, 140, 150, '#ffd090', { k: .85, seg: [30, 0], group: ADVERT, z: 26 });
  // Pier Nine: boards, front beam and piles
  s.pen({ flags: EXPOSED, gloss: 120 }).grad(PIER.x0, GROUND, PIER.x1 - PIER.x0, 10, ['#4c4a46', '#3a3a3a']); for (let x = PIER.x0; x < PIER.x1; x += 9) { s.r(x, GROUND, 1, 10, '#20262a', -1); if (R() > .6) s.r(x + 1, GROUND + 1, 8, 9, ['#5a5348', '#323a3c', '#4a4038'][R() * 3 | 0], .3); } s.r(PIER.x0, GROUND, PIER.x1 - PIER.x0, 1, '#7c8078', 1);
  s.with({ gloss: 130 }).box(PIER.x0 - 2, 460, PIER.x1 - PIER.x0 + 4, 6, '#54483c', '#8c7c64', '#241e1a', 4); for (let x = PIER.x0 + 5; x < PIER.x1; x += 24) s.with({ metal: 8 }).r(x, 462, 2, 2, '#a0aeb0', 6); s.with({ metal: 0 });
  // Water
  s.pen({ flags: EXPOSED | PUDDLE, gloss: 210 }).grad(0, SEA - 2, W, H - SEA + 2, ['#0e1a1e', '#0b161b', '#081116']); s.r(PIER.x0, SEA - 2, PIER.x1 - PIER.x0, 6, '#04080a');
  for (let x = PIER.x0 + 14; x < PIER.x1; x += 58) { s.pen({ flags: EXPOSED, gloss: 140 }).grad(x, 464, 8, 14, ['#5a4c3c', '#3c362c', '#1e3a30'], 5); s.r(x, 464, 2, 14, '#7c6c54', 4).r(x + 7, 464, 1, 14, '#1c1814', 3); }
  // On the pier: stall, crates, lamps, vending
  for (let k = 0; k < 66; k++) s.pen({ flags: EXPOSED, gloss: 100 }).r(176 + k, 414 + Math.abs(k - 33) * .1, 1, 6, k >> 2 & 1 ? TARP[0][0] : '#d8dcc4', 7); s.r(179, 420, 2, 30, '#5a6c74', 4).r(237, 420, 2, 30, '#5a6c74', 4).box(176, 436, 66, 14, '#4a4640', '#847c6c', '#262420', 5); for (let k = 0; k < 14; k++) s.r(179 + k * 4.3, 432 + R() * 2, 4, 4, ['#a8c4c4', '#7c9ca8', '#d8c090', '#5c8c84'][R() * 4 | 0], 7); s.g(206, 421, 5, 4, CREAM, 1); light(209, 426, 74, SODIUM, { k: 1.1 });
  for (const [x, y] of [[262, 438], [275, 438], [268, 426], [852, 438], [866, 438]]) { s.pen(wet).box(x, y, 12, 12, '#96744a', '#ccA46c'.toLowerCase(), '#54402a', 6).r(x + 5, y + 1, 2, 10, '#6a5034', 7); }
  for (const [x, c] of [[904, TEAL], [924, SODIUM]]) { s.pen({ flags: EXPOSED, metal: 5, gloss: 160 }).box(x, 420, 17, 30, '#38505a', '#74949c', '#1c2c34', 6); s.g(x + 2, 423, 9, 19, c, .55); for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) s.r(x + 3 + i * 3, 424 + j * 5, 2, 3, ['#ffffff', '#f0d090', '#7cb8b0'][R() * 3 | 0], 3); s.g(x + 13, 428, 2, 3, '#ffffff', .9); light(x + 6, 436, 52, c, { k: .75 }); }
  for (const x of [162, 300, 886, 972]) { s.pen({ flags: EXPOSED, gloss: 130, metal: 8 }).r(x, 384, 2, 66, '#64787c', 5).r(x - 11, 383, 13, 2, '#8098a0', 6).box(x - 2, 444, 6, 6, '#54686c', '#8ca4a8', '#283438', 6); s.g(x - 12, 385, 8, 2, '#ffd090', 1); light(x - 8, 388, 100, '#ffab58', { k: 1 }); }
  // Rope bridge to the right-hand building, cable bundles overhead
  s.pen(iron).box(788, 302, 50, 5, '#6a5a44', '#a08c68', '#3a3024', 6).box(788, 280, 50, 1, '#8c9c98', '#a8b8b4', '#4c5a5a', 6); for (let i = 0; i < 6; i++) s.r(791 + i * 9, 281, 1, 21, '#6c7c7c', 5); s.g(811, 283, 4, 5, CREAM, 1); light(813, 287, 54, SODIUM, { k: .9 });
  s.pen({ flags: EXPOSED, gloss: 60 }); for (let i = 0; i < 4; i++) s.sag(214, 256 + i * 3, 342, 226 + i * 4, 20 + i * 5, ['#0c161e', '#28404a', '#0c161e', '#40342a'][i]).sag(780, 190 + i * 4, 846, 206 + i * 3, 14 + i * 3, ['#0c161e', '#40342a', '#0c161e', '#28404a'][i]);
  // Cloth hung from the outer edge of the decks
  for (const [f, x, w, t] of [[2, 330, 14, 1], [5, 780, 16, 2], [3, 780, 14, 1]]) { s.pen({ flags: EXPOSED, gloss: 90 }); for (let k = 0; k < w; k++) s.r(x + k, feetY(f) + 5 + (k % 5 === 0 ? 1 : 0), 1, 24 + Math.sin(k * .8) * 3, TARP[t][k % 5 < 2 ? 1 : 0], 6 - k % 5); }
  return s.finish();
}

// Parts that stand in front of people.
export function paintFront() {
  const s = new Surf(W, H), L = [346, SHAFT.x], Q = [SHAFT.x + SHAFT.w, 778];
  s.pen({ flags: EXPOSED, gloss: 140, metal: 8 });
  for (let f = 1; f < FLOORS; f++) { const y = feetY(f); for (const [a, b] of [L, Q]) { s.r(a, y - 1, b - a, 1, '#8cacb4', 4); for (let x = a + 24; x < b - 8; x += BAY) s.r(x, y - 7, 1, 7, '#64808a', 5); } }
  for (let f = 0; f <= FLOORS; f++) s.box(SHAFT.x - 2, feetY(f) - 1, 52, 3, '#587480', '#a0c4cc', '#24343e', 7);
  s.r(SHAFT.x + 23, ROOF, 2, GROUND - ROOF, '#6c8c98', 6);
  s.pen({ flags: EXPOSED, gloss: 120 }); for (let x = PIER.x0 + 4; x < PIER.x1; x += 58) if (x < 330 || x > 790) { s.box(x, 448, 5, 15, '#5c4e3e', '#94806a', '#2a221c', 7); if (x + 58 < 330 || x > 790 && x + 58 < PIER.x1) s.sag(x + 5, 450, x + 58, 450, 6, '#a08c68'); }
  return s.finish();
}

// Three skyline layers, far to near: old towers standing in the water under the Lid.
export function paintSkyline(layer) {
  const w = 1300, h = 440, s = new Surf(w, h), R = rng(100 + layer * 17);
  const A = [['#20303e', '#283a48'], ['#172632', '#1f303c'], ['#0f1c26', '#162530']][layer], WC = ['#ffbf78', '#8adcd8', '#ffd8a0', '#ffe6b0'];
  s.pen({ flags: BACKDROP, gloss: 0 });
  for (let x = -20; x < w;) {
    const bw = 26 + R() * (26 + layer * 22), bh = 90 + R() * R() * (300 - layer * 60) + (2 - layer) * 40, y = h - bh | 0;
    s.grad(x | 0, y, bw | 0, bh | 0, [A[1], A[0], A[1]]); for (let i = 0; i < bw; i += 3) if (R() > .5) s.r(x + i, y - R() * 7, 3, 7, A[0]); // broken tops
    if (R() > .5) { s.r(x + bw * .5, y - 44, 1, 44, A[1]); s.g(x + bw * .5, y - 45, 1, 1, TEAL, 1, BEACON); }
    const step = 4 + layer; for (let j = y + 6; j < h; j += step + 1) for (let i = 4; i < bw - 4; i += step) if (R() > .84) s.g(x + i, j, 1 + (layer > 1), 2, WC[R() * 4 | 0], .3 + layer * .14, 0);
    if (R() > .72 && bh > 150) { const c = [SODIUM, '#40e0d0', '#7a9cff', '#ffd890'][R() * 4 | 0]; s.g(x + bw * .3, y + 16, 3 + layer * 2, 34 + R() * 30, c, .55, ADVERT + SCAN); }
    x += bw + (R() > .6 ? 8 + R() * 30 : 0);
  }
  return s.finish();
}
