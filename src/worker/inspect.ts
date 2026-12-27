import { CONCOURSE_NAME, LIFT_NAMES, MODULE_NAMES, ROLE_NAMES, deck, glim } from '../names';
import { CATALOG, tracksSatisfaction } from '../sim/catalog';
import { ticksToSeconds } from '../sim/clock';
import { MAX_CARS_PER_SHAFT, TICKS_PER_HOUR, TICKS_PER_MINUTE } from '../sim/constants';
import { facilityById, shaftById, stairById, unitComplaints } from '../sim/sim';
import type { Agent, Facility, SimState } from '../sim/types';
import type { InspectorView, Selection } from './protocol';

/** Turns a selection into plain rows, links and buttons for the inspector.
 *  Every complaint links to its cause (design pillar 4). */
export function inspect(state: SimState, sel: Selection): InspectorView | null {
  switch (sel.type) {
    case 'agent': {
      const a = state.agents[sel.id];
      return a ? person(state, a) : null;
    }
    case 'facility': {
      const f = facilityById(state, sel.id);
      return f ? unit(state, f) : null;
    }
    case 'shaft':
      return lift(state, sel.id);
    case 'stair': {
      const st = stairById(state, sel.id);
      if (!st) return null;
      return {
        title: 'Ramp',
        rows: [['Joins', `${deck(st.floorLow)} and ${deck(st.floorLow + 1)}`]],
        links: [],
        buttons: [{ label: 'Remove ramp', action: { type: 'removeStair', stairId: st.id }, disabled: false }],
      };
    }
  }
}

