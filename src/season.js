// One monsoon: three villages, three lunar months. All the rules live here; nothing is drawn.
import { VILLAGES, clamp, lerp, smooth, riverIndex, riverX, rng, S, SN } from './world.js';

export const HOMES = 13;
export const MONTHS = [
  { name: 'Ashadh', length: 95, line: 'The hot wind still blows. The villages are waiting for you.' },
  { name: 'Shravan', length: 95, line: 'The hills are soft now. Bare slopes will slide.' },
  { name: 'Bhadon', length: 95, line: 'Rain falls on the hills without you. The river is coming.' },
];
export const RULES = {
  use: 0.0085, // what a village drinks each second
  rainFill: 0.135,
  riverFill: 0.016,
  spill: 0.17,
  hills: 0.34, // rain on the hills in the last month
  hold: 0.45, // how much of that a full hill forest keeps back
  leave: 11, // seconds between families leaving a dry village
  wash: 5.5, // seconds between homes lost to a flood
  heavy: 0.35, // a cloud needs this much water for lightning to turn the hot wind into rain
  shower: 3.2, // seconds that rain lasts
};
// The three floods of the last month: when, how long, how big.
const SURGES = [
  { at: 18, length: 9, size: 0.85 },
  { at: 42, length: 10, size: 1 },
  { at: 67, length: 11, size: 1.15 },
];
// The same in the first month, in a year of cloudbursts.
const EARLY = [
  { at: 15, length: 10, size: 1.05 },
  { at: 43, length: 10, size: 1.15 },
  { at: 70, length: 11, size: 1.2 },
];
const CRACK = 14; // seconds between a slope cracking and its fall
const FULL = 1;
const DRY = 0.12;

export class Season {
  // The first year is always the same. Later years have their own kinds of trouble, see KINDS in valley.js.
  // The one named by `mild` comes at about half strength. `hard`, 0 to 1, makes floods bigger and villages thirstier.
  constructor(sim, storm, year = 1, { seed = 0, kinds = [], mild = null, hard = 0, homes = [HOMES, HOMES, HOMES] } = {}) {
    const r = rng(year * 7919 + seed * 13);
    this.r = r;
    const vary = (v, by) => (year === 1 ? v : v + (r() - 0.5) * 2 * by);
    const is = (kind) => kinds.includes(kind);
    const by = (kind, full, half) => (mild === kind ? half : full);
    this.year = year;
    this.kinds = kinds;
    this.mild = mild;
    this.hard = hard;
    const surge = (month, g) => ({ month, length: g.length, at: vary(g.at, year === 1 ? 0 : 4), size: vary(g.size, 0.12) * (1 + 0.3 * this.hard) });
    this.surges = [...(is('burst') ? by('burst', EARLY, EARLY.slice(1).map((g) => ({ ...g, size: g.size * 0.85 }))).map((g) => surge(0, g)) : []), ...SURGES.map((g) => surge(2, g))];
    if (year > 1) sim.spread = 1.5; // old forest is damp underneath
    this.surge = 0;
    this.sim = sim;
    this.storm = storm;
    this.time = 0;
    this.month = 0;
    this.monthTime = 0;
    this.over = false;
    this.events = []; // read and cleared by the screen
    this.gust = null;
    this.shower = null; // rain shaken out of a broken wind
    this.villages = VILLAGES.map((v, i) => ({
      ...v,
      i,
      tank: (is('late') ? by('late', [0.15, 0.1, 0.18], [0.28, 0.24, 0.32]) : is('burst') ? by('burst', [0.62, 0.58, 0.66], [0.52, 0.47, 0.58]) : [0.42, 0.36, 0.5])[i],
      homes: homes[i],
      start: homes[i],
      left: 0,
      washed: 0,
      burnt: 0,
      story: MONTHS.map(() => ({ left: 0, washed: 0, burnt: 0 })), // what was lost in each month
      worry: 0,
      state: 'fine',
      r: riverIndex(v.z),
    }));
    if (is('late')) storm.water = by('late', 0.1, 0.45);
    this.blaze = null; // the burning edge nearest to a village
    this.plan = [];
    const on = (month, at, run) => this.plan.push({ month, at, run });
    const wind = (month, at, z) => on(month, at, () => this.blow(z));
    const slide = (month, at, z, always) => on(month, at, () => this.slide(z, always));
    this.cracks = [];
    const crack = (month, at, z) => {
      on(month, at - CRACK, () => this.crack(z));
    };
    if (is('wind')) {
      if (mild !== 'wind') on(0, vary(22, 4), () => this.blow(-20, true));
      on(1, vary(16, 6), () => this.blow(-20, true));
    } else {
      if (!is('burst')) wind(0, vary(26, 6), vary(30, 90));
      if (!is('burst') && !is('broken')) wind(0, vary(62, 8), vary(-70, 90));
    }
    if (mild === 'broken') {
      this.soaked = 0.26;
      crack(0, vary(80, 4), vary(-60, 15));
      crack(1, vary(22, 3), vary(45, 15));
      crack(1, vary(60, 3), vary(-30, 15));
      crack(2, vary(30, 3), vary(-75, 15));
    } else if (is('broken')) {
      // Soft hills: the springs run all through the second month, and a dam that bursts sweeps far.
      this.soaked = 0.36;
      sim.wave = 34;
      crack(0, vary(45, 4), vary(50, 15));
      crack(0, vary(80, 4), vary(-60, 15));
      crack(1, 22, vary(-90, 12));
      crack(1, 23, vary(45, 12));
      crack(1, vary(48, 3), vary(-15, 15));
      crack(1, 74, vary(-60, 12));
      crack(1, 75, vary(80, 10));
      crack(2, 24, vary(25, 15));
      crack(2, vary(52, 3), vary(-75, 15));
    } else slide(1, 9, vary(-42, 14), true);
    if (!is('wind')) wind(1, vary(50, 5), vary(60, 90));
    if (!is('broken')) slide(1, 62, vary(66, 12));
    if (is('fire')) for (const [month, at] of by('fire', [[0, 16], [0, 42], [0, 68], [1, 12], [1, 34], [1, 56], [1, 78]], [[0, 45], [1, 14], [1, 56]])) on(month, vary(at, 4), () => this.dryStorm());
    for (const g of this.surges) on(g.month, g.at - 6, () => this.tell('surge'));
  }

