// A person steering by thumb: sees things a moment late, holds the thumb a little crooked, and trembles.
import { Careful } from '../src/robot.js';
import { stick } from '../src/stick.js';
import { rng } from '../src/world.js';

const now = (dx, dy) => stick(dx, dy, 0.46);
export const thumb = (map = now, seed = 1) =>
  class Thumb extends Careful {
    constructor(season) {
      super(season);
      this.late = [];
      this.r = rng(seed);
      this.slip = 0;
      this.turned = 0;
    }

    input() {
      const plan = super.input();
      this.late.push(plan);
      const seen = this.late.length > 7 ? this.late.shift() : this.late[0]; // about a quarter of a second
      this.slip += (this.r() - 0.5) * 5 - this.slip * 0.06;
      const idle = !seen.turn && !seen.thrust;
      const { turn, thrust } = idle ? { turn: 0, thrust: 0 } : map(seen.turn * 60 + 7 + this.slip, -seen.thrust * 60);
      return { ...plan, turn, thrust };
    }
  };
