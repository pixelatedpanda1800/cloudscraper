import { PROPS as P, paintPeople, paintProps } from './cast';
import { SKY_H, SKY_W, lamp, paintCity, paintSkyline } from './city';
import { Crowd } from './crowd';
import { Gfx, type LampField, type Light, type Sheet } from './gfx';
import { BAY, CAB_H, CAB_W, DECK, GROUND, H, HIGH_SEA, PIER, SEA, W, bayX, cabX, feetY, toBay, toFloor } from './layout';
import { paintPieces, type Piece, type Pieces } from './modules';
import { ADVERT, ARC, BEACON, INTERIOR, SIGN, type Rect } from './paint';
import { deckSpans, topFloor, type Footprint } from './structure';
import { FLOORS } from '../sim/constants';
import { NO_MOOD, ROOM_CUT_OFF, ROOM_DARK, ROOM_GLOW, ROOM_HEAT, ROOM_LEAK, ROOM_NOISE, ROOM_OPEN, ROOM_STRIDE, ROOM_VACANT, type Selection, type Snapshot, type Structure } from '../worker/protocol';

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
/** The three skies of the Sump (GDD §8) and the one behind them. drop: colour
 *  of falling water, which under the Lid is brown. */
const SKIES = {
  haze: { rain: .05, wet: .55, fog: .55, wind: .02, dim: 1, lid: 1, sun: 0, drop: [1.7, 1.15, .7] },
  smog: { rain: 0, wet: .4, fog: 1, wind: .01, dim: .82, lid: 1, sun: 0, drop: [1.7, 1.15, .7] },
  drips: { rain: .55, wet: 1, fog: .55, wind: .05, dim: .92, lid: .95, sun: 0, drop: [1.35, 1.02, .72] },
  sun: { rain: 0, wet: .45, fog: .3, wind: .04, dim: 1.12, lid: .95, sun: 1, drop: [1, 1, 1] },
};
const FIELDS = ['rain', 'wet', 'fog', 'wind', 'dim', 'lid', 'sun'] as const;

const mixTo = (a: number, b: number, k: number): number => a + (b - a) * k;
const airAt = (hour: number): Air => {
  let i = 0; while (i < HOURS.length - 2 && HOURS[i + 1][0] <= hour) i++;
  const [h0, n0] = HOURS[i], [h1, n1] = HOURS[i + 1], k = (hour - h0) / (h1 - h0), p = TIMES[n0], q = TIMES[n1], m = (a: RGB, b: RGB) => a.map((v, j) => mixTo(v, b[j], k));
  return { amb: m(p.amb, q.amb), a: m(p.a, q.a), b: m(p.b, q.b), haze: m(p.haze, q.haze), stars: mixTo(p.stars, q.stars, k), sun: mixTo(p.sun, q.sun, k) };
};

/** Ways of colouring the tower by what the player wants to know (GDD §11). */
export const LAYERS = ['none', 'flow', 'power', 'spill', 'trust', 'goods'] as const;
export type Layer = (typeof LAYERS)[number];
/** Selected thing, build outline and what it would reach, drawn on top. */
export interface Overlay { selection: Selection | null; ghost: (Footprint & { ok: boolean }) | null; reach: Footprint[]; layer: Layer }

const MAX_LIGHTS = 640;
const LID_Y = feetY(FLOORS) - 60; // the Lid hangs just over deck 12
interface RoomLight { light: Light; room: number } // room: index in Structure.facilities, -1 = always on
const NOWHERE: Sheet = { begin() {}, put() {}, end() {} }; // for pieces whose sprites are laid every frame
export interface Spot { x: number; y: number; bay: number; floor: number }

/** The three.js picture of the tower. Give it structures and snapshots from the
 *  worker, then call frame() once per display frame. */
