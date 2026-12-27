import { Gfx } from './gfx.js';
import { paintSet, paintFront, paintSkyline, lights, rooms, steam, W, H, ROOF, TOWER, SHAFT, WHEEL, SEA, FLOOD, VACANT, BACKUP, ROOMS } from './set.js';
import { INTERIOR, SIGN, ADVERT, RAY, ARC, BEACON } from './paint.js';
import { TITLE } from './title.js';
import { paintPeople, paintProps, PROPS as P } from './cast.js';
import { Crowd } from './crowd.js';

const $ = id => document.getElementById(id), calmQuery = matchMedia('(prefers-reduced-motion: reduce)');
document.title = $('title').textContent = `${TITLE} look test`;
// amb: light on outside walls. a, b: sky, high and low. haze: smog colour. sun: how much a break in the Lid lets through.
const TIMES = {
  dawn: { amb: [.60, .62, .66], a: [.17, .20, .24], b: [.58, .46, .34], haze: [.50, .43, .36], stars: 0, sun: .8 },
  day: { amb: [.74, .72, .68], a: [.30, .30, .28], b: [.66, .54, .38], haze: [.62, .53, .40], stars: 0, sun: 1 },
  dusk: { amb: [.56, .47, .48], a: [.15, .11, .15], b: [.66, .34, .18], haze: [.54, .34, .24], stars: .25, sun: .7 },
  night: { amb: [.36, .42, .55], a: [.03, .05, .09], b: [.26, .19, .14], haze: [.27, .23, .22], stars: .8, sun: 0 } };
// drop: colour of falling water. In the Sump rain arrives as brown drips; heavier rain belongs to the band above.
const SKIES = {
  smog: { rain: .05, wet: .55, fog: .85, wind: .02, dim: .95, lid: 1, sun: 0, drop: [1.7, 1.15, .7] },
  rain: { rain: .62, wet: 1, fog: .55, wind: .13, dim: .92, lid: .8, sun: 0, drop: [1, 1.04, 1.08] },
  storm: { rain: 1, wet: 1, fog: .7, wind: .34, dim: .74, lid: .9, sun: 0, drop: [.95, 1.25, .6] },
  sun: { rain: 0, wet: .45, fog: .3, wind: .04, dim: 1.12, lid: .95, sun: 1, drop: [1, 1, 1] } }, FIELDS = ['rain', 'wet', 'fog', 'wind', 'dim', 'lid', 'sun'];
const S = window.look = { weather: 'rain', time: 'night', people: 200, high: true, calm: calmQuery.matches, cut: false, high_water: false, off: new Set(), zoom: 0, t: 0 };

const canvas = $('view'); let gfx;
try { gfx = new Gfx(canvas); } catch (e) { $('fail').hidden = false; throw e; }
const set = paintSet(), front = paintFront();
const sky = [0, 1, 2].map(i => gfx.sheet(paintSkyline(i), 1, [.12, .24, .42][i]));
const propArt = paintProps(), far = gfx.sheet(propArt, 24, .3);
const place = [gfx.sheet(set)], inBack = gfx.sheet(propArt, 8), peopleArt = paintPeople();
const inside = gfx.sheet(peopleArt, 1400, 1, INTERIOR), over = gfx.sheet(propArt, 200), fore = gfx.sheet(front), street = gfx.sheet(peopleArt, 700), road = gfx.sheet(propArt, 12);
for (const [s, a] of [[place[0], set], [fore, front]]) { s.begin(); s.put(0, 0, [0, 0, a.w, a.h]); s.end(); }
sky.forEach((s, i) => { s.begin(); s.put(-60, [-20, 40, 95][i], [0, 0, 1300, 440]); s.end(); });
const field = gfx.lampField(320); gfx.weather(steam, { y: ROOF, x0: TOWER.x0, x1: TOWER.x1 });
const crowd = new Crowd(S.people), U = gfx.u, power = U.uPower.value, now = { ...SKIES.rain, drop: [...SKIES.rain.drop], sea: SEA, k: null };
const carLight = { x: 0, y: 0, z: 16, r: 66, c: '#ffd9a0', seg: [3, 0], clip: [0, 0, 0, 0], ext: 0 };
const moving = (c, r, z = 16) => ({ x: 0, y: 0, z, r, c, seg: [0, 0], clip: [-999, -999, 9999, 9999], ext: 1 });
const L = { bow: moving('#ffd898', 84), strip: moving('#4ce8d0', 60), ray: moving('#50f0e0', 120, 26), drone: moving('#80ffe0', 40) };
let cam = { x: 0, y: 0 }, view = { w: 0, h: 0 }, flash = 0, wheel_ = 0, nextBolt = 5, home = true;

