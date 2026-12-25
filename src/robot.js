// Computer players. The careful one is used by `?auto`; the others exist to prove that careless play goes badly.
import { clamp, coastZ, riverX } from './world.js';

const steer = (storm, gx, gz, stop = 7) => {
  const want = Math.atan2(gx - storm.x, -(gz - storm.z));
  const diff = Math.atan2(Math.sin(want - storm.yaw), Math.cos(want - storm.yaw));
  const far = Math.hypot(gx - storm.x, gz - storm.z);
  return { far, turn: far < stop ? 0 : clamp(diff * 2, -1, 1), thrust: far < stop ? 0 : Math.abs(diff) > (far < 60 ? 0.5 : 1.2) ? 0.15 : clamp(far / 26, 0.25, 1) }; // slow near a place that is not ahead, or it would circle it
};

export class Careful {
  constructor(season) {
    this.season = season;
    this.filling = true;
  }

  input() {
    const { storm, villages, inWind } = this.season;
    const plan = this.plan();
    // Turn the hot wind into rain on the way past, but never above a village.
    if (inWind && storm.water > 0.42 && !villages.some((v) => Math.hypot(v.x - storm.x, v.z - storm.z) < 28)) plan.strike = true;
    return plan;
  }

  // The one habit: floods belong to the last month.
  get wary() {
    return this.season.month === 2;
  }

  get enough() {
    return 0.74;
  }

  plan() {
    const { storm, sim, villages, month, monthTime } = this.season;
    const go = (x, z, rest = {}) => {
      const s = steer(storm, x, z);
      return { turn: s.turn, thrust: s.thrust, rain: false, strike: false, far: s.far, ...rest };
    };
    // Open a landslide early, while little water is behind it.
    const dam = sim.dams[0];
    if (dam && storm.charge > 0.75) {
      const g = go(dam.x, dam.z);
      return { ...g, strike: g.far < 22 && storm.charge >= 1 };
    }
    if (this.wary) {
      const next = this.season.floods.find((g) => monthTime < g.at + g.length + 9);
      let crest = 0;
      sim.river.forEach((r, i) => (crest = r > sim.river[crest] ? i : crest));
      const high = sim.river[crest] > 0.8;
      const sunk = villages.filter((v) => v.homes && v.tank > 0.95).sort((a, b) => b.tank - a.tank)[0];
      if (storm.water > 0.9) this.dump = true;
      if (storm.water < 0.12) this.dump = false;
      const side = storm.x > riverX(storm.z) ? 1 : -1;
      const drop = () => go(clamp(riverX(storm.z) + side * 95, -150, 150), storm.z, { rain: Math.abs(storm.x - riverX(storm.z)) > 58 });
      if (this.dump && (high || sunk || next)) return drop();
      if (sunk && !high) return go(sunk.x, sunk.z);
      if (high) return go(riverX(-300 + crest * 3.23), clamp(-300 + crest * 3.23 + 14, -130, 130));
      // Get empty before the next one arrives.
      if (next && monthTime > next.at - 14) return storm.water > 0.15 ? drop() : go(riverX(-125), -125);
    }
    if (this.filling && storm.water > 0.95) this.filling = false;
    if (!this.filling && storm.water < 0.06) this.filling = true;
    if (this.filling) {
      const wet = sim.river.findIndex((r, i) => r > 0.55 && i > 40);
      if (month > 0 && wet > 0 && storm.z < 60) return go(riverX(-300 + wet * 3.23), -300 + wet * 3.23);
      return go(storm.x, coastZ(storm.x) + 42);
    }
    // Stay with one village until its tank is well filled.
    const driest = villages.filter((v) => v.homes).sort((a, b) => a.tank - b.tank)[0];
    if (this.care && this.care.tank > this.enough) this.care = null;
    if (!this.care && driest && driest.tank < 0.42) this.care = driest;
    if (this.care) {
      const g = go(this.care.x, this.care.z);
      return { ...g, rain: g.far < 24 };
    }
    // All fine: grow forest on the slopes above the river.
    const spots = [[-42, -20], [0, -46], [60, 62], [20, 64], [-20, -165], [60, -150], [-85, -110], [-70, 40], [95, 10]];
    const bare = spots.find(([x, z]) => sim.meanGreen(x, z, 26) < 0.7);
    if (!bare) return go(storm.x, coastZ(storm.x) + 42);
    const g = go(...bare);
    return { ...g, rain: g.far < 22 };
  }
}

