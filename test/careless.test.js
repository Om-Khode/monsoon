import test from 'node:test';
import assert from 'node:assert/strict';
import { play } from './play.js';
import { Careless } from '../src/robot.js';

test('raining on everything goes badly', () => assert.ok(play(Careless).season.homes <= 12));
