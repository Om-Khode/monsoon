import test from 'node:test';
import assert from 'node:assert/strict';
import { homes } from './years.js';
import { Careful, Wise } from '../src/robot.js';

test('a cloudburst punishes bringing water in the first month', () => {
  assert.ok(homes('burst', Careful) <= 30);
  assert.ok(homes('burst', Wise) >= 32);
});
