// The valley and its weather simulation. No rendering in here, so it can be tested in Node.

export const W = 1024; // terrain width in world units
export const HN = 512; // height map resolution
export const S = 640; // simulated (playable) width
export const SN = 256; // simulation resolution
export const RN = 160; // river segments, north to south
export const BOUNDS = { x: 205, north: -245, south: 330 };

// Balance, per second.
export const TUNE = { rainCost: 0.075, seaFill: 0.25, riverFill: 0.095, leak: 0.003, soak: 1.5, grow: 0.6, creep: 0.05, runoff: 0.02, flow: 30, spring: 0.0012 };

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PERM = (() => {
  const r = rng(20);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  return Uint8Array.from([...p, ...p]);
})();

const GX = Float64Array.from({ length: 16 }, (_, i) => Math.cos(i * 0.392699));
const GY = Float64Array.from({ length: 16 }, (_, i) => Math.sin(i * 0.392699));

// Gradient noise, about -1..1. `period` (a whole number) makes it tile.
export function noise2(x, y, period = 256) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const x0 = (((xi % period) + period) % period) & 255;
  const x1 = ((((xi + 1) % period) + period) % period) & 255;
  const y0 = (((yi % period) + period) % period) & 255;
  const y1 = ((((yi + 1) % period) + period) % period) & 255;
  const a = PERM[PERM[x0] + y0] & 15;
  const b = PERM[PERM[x1] + y0] & 15;
  const c = PERM[PERM[x0] + y1] & 15;
  const d = PERM[PERM[x1] + y1] & 15;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const p = GX[a] * xf + GY[a] * yf;
  const q = GX[b] * (xf - 1) + GY[b] * yf;
  const r = GX[c] * xf + GY[c] * (yf - 1);
  const s = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  const top = p + (q - p) * u;
  return (top + (r + (s - r) * u - top) * v) * 1.5;
}

export function fbm(x, y, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x, y) * amp;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 9.7;
    amp *= 0.5;
  }
  return sum;
}

function ridged(x, y) {
  let sum = 0;
  let amp = 0.55;
  for (let i = 0; i < 5; i++) {
    const n = 1 - Math.abs(noise2(x, y));
    sum += n * n * amp;
    x = x * 2.07 + 31.3;
    y = y * 2.07 + 12.9;
    amp *= 0.46;
  }
  return sum;
}

export const riverX = (z) => 42 * Math.sin(z * 0.0115 + 0.6) + 20 * Math.sin(z * 0.027 + 1.9);
export const coastZ = (x) => 196 + 14 * Math.sin(x * 0.021) + 9 * Math.sin(x * 0.05 + 2);

export function rawHeight(x, z) {
  const c = coastZ(x) - z; // above zero is inland
  const dx = Math.abs(x - riverX(z));
  let h = c > 0 ? 1.6 * (1 - Math.exp(-c / 12)) + c * 0.06 : Math.max(-20, c * 0.17);
  const inland = smooth(0, 70, c);
  h += inland * smooth(12, 75, dx) * (9 * fbm(x * 0.011, z * 0.011) + 3.5);
  const wall = smooth(130, 330, Math.abs(x) + 34 * noise2(z * 0.011, x * 0.004 + 5));
  h += inland * wall * (26 + 112 * ridged(x * 0.0062 + 3, z * 0.0062));
  const north = smooth(-225, -430, z + 30 * noise2(x * 0.012, 8.5));
  h += north * (24 + 135 * ridged(x * 0.0055, z * 0.0055 + 7)) * smooth(-20, 130, dx);
  h -= smooth(0, 90, c) * 4.8 * Math.exp(-((dx / 8.5) ** 2));
  return h;
}

const beside = (name, z, side) => ({ name, x: riverX(z) + side * 34, z });
export const VILLAGES = [beside('Devghat', -96, 1), beside('Amrai', 18, -1), beside('Retigaon', 122, 1)];
export const TANK = { radius: 7.6, depth: 3.4 };
VILLAGES.forEach((v, i) => (v.turn = [0.35, -0.2, 0.75][i]));
// Distance from the middle of a square tank with slightly soft corners.
const square = (x, z, turn) => {
  const a = Math.abs(x * Math.cos(turn) + z * Math.sin(turn));
  const b = Math.abs(z * Math.cos(turn) - x * Math.sin(turn));
  return (a ** 7 + b ** 7) ** (1 / 7);
};

