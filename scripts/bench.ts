import { TICKS_PER_DAY } from '../src/sim/constants';
import { newGame } from '../src/sim/scenarios';
import { run } from '../src/sim/sim';

/** Speed check on a finished Sump. Normal speed needs 20 ticks a second and
 *  the fastest setting 160; keep at least 10,000 so bigger towers have room. */
const s = newGame('full');
const people = s.agents.filter((a) => !a.gone && !a.crate).length;
const t0 = performance.now();
run(s, TICKS_PER_DAY * 2);
const rate = Math.round((TICKS_PER_DAY * 2) / ((performance.now() - t0) / 1000));
console.log(`${people} people, ${s.modules.length} modules, ${s.lines.length} lines: ${rate.toLocaleString('en-US')} ticks a second`);