function resize() {
  const d = Math.min(devicePixelRatio || 1, 3), pw = Math.max(2, Math.round(innerWidth * d)), ph = Math.max(2, Math.round(canvas.clientHeight * d));
  const near = Math.floor(ph / 330), fit = Math.max(1, Math.min(near < 3 ? near : Math.max(2, Math.floor(ph / 440)), Math.floor(Math.max(pw / 420, ph / 540)))), scale = Math.max(1, fit + S.zoom); S.scale = scale;
  gfx.size(pw, ph, scale); const w = Math.ceil(pw / scale), h = Math.ceil(ph / scale);
  if (home) { cam.x = 560 - w / 2; cam.y = 512 - h; } else { cam.x += (view.w - w) / 2; cam.y += (view.h - h) / 2; } view = { w, h }; clamp();
}
function clamp() { cam.x = view.w > W ? (W - view.w) / 2 : Math.min(W - view.w, Math.max(0, cam.x)); cam.y = Math.min(H - view.h, Math.max(view.h > H + 40 ? H - view.h : -40, cam.y)); }

const ease = (a, b, k) => a + (b - a) * k;
function update(dt) {
  S.t += dt; const t = S.t, q = SKIES[S.weather], T = TIMES[S.time], k = now.k ? 1 - Math.exp(-dt * 1.8) : 1;
  for (const n of FIELDS) now[n] = ease(now[n], q[n], k); for (let i = 0; i < 3; i++) now.drop[i] = ease(now.drop[i], q.drop[i], k); now.sea = ease(now.sea, S.high_water ? FLOOD : SEA, now.k ? 1 - Math.exp(-dt * .9) : 1);
  now.k ||= { amb: [...T.amb], a: [...T.a], b: [...T.b], haze: [...T.haze], stars: T.stars, sun: T.sun };
  for (const n of ['amb', 'a', 'b', 'haze']) for (let i = 0; i < 3; i++) now.k[n][i] = ease(now.k[n][i], T[n][i], k); now.k.stars = ease(now.k.stars, T.stars, k); now.k.sun = ease(now.k.sun, T.sun, k);
  const m = now.dim, sun = now.sun * now.k.sun, blue = (c, o, g) => c.map((v, i) => ease(v, o[i], sun * g) * m); U.uAmb.value.setRGB(...blue(now.k.amb, [.90, .88, .82], .8)); U.uSkyA.value.setRGB(...blue(now.k.a, [.20, .48, .80], .95)); U.uSkyB.value.setRGB(...blue(now.k.b, [.86, .84, .70], .75)); U.uHaze.value.setRGB(...now.k.haze.map(v => v * m));
  U.uStars.value = now.k.stars * (1 - now.lid); U.uLid.value = now.lid; U.uSun.value = sun; U.uSea.value = now.sea + (S.calm ? 0 : Math.sin(t * .7) * .8); U.uDrop.value.setRGB(...now.drop); U.uRain.value = now.rain; U.uWet.value = now.wet; U.uFog.value = now.fog; U.uWind.value = now.wind; U.uTime.value = t;
  gfx.rain.geometry.instanceCount = now.rain * (S.high ? 2200 : 1000) | 0; gfx.splash.geometry.instanceCount = now.rain * (S.high ? 520 : 220) | 0;
  for (let g = 1; g <= ADVERT; g++) { let on = g <= ROOMS && (S.off.has(g) || g === VACANT && !S.letVacant) ? 0 : 1; if (S.cut && !BACKUP.includes(g)) on = 0; power[g] = ease(power[g], on, Math.min(1, dt * 9)); }
  if (!S.calm) { const f = Math.sin(t * 31) * Math.sin(t * 7.3) * Math.sin(t * 1.7); power[SIGN + 4] *= f > .42 ? .35 : 1; }
  power[RAY] = S.cut ? .55 : .9 + .1 * Math.sin(t * 2); power[ARC] = S.cut ? 0 : S.calm ? .3 : Math.sin(t * .9) > .1 ? .45 + .55 * Math.abs(Math.sin(t * 47)) : 0; power[BEACON] = S.calm ? .5 : Math.max(0, Math.sin(t * 2.2));
  nextBolt -= dt; if (S.weather === 'storm' && !S.calm && nextBolt < 0) { flash = 1; nextBolt = 5 + Math.random() * 8; } flash = Math.max(0, flash - dt * 2.4); U.uFlash.value = flash * flash * .55;

  crowd.step(dt);
  far.begin(); for (let i = 0; i < 9; i++) { const d = i & 1 ? 1 : -1, x = ((i * 217 + t * d * (22 + i * 4)) % 1300 + 1300) % 1300 - 80; far.put(x, 60 + i * 31 % 190 + Math.sin(t * .7 + i) * 2, P.flyer, d < 0 ? 1 : 0); }
  const tx = (t * 58) % 1900 - 350; for (let i = 0; i < 4; i++) far.put(tx + i * 66, 292, P.tram); far.end();
  inBack.begin(); for (const c of crowd.cars) inBack.put(c.x, c.y - 40, P.carBack);
  const spin = S.high_water ? 1.9 : .8; wheel_ = (wheel_ + dt * spin * 5) % 4; inBack.put(WHEEL.x - 20, WHEEL.y - 20, P['wheel' + (wheel_ | 0)]); inBack.end();
  over.begin(); inside.begin(); street.begin(); road.begin(); crowd.draw(inside, street, over, P, now.rain, t);
  for (const c of crowd.cars) over.put(c.x, c.y - 40, P.carFront);
  const rx = 640 + Math.sin(t * .11) * 190, ry = 40 + Math.sin(t * .5) * 9; over.put(rx - 42, ry, P['ray' + (t * 5 % 6 | 0)], Math.cos(t * .11) < 0 ? 1 : 0, power[RAY]);
  const dx = 180 + (t * 26) % 780, dy = 236 + Math.sin(t * 1.1) * 14, front = dx < 300 || dx > 846; if (front) over.put(dx - 7, dy, P.drone);
  // Boats: [sprite, x, y, facing left, width, lamp height]
  const up = (SEA - now.sea) * .55, bob = i => Math.sin(t * 1.1 + i * 2) * 1.4, boats = [[P.skiff, 232, 450 - up * 1.7 + bob(2), 0, 64, 19, 0], [P.barge, ((t * 17 + 900) % 1500) - 200, 462 - up + bob(0), 0, 110, 25, 1], [P.skiff, 1260 - ((t * 26 + 560) % 1500), 488 - up * .7 + bob(1), 1, 64, 19, 1]];
  for (const [spr, x, y, f, w, , go] of boats) { if (go) road.put(f ? x + w - 6 : x - 32, y + spr[3] - 9, P.wake, f ? 0 : 1); road.put(x, y, spr, f); }
  inside.end(); over.end(); street.end(); road.end();

  field.begin(); for (const l of lights) { if (!S.high && l.k < .5) continue; field.put(l, l.k * (l.group ? power[l.group] : 1)); }
  for (const c of crowd.cars) field.put({ ...carLight, clip: [SHAFT.x - 40, c.y - 40, SHAFT.x + SHAFT.w + 40, c.y + 4] }, 1, c.x + 10, c.y - 34);
  field.put(L.ray, .7 * power[RAY], rx, ry + 20); if (front) field.put(L.drone, .8, dx, dy + 8);
  for (const [spr, x, y, f, w, ly] of boats) { field.put(L.bow, 1, f ? x + 3 : x + w - 3, y + ly); if (spr === P.barge) field.put(L.strip, .8, x + 54, y + 34); }
  field.end(); U.uCam.value.set(Math.round(cam.x), Math.round(cam.y));
}
S.frame = dt => { update(dt); gfx.render(); }; S.gfx = gfx; S.cam = cam; S.resize = resize; S.crowd = crowd;

