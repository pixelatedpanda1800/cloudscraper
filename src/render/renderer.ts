import { LOT_WIDTH, STAIR_WIDTH } from '../sim/constants';
import { clockOf } from '../sim/clock';
import type { FacilityKind, SimState } from '../sim/types';

const FACILITY_FILL: Record<FacilityKind, string> = {
  lobby: '#2a3040',
  office: '#1e2733',
  condo: '#22331f', // greenish — residential
  fastfood: '#3a2a1c', // warm — commercial/noisy
  hotel: '#2c2438', // purple — hospitality
  housekeeping: '#25313a', // teal-gray — service
  security: '#39232a', // maroon — service
};

/** M1 pixel-art renderer: Canvas2D cross-section with a small per-kind facade
 *  pass (windows, doors, awnings) over the M0 debug layout. All hit-testing
 *  below stays geometry-only and untouched — art changes what's drawn, not
 *  where things are. Stress palette matches the GDD: content → irritated
 *  (pink) → angry (red). */

const FLOOR_H = 24;
const SCALE_X = 4.2;
const MARGIN = 20;

/** Selection state consumed by render(); owned by the UI layer. */
export interface Selection {
  agentId: number | null;
  shaftId: number | null;
  facilityId: number | null;
}

/** Canvas-pixel → sim coordinate helpers for hit-testing. */
export function pickAgent(state: SimState, canvasH: number, px: number, py: number): number | null {
  const floorY = (f: number) => canvasH - MARGIN - (f + 1) * FLOOR_H;
  let best: number | null = null;
  let bestD = 8; // px tolerance
  for (const a of state.agents) {
    if (a.activity === 'offsite' || a.activity === 'riding') continue;
    const ax = MARGIN + a.x * SCALE_X;
    const ay = floorY(a.floor) + FLOOR_H - 5;
    const d = Math.abs(ax - px) + Math.abs(ay - py);
    if (d < bestD) {
      bestD = d;
      best = a.id;
    }
  }
  return best;
}

export function pickShaft(state: SimState, px: number): number | null {
  for (const shaft of state.shafts) {
    const x = MARGIN + shaft.x * SCALE_X - 2;
    if (px >= x - 16 && px <= x + 5 * SCALE_X * 0.6 + 4) return shaft.id;
  }
  return null;
}

/** Canvas pixel → tile x (fractional; callers round/clamp as needed). */
export function canvasToTileX(px: number): number {
  return (px - MARGIN) / SCALE_X;
}

/** Canvas pixel → floor number (may be out of range; sim validates). */
export function canvasToFloor(canvasH: number, py: number): number {
  return Math.floor((canvasH - MARGIN - py) / FLOOR_H);
}

export function pickFacility(state: SimState, canvasH: number, px: number, py: number): number | null {
  const floor = canvasToFloor(canvasH, py);
  const tile = canvasToTileX(px);
  for (const f of state.facilities) {
    if (f.kind === 'lobby') continue;
    if (f.floor === floor && tile >= f.x && tile < f.x + f.width) return f.id;
  }
  return null;
}

export function pickStair(state: SimState, canvasH: number, px: number, py: number): number | null {
  const floor = canvasToFloor(canvasH, py);
  const tile = canvasToTileX(px);
  for (const st of state.stairs) {
    if (
      (floor === st.floorLow || floor === st.floorLow + 1) &&
      tile >= st.x &&
      tile < st.x + STAIR_WIDTH
    )
      return st.id;
  }
  return null;
}

function stressColor(stress: number): string {
  if (stress < 34) return '#8fd18f';
  if (stress < 67) return '#e88bc4';
  return '#ff4040';
}

export function sizeCanvas(canvas: HTMLCanvasElement, state: SimState): void {
  canvas.width = LOT_WIDTH * SCALE_X + MARGIN * 2;
  canvas.height = state.floors * FLOOR_H + MARGIN * 2;
}

/** A row of small lit windows, centered in [x0, x0+w). Shared facade piece
 *  for office/condo/fastfood/hotel — only the colors and row count differ. */
