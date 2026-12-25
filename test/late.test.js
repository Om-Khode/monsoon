import test from 'node:test';
import assert from 'node:assert/strict';
import { homes } from './years.js';
import { Simple, Wise } from '../src/robot.js';

test('late rains punish watering without a plan', () => {
  assert.ok(homes('late', Simple) <= 29);
  assert.ok(homes('late', Wise) >= 32);
});
