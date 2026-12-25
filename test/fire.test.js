import test from 'node:test';
import assert from 'node:assert/strict';
import { homes } from './years.js';
import { field } from './play.js';
import { newValley, begin } from '../src/valley.js';
import { Simple, Wise } from '../src/robot.js';

test('a fire year punishes leaving the forest to burn', () => {
  assert.ok(homes('fire', Simple) <= 29);
  assert.ok(homes('fire', Wise) >= 33);
});

// A fire that got away in the second month: how much of it is left half a minute into the month given.
function blazeAfter(month) {
  const { season } = begin(field, newValley(5));
  const { sim } = season;
  season.plan.length = 0;
  season.month = month;
  season.monthTime = 1;
  for (let k = 0; k < sim.green.length; k++) if (sim.land[k] === 2) sim.green[k] = 0.8;
  for (const [x, z] of [[-60, 0], [60, -40], [-40, 60]]) sim.ignite(x, z, 9);
  for (let t = 0; t < 30; t += 1 / 30) season.step({ turn: 0, thrust: 0, rain: false, strike: false }, 1 / 30);
  return sim.fire.size;
}

test('the big rain puts out what the cloud could not', () => {
  assert.ok(blazeAfter(1) > 60, 'in the dry second month a fire runs on by itself');
  assert.ok(blazeAfter(2) < 10, 'in the pouring month it dies');
});