function timeOfDay(t: number): string {
  if (t < 0) return 'Not today';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(t / TICKS_PER_HOUR) % 24)}:${two(Math.floor((t % TICKS_PER_HOUR) / TICKS_PER_MINUTE))}`;
}

const seconds = (ticks: number): string => `${Math.round(ticksToSeconds(ticks))} seconds`;
const unitName = (f: Facility): string => (f.kind === 'lobby' && f.floor > 0 ? CONCOURSE_NAME : MODULE_NAMES[f.kind]);

const DOING: Record<Agent['activity'], string> = {
  offsite: 'Out in the city',
  walking: 'Walking',
  queuing: 'Waiting for a lift',
  riding: 'In a lift',
  climbing: 'On a ramp',
  settled: 'Settled',
};

function person(state: SimState, a: Agent): InspectorView {
  const home = facilityById(state, a.homeFacilityId);
  const moving = a.activity !== 'offsite' && a.activity !== 'settled';
  const via = a.legVia === 'shaft' ? ` by lift ${a.legViaId + 1}` : a.legVia === 'stair' ? ' by ramp' : '';
  const causes = [
    ['waiting', a.stressWaitToday],
    ['noise', a.stressNoiseToday],
    ['ramps', a.stressClimbToday],
    ['no way through', a.stressStrandedToday],
  ] as const;
  const lost = causes.filter(([, v]) => v >= 0.5).map(([name, v]) => `${name} ${v.toFixed(0)}`);
  const view: InspectorView = {
    title: `${ROLE_NAMES[a.role]} ${a.id + 1}`,
    rows: [
      ['Doing', DOING[a.activity]],
      ['Going to', moving ? `${a.intent === 'leave' ? 'the city, ' : ''}${deck(a.destFloor)}${via}` : 'Staying put'],
      ['On', deck(a.floor)],
      ['Patience', `${(100 - a.stress).toFixed(0)} of 100 (lowest today ${(100 - a.peakStressToday).toFixed(0)})`],
      ['Lost today to', lost.length > 0 ? lost.join(', ') : 'Nothing much'],
      ['Belongs to', home ? `${unitName(home)}, ${deck(home.floor)}` : 'Nowhere, leaving for good'],
      ['Arrives', timeOfDay(a.arriveTick)],
      ['Leaves', timeOfDay(a.leaveTick)],
    ],
    links: [],
    buttons: [],
  };
  if (a.activity === 'queuing') view.rows.splice(1, 0, ['Waited', seconds(a.waitTicks)]);
  if (home) view.links.push({ label: `Go to their ${unitName(home).toLowerCase()}`, to: { type: 'facility', id: home.id } });
  const ride = a.shaftId >= 0 ? a.shaftId : a.legVia === 'shaft' ? a.legViaId : -1;
  if (shaftById(state, ride)) view.links.push({ label: `Go to lift ${ride + 1}`, to: { type: 'shaft', id: ride } });
  if (shaftById(state, a.worstWaitShaftId)) {
    view.links.push({
      label: `Worst wait today: ${seconds(a.worstWaitTicks)} for lift ${a.worstWaitShaftId + 1} on ${deck(a.worstWaitFloor)}`,
      to: { type: 'shaft', id: a.worstWaitShaftId },
    });
  }
  return view;
}

function unit(state: SimState, f: Facility): InspectorView {
  const def = CATALOG[f.kind];
  const people = state.agents.filter((a) => a.homeFacilityId === f.id).length;
  const view: InspectorView = { title: unitName(f), rows: [['On', deck(f.floor)]], links: [], buttons: [] };
  if (f.kind !== 'lobby') view.rows.push(['People', f.vacant ? 'Vacant' : String(people)]);
  if (def.noiseSensitive) view.rows.push(['Noise', f.noise > 0 ? 'Loud neighbours' : 'Quiet']);
  if (f.kind === 'hotel') view.rows.push(['Berth', f.dirty ? 'Needs cleaning' : 'Clean']);
  if (tracksSatisfaction(def)) {
    view.rows.push(['Satisfaction', `${f.satisfaction.toFixed(0)} of 100`]);
    const complaints = unitComplaints(state, f.id).slice(0, 3);
    if (complaints.length === 0) view.rows.push(['Complaints', 'None']);
    for (const c of complaints) {
      if (c.cause === 'elevator waits' && c.shaftId !== undefined) {
        view.links.push({
          label: `Waited about ${c.waitSec} seconds for lift ${c.shaftId + 1} on ${deck(c.floor ?? 0)}, ${c.bucket}`,
          to: { type: 'shaft', id: c.shaftId },
        });
      } else if (c.cause === 'noise' && c.emitterFacilityId !== undefined) {
        const source = facilityById(state, c.emitterFacilityId);
        view.links.push({
          label: `Kept awake by the ${source ? unitName(source).toLowerCase() : 'neighbour'} nearby`,
          to: { type: 'facility', id: c.emitterFacilityId },
        });
      } else if (c.cause === 'no route') {
        view.rows.push(['No way to get here', `People are stuck on ${deck(c.floor ?? 0)}`]);
      } else {
        view.rows.push(['Complaint', c.cause]);
      }
    }
  }
  if (f.soldFor > 0) view.rows.push(['Rehousing cost', glim(f.soldFor)]);
  if (f.kind !== 'lobby' || f.floor > 0) {
    view.buttons.push({
      label: `Remove ${unitName(f).toLowerCase()}`,
      action: { type: 'demolishFacility', facilityId: f.id },
      disabled: state.cash < f.soldFor,
    });
  }
  return view;
}

function lift(state: SimState, id: number): InspectorView | null {
  const shaft = shaftById(state, id);
  if (!shaft) return null;
  let waiting = 0;
  for (let f = shaft.lowFloor; f <= shaft.highFloor; f++) {
    waiting += (shaft.queueUp[f]?.length ?? 0) + (shaft.queueDown[f]?.length ?? 0);
  }
  return {
    title: `${LIFT_NAMES[shaft.type]} ${shaft.id + 1}`,
    rows: [
      ['Runs', `${shaft.type === 'express' ? 'Halls and concourses only, ' : ''}${deck(shaft.lowFloor)} to ${deck(shaft.highFloor)}`],
      ['Cabs', String(shaft.cars.length)],
      ['Riding', String(shaft.cars.reduce((n, c) => n + c.passengers.length, 0))],
      ['Waiting', String(waiting)],
      [
        'Average wait today',
        shaft.boardedToday > 0
          ? `${ticksToSeconds(shaft.waitTicksToday / shaft.boardedToday).toFixed(1)} seconds, ${shaft.boardedToday} riders`
          : 'Nobody yet',
      ],
    ],
    links: [],
    buttons: [
      {
        label: `Add cab, ${glim(state.tuning.carCost)}`,
        action: { type: 'addCar', shaftId: id },
        disabled: shaft.cars.length >= MAX_CARS_PER_SHAFT || state.cash < state.tuning.carCost,
      },
      { label: 'Remove cab', action: { type: 'removeCar', shaftId: id }, disabled: shaft.cars.length <= 1 },
      { label: 'Remove lift', action: { type: 'removeShaft', shaftId: id }, disabled: state.shafts.length <= 1 },
    ],
  };
}
