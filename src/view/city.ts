// The city around the plot, painted once: skyline, drowned neighbours, water and Pier Nine.
import { Surf, rng, glyph, mix, EXPOSED, PUDDLE, BACKDROP, SCAN, SIGN, ADVERT, BEACON, type Colour, type Random } from './paint';
import type { Light } from './gfx';
import { GROUND, H, PIER, SEA, W } from './layout';

export const INK = '#080d16', TEAL = '#4ce8d0', SODIUM = '#ffb060', CREAM = '#ffe9c0';
export const IRON = ['#22303e', '#2e3f4e', '#3a4c5a'], RUST = ['#6a4636', '#8a5a40', '#54382f'];
export const TARP = [['#2c7a78', '#58b0a4', '#1a4c50'], ['#8a7a58', '#c0ac7c', '#54483a'], ['#46608a', '#7c98bc', '#2a3a58'], ['#7a5a78', '#ac88a4', '#4a3650']];
const EVERYWHERE = [-1e5, -1e5, 1e5, 1e5];

export const lamp = (x: number, y: number, r: number, c: string, o: Partial<Light> = {}): Light =>
  ({ x, y, z: 14, r, c, k: 1, group: 0, seg: [0, 0], clip: EVERYWHERE, ext: 1, ...o });

export interface City { art: Surf; front: Surf; lights: Light[]; steam: [number, number][] }

// Buildings standing in the water behind the pier: left edge, width, roof height.
const NEIGHBOURS = [[0, 214, 214], [214, 96, 300], [470, 130, 268], [640, 210, 196], [850, 84, 312], [1040, 120, 250], [1700, 96, 306], [1796, 304, 176]];