  tell(type, data = {}) {
    this.events.push({ type, ...data });
  }

  // ---- the hot dry wind crosses the valley from west to east ----
  // The great wind is as wide as the valley, deeper and slower.
  blow(z, great = false) {
    this.gust = { x: -330, z, great, half: great ? 225 : 95, deep: great ? 240 : 95, speed: great ? 13 : 33, power: new Float32Array(48).fill(1) };
    this.tell('wind', { z, great });
  }

  windAt(x, z) {
    const g = this.gust;
    if (!g) return 0;
    const row = ((z - g.z) / g.half) * 0.5 + 0.5;
    if (row <= 0 || row >= 1) return 0;
    const p = g.power[Math.min(47, Math.floor(row * 48))];
    return p * smooth(0, 0.14, row) * smooth(1, 0.86, row) * smooth(g.x + 8, g.x - 6, x) * smooth(g.x - g.deep, g.x - g.deep + 40, x);
  }

  // Whether the storm is in the dust, or right at its edge, where the wind still has strength.
  get inWind() {
    const g = this.gust;
    if (!g) return false;
    const { x, z } = this.storm;
    const row = Math.floor((((z - g.z) / g.half) * 0.5 + 0.5) * 48);
    return row >= 2 && row < 46 && x < g.x + 26 && x > g.x - g.deep + 3 && g.power[row] > 0.3;
  }

  // Lightning from a heavy cloud: that stretch of wind dies and falls as rain.
  breakWind() {
    const g = this.gust;
    const { x, z } = this.storm;
    for (let r = 0; r < 48; r++) {
      const d = Math.abs(g.z + ((r + 0.5) / 48 - 0.5) * 2 * g.half - z);
      g.power[r] *= smooth(34, 60, d);
    }
    this.shower = { x, z, radius: 38, left: RULES.shower };
    this.tell('broke', { x, z });
  }

  stepWind(dt) {
    if (this.shower) {
      this.shower.left -= dt;
      this.sim.rain(this.shower.x, this.shower.z, this.shower.radius, dt);
      if (this.shower.left <= 0) this.shower = null;
    }
    const g = this.gust;
    if (!g) return;
    const { sim, storm } = this;
    g.x += dt * g.speed;
    for (let r = 0; r < 48; r++) {
      const z = g.z + ((r + 0.5) / 48 - 0.5) * 2 * g.half;
      const k = sim.index(g.x, z);
      if (Math.abs(g.x) < S / 2) g.power[r] *= 1 - dt * (g.great ? 0.16 : 1.5) * smooth(0.25, 0.7, sim.green[k]); // trees break it, the great one only slowly
      const d = Math.hypot(storm.x - (g.x - 20), storm.z - z);
      if (storm.raining > 0.5 && d < storm.rainRadius) g.power[r] *= 1 - dt * 0.55; // rain settles the dust
    }
    // It dries whatever it crosses: every fourth row each step, with four times the time.
    const i1 = Math.floor((g.x + S / 2) / sim.cell);
    const t = dt * 4;
    for (let j = 1 + (sim.tick & 3); j < SN - 1; j += 4) {
      if (Math.abs(sim.position(0, j)[1] - g.z) > g.half) continue;
      for (let i = Math.max(1, i1 - Math.ceil(g.deep / sim.cell)); i <= Math.min(SN - 2, i1); i++) {
        const k = j * SN + i;
        if (!sim.land[k] || (sim.wet[k] < 0.01 && sim.green[k] < 0.01)) continue;
        const [x, z] = sim.position(i, j);
        const w = this.windAt(x, z);
        if (w < 0.03) continue;
        sim.wet[k] *= 1 - t * 0.45 * w;
        if (sim.green[k] < 0.5) sim.green[k] *= 1 - t * 0.16 * w;
      }
    }
    if (g.x > 430) this.gust = null;
  }

