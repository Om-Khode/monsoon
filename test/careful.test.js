import test from 'node:test';
import assert from 'node:assert/strict';
import { play } from './play.js';
import { Careful } from '../src/robot.js';

test('careful play saves nearly everyone, and meets every kind of trouble on the way', () => {
  const { season, log } = play(Careful);
  assert.ok(season.homes >= 34);
  for (const type of ['wind', 'slide', 'opened', 'surge', 'month', 'end']) assert.ok(log.includes(type), type);
});