export function paintCity(): City {
  const s = new Surf(W, H), R = rng(77), lights: Light[] = [], wet = { flags: EXPOSED, gloss: 70 };
  const light = (...a: Parameters<typeof lamp>) => lights.push(lamp(...a));
  NEIGHBOURS.forEach(([x, w, top], i) => neighbour(s, x, w, top, i, R, light));

  // Cables between them, and signs on the outer blocks
  s.pen({ flags: EXPOSED, gloss: 60 });
  for (const [a, y, b, z] of [[310, 320, 470, 290], [600, 290, 640, 230], [934, 330, 1040, 268], [1160, 262, 1700, 316]]) for (let i = 0; i < 3; i++) s.sag(a, y + i * 4, b, z + i * 4, 14 + i * 6, ['#0c161e', '#28404a', '#40342a'][i]);
  s.pen({ flags: EXPOSED, gloss: 150, metal: 5 }).box(50, 176, 124, 34, '#101c24', '#4c646c', '#080e14', 6);
  for (let i = 0; i < 9; i++) glyph(s, 57 + i * 12.6, 186, i % 3 === 1 ? SODIUM : TEAL, R, 1, 2, SIGN + 5);
  light(112, 193, 140, TEAL, { k: .95, seg: [50, 0], group: SIGN + 5, z: 24 });
  blade(s, light, 4, 690, 226, TEAL, R, 3); blade(s, light, 3, 500, 300, SODIUM, R, 2); blade(s, light, 3, 1086, 282, CREAM, R, 4);
  // The big screen shows a remembered sun over water
  const X = 1870; s.pen({ flags: EXPOSED, gloss: 150, metal: 5 }).box(X, 108, 92, 62, '#101c24', '#54707a', '#080e14', 6).r(X + 12, 170, 3, 8, '#3a4a54', 4).r(X + 76, 170, 3, 8, '#3a4a54', 4);
  for (let y = -15; y <= 15; y++) { const q = Math.sqrt(225 - y * y) | 0; if (y < 4 || y % 3) s.g(X + 46 - q, 136 + y, q * 2, 1, '#ffd890', .95, ADVERT); }
  for (let i = 0; i < 9; i++) s.g(X + 4 + i * 2 + R() * 6, 150 + i * 2, 80 - i * 4 - R() * 8, 1, i % 2 ? '#58c8d0' : '#ffd890', .7, ADVERT + SCAN);
  light(X + 46, 140, 150, '#ffd090', { k: .85, seg: [30, 0], group: ADVERT, z: 26 });

  // Pier Nine: boards, front beam, water and piles
  const { x0, x1 } = PIER, pw = x1 - x0;
  s.pen({ flags: EXPOSED, gloss: 120 }).grad(x0, GROUND, pw, 10, ['#4c4a46', '#3a3a3a']);
  for (let x = x0; x < x1; x += 9) { s.r(x, GROUND, 1, 10, '#20262a', -1); if (R() > .6) s.r(x + 1, GROUND + 1, 8, 9, ['#5a5348', '#323a3c', '#4a4038'][R() * 3 | 0], .3); }
  s.r(x0, GROUND, pw, 1, '#7c8078', 1).with({ gloss: 130 }).box(x0 - 2, 460, pw + 4, 6, '#54483c', '#8c7c64', '#241e1a', 4);
  for (let x = x0 + 5; x < x1; x += 24) s.with({ metal: 8 }).r(x, 462, 2, 2, '#a0aeb0', 6);
  s.pen({ flags: EXPOSED | PUDDLE, gloss: 210 }).grad(0, SEA - 2, W, H - SEA + 2, ['#0e1a1e', '#0b161b', '#081116']).r(x0, SEA - 2, pw, 6, '#04080a');
  for (let x = x0 + 14; x < x1; x += 58) s.pen({ flags: EXPOSED, gloss: 140 }).grad(x, 464, 8, 14, ['#5a4c3c', '#3c362c', '#1e3a30'], 5).r(x, 464, 2, 14, '#7c6c54', 4).r(x + 7, 464, 1, 14, '#1c1814', 3);
  // Lamp posts and crates stand behind the walkers
  for (let x = x0 + 24, i = 0; x < x1; x += 142, i++) {
    s.pen({ flags: EXPOSED, gloss: 130, metal: 8 }).r(x, 384, 2, 66, '#64787c', 5).r(x - 11, 383, 13, 2, '#8098a0', 6).box(x - 2, 444, 6, 6, '#54686c', '#8ca4a8', '#283438', 6);
    s.g(x - 12, 385, 8, 2, '#ffd090', 1); light(x - 8, 388, 100, '#ffab58');
    if (i % 3 === 1) for (const [a, b] of [[40, 438], [53, 438], [46, 426]]) s.pen(wet).box(x + a, b, 12, 12, '#96744a', '#cca46c', '#54402a', 6).r(x + a + 5, b + 1, 2, 10, '#6a5034', 7);
  }
  // Two ticket machines by the landing where the boats come in
  for (const [x, c] of [[PIER.x0 + 470, TEAL], [PIER.x0 + 490, SODIUM]] as [number, string][]) {
    s.pen({ flags: EXPOSED, metal: 5, gloss: 160 }).box(x, 420, 17, 30, '#38505a', '#74949c', '#1c2c34', 6).g(x + 2, 423, 9, 19, c, .55);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) s.r(x + 3 + i * 3, 424 + j * 5, 2, 3, ['#ffffff', '#f0d090', '#7cb8b0'][R() * 3 | 0], 3);
    s.g(x + 13, 428, 2, 3, '#ffffff', .9); light(x + 6, 436, 52, c, { k: .75 });
  }

  const front = new Surf(W, 24); // bollards and rope, in front of everyone; drawn at y 444
  front.pen({ flags: EXPOSED, gloss: 120 });
  for (let x = x0 + 4; x < x1; x += 58) { front.box(x, 8, 4, 11, '#5c4e3e', '#94806a', '#2a221c', 7); if (x + 58 < x1) front.sag(x + 4, 10, x + 58, 10, 5, '#a08c68'); }
  return { art: s.finish(), front: front.finish(), lights, steam: [[318, 446], [x1 - 60, 446]] };
}

