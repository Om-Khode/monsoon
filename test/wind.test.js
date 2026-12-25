import test from 'node:test';
import assert from 'node:assert/strict';
import { make } from './play.js';
import { advise, newKnown } from '../src/advice.js';
import { VILLAGES } from '../src/world.js';

const still = { turn: 0, thrust: 0, rain: false, strike: false };
const run = (season, seconds) => {
  for (let t = 0; t < seconds; t += 1 / 30) season.step(still, 1 / 30);
};
// A wind over the valley with the storm standing in it, away from any village.
function windy(water) {
  const season = make();
  season.blow(-40);
  season.gust.x = 100;
  Object.assign(season.storm, { x: 80, z: -40, vx: 0, vz: 0, water, charge: 1 });
  return season;
}

test('lightning from a heavy cloud turns the hot wind into rain, but only that stretch of it', () => {
  const season = windy(0.8);
  assert.ok(season.inWind);
  season.strike();
  assert.ok(season.events.some((e) => e.type === 'broke'));
  assert.ok(season.windAt(70, -40) < 0.01);
  assert.ok(season.gust.power[2] > 0.95);
  const before = season.sim.wet[season.sim.index(80, -40)];
  run(season, 2);
  assert.ok(season.sim.wet[season.sim.index(80, -40)] > before + 0.4);
  run(season, 3);
  assert.equal(season.shower, null);
});

test('a thin cloud cannot break the wind, and starts a fire that the wind carries east', () => {
  const season = windy(0.2);
  season.sim.green.fill(0.45);
  season.strike();
  assert.ok(!season.shower);
  assert.ok(season.sim.fire.size > 0);
  const reach = (s) => {
    const xs = [...s.sim.fire.keys()].map((k) => s.sim.position(k % 256, 0)[0] - 80);
    return Math.max(...xs) + Math.min(...xs); // above zero: further east than west
  };
  run(season, 2);
  assert.ok(reach(season) > 4, `${reach(season)}`);
});

test('the shower fills a dry village next to it', () => {
  const v = VILLAGES[1];
  const season = make();
  season.blow(v.z);
  season.gust.x = v.x + 45;
  Object.assign(season.storm, { x: v.x + 27, z: v.z, vx: 0, vz: 0, water: 0.8, charge: 1 });
  const before = season.villages[1].tank;
  season.strike();
  run(season, 3);
  assert.equal(season.villages[1].homes, 13);
  assert.ok(season.villages[1].tank > before + 0.1, `${season.villages[1].tank}`);
});

test('the advice in the dust depends on how heavy the cloud is', () => {
  const known = { ...newKnown(), move: 99, rain: 99 };
  assert.match(advise(windy(0.8), known), /turns this wind into rain/);
  assert.match(advise(windy(0.2), known), /too thin/);
});