// Height map plus helpers. Texel centres match GPU texture sampling.
export function buildHeightfield() {
  const h = new Float32Array(HN * HN);
  const cell = W / HN;
  for (let j = 0; j < HN; j++) {
    for (let i = 0; i < HN; i++) h[j * HN + i] = rawHeight((i + 0.5) * cell - W / 2, (j + 0.5) * cell - W / 2);
  }
  for (const v of VILLAGES) {
    v.ground = Math.max(3.2, rawHeight(v.x, v.z));
    for (let j = 0; j < HN; j++) {
      for (let i = 0; i < HN; i++) {
        const dx = (i + 0.5) * cell - W / 2 - v.x;
        const dz = (j + 0.5) * cell - W / 2 - v.z;
        const d = Math.hypot(dx, dz);
        if (d > 44) continue;
        const k = j * HN + i;
        // A shallow bowl, so that spilled water stays among the houses.
        h[k] = lerp(h[k], v.ground + 0.9 * smooth(12, 30, d), smooth(44, 24, d));
        h[k] -= TANK.depth * smooth(TANK.radius, TANK.radius - 2.6, square(dx, dz, v.turn));
      }
    }
  }
  const at = (x, z) => {
    const u = clamp((x + W / 2) / cell - 0.5, 0, HN - 1.001);
    const v = clamp((z + W / 2) / cell - 0.5, 0, HN - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const k = j * HN + i;
    return lerp(lerp(h[k], h[k + 1], u - i), lerp(h[k + HN], h[k + HN + 1], u - i), v - j);
  };
  const normal = (x, z) => {
    const e = cell;
    const nx = at(x - e, z) - at(x + e, z);
    const nz = at(x, z - e) - at(x, z + e);
    const l = Math.hypot(nx, 2 * e, nz);
    return [nx / l, (2 * e) / l, nz / l];
  };
  return { h, at, normal, cell };
}

// River centre line: x, z and dry bed height, always running downhill to the sea.
export function buildRiver(field) {
  const pts = [];
  let bed = Infinity;
  for (let i = 0; i < RN; i++) {
    const t = i / (RN - 1);
    const z = lerp(-300, 214, t);
    const x = riverX(z);
    bed = Math.min(bed, field.at(x, z));
    pts.push({ x, z, bed: Math.max(bed, -1.2) });
  }
  return pts;
}

export const riverIndex = (z) => clamp(Math.round(((z + 300) / 514) * (RN - 1)), 0, RN - 1);

export class Sim {
  constructor(field) {
    const n = SN * SN;
    this.field = field;
    this.wet = new Float32Array(n);
    this.green = new Float32Array(n);
    this.ash = new Float32Array(n);
    this.fire = new Map(); // cell to seconds left
    this.dice = rng(4);
    this.land = new Uint8Array(n); // 0 sea, 1 land, 2 the valley itself
    this.fertility = new Float32Array(n);
    this.pixels = new Uint8Array(n * 4).fill(255);
    this.runoff = new Float32Array(RN);
    this.river = new Float32Array(RN); // about 0.6 is a healthy river, above 1 it leaves its banks
    this.next = new Float32Array(RN);
    this.wind = null; // the season lends its wind here, for the fires
    this.dams = [];
    this.banks = [];
    this.tick = 0;
    this.cover = 0; // share of the valley that is green
    this.spread = 3.8; // how fast a fire runs
    this.damp = 0; // 1: rain is falling everywhere, and fires die
    this.wave = 14; // how much of the river is swept by a dam that opens
    this.valley = 0;
    this.part = [0, 0, 0, 0];
    this.cell = S / SN;
    for (let j = 0; j < SN; j++) {
      for (let i = 0; i < SN; i++) {
        const k = j * SN + i;
        const [x, z] = this.position(i, j);
        const h = field.at(x, z);
        if (h > 0.4) {
          this.land[k] = Math.abs(x) < 175 && z > -225 && h < 48 && field.normal(x, z)[1] > 0.72 ? 2 : 1;
          if (this.land[k] === 2) this.valley++;
          const d = Math.abs(x - riverX(z));
          if (d < 24 && z > -290) this.banks.push([k, riverIndex(z), 1 - d / 24]);
        }
        this.fertility[k] = 0.75 + 0.5 * noise2(x * 0.03, z * 0.03);
      }
    }
    this.paint();
  }

  // Adds up the green once, for a valley that does not begin bare.
  count() {
    this.part.fill(0);
    for (let j = 1; j < SN - 1; j++) for (let i = 1; i < SN - 1; i++) if (this.land[j * SN + i] === 2) this.part[(j - 1) & 3] += this.green[j * SN + i];
    this.cover = this.part.reduce((a, b) => a + b) / this.valley;
    this.paint();
  }

  position(i, j) {
    return [(i + 0.5) * this.cell - S / 2, (j + 0.5) * this.cell - S / 2];
  }

  index(x, z) {
    const i = clamp(Math.floor((x + S / 2) / this.cell), 0, SN - 1);
    const j = clamp(Math.floor((z + S / 2) / this.cell), 0, SN - 1);
    return j * SN + i;
  }

  greenAt(x, z) {
    return this.green[this.index(x, z)];
  }

  // Calls back with every land cell in a disc and how central it is, 0..1.
  disc(x, z, radius, visit) {
    const { cell, land } = this;
    const i0 = Math.max(0, Math.floor((x - radius + S / 2) / cell));
    const i1 = Math.min(SN - 1, Math.ceil((x + radius + S / 2) / cell));
    const j0 = Math.max(0, Math.floor((z - radius + S / 2) / cell));
    const j1 = Math.min(SN - 1, Math.ceil((z + radius + S / 2) / cell));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * SN + i;
        if (!land[k]) continue;
        const [px, pz] = this.position(i, j);
        const f = 1 - ((px - x) ** 2 + (pz - z) ** 2) / (radius * radius);
        if (f > 0) visit(k, f, pz, px);
      }
    }
  }

  meanGreen(x, z, radius) {
    let sum = 0;
    let all = 0;
    this.disc(x, z, radius, (k) => {
      sum += Math.min(1, this.green[k] / 0.7);
      all++;
    });
    return all ? sum / all : 0;
  }

  // Dry ground drinks rain. Soaked ground sheds it into the river, and forest holds most of it back.
  rain(x, z, radius, dt) {
    const { wet, green, runoff } = this;
    this.disc(x, z, radius, (k, f, pz) => {
      runoff[riverIndex(pz)] += f * dt * TUNE.runoff * (0.12 + smooth(0.35, 0.95, wet[k])) * (1 - 0.7 * green[k]);
      wet[k] = Math.min(1, wet[k] + f * TUNE.soak * dt);
    });
  }

  // Lifts water out of the river under the storm. Returns how much there was to take, 0..1.
  sip(x, z, radius, dt) {
    let had = 0;
    const seg = 514 / (RN - 1);
    const reach = Math.ceil(radius / seg);
    const c = riverIndex(z);
    for (let i = Math.max(0, c - reach); i <= Math.min(RN - 1, c + reach); i++) {
      const rz = -300 + i * seg;
      if (Math.hypot(riverX(rz) - x, rz - z) > radius || this.river[i] < 0.12) continue;
      had = Math.max(had, Math.min(1, this.river[i]));
      this.river[i] = Math.max(0.12, this.river[i] - dt * 0.75);
    }
    for (const d of this.dams) if (Math.hypot(d.x - x, d.z - z) < radius + 25) d.pond = Math.max(0, d.pond - dt * 0.09);
    return had;
  }

  block(z) {
    const i = riverIndex(z);
    const dam = { i, x: riverX(z), z, pond: 0, age: 0 };
    this.dams.push(dam);
    return dam;
  }

  // Everything held back comes down at once.
  open(dam) {
    this.dams.splice(this.dams.indexOf(dam), 1);
    for (let i = dam.i; i < Math.min(RN, dam.i + this.wave); i++) this.river[i] += dam.pond * 1.5;
    return dam.pond;
  }

  ignite(x, z, radius) {
    let lit = 0;
    this.disc(x, z, radius, (k) => {
      if (this.green[k] > 0.3 && this.wet[k] < 0.3) {
        this.fire.set(k, 3.5);
        lit++;
      }
    });
    return lit;
  }

  burn(dt) {
    const { fire, wet, green, ash } = this;
    for (const [k, left] of [...fire]) {
      green[k] = Math.max(0, green[k] - dt * 0.3);
      ash[k] = Math.min(1, ash[k] + dt * 0.5);
      if (left - dt <= 0 || wet[k] > 0.45) {
        fire.delete(k);
        continue;
      }
      fire.set(k, left - dt);
      // Wind feeds a fire and carries it east.
      const gale = this.wind ? this.wind(...this.position(k % SN, Math.floor(k / SN))) : 0;
      if (fire.size > 2600 || this.dice() > dt * this.spread * (1 - 0.95 * this.damp) * (1 + 1.6 * gale)) continue;
      const n = gale > 0.2 && this.dice() < 0.6 ? k + 1 : k + [1, -1, SN, -SN][Math.floor(this.dice() * 4)];
      if (!fire.has(n) && green[n] > 0.35 && wet[n] < 0.3) fire.set(n, 3.5);
    }
  }

  // The ground changes slowly, so every fourth row is updated each step, with four times the time.
  step(dt) {
    const { wet, green, land, fertility, ash } = this;
    this.tick++;
    const turn = [0, 2, 1, 3][this.tick & 3];
    const t = dt * 4;
    const seep = Math.min(0.5, t * 0.5);
    let sum = 0;
    for (let j = 1 + turn; j < SN - 1; j += 4) {
      let row = 0;
      for (let k = j * SN + 1, end = k + SN - 2; k < end; k++) {
        const kind = land[k];
        if (!kind) continue;
        let w = wet[k];
        let g = green[k];
        const beside = wet[k - 1] + wet[k + 1] + wet[k - SN] + wet[k + SN];
        if (w === 0 && beside === 0) {
          if (kind === 2) sum += g;
          continue;
        }
        if (w > 0.1) {
          // Green creeps into small gaps next to it.
          const near = (green[k - 1] + green[k + 1] + green[k - SN] + green[k + SN]) * 0.25;
          if (near > 0.35) g += t * TUNE.creep * near;
        }
        w += (beside * 0.25 - w) * seep;
        if (w > 0.2) {
          g += t * TUNE.grow * (w - 0.2) * fertility[k] * (1.08 - g);
          if (ash[k] > 0) ash[k] = Math.max(0, ash[k] - t * 0.12);
        }
        if (g > 1) g = 1;
        if (kind === 2) {
          row += g * w;
          sum += g;
        }
        green[k] = g;
        w -= t * 0.016 * (1 - g * 0.5);
        wet[k] = w > 0.001 ? w : 0;
      }
      // Wet forest lets its water go slowly, which keeps the river alive between rains.
      const z = ((j + 0.5) * S) / SN - S / 2;
      if (row && z > -300 && z < 200) this.runoff[riverIndex(z)] += row * TUNE.spring * t;
    }
    this.part[turn] = sum;
    this.cover = (this.part[0] + this.part[1] + this.part[2] + this.part[3]) / this.valley;
    if (this.fire.size) this.burn(dt);
    this.flow(dt);
    for (const [k, r, f] of this.banks) if (this.river[r] > 0.3) wet[k] = Math.max(wet[k], Math.min(0.75, this.river[r]) * f);
  }

  flow(dt) {
    const { river, next, runoff } = this;
    const shift = (TUNE.flow * dt * (RN - 1)) / 514;
    for (let i = 0; i < RN; i++) {
      const from = i - shift;
      const a = Math.floor(from);
      const t = from - a;
      const up = a < 0 ? 0 : river[a];
      next[i] = lerp(up, river[Math.max(0, a + 1)] * (a + 1 < 0 ? 0 : 1), t) * (1 - dt * 0.035) + runoff[i];
      runoff[i] = 0;
    }
    for (const d of this.dams) {
      d.age += dt;
      d.pond += river[d.i - 1] * dt * 0.075;
      next[d.i] = 0;
      for (let i = Math.max(0, d.i - 22); i < d.i; i++) next[i] = Math.max(next[i], d.pond * 1.25 * (1 - (d.i - i) / 30));
    }
    river.set(next);
  }

  // Once a good season ends, the last bare patches close up.
  flourish() {
    for (let k = 0; k < this.green.length; k++) if (this.land[k] === 2 && this.ash[k] < 0.3) this.green[k] = Math.max(this.green[k], 0.7 + 0.2 * this.fertility[k]);
  }

  // Copies the state into the texture read by the shaders.
  paint() {
    const { wet, green, ash, fire, pixels } = this;
    for (let k = 0, p = 0; k < wet.length; k++, p += 4) {
      pixels[p] = wet[k] * 255;
      pixels[p + 1] = green[k] * 255;
      pixels[p + 2] = 0;
      pixels[p + 3] = ash[k] * 255;
    }
    for (const [k, left] of fire) pixels[k * 4 + 2] = Math.min(255, left * 73);
  }
}