  // ---- fires nobody asked for ----
  // Lightning without rain. It looks for dry forest, not too far from people.
  dryStorm() {
    const { sim, r } = this;
    const homes = this.villages.filter((v) => v.homes);
    for (let n = 0; n < 60 && homes.length; n++) {
      const v = homes[Math.floor(r() * homes.length)];
      const a = r() * 6.283;
      const d = 34 + r() * (30 + n);
      const x = v.x + Math.cos(a) * d;
      const z = v.z + Math.sin(a) * d;
      const k = sim.index(x, z);
      if (sim.green[k] < 0.5 || sim.wet[k] > 0.25 || sim.ignite(x, z, 6) < 4) continue;
      return this.tell('dry', { x, z, near: v.name });
    }
    this.tell('rumble');
  }

  watchFire() {
    const { sim } = this;
    this.blaze = null;
    if (sim.fire.size < 10) return;
    let best = 1e9;
    for (const k of sim.fire.keys()) {
      const [x, z] = sim.position(k % SN, Math.floor(k / SN));
      for (const v of this.villages) {
        const d = Math.hypot(v.x - x, v.z - z);
        if (!v.homes || d >= best) continue;
        best = d;
        this.blaze = { x, z, near: v.name, far: d };
      }
    }
  }

  // ---- landslides and lightning ----
  // The slope east of the river gives a warning. New trees on it, grown in time, will hold it.
  crack(z) {
    const x = riverX(z) + 42;
    if (this.sim.meanGreen(x, z, 22) > 0.62) return;
    this.cracks.push({ x, z, left: CRACK });
    this.tell('crack', { x, z });
  }

  stepCracks(dt) {
    for (const c of [...this.cracks]) {
      c.left -= dt;
      const held = this.sim.meanGreen(c.x, c.z, 22) > 0.62;
      if (!held && c.left > 0) continue;
      this.cracks.splice(this.cracks.indexOf(c), 1);
      if (held) this.tell('held', { x: c.x, z: c.z });
      else this.slide(c.z, true);
    }
  }

  slide(z, always = false) {
    const x = riverX(z);
    if (!always && this.sim.meanGreen(x, z, 26) > 0.62) return this.tell('held', { x, z });
    this.sim.block(z);
    this.tell('slide', { x, z });
  }

  strike() {
    const { storm, sim } = this;
    if (storm.charge < 1) return false;
    const windy = this.inWind;
    const heavy = storm.water >= RULES.heavy;
    storm.charge = 0;
    storm.water = clamp(storm.water - 0.05);
    const { x, z } = storm;
    const dam = sim.dams.find((d) => Math.hypot(d.x - x, d.z - z) < 30);
    const target = dam ? [dam.x, dam.z] : [x, z];
    this.tell('strike', { x: target[0], z: target[1] });
    if (dam) {
      this.tell('opened', { x: dam.x, z: dam.z, pond: sim.open(dam) });
      return true;
    }
    const near = this.villages.find((v) => Math.hypot(v.x - x, v.z - z) < 24);
    const hit = near && near.homes && storm.raining < 0.4;
    if (hit) this.lose(near, 'burnt', 2);
    const lit = sim.ignite(x, z, windy ? 10 : 6);
    if (windy && heavy) this.breakWind();
    else if (lit) this.tell('fire', { x, z });
    else if (windy) this.tell('thin');
    else if (!hit) this.tell('wasted');
    return true;
  }

  // ---- villages ----
  lose(v, how, n = 1) {
    n = Math.min(n, v.homes);
    if (!n) return;
    v.homes -= n;
    v[how] += n;
    v.story[this.month][how] += n;
    this.tell(how, { village: v, n });
  }

