// One valley over five years: what each year brings, and what stays from the last. Nothing is drawn here.
import { HOMES, Season } from './season.js';
import { Sim, Storm, SN, clamp, noise2, rng } from './world.js';

export const YEARS = 5;
// mild: the line for a year in which this comes second, at about half strength.
export const KINDS = {
  late: { name: 'Late rains', line: 'The tanks are nearly empty. You cannot reach everyone first, so choose.', mild: 'The tanks start low.' },
  burst: { name: 'Cloudburst', line: 'Floods come in the very first month. Stay empty and drink the water away.', mild: 'Two floods come in the first month.' },
  fire: { name: 'Fire year', line: 'Dry storms will strike the forest. Keep water ready and rain on the flames.', mild: 'A few dry storms will strike the forest.' },
  broken: { name: 'Broken hills', line: 'Bare slopes will fall, sometimes two at once. Keep your lightning for them.', mild: 'Some bare slopes will fall, one at a time.' },
  wind: { name: 'Great wind', line: 'One hot wind will cover the whole valley. Old forest is your best shield.', mild: 'One wide hot wind will cross in the second month.' },
};

// Late rains and a cloudburst never come together: they ask for opposite things.
export const clash = (a, b) => a === b || (a === 'late' && b === 'burst') || (a === 'burst' && b === 'late');
// For the valleys of the day the kinds are dealt like cards: all five before any returns, never the same twice running.
export function card(seed, i) {
  const names = Object.keys(KINDS);
  let last = null;
  let deck = names;
  for (let d = 0; d <= Math.floor(i / names.length); d++) {
    const r = rng(seed * 31 + d * 101 + 7);
    do deck = shuffle(names, r);
    while (deck[0] === last);
    last = deck.at(-1);
  }
  return deck[i % names.length];
}

function shuffle(list, r) {
  const out = [...list];
  for (let k = out.length - 1; k > 0; k--) {
    const j = Math.floor(r() * (k + 1));
    [out[k], out[j]] = [out[j], out[k]];
  }
  return out;
}
const PRESS = [0, 0.1, 0.25, 0.35, 0.5]; // how hard each year presses, besides its troubles
// Year 1 is for learning. Then one of the gentler troubles, then one of the others. The fourth year adds a weaker
// second one, and the fifth is the finish: the last new one, together with one that you know.
export function troubleOf(seed, year) {
  const r = rng(seed * 31 + 7);
  const [first, spare] = shuffle(['wind', 'broken'], r);
  const [second, third, last] = shuffle(['late', 'burst', 'fire'], r);
  const known = [first, second].filter((k) => !clash(k, last));
  const back = known[Math.floor(r() * known.length)];
  const kinds = [[], [first], [second], [third, spare], [last, back]][year - 1] || [];
  return { kinds, mild: year === 4 ? spare : null, hard: PRESS[year - 1] || 0 };
}

export const newValley = (seed = 1 + Math.floor(Math.random() * 1e6)) => ({ seed, year: 1, homes: [HOMES, HOMES, HOMES], green: null, past: [] });

// Where the forest thins and where it lasts, about -1..1: in other places each year.
function drift(seed, year) {
  const r = rng(seed * 97 + year * 389);
  const [ox, oz] = [r() * 200, r() * 200];
  return (x, z) => noise2(x * 0.015 + ox, z * 0.015 + oz) * 0.75 + noise2(x * 0.045 + oz, z * 0.045 + ox) * 0.35;
}
// Forest on this share of the valley, for a valley that has no last year.
function plant(sim, seed, share) {
  const at = drift(seed, 0);
  const cells = [];
  sim.land.forEach((l, k) => {
    if (l !== 2) return;
    const [x, z] = sim.position(k % SN, Math.floor(k / SN));
    cells.push([at(x, z) + sim.fertility[k] * 0.4, k]);
  });
  cells.sort((a, b) => b[0] - a[0]);
  for (const [, k] of cells.slice(0, Math.round(cells.length * share))) sim.green[k] = 0.8;
}

export function begin(field, valley, trouble = valley.trouble || troubleOf(valley.seed, valley.year)) {
  const sim = new Sim(field);
  if (valley.green) sim.green.set(valley.green);
  if (valley.grove) plant(sim, valley.seed, valley.grove);
  sim.count();
  const storm = new Storm(field, sim);
  return { sim, storm, season: new Season(sim, storm, valley.year, { seed: valley.seed, homes: valley.homes, ...trouble }) };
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

// A line for each year that is over.
export function remember(valley, season) {
  const lost = season.villages.reduce((n, v) => n + v.left + v.washed + v.burnt, 0);
  return [...valley.past, { kinds: season.kinds, lost, homes: season.homes }];
}

// The valley as the next monsoon will find it. After the fifth year, or when nobody is left, that is a new valley.
export function turn(valley, season) {
  if (!season.homes || valley.year >= YEARS) return newValley();
  const { sim } = season;
  const { green, ash, land, fertility } = sim;
  const stays = drift(valley.seed, valley.year);
  const next = new Float32Array(green.length);
  // The dry months thin the forest. It lasts on good soil, and where a shower happened to fall.
  for (let k = 0; k < next.length; k++) {
    if (!land[k] || green[k] < 0.45 || ash[k] > 0.3) continue;
    const [x, z] = sim.position(k % SN, Math.floor(k / SN));
    if (fertility[k] * 0.35 + stays(x, z) > 0.2) next[k] = green[k] * 0.85;
  }
  const come = newcomers(season);
  return { seed: valley.seed, year: valley.year + 1, homes: season.villages.map((v, i) => v.homes + come[i]), green: next, come, past: remember(valley, season) };
}

// Two cells to a byte, then text, so that it fits in the browser's small store.
export function pack({ seed, year, homes, green, past }) {
  let text = '';
  if (green) for (let k = 0; k < green.length; k += 2) text += String.fromCharCode((Math.round(clamp(green[k]) * 15) << 4) | Math.round(clamp(green[k + 1]) * 15));
  return JSON.stringify({ v: 1, seed, year, homes, past, green: btoa(text) });
}
export function unpack(text) {
  try {
    const { v, seed, year, homes, green, past } = JSON.parse(text);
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
    // Older valleys have no past, and may have gone on for longer. Those get their last year.
    const known = Array.isArray(past) && past.every((p) => Array.isArray(p.kinds) && p.kinds.every((k) => KINDS[k]) && Number.isInteger(p.lost));
    return { seed, year: Math.min(year, YEARS), homes, green: cells, past: known ? past : [] };
  } catch {
    return null;
  }
}
