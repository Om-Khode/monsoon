import test from 'node:test';
import assert from 'node:assert/strict';
import { field } from './play.js';
import { Sim, Storm } from '../src/world.js';
import { Season, HOMES } from '../src/season.js';
import { KINDS, YEARS, troubleOf, newValley, begin, turn, pack, unpack } from '../src/valley.js';

const still = { turn: 0, thrust: 0, rain: false, strike: false };
const run = (season, seconds) => {
  for (let t = 0; t < seconds; t += 1 / 30) season.step(still, 1 / 30);
};
const with_ = (kinds, green = 0) => {
  const sim = new Sim(field);
  sim.green.fill(green);
  return new Season(sim, new Storm(field, sim), 2, { seed: 5, kinds });
};

test('the first year is the one everybody learns on, whatever the valley', () => {
  for (const seed of [1, 99]) {
    const { season } = begin(field, newValley(seed));
    assert.deepEqual(season.kinds, []);
    assert.deepEqual(season.villages.map((v) => [v.tank, v.homes]), [[0.42, 13], [0.36, 13], [0.5, 13]]);
    assert.deepEqual(season.plan.map((p) => [p.month, p.at]), [[0, 26], [0, 62], [1, 9], [1, 50], [1, 62], [2, 12], [2, 36], [2, 61]]);
  }
});

test('five years: one to learn, two with one trouble, one with a weaker second, and a finish with two', () => {
  assert.equal(YEARS, 5);
  const orders = new Set();
  for (let seed = 1; seed < 60; seed++) {
    const years = [1, 2, 3, 4, 5].map((y) => troubleOf(seed, y));
    assert.deepEqual(years.map((t) => t.kinds.length), [0, 1, 1, 2, 2]);
    assert.deepEqual(years.map((t) => !!t.mild), [false, false, false, true, false]);
    assert.equal(years[3].mild, years[3].kinds[1]);
    assert.ok(years.every((t, i) => !i || t.hard >= years[i - 1].hard), 'never easier than the year before');
    assert.ok(['wind', 'broken'].includes(years[1].kinds[0]), 'the gentler kinds come first');
    assert.equal(new Set(years.flatMap((t) => t.kinds)).size, Object.keys(KINDS).length, 'all five are seen');
    for (const { kinds } of years.slice(3)) {
      assert.notEqual(...kinds);
      assert.notEqual([...kinds].sort().join(), 'burst,late', 'these two ask for opposite things');
    }
    assert.deepEqual(troubleOf(seed, 5), years[4]);
    orders.add(JSON.stringify(years));
  }
  assert.ok(orders.size > 12);
});

test('a weaker trouble is there, but half as bad', () => {
  const weak = (kind) => {
    const sim = new Sim(field);
    return new Season(sim, new Storm(field, sim), 4, { seed: 5, kinds: [kind], mild: kind });
  };
  const tank = (s) => s.villages[1].tank;
  assert.ok(tank(weak('late')) > tank(with_(['late'])) + 0.05 && tank(weak('late')) < 0.36);
  for (const kind of ['burst', 'fire', 'broken', 'wind']) {
    const [few, many, none] = [weak(kind), with_([kind]), with_([])].map((s) => s.plan.length);
    assert.ok(few < many, `${kind}: ${few} and ${many}`);
    assert.ok(kind === 'wind' || few > none - 4, `${kind}: ${few} and ${none}`);
  }
  const s = weak('broken');
  let most = 0;
  for (let t = 0; t < 280; t += 1 / 30) {
    s.step(still, 1 / 30);
    most = Math.max(most, s.cracks.length);
  }
  assert.ok(s.over || most === 1, `${most} at once`);
});

test('forest stays in part, burnt ground stays bare', () => {
  const { sim, season } = begin(field, newValley(3));
  sim.green.fill(0.9);
  sim.ash.fill(1, 0, sim.ash.length / 2);
  const next = turn(newValley(3), season);
  let kept = 0;
  let all = 0;
  let burnt = 0;
  sim.land.forEach((l, k) => {
    if (l !== 2) return;
    if (k < sim.ash.length / 2) burnt += next.green[k];
    else {
      all++;
      if (next.green[k] > 0.4) kept++;
    }
  });
  assert.equal(burnt, 0);
  assert.ok(kept / all > 0.4 && kept / all < 0.75, `${kept / all}`);
  assert.ok(begin(field, next).sim.cover > 0.18);
});

test('lost homes stay lost, a good year brings families back, an empty valley starts again', () => {
  const valley = { ...newValley(3), year: 4, homes: [8, 13, 0] };
  const { sim, season } = begin(field, valley);
  assert.deepEqual(season.villages.map((v) => v.homes), [8, 13, 0]);
  sim.green.fill(0.9);
  assert.deepEqual(turn(valley, season).homes, [10, 13, 2]);
  season.lose(season.villages[1], 'washed', 3);
  assert.deepEqual(turn(valley, season).homes, [10, 10, 0]);
  sim.green.fill(0);
  assert.deepEqual(turn(valley, season).homes, [8, 10, 0]);
  for (const v of season.villages) season.lose(v, 'left', HOMES);
  const again = turn(valley, season);
  assert.equal(again.year, 1);
  assert.notEqual(again.seed, valley.seed);
});