// Waters whichever village is driest and nothing else: no forests, no lightning, no drinking floods.
export class Simple {
  constructor(season) {
    this.season = season;
    this.filling = true;
  }

  input() {
    const { storm, villages } = this.season;
    if (storm.water > 0.95) this.filling = false;
    if (storm.water < 0.05) this.filling = true;
    if (this.care && this.care.tank > 0.7) this.care = null;
    const driest = villages.filter((v) => v.homes).sort((a, b) => a.tank - b.tank)[0];
    if (!this.care && driest && driest.tank < 0.4) this.care = driest;
    const goal = this.filling || !this.care ? [storm.x, coastZ(storm.x) + 42] : [this.care.x, this.care.z];
    const s = steer(storm, ...goal);
    return { turn: s.turn, thrust: s.thrust, rain: !this.filling && !!this.care && s.far < 24, strike: false };
  }
}

// Rains on everything, all the time, and strikes whenever it can.
export class Careless {
  constructor(season) {
    this.season = season;
    this.filling = true;
    this.lane = 0;
  }

  input() {
    const { storm } = this.season;
    if (storm.water > 0.95) this.filling = false;
    if (storm.water < 0.05) this.filling = true;
    const lanes = [[40, 120], [10, 18], [0, -96], [-90, -60], [-80, 90], [90, -20]];
    const [x, z] = this.filling ? [storm.x, coastZ(storm.x) + 42] : lanes[this.lane % lanes.length];
    const s = steer(storm, x, z);
    if (!this.filling && s.far < 10) this.lane++;
    return { turn: s.turn, thrust: s.thrust, rain: !this.filling, strike: true };
  }
}

// Reads the year and does what it asks for.
export class Wise extends Careful {
  get wary() {
    return this.season.pouring || (this.season.soaked && this.season.month === 1);
  }

  // When several are thirsty, each gets a little.
  get enough() {
    return this.season.villages.filter((v) => v.homes && v.tank < 0.3).length > (this.care?.tank < 0.3 ? 1 : 0) ? 0.45 : 0.74;
  }

  plan() {
    const { storm, sim, villages, gust, blaze } = this.season;
    const lived = villages.filter((v) => v.homes);
    const go = (x, z, rest = {}) => ({ rain: false, strike: false, ...steer(storm, x, z), ...rest });
    const drink = () => go(storm.x, coastZ(storm.x) + 42);
    if (sim.dams.length && storm.charge > 0.75) {
      // The fullest one first.
      const dam = [...sim.dams].sort((a, b) => b.pond - a.pond)[0];
      const g = go(dam.x, dam.z);
      return { ...g, strike: g.far < 22 && storm.charge >= 1 };
    }
    if (lived.some((v) => v.state === 'flood')) return super.plan();
    // A cracking slope that can still be reached: grow trees on it.
    const crack = this.season.cracks.filter((c) => c.left > Math.hypot(c.x - storm.x, c.z - storm.z) / 50 + 1.5).sort((a, b) => a.left - b.left)[0];
    if (crack && storm.water > 0.12) {
      const g = go(crack.x, crack.z);
      return { ...g, rain: g.far < 24 };
    }
    // Water for people first, unless the fire is at their doors.
    const least = Math.min(...lived.map((v) => v.tank));
    if (blaze && least > (blaze.far < 24 ? 0.14 : 0.28) && blaze.far < 60) {
      if (storm.water < 0.05) this.refill = true;
      if (storm.water > 0.5) this.refill = false;
      if (this.refill) return drink();
      const g = go(blaze.x, blaze.z);
      return { ...g, rain: g.far < storm.rainRadius };
    }
    if (gust?.great && gust.x < 60) {
      // Be heavy when it comes, and break it just west of whoever has least.
      if (gust.x < -170 && storm.water < 0.9) return drink();
      const next = lived.filter((v) => v.x > gust.x - 40).sort((a, b) => a.tank - b.tank)[0];
      if (next && storm.water > 0.4 && storm.charge > 0.6) return go(Math.max(gust.x + 8, next.x - 34), next.z);
    }
    return super.plan();
  }
}

export class Idle {
  input() {
    return { turn: 0, thrust: 0, rain: false, strike: false };
  }
}
