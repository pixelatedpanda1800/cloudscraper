import { PROPS as P, paintPeople, paintProps } from './cast';
import { SKY_H, SKY_W, lamp, paintCity, paintSkyline } from './city';
import { Crowd } from './crowd';
import { Gfx, type LampField, type Light, type Sheet } from './gfx';
import { BAY, CAB_H, DECK, GROUND, H, LANE_W, PIER, SEA, TILE, W, feetY, laneX, tileX, toFloor, toTile } from './layout';
import { paintPieces, type Piece, type Pieces } from './modules';
import { ADVERT, ARC, BEACON, INTERIOR, SIGN, type Rect } from './paint';
import { deckSpans, type Footprint } from './structure';
import { STAIR_WIDTH } from '../sim/constants';
import { ROOM_DIRTY, ROOM_STRIDE, ROOM_VACANT, type Selection, type Snapshot, type Structure } from '../worker/protocol';

type RGB = number[];
interface Air { amb: RGB; a: RGB; b: RGB; haze: RGB; stars: number; sun: number }
/** amb: light on outside walls. a, b: sky, high and low. haze: smog colour.
 *  sun: how much a break in the Lid lets through. */
const TIMES: Record<'dawn' | 'day' | 'dusk' | 'night', Air> = {
  dawn: { amb: [.60, .62, .66], a: [.17, .20, .24], b: [.58, .46, .34], haze: [.50, .43, .36], stars: 0, sun: .8 },
  day: { amb: [.74, .72, .68], a: [.30, .30, .28], b: [.66, .54, .38], haze: [.62, .53, .40], stars: 0, sun: 1 },
  dusk: { amb: [.56, .47, .48], a: [.15, .11, .15], b: [.66, .34, .18], haze: [.54, .34, .24], stars: .25, sun: .7 },
  night: { amb: [.36, .42, .55], a: [.03, .05, .09], b: [.26, .19, .14], haze: [.27, .23, .22], stars: .8, sun: 0 },
};
/** The light at each hour of the simulation's clock, blended in between. */
const HOURS: [number, keyof typeof TIMES][] = [[0, 'night'], [4.5, 'night'], [6.5, 'dawn'], [9, 'day'], [16.5, 'day'], [18.5, 'dusk'], [21, 'night'], [24, 'night']];
/** drop: colour of falling water. In the Sump rain arrives as brown drips. */
const SKIES = {
  smog: { rain: .05, wet: .55, fog: .85, wind: .02, dim: .95, lid: 1, sun: 0, drop: [1.7, 1.15, .7] },
  rain: { rain: .62, wet: 1, fog: .55, wind: .13, dim: .92, lid: .8, sun: 0, drop: [1, 1.04, 1.08] },
  storm: { rain: 1, wet: 1, fog: .7, wind: .34, dim: .74, lid: .9, sun: 0, drop: [.95, 1.25, .6] },
  sun: { rain: 0, wet: .45, fog: .3, wind: .04, dim: 1.12, lid: .95, sun: 1, drop: [1, 1, 1] },
};
const FIELDS = ['rain', 'wet', 'fog', 'wind', 'dim', 'lid', 'sun'] as const;
export type Weather = keyof typeof SKIES;

const mixTo = (a: number, b: number, k: number): number => a + (b - a) * k;
const airAt = (hour: number): Air => {
  let i = 0; while (i < HOURS.length - 2 && HOURS[i + 1][0] <= hour) i++;
  const [h0, n0] = HOURS[i], [h1, n1] = HOURS[i + 1], k = (hour - h0) / (h1 - h0), p = TIMES[n0], q = TIMES[n1], m = (a: RGB, b: RGB) => a.map((v, j) => mixTo(v, b[j], k));
  return { amb: m(p.amb, q.amb), a: m(p.a, q.a), b: m(p.b, q.b), haze: m(p.haze, q.haze), stars: mixTo(p.stars, q.stars, k), sun: mixTo(p.sun, q.sun, k) };
};

/** Selected thing and build outline, drawn on top. */
export interface Overlay { selection: Selection | null; ghost: (Footprint & { ok: boolean }) | null }

