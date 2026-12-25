import test from 'node:test';
import assert from 'node:assert/strict';
import { make } from './play.js';
import { advise, newKnown } from '../src/advice.js';

const still = { turn: 0, thrust: 0, rain: false, strike: false };
const run = (season, seconds, input = still) => {
  for (let t = 0; t < seconds; t += 1 / 30) season.step({ ...input, strike: input.strike && t === 0 }, 1 / 30);
};
function flooded(water) {
  const season = make();
  const v = season.villages[1];
  v.tank = 1.4;
  Object.assign(season.storm, { x: v.x, z: v.z, water });
  return { season, v };
}
const moved = () => ({ ...newKnown(), move: 99 });

test('hovering over a flooded village without raining clears it, and the advice says so', () => {
  const { season, v } = flooded(0.1);
  run(season, 0.2);
  assert.match(advise(season, moved()), /without raining/);
  run(season, 3.8);
  assert.ok(v.tank < 1, `${v.tank}`);
  assert.ok(season.storm.water > 0.3);
});

test('a full cloud is slower to clear a flood, and is told to empty itself', () => {
  const a = flooded(0.1);
  const b = flooded(1);
  run(a.season, 2);
  run(b.season, 2);
  assert.ok(b.v.tank > a.v.tank + 0.15, `${a.v.tank} ${b.v.tank}`);
  assert.match(advise(b.season, moved()), /too full/);
});

test('a flooded village is mentioned from far away, and raining on it is called out', () => {
  const { season, v } = flooded(0.5);
  season.storm.z = v.z + 120;
  run(season, 0.2);
  assert.match(advise(season, moved()), new RegExp(`${v.name} is flooding`));
  season.storm.z = v.z;
  run(season, 0.6, { ...still, rain: true });
  assert.match(advise(season, moved()), /^Stop raining/);
});

test('advice leads the player to a blocked river and through the strike', () => {
  const season = make();
  const known = { ...moved(), rain: 99 };
  const dam = season.sim.block(-42);
  assert.match(advise(season, known), /River blocked sign/);
  Object.assign(season.storm, { x: dam.x, z: dam.z, water: 0.8, charge: 0.5 });
  assert.match(advise(season, known), /gathering/);
  season.storm.charge = 1;
  assert.match(advise(season, known), /Press E/);
  run(season, 0.1, { ...still, strike: true });
  assert.equal(season.sim.dams.length, 0);
});

test('lightning that hits nothing says so', () => {
  const season = make();
  Object.assign(season.storm, { x: 130, z: 60, charge: 1 });
  season.strike();
  assert.ok(season.events.some((e) => e.type === 'wasted'));
});