// The player. Input: turn -1..1, thrust -1..1, rain true/false.
export class Storm {
  constructor(field, sim) {
    this.field = field;
    this.sim = sim;
    this.x = 6;
    this.z = 262;
    this.vx = 0;
    this.vz = 0;
    this.yaw = 0; // 0 faces north
    this.turn = 0;
    this.water = 0.42;
    this.charge = 0; // lightning is ready at 1
    this.y = 44;
    this.raining = 0; // eased 0..1
    this.drinking = 0;
    this.source = ''; // what it is drinking from
  }

  get radius() {
    return 15 + 22 * Math.sqrt(this.water);
  }

  get rainRadius() {
    return this.radius * 1.08;
  }

  step(input, dt, gust = 0) {
    const { sim, field } = this;
    this.turn += (input.turn - this.turn) * Math.min(1, dt * 5);
    this.yaw += this.turn * 1.45 * dt;
    const speed = input.thrust > 0 ? 54 : 28;
    const ease = Math.min(1, dt * 1.7);
    this.vx += (Math.sin(this.yaw) * input.thrust * speed + gust * 46 - this.vx) * ease;
    this.vz += (-Math.cos(this.yaw) * input.thrust * speed - this.vz) * ease;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const push = (v, lo, hi) => (v < lo ? lo + (v - lo) * Math.exp(-dt * 6) : v > hi ? hi + (v - hi) * Math.exp(-dt * 6) : v);
    this.x = push(this.x, -BOUNDS.x, BOUNDS.x);
    this.z = push(this.z, BOUNDS.north, BOUNDS.south);

    const ground = Math.max(0, field.at(this.x, this.z), field.at(this.x + this.vx * 0.8, this.z + this.vz * 0.8));
    this.y += (ground + 40 + this.radius * 0.28 - this.y) * Math.min(1, dt * 1.6);

    const overSea = field.at(this.x, this.z) < 0;
    const canRain = input.rain && this.water > 0.02;
    this.raining += ((canRain ? 1 : 0) - this.raining) * Math.min(1, dt * 5);
    let gain = -TUNE.leak - gust * 0.13;
    this.source = '';
    if (canRain) {
      gain -= TUNE.rainCost;
      sim.rain(this.x, this.z, this.rainRadius, dt * this.raining);
    } else if (this.water < 0.995) {
      if (overSea) {
        gain += TUNE.seaFill;
        this.source = 'sea';
      } else {
        const had = sim.sip(this.x, this.z, this.radius * 0.9, dt);
        if (had > 0.15) {
          gain += TUNE.riverFill * had;
          this.source = 'river';
        }
      }
    }
    this.drinking += ((this.source ? 1 : 0) - this.drinking) * Math.min(1, dt * 3);
    this.water = clamp(this.water + gain * dt);
    this.charge = clamp(this.charge + dt * (this.water > 0.35 ? 0.11 : 0.03));
    return overSea;
  }
}