export class TowerView {
  calm = false; // fewer flashes and no shaking
  high = true; // small lamps
  mild = false; // thinner rain and haze
  readonly crowd = new Crowd();
  readonly stats = { lights: 0, w: 0, h: 0, scale: 1 };
  private gfx: Gfx; private field: LampField; private pieces: Pieces; private cityLights: Light[]; private citySteam: [number, number][];
  private far: Sheet; private tower: Sheet; private roomSheet: Sheet; private built: Sheet; private behind: Sheet; private inside: Sheet; private over: Sheet; private rails: Sheet; private outside: Sheet; private water: Sheet; private marks: Sheet; private banner: Sheet;
  private cam = { x: 0, y: 0 }; private size = { w: 640, h: 360 }; private zoomBy = 0; private placed = false;
  private structure: Structure | null = null; private roomLights: RoomLight[] = []; private roomPower: Float32Array = new Float32Array(0); private snapshot: Snapshot | null = null;
  private rooms: { i: number; x: number; y: number; piece: Piece }[] = [];
  private t = 0; private sea = SEA; private roofY = GROUND; private midX = W / 2;
  private now = { ...SKIES.haze, drop: [...SKIES.haze.drop] };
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
    this.water = g.sheet(props, 12); this.banner = g.sheet(this.pieces.art, 2); this.marks = g.sheet(props, 1600);
    this.field = g.lampField(MAX_LIGHTS); g.weather(24); g.u.uPier.value.set(PIER.x0, PIER.x1);
    this.resize();
  }

  // ---- Camera
  get scale(): number { return this.stats.scale; }
  resize(): void {
    const d = Math.min(devicePixelRatio || 1, 3), pw = Math.max(2, Math.round(this.canvas.clientWidth * d)), ph = Math.max(2, Math.round(this.canvas.clientHeight * d));
    // Whole-number zoom keeps pixels square. The widest view is capped so that
    // zooming out never asks for more pixels than a fanless laptop can light.
    const fit = Math.max(1, Math.round(ph / 480)), least = Math.max(1, Math.ceil(pw / 1900)), scale = Math.min(9, Math.max(least, fit + this.zoomBy));
    this.zoomBy = scale - fit;
    const w = Math.ceil(pw / scale), h = Math.ceil(ph / scale);
    if (this.placed) { this.cam.x += (this.size.w - w) / 2; this.cam.y += (this.size.h - h) / 2; }
    this.size = { w, h }; Object.assign(this.stats, { w, h, scale }); this.gfx.size(pw, ph, scale); this.clamp();
  }
  private clamp(): void {
    const { w, h } = this.size, c = this.cam, top = feetY(FLOORS) - 150;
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
    this.zoomBy = 0; this.resize(); this.placed = true; this.centre(W / 2, H - this.size.h / 2);
  }
  /** Look at this floor, keeping the zoom. */
  goTo(floor: number): void { this.centre(this.cam.x + this.size.w / 2, feetY(floor) - DECK / 2); }
  /** Lowest and highest floors in the picture, for the altitude strip. */
  get visible(): [number, number] { return [(GROUND - this.cam.y - this.size.h) / DECK, (GROUND - this.cam.y) / DECK]; }
  spot(clientX: number, clientY: number): Spot {
    const r = this.canvas.getBoundingClientRect(), x = this.cam.x + (clientX - r.left) / r.width * this.size.w, y = this.cam.y + (clientY - r.top) / r.height * this.size.h;
    return { x, y, bay: toBay(x), floor: y > GROUND && y < GROUND + 14 ? 0 : toFloor(y) };
  }
  showSelection(sel: Selection): void {
    const b = this.boundsOf(sel); if (!b) return; const x = b[0] + b[2] / 2, y = b[1] + b[3] / 2, m = 60;
    if (sel.type === 'line' || sel.type === 'spine') { if (x < this.cam.x + m || x > this.cam.x + this.size.w - m) this.centre(x, this.cam.y + this.size.h / 2); return; }
    if (x < this.cam.x + m || x > this.cam.x + this.size.w - m || y < this.cam.y + m || y > this.cam.y + this.size.h - m) this.centre(x, y);
  }

  // ---- Picking: people first, then lines and spines, then ramps and rooms
  pick({ x, y, bay, floor }: Spot): Selection | null {
    const person = this.crowd.pick(x, y); if (person !== null) return { type: 'agent', id: person };
    return this.pickBuilt({ x, y, bay, floor });
  }
  /** The same, looking past people. */
  pickBuilt({ x, bay, floor }: Spot): Selection | null {
    const s = this.structure, b = Math.floor(bay); if (!s) return null;
    const spine = s.spines.find((p) => p.bay === b && floor <= p.top && floor >= 0);
    if (spine) { const track = x < bayX(b) + BAY / 2 ? 0 : 1, line = s.lines.find((l) => l.spine === spine.id && l.track === track && floor >= l.low && floor <= l.high); return line ? { type: 'line', id: line.id } : { type: 'spine', id: spine.id }; }
    const crown = s.modules.find((m) => m.kind === 'crown'); if (crown && floor >= crown.floor + 1 && Math.abs(bay - crown.x - .5) < 1.5) return { type: 'module', id: crown.id };
    const ramp = s.ramps.find((q) => (floor === q.floor || floor === q.floor + 1) && b === q.x); if (ramp) return { type: 'ramp', id: ramp.id };
    const room = s.modules.find((m) => m.kind !== 'crown' && m.floor === floor && b >= m.x && b < m.x + m.width); return room ? { type: 'module', id: room.id } : null;
  }
  private boundsOf(sel: Selection): Rect | null {
    const s = this.structure; if (!s) return null;
    const column = (bay: number, low: number, high: number, x = bayX(bay) - 1, w = BAY + 2): Rect => [x, feetY(high + 1) + 3, w, (high - low + 1) * DECK - 2];
    switch (sel.type) {
      case 'agent': { const p = this.crowd.where(sel.id); return p && [p.x - 8, p.y - 27, 16, 29]; }
      case 'spine': { const p = s.spines.find((v) => v.id === sel.id); return p ? column(p.bay, 0, p.top) : null; }
      case 'line': { const l = s.lines.find((v) => v.id === sel.id), p = s.spines.find((v) => v.id === l?.spine); return l && p ? column(p.bay, l.low, l.high, cabX(p.bay, l.track) - 2, CAB_W + 4) : null; }
      case 'ramp': { const q = s.ramps.find((v) => v.id === sel.id); return q ? [bayX(q.x), feetY(q.floor + 2) + 5, BAY, DECK * 2 - 5] : null; }
      case 'module': { const m = s.modules.find((v) => v.id === sel.id); if (!m) return null; return m.kind === 'crown' ? [bayX(m.x) - 48, feetY(m.floor + 1) - 96, 144, 96] : [bayX(m.x), feetY(m.floor + 1) + 5, m.width * BAY, DECK - 5]; }
    }
  }

  // ---- The tower itself: laid out again only when something is built or removed
  setStructure(s: Structure): void {
    const first = this.structure === null; this.structure = s;
    const spans = deckSpans(s), p = this.pieces, lights: RoomLight[] = [], steam: [number, number][] = [...this.citySteam], back = this.tower, front = this.rails, top = topFloor(s);
    this.crowd.setStructure(s);
    const lay = (sheet: Sheet, piece: Piece, x: number, y: number, room = -1): void => {
      sheet.put(x, y, piece.uv, 0, 1);
      for (const l of piece.lights) lights.push({ room, light: { ...l, x: l.x + x, y: l.y + y, clip: l.ext ? l.clip : [x + l.clip[0], y + l.clip[1], x + l.clip[2], y + l.clip[3]] } });
      for (const [a, b] of piece.steam) if (steam.length < 24) steam.push([x + a, y + b]);
    };
    const rooms = s.modules.filter((m) => m.kind !== 'crown'), covered = (f: number, b: number) => rooms.some((m) => m.floor === f && b >= m.x && b < m.x + m.width);

    back.begin(); front.begin();
    spans.forEach((runs, f) => { for (const { x0, x1 } of runs) {
      const up = feetY(f + 1), a = bayX(x0), z = bayX(x1);
      for (let b = x0; b < x1; b++) { if (!covered(f, b)) lay(back, p.walkway[(b * 7 + f) % p.walkway.length], bayX(b), up + 5); lay(back, p.plate, bayX(b), up + DECK); lay(back, p.plate, bayX(b), up); lay(front, p.rail, bayX(b), up + DECK - 7); }
      lay(back, p.post, a - 6, up); lay(back, p.post, z, up);
    } });
    for (const m of rooms) if (m.floor === 0) { // on the pier every room brings its own walls and roof
      for (let b = m.x; b < m.x + m.width; b++) lay(back, p.plate, bayX(b), feetY(1));
      if (!covered(0, m.x - 1)) lay(back, p.post, bayX(m.x) - 6, feetY(1)); if (!covered(0, m.x + m.width)) lay(back, p.post, bayX(m.x + m.width), feetY(1));
    }
    this.roomPower = new Float32Array(s.modules.length).fill(1);
    this.rooms = s.modules.flatMap((m, i) => { if (m.kind === 'crown') return []; const set = p.rooms[m.kind], piece = set[(Math.imul(m.id + 7, 0x9e3779b1) >>> 12) % set.length]; return [{ i, x: bayX(m.x), y: feetY(m.floor + 1) + 5, piece }]; });
    for (const r of this.rooms) lay(NOWHERE, r.piece, r.x, r.y, r.i);
    back.end();
    const built = this.built; built.begin();
    for (const r of s.ramps) lay(built, p.ramp, bayX(r.x), feetY(r.floor + 2) + 5);
    for (const q of s.spines) for (let f = 0; f <= q.top; f++) {
      const x = bayX(q.bay), y = feetY(f + 1), indoors = f === 0 ? covered(0, q.bay) : s.plates[f] !== 0;
      lay(built, indoors ? p.lane : p.laneOpen, x, y); lay(front, p.sill, x, feetY(f) - 1); if (f === q.top) lay(built, p.laneTop, x, y - 14);
      for (const l of s.lines) if (l.spine === q.id && f >= l.low && f <= l.high) { const cx = cabX(q.bay, l.track); lay(built, p.track, cx + 9, y); if (l.stops.includes(f)) lay(front, p.stop, cx + 8, feetY(f) - 2); }
    }
    // Roof garden, name board and street signs belong to the tallest deck
    const roof = spans.reduce((n, d, f) => (d.length ? f : n), 0), d = spans[roof].reduce<{ x0: number; x1: number } | null>((n, q) => (!n || q.x1 - q.x0 > n.x1 - n.x0 ? q : n), null);
    this.roofY = feetY(top + 1);
    if (d) {
      const y = feetY(roof + 1), x0 = bayX(d.x0), x1 = bayX(d.x1), taken = s.spines.filter((q) => q.top >= roof).map((q) => bayX(q.bay)), free = (x: number, w: number) => x >= x0 && x + w <= x1 && taken.every((l) => x + w < l - 4 || x > l + BAY + 4);
      const board = [x0 + 24, x1 - 220, x1 - 100, x0 + 8].find((x) => free(x, 82)); if (board !== undefined) lay(built, p.board, board, y - 38);
      const kit: [Piece, number][] = [[p.roof[0], x1 - 122], [p.roof[1], x1 - 40], [p.roof[2], x0 + 118], [p.roof[2], x1 - 186]]; for (const [piece, x] of kit) if (free(x, piece.uv[2]) && (board === undefined || x > board + 86 || x + piece.uv[2] < board - 4)) lay(built, piece, x, y - piece.uv[3] + (piece === p.roof[2] ? 3 : 0));
      const half = Math.ceil(roof / 2), mid = spans[half]; if (mid.length && roof > 1) { lay(built, p.signs[0], bayX(mid[mid.length - 1].x1) + 6, feetY(half) - 36); lay(built, p.signs[1], bayX(mid[0].x0) - 30, feetY(half) - 48); }
      this.gfx.u.uRoof.value.set(x0, x1, y);
    } else this.gfx.u.uRoof.value.set(PIER.x0, PIER.x1, GROUND + 4);
    built.end(); front.end(); this.roomLights = lights; this.gfx.steam(steam);
    const crown = s.modules.find((m) => m.kind === 'crown'); this.midX = crown ? bayX(crown.x) + BAY / 2 : bayX(s.spines[0]?.bay ?? 14) + BAY / 2; this.gfx.u.uMidX.value = this.midX;
    if (first) this.home();
  }

  setSnapshot(snap: Snapshot, now: number): void { this.snapshot = snap; this.crowd.push(snap, now); }

  // ---- One picture
  frame(nowMs: number, dt: number, speed: number, overlay: Overlay): void {
    this.t += dt; const { gfx } = this;
    this.crowd.update(nowMs, dt, speed);
    this.air(dt); this.power(dt, overlay.selection);
    this.traffic(); this.people(overlay); this.light();
    // The Lidbreaker going through is the one thing that shakes the picture.
    const since = this.snapshot?.hud.sinceThrough ?? -1, shake = !this.calm && since >= 0 && since < 2.5 ? (2.5 - since) * 2 : 0;
    gfx.u.uCam.value.set(Math.round(this.cam.x + Math.sin(this.t * 61) * shake), Math.round(this.cam.y + Math.sin(this.t * 47) * shake)); gfx.render();
  }

  private air(dt: number): void {
    const u = this.gfx.u, n = this.now, h = this.snapshot?.hud, since = h?.sinceThrough ?? -1, q = SKIES[since >= 0 ? 'sun' : h?.weather ?? 'haze'], T = airAt(h?.hour ?? 6), k = 1 - Math.exp(-dt * (since >= 0 ? .5 : 1.2));
    for (const f of FIELDS) n[f] = mixTo(n[f], q[f], k); n.drop = n.drop.map((v, i) => mixTo(v, q.drop[i], k));
    // The first light is always shown, whatever the hour it happens.
    const m = n.dim, sun = n.sun * (since >= 0 ? Math.max(T.sun, Math.min(1, Math.max(0, (40 - since) / 15))) : T.sun), blue = (c: RGB, o: RGB, g: number): RGB => c.map((v, i) => mixTo(v, o[i], sun * g) * m), thin = this.mild ? .45 : 1;
    u.uAmb.value.setRGB(...blue(T.amb, [.90, .88, .82], .8)); u.uSkyA.value.setRGB(...blue(T.a, [.20, .48, .80], .95)); u.uSkyB.value.setRGB(...blue(T.b, [.86, .84, .70], .75)); u.uHaze.value.setRGB(...T.haze.map((v) => v * m));
    this.sea = mixTo(this.sea, h?.water.high ? HIGH_SEA : SEA, 1 - Math.exp(-dt * .9));
    u.uStars.value = T.stars * (1 - n.lid); u.uLid.value = n.lid; u.uLidY.value = LID_Y; u.uSun.value = sun; u.uSea.value = this.sea + (this.calm ? 0 : Math.sin(this.t * .7) * .8);
    u.uDrop.value.setRGB(...n.drop); u.uRain.value = n.rain * thin; u.uWet.value = n.wet; u.uFog.value = n.fog * thin; u.uWind.value = n.wind; u.uTime.value = this.t;
    this.gfx.rain.instanceCount = n.rain * thin * (this.high ? 2200 : 1000) | 0; this.gfx.splash.instanceCount = n.rain * thin * (this.high ? 520 : 220) | 0;
    const flash = this.calm || since < 0 || since > 1.5 ? 0 : 1 - since / 1.5; u.uFlash.value = flash * flash * .55;
  }

  /** Light is information (GDD §10.1): busy rooms glow, empty ones are low, those without power are dark. */
  private power(dt: number, sel: Selection | null): void {
    const { t, calm } = this, p = this.gfx.u.uPower.value as Float32Array; p[SIGN + 4] = calm || Math.sin(t * 31) * Math.sin(t * 7.3) * Math.sin(t * 1.7) <= .42 ? 1 : .35;
    p[ARC] = calm ? .3 : Math.sin(t * .9) > .1 ? .45 + .55 * Math.abs(Math.sin(t * 47)) : 0; p[BEACON] = calm ? .5 : Math.max(0, Math.sin(t * 2.2)); p[ADVERT] = 1;
    const rooms = this.snapshot?.rooms; if (!rooms || this.snapshot?.rev !== this.structure?.rev) return;
    this.roomSheet.begin(); const { cam, size } = this, fade = sel?.type === 'line' || sel?.type === 'spine' ? .35 : 1; // choosing a line quiets everything else
    for (const r of this.rooms) {
      const flags = rooms[r.i * ROOM_STRIDE], aim = flags & ROOM_DARK ? .015 : flags & ROOM_VACANT ? .07 : (rooms[r.i * ROOM_STRIDE + 1] > 0 || flags & ROOM_OPEN || this.structure!.modules[r.i].floor === 0 ? 1 : .34) * fade;
      const v = this.roomPower[r.i] = mixTo(this.roomPower[r.i], aim, 1 - Math.exp(-dt * 5));
      if (r.x + r.piece.uv[2] < cam.x || r.x > cam.x + size.w || r.y + DECK < cam.y || r.y > cam.y + size.h) continue;
      this.roomSheet.put(r.x, r.y, r.piece.uv, 0, v);
    }
    const i = this.structure!.modules.findIndex((m) => m.kind === 'crown'), h = this.snapshot!.hud;
    if (i >= 0) {
      const m = this.structure!.modules[i], mast = this.pieces.laneOpen.uv, done = h.crown ? Math.floor(4 * h.crown.parts / h.crown.need) : 4, lift = h.sinceThrough >= 0 ? Math.min(1, h.sinceThrough * 2.5) * 34 : 0;
      if (lift >= 1) this.roomSheet.put(bayX(m.x), feetY(m.floor + 1) - lift, [mast[0], mast[1], mast[2], Math.ceil(lift)]);
      this.roomSheet.put(bayX(m.x) - 48, feetY(m.floor + 1) - 96 - lift, this.pieces.crown[Math.min(4, done)].uv, 0, 1);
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
      { uv: P.skiff, x: PIER.x0 + 400, y: 450 + bob(2) + this.sea - SEA, w: 64, left: false, moving: false, lampY: 19 },
      { uv: P.barge, x: ((t * 17 + 900) % far) - 200, y: 462 + bob(0) + this.sea - SEA, w: 110, left: false, moving: true, lampY: 25 },
      { uv: P.skiff, x: W + 100 - ((t * 26 + 560) % far), y: 488 + bob(1) + (this.sea - SEA) * .4, w: 64, left: true, moving: true, lampY: 19 },
    ];
  }

  private people(overlay: Overlay): void {
    const { t, cam, size, crowd, behind, inside, over, outside, marks } = this, box = { ...cam, ...size };
    this.banner.begin(); behind.begin(); over.begin(); inside.begin(); outside.begin(); marks.begin();
    this.wheels();
    for (const c of crowd.cabs) this.cab(behind, P.carBack, c);
    crowd.draw(inside, outside, over, this.now.rain, this.sea < SEA - 14, t, box);
    for (const c of crowd.cabs) this.cab(over, P.carFront, c);
    const drone = this.drone(); marks.put(drone.x - 7, drone.y, P.drone);
    this.signs(overlay.layer); this.sitin();
    for (const r of overlay.reach) this.fill(r, P.mid);
    if (overlay.ghost) this.ghost(overlay.ghost);
    if (overlay.selection) this.mark(overlay.selection);
    for (const s of [this.banner, behind, over, inside, outside, marks]) s.end();
  }
  /** Idle cabs wait past the ends of the track, out of sight in the winch head or the pit. */
  private cab(sheet: Sheet, uv: Rect, c: { x: number; y: number; line: number }): void {
    const s = this.structure!, top = feetY((s.spines.find((p) => p.id === s.lines[c.line]?.spine)?.top ?? 0) + 1) + 2, y = Math.round(c.y - CAB_H), a = Math.max(0, top - y), b = Math.min(CAB_H, GROUND + 6 - y);
    if (b > a) sheet.put(c.x, y + a, [uv[0], uv[1] + a, uv[2], b - a]);
  }
  /** Turbine wheels turn with the tide, and stop when nothing is made. */
  private wheels(): void {
    const s = this.structure, h = this.snapshot?.hud; if (!s || !h) return; const pace = h.power.own > 0 ? (h.water.high ? 9 : 4) : 0;
    s.modules.forEach((m) => { if (m.kind === 'turbine') this.behind.put(bayX(m.x) + 4, feetY(1) + 6, P['wheel' + (Math.floor(this.t * pace + m.x) & 3)]); });
  }
  private sitin(): void {
    const at = this.snapshot?.hud.sitin, s = this.structure; if (!at || !s) return;
    const spine = s.spines.find((p) => p.top >= at.floor), x = spine ? bayX(spine.bay) - 60 : W / 2; this.banner.put(x, feetY(at.floor) - 40, this.pieces.banner.uv);
  }

  private fill(r: Footprint, uv: Rect): void {
    const x = bayX(r.x), y = feetY(r.high + 1);
    for (let j = 0; j <= r.high - r.low; j++) for (let i = 0; i < r.width; i++) this.marks.put(x + i * BAY, y + j * DECK, uv);
  }
  /** Colour rooms and lines by the chosen layer, and put a sign on real trouble whatever the layer. */
  private signs(layer: Layer): void {
    const { structure: s, snapshot: snap } = this; if (!s || !snap || snap.rev !== s.rev) return; const R = snap.rooms, { cam, size } = this;
    s.modules.forEach((m, i) => {
      const x = bayX(m.x), y = feetY(m.floor + 1); if (m.kind === 'crown' || x > cam.x + size.w || x + m.width * BAY < cam.x || y > cam.y + size.h || y + DECK < cam.y) return;
      const f = R[i * ROOM_STRIDE], level = R[i * ROOM_STRIDE + 2], mood = R[i * ROOM_STRIDE + 3], home = mood !== NO_MOOD, area = { low: m.floor, high: m.floor, x: m.x, width: m.width }, tint = (name: string | null) => { if (name) this.fill(area, P[name]); };
      if (layer === 'power') tint(f & ROOM_DARK ? 'bad' : m.kind === 'turbine' || m.kind === 'battery' ? 'ok' : m.kind === 'tap' ? 'mid' : null);
      else if (layer === 'spill') { if (home) tint(f & ROOM_HEAT ? 'bad' : f & ROOM_NOISE ? 'mid' : f & (ROOM_GLOW | ROOM_LEAK) ? 'cool' : null); else if (m.kind === 'bathhouse' && f & ROOM_HEAT) tint('ok'); }
      else if (layer === 'trust') { if (home) tint(mood >= 70 ? 'ok' : mood >= 40 ? 'mid' : 'bad'); }
      else if (layer === 'goods') tint(level < 45 ? 'bad' : level < 70 ? 'mid' : m.kind === 'fabricator' || m.kind === 'stall' ? 'ok' : null);
      else if (layer === 'flow' && f & ROOM_CUT_OFF) tint('bad');
      const sign = f & ROOM_CUT_OFF ? 'cut' : f & ROOM_DARK && (m.floor > 0 || !snap.hud.water.high) ? 'dark' : f & ROOM_LEAK && level < 45 ? 'leak' : null;
      if (sign) this.marks.put(x + m.width * BAY / 2 - 6, y + 8, P[sign]);
    });
    if (layer === 'flow') s.lines.forEach((l, i) => { const p = s.spines.find((q) => q.id === l.spine), wait = snap.hud.lines[i]?.waitSec ?? 0; if (p) this.fill({ low: l.low, high: l.high, x: p.bay, width: 1 }, P[wait < 8 ? 'ok' : wait < 16 ? 'mid' : 'bad']); });
  }
  /** Moth on its rounds, above the roof. */
  private drone(): { x: number; y: number } { const { t } = this; return { x: this.midX + Math.sin(t * .13) * 210, y: this.roofY - 62 + Math.sin(t * 1.1) * 10 }; }

  private corners(x: number, y: number, w: number, h: number): void { const m = this.marks; m.put(x - 1, y - 1, P.markTL); m.put(x + w - 4, y - 1, P.markTR); m.put(x - 1, y + h - 4, P.markBL); m.put(x + w - 4, y + h - 4, P.markBR); }
  private mark(sel: Selection): void {
    const b = this.boundsOf(sel); if (!b) return;
    if (sel.type !== 'agent') { this.corners(...b); return; }
    this.marks.put(b[0] + 5, b[1] - 6 + (this.calm ? 0 : Math.sin(this.t * 5) > 0 ? 1 : 0), P.arrow);
    const path = this.snapshot?.route ?? [];
    for (let i = 1; i < path.length; i++) {
      const at = ([bay, floor]: [number, number]) => [bayX(bay), feetY(floor) - 9], [x0, y0] = at(path[i - 1]), [x1, y1] = at(path[i]), n = Math.min(400, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 7));
      for (let k = 1; k <= n; k++) this.marks.put(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, P.dot, 0, this.calm || (k - Math.floor(this.t * 9)) % 4 ? .55 : 1);
    }
  }
  private ghost(g: Footprint & { ok: boolean }): void {
    this.fill(g, g.ok ? P.ok : P.bad); this.corners(bayX(g.x), feetY(g.high + 1), g.width * BAY, (g.high - g.low + 1) * DECK);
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
      this.cabLight.clip = [c.x - 30, c.y - CAB_H, c.x + 51, c.y + 4]; put(this.cabLight, c.open ? .7 : .5, c.x + 10, c.y - 34); }
    for (const b of this.boats()) put(this.boatLight, 1, b.left ? b.x + 3 : b.x + b.w - 3, b.y + b.lampY);
    const d = this.drone(); put(this.droneLight, .8, d.x, d.y + 8);
    field.end(); this.stats.lights = field.n;
  }
}
