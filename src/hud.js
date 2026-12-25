// Words, signs and gauges laid over the picture.
import * as THREE from 'three';
import { MONTHS, HOMES } from './season.js';
import { KINDS, YEARS, troubleOf } from './valley.js';
import { dateName, tell } from './day.js';
import { clamp } from './world.js';
import { advise, newKnown, notice } from './advice.js';

const $ = (id) => document.getElementById(id);
const TOP = 198; // on a phone, signs stay between these distances from the top and the bottom
const LOW = 280;
const coarse = matchMedia('(pointer: coarse)').matches;
const WORD = { dry: 'No water', low: 'Thirsty', fine: '', high: 'Nearly full', flood: 'Flooding' };
const count = (n, one, many) => `${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'All thirteen'][n]} ${n === 1 ? one : many}`;

// Writes what kind of year it is: a name in bold and one line on what to do about it, for each kind.
function describe(el, { kinds, mild }, before = '') {
  el.replaceChildren(
    ...kinds.map((k, i) => {
      const p = document.createElement('p');
      const b = document.createElement('b');
      b.textContent = `${KINDS[k].name}.`;
      p.append(i ? '' : before, b, ` ${k === mild ? KINDS[k].mild : KINDS[k].line}`);
      return p;
    }),
  );
}

function losses(v) {
  const parts = [];
  if (v.left) parts.push(`${count(v.left, 'family', 'families')} left for want of water.`);
  if (v.washed) parts.push(`${count(v.washed, 'home', 'homes')} washed away.`);
  if (v.burnt) parts.push(`${count(v.burnt, 'home', 'homes')} burnt.`);
  return parts.join(' ') || (v.homes === HOMES ? 'Every family is still here.' : 'Nobody was lost this year.');
}

export class Hud {
  constructor() {
    this.point = new THREE.Vector3();
    this.signs = [];
    this.known = newKnown(); // kept from year to year
    // Asking the page for its size makes it lay itself out again, so that is done only when it changes.
    const size = () => ([this.w, this.h] = [innerWidth, innerHeight]);
    addEventListener('resize', size);
    size();
    this.moon = $('moon').querySelector('canvas').getContext('2d');
  }

  sign(kind) {
    const el = document.createElement('div');
    el.className = `sign ${kind}`;
    el.innerHTML = kind === 'rock' ? '<div><b></b><small></small></div><span class="to"></span>' : '<div class="pot"><i></i></div><div><b></b><small></small></div><span class="to"></span>';
    $('signs').append(el);
    return { el, name: el.querySelector('b'), text: el.querySelector('small'), fill: el.querySelector('.pot i'), to: el.querySelector('.to') };
  }

  // today: this is the valley of the day, not one of the five years.
  reset(season, today = false) {
    this.today = today;
    $('signs').replaceChildren();
    this.signs = season.villages.map((v) => {
      const s = this.sign('');
      s.name.textContent = v.name;
      return s;
    });
    this.marks = [0, 1, 2, 3].map(() => Object.assign(this.sign('rock'), { hidden: true }));
    for (const m of this.marks) m.el.style.display = 'none';
    describe($('thisYear'), season, today ? 'Today’s valley. ' : `Year ${season.year} of ${YEARS}. `);
    this.newsLeft = 0;
    this.rank = 0;
    $('news').classList.remove('show');
  }

  say(text, rank = 1, seconds = 5) {
    if (this.newsLeft > 0 && rank < this.rank) return;
    if (rank > 3) this.hush();
    this.rank = rank;
    this.newsLeft = seconds;
    $('news').textContent = text;
    $('news').classList.add('show');
  }

  // A year with troubles of its own is announced by its number and what those are.
  chapter(month, season) {
    const el = $('chapter');
    const kinds = (season && month === 0 && season.kinds) || [];
    el.classList.toggle('long', kinds.length > 0);
    el.firstChild.textContent = !kinds.length ? MONTHS[month].name : this.today ? 'Today’s valley' : season.year === YEARS ? 'The last year' : `Year ${season.year}`;
    if (kinds.length) describe(el.lastChild, season);
    else el.lastChild.textContent = MONTHS[month].line;
    $('monthName').textContent = MONTHS[month].name;
    el.classList.add('show');
    document.body.classList.toggle('announcing', kinds.length > 0);
    clearTimeout(this.chapterTimer);
    this.chapterTimer = setTimeout(() => this.hush(), 3600 + kinds.length * 2600);
  }

  // Takes the announcement away, when it has been read or when something urgent happens.
  hush() {
    $('chapter').classList.remove('show');
    document.body.classList.remove('announcing');
  }

