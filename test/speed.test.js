import test from 'node:test';
import assert from 'node:assert/strict';
import { make } from './play.js';

test('the valley behaves the same on slow and fast screens', () => {
  const after = (rate) => {
    const s = make();
    Object.assign(s.storm, { x: 60, z: -20, water: 1 });
    for (let i = 0; i < 12 * rate; i++) s.step({ turn: 0, thrust: 0, rain: i < 6 * rate, strike: false }, 1 / rate);
    return { cover: s.sim.cover, tank: s.villages[2].tank };
  };
  const slow = after(30);
  const fast = after(144);
  assert.ok(Math.abs(slow.cover - fast.cover) < 0.1 * slow.cover, `${slow.cover} and ${fast.cover}`);
  assert.ok(Math.abs(slow.tank - fast.tank) < 0.03);
});
