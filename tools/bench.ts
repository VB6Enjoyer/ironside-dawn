/**
 * Speed bench (ROADMAP.md 0.4.1, step 1): how long worlds take to run, built
 * the way the app ships them rather than through the development runner,
 * whose own overhead muddies comparisons. Worlds run one after another in
 * this one process, so the machine's other work matters less.
 *
 *   npm run bench                                   (3 worlds of 20, 30 years)
 *   npm run bench -- --adventurers 100 --years 20 --seeds a,b
 *
 * Compare two versions by running each the same way, alternating.
 */
import { parseArgs } from 'node:util';

import { createSimulation, DAY } from '../src/sim';

const { values } = parseArgs({
  options: {
    seeds: { type: 'string', default: 'alpha,bravo,charlie' },
    adventurers: { type: 'string', default: '20' },
    years: { type: 'string', default: '30' },
  },
});
const adventurers = Number(values.adventurers);
const years = Number(values.years);
const times: number[] = [];
for (const seed of values.seeds.split(',').filter(Boolean)) {
  const began = performance.now();
  const sim = createSimulation({ seed, characterCount: adventurers, watch: 'none' });
  sim.advance(sim.world.time + years * 360 * DAY);
  const ms = performance.now() - began;
  times.push(ms);
  console.log(
    `${seed.padEnd(10)} ${(ms / 1000).toFixed(1)} s, ${(ms / years).toFixed(0)} ms a world-year`,
  );
}
const mean = times.reduce((a, b) => a + b, 0) / times.length;
console.log(
  `${times.length} worlds of ${adventurers} for ${years} years: ${(mean / years).toFixed(0)} ms a world-year on average`,
);