function neighbour(s: Surf, x: number, w: number, top: number, seed: number, R: Random, light: (...a: Parameters<typeof lamp>) => void): void {
  const ramp = [['#141c28', '#1e2a38', '#2a3846'], ['#1c2028', '#2a3038', '#383e44'], ['#121e2a', '#1b2c3a', '#283c4a']][seed % 3], h = SEA - top;
  s.pen({ flags: EXPOSED, gloss: 70 }).grad(x, top, w, h, ramp);
  for (let j = 0; j < h; j += 4) { for (let i = (j / 4 & 1) * 4; i < w; i += 9) s.px(x + i, top + j + 1, ramp[0], -1); s.r(x, top + j, w, 1, mix(ramp[0], ramp[1], .3), -.6); }
  s.speck(x, top, w, h, ramp[2], w * h / 60, R).with({ gloss: 110 }).box(x - 5, top - 5, w + 10, 6, '#364652', '#647a84', '#1a242c', 5);
  const lit = [SODIUM, '#ffd8a0', '#80dcd8', CREAM];
  for (let y = top + 13, j = 0; y < SEA - 34; y += 32, j++) for (let a = x + 12; a < x + w - 18; a += 28) {
    const c = R() > .58 && y < 400 ? lit[R() * 4 | 0] : null;
    s.pen({ flags: EXPOSED, gloss: 200, metal: 2 }).box(a - 2, y - 2, 18, 21, '#2c3a46', '#546672', '#141e28', 3);
    if (!c) { s.grad(a, y, 14, 17, ['#16283a', '#0c1824']); continue; }
    s.g(a, y, 14, 17, c, .5, 0).pen({ flags: EXPOSED, gloss: 70 }).r(a + 7, y, 1, 17, '#1c2834', 2);
    if (R() > .5) for (let i = 0; i < 17; i += 2) s.r(a, y + i, 14, 1, mix(c, '#0c141c', .75), 1);
    if (R() > .6) light(a + 7, y + 17, 34, c, { k: .4 });
  }
  // Weed left by high water, a drain pipe and a cooling unit
  s.pen({ flags: EXPOSED, gloss: 150 });
  for (let a = x; a < x + w; a++) { const t = 436 + Math.sin(a * .07) * 3 + R() * 5; for (let y = t; y < SEA; y++) if (R() < (y - t) / 22 + .12) s.px(a, y, ['#1c4a40', '#2a6450', '#16342f'][R() * 3 | 0], 1); }
  s.pen({ flags: EXPOSED, gloss: 120, metal: 9 }).r(x + w - 8, top + 12, 1, h - 26, '#5a6c74', 3).r(x + w - 7, top + 12, 2, h - 26, '#465660', 5).r(x + w - 5, top + 12, 1, h - 26, '#243038', 3);
  for (let k = 0; k < h - 40; k += 34) s.box(x + w - 9, top + 12 + k, 6, 3, '#7a5c48', '#a88868', '#40322a', 6);
  if (w > 110) { const a = x + w * .6 | 0; s.box(a, top + 34, 20, 12, '#5c7078', '#94a8ac', '#303e46', 7); for (let i = 0; i < 6; i++) s.r(a + 2 + i * 2, top + 37, 1, 7, '#2e3c44', 6); }
}

/** A hanging sign in the invented street script. */
export function blade(s: Surf, light: (...a: Parameters<typeof lamp>) => void, n: number, x: number, y: number, c: string, R: Random, g: number): void {
  const h = n * 14 + 6;
  s.pen({ flags: EXPOSED, gloss: 150, metal: 6 }).box(x, y, 18, h, '#14202a', '#587078', '#0a1016', 7);
  for (let i = 0; i < n; i++) glyph(s, x + 4, y + 4 + i * 14, c, R, 1, 2, SIGN + g);
  light(x + 9, y + h / 2, 110, c, { k: .95, seg: [0, h / 2 - 8], group: SIGN + g, z: 22 });
}

/** Three skyline layers, far to near: old towers standing in the water under the Lid. */
export const SKY_W = 1300, SKY_H = 440;
export function paintSkyline(layer: number): Surf {
  const w = SKY_W, h = SKY_H, s = new Surf(w, h), R = rng(100 + layer * 17);
  const A: Colour[] = [['#20303e', '#283a48'], ['#172632', '#1f303c'], ['#0f1c26', '#162530']][layer], WC = ['#ffbf78', '#8adcd8', '#ffd8a0', '#ffe6b0'];
  s.pen({ flags: BACKDROP, gloss: 0 });
  for (let x = -20; x < w;) {
    const bw = 26 + R() * (26 + layer * 22), bh = 90 + R() * R() * (300 - layer * 60) + (2 - layer) * 40, y = h - bh | 0;
    s.grad(x | 0, y, bw | 0, bh | 0, [A[1], A[0], A[1]]); for (let i = 0; i < bw; i += 3) if (R() > .5) s.r(x + i, y - R() * 7, 3, 7, A[0]); // broken tops
    if (R() > .5) s.r(x + bw * .5, y - 44, 1, 44, A[1]).g(x + bw * .5, y - 45, 1, 1, TEAL, 1, BEACON);
    const step = 4 + layer; for (let j = y + 6; j < h; j += step + 1) for (let i = 4; i < bw - 4; i += step) if (R() > .84) s.g(x + i, j, 1 + (layer > 1 ? 1 : 0), 2, WC[R() * 4 | 0], .3 + layer * .14, 0);
    if (R() > .72 && bh > 150) { const c = [SODIUM, '#40e0d0', '#7a9cff', '#ffd890'][R() * 4 | 0]; s.g(x + bw * .3, y + 16, 3 + layer * 2, 34 + R() * 30, c, .55, ADVERT + SCAN); }
    x += bw + (R() > .6 ? 8 + R() * 30 : 0);
  }
  return s.finish();
}
