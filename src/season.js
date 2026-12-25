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
const FULL = 1;
const DRY = 0.12;

export class Season {
  // The first year is always the same. Later years move the wind, the slides and the floods about.
  constructor(sim, storm, year = 1) {
    const r = rng(year * 7919);
    const vary = (v, by) => (year === 1 ? v : v + (r() - 0.5) * 2 * by);
    this.year = year;
    this.surges = SURGES.map((g) => ({ ...g, at: vary(g.at, 4), size: vary(g.size, 0.12) }));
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
      tank: [0.42, 0.36, 0.5][i],
      homes: HOMES,
      left: 0,
      washed: 0,
      burnt: 0,
      worry: 0,
      state: 'fine',
      r: riverIndex(v.z),
    }));
    this.plan = [
      { month: 0, at: vary(26, 6), run: () => this.blow(vary(30, 90)) },
      { month: 0, at: vary(62, 8), run: () => this.blow(vary(-70, 90)) },
      { month: 1, at: 9, run: () => this.slide(vary(-42, 14), true) },
      { month: 1, at: vary(50, 5), run: () => this.blow(vary(60, 90)) },
      { month: 1, at: 62, run: () => this.slide(vary(66, 12)) },
      ...this.surges.map((g) => ({ month: 2, at: g.at - 6, run: () => this.tell('surge') })),
    ];
  }

  tell(type, data = {}) {
    this.events.push({ type, ...data });
  }

  // ---- the hot dry wind crosses the valley from west to east ----
  blow(z) {
    this.gust = { x: -330, z, half: 95, power: new Float32Array(48).fill(1) };
    this.tell('wind', { z });
  }

  windAt(x, z) {
    const g = this.gust;
    if (!g) return 0;
    const row = ((z - g.z) / g.half) * 0.5 + 0.5;
    if (row <= 0 || row >= 1) return 0;
    const p = g.power[Math.min(47, Math.floor(row * 48))];
    return p * smooth(0, 0.14, row) * smooth(1, 0.86, row) * smooth(g.x + 8, g.x - 6, x) * smooth(g.x - 95, g.x - 55, x);
  }

  // Whether the storm is in the dust, or right at its edge, where the wind still has strength.
  get inWind() {
    const g = this.gust;
    if (!g) return false;
    const { x, z } = this.storm;
    const row = Math.floor((((z - g.z) / g.half) * 0.5 + 0.5) * 48);
    return row >= 2 && row < 46 && x < g.x + 26 && x > g.x - 92 && g.power[row] > 0.3;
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
    g.x += dt * 33;
    for (let r = 0; r < 48; r++) {
      const z = g.z + ((r + 0.5) / 48 - 0.5) * 2 * g.half;
      const k = sim.index(g.x, z);
      if (Math.abs(g.x) < S / 2) g.power[r] *= 1 - dt * 1.5 * smooth(0.25, 0.7, sim.green[k]); // trees break it
      const d = Math.hypot(storm.x - (g.x - 20), storm.z - z);
      if (storm.raining > 0.5 && d < storm.rainRadius) g.power[r] *= 1 - dt * 0.55; // rain settles the dust
    }
    // It dries whatever it crosses.
    const i1 = Math.floor((g.x + S / 2) / sim.cell);
    for (let i = Math.max(1, i1 - 34); i <= Math.min(SN - 2, i1); i++) {
      for (let j = 1; j < SN - 1; j++) {
        const k = j * SN + i;
        if (!sim.land[k] || (sim.wet[k] < 0.01 && sim.green[k] < 0.01)) continue;
        const [x, z] = sim.position(i, j);
        const w = this.windAt(x, z);
        if (w < 0.03) continue;
        sim.wet[k] *= 1 - dt * 0.45 * w;
        if (sim.green[k] < 0.5) sim.green[k] *= 1 - dt * 0.16 * w;
      }
    }
    if (g.x > 430) this.gust = null;
  }

  // ---- landslides and lightning ----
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
    this.tell(how, { village: v, n });
  }

  stepVillage(v, dt) {
    const { sim, storm } = this;
    const cover = smooth(storm.rainRadius + 9, storm.rainRadius * 0.35, Math.hypot(storm.x - v.x, storm.z - v.z));
    const river = sim.river[v.r];
    let change = -RULES.use * (1 + 2.5 * this.windAt(v.x, v.z));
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
    if (v.state === 'dry') v.worry += dt / (RULES.leave * (v.tank < 0.02 ? 0.7 : 1));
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
    if (this.month === 2) {
      // Rain on the hills comes in surges. Forest up there keeps part of it back.
      if (sim.tick % 60 === 0 || this.hold === undefined) this.hold = (sim.meanGreen(-20, -170, 60) + sim.meanGreen(70, -150, 60) + sim.meanGreen(-90, -110, 60)) / 3;
      this.surge = this.surges.reduce((n, g) => n + g.size * smooth(g.at, g.at + 2.5, this.monthTime) * smooth(g.at + g.length, g.at + g.length - 2.5, this.monthTime), 0);
      const amount = RULES.hills * (0.18 + this.surge) * (1 - RULES.hold * this.hold);
      for (let i = 4; i < 58; i++) sim.runoff[i] += amount * dt;
    }
    sim.wind = this.gust ? (x, z) => this.windAt(x, z) : null;
    sim.step(dt);
    for (const d of [...sim.dams]) if (d.pond > 1.15) this.tell('burst', { x: d.x, z: d.z, pond: sim.open(d) });
    for (const v of this.villages) this.stepVillage(v, dt);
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

  get homes() {
    return this.villages.reduce((n, v) => n + v.homes, 0);
  }
}