function drawWindowRow(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  w: number,
  glass: string,
  frame: string,
): void {
  const winW = 5;
  const winH = 5;
  const gap = 3;
  const cols = Math.max(1, Math.min(6, Math.floor((w - 4 + gap) / (winW + gap))));
  const used = cols * winW + (cols - 1) * gap;
  const startX = x0 + (w - used) / 2;
  for (let c = 0; c < cols; c++) {
    const wx = startX + c * (winW + gap);
    ctx.fillStyle = frame;
    ctx.fillRect(wx - 1, y0 - 1, winW + 2, winH + 2);
    ctx.fillStyle = glass;
    ctx.fillRect(wx, y0, winW, winH);
  }
}

/** Small muted kind-initial badge, top-right of the unit — keeps the debug
 *  identification/QA value of the old big letter without fighting the
 *  facade art for visual weight. */
function drawKindBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  letter: string,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.font = '7px ui-monospace';
  ctx.fillText(letter, x + w - 8, y + 8);
}

function drawFacade(ctx: CanvasRenderingContext2D, fac: SimState['facilities'][number], x: number, y: number): void {
  const w = fac.width * SCALE_X;
  const top = y + 2;
  const h = FLOOR_H - 3;

  switch (fac.kind) {
    case 'lobby': {
      // Checkerboard floor tile + a couple of potted plants — the one facade
      // that spans the full lot width.
      const tile = 10;
      for (let i = 0, tx = x; tx < x + w; tx += tile, i++) {
        ctx.fillStyle = i % 2 === 0 ? '#323a4d' : '#2a3040';
        ctx.fillRect(tx, top, Math.min(tile, x + w - tx), h);
      }
      for (let tx = x + 20; tx < x + w - 20; tx += 160) {
        ctx.fillStyle = '#3a6a3f';
        ctx.fillRect(tx, top + h - 8, 5, 6);
        ctx.fillStyle = '#5a8a5f';
        ctx.fillRect(tx + 1, top + h - 10, 3, 3);
      }
      break;
    }
    case 'office': {
      drawWindowRow(ctx, x, top + 3, w, fac.vacant ? '#3a4250' : '#7fb0d9', '#12161e');
      ctx.fillStyle = '#12161e';
      ctx.fillRect(x + w / 2 - 3, top + h - 7, 6, 7);
      break;
    }
    case 'condo': {
      const glass = fac.vacant ? '#3a4250' : '#e8c86a';
      drawWindowRow(ctx, x, top + 3, w, glass, '#182018');
      // curtain accent strip beneath the window
      ctx.fillStyle = '#c9803f';
      ctx.fillRect(x + w / 2 - 8, top + 9, 16, 1);
      ctx.fillStyle = '#3a6a3f';
      ctx.fillRect(x + 3, top + h - 5, 4, 4);
      break;
    }
    case 'fastfood': {
      // Striped awning along the top, counter line beneath, steam wisps.
      const stripeW = 6;
      for (let sx = x, i = 0; sx < x + w; sx += stripeW, i++) {
        ctx.fillStyle = i % 2 === 0 ? '#c9542f' : '#e8ddc9';
        ctx.fillRect(sx, top, Math.min(stripeW, x + w - sx), 4);
      }
      ctx.fillStyle = '#12161e';
      ctx.fillRect(x + 3, top + h - 6, w - 6, 3);
      if (!fac.vacant) {
        ctx.fillStyle = '#ddd7c9';
        ctx.fillRect(x + w * 0.3, top + 7, 2, 3);
        ctx.fillRect(x + w * 0.6, top + 6, 2, 4);
      }
      break;
    }
    case 'hotel': {
      const clean = !fac.dirty && !fac.vacant;
      drawWindowRow(ctx, x, top + 3, w, clean ? '#e8c86a' : '#3a4250', '#141020');
      if (fac.dirty) {
        ctx.fillStyle = '#c9803f';
        ctx.fillRect(x + 1, top + 1, 3, 2); // dirty-room hazard tick
      }
      break;
    }
    case 'housekeeping':
    case 'security': {
      const accent = fac.kind === 'housekeeping' ? '#4a7055' : '#7a3a45';
      ctx.fillStyle = accent;
      ctx.fillRect(x + 4, top + 3, w - 8, 3); // signage stripe
      ctx.fillStyle = '#12161e';
      for (let dx = 8; dx < w - 6; dx += 14) ctx.fillRect(x + dx, top + h - 7, 5, 7); // doors
      break;
    }
  }

  if (fac.vacant && fac.kind !== 'lobby') {
    ctx.fillStyle = 'rgba(10,12,16,0.45)';
    ctx.fillRect(x, top, w, h);
  }
  if (fac.noise > 0 && !fac.vacant) {
    ctx.fillStyle = '#e8853f';
    ctx.fillRect(x + 1, top + 1, 3, 3);
  }
}