// Controls
const say = () => { $('note').textContent = S.cut ? 'Power cut: only the tide turbine and battery vault still hold charge.' : S.off.size ? `${S.off.size} ${S.off.size > 1 ? 'modules are' : 'module is'} dark. Select again to restore power.` : S.high_water ? 'High water: deck 1 is flooded and the turbine runs faster.' : 'Select a module to switch its power. Drag to look around.'; };
document.querySelectorAll('[data-set]').forEach(b => b.onclick = () => { const k = b.dataset.set, v = b.value; S[k] = k === 'people' ? +v : v; if (k === 'people') crowd.set(S.people); if (v === 'sun' && S.time === 'night') document.querySelector('[value=day]').click(); document.querySelectorAll(`[data-set=${k}]`).forEach(o => o.setAttribute('aria-pressed', o === b)); });
const toggle = (id, fn, on) => { $(id).setAttribute('aria-pressed', on); $(id).onclick = () => { const v = $(id).getAttribute('aria-pressed') !== 'true'; $(id).setAttribute('aria-pressed', v); fn(v); say(); }; };
toggle('flood', v => S.high_water = v, false); toggle('cut', v => S.cut = v, false); toggle('calm', v => { S.calm = v; flash = 0; }, S.calm); toggle('high', v => S.high = v, true);
const zoom = d => { S.zoom += S.scale + d < 1 || S.scale + d > 9 ? 0 : d; home = false; resize(); }; $('in').onclick = () => zoom(1); $('out').onclick = () => zoom(-1);
$('hide').onclick = () => { const h = document.body.classList.toggle('bare'); $('hide').textContent = h ? 'Show controls' : 'Hide controls'; $('hide').setAttribute('aria-expanded', !h); resize(); };
let drag = null; canvas.onpointerdown = e => { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, far: 0 }; canvas.setPointerCapture(e.pointerId); };
canvas.onpointermove = e => { if (!drag) return; const k = view.w / innerWidth, dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far = Math.max(drag.far, Math.hypot(dx, dy)); if (drag.far > 5) { home = false; cam.x = drag.cx - dx * k; cam.y = drag.cy - dy * k; clamp(); } };
canvas.onpointercancel = () => drag = null;
canvas.onpointerup = e => { if (drag && drag.far <= 5) { const x = cam.x + e.clientX / innerWidth * view.w, y = cam.y + e.clientY / canvas.clientHeight * view.h, r = rooms.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.b); if (r) { let on; if (r.group === VACANT) on = S.letVacant = !S.letVacant; else { on = S.off.has(r.group); on ? S.off.delete(r.group) : S.off.add(r.group); } say(); if (!S.cut) $('note').textContent = `${r.name}: power ${on ? 'on' : 'off'}.`; } } drag = null; };
let wheel = 0; canvas.addEventListener('wheel', e => { e.preventDefault(); wheel += e.deltaY; if (Math.abs(wheel) > 60) { zoom(wheel < 0 ? 1 : -1); wheel = 0; } }, { passive: false });
addEventListener('keydown', e => { const d = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key]; if (d && !e.target.closest('button')) { e.preventDefault(); home = false; cam.x += d[0]; cam.y += d[1]; clamp(); } });
new ResizeObserver(resize).observe(canvas); resize(); say(); $('load').remove();

let last = 0, frames = 0, busy = 0, since = 0;
function loop(ms) { requestAnimationFrame(loop); const dt = Math.min(.05, (ms - last) / 1000 || 0); last = ms; const a = performance.now(); S.frame(dt); busy += performance.now() - a; frames++;
  if (ms - since > 1000) { $('fps').textContent = `${Math.round(frames * 1000 / (ms - since))} frames a second`; $('cost').textContent = `${crowd.p.length} people, ${field.n} lights, ${view.w}×${view.h} pixels at ${S.scale}×`; S.fps = frames * 1000 / (ms - since); S.cpu = busy / frames; frames = busy = 0; since = ms; } }
if (!location.hash.includes('still')) requestAnimationFrame(loop);
