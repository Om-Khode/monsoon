import test from 'node:test';
import assert from 'node:assert/strict';
import { homes } from './years.js';
import { Simple, Wise } from '../src/robot.js';

test('broken hills punish ignoring cracks and blocked rivers', () => {
  assert.ok(homes('broken', Simple) <= 22);
  assert.ok(homes('broken', Wise) >= 28);
});