  tell(e) {
    const v = e.village;
    if (e.type === 'month') this.chapter(e.month);
    if (e.type === 'wind' && e.great) this.say('The great wind is here, as wide as the valley. Fill the tanks, and break it west of whoever has least.', 4, 9);
    else if (e.type === 'wind') this.say('Hot wind from the west. It will drink you dry, unless a heavy cloud strikes it with lightning.', 3, 7);
    if (e.type === 'slide') this.say('A bare hillside has fallen across the river. Strike it with lightning before the water piles up.', 4, 8);
    if (e.type === 'crack') this.say('A slope is cracking. Rain on it now, and new trees will hold it.', 4, 7);
    if (e.type === 'dry') this.say(`Dry lightning. The forest is burning near ${e.near}.`, 4, 7);
    if (e.type === 'held') this.say('A slope moved, but the trees held it.', 2);
    if (e.type === 'opened') this.known.strike++;
    if (e.type === 'broke') {
      this.known.broke++;
      this.say('The hot wind breaks, and falls as rain.', 4, 5);
    }
    if (e.type === 'thin') this.say('Dry lightning. Your cloud is too thin to break the wind.', 3, 5);
    if (e.type === 'wasted') this.say('Nothing to break here. Save lightning for a blocked river or a hot wind.', 1, 4);
    if (e.type === 'opened') this.say(e.pond > 0.5 ? 'The river is open. All that water is on its way down.' : 'The river is open again.', 3);
    if (e.type === 'burst') this.say('The blocked river has burst through.', 4, 6);
    if (e.type === 'surge') this.say('The hills are pouring. Rain yourself empty on dry land, then drink the river before it floods the villages.', 5, 7);
    if (e.type === 'fire') this.say('Dry leaves caught fire. Rain on it.', 4);
    if (e.type === 'left') this.say(`A family has left ${v.name}.`, 2, 4);
    if (e.type === 'washed') this.say(`The flood took a home in ${v.name}.`, 3, 4);
    if (e.type === 'burnt') this.say(`${e.n > 1 ? 'Homes' : 'A home'} burnt in ${v.name}.`, 4, 5);
  }

  hint(season) {
    notice(season, this.known);
    const text = advise(season, this.known, coarse);
    $('hint').textContent = text || $('hint').textContent;
    $('hint').classList.toggle('show', !!text);
  }

  drawMoon(season) {
    const t = season.monthTime / MONTHS[season.month].length; // full, new, full
    const g = this.moon;
    const r = 38;
    g.clearRect(0, 0, 88, 88);
    g.fillStyle = 'rgb(22 39 44 / 0.55)';
    g.beginPath();
    g.arc(44, 44, r, 0, 7);
    g.fill();
    const lit = Math.cos(t * 2 * Math.PI); // 1 full, -1 new
    const side = t < 0.5 ? -1 : 1;
    g.fillStyle = '#f6efd9';
    g.beginPath();
    g.arc(44, 44, r, -Math.PI / 2, Math.PI / 2, side < 0);
    g.ellipse(44, 44, Math.abs(lit) * r, r, 0, Math.PI / 2, -Math.PI / 2, lit > 0 ? side < 0 : side > 0);
    g.fill();
  }

  // Puts a sign over a place, or at the edge of the screen pointing towards it.
  place(s, x, y, z, camera) {
    const p = this.point.set(x, y, z).project(camera);
    const { w, h } = this;
    const behind = p.z > 1;
    let sx = (p.x * (behind ? -1 : 1) * 0.5 + 0.5) * w;
    let sy = (-p.y * (behind ? -1 : 1) * 0.5 + 0.5) * h;
    if (behind) sy = h * 2;
    const mx = Math.min(110, w * 0.2);
    const top = w < 640 ? 200 : h < 480 ? 146 : 100; // below the news
    const bottom = h - (w < 640 ? 288 : 104); // on a phone, above a hint of two lines
    const away = sx < mx || sx > w - mx || sy < top || sy > bottom;
    let angle = 0;
    if (away) {
      const cx = w / 2;
      const cy = h / 2;
      const dx = sx - cx;
      const dy = sy - cy;
      const k = Math.min(Math.abs((dx > 0 ? w - mx - cx : mx - cx) / (dx || 1)), Math.abs((dy > 0 ? bottom - cy : top - cy) / (dy || 1)), 1);
      sx = cx + dx * k;
      sy = cy + dy * k;
      angle = Math.atan2(dy, dx);
    }
    if (s.away !== away) s.el.classList.toggle('away', away);
    s.away = away;
    s.x = sx;
    s.y = sy;
    if (away) {
      const hw = s.half || 58;
      const hh = 22;
      const bw = hw + 11;
      const bh = hh + 11;
      const k = Math.min(bw / Math.abs(Math.cos(angle) || 1e-6), bh / Math.abs(Math.sin(angle) || 1e-6));
      s.to.style.left = `${hw + Math.cos(angle) * k - 9.6}px`;
      s.to.style.top = `${hh + Math.sin(angle) * k - 6.4}px`;
      s.to.style.transform = `rotate(${angle}rad)`;
    }
  }