test('forest does not wait in the same places every year', () => {
  const { sim, season } = begin(field, newValley(3));
  sim.green.fill(0.9);
  const starts = [2, 3, 4].map((year) => turn({ ...newValley(3), year }, season).green);
  const same = (a, b) => {
    let both = 0;
    let any = 0;
    a.forEach((g, k) => {
      both += g && b[k] ? 1 : 0;
      any += g || b[k] ? 1 : 0;
    });
    return both / any;
  };
  assert.ok(same(starts[0], starts[1]) < 0.55, `${same(starts[0], starts[1])}`);
  assert.ok(same(starts[1], starts[2]) < 0.55, `${same(starts[1], starts[2])}`);
});

test('the fifth year is the last, and every year is remembered', () => {
  const valley = { ...newValley(3), year: 4, past: [{ kinds: [], lost: 0, homes: 39 }] };
  const { season } = begin(field, valley);
  season.lose(season.villages[0], 'burnt', 3);
  const next = turn(valley, season);
  assert.equal(next.year, 5);
  assert.deepEqual(next.past.at(-1), { kinds: troubleOf(3, 4).kinds, lost: 3, homes: 36 });
  const last = begin(field, next).season;
  const after = turn(next, last);
  assert.equal(after.year, 1, 'then a new valley');
  assert.deepEqual(after.past, []);
});

test('a valley can be put away and taken out again', () => {
  const { sim, season } = begin(field, newValley(3));
  sim.green.forEach((g, k) => (sim.green[k] = (k % 17) / 16));
  const next = turn(newValley(3), season);
  const text = pack(next);
  assert.ok(text.length < 60000, `${text.length}`);
  const back = unpack(text);
  assert.deepEqual([back.seed, back.year, back.homes, back.past], [next.seed, next.year, next.homes, next.past]);
  assert.ok(back.green.every((g, k) => Math.abs(g - next.green[k]) < 0.04));
  for (const bad of [null, '', '{', '{"v":1}', '{"v":1,"seed":1,"year":2,"homes":[1,2],"green":""}']) assert.equal(unpack(bad), null);
  // Valleys kept before there was an ending had no past, and could be older than five years. They get their last year.
  const older = { ...JSON.parse(text), year: 7 };
  delete older.past;
  assert.deepEqual([unpack(JSON.stringify(older)).year, unpack(JSON.stringify(older)).past], [5, []]);
});

test('late rains: the tanks are nearly empty', () => {
  assert.ok(with_(['late']).villages.every((v) => v.tank < 0.22));
});

test('cloudburst: the river floods in the first month', () => {
  const s = with_(['burst']);
  run(s, 60);
  assert.equal(s.month, 0);
  assert.ok(s.villages.some((v) => v.state === 'flood' || v.washed), s.villages.map((v) => v.tank.toFixed(2)).join());
});

test('fire year: the forest burns without your lightning, and the fire has a place to fly to', () => {
  const s = with_(['fire'], 0.8);
  let seen = null;
  for (let t = 0; t < 60 && !seen; t += 1 / 30) {
    s.step(still, 1 / 30);
    seen = s.blaze;
  }
  assert.ok(seen && s.events.some((e) => e.type === 'dry'));
  assert.ok(s.villages.some((v) => v.name === seen.near));
});

test('broken hills: slopes crack, then fall two at once, unless there are trees on them', () => {
  const most = (green, help) => {
    const s = with_(['broken'], green);
    let dams = 0;
    let cracks = 0;
    for (let t = 0; t < 122; t += 1 / 30) {
      s.step(still, 1 / 30);
      if (help) for (const c of s.cracks) s.sim.rain(c.x, c.z, 34, 1 / 30);
      dams = Math.max(dams, s.sim.dams.length);
      cracks = Math.max(cracks, s.cracks.length);
    }
    return { dams, cracks };
  };
  const bare = most(0);
  assert.ok(bare.dams >= 2 && bare.cracks === 2, JSON.stringify(bare));
  assert.deepEqual(most(0.9), { dams: 0, cracks: 0 });
  assert.equal(most(0, true).dams, 0, 'rain on a cracked slope holds it');
});

test('great wind: it reaches every village at once, and forest stops it', () => {
  const hit = (green) => {
    const s = with_(['wind'], green);
    let all = 0;
    for (let t = 0; t < 70; t += 1 / 30) {
      s.step(still, 1 / 30);
      all = Math.max(all, Math.min(...s.villages.map((v) => s.windAt(v.x, v.z))));
    }
    return all;
  };
  assert.ok(hit(0) > 0.8, `${hit(0)}`);
  assert.ok(hit(0.9) < 0.2, `${hit(0.9)}`);
});
