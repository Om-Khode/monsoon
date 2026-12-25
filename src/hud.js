// Words, signs and gauges laid over the picture.
import * as THREE from 'three';
import { MONTHS, HOMES } from './season.js';
import { clamp } from './world.js';
import { advise, newKnown, notice } from './advice.js';

const $ = (id) => document.getElementById(id);
const coarse = matchMedia('(pointer: coarse)').matches;
const WORD = { dry: 'No water', low: 'Thirsty', fine: '', high: 'Nearly full', flood: 'Flooding' };
const count = (n, one, many) => `${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'All thirteen'][n]} ${n === 1 ? one : many}`;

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
    el.innerHTML = kind === 'rock' ? '<div><b>River blocked</b><small></small></div><span class="to"></span>' : '<div class="pot"><i></i></div><div><b></b><small></small></div><span class="to"></span>';
    $('signs').append(el);
    return { el, name: el.querySelector('b'), text: el.querySelector('small'), fill: el.querySelector('.pot i'), to: el.querySelector('.to') };
  }

  reset(season) {
    $('signs').replaceChildren();
    this.signs = season.villages.map((v) => {
      const s = this.sign('');
      s.name.textContent = v.name;
      return s;
    });
    this.rock = this.sign('rock');
    this.newsLeft = 0;
    this.rank = 0;
    $('news').classList.remove('show');
  }

  say(text, rank = 1, seconds = 5) {
    if (this.newsLeft > 0 && rank < this.rank) return;
    this.rank = rank;
    this.newsLeft = seconds;
    $('news').textContent = text;
    $('news').classList.add('show');
  }

  chapter(month) {
    const el = $('chapter');
    el.firstChild.textContent = MONTHS[month].name;
    el.lastChild.textContent = MONTHS[month].line;
    $('monthName').textContent = MONTHS[month].name;
    el.classList.add('show');
    clearTimeout(this.chapterTimer);
    this.chapterTimer = setTimeout(() => el.classList.remove('show'), 3600);
  }

  tell(e) {
    const v = e.village;
    if (e.type === 'month') this.chapter(e.month);
    if (e.type === 'wind') this.say('Hot wind from the west. It will drink you dry, unless a heavy cloud strikes it with lightning.', 3, 7);
    if (e.type === 'slide') this.say('A bare hillside has fallen across the river. Strike it with lightning before the water piles up.', 4, 8);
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
    const top = w < 640 ? 200 : h < 480 ? 124 : 100; // below the news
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
    const shown = (this.rock.hidden ? this.signs.slice() : [...this.signs, this.rock]).sort((a, b) => (narrow ? a.y - b.y : a.x - b.x));
    for (const s of shown) {
      if (s.half && s.words === s.measured) continue;
      s.measured = s.words;
      s.half = (s.el.offsetWidth || 116) / 2;
    }
    // A sign at the edge gives way only halfway each time, so this takes a few rounds.
    for (let round = 0, moved = true; moved && round < 16; round++) {
      moved = false;
      for (let i = 1; i < shown.length; i++) {
        for (let k = i - 1; k >= 0; k--) {
          const a = shown[k];
          const b = shown[i];
          const across = a.half + b.half + 8 - Math.abs(b.x - a.x);
          const down = 50 - Math.abs(b.y - a.y);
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
      // Keep clear of the rain gauge in the lower left corner, and of the hint, which is above it on a phone.
      for (const s of shown) {
        s.x = clamp(s.x, !narrow && s.y > h * 0.55 ? 172 + s.half : s.half + 6, w - s.half - 6);
        if (narrow) s.y = Math.min(s.y, h - 284);
      }
    }
    for (const s of shown) s.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  write(s, words) {
    if (s.words === words) return;
    s.words = words;
    s.text.textContent = words;
  }

  update(season, camera, dt, frame) {
    const { storm, villages, sim } = season;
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
    const dam = sim.dams[0];
    if (this.rock.hidden !== !dam) this.rock.el.style.display = dam ? '' : 'none';
    this.rock.hidden = !dam;
    if (dam) {
      this.place(this.rock, dam.x, 20, dam.z, camera);
      this.write(this.rock, dam.pond < 0.35 ? 'Water is gathering' : dam.pond < 0.8 ? 'Filling up behind it' : 'About to burst');
    }
    this.spread();
    if (frame % 6 === 0) {
      this.hint(season);
      this.drawMoon(season);
      $('bolt').classList.toggle('ready', storm.charge >= 1);
      $('bolt').lastElementChild.style.transform = `scaleX(${storm.charge})`;
    }
  }

  account(season, sim) {
    const { homes } = season;
    $('endTitle').textContent = homes === 39 ? 'Nobody lost a home' : homes >= 30 ? 'A good year' : homes >= 18 ? 'A hard year' : homes > 0 ? 'A year they will not forget' : 'The valley is empty';
    $('endList').replaceChildren(
      ...season.villages.map((v) => {
        const li = document.createElement('li');
        const b = document.createElement('b');
        b.textContent = v.name;
        const parts = [];
        if (v.homes === HOMES) parts.push('Every family is still here.');
        if (v.left) parts.push(`${count(v.left, 'family', 'families')} left for want of water.`);
        if (v.washed) parts.push(`${count(v.washed, 'home', 'homes')} washed away.`);
        if (v.burnt) parts.push(`${count(v.burnt, 'home', 'homes')} burnt.`);
        if (v.homes) {
          const crop = sim.meanGreen(v.x, v.z, 42);
          parts.push(crop > 0.72 ? 'The harvest is good.' : crop > 0.4 ? 'The harvest is thin.' : 'The fields failed.');
        }
        li.append(b, parts.join(' '));
        return li;
      }),
    );
  }
}