const MAX_LIGHTS = 640;
const LID_REST = 5; // the Lid hangs as painted above a tower of up to this many decks, then rides on its roof
interface RoomLight { light: Light; room: number } // room: index in Structure.facilities, -1 = always on
const NOWHERE: Sheet = { begin() {}, put() {}, end() {} }; // for pieces whose sprites are laid every frame
export interface Spot { x: number; y: number; tile: number; floor: number }

/** The three.js picture of the tower. Give it structures and snapshots from the
 *  worker, then call frame() once per display frame. */
export class TowerView {
  weather: Weather = 'rain';
  calm = false; // fewer flashes
  high = true; // full rain and small lamps
  readonly crowd = new Crowd();
  readonly stats = { lights: 0, w: 0, h: 0, scale: 1 };
  private gfx: Gfx; private field: LampField; private pieces: Pieces; private cityLights: Light[]; private citySteam: [number, number][];
  private far: Sheet; private tower: Sheet; private roomSheet: Sheet; private built: Sheet; private behind: Sheet; private inside: Sheet; private over: Sheet; private rails: Sheet; private outside: Sheet; private water: Sheet; private marks: Sheet;
  private cam = { x: 0, y: 0 }; private size = { w: 640, h: 360 }; private zoomBy = 0; private placed = false;
  private structure: Structure | null = null; private roomLights: RoomLight[] = []; private roomPower: Float32Array = new Float32Array(0); private snapshot: Snapshot | null = null;
  private rooms: { i: number; x: number; y: number; piece: Piece }[] = [];
  private t = 0; private flash = 0; private nextBolt = 5; private lidY = 0; private lidTo = 0; private roofY = GROUND;
  private now = { ...SKIES.rain, drop: [...SKIES.rain.drop] };
  private cabLight = lamp(0, 0, 66, '#ffd9a0', { z: 16, seg: [3, 0], ext: 0 });
  private boatLight = lamp(0, 0, 84, '#ffd898', { z: 16 }); private droneLight = lamp(0, 0, 40, '#80ffe0', { z: 16 });

  constructor(private readonly canvas: HTMLCanvasElement) {
    const g = this.gfx = new Gfx(canvas), city = paintCity(), props = paintProps(), people = paintPeople();
    this.pieces = paintPieces(); this.cityLights = city.lights; this.citySteam = city.steam;
    // Sheets are drawn in the order they are made, back to front.
    const still = (sheet: Sheet, put: (s: Sheet) => void) => { sheet.begin(); put(sheet); sheet.end(); };
    [0, 1, 2].forEach((i) => still(g.sheet(paintSkyline(i), 3, [.12, .24, .42][i], 0, [.72, .78, .84][i]), (s) => { for (let k = 0; k < 3; k++) s.put(-60 + k * (SKY_W - 24), [-20, 40, 95][i], [0, 0, SKY_W, SKY_H]); }));
    this.far = g.sheet(props, 24, .3, 0, .8);
    still(g.sheet(city.art), (s) => s.put(0, 0, [0, 0, city.art.w, city.art.h]));
    this.tower = g.sheet(this.pieces.art, 3000); this.roomSheet = g.sheet(this.pieces.art, 1200); this.built = g.sheet(this.pieces.art, 2000);
    this.behind = g.sheet(props, 200); this.inside = g.sheet(people, 4000, 1, INTERIOR); this.over = g.sheet(props, 1400); this.rails = g.sheet(this.pieces.art, 3000);
    this.outside = g.sheet(people, 2000); still(g.sheet(city.front), (s) => s.put(0, 444, [0, 0, city.front.w, city.front.h]));
    this.water = g.sheet(props, 12); this.marks = g.sheet(props, 900);
    this.field = g.lampField(MAX_LIGHTS); g.weather(24); g.u.uPier.value.set(PIER.x0, PIER.x1);
    this.resize();
  }

