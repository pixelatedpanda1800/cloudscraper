import { report } from './tower';
import type { DayRecord, SimState } from './types';

/** Charter 1, Under the Lid (GDD §6): power of your own, journeys that flow,
 *  and two communities that trust you. Any order, and a passed test stays passed.
 *  Power and flow are judged only on a day busy enough to mean something. */

export const POWER = 0, FLOW = 1, TRUST = 2;

export const ownShare = (r: DayRecord): number => (r.own + r.bought > 0 ? r.own / (r.own + r.bought) : 0);
export const goodShare = (r: DayRecord): number => (r.trips > 0 ? r.good / r.trips : 0);

/** Called at dawn with yesterday in the books. */
export function dawnCharter(s: SimState): void {
  const c = s.charter, r = s.history[s.history.length - 1], t = s.tuning;
  if (!r || c.stage !== 'building') return;
  const clean = [
    r.own + r.bought >= t.testCharge && ownShare(r) >= t.ownShare && r.dark === 0,
    r.trips >= t.testTrips && goodShare(r) >= t.flowShare,
    s.trust.every((v) => v >= t.trustNeeded),
  ];
  clean.forEach((ok, i) => {
    if (c.passed[i]) return;
    c.streak[i] = ok ? c.streak[i] + 1 : 0;
    if (c.streak[i] >= (i === TRUST ? 1 : t.testDays)) { c.passed[i] = true; report(s, 'test', i); }
  });
}
export const canSign = (s: SimState): boolean => s.charter.stage === 'building' && s.charter.passed.every(Boolean);
export const crownReady = (s: SimState): boolean => s.modules.some((m) => m.kind === 'crown' && m.parts >= s.tuning.crownParts);
