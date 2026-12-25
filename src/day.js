// The valley of the day: the same for everyone on one date, and a short text that tells a friend how it went.
// No server is needed for that. The date is the seed.
import { HOMES } from './season.js';
import { VILLAGES, rng } from './world.js';
import { KINDS, card, clash } from './valley.js';

const FIRST = Date.UTC(2026, 11, 26);
const DAY = 864e5;
export const PAGE = 'https://om-khode.github.io/monsoon/';

export const dayNumber = (now = new Date()) => Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - FIRST) / DAY) + 1;
const dateOf = (day) => new Date(FIRST + (day - 1) * DAY);
export const dateName = (day) => `${dateOf(day).getUTCDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][dateOf(day).getUTCMonth()]}`;

// From Sunday to Saturday: how many troubles, whether the second is a weaker one, and how hard they press.
const WEEK = [
  { two: true, hard: 0.5 },
  { hard: 0.1 },
  { hard: 0.2 },
  { hard: 0.35 },
  { two: true, weak: true, hard: 0.2 },
  { two: true, weak: true, hard: 0.35 },
  { two: true, hard: 0.35 },
];

export function dayValley(day) {
  const { two, weak, hard } = WEEK[dateOf(day).getUTCDay()];
  const r = rng(day * 7349 + 11);
  const at = ((day % 5000) + 5000) % 5000;
  const kinds = [card(77, at)];
  if (two) {
    const others = Object.keys(KINDS).filter((k) => !clash(k, kinds[0]));
    kinds.push(others[Math.floor(r() * others.length)]);
  }
  return {
    seed: ((day % 1e6) + 1e6) % 1e6,
    day,
    year: 2,
    homes: VILLAGES.map(() => HOMES),
    green: null,
    grove: 0.12 + r() * 0.4, // the share of the valley that is forest already
    trouble: { kinds, mild: weak ? kinds[1] : null, hard },
  };
}

// What is kept of a finished day.
export function result(day, season, starts) {
  return {
    day,
    starts,
    kinds: season.kinds,
    homes: season.homes,
    villages: season.villages.map((v) => {
      let homes = v.start;
      return {
        name: v.name,
        homes: v.homes,
        left: v.left,
        washed: v.washed,
        burnt: v.burnt,
        months: v.story.map((m) => {
          const lost = m.left + m.washed + m.burnt;
          if (!lost) return homes ? '' : 'gone';
          homes -= lost;
          return ['washed', 'burnt', 'left'].reduce((a, b) => (m[b] > m[a] ? b : a));
        }),
      };
    }),
  };
}

const MARK = { '': '🟩', washed: '🌊', burnt: '🔥', left: '🏜️', gone: '⬛' };
const COUNT = ['', '', 'Second', 'Third', 'Fourth', 'Fifth'];
// One line for each village, one mark for each month.
export function tell({ day, starts, kinds, homes, villages }) {
  const again = starts > 1 ? `${COUNT[starts] ? `${COUNT[starts]} start` : `${starts} starts`}\n` : '';
  return `Monsoon, ${dateName(day)}\n${kinds.map((k) => KINDS[k].name).join(' and ')}\n${homes} of ${villages.length * HOMES} homes kept\n${again}\n${villages.map((v) => `${v.months.map((m) => MARK[m]).join('')} ${v.name}`).join('\n')}\n\n${PAGE}`;
}

export const keep = (record) => JSON.stringify(record);
// What this browser knows of a day. Anything else, like yesterday or text that makes no sense, is a day not begun.
export function recall(text, day) {
  const none = { day, starts: 0, result: null };
  try {
    const { day: of, starts, result: r } = JSON.parse(text);
    if (of !== day || !Number.isInteger(starts) || starts < 0) return none;
    if (!r) return { day, starts, result: null };
    const fine = Number.isInteger(r.homes) && r.kinds.every((k) => KINDS[k]) && r.villages.length === VILLAGES.length && r.villages.every((v) => typeof v.name === 'string' && v.months.length === 3 && v.months.every((m) => m in MARK));
    return fine ? { day, starts, result: r } : none;
  } catch {
    return none;
  }
}