  stepVillage(v, dt) {
    const { sim, storm } = this;
    const cover = smooth(storm.rainRadius + 9, storm.rainRadius * 0.35, Math.hypot(storm.x - v.x, storm.z - v.z));
    const river = sim.river[v.r];
    let change = -RULES.use * (1 + 0.35 * this.hard) * (1 + (this.gust?.great ? 4 : 2.5) * this.windAt(v.x, v.z));
    if (storm.raining > 0.1) change += RULES.rainFill * cover * storm.raining;
    const s = this.shower;
    if (s) change += RULES.rainFill * smooth(s.radius + 9, s.radius * 0.35, Math.hypot(s.x - v.x, s.z - v.z));
    if (river > 0.2) change += RULES.riverFill * Math.min(1, river) * (v.tank < 0.8 ? 1 : 0.2);
    if (river > 1) change += RULES.spill * Math.min(1.2, river - 1);
    if (v.tank > 0.85) {
      change -= river < 0.9 ? 0.05 : 0.02; // it drains once the river drops
      if (cover > 0.3 && storm.raining < 0.1 && storm.water < 0.99) {
        change -= 0.16 * cover;
        storm.water = clamp(storm.water + dt * 0.12 * cover);
        storm.source = 'flood';
      }
    }
    v.tank = clamp(v.tank + change * dt, 0, 1.6);
    const before = v.state;
    v.state = v.tank < DRY ? 'dry' : v.tank < DRY + 0.13 ? 'low' : v.tank > FULL ? 'flood' : v.tank > 0.86 ? 'high' : 'fine';
    if (!v.homes) return;
    if (v.state !== before) this.tell('state', { village: v, state: v.state, before });
    if (this.sim.fire.size) {
      let hot = 0;
      sim.disc(v.x, v.z, 17, (k) => (hot += sim.fire.has(k) ? 1 : 0));
      v.heat = (v.heat || 0) + (hot > 4 ? dt : -dt);
      if (v.heat > 3) {
        v.heat = 0;
        this.lose(v, 'burnt');
      }
      v.heat = Math.max(0, v.heat);
    }
    if (v.state === 'dry') v.worry += dt / (RULES.leave * (1 - 0.25 * this.hard) * (v.tank < 0.02 ? 0.7 : 1));
    else if (v.state === 'flood') v.worry += (dt / RULES.wash) * lerp(1, 2.4, clamp((v.tank - 1) / 0.4));
    else v.worry = Math.max(0, v.worry - dt * 0.15);
    if (v.worry >= 1) {
      v.worry = 0;
      this.lose(v, v.state === 'dry' ? 'left' : 'washed');
    }
  }

  get windOnStorm() {
    return this.windAt(this.storm.x, this.storm.z);
  }

  step(input, dt) {
    if (this.over) return;
    const { sim, storm } = this;
    this.time += dt;
    this.monthTime += dt;
    if (input.strike) this.strike();
    storm.step(input, dt, this.windOnStorm);
    this.stepWind(dt);
    if (this.cracks.length) this.stepCracks(dt);
    this.surge = 0;
    if (this.pouring || (this.soaked && this.month === 1)) {
      // Rain on the hills comes in surges. Forest up there keeps part of it back.
      if (sim.tick % 60 === 0 || this.hold === undefined) this.hold = (sim.meanGreen(-20, -170, 60) + sim.meanGreen(70, -150, 60) + sim.meanGreen(-90, -110, 60)) / 3;
      this.surge = this.floods.reduce((n, g) => n + g.size * smooth(g.at, g.at + 2.5, this.monthTime) * smooth(g.at + g.length, g.at + g.length - 2.5, this.monthTime), 0);
      const amount = RULES.hills * ((this.soaked || 0.18) + this.surge) * (1 - RULES.hold * this.hold);
      for (let i = 4; i < 58; i++) sim.runoff[i] += amount * dt;
    }
    // The big rain of the last month puts out what the cloud could not. So does a cloudburst while it lasts.
    sim.damp = this.month === 2 ? smooth(0, 12, this.monthTime) : Math.min(1, this.surge);
    sim.wind = this.gust ? (x, z) => this.windAt(x, z) : null;
    sim.step(dt);
    for (const d of [...sim.dams]) if (d.pond > 1.15) this.tell('burst', { x: d.x, z: d.z, pond: sim.open(d) });
    for (const v of this.villages) this.stepVillage(v, dt);
    if (sim.tick % 12 === 0) this.watchFire();
    for (const p of this.plan) {
      if (!p.done && p.month === this.month && this.monthTime >= p.at) {
        p.done = true;
        p.run();
      }
    }
    if (!this.homes) {
      this.over = true;
      this.tell('end');
      return;
    }
    if (this.monthTime >= MONTHS[this.month].length) {
      this.monthTime = 0;
      this.month++;
      if (this.month === MONTHS.length) {
        this.month = MONTHS.length - 1;
        this.monthTime = MONTHS[this.month].length;
        this.over = true;
        this.tell('end');
      } else this.tell('month', { month: this.month });
    }
  }

  // The floods of this month, and whether it is a month in which rain falls on the hills by itself.
  get floods() {
    return this.surges.filter((g) => g.month === this.month);
  }

  get pouring() {
    return this.surges.some((g) => g.month === this.month);
  }

  get homes() {
    return this.villages.reduce((n, v) => n + v.homes, 0);
  }
}
