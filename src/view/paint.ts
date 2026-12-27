// Pixel painter. Every stroke writes four things at once: colour, height
// (turned into surface direction), material and glow. All art is drawn here
// in code; there are no image files.
export const EXPOSED = 128, PUDDLE = 64, INTERIOR = 32, BACKDROP = 16, AFLOAT = 96; // AFLOAT: boats, which ride on the water
export const BLINK = 64, SCAN = 128; // added to a glow's power group
// Power groups for shared lights. Modules use group 0 and dim through their own sprite.
export const SIGN = 48, ADVERT = 54, RAY = 55, ARC = 56, BEACON = 57;

export type Colour = string | number[];
/** x, y, width, height. */
export type Rect = [number, number, number, number];
export type Random = () => number;
interface Pen { h: number; gloss: number; metal: number; flags: number; group: number }

const cache: Record<string, number[]> = {};
export const rgb = (c: Colour): number[] => typeof c !== 'string' ? c : cache[c] ||= [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export const mix = (a: Colour, b: Colour, t: number): number[] => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + .5) / 16;
export function rng(s: number): Random {
  return () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export class Surf {
  col: Uint8Array; srf: Uint8Array; glow: Uint8Array; z: Float32Array;
  o: Pen = { h: 0, gloss: 40, metal: 0, flags: 0, group: 0 };
  constructor(readonly w: number, readonly h: number) {
    this.col = new Uint8Array(w * h * 4); this.srf = new Uint8Array(w * h * 4);
    this.glow = new Uint8Array(w * h * 4); this.z = new Float32Array(w * h);
  }
  pen(o: Partial<Pen> = {}): this { this.o = { h: 0, gloss: 40, metal: 0, flags: 0, group: 0, ...o }; return this; }
  with(o: Partial<Pen>): this { Object.assign(this.o, o); return this; }
  px(x: number, y: number, c: Colour, dh = 0): this {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    const i = y * this.w + x, k = i * 4, a = typeof c === 'string' ? rgb(c) : c, o = this.o;
    this.col[k] = a[0]; this.col[k + 1] = a[1]; this.col[k + 2] = a[2]; this.col[k + 3] = 255;
    this.srf[k + 2] = o.gloss; this.srf[k + 3] = o.flags | o.metal;
    this.glow[k] = this.glow[k + 1] = this.glow[k + 2] = 0; this.glow[k + 3] = o.group;
    this.z[i] = o.h + dh; return this;
  }
  r(x: number, y: number, w: number, h: number, c: Colour, dh = 0): this { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c, dh); return this; }
  // Raised block with a light top edge and a dark lower edge.
  box(x: number, y: number, w: number, h: number, c: Colour, hi: Colour, lo: Colour, dh = 2): this {
    this.r(x, y, w, h, c, dh).r(x, y, w, 1, hi, dh).r(x, y + h - 1, w, 1, lo, dh); return this;
  }
  // Dithered ramp between colours, top to bottom.
  grad(x: number, y: number, w: number, h: number, ramp: Colour[], dh = 0, side = false): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const t = (side ? i / w : j / h) * (ramp.length - 1);
      this.px(x + i, y + j, ramp[Math.min(ramp.length - 1, Math.floor(t + bayer(x + i, y + j)))], dh);
    } return this;
  }
  speck(x: number, y: number, w: number, h: number, c: Colour, n: number, R: Random): this { for (let i = 0; i < n; i++) this.px(x + R() * w, y + R() * h, c); return this; }
  line(x0: number, y0: number, x1: number, y1: number, c: Colour, dh = 0): this {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.px(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), c, dh);
    return this;
  }
  sag(x0: number, y0: number, x1: number, y1: number, d: number, c: Colour): this { // hanging cable
    for (let x = x0; x <= x1; x++) { const t = (x - x0) / (x1 - x0); this.px(x, y0 + (y1 - y0) * t + d * 4 * t * (1 - t), c, 1); }
    return this;
  }
  // Glowing rectangle; k is brightness.
  g(x: number, y: number, w: number, h: number, c: Colour, k = 1, group = this.o.group): this {
    const a = rgb(c);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const X = x + i | 0, Y = y + j | 0; if (X < 0 || Y < 0 || X >= this.w || Y >= this.h) continue;
      this.px(X, Y, a.map(v => v * .35)); const q = (Y * this.w + X) * 4;
      for (let n = 0; n < 3; n++) this.glow[q + n] = Math.min(255, a[n] * k);
      this.glow[q + 3] = group;
    } return this;
  }
  clear(x: number, y: number, w: number, h: number): this { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.col[((y + j) * this.w + x + i) * 4 + 3] = 0; return this; }
  finish(): this {
    const { w, h, z, col, srf } = this;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, on = (j: number) => j >= 0 && j < w * h && col[j * 4 + 3];
      const L = x && on(i - 1) ? z[i - 1] : z[i], R = x < w - 1 && on(i + 1) ? z[i + 1] : z[i];
      const U = on(i - w) ? z[i - w] : z[i], D = on(i + w) ? z[i + w] : z[i];
      let nx = (L - R) * .45, ny = (U - D) * .45; const l = Math.hypot(nx, ny, 1);
      srf[i * 4] = 128 + nx / l * 127; srf[i * 4 + 1] = 128 + ny / l * 127;
    } return this;
  }
}

const FONT: Record<string, string> = Object.fromEntries(('A25755 B65656 C34443 D65556 E74647 F74644 G34553 H55755 I72227 K55655 L44447 M57755 ' +
  'N65555 O75557 P65644 R65655 S34216 T72222 U55557 V55552 W55775 X55255 Y55222 224136 575557 025020 -00700').split(' ')
  .map(s => [s[0], s.slice(1)]));
export function text(s: Surf, str: string, x: number, y: number, c: Colour, k = 1, scale = 1, group?: number, vertical = false): void {
  for (const ch of str) {
    const g = FONT[ch];
    if (g) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++)
      if (+g[j] >> 2 - i & 1) s.g(x + i * scale, y + j * scale, scale, scale, c, k, group);
    if (vertical) y += 6 * scale; else x += 4 * scale;
  }
}
// Invented script for street signs: mirrored random marks, not a real language.
export function glyph(s: Surf, x: number, y: number, c: Colour, R: Random, k = 1, scale = 1, group?: number): void {
  for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (R() < .55 || (i === 2 && j % 2 === 0))
    for (const q of [i, 4 - i]) s.g(x + q * scale, y + j * scale, scale, scale, c, k, group);
}