  // ---- Camera
  get scale(): number { return this.stats.scale; }
  resize(): void {
    const d = Math.min(devicePixelRatio || 1, 3), pw = Math.max(2, Math.round(this.canvas.clientWidth * d)), ph = Math.max(2, Math.round(this.canvas.clientHeight * d));
    // Whole-number zoom keeps pixels square. The widest view is capped so that
    // zooming out never asks for more pixels than a fanless laptop can light.
    const fit = Math.max(1, Math.round(ph / 560)), least = Math.max(1, Math.ceil(pw / 1900)), scale = Math.min(9, Math.max(least, fit + this.zoomBy));
    this.zoomBy = scale - fit;
    const w = Math.ceil(pw / scale), h = Math.ceil(ph / scale);
    if (this.placed) { this.cam.x += (this.size.w - w) / 2; this.cam.y += (this.size.h - h) / 2; }
    this.size = { w, h }; Object.assign(this.stats, { w, h, scale }); this.gfx.size(pw, ph, scale); this.clamp();
  }
  private clamp(): void {
    const { w, h } = this.size, c = this.cam, top = feetY(this.structure?.floors ?? 8) - 120;
    c.x = w > W ? (W - w) / 2 : Math.min(W - w, Math.max(0, c.x)); c.y = Math.min(H - h, Math.max(Math.min(top, H - h), c.y));
  }
  /** Zoom one step, keeping the point under the pointer still. */
  zoom(step: number, clientX?: number, clientY?: number): void {
    const r = this.canvas.getBoundingClientRect(), fx = clientX === undefined ? .5 : (clientX - r.left) / r.width, fy = clientY === undefined ? .5 : (clientY - r.top) / r.height;
    const x = this.cam.x + fx * this.size.w, y = this.cam.y + fy * this.size.h;
    this.zoomBy += step; this.resize(); this.cam.x = x - fx * this.size.w; this.cam.y = y - fy * this.size.h; this.clamp();
  }
  /** Pan by a distance in page pixels. */
  pan(dx: number, dy: number): void { const k = this.size.w / this.canvas.clientWidth; this.cam.x += dx * k; this.cam.y += dy * k; this.clamp(); }
  centre(x: number, y: number): void { this.cam.x = x - this.size.w / 2; this.cam.y = y - this.size.h / 2; this.clamp(); }
  /** Frame the tower from the waterline up. */
  home(): void {
    this.zoomBy = 0; this.resize(); if (!this.structure) return; const s = deckSpans(this.structure), wide = s[0];
    this.placed = true; this.centre(wide ? tileX((wide.x0 + wide.x1) / 2) : W / 2, H - this.size.h / 2);
  }
  spot(clientX: number, clientY: number): Spot {
    const r = this.canvas.getBoundingClientRect(), x = this.cam.x + (clientX - r.left) / r.width * this.size.w, y = this.cam.y + (clientY - r.top) / r.height * this.size.h;
    return { x, y, tile: toTile(x), floor: y > GROUND && y < GROUND + 14 ? 0 : toFloor(y) };
  }
  showSelection(sel: Selection): void {
    const b = this.boundsOf(sel); if (!b) return; const x = b[0] + b[2] / 2, y = b[1] + b[3] / 2, m = 60;
    if (sel.type === 'shaft') { if (x < this.cam.x + m || x > this.cam.x + this.size.w - m) this.centre(x, this.cam.y + this.size.h / 2); return; }
    if (x < this.cam.x + m || x > this.cam.x + this.size.w - m || y < this.cam.y + m || y > this.cam.y + this.size.h - m) this.centre(x, y);
  }

