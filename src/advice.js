// The line of advice at the foot of the screen: what to do about whatever matters most right now.
// `known` counts what the player has already done, so that advice fades once it is learned.
import { RULES } from './season.js';

export const newKnown = () => ({ move: 0, rain: 0, lift: 0, strike: 0, broke: 0 });

export function notice(season, known) {
  const { storm, pouring } = season;
  if (Math.hypot(storm.vx, storm.vz) > 20) known.move++;
  if (storm.raining > 0.5) known.rain++;
  if (storm.source === 'flood' || (pouring && storm.source === 'river')) known.lift++;
}

export function advise(season, known, touch = false) {
  const { storm, villages, sim, month, monthTime, pouring } = season;
  const from = (p) => Math.hypot(p.x - storm.x, p.z - storm.z);
  const nearest = (list) => [...list].sort((a, b) => from(a) - from(b))[0];
  const lived = villages.filter((v) => v.homes);
  const raining = storm.raining > 0.3;
  const full = storm.water > 0.97;
  const TOO_FULL = 'You are too full to drink the flood. Rain it out on dry land first';

  if (known.move < 14) return touch ? 'Drag on the left to move' : 'Arrow keys to move';

  const flooded = nearest(lived.filter((v) => v.state === 'flood'));
  if (flooded) {
    const here = from(flooded) < storm.rainRadius * 0.9;
    if (here && raining) return `Stop raining. ${flooded.name} is flooding`;
    if (full) return TOO_FULL;
    if (known.lift < 60) return here ? 'Stay here without raining. You are drinking the flood' : `${flooded.name} is flooding. Hover over it without raining`;
  }

  if (storm.water < 0.06 && !storm.source) return month < 2 ? 'You are empty. Drink from the sea' : 'You are empty. Drink from the river';

  const dam = nearest(sim.dams);
  if (dam && from(dam) < 30) {
    if (storm.charge >= 1) return touch ? 'Tap the lightning' : 'Press E to strike the rocks';
    return storm.water > 0.35 ? 'Stay here. Lightning is gathering' : 'Lightning gathers slowly in a small cloud. Drink more';
  }

  const crack = nearest(season.cracks);
  if (crack && storm.water > 0.05) {
    if (from(crack) < 26) return raining ? 'Keep raining. The trees are taking hold' : touch ? 'Hold on the right to rain on the slope' : 'Hold Space to rain on the slope';
    if (from(crack) < crack.left * 45) return 'Fly to the Slope cracking sign and rain on it';
  }
  if (season.blaze && season.blaze.far < 60) {
    if (storm.water < 0.12) return 'Fill up, then rain on the fire';
    if (from(season.blaze) > storm.rainRadius) return `Fly to the fire near ${season.blaze.near} and rain on it`;
    if (!raining) return touch ? 'Hold on the right to rain on the fire' : 'Hold Space to rain on the fire';
  }

  if (season.gust && known.broke < 2 && storm.charge >= 1) {
    if (season.inWind) {
      if (storm.water < RULES.heavy) return 'Your cloud is too thin to break this wind. Get out of the dust';
      if (nearest(lived) && from(nearest(lived)) < 24) return 'Move off the village, then strike the wind';
      return touch ? 'Tap the lightning. It turns this wind into rain' : 'Press E. Lightning turns this wind into rain';
    }
    if (storm.water > 0.5 && season.gust.x < 120) return 'Fly into the dust and strike it with lightning';
  }

  const near = nearest(lived);
  const over = near && from(near) < 40;
  if (over && near.tank > 0.86 && raining) return `Stop. ${near.name} is full`;
  if (known.rain < 16 && storm.water > 0.3) {
    if (over && near.tank < 0.5) return touch ? 'Hold on the right to rain' : 'Hold Space to rain';
    const driest = [...lived].sort((a, b) => a.tank - b.tank)[0];
    if (driest && !over) return `Go to ${driest.name}. It has the least water`;
  }
  if (dam && !known.strike) return 'Fly to the River blocked sign and strike it with lightning';

  if (pouring && known.lift < 60) {
    const high = Math.max(...sim.river) > 0.8;
    const soon = season.floods.some((g) => monthTime > g.at - 8 && monthTime < g.at + g.length);
    if ((high || soon) && storm.water > 0.7) return 'A flood is coming. Rain yourself empty on dry land, away from the river';
    if (high) return 'Hover over the river without raining and you will drink it';
  }
  return '';
}