/** Tiny two-tone humanoid: head + torso, colored by stress. `bob` nudges the
 *  sprite up 1px on alternating ticks while walking — cheap motion cue at
 *  this scale, cheaper than real limb animation. */
function drawPerson(ctx: CanvasRenderingContext2D, x: number, feetY: number, color: string, bob: number): void {
  const w = 3;
  const bodyH = 4;
  const headH = 2;
  const bodyY = feetY - bodyH - bob;
  ctx.fillStyle = color;
  ctx.fillRect(x, bodyY, w, bodyH);
  ctx.fillStyle = '#e8c9a8';
  ctx.fillRect(x, bodyY - headH, w, headH);
}

export function render(
  ctx: CanvasRenderingContext2D,
  state: SimState,
  sel: Selection = { agentId: null, shaftId: null, facilityId: null },
): void {
  const H = ctx.canvas.height;
  ctx.clearRect(0, 0, ctx.canvas.width, H);

  const floorY = (f: number) => H - MARGIN - (f + 1) * FLOOR_H;
  const tx = (x: number) => MARGIN + x * SCALE_X;

  // Floors + facilities
  for (const fac of state.facilities) {
    const y = floorY(fac.floor);
    ctx.fillStyle = FACILITY_FILL[fac.kind];
    ctx.fillRect(tx(fac.x), y + 2, fac.width * SCALE_X, FLOOR_H - 3);
    drawFacade(ctx, fac, tx(fac.x), y);
    ctx.strokeStyle = fac.id === sel.facilityId ? '#e8c860' : '#39445a';
    ctx.strokeRect(tx(fac.x) + 0.5, y + 2.5, fac.width * SCALE_X - 1, FLOOR_H - 4);
    if (fac.kind !== 'lobby') {
      const letter = fac.kind === 'hotel' && fac.dirty ? 'h' : fac.kind[0].toUpperCase();
      drawKindBadge(ctx, tx(fac.x), y, fac.width * SCALE_X, letter, fac.vacant ? '#4a5568' : '#8fa3c8');
    }
  }

  // Floor lines
  ctx.strokeStyle = '#222835';
  for (let f = 0; f < state.floors; f++) {
    const y = floorY(f) + FLOOR_H - 0.5;
    ctx.beginPath();
    ctx.moveTo(tx(0), y);
    ctx.lineTo(tx(LOT_WIDTH), y);
    ctx.stroke();
  }

  // Stairs: a blocky ascending staircase spanning the two connected floors.
  for (const st of state.stairs) {
    const steps = 4;
    const x0 = tx(st.x);
    const x1 = tx(st.x + STAIR_WIDTH);
    const yBottom = floorY(st.floorLow) + FLOOR_H - 2;
    const yTop = floorY(st.floorLow + 1) + FLOOR_H - 2;
    const stepW = (x1 - x0) / steps;
    const stepH = (yBottom - yTop) / steps;
    ctx.fillStyle = '#4a5570';
    for (let i = 0; i < steps; i++) {
      const sx = x0 + i * stepW;
      const sy = yBottom - (i + 1) * stepH;
      ctx.fillRect(sx, sy, stepW + 1, yBottom - sy);
    }
    ctx.strokeStyle = '#8a93ab';
    ctx.beginPath();
    ctx.moveTo(x0, yBottom - stepH * steps);
    for (let i = 0; i <= steps; i++) {
      ctx.lineTo(x0 + i * stepW, yBottom - i * stepH);
    }
    ctx.stroke();
  }

  // Shafts, cars, queue counts. Standard = slate, service = green,
  // express = amber (full-height, lobby stops only).
  for (const shaft of state.shafts) {
    const x = tx(shaft.x) - 2;
    const shaftW = 5 * SCALE_X * 0.6;
    const topY = floorY(shaft.highFloor);
    const botY = floorY(shaft.lowFloor) + FLOOR_H;
    const fill = shaft.type === 'service' ? '#16241c' : shaft.type === 'express' ? '#2a2410' : '#151a24';
    const edge = shaft.type === 'service' ? '#4a7055' : shaft.type === 'express' ? '#b89020' : '#4a5570';
    const rail = shaft.type === 'service' ? '#2f4a37' : shaft.type === 'express' ? '#5a4a18' : '#2a3345';
    ctx.fillStyle = fill;
    ctx.fillRect(x, topY, shaftW, botY - topY);
    ctx.strokeStyle = shaft.id === sel.shaftId ? '#e8c860' : edge;
    ctx.strokeRect(x + 0.5, topY + 0.5, shaftW - 1, botY - topY - 1);

    // Rail ticks at each floor boundary — reads as a shaft frame, not a void.
    ctx.strokeStyle = rail;
    for (let f = shaft.lowFloor; f <= shaft.highFloor; f++) {
      const fy = floorY(f) + FLOOR_H;
      ctx.beginPath();
      ctx.moveTo(x, fy);
      ctx.lineTo(x + 3, fy);
      ctx.moveTo(x + shaftW - 3, fy);
      ctx.lineTo(x + shaftW, fy);
      ctx.stroke();
    }

    // Cars
    for (const car of shaft.cars) {
      const carY = floorY(Math.round(car.pos)) + (Math.round(car.pos) - car.pos) * FLOOR_H;
      const load = car.passengers.length;
      const bodyColor = load > 0 ? '#6ea8ff' : '#3d72d9';
      if (car.state === 'doors') {
        // Parted doors: two leaves with a dark slit between them.
        const leafW = (shaftW - 4) / 2;
        ctx.fillStyle = bodyColor;
        ctx.fillRect(x + 2, carY + 3, leafW - 1, FLOOR_H - 6);
        ctx.fillRect(x + 2 + leafW + 2, carY + 3, leafW - 1, FLOOR_H - 6);
        ctx.fillStyle = '#e8c860';
        ctx.fillRect(x + shaftW / 2 - 1, carY + 1, 2, 2); // open indicator light
      } else {
        ctx.fillStyle = bodyColor;
        ctx.fillRect(x + 2, carY + 3, shaftW - 4, FLOOR_H - 6);
        ctx.strokeStyle = '#12161e';
        ctx.beginPath();
        ctx.moveTo(x + shaftW / 2, carY + 3);
        ctx.lineTo(x + shaftW / 2, carY + FLOOR_H - 3);
        ctx.stroke();
      }
      if (load > 0) {
        ctx.fillStyle = '#0c0e12';
        ctx.font = '9px ui-monospace';
        ctx.fillText(String(load), x + 4, carY + FLOOR_H - 9);
      }
    }

    // Queue lengths per floor
    ctx.font = '9px ui-monospace';
    for (let f = shaft.lowFloor; f <= shaft.highFloor; f++) {
      const q = (shaft.queueUp[f]?.length ?? 0) + (shaft.queueDown[f]?.length ?? 0);
      if (q > 0) {
        ctx.fillStyle = q > 15 ? '#ff4040' : q > 6 ? '#e8c860' : '#7f8aa3';
        ctx.fillText(String(q), x - 14, floorY(f) + 14);
      }
    }
  }

  // Agents
  for (const a of state.agents) {
    if (a.activity === 'offsite') continue;
    if (a.activity === 'riding') continue; // shown as car load count
    const color = stressColor(a.stress);
    if (a.activity === 'climbing') {
      // Interpolate along the ramp by climb progress.
      const stair = state.stairs.find((s) => s.id === a.legViaId);
      if (stair) {
        const frac = 1 - a.climbTicksLeft / state.tuning.stairClimbTicks;
        const up = a.legFloor > a.floor;
        const t = up ? frac : 1 - frac;
        const px = tx(stair.x) + t * (STAIR_WIDTH - 1) * SCALE_X;
        const py = floorY(stair.floorLow) + FLOOR_H - 2 - t * FLOOR_H;
        drawPerson(ctx, px, py, color, 0);
      }
      continue;
    }
    const bob = a.activity === 'walking' && Math.floor(state.tick / 6) % 2 === 0 ? 1 : 0;
    const feetY = floorY(a.floor) + FLOOR_H - 2;
    drawPerson(ctx, tx(a.x), feetY, color, bob);
  }

  // Selected agent: route overlay + ring highlight (follows the car while riding)
  if (sel.agentId !== null) {
    const a = state.agents[sel.agentId];
    if (a.activity !== 'offsite') {
      // Route: current leg solid, remainder dashed — mirrors the panel's
      // "trip" line so a commute can be read off the tower directly.
      if (a.activity !== 'settled') {
        const yOf = (f: number) => floorY(f) + FLOOR_H - 5;
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx(a.x) + 1.5, yOf(a.floor));
        if (a.floor === a.destFloor) {
          ctx.lineTo(tx(a.targetX), yOf(a.floor));
          ctx.stroke();
        } else if (a.legVia !== 'none') {
          const viaX =
            a.legVia === 'shaft'
              ? state.shafts.find((s) => s.id === a.legViaId)?.x
              : state.stairs.find((s) => s.id === a.legViaId)?.x;
          if (viaX !== undefined) {
            ctx.lineTo(tx(viaX), yOf(a.floor));
            ctx.lineTo(tx(viaX), yOf(a.legFloor));
            ctx.stroke();
            if (a.legFloor !== a.destFloor || a.targetX !== viaX) {
              ctx.setLineDash([3, 4]);
              ctx.beginPath();
              ctx.moveTo(tx(viaX), yOf(a.legFloor));
              if (a.legFloor !== a.destFloor) ctx.lineTo(tx(viaX), yOf(a.destFloor));
              ctx.lineTo(tx(a.targetX), yOf(a.destFloor));
              ctx.stroke();
              ctx.setLineDash([]);
            }
          } else {
            ctx.stroke();
          }
        } else {
          ctx.stroke();
        }
      }
      const y = floorY(a.floor) + FLOOR_H - 5;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(tx(a.x) + 1.5, y, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }
}

export interface HudStats {
  clockText: string;
  inTower: number;
  queuing: number;
  riding: number;
  avgWaitSec: number;
  maxQueue: number;
  pop: number;
  star: number;
}

export function hudStats(state: SimState): HudStats {
  const c = clockOf(state.tick);
  let inTower = 0;
  let queuing = 0;
  let riding = 0;
  let pop = 0;
  for (const a of state.agents) {
    if (a.homeFacilityId >= 0) pop++;
    if (a.activity !== 'offsite') inTower++;
    if (a.activity === 'queuing') queuing++;
    if (a.activity === 'riding') riding++;
  }
  const avgWaitTicks =
    state.stats.boardedToday > 0 ? state.stats.totalWaitTicksToday / state.stats.boardedToday : 0;
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return {
    clockText: `Day ${c.day + 1} (${dayNames[c.day % 7]}) ${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`,
    inTower,
    queuing,
    riding,
    avgWaitSec: Math.round(avgWaitTicks / 20),
    maxQueue: state.stats.maxQueueToday,
    pop,
    star: state.star,
  };
}