  // ---- Picking: people first, then cabs and lifts, then ramps and rooms
  pick({ x, y, tile, floor }: Spot): Selection | null {
    const s = this.structure; if (!s) return null;
    const person = this.crowd.pick(x, y); if (person !== null) return { type: 'agent', id: person };
    const cab = this.crowd.pickCab(x, y); if (cab !== null) return { type: 'shaft', id: s.shafts[cab].id };
    const shaft = s.shafts.find((q) => floor >= q.low && floor <= q.high && x >= laneX(q.x) && x <= laneX(q.x) + LANE_W); if (shaft) return { type: 'shaft', id: shaft.id };
    const ramp = s.stairs.find((q) => (floor === q.floorLow || floor === q.floorLow + 1) && tile >= q.x && tile < q.x + STAIR_WIDTH); if (ramp) return { type: 'stair', id: ramp.id };
    const span = deckSpans(s)[0];
    const room = s.facilities.find((f) => f.floor === floor && tile >= f.x && tile < f.x + f.width && (f.kind !== 'lobby' || f.floor > 0 || (span !== null && tile >= span.x0 && tile < span.x1)));
    return room ? { type: 'facility', id: room.id } : null;
  }
  private boundsOf(sel: Selection): Rect | null {
    const s = this.structure; if (!s) return null;
    switch (sel.type) {
      case 'agent': { const p = this.crowd.where(sel.id); return p && [p.x - 8, p.y - 27, 16, 29]; }
      case 'shaft': { const q = s.shafts.find((v) => v.id === sel.id); return q ? [laneX(q.x) - 2, feetY(q.high + 1) + 3, LANE_W + 4, (q.high - q.low + 1) * DECK - 2] : null; }
      case 'stair': { const q = s.stairs.find((v) => v.id === sel.id); return q ? [tileX(q.x), feetY(q.floorLow + 2) + 5, STAIR_WIDTH * TILE, DECK * 2 - 5] : null; }
      case 'facility': { const f = s.facilities.find((v) => v.id === sel.id); if (!f) return null; const span = f.kind === 'lobby' && f.floor === 0 ? deckSpans(s)[0] : null, x0 = span?.x0 ?? f.x, x1 = span?.x1 ?? f.x + f.width; return [tileX(x0), feetY(f.floor + 1) + 5, (x1 - x0) * TILE, DECK - 5]; }
    }
  }

  // ---- The tower itself: laid out again only when something is built or removed
  setStructure(s: Structure): void {
    const first = this.structure === null; this.structure = s;
    const spans = deckSpans(s), p = this.pieces, lights: RoomLight[] = [], steam: [number, number][] = [...this.citySteam], back = this.tower, front = this.rails;
    this.crowd.setStructure(s, spans[0]);
    const lay = (sheet: Sheet, piece: Piece, x: number, y: number, room = -1, w = piece.uv[2]): void => {
      sheet.put(x, y, w === piece.uv[2] ? piece.uv : [piece.uv[0], piece.uv[1], w, piece.uv[3]], 0, 1);
      for (const l of piece.lights) if (l.x < w) lights.push({ room, light: { ...l, x: l.x + x, y: l.y + y, clip: l.ext ? l.clip : [x, y, x + w, y + l.clip[3]] } });
      for (const [a, b] of piece.steam) if (steam.length < 24) steam.push([x + a, y + b]);
    };
    const run = (sheet: Sheet, set: Piece[], x0: number, x1: number, y: number): void => { for (let x = x0, i = 0; x < x1; x += BAY, i++) lay(sheet, set[(i * 7 + Math.abs(y)) % set.length], x, y, -1, Math.min(BAY, x1 - x)); };

    back.begin(); front.begin();
    spans.forEach((d, f) => {
      if (!d) return; const x0 = tileX(d.x0), x1 = tileX(d.x1), top = feetY(f + 1);
      const concourse = f > 0 && s.facilities.some((q) => q.kind === 'lobby' && q.floor === f);
      run(back, f === 0 ? p.hall : concourse ? p.concourse : p.walkway, x0, x1, top + 5);
      if (f > 0) { run(back, [p.plate], x0, x1, top + DECK); run(front, [p.rail], x0, x1, top + DECK - 7); }
      run(back, [p.plate], x0, x1, top); lay(back, p.post, x0 - 6, top); lay(back, p.post, x1, top);
    });
    this.roomPower = new Float32Array(s.facilities.length).fill(1);
    this.rooms = s.facilities.flatMap((f, i) => { if (f.kind === 'lobby') return []; const set = p.rooms[f.kind], piece = set[(Math.imul(f.id + 7, 0x9e3779b1) >>> 12) % set.length]; return [{ i, x: tileX(f.x), y: feetY(f.floor + 1) + 5, piece }]; });
    for (const r of this.rooms) lay(NOWHERE, r.piece, r.x, r.y, r.i);
    back.end();
    const built = this.built; built.begin();
    for (const st of s.stairs) lay(built, p.ramp, tileX(st.x), feetY(st.floorLow + 2) + 5);
    for (const q of s.shafts) for (let f = q.low; f <= q.high; f++) {
      lay(built, spans[f] ? p.lane[q.type] : p.laneOpen, laneX(q.x), feetY(f + 1)); if (f === q.high) lay(built, p.laneTop, laneX(q.x), feetY(f + 1) - 14);
      if (spans[f] || f === q.low) lay(front, p.sill, laneX(q.x), feetY(f) - 1);
    }
    // Roof garden, name board and street signs belong to the tallest deck
    let roof = 0; spans.forEach((d, f) => { if (d) roof = f; }); const d = spans[roof];
    this.roofY = feetY(roof + 1); this.lidTo = Math.min(0, (LID_REST - roof) * DECK);
    if (d && roof > 0) {
      const x0 = tileX(d.x0), x1 = tileX(d.x1), taken = s.shafts.filter((q) => q.high > roof).map((q) => laneX(q.x)), free = (x: number, w: number) => x >= x0 && x + w <= x1 && taken.every((l) => x + w < l - 4 || x > l + LANE_W + 4);
      const board = [x0 + 24, x1 - 220, x0 + 8].find((x) => free(x, 82)); if (board !== undefined) lay(built, p.board, board, this.roofY - 38);
      const kit: [Piece, number][] = [[p.roof[0], x1 - 122], [p.roof[1], x1 - 40], [p.roof[2], x0 + 118], [p.roof[2], x1 - 186]]; for (const [piece, x] of kit) if (free(x, piece.uv[2]) && (board === undefined || x > board + 86 || x + piece.uv[2] < board - 4)) lay(built, piece, x, this.roofY - piece.uv[3] + (piece === p.roof[2] ? 3 : 0));
      const mid = spans[Math.ceil(roof / 2)]; if (mid && roof > 1) { lay(built, p.signs[0], tileX(mid.x1) + 6, feetY(Math.ceil(roof / 2)) - 36); lay(built, p.signs[1], tileX(mid.x0) - 30, feetY(Math.ceil(roof / 2)) - 48); }
      this.gfx.u.uRoof.value.set(x0, x1, this.roofY);
    } else this.gfx.u.uRoof.value.set(PIER.x0, PIER.x1, GROUND + 4);
    built.end(); front.end(); this.roomLights = lights; this.gfx.steam(steam); this.gfx.u.uMidX.value = d ? (tileX(d.x0) + tileX(d.x1)) / 2 : W / 2;
    if (first) { this.lidY = this.lidTo; this.home(); }
  }

