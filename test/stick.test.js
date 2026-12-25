import test from 'node:test';
import assert from 'node:assert/strict';
import { REACH, stick } from '../src/stick.js';

const upright = 0.46;
const FULL = (1.45 * 180) / Math.PI; // degrees a second at turn 1
const degrees = (dx, dy, shape = upright) => stick(dx, dy, shape).turn * FULL;

test('a resting thumb does nothing', () => {
  for (const [dx, dy] of [[0, 0], [6, 0], [0, -6], [-5, 5]]) assert.deepEqual(stick(dx, dy, upright), { turn: 0, thrust: 0 });
});

test('a thumb that slips sideways while pushing forward still flies almost straight', () => {
  assert.ok(degrees(15, -60) < 8, `${degrees(15, -60)}`);
  assert.ok(stick(15, -60, upright).thrust > 0.9);
});

test('a full push to the side still turns the storm around in reasonable time', () => {
  assert.ok(180 / degrees(REACH, 0) < 3.4, `${180 / degrees(REACH, 0)} s`);
  assert.ok(degrees(REACH, 0, 2.2) > degrees(REACH, 0), 'a wide screen may turn faster');
});

test('pushing further never does less, and left mirrors right', () => {
  let was = 0;
  for (let x = 0; x <= 150; x += 3) {
    const { turn } = stick(x, 0, upright);
    assert.ok(turn >= was);
    assert.equal(stick(-x, 0, upright).turn + turn, 0);
    was = turn;
  }
  assert.ok(stick(0, -150, upright).thrust === 1 && stick(0, 150, upright).thrust === -0.6);
});
