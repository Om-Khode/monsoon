import test from 'node:test';
import assert from 'node:assert/strict';
import { homes } from './years.js';
import { Careful, Wise } from '../src/robot.js';

test('a fire year punishes leaving the forest to burn', () => {
  assert.ok(homes('fire', Careful) <= 33);
  assert.ok(homes('fire', Wise) >= 33);
});