  setSnapshot(snap: Snapshot, now: number): void { this.snapshot = snap; this.crowd.push(snap, now); }

  // ---- One picture
  frame(nowMs: number, dt: number, speed: number, overlay: Overlay): void {
    this.t += dt; const { gfx } = this;
    this.crowd.update(nowMs, dt, speed);
    this.air(dt); this.power(dt);
    this.traffic(); this.people(overlay); this.light();
    gfx.u.uCam.value.set(Math.round(this.cam.x), Math.round(this.cam.y)); gfx.render();
  }

  private air(dt: number): void {
    const u = this.gfx.u, n = this.now, q = SKIES[this.weather], T = airAt(this.snapshot?.hud.hour ?? 6), k = 1 - Math.exp(-dt * 1.8);
    for (const f of FIELDS) n[f] = mixTo(n[f], q[f], k); n.drop = n.drop.map((v, i) => mixTo(v, q.drop[i], k)); this.lidY = mixTo(this.lidY, this.lidTo, k);
    const m = n.dim, sun = n.sun * T.sun, blue = (c: RGB, o: RGB, g: number): RGB => c.map((v, i) => mixTo(v, o[i], sun * g) * m);
    u.uAmb.value.setRGB(...blue(T.amb, [.90, .88, .82], .8)); u.uSkyA.value.setRGB(...blue(T.a, [.20, .48, .80], .95)); u.uSkyB.value.setRGB(...blue(T.b, [.86, .84, .70], .75)); u.uHaze.value.setRGB(...T.haze.map((v) => v * m));
    u.uStars.value = T.stars * (1 - n.lid); u.uLid.value = n.lid; u.uLidY.value = this.lidY; u.uSun.value = sun; u.uSea.value = SEA + (this.calm ? 0 : Math.sin(this.t * .7) * .8);
    u.uDrop.value.setRGB(...n.drop); u.uRain.value = n.rain; u.uWet.value = n.wet; u.uFog.value = n.fog; u.uWind.value = n.wind; u.uTime.value = this.t;
    this.gfx.rain.instanceCount = n.rain * (this.high ? 2200 : 1000) | 0; this.gfx.splash.instanceCount = n.rain * (this.high ? 520 : 220) | 0;
    this.nextBolt -= dt; if (this.weather === 'storm' && !this.calm && this.nextBolt < 0) { this.flash = 1; this.nextBolt = 5 + Math.random() * 8; }
    this.flash = this.calm ? 0 : Math.max(0, this.flash - dt * 2.4); u.uFlash.value = this.flash * this.flash * .55;
  }

