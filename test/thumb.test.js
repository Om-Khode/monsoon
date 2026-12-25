import test from 'node:test';
import assert from 'node:assert/strict';
import { play } from './play.js';
import { thumb } from './thumb.js';

test('a clumsy thumb on a phone can still look after the villages', () => {
  const { homes } = play(thumb()).season;
  assert.ok(homes >= 28, `${homes}`);
});
