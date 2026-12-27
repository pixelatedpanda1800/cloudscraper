import { FLOORS, PLOT_BAYS } from './constants';
import { isDeck, lineX } from './tower';
import type { Line, SimState } from './types';

/** Which ways lead where. Rebuilt whenever something is built or a line
 *  changes, and derived only from the structure, so it is never saved.
 *  A node is a stretch of deck you can walk without a gap. */

export interface Leg { via: 'line' | 'ramp'; id: number; x: number; from: number; to: number; toFloor: number; cost: number }
export interface Network {
  layout: number;
  node: Int16Array; // node of each bay, -1 = no deck
  count: number;
  legs: Leg[][]; // by node
  people: Float64Array; // least cost from node a to node b, ignoring queues
  crates: Float64Array;
}
const NODE = (floor: number, bay: number): number => floor * PLOT_BAYS + bay;
const cache = new WeakMap<SimState, Network>();

export const carriesPeople = (l: Line): boolean => l.behaviour !== 'freight';

export function network(s: SimState): Network {
  const old = cache.get(s);
  if (old && old.layout === s.layout) return old;
  const node = new Int16Array(FLOORS * PLOT_BAYS).fill(-1);
  let count = 0;
  for (let f = 0; f < FLOORS; f++) for (let b = 0; b < PLOT_BAYS; b++) if (isDeck(s, f, b)) node[NODE(f, b)] = b > 0 && node[NODE(f, b - 1)] >= 0 ? node[NODE(f, b - 1)] : count++;
  const legs: Leg[][] = Array.from({ length: count }, () => []);
  const t = s.tuning;
  const add = (from: number, to: number, leg: Omit<Leg, 'from' | 'to'>) => { if (from >= 0 && to >= 0) legs[from].push({ ...leg, from, to }); };
  for (const r of s.ramps) {
    const a = node[NODE(r.floor, r.x)], b = node[NODE(r.floor + 1, r.x)], x = r.x + 0.5;
    add(a, b, { via: 'ramp', id: r.id, x, toFloor: r.floor + 1, cost: t.rampTicks });
    add(b, a, { via: 'ramp', id: r.id, x, toFloor: r.floor, cost: t.rampTicks });
  }
  for (const l of s.lines) {
    const x = lineX(s, l), bay = Math.floor(x), wait = 60 + ((l.high - l.low) * 6) / l.cabs.length;
    for (const a of l.stops) for (const b of l.stops) if (a !== b) add(node[NODE(a, bay)], node[NODE(b, bay)], { via: 'line', id: l.id, x, toFloor: b, cost: wait + Math.abs(a - b) / t.cabSpeed });
  }
  const freight = new Set(s.lines.filter((l) => !carriesPeople(l)).map((l) => l.id));
  const net: Network = {
    layout: s.layout, node, count, legs,
    people: shortest(count, legs, (l) => l.via === 'ramp' || !freight.has(l.id)),
    crates: shortest(count, legs, (l) => l.via === 'line'),
  };
  cache.set(s, net);
  return net;
}

function shortest(n: number, legs: Leg[][], use: (l: Leg) => boolean): Float64Array {
  const d = new Float64Array(n * n).fill(Infinity);
  for (let i = 0; i < n; i++) {
    d[i * n + i] = 0;
    for (const l of legs[i]) if (use(l)) d[i * n + l.to] = Math.min(d[i * n + l.to], l.cost + 80); // each change costs a walk
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    const a = d[i * n + k];
    if (a < Infinity) for (let j = 0; j < n; j++) if (a + d[k * n + j] < d[i * n + j]) d[i * n + j] = a + d[k * n + j];
  }
  return d;
}

export const nodeAt = (s: SimState, floor: number, x: number): number => {
  const b = Math.max(0, Math.min(PLOT_BAYS - 1, Math.floor(x)));
  return network(s).node[NODE(floor, b)];
};
/** Cost of getting from one place to another, Infinity when there is no way. */
export function distance(s: SimState, crate: boolean, f0: number, x0: number, f1: number, x1: number): number {
  const net = network(s), a = nodeAt(s, f0, x0), b = nodeAt(s, f1, x1);
  return a < 0 || b < 0 ? Infinity : (crate ? net.crates : net.people)[a * net.count + b];
}
export const reachable = (s: SimState, floor: number, x: number): boolean => distance(s, false, 0, 0, floor, x) < Infinity;

/** The best next leg toward a place. Every leg taken ends strictly nearer, so
 *  a journey always finishes. Queues are counted, so people spread out. */
export function nextLeg(s: SimState, crate: boolean, floor: number, x: number, dest: number, tx: number): Leg | null {
  const net = network(s), here = nodeAt(s, floor, x), goal = nodeAt(s, dest, tx);
  if (here < 0 || goal < 0) return null;
  const far = crate ? net.crates : net.people, left = far[here * net.count + goal], t = s.tuning;
  if (left === Infinity) return null;
  let best: Leg | null = null, least = Infinity;
  for (const leg of net.legs[here]) {
    const rest = far[leg.to * net.count + goal];
    if (rest >= left) continue;
    let cost = leg.cost + rest + Math.abs(leg.x - x) / t.walkSpeed;
    if (leg.via === 'line') {
      const l = s.lines.find((q) => q.id === leg.id)!;
      if (l.behaviour === 'freight' ? !crate : false) continue;
      if (crate && l.behaviour !== 'freight') cost += 200; // trolleys leave the passenger lines free if they can
      const q = leg.toFloor > floor ? l.up[floor] : l.down[floor];
      cost += (q.length * 60) / l.cabs.length;
    } else if (crate) continue;
    if (cost < least) { least = cost; best = leg; }
  }
  return best;
}
