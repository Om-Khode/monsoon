import test from 'node:test';
import assert from 'node:assert/strict';
import { play } from './play.js';
import { Idle } from '../src/robot.js';

test('doing nothing empties the valley', () => assert.equal(play(Idle).season.homes, 0));
