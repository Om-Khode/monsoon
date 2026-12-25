import test from 'node:test';
import assert from 'node:assert/strict';
import { field } from './play.js';
import { begin } from '../src/valley.js';
import { dayNumber, dateName, dayValley, result, tell, keep, recall } from '../src/day.js';

test('days are counted by the calendar on the wall, not by the hour', () => {
  assert.equal(dayNumber(new Date(2026, 11, 26, 0, 1)), 1);
  assert.equal(dayNumber(new Date(2026, 11, 26, 23, 59)), 1);
  assert.equal(dayNumber(new Date(2026, 11, 27, 0, 0)), 2);
  assert.equal(dayNumber(new Date(2027, 11, 26, 12)), 366);
  assert.equal(dateName(1), '26 December');
  assert.equal(dateName(8), '2 January');
});

test('one day is the same for everyone, and no two days running are alike', () => {
  const look = (n) => {
    const { sim, season } = begin(field, dayValley(n));
    return JSON.stringify([season.kinds, season.mild, season.hard, season.plan.map((p) => [p.month, p.at]), season.villages.map((v) => v.tank), Math.round(sim.cover * 1e6), sim.green.reduce((a, g, k) => (a * 31 + (g ? k : 0)) % 1e9, 7)]);
  };
  assert.equal(look(5), look(5));
  for (let n = 1; n < 60; n++) {
    const [a, b] = [dayValley(n), dayValley(n + 1)];
    assert.notEqual(a.trouble.kinds[0], b.trouble.kinds[0], `day ${n}`);
    assert.notEqual([...a.trouble.kinds].sort().join(), 'burst,late');
  }
  assert.notEqual(look(5), look(12));
  assert.ok(dayValley(-3).trouble.kinds.length, 'a clock that is wrong does no harm');
});

test('Monday is easiest and Sunday hardest', () => {
  const monday = 3; // 28 December 2026
  const week = Array.from({ length: 7 }, (_, i) => dayValley(monday + i).trouble);
  assert.deepEqual(week.map((t) => t.kinds.length), [1, 1, 1, 2, 2, 2, 2]);
  assert.deepEqual(week.map((t) => !!t.mild), [false, false, false, true, true, false, false]);
  assert.ok(week[6].hard > week[5].hard && week[2].hard > week[0].hard);
});

test('the result is short, says when and how homes were lost, and can be kept', () => {
  const { season } = begin(field, dayValley(1));
  season.lose(season.villages[0], 'washed', 1);
  season.month = 1;
  season.lose(season.villages[0], 'burnt', 2);
  season.lose(season.villages[0], 'left', 1);
  season.month = 2;
  season.lose(season.villages[1], 'left', 13);
  const r = result(1, season, 1);
  assert.equal(r.homes, 22);
  const text = tell(r);
  assert.deepEqual(text.split('\n').slice(0, 7), ['Monsoon, 26 December', r.kinds.map((k) => ({ late: 'Late rains', burst: 'Cloudburst', fire: 'Fire year', broken: 'Broken hills', wind: 'Great wind' })[k]).join(' and '), '22 of 39 homes kept', '', '\u{1F30A}\u{1F525}\u{1F7E9} Devghat', '\u{1F7E9}\u{1F7E9}\u{1F3DC}\uFE0F Amrai', '\u{1F7E9}\u{1F7E9}\u{1F7E9} Retigaon']);
  assert.ok(text.endsWith('https://om-khode.github.io/monsoon/'));
  assert.ok(text.length < 220);
  assert.ok(!/start/i.test(text));
  assert.ok(/second start/i.test(tell({ ...r, starts: 2 })), 'a second start is told');
  assert.deepEqual(recall(keep({ day: 1, starts: 1, result: r }), 1), { day: 1, starts: 1, result: r });
  assert.deepEqual(recall(keep({ day: 1, starts: 1, result: r }), 2), { day: 2, starts: 0, result: null }, 'yesterday is over');
  for (const bad of [null, '', '{', '{"day":1}', '{"day":1,"starts":"x"}', '{"day":1,"starts":1,"result":{"homes":3}}']) assert.equal(recall(bad, 1).result, null);
});