  /** Light is information (GDD §10.1): busy rooms glow, empty ones are low, vacant ones nearly dark. */
  private power(dt: number): void {
    const { t, calm } = this, p = this.gfx.u.uPower.value as Float32Array; p[SIGN + 4] = calm || Math.sin(t * 31) * Math.sin(t * 7.3) * Math.sin(t * 1.7) <= .42 ? 1 : .35;
    p[ARC] = calm ? .3 : Math.sin(t * .9) > .1 ? .45 + .55 * Math.abs(Math.sin(t * 47)) : 0; p[BEACON] = calm ? .5 : Math.max(0, Math.sin(t * 2.2)); p[ADVERT] = 1;
    const rooms = this.snapshot?.rooms; if (!rooms || this.snapshot?.rev !== this.structure?.rev) return;
    this.roomSheet.begin(); const { cam, size } = this;
    for (const r of this.rooms) {
      const flags = rooms[r.i * ROOM_STRIDE], aim = flags & ROOM_VACANT ? .06 : rooms[r.i * ROOM_STRIDE + 1] > 0 ? 1 : .34;
      const v = this.roomPower[r.i] = mixTo(this.roomPower[r.i], aim, 1 - Math.exp(-dt * 5));
      if (r.x + r.piece.uv[2] < cam.x || r.x > cam.x + size.w || r.y + DECK < cam.y || r.y > cam.y + size.h) continue;
      this.roomSheet.put(r.x, r.y, r.piece.uv, 0, v); if (flags & ROOM_DIRTY) this.roomSheet.put(r.x + 8, r.y + 1, this.pieces.notice.uv);
    }
    this.roomSheet.end();
  }

  private traffic(): void {
    const { t, far, water } = this;
    far.begin(); for (let i = 0; i < 14; i++) { const d = i & 1 ? 1 : -1, x = ((i * 217 + t * d * (22 + i * 4)) % 2000 + 2000) % 2000 - 80; far.put(x, 60 + i * 31 % 190 + Math.sin(t * .7 + i) * 2, P.flyer, d < 0 ? 1 : 0); }
    const tram = (t * 58) % 2600 - 350; for (let i = 0; i < 4; i++) far.put(tram + i * 66, 292, P.tram); far.end();
    water.begin(); for (const b of this.boats()) { if (b.moving) water.put(b.left ? b.x + b.w - 6 : b.x - 32, b.y + b.uv[3] - 9, P.wake, b.left ? 0 : 1); water.put(b.x, b.y, b.uv, b.left ? 1 : 0); } water.end();
  }
  private boats(): { uv: Rect; x: number; y: number; w: number; left: boolean; moving: boolean; lampY: number }[] {
    const { t } = this, bob = (i: number) => Math.sin(t * 1.1 + i * 2) * 1.4, far = W + 400;
    return [
      { uv: P.skiff, x: PIER.x0 + 560, y: 450 + bob(2), w: 64, left: false, moving: false, lampY: 19 },
      { uv: P.barge, x: ((t * 17 + 900) % far) - 200, y: 462 + bob(0), w: 110, left: false, moving: true, lampY: 25 },
      { uv: P.skiff, x: W + 100 - ((t * 26 + 560) % far), y: 488 + bob(1), w: 64, left: true, moving: true, lampY: 19 },
    ];
  }

