import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/sim/actions';
import { FLOORS, PLOT_BAYS } from '../src/sim/constants';
import { createRng, nextFloat } from '../src/sim/rng';
import { newGame } from '../src/sim/scenarios';
import { BUILDABLE } from '../src/sim/tuning';
import { plan, planText, type Tool } from '../src/ui/tools';
import { deckSpans, topFloor } from '../src/view/structure';
import { takeStructure } from '../src/worker/snapshot';

const upTo = (rng: ReturnType<typeof createRng>, n: number): number => Math.floor(nextFloat(rng) * n);
const TOOLS: Tool[] = ['spine', 'deck', 'line', 'ramp', 'remove', ...BUILDABLE];

describe('build previews', () => {
  it('agree with the simulation about what can be built, and what it costs', () => {
    const rng = createRng(11);
    let built = 0, refused = 0;
    for (let game = 0; game < 6; game++) {
      const s = newGame('pier', game);
      s.cash = 1e6;
      for (let i = 0; i < 400; i++) {
        const tool = TOOLS[upTo(rng, 3) === 0 ? upTo(rng, 3) : upTo(rng, TOOLS.length)], low = Math.min(FLOORS - 1, topFloor(takeStructure(s, 0)) + 1);
        const from = { bay: upTo(rng, PLOT_BAYS * 10) / 10, floor: upTo(rng, low + 1) }, to = { bay: Math.max(0, Math.min(PLOT_BAYS - 0.1, from.bay + upTo(rng, 9) - 4)), floor: Math.min(FLOORS - 1, from.floor + upTo(rng, 3)) };
        const p = plan(takeStructure(s, 0), s.cash, tool, from, to);
        if (!p || p.refusal === 'A new spine starts on deck 1.') continue; // that one is about where the pointer is
        const before = s.cash, why = applyAction(s, p.action);
        expect(`${tool} ${JSON.stringify(p.action)}: ${why === null ? 'done' : 'refused'}`).toBe(`${tool} ${JSON.stringify(p.action)}: ${p.refusal === null ? 'done' : 'refused'}`);
        if (why === null) { built++; if (tool !== 'remove') expect(before - s.cash).toBeCloseTo(p.cost); } else refused++;
      }
    }
    expect(built).toBeGreaterThan(200);
    expect(refused).toBeGreaterThan(200);
  });

  it('say what a build costs, and refuse what you cannot pay for', () => {
    const s = takeStructure(newGame('pier'), 0);
    const p = plan(s, 1500, 'spine', { bay: 13.5, floor: 2 })!;
    expect(planText(p)).toBe('Extend the spine to deck 3, 70 glim');
    expect(plan(s, 10, 'spine', { bay: 13.5, floor: 2 })!.refusal).toMatch(/costs 70 glim/);
  });

  it('show who a fabricator would heat', () => {
    const g = newGame('pier');
    applyAction(g, { type: 'spine', spine: 1, top: 3 });
    applyAction(g, { type: 'plate', floor: 1, x0: 14, x1: 19 });
    const p = plan(takeStructure(g, 0), 1500, 'fabricator', { bay: 15.5, floor: 1 })!;
    expect(p.refusal).toBeNull();
    expect(p.reach).toEqual([{ low: 2, high: 3, x: 14, width: 3 }]);
  });
});

describe('deck shapes', () => {
  it('join decks through a spine and leave a bare spine bare', () => {
    const g = newGame('pier');
    applyAction(g, { type: 'spine', spine: 1, top: 3 });
    applyAction(g, { type: 'plate', floor: 1, x0: 11, x1: 15 });
    const spans = deckSpans(takeStructure(g, 0));
    expect(spans[1]).toEqual([{ x0: 11, x1: 16 }]);
    expect(spans[2]).toEqual([]);
  });
});