  // Signs never cover each other. They are pushed apart sideways, or up and down where the screen is too narrow for that.
  spread() {
    const { w, h } = this;
    const narrow = w < 640;
    const shown = [...this.signs, ...this.marks.filter((m) => !m.hidden)].sort((a, b) => (narrow ? a.y - b.y : a.x - b.x));
    for (const s of shown) {
      if (s.half && s.words === s.measured) continue;
      s.measured = s.words;
      s.half = (s.el.offsetWidth || 116) / 2;
    }
    // A sign at the edge gives way only halfway each time, so this takes a few rounds.
    const tall = narrow ? 45 : 50;
    for (let round = 0, moved = true; moved && round < 40; round++) {
      moved = false;
      for (let i = 1; i < shown.length; i++) {
        for (let k = i - 1; k >= 0; k--) {
          const a = shown[k];
          const b = shown[i];
          const across = a.half + b.half + 8 - Math.abs(b.x - a.x);
          const down = tall - Math.abs(b.y - a.y);
          if (across <= 0.5 || down <= 0.5) continue;
          moved = true;
          if (narrow) {
            a.y -= down / 2;
            b.y += down / 2;
          } else {
            a.x -= across / 2;
            b.x += across / 2;
          }
        }
      }
      // Keep clear of the rain gauge in the lower left corner. On a phone also of the news above and the hint below.
      for (const s of shown) {
        s.x = clamp(s.x, !narrow && s.y > h * 0.55 ? 172 + s.half : s.half + 6, w - s.half - 6);
        if (narrow) s.y = clamp(s.y, TOP, h - LOW);
      }
    }
    for (const s of shown) s.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  // Signs for blocked rivers, cracking slopes and fires, the most urgent first. A phone has room for two, a short one for one.
  mark({ sim, cracks, blaze }, camera, dt) {
    const list = [];
    for (const d of sim.dams) list.push({ of: d, look: 'rock', name: 'River blocked', words: d.pond < 0.35 ? 'Water is gathering' : d.pond < 0.8 ? 'Filling up behind it' : 'About to burst', x: d.x, y: 20, z: d.z, rank: 1 + d.pond });
    for (const c of cracks) list.push({ of: c, look: 'crack', name: 'Slope cracking', words: c.left > 6 ? 'Rain on it now' : 'About to fall', x: c.x, y: 16, z: c.z, rank: 1.5 });
    if (blaze) list.push({ of: 'fire', look: 'blaze', name: 'Fire', words: `Near ${blaze.near}`, x: blaze.x, y: 16, z: blaze.z, rank: blaze.far < 40 ? 2 : 1.2 });
    list.sort((a, b) => b.rank - a.rank);
    const room = this.w < 640 ? clamp(Math.floor((this.h - LOW - TOP) / 45) - 2, 1, 2) : this.marks.length;
    list.length = Math.min(list.length, room);
    for (const m of this.marks) if (m.of && !list.some((l) => l.of === m.of)) m.of = null;
    for (const l of list) {
      const m = this.marks.find((q) => q.of === l.of) || this.marks.find((q) => !q.of);
      const glide = m.of ? Math.min(1, dt * 4) : 1; // the edge of a fire jumps about
      m.of = l.of;
      m.gx = (m.gx || 0) + (l.x - (m.gx || 0)) * glide;
      m.gz = (m.gz || 0) + (l.z - (m.gz || 0)) * glide;
      this.place(m, m.gx, l.y, m.gz, camera);
      const look = `sign rock ${l.look}${m.away ? ' away' : ''}`;
      if (m.el.className !== look) m.el.className = look;
      if (m.title !== l.name) {
        m.title = m.name.textContent = l.name;
        m.measured = null;
      }
      this.write(m, l.words);
    }
    for (const m of this.marks) {
      if (m.hidden === !m.of) continue;
      m.hidden = !m.of;
      m.el.style.display = m.of ? '' : 'none';
    }
  }

  write(s, words) {
    if (s.words === words) return;
    s.words = words;
    s.text.textContent = words;
  }

  update(season, camera, dt, frame) {
    const { storm, villages } = season;
    this.newsLeft -= dt;
    if (this.newsLeft <= 0) $('news').classList.remove('show');
    $('water').style.transform = `translateY(${(1 - storm.water) * 100}%)`;
    document.body.classList.toggle('low', storm.water < 0.12);
    villages.forEach((v, i) => {
      const s = this.signs[i];
      this.place(s, v.x, v.ground + 17, v.z, camera);
      if (frame % 6) return;
      const look = `sign ${v.homes ? v.state : 'gone'}${s.away ? ' away' : ''}`;
      if (s.el.className !== look) s.el.className = look;
      s.fill.style.transform = `scaleY(${clamp(v.tank / 1.4)})`;
      const word = v.homes ? WORD[v.state] : 'Empty';
      this.write(s, v.homes ? `${word ? `${word}, ` : ''}${v.homes} ${v.homes === 1 ? 'home' : 'homes'}` : word);
    });
    this.mark(season, camera, dt);
    this.spread();
    if (frame % 6 === 0) {
      this.hint(season);
      this.drawMoon(season);
      $('bolt').classList.toggle('ready', storm.charge >= 1);
      $('bolt').lastElementChild.style.transform = `scaleX(${storm.charge})`;
    }
  }

  // How the year went, and what the next one brings.
  account(season, next) {
    const { homes, sim } = season;
    const lost = (v) => v.left + v.washed + v.burnt;
    const all = season.villages.reduce((n, v) => n + lost(v), 0);
    const part = all / (homes + all);
    this.end('year', {
      title: !homes ? 'The valley is empty' : !all ? 'Nobody lost a home' : part <= 0.24 ? 'A good year' : part <= 0.54 ? 'A hard year' : 'A year they will not forget',
      again: homes ? `Begin ${next.year === YEARS ? 'the last year' : `year ${next.year}`}` : 'Begin a new valley',
      list: season.villages.map((v, i) => {
        const parts = [v.start ? losses(v) : 'Nobody lives here.'];
        if (v.homes) {
          const crop = sim.meanGreen(v.x, v.z, 42);
          parts.push(crop > 0.72 ? 'The harvest is good.' : crop > 0.4 ? 'The harvest is thin.' : 'The fields failed.');
        }
        const come = homes && next.come?.[i];
        if (come) parts.push(`${count(come, 'family is', 'families are')} ${v.homes ? 'coming back' : 'settling here'}.`);
        return [v.name, parts.join(' ')];
      }),
    });
    if (homes) describe($('next'), troubleOf(next.seed, next.year), next.year === YEARS ? 'The last year. ' : 'Next year. ');
    else $('next').textContent = season.year > 1 ? `It lasted ${season.year - 1} of ${YEARS} years.` : 'It did not last a year.';
  }

  // After the fifth year: one light for each home, and a line for each year. best: the most lights before this valley.
  accountLast(season, past, best) {
    const { homes } = season;
    const full = season.villages.length * HOMES;
    this.end('last', {
      title: `${homes} ${homes === 1 ? 'light' : 'lights'}`,
      lead: homes === full ? 'Five monsoons have passed, and every home is still lived in.' : `Five monsoons have passed. Each light is a home you kept. ${full - homes} stayed dark.`,
      again: 'Begin a new valley',
      list: past.map(({ kinds, lost }, i) => [`Year ${YEARS - past.length + i + 1}`, `${kinds.length ? kinds.map((k) => KINDS[k].name).join(', ') : 'The first rain'}: ${lost || 'none'} lost`]),
    });
    $('next').textContent = !best ? '' : homes > best ? `Your best before this was ${best}.` : `Your best valley has ${best}.`;
  }

  // The valley of the day. r is what is kept of it, so this can be shown again later without the valley itself.
  accountDay(r, phone) {
    this.end('day', {
      title: `${r.homes} of ${r.villages.length * HOMES} homes`,
      lead: `Today’s valley, ${dateName(r.day)}.`,
      list: r.villages.map((v) => [v.name, losses(v)]),
      send: phone ? 'Send result' : 'Copy result',
      share: tell(r),
    });
    $('next').textContent = 'Everyone gets this same valley today. A new one comes at midnight.';
  }

  end(kind, { title, lead = '', list, again = '', send = '', share = '' }) {
    document.body.dataset.end = kind;
    for (const [id, text] of [['endTitle', title], ['endLead', lead], ['again', again], ['send', send], ['share', share]]) {
      $(id).textContent = text;
      $(id).hidden = !text;
    }
    $('endList').replaceChildren(
      ...list.map(([name, text]) => {
        const li = document.createElement('li');
        const b = document.createElement('b');
        b.textContent = name;
        li.append(b, ` ${text}`);
        return li;
      }),
    );
  }
}
