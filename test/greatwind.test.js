import test from 'node:test';
import assert from 'node:assert/strict';
import { homes } from './years.js';
import { Simple, Wise } from '../src/robot.js';

test('the great wind punishes doing nothing about it', () => {
  assert.ok(homes('wind', Simple) <= 31);
  assert.ok(homes('wind', Wise) >= 32);
});
