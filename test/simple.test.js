import test from 'node:test';
import assert from 'node:assert/strict';
import { play } from './play.js';
import { Simple } from '../src/robot.js';

test('only watering dry villages gets you part of the way', () => {
  const { homes } = play(Simple).season;
  assert.ok(homes >= 8 && homes <= 30, `${homes}`);
});
