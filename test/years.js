// One kind of year, played by several computer players in a valley that has seen a careful first year.
import { field } from './play.js';
import { YEARS, newValley, begin, turn } from '../src/valley.js';
import { Careful } from '../src/robot.js';

function live(valley, Player, kinds) {
  const { season } = begin(field, valley, kinds && { kinds });
  const player = new Player(season);
  while (!season.over) {
    season.step(player.input(), 1 / 30);
    season.events.length = 0;
  }
  return season;
}
let old;
// The mean number of homes left of 39, over two valleys.
export function homes(kind, Player) {
  if (!old) {
    const first = newValley(1);
    old = { ...turn(first, live(first, Careful, [])), homes: [13, 13, 13], year: 3 };
  }
  const n = [1, 2].map((seed) => live({ ...old, seed }, Player, [kind]).homes);
  console.log(`${kind}, ${Player.name}: ${n.join(' and ')} of 39 homes`);
  return (n[0] + n[1]) / 2;
}
// A whole valley. Returns how many homes were lost in each year, and how many are left.
export function valley(seed, Player) {
  let now = newValley(seed);
  const lost = [];
  let left = 0;
  for (let y = 0; y < YEARS; y++) {
    const season = live(now, Player);
    lost.push(season.villages.reduce((n, v) => n + v.left + v.washed + v.burnt, 0));
    left = season.homes;
    if (!left) break;
    now = turn(now, season);
  }
  console.log(`valley ${seed}, ${Player.name}: lost ${lost.join(', ')}, ${left} homes left`);
  return { lost, left };
}
