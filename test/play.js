// Lets a computer player live through one whole season.
import { buildHeightfield, Sim, Storm } from '../src/world.js';
import { Season } from '../src/season.js';

export const field = buildHeightfield();
export function make(year = 1) {
  const sim = new Sim(field);
  const storm = new Storm(field, sim);
  return new Season(sim, storm, year);
}
export function play(Player, year = 1) {
  const season = make(year);
  const player = new Player(season);
  const log = [];
  while (!season.over) {
    season.step(player.input(), 1 / 30);
    log.push(...season.events.splice(0).map((e) => e.type));
  }
  console.log(`${Player.name}, year ${year}: ${season.homes} of 39 homes`);
  return { season, log };
}
