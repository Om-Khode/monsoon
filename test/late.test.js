import test from 'node:test';
import assert from 'node:assert/strict';
import { homes } from './years.js';
import { Careful, Wise } from '../src/robot.js';

test('late rains punish filling one tank to the top while the others stand dry', () => {
  assert.ok(homes('late', Careful) <= 12);
  assert.ok(homes('late', Wise) >= 26);
});
