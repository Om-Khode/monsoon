// One valley over many years: what kind of year comes next, and what stays from the last. Nothing is drawn here.
import { HOMES, Season } from './season.js';
import { Sim, Storm, SN, clamp, rng } from './world.js';

export const KINDS = {
  late: { name: 'Late rains', line: 'The tanks are nearly empty. You cannot reach everyone first, so choose.' },
  burst: { name: 'Cloudburst', line: 'Floods come in the very first month. Stay empty and drink the water away.' },
  fire: { name: 'Fire year', line: 'Dry storms will strike the forest. Keep water ready and rain on the flames.' },
  broken: { name: 'Broken hills', line: 'Bare slopes will fall, sometimes two at once. Keep your lightning for them.' },
  wind: { name: 'Great wind', line: 'One hot wind will cover the whole valley. Old forest is your best shield.' },
};

// The kinds are dealt like cards: all five before any returns. Neighbours may come in the same year, so they are
// never the same, and never late rains with a cloudburst: those two ask for opposite things.
const clash = (a, b) => a === b || (a === 'late' && b === 'burst') || (a === 'burst' && b === 'late');
function card(seed, i) {
  const names = Object.keys(KINDS);
  let last = null;
  let deck = names;
  for (let d = 0; d <= Math.floor(i / names.length); d++) {
    const r = rng(seed * 31 + d * 101 + 7);
    do {
      deck = [...names];
      for (let k = deck.length - 1; k > 0; k--) {
        const j = Math.floor(r() * (k + 1));
        [deck[k], deck[j]] = [deck[j], deck[k]];
      }
    } while (deck.some((name, k) => clash(name, k ? deck[k - 1] : last)));
    last = deck.at(-1);
  }
  return deck[i % names.length];
}
export function kindsFor(seed, year) {
  if (year < 2) return [];
  if (year < 4) return [card(seed, year - 2)];
  const first = 2 + (year - 4) * 2;
  return [card(seed, first), card(seed, first + 1)];
}

export const newValley = (seed = 1 + Math.floor(Math.random() * 1e6)) => ({ seed, year: 1, homes: [HOMES, HOMES, HOMES], green: null });

export function begin(field, valley, kinds = kindsFor(valley.seed, valley.year)) {
  const sim = new Sim(field);
  if (valley.green) sim.green.set(valley.green);
  sim.count();
  const storm = new Storm(field, sim);
  return { sim, storm, season: new Season(sim, storm, valley.year, { seed: valley.seed, kinds, homes: valley.homes }) };
}

// How many families come to each village after this year.
function newcomers(season) {
  const lost = (v) => v.left + v.washed + v.burnt;
  const quiet = season.villages.every((v) => !lost(v));
  return season.villages.map((v) => {
    if (!v.homes) return quiet ? 2 : 0; // word gets around
    if (lost(v)) return 0;
    const crop = season.sim.meanGreen(v.x, v.z, 42);
    return Math.min(HOMES - v.homes, crop > 0.72 ? 2 : crop > 0.4 ? 1 : 0);
  });
}

// The valley as the next monsoon will find it. When nobody is left, that is a new valley.
export function turn(valley, season) {
  if (!season.homes) return newValley();
  const { green, ash, land, fertility } = season.sim;
  const next = new Float32Array(green.length);
  // The dry months thin the forest. It lasts on good soil.
  for (let k = 0; k < next.length; k++) {
    if (!land[k] || green[k] < 0.45 || ash[k] > 0.3) continue;
    if (fertility[k] > 0.7) next[k] = green[k] * 0.85;
  }
  const come = newcomers(season);
  return { seed: valley.seed, year: valley.year + 1, homes: season.villages.map((v, i) => v.homes + come[i]), green: next, come };
}

// Two cells to a byte, then text, so that it fits in the browser's small store.
export function pack({ seed, year, homes, green }) {
  let text = '';
  if (green) for (let k = 0; k < green.length; k += 2) text += String.fromCharCode((Math.round(clamp(green[k]) * 15) << 4) | Math.round(clamp(green[k + 1]) * 15));
  return JSON.stringify({ v: 1, seed, year, homes, green: btoa(text) });
}
export function unpack(text) {
  try {
    const { v, seed, year, homes, green } = JSON.parse(text);
    const fine = v === 1 && Number.isInteger(seed) && Number.isInteger(year) && year > 0 && homes.length === 3 && homes.every((h) => Number.isInteger(h) && h >= 0 && h <= HOMES) && homes.some((h) => h);
    if (!fine) return null;
    const bytes = atob(green);
    if (bytes.length && bytes.length !== (SN * SN) / 2) return null;
    const cells = bytes.length ? new Float32Array(SN * SN) : null;
    for (let k = 0; k < bytes.length; k++) {
      const b = bytes.charCodeAt(k);
      cells[k * 2] = (b >> 4) / 15;
      cells[k * 2 + 1] = (b & 15) / 15;
    }
    return { seed, year, homes, green: cells };
  } catch {
    return null;
  }
}
