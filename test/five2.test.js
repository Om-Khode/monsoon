import test from 'node:test';
import assert from 'node:assert/strict';
import { valley } from './years.js';
import { Wise } from '../src/robot.js';

test('a good player reaches the end of the fifth year, and the finish costs more than the second year', () => {
  const both = [5, 9].map((seed) => valley(seed, Wise));
  assert.ok(both.every((v) => v.lost.length === 5 && v.left >= 5));
  const [second, fifth] = [1, 4].map((y) => both[0].lost[y] + both[1].lost[y]);
  assert.ok(fifth > second, `${fifth} and ${second}`);
});
