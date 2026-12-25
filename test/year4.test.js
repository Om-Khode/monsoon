import test from 'node:test';
import assert from 'node:assert/strict';
import { play } from './play.js';
import { Careful } from '../src/robot.js';

test('year 4 is different but can still be won', () => assert.ok(play(Careful, 4).season.homes >= 28));
