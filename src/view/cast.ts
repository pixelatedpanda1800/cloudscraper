// People and moving props, painted into sprite sheets.
import { Surf, rng, EXPOSED, INTERIOR, BACKDROP, AFLOAT, RAY, type Rect } from './paint';
export const CELL = { w: 22, h: 30 }, LOOKS = 40, FRAMES = 11, POSE = { wrist: 8, slump: 9, sit: 10 };
const SKIN = ['#f0c8a0', '#d89a70', '#a86a48', '#7a4a38', '#e8b48c'], HAIR = ['#2a2630', '#5a3c2c', '#c8c0b0', '#8a5a48', '#3a8a88', '#6a6c9c', '#c89858'];
// Five communities, each with its own outline.
export const TIDE = 0, SHIFT = 1, SIGNAL = 2, LANTERN = 3, GROWER = 4;
/** Community of each look, repeating every ten. */
export const WHO = [TIDE, SHIFT, TIDE, SIGNAL, SHIFT, LANTERN, TIDE, SHIFT, GROWER, SIGNAL];
const COATS = [
  [['#b09a4c', '#dccb7c', '#6a5a2c'], ['#4c8078', '#80b4a4', '#2a4c4a'], ['#8a8468', '#bab490', '#504c3c']],
  [['#4c6890', '#7c9cc0', '#2c3e5a'], ['#a8744c', '#d8a478', '#64422c'], ['#5a6a70', '#8c9ca0', '#343e44']],
  [['#6a5a9c', '#9c8ccc', '#3e345c'], ['#34444f', '#5c7480', '#1c2830'], ['#b06a90', '#dc9cba', '#683c54']],
  [['#d0ccc0', '#f8f4e8', '#8c887c'], ['#9cb8b8', '#ccE4e0'.toLowerCase(), '#5c7474'], ['#c4b498', '#ece0c4', '#7c6e58']],
  [['#6a9450', '#a0cc7c', '#3c5830'], ['#8c7a48', '#c0ac70', '#54482a'], ['#5c8c70', '#90c09c', '#345040']],
];
const BROLLY = [['#2c7a78', '#58b0a4', '#1a4c50'], ['#8a7a58', '#c0ac7c', '#54483a'], ['#46608a', '#7c98bc', '#2a3a58'], ['#7a5a78', '#ac88a4', '#4a3650']];
export function paintPeople(): Surf {
  const { w, h } = CELL, s = new Surf(w * FRAMES * 2, h * LOOKS), R = rng(9);
  for (let v = 0; v < LOOKS; v++) {
    const who = WHO[v % 10], skin = SKIN[R() * 5 | 0], hair = HAIR[R() * 7 | 0], [c, hi, lo] = COATS[who][R() * 3 | 0], leg = ['#2c3440', '#3a342c', '#48505a', '#23384a'][R() * 4 | 0], um = BROLLY[v % 4], tail = R() > .7, vc = ['#60f0ff', '#ffd890', '#a0ffd8'][R() * 3 | 0];
    for (let u = 0; u < 2; u++) for (let f = 0; f < FRAMES; f++) {
      const X = (u * FRAMES + f) * w, Y = v * h, walk = f < 6, sit = f === POSE.sit, slump = f === POSE.slump, bob = sit ? 7 : slump ? 1 : walk && f % 3 === 1 ? -1 : f === 7 ? 1 : 0, b = Y + 15 + bob, lean = slump ? 2 : sit ? 1 : 0;
      s.pen({ gloss: 60 });
      if (sit) s.r(X + 9, Y + 27, 9, 2, leg, 3).r(X + 13, Y + 25, 3, 2, leg, 3).r(X + 17, Y + 27, 3, 3, '#4a4450', 3);
      else { const st = walk ? [3, 1, -1, -3, -1, 1][f] : 0; for (const [q, shade] of [[-st, '#1a2028'], [st, leg]] as [number, string][]) { const x0 = X + 10, o = walk ? 0 : shade === leg ? 1 : -1; for (let k = 0; k < 6; k++) s.r(x0 + q * k / 5 + o, Y + 22 + k + (k < 1 ? bob : 0), 2, 1, shade, 2); s.r(x0 + q + o, Y + 28, 4, 2, '#443e48', 3); } }
      if (who === SHIFT) s.r(X + 4, b + 1, 4, 5, '#a88858', 6).r(X + 4, b + 1, 4, 1, '#d8bc88', 7).r(X + 4, b + 3, 4, 1, '#54402c', 6).r(X + 5, b - 1, 1, 2, '#b8c4c8', 6).r(X + 7, b - 2, 1, 3, '#b8c4c8', 6); // tool roll
      const long = who === LANTERN || who === TIDE, n = sit ? 7 : long ? 10 : 7; for (let k = 0; k < n; k++) { const g = who === TIDE ? k * .32 | 0 : long && k > 6 ? 1 : 0, L = X + 8 - g + (k < 3 ? lean : 0), ww = 7 + g + (who === TIDE ? g >> 1 : 0); s.r(L, b + k, 1, 1, lo, 1).r(L + 1, b + k, ww - 3, 1, c, 4).r(L + ww - 2, b + k, 2, 1, hi, 2); if (who === TIDE && k > 2) s.px(L + 3, b + k, lo, 2); }
      const a = walk ? [2, 1, 0, -2, -1, 1][f] : 0;
      if (f === POSE.wrist) s.r(X + 10, b + 1, 2, 4, lo, 6).r(X + 11, b + 4, 5, 2, hi, 7).r(X + 15, b + 3, 2, 2, skin, 7).g(X + 14, b + 4, 1, 1, '#a0fff0', 1);
      else if (slump) s.r(X + 9, b + 3, 7, 2, lo, 7).r(X + 14, b + 3, 2, 2, skin, 7);
      else if (!u && who !== TIDE) for (let k = 0; k < 6; k++) s.r(X + 10 - a * k / 5, b + 1 + k, 2, 1, k > 4 ? skin : lo, 6);
      const hx = X + lean, hy = b + (slump || sit ? 1 : 0); s.pen({ gloss: 70 }).r(hx + 9, hy - 6, 5, 6, skin, 5).r(hx + 8, hy - 7, 5, 3, hair, 6).r(hx + 8, hy - 5, 2, 4, hair, 5).px(hx + 13, hy - 4, '#1a1a24', 5); if (tail && who !== TIDE) s.r(hx + 7, hy - 5, 2, 7, hair, 4);
      if (who === TIDE) s.r(hx + 8, hy - 8, 5, 2, c, 7).r(hx + 7, hy - 7, 2, 8, c, 7).r(hx + 7, hy - 8, 5, 1, hi, 7).px(hx + 13, hy - 7, lo, 7); // waxed hood
      if (who === SHIFT) s.r(hx + 8, hy - 8, 6, 2, lo, 7).r(hx + 13, hy - 6, 3, 1, lo, 7);
      if (who === SIGNAL) s.g(hx + 8, hy - 8, 5, 1, vc, .8).g(hx + 9, hy - 5, 2, 3, vc, 1).r(hx + 12, hy - 2, 2, 1, '#d8e4e8', 7);
      if (who === LANTERN) s.r(X + 12, b + 3, 1, 1, '#54483a', 7).g(X + 12, b + 4, 2, 3, '#ffe8b0', 1);
      if (who === GROWER) s.r(hx + 4, hy - 7, 14, 2, '#c0a468', 8).r(hx + 4, hy - 7, 14, 1, '#ecd498', 8).r(hx + 8, hy - 9, 6, 2, '#a88c54', 8).r(hx + 6, hy - 6, 1, 1, '#84683c', 8).r(hx + 12, hy - 6, 1, 1, '#84683c', 8);
      if (u && f < 8) { s.pen({ gloss: 170 }); s.r(X + 12, b + 2, 3, 2, lo, 6).r(X + 14, Y + 5, 1, b - Y - 2, '#a0a8ac', 6);
        for (let k = -9; k <= 9; k++) { const t = 6 - Math.round(6 * Math.sqrt(1 - k * k / 90)); s.r(X + 11 + k, Y + t, 1, 6 - t - (Math.abs(k) % 6 === 3 ? 0 : 1), Math.abs(k) % 6 === 0 ? um[2] : k > 2 ? um[1] : um[0], 8 - Math.abs(k) * .5); } }
    }
  }
  outline(s, w, h); return s.finish();
}
// A one-pixel dark edge keeps small figures readable against busy rooms.
function outline(s: Surf, cw: number, ch: number): void {
  const add: [number, number][] = []; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (!s.col[(y * s.w + x) * 4 + 3])
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < s.w && Y < s.h && (X / cw | 0) === (x / cw | 0) && (Y / ch | 0) === (y / ch | 0) && s.col[(Y * s.w + X) * 4 + 3]) { add.push([x, y]); break; } }
  s.pen({ gloss: 20 }); for (const [x, y] of add) s.px(x, y, '#0c1218', 1);
}
const TEAL_MARK = '#4ce8d0';
/** Where each prop sits on the sheet; filled by paintProps. */
export const PROPS: Record<string, Rect> = {};
export function paintProps(): Surf {
  const s = new Surf(512, 400); let x = 0, y = 0, row = 0;
  const cell = (name: string, w: number, h: number, fn: (x: number, y: number) => void) => { if (x + w > 512) { x = 0; y += row; row = 0; } PROPS[name] = [x, y, w, h]; s.pen(); fn(x, y); x += w + 1; row = Math.max(row, h + 1); };
  cell('carBack', 21, 40, (X, Y) => { s.pen({ flags: INTERIOR, gloss: 90 }).grad(X, Y, 21, 40, ['#c89c6c', '#a07c58', '#786050']).box(X, Y, 21, 3, '#587480', '#a0c4cc', '#24343e', 5); s.g(X + 4, Y + 3, 13, 2, '#fff0c8', 1); s.r(X + 7, Y + 6, 1, 32, '#74583e', -1).r(X + 14, Y + 6, 1, 32, '#74583e', -1).box(X, Y + 38, 21, 2, '#587480', '#a0c4cc', '#24343e', 5); });
  cell('carFront', 21, 40, (X, Y) => { s.pen({ gloss: 200, metal: 10 }).r(X, Y, 1, 40, '#b0ccd4', 5).r(X + 20, Y, 1, 40, '#708c98', 5).r(X, Y + 27, 21, 1, '#b0ccd4', 6).box(X, Y + 36, 21, 4, '#688490', '#b8d8dc', '#304650', 6); s.g(X + 8, Y + 37, 5, 1, '#60ffd8', 1); });
  // Boats. The hull's lowest rows sit in the water, edged with foam.
  const hull = (X: number, Y: number, w: number, top: number, h: number, [c, hi, lo]: string[]) => { for (let k = 0; k < h; k++) { const a = Math.round(k * k * .09), b = Math.round(k * .8); s.r(X + a, Y + top + k, w - a - b, 1, k < 1 ? hi : k > h - 3 ? lo : c, 6 - k * .3); } for (let i = 0; i < 7; i++) s.r(X + 8 + i * w / 9, Y + top + 2 + i % 3, 6, 3, ['#7a5a44', '#54706c', '#8c7c5c'][i % 3], 6.5); for (let i = 3; i < w - 6; i++) if (i % 5 < 3) s.r(X + i, Y + top + h - 1 + (i % 7 === 0 ? 1 : 0), 1, 1, '#9cc8c0', 0); };
  cell('skiff', 66, 34, (X, Y) => { s.pen({ flags: EXPOSED | AFLOAT, gloss: 170 }); s.r(X + 14, Y + 9, 1, 14, '#8c7c5c', 4).r(X + 42, Y + 9, 1, 14, '#8c7c5c', 4); for (let k = 0; k < 36; k++) { const d = Math.round(Math.sin(k / 35 * 3.14) * 3); s.r(X + 11 + k, Y + 8 - d, 1, 5 + (k % 6 === 0 ? 1 : 0), k % 12 < 6 ? '#2c7a78' : '#58b0a4', 7 - k % 6 * .4); }
    s.box(X + 20, Y + 16, 9, 7, '#96744a', '#cca46c', '#54402a', 5).r(X + 33, Y + 16, 5, 8, '#b09a4c', 5).r(X + 33, Y + 11, 5, 5, '#b09a4c', 6).r(X + 36, Y + 12, 2, 3, '#d89a70', 6).line(X + 38, Y + 17, X + 58, Y + 29, '#a08c68', 7); hull(X, Y, 64, 22, 10, ['#4c6468', '#8cb0ac', '#22363c']); s.g(X + 60, Y + 17, 3, 4, '#ffe0a0', 1).r(X + 61, Y + 21, 1, 3, '#6a5a44', 5); });
  cell('barge', 112, 44, (X, Y) => { s.pen({ flags: EXPOSED | AFLOAT, gloss: 150 }); s.with({ metal: 5 }).box(X + 10, Y + 10, 28, 20, '#5c6e72', '#a0b8b4', '#2c3a3e', 6).box(X + 7, Y + 7, 34, 4, '#7a5a44', '#ac8868', '#3e2e24', 7); for (const q of [14, 26]) s.g(X + q, Y + 14, 8, 7, '#ffcf88', .7); s.r(X + 31, Y, 3, 8, '#54646a', 5); s.with({ metal: 0 });
    for (const [q, k] of [[46, 0], [59, 0], [72, 0], [52, 1], [66, 1]]) s.box(X + q, Y + 18 - k * 11 + 1, 12, 11, k ? '#8a7a58' : '#96744a', '#ccac78', '#54402a', 5).r(X + q + 5, Y + 20 - k * 11, 2, 9, '#6a5034', 6); for (let k = 0; k < 14; k++) s.r(X + 86 + k, Y + 26 - Math.sin(k / 13 * 3.14) * 5, 1, 6, k & 1 ? '#54706c' : '#3c5450', 5); hull(X, Y, 110, 29, 13, ['#5a4c44', '#94806c', '#28201e']); s.g(X + 8, Y + 33, 92, 1, '#4ce8d0', .9).g(X + 104, Y + 23, 3, 4, '#ffe0a0', 1).r(X + 105, Y + 27, 1, 3, '#6a5a44', 5); });
  cell('wake', 40, 7, (X, Y) => { s.pen({ flags: EXPOSED | AFLOAT, gloss: 200 }); for (let i = 0; i < 40; i++) for (let j = 0; j < 7; j++) if (Math.sin(i * .9 + j * 2.3) + Math.sin(i * .37 - j) > 1.35 - i * .012) s.px(X + i, Y + j, '#7ca8a4'); });
  for (let f = 0; f < 4; f++) cell('wheel' + f, 40, 40, (X, Y) => { s.pen({ flags: EXPOSED, gloss: 150, metal: 7 }); for (let a = 0; a < 200; a++) { const q = a / 200 * 6.2832; for (const d of [16, 17, 9]) s.px(X + 20 + Math.cos(q) * d, Y + 20 + Math.sin(q) * d, d === 17 ? '#90b0b0' : '#4c686c', 5); }
    for (let i = 0; i < 8; i++) { const q = (i + f / 4) / 8 * 6.2832, c = Math.cos(q), n = Math.sin(q); s.line(X + 20, Y + 20, X + 20 + c * 16, Y + 20 + n * 16, '#7c9ca0', 6); for (let k = -3; k <= 3; k++) s.line(X + 20 + c * 15 - n * k, Y + 20 + n * 15 + c * k, X + 20 + c * 19 - n * k, Y + 20 + n * 19 + c * k, k < 0 ? '#a08058' : '#6a5038', 7); } s.box(X + 17, Y + 17, 6, 6, '#a8bcbc', '#e0f0ec', '#546468', 8); s.g(X + 19, Y + 19, 2, 2, '#4ce8d0', 1); });
  cell('flyer', 16, 6, (X, Y) => { s.pen({ flags: BACKDROP }).r(X + 1, Y + 2, 13, 2, '#2c4250').r(X + 5, Y + 1, 6, 1, '#405a68'); s.g(X + 14, Y + 2, 2, 1, '#ffe8c0', 1).g(X, Y + 2, 1, 1, '#7ae0e0', 1).g(X + 4, Y + 4, 6, 1, '#68e0d8', .7); });
  cell('tram', 66, 14, (X, Y) => { s.pen({ flags: BACKDROP }).r(X, Y + 1, 65, 11, '#2a4250').r(X, Y, 65, 1, '#4c6a78').r(X, Y + 11, 65, 2, '#162834'); for (let i = 0; i < 9; i++) s.g(X + 3 + i * 7, Y + 3, 5, 4, '#ffd8a0', .7); });
  cell('drone', 14, 9, (X, Y) => { s.pen({ flags: EXPOSED, gloss: 160, metal: 7 }).box(X + 4, Y + 3, 6, 4, '#c0a468', '#f0dca0', '#6a5434', 5).r(X, Y + 2, 5, 1, '#a0bcc0', 4).r(X + 9, Y + 2, 5, 1, '#a0bcc0', 4); s.g(X + 6, Y + 7, 2, 1, '#70ffd8', 1); });
  cell('trolley', 15, 16, (X, Y) => { s.pen({ gloss: 90 }).box(X + 1, Y, 13, 11, '#96744a', '#ccac78', '#54402a', 6).r(X + 7, Y + 1, 2, 9, '#6a5034', 7).g(X + 3, Y + 4, 2, 2, TEAL_MARK, 1).with({ metal: 6 }).r(X, Y + 11, 15, 2, '#8a9aa4', 6).r(X + 2, Y + 13, 3, 3, '#2a343c', 6).r(X + 10, Y + 13, 3, 3, '#2a343c', 6); });
  // Patience icons: three dots, jagged line, broken circle. Shape carries the meaning, colour repeats it.
  const icon = (name: string, rows: string[], c: string) => cell(name, 11, 9, (X, Y) => { rows.forEach((l, j) => [...l].forEach((ch, i) => { if (ch === '#') { for (const [a, b] of [[0, 0], [2, 0], [0, 2], [2, 2], [1, 0], [0, 1], [2, 1], [1, 2]]) { const k = ((Y + j + b) * s.w + X + i + a) * 4; if (!s.col[k + 3]) s.px(X + i + a, Y + j + b, '#0a0e14'); } } })); rows.forEach((l, j) => [...l].forEach((ch, i) => { if (ch === '#') s.g(X + i + 1, Y + j + 1, 1, 1, c, 1); })); });
  icon('mood1', ['', '', '.#.#.#', '.#.#.#'], '#e8f4ec'); icon('mood2', ['', '..#...#..', '.#.#.#.#.', '#...#...#', '#.......#'], '#ffc050'); icon('mood3', ['..##..#', '.#.....#', '#......#', '#.......', '.......#', '#......#', '.#..##.'], '#ff6450');
  // Signs over a room in trouble: no power, no way in, water coming through.
  icon('dark', ['....##', '...##.', '..##..', '.#####', '...##.', '..##..', '.##...'], '#ffc050'); icon('cut', ['.#####.', '#....##', '#...#.#', '#..#..#', '#.#...#', '##....#', '.#####.'], '#ff6450'); icon('leak', ['...#...', '..###..', '..###..', '.#####.', '.#####.', '..###..'], '#7cc8ff');
  for (let f = 0; f < 6; f++) cell('ray' + f, 84, 40, (X, Y) => { // drifting hologram, an invented sky ray
    const fl = Math.sin(f / 6 * 6.283); for (let i = -32; i <= 32; i++) { const t = Math.abs(i) / 32, lift = fl * t * t * 12, th = 9 * (1 - t ** 1.4) + .6; for (let k = -th; k < th * .7; k++) { const yy = 20 + k - lift + t * 4 | 0; if ((yy + f) % 3) s.g(X + 46 + i, Y + yy, 1, 1, k < -th * .55 ? '#c8fff8' : t > .7 ? '#5a98f0' : '#38d8d0', k < -th * .55 ? .95 : .42, RAY); } }
    for (let k = 0; k < 24; k++) s.g(X + 46 - 9 - k, Y + 22 + Math.sin(k * .3 + f) * 2, 1, 1, '#58f0e0', .7 - k * .02, RAY); for (const q of [-3, 4]) s.g(X + 46 + q, Y + 14, 2, 1, '#ffffff', 1, RAY); });
  // Marks for the selected thing, its route and the build outline.
  const MARK = '#8ffff0';
  for (const [name, right, low] of [['markTL', 0, 0], ['markTR', 4, 0], ['markBL', 0, 4], ['markBR', 4, 4]] as const) cell(name, 5, 5, (X, Y) => { s.g(X, Y + low, 5, 1, MARK, 1).g(X + right, Y, 1, 5, MARK, 1); });
  for (const [name, c] of [['ok', '#58e6d0'], ['bad', '#ff6450'], ['mid', '#ffc050'], ['cool', '#6c9cff']]) cell(name, 48, 48, (X, Y) => { for (let j = 0; j < 48; j++) for (let k = 0; k < 48; k++) if ((k + j) % 4 === 0) s.g(X + k, Y + j, 1, 1, c, .8); });
  cell('dot', 2, 2, (X, Y) => { s.g(X, Y, 2, 2, MARK, 1); });
  cell('tag', 5, 5, (X, Y) => { s.g(X + 2, Y, 1, 5, '#ffe9a0', 1).g(X, Y + 2, 5, 1, '#ffe9a0', 1).g(X + 1, Y + 1, 3, 3, '#ffe9a0', 1); });
  cell('arrow', 7, 4, (X, Y) => { for (let j = 0; j < 4; j++) s.g(X + j, Y + j, 7 - j * 2, 1, MARK, 1); });
  return s.finish();
}
