import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRiver, coastZ, riverX, riverIndex, BOUNDS, VILLAGES } from '../src/world.js';
import { field, make } from './play.js';

const still = { turn: 0, thrust: 0, rain: false, strike: false };
const run = (season, input, seconds, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) season.step({ ...still, ...input }, dt);
};
const place = (season, x, z, water = 1) => Object.assign(season.storm, { x, z, water, vx: 0, vz: 0 });

test('sea is to the south, land to the north, and the river bed never runs uphill', () => {
  assert.ok(field.at(0, coastZ(0) + 60) < 0);
  assert.ok(field.at(60, 0) > 0);
  const bed = buildRiver(field).map((p) => p.bed);
  for (let i = 1; i < bed.length; i++) assert.ok(bed[i] <= bed[i - 1]);
});

test('villages stand on dry land, clear of the river', () => {
  for (const v of VILLAGES) {
    assert.ok(field.at(v.x + 16, v.z) > 2);
    assert.ok(Math.abs(v.x - riverX(v.z)) > 26);
  }
});

test('forward goes north, turning right goes east, and the edges hold', () => {
  const s = make();
  run(s, { thrust: 1 }, 2);
  assert.ok(s.storm.z < 200);
  run(s, { thrust: 1, turn: 1 }, 1.2);
  assert.ok(s.storm.vx > 10);
  run(s, { thrust: 1 }, 30);
  assert.ok(Math.abs(s.storm.x) < BOUNDS.x + 30);
});

test('rain fills the village under the storm, and only that one', () => {
  const s = make();
  const [a, b] = s.villages;
  const before = [a.tank, b.tank];
  place(s, a.x, a.z);
  run(s, { rain: true }, 3);
  assert.ok(a.tank > before[0] + 0.2);
  assert.ok(b.tank <= before[1]);
});

test('rain up the valley reaches the lower villages later, by river', () => {
  const s = make();
  place(s, riverX(-170) + 30, -170);
  run(s, { rain: true }, 6);
  const low = s.sim.river[riverIndex(122)];
  run(s, {}, 7);
  assert.ok(s.sim.river[riverIndex(122)] > low + 0.03);
});

test('forest holds rain back', () => {
  const shed = (green) => {
    const s = make();
    s.sim.wet.fill(0.9);
    s.sim.green.fill(green);
    s.sim.rain(40, -40, 35, 1);
    return s.sim.runoff.reduce((a, b) => a + b, 0);
  };
  assert.ok(shed(1) < shed(0) * 0.5);
});

test('forest breaks the dry wind', () => {
  const left = (green) => {
    const s = make();
    s.sim.green.fill(green);
    s.blow(20);
    for (let i = 0; i < 300; i++) s.stepWind(1 / 30);
    return s.gust.power[24];
  };
  assert.ok(left(0) > 0.95);
  assert.ok(left(1) < 0.2);
});

test('a landslide dams the river, and lightning opens it only when charged', () => {
  const s = make();
  s.sim.river.fill(0.8);
  s.slide(-42, true);
  run(s, {}, 4);
  const dam = s.sim.dams[0];
  assert.ok(dam.pond > 0.02);
  place(s, dam.x, dam.z);
  s.storm.charge = 0.5;
  assert.equal(s.strike(), false);
  s.storm.charge = 1;
  assert.equal(s.strike(), true);
  assert.equal(s.sim.dams.length, 0);
});

test('a wooded bank does not slide', () => {
  const s = make();
  s.sim.green.fill(0.9);
  s.slide(66);
  assert.equal(s.sim.dams.length, 0);
});

test('lightning sets dry forest alight, the fire spreads, and rain puts it out', () => {
  const s = make();
  s.sim.green.fill(0.8);
  place(s, 100, 20);
  s.storm.charge = 1;
  s.strike();
  const first = s.sim.fire.size;
  assert.ok(first > 0);
  run(s, {}, 4);
  assert.ok(s.sim.fire.size > first);
  s.sim.wet.fill(0.9);
  run(s, {}, 0.5);
  assert.equal(s.sim.fire.size, 0);
});

test('the storm can drink a flood out of a village', () => {
  const s = make();
  const v = s.villages[1];
  v.tank = 1.3;
  place(s, v.x, v.z, 0.2);
  run(s, {}, 4);
  assert.ok(v.tank < 0.95);
  assert.ok(s.storm.water > 0.35);
});