  private people(overlay: Overlay): void {
    const { t, cam, size, crowd, behind, inside, over, outside, marks } = this, box = { ...cam, ...size };
    behind.begin(); over.begin(); inside.begin(); outside.begin(); marks.begin();
    for (const c of crowd.cabs) behind.put(c.x, c.y - 40, P.carBack);
    crowd.draw(inside, outside, over, this.now.rain, t, box);
    for (const c of crowd.cabs) over.put(c.x, c.y - 40, P.carFront);
    const drone = this.drone(); marks.put(drone.x - 7, drone.y, P.drone);
    if (overlay.ghost) this.ghost(overlay.ghost);
    if (overlay.selection) this.mark(overlay.selection);
    for (const s of [behind, over, inside, outside, marks]) s.end();
  }
  /** Moth on its rounds, above the roof. */
  private drone(): { x: number; y: number } { const { t } = this; return { x: this.gfx.u.uMidX.value + Math.sin(t * .13) * 210, y: this.roofY - 62 + Math.sin(t * 1.1) * 10 }; }

  private corners(x: number, y: number, w: number, h: number): void { const m = this.marks; m.put(x - 1, y - 1, P.markTL); m.put(x + w - 4, y - 1, P.markTR); m.put(x - 1, y + h - 4, P.markBL); m.put(x + w - 4, y + h - 4, P.markBR); }
  private mark(sel: Selection): void {
    const b = this.boundsOf(sel); if (!b) return;
    if (sel.type !== 'agent') { this.corners(...b); return; }
    this.marks.put(b[0] + 5, b[1] - 6 + (this.calm ? 0 : Math.sin(this.t * 5) > 0 ? 1 : 0), P.arrow);
    const path = this.snapshot?.route ?? [];
    for (let i = 1; i < path.length; i++) {
      const at = ([tile, floor]: [number, number]) => [tileX(tile), feetY(floor) - 9], [x0, y0] = at(path[i - 1]), [x1, y1] = at(path[i]), n = Math.min(400, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 7));
      for (let k = 1; k <= n; k++) this.marks.put(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, P.dot, 0, this.calm || (k - Math.floor(this.t * 9)) % 4 ? .55 : 1);
    }
  }
  private ghost(g: Footprint & { ok: boolean }): void {
    const x = tileX(g.x), w = g.width * TILE, y = feetY(g.high + 1), h = (g.high - g.low + 1) * DECK, uv = g.ok ? P.ok : P.bad;
    for (let j = 0; j < h; j += DECK) for (let i = 0; i < w; i += 48) this.marks.put(x + i, y + j, [uv[0], uv[1], Math.min(48, w - i), DECK]);
    this.corners(x, y, w, h);
  }

  private light(): void {
    const { field, cam, size, high } = this, p = this.gfx.u.uPower.value as Float32Array;
    // Lights beyond the edge of the picture cost nothing.
    const put = (l: Light, k: number, x = l.x, y = l.y) => { if (x + l.r + l.seg[0] > cam.x && x - l.r - l.seg[0] < cam.x + size.w && y + l.r + l.seg[1] > cam.y && y - l.r - l.seg[1] < cam.y + size.h) field.put(l, k, x, y); };
    field.begin();
    for (const l of this.cityLights) if (high || l.k >= .5) put(l, l.k * p[l.group]);
    for (const { light: l, room } of this.roomLights) put(l, l.k * p[l.group] * (room < 0 ? 1 : this.roomPower[room]));
    const cabs = this.crowd.cabs;
    for (const c of cabs) { if (cabs.some((q) => q !== c && q.x === c.x && Math.abs(q.y - c.y) < 16 && cabs.indexOf(q) < cabs.indexOf(c))) continue; // cabs passing each other share one lamp
      this.cabLight.clip = [c.x - 30, c.y - CAB_H, c.x + 51, c.y + 4]; put(this.cabLight, c.open ? 1.1 : .85, c.x + 10, c.y - 34); }
    for (const b of this.boats()) put(this.boatLight, 1, b.left ? b.x + 3 : b.x + b.w - 3, b.y + b.lampY);
    const d = this.drone(); put(this.droneLight, .8, d.x, d.y + 8);
    field.end(); this.stats.lights = field.n;
  }
}
