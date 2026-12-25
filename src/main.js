import * as THREE from 'three';
import { buildHeightfield, buildRiver, SN, VILLAGES, clamp } from './world.js';
import { HOMES } from './season.js';
import { KINDS, YEARS, troubleOf, newValley, begin, remember, turn, pack, unpack } from './valley.js';
import { dayNumber, dayValley, dateName, result, keep, recall, tell } from './day.js';
import * as robots from './robot.js';
import { shared, sun } from './shared.js';
import { makeTextures } from './textures.js';
import { REACH, stick } from './stick.js';
import { makeGround, makeSea, makeRiver, makeSky, makeTanks } from './land.js';
import { makePlants, makeGrass, makeVillages, makeRain, makeShower, makeDust, makeBirds } from './life.js';
import { makeDustFront, makeCracks, makeSlides, makeFlames, makeBolt, makeHillRain } from './trouble.js';
import { View } from './view.js';
import { Sound } from './sound.js';
import { Hud } from './hud.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const calmLight = matchMedia('(prefers-reduced-motion: reduce)').matches;
const screen = (name) => (document.body.dataset.screen = name);
await new Promise((r) => setTimeout(r, 30)); // let the loading text paint

const field = buildHeightfield();
const baking = makeTextures(field, sun);
const ground = makeGround(field);
let sim, storm, season, robot;

// ---------- the valley, kept in this browser from year to year ----------
const store = {
  get: (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key, value) => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Private windows may refuse. The game goes on, it is only not kept.
    }
  },
};
let valley = unpack(store.get('monsoon-valley')) || newValley();
let best = Number(store.get('monsoon-lights')) || 0; // the most homes that saw the end of the fifth year
store.set('monsoon-best', null); // counted years, before a valley had an end
// For checking: ?year=4&kind=fire+wind goes straight to such a year, ?day=3 to the valley of the third day.
let forced = null;
const trial = ['year', 'kind', 'day', 'auto'].some((k) => query.has(k)); // never touches what is kept
if (query.has('year') || query.has('kind')) {
  valley = { ...newValley(Number(query.get('seed')) || 1), year: Number(query.get('year')) || 2 };
  forced = query.has('kind') ? { ...troubleOf(valley.seed, valley.year), kinds: query.get('kind').split(/[ +]/).filter((k) => KINDS[k]) } : null;
}
// Two ways to play: the five years of a valley, or the valley of the day.
let game = 'years';
const todayNumber = () => Number(query.get('day')) || dayNumber();
let day = todayNumber();
let kept = recall(trial ? null : store.get('monsoon-day'), day);
function lookAtTheDate() {
  if (day === todayNumber()) return;
  day = todayNumber();
  kept = recall(null, day);
}

const stateTexture = new THREE.DataTexture(new Uint8Array(SN * SN * 4), SN, SN);
stateTexture.minFilter = stateTexture.magFilter = THREE.LinearFilter;
shared.uState.value = stateTexture;
const { uNoise, uLand, uVol } = await baking;
shared.uNoise.value = uNoise;
shared.uLand.value = uLand;
VILLAGES.forEach((v, i) => (shared.uVill.value[i].z = v.ground));

const view = new View($('view'), uVol);
const river = makeRiver(buildRiver(field));
const grass = makeGrass();
const plants = makePlants(field);
const dust = makeDust();
const villages = makeVillages(field);
const front = makeDustFront();
const cracks = makeCracks(field);
const slides = makeSlides(field);
const flames = makeFlames(field);
const bolt = makeBolt(field);
const hills = makeHillRain();
const shower = makeShower();
view.scene.add(makeSky(), ground, makeSea(), river, makeTanks(), plants, grass, villages, makeRain(), dust, makeBirds(), front, cracks, slides, flames, bolt, hills, shower);
const cloudUniforms = view.world.cloud.material.uniforms;
const sound = new Sound();
const hud = new Hud();

// ---------- how much is drawn ----------
const PHONE = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
let drawn = 0;
view.prepare = () => {
  // The lists of plants are remade every fourth picture, or at once when the view jumps.
  if (drawn++ % 4 && !view.stale) return;
  plants.userData.cull(camera, sim.green, shared.uGreen.value, view.level, view.stale);
  view.stale = false;
};
view.onLevel = (l) => {
  grass.userData.thin(l.grass);
  if (shared.uNoise.value.anisotropy === l.sharp) return;
  shared.uNoise.value.anisotropy = l.sharp;
  shared.uNoise.value.needsUpdate = true;
};
const GRAPHICS = ['auto', 'light', 'medium', 'full'];
const asked = query.get('graphics') || store.get('monsoon-graphics');
let graphics = GRAPHICS.includes(asked) ? asked : 'auto';
function setGraphics(name) {
  graphics = name;
  $('graphics').textContent = `Graphics: ${name}`;
  if (name === 'auto') view.choose(PHONE);
  else view.setLevel(name);
}

// ---------- the two looks ----------
let painted = query.has('painted') || (!query.has('real') && store.get('monsoon-look') === 'painted');
function setLook(on) {
  painted = on;
  view.setPainted(on);
  document.body.dataset.look = on ? 'painted' : 'real';
  for (const b of document.querySelectorAll('.look')) b.textContent = on ? 'Real look' : 'Painted look';
}
function toggleLook() {
  setLook(!painted);
  store.set('monsoon-look', painted ? 'painted' : 'real');
  if (mode === 'paused') view.render();
  if (mode === 'end') endPictures();
  else if (mode === 'title') view.render();
}

// ---------- input ----------
const keys = new Set();
const touch = { move: null, rain: null, turn: 0, thrust: 0 };
let wantStrike = false;
const MOVE = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'rain' };
addEventListener('keydown', (e) => {
  if (e.repeat && !MOVE[e.code]) return;
  if (e.code === 'Escape' || e.code === 'KeyP') return togglePause();
  if (e.code === 'KeyM') return toggleSound();
  if (e.code === 'KeyV') return toggleLook();
  if (mode !== 'play') return;
  if (e.code === 'KeyE') wantStrike = true;
  if (!MOVE[e.code]) return;
  e.preventDefault();
  keys.add(MOVE[e.code]);
});
addEventListener('keyup', (e) => keys.delete(MOVE[e.code]));
addEventListener('blur', () => keys.clear());
const canvas = $('view');
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
function steer(x, y) {
  let dx = x - touch.ox;
  let dy = y - touch.oy;
  // The ring follows a thumb that goes far, so turning back works at once.
  const over = Math.hypot(dx, dy) / (REACH * 1.25);
  if (over > 1) {
    touch.ox += dx * (1 - 1 / over);
    touch.oy += dy * (1 - 1 / over);
    dx /= over;
    dy /= over;
  }
  Object.assign(touch, stick(dx, dy, hud.w / hud.h));
  const k = Math.min(1, REACH / (Math.hypot(dx, dy) || 1));
  $('stick').style.transform = `translate(${touch.ox}px, ${touch.oy}px)`;
  $('stick').firstChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
}
function letGo() {
  Object.assign(touch, { move: null, turn: 0, thrust: 0 });
  $('stick').classList.remove('on');
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') {
    if (e.button === 2) wantStrike = true;
    else touch.rain = e.pointerId;
    return;
  }
  if (e.clientX < hud.w / 2 && touch.move === null) {
    Object.assign(touch, { move: e.pointerId, ox: e.clientX, oy: e.clientY });
    steer(e.clientX, e.clientY);
    $('stick').classList.add('on');
  } else touch.rain = e.pointerId;
});
addEventListener('pointermove', (e) => {
  if (e.pointerId === touch.move) steer(e.clientX, e.clientY);
});
for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, (e) => {
    if (e.pointerId === touch.move) letGo();
    if (e.pointerId === touch.rain) touch.rain = null;
  });
}
$('bolt').onclick = () => {
  wantStrike = true;
  $('bolt').blur();
};
function readInput() {
  const strike = wantStrike;
  wantStrike = false;
  return {
    turn: clamp((keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + touch.turn, -1, 1),
    thrust: clamp((keys.has('up') ? 1 : 0) - (keys.has('down') ? 0.6 : 0) + touch.thrust, -0.6, 1),
    rain: keys.has('rain') || touch.rain !== null,
    strike,
  };
}

// ---------- camera ----------
const camera = view.camera;
const eye = new THREE.Vector3();
const aim = new THREE.Vector3();
let camYaw = 0;
let blend = 0; // 0 title view, 1 behind the storm
let shake = 0;
let evening = false; // the last picture: the whole valley, with a lamp for each home
function moveCamera(dt, time) {
  if (evening) {
    const high = hud.w < hud.h; // a phone held upright sees less to the sides, and has the words below
    const sway = calmLight ? 0 : Math.sin(time * 0.06) * 14;
    camera.position.set((high ? 34 : 92) + sway * (high ? 0.5 : 1), high ? 140 : 80, high ? 320 : 226);
    camera.lookAt(high ? 4 : -44, high ? -152 : 2, high ? 40 : 10);
    return;
  }
  camYaw += Math.atan2(Math.sin(storm.yaw - camYaw), Math.cos(storm.yaw - camYaw)) * Math.min(1, dt * 2.6);
  const fx = Math.sin(camYaw);
  const fz = -Math.cos(camYaw);
  const r = storm.radius;
  const back = 82 + r * 1.5;
  eye.set(storm.x - fx * back, storm.y + 30 + r * 0.55, storm.z - fz * back);
  aim.set(storm.x + fx * 34, storm.y - 31, storm.z + fz * 34);
  if (blend < 1) {
    const a = 0.42 + Math.sin(time * 0.05) * 0.1;
    const te = new THREE.Vector3(storm.x + Math.sin(a) * 175, 26, storm.z + Math.cos(a) * 150);
    const ta = new THREE.Vector3(storm.x - 62, 46, storm.z - 46);
    const k = blend * blend * (3 - 2 * blend);
    eye.lerpVectors(te, eye, k);
    aim.lerpVectors(ta, aim, k);
  }
  eye.y = Math.max(eye.y, field.at(eye.x, eye.z) + 14, 8);
  shake *= Math.exp(-dt * 3);
  if (!calmLight && shake > 0.01) eye.add(new THREE.Vector3(Math.sin(time * 47), Math.sin(time * 61), Math.sin(time * 53)).multiplyScalar(shake));
  camera.position.copy(eye);
  camera.lookAt(aim);
}

// ---------- pictures for the end ----------
function photograph(target, dusk = 0) {
  const p = camera.position.clone();
  const q = camera.quaternion.clone();
  view.stale = true;
  camera.position.set(34, 104, 262);
  camera.lookAt(-4, 6, 20);
  const keep = ['uRain', 'uFlash', 'uStormR', 'uGloom', 'uDrink', 'uDusk', 'uLamps'].map((k) => [k, shared[k].value]);
  for (const [k] of keep) shared[k].value = 0;
  shared.uStormR.value = 0.001; // no cloud shadow
  shared.uDusk.value = shared.uLamps.value = dusk;
  const cloud = cloudUniforms.uShow.value;
  cloudUniforms.uShow.value = 0;
  grass.material.uniforms.uCentre.value.set(6, 120);
  view.render();
  const { width: w, height: h } = target;
  const c = view.renderer.domElement;
  const s = Math.max(w / c.width, h / c.height);
  target.getContext('2d').drawImage(c, (w - c.width * s) / 2, (h - c.height * s) / 2, c.width * s, c.height * s);
  cloudUniforms.uShow.value = cloud;
  for (const [k, v] of keep) shared[k].value = v;
  camera.position.copy(p);
  camera.quaternion.copy(q);
  view.stale = true;
}

// ---------- game flow ----------
let mode = 'title';
let tone = 0; // the light goes from dusty to clear over the season
let flash = 0;
let gloom = 0;

function newYear() {
  const place = game === 'day' ? dayValley(day) : valley;
  ({ sim, storm, season } = begin(field, place, (game === 'years' && forced) || undefined));
  evening = villages.userData.lamps.visible = false;
  shared.uDusk.value = shared.uLamps.value = 0;
  cloudUniforms.uShow.value = 1;
  robot = new (robots[query.get('bot')] || robots.Careful)(season);
  stateTexture.image.data = sim.pixels;
  flash = gloom = 0;
  tone = clamp(sim.cover * 0.7);
  shared.uGreen.value = tone;
  shared.uGloom.value = shared.uFlash.value = 0;
  villages.userData.reset(place.homes);
  cracks.userData.reset();
  front.userData.reset();
  slides.userData.reset();
  // Nothing of last year may show in this year's first picture.
  flames.userData.update(sim);
  shower.visible = hills.visible = bolt.visible = false;
  villages.userData.update(0, season.villages);
  hud.reset(season, game === 'day');
  pushState();
}
function pushState() {
  sim.paint();
  stateTexture.needsUpdate = true;
  river.userData.update(sim.river);
  season.villages.forEach((v, i) => (shared.uVill.value[i].w = v.tank));
}
// The valley as it was when the year began, photographed in each look when that look first needs it.
const dry = [false, true].map(() => Object.assign(document.createElement('canvas'), { width: 1200, height: 675, taken: false }));
let first = null;
function dryPicture() {
  const c = dry[painted ? 1 : 0];
  if (c.taken) return c;
  c.taken = true;
  const now = { green: sim.green, wet: sim.wet, ash: sim.ash, fire: sim.fire, river: sim.river };
  const tone = shared.uGreen.value;
  const passing = [front, cracks, slides, flames, shower, hills, bolt].filter((o) => o.visible);
  passing.forEach((o) => (o.visible = false));
  Object.assign(sim, first.land);
  shared.uGreen.value = first.tone;
  pushState();
  shared.uVill.value.forEach((v, i) => (v.w = first.tanks[i]));
  villages.userData.whole(true, first.all);
  photograph(c);
  villages.userData.whole(false);
  passing.forEach((o) => (o.visible = true));
  Object.assign(sim, now);
  shared.uGreen.value = tone;
  pushState();
  return c;
}
// What the first of the two pictures at the end needs. all: before the first year, when nobody had left yet.
const beginning = (sim, season, tone, all = false) => ({
  land: { green: sim.green.slice(), wet: sim.wet.slice(), ash: sim.ash.slice(), fire: new Map(), river: sim.river.slice() },
  tanks: season.villages.map((v) => v.tank),
  tone,
  all,
});
const keepDay = () => trial || store.set('monsoon-day', keep(kept));
function play() {
  sound.start();
  first = beginning(sim, season, tone);
  dry.forEach((c) => (c.taken = false));
  dryPicture();
  if (game === 'day') {
    kept.starts++;
    keepDay();
  }
  mode = 'play';
  screen('play');
  $('start').blur();
  hud.chapter(0, season);
  $('finish').textContent = season.year === 1 ? 'Start this year again' : FRESH;
  $('finish').hidden = game === 'day';
}
function togglePause() {
  if (mode === 'play') {
    mode = 'paused';
    keys.clear();
    sound.pause(true);
    screen('paused');
    $('resume').focus({ preventScroll: true });
  } else if (mode === 'paused') {
    mode = 'play';
    sound.pause(false);
    screen('play');
    document.activeElement?.blur();
  }
}
function toggleSound() {
  sound.setOn(!sound.on);
  $('mute').textContent = sound.on ? 'Sound on' : 'Sound off';
  $('mute').setAttribute('aria-pressed', String(!sound.on));
}
function finish() {
  mode = 'end';
  sound.hush();
  keys.clear();
  touch.rain = null;
  letGo();
  storm.raining = storm.drinking = 0;
  if (game === 'day') {
    kept.result = result(day, season, kept.starts);
    keepDay();
    hud.accountDay(kept.result, canSend);
  } else {
    const past = remember(valley, season);
    const last = season.homes > 0 && season.year === YEARS;
    valley = turn(valley, season);
    forced = null;
    if (!trial) store.set('monsoon-valley', season.homes && !last ? pack(valley) : null);
    if (last) {
      hud.accountLast(season, past, best);
      best = Math.max(best, season.homes);
      if (!trial) store.set('monsoon-lights', String(best));
      evening = true;
      sound.evening();
      const old = begin(field, newValley(1));
      first = beginning(old.sim, old.season, 0, true);
      dry.forEach((c) => (c.taken = false));
    } else hud.account(season, valley);
  }
  if (season.homes > 25 || evening) sim.flourish();
  pushState();
  shared.uGreen.value = clamp(0.35 + sim.cover);
  villages.userData.lamps.visible = evening;
  if (evening) cloudUniforms.uShow.value = 0;
  endPictures();
  slide(50);
  screen('end');
}
function endPictures() {
  $('before').getContext('2d').drawImage(dryPicture(), 0, 0);
  photograph($('after'), evening ? 1 : 0);
}
function slide(v) {
  $('slide').value = v;
  $('compare').style.setProperty('--cut', `${v}%`);
}
function savePicture() {
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 1530;
  const g = c.getContext('2d');
  g.fillStyle = painted ? '#e6b13a' : '#16272c';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage($('before'), 0, 0);
  g.drawImage($('after'), 0, 683);
  g.fillStyle = painted ? '#2b1a16' : '#eef4f1';
  g.font = "46px 'Tiro Devanagari Hindi', serif";
  g.fillText($('endTitle').textContent, 36, 1420);
  g.font = '29px Mukta, sans-serif';
  g.fillText((game === 'day' ? `${dateName(day)}.  ` : season.year > 1 ? `Year ${season.year}.  ` : '') + season.villages.map((v) => `${v.name} ${v.homes} of ${HOMES} homes`).join(',  '), 36, 1480);
  g.textAlign = 'right';
  g.font = "40px 'Tiro Devanagari Hindi', serif";
  g.fillText('मानसून', 1164, 1420);
  const a = document.createElement('a');
  a.download = 'my-monsoon.png';
  a.href = c.toDataURL('image/png');
  a.click();
}
const FRESH = 'Start a new valley';
const canSend = PHONE && !!navigator.share;
// Giving up a valley cannot be undone, so it takes two presses.
function twice(button, act) {
  let armed = false;
  const calm = () => {
    if (armed) button.textContent = FRESH;
    armed = false;
  };
  button.onclick = () => {
    if (season.year > 1 && !armed) {
      armed = true;
      button.textContent = 'This valley will be lost. Press again';
      return;
    }
    calm();
    act();
  };
  button.onblur = calm;
}
function abandon() {
  valley = newValley();
  if (!trial) store.set('monsoon-valley', null);
}
// The first page: what each of the two buttons will do.
function label(id, name, more) {
  $(id).firstElementChild.textContent = name;
  $(id).lastElementChild.textContent = more;
}
const names = (kinds) => kinds.map((k) => KINDS[k].name).join(' and ');
function firstPage() {
  lookAtTheDate();
  if (valley.year > 1) label('start', valley.year === YEARS ? 'Begin the last year' : `Continue with year ${valley.year}`, names((forced || troubleOf(valley.seed, valley.year)).kinds));
  else label('start', 'Begin five years', 'The first is for learning');
  if (kept.result) label('today', `Today: ${kept.result.homes} homes kept`, 'See your result');
  else label('today', 'Today’s valley', kept.starts ? 'Started, not finished' : 'One try, same for everyone');
  $('fresh').hidden = valley.year === 1;
  $('fresh').textContent = FRESH;
}
function goHome() {
  sound.pause(false);
  sound.hush();
  mode = 'title';
  game = 'years';
  blend = 0;
  newYear();
  firstPage();
  screen('title');
  document.activeElement?.blur();
}
// The result of the day, for a page where that valley is not in memory any more.
function showDay() {
  hud.accountDay(kept.result, canSend);
  document.body.dataset.end = 'kept';
  screen('end');
}
async function send() {
  const text = tell(kept.result);
  const button = $('send');
  const was = canSend ? 'Send result' : 'Copy result';
  const say = (words) => {
    button.textContent = words;
    setTimeout(() => (button.textContent = was), 2200);
  };
  if (canSend) {
    try {
      return await navigator.share({ text });
    } catch (e) {
      if (e.name === 'AbortError') return; // changed their mind
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    say('Copied');
  } catch {
    getSelection().selectAllChildren($('share'));
    say('Copy the marked text');
  }
}
$('today').onclick = () => {
  lookAtTheDate();
  if (kept.result) return showDay();
  game = 'day';
  newYear();
  play();
};
$('send').onclick = send;
for (const b of document.querySelectorAll('.home')) b.onclick = goHome;
twice($('fresh'), () => {
  abandon();
  newYear();
  play();
});
firstPage();
$('start').onclick = play;
$('pause').onclick = togglePause;
$('resume').onclick = togglePause;
twice($('finish'), () => {
  sound.pause(false);
  if (season.year > 1) abandon();
  newYear();
  play();
});
$('mute').onclick = toggleSound;
$('graphics').onclick = () => {
  setGraphics(GRAPHICS[(GRAPHICS.indexOf(graphics) + 1) % GRAPHICS.length]);
  store.set('monsoon-graphics', graphics);
  view.render();
};
for (const b of document.querySelectorAll('.look')) {
  b.onclick = () => {
    toggleLook();
    b.blur();
  };
}
$('save').onclick = savePicture;
$('slide').oninput = (e) => slide(e.target.value);
$('again').onclick = () => {
  newYear();
  play();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'play') togglePause();
  if (!document.hidden && document.body.dataset.screen === 'title') firstPage(); // it may be another day by now
});

function react(e) {
  hud.tell(e, season);
  if (e.type === 'strike') {
    flash = calmLight ? 0.1 : 0.55;
    shared.uFlashPos.value.set(storm.x, storm.y, storm.z);
    bolt.userData.strike(new THREE.Vector3(storm.x, storm.y - storm.radius * 0.1, storm.z), e.x, e.z);
    sound.thunder();
    shake = 1.4;
  }
  if (e.type === 'slide') {
    slides.userData.fall(e);
    sound.rumble();
  }
  if (e.type === 'opened' || e.type === 'burst') {
    slides.userData.open(e);
    sound.rumble(2.8, 0.6);
  }
  if (e.type === 'dry') {
    // From a cloud too high and thin to see, and without rain.
    if (!calmLight) flash = Math.max(flash, 0.3);
    shared.uFlashPos.value.set(e.x, 90, e.z);
    bolt.userData.strike(new THREE.Vector3(e.x + 14, 150, e.z - 10), e.x, e.z);
    sound.thunder(0.5);
  }
  if (e.type === 'rumble') sound.rumble(3, 0.25);
  if (e.type === 'crack') sound.rumble(1.6, 0.35);
  if (e.type === 'surge') sound.rumble(4, 0.4);
  if (e.type === 'broke') sound.rumble(2.5, 0.35);
  if (['left', 'washed', 'burnt'].includes(e.type)) villages.userData.lose(e.village.i, e.type, e.n);
  if (e.type === 'state' && (e.state === 'flood' || e.state === 'dry')) sound.bell();
}

// ---------- loop ----------
const auto = query.has('auto');
let last = performance.now();
let time = 0;
let frame = 0;
let floor = 0;
function advance(dt) {
  if (mode !== 'play') return;
  const input = auto ? robot.input() : readInput();
  if (input.strike && storm.charge < 1 && !auto) hud.say('Lightning is still gathering. A yellow bolt means it is ready.', 1, 3);
  season.step(input, dt);
  for (const e of season.events.splice(0)) react(e);
  if (season.over) finish();
}
function loop(now) {
  requestAnimationFrame(loop);
  const ms = now - last;
  // Never more than about 60 pictures a second, however fast the screen is, and half of that while nothing happens.
  if (ms < (mode === 'play' ? 11.5 : 30)) return;
  last = now;
  if (mode === 'paused') return;
  const dt = Math.min(0.05, ms / 1000);
  time += dt;
  frame++;
  advance(dt);
  blend = clamp(blend + (mode === 'title' ? -dt : dt) / 2.4);
  if (frame % 4 === 0) pushState();

  const pouring = season.pouring && mode === 'play';
  const soaked = season.soaked && season.month === 1 && mode === 'play';
  const goalTone = clamp((season.time / 285) * 0.55 + sim.cover * 0.7);
  tone += (goalTone - tone) * Math.min(1, dt * 1.2);
  gloom += ((pouring ? 0.5 + 0.42 * Math.min(1, season.surge) : 0) - gloom) * Math.min(1, dt * 0.7);
  flash *= Math.exp(-dt * 5);
  floor += (Math.max(0, field.at(storm.x, storm.z)) - floor) * Math.min(1, dt * 4);
  shared.uTime.value = time;
  if (mode !== 'end') shared.uGreen.value = tone;
  shared.uGloom.value = gloom;
  shared.uStorm.value.set(storm.x, storm.y, storm.z);
  shared.uStormR.value = storm.radius;
  shared.uRain.value = storm.raining;
  shared.uDrink.value = storm.drinking;
  if (evening) {
    shared.uStormR.value = 0.001;
    shared.uDusk.value = clamp(shared.uDusk.value + dt / (calmLight ? 0.1 : 6));
    if (shared.uDusk.value > 0.6) shared.uLamps.value = clamp(shared.uLamps.value + dt / (calmLight ? 0.1 : 8));
  }
  shared.uWater.value = storm.water;
  shared.uFlash.value = flash < 0.004 ? 0 : flash;
  cloudUniforms.uGroundY.value = floor - 3;
  villages.userData.update(dt, season.villages);
  front.userData.update(season.gust, dt, view.level.lite);
  cracks.userData.update(season.cracks, dt);
  slides.userData.update(dt);
  flames.userData.update(sim);
  bolt.userData.update(dt);
  shower.userData.update(mode === 'play' ? season.shower : null, dt);
  hills.userData.update(pouring ? 0.35 + 0.65 * Math.min(1, season.surge) : soaked ? 0.5 : 0, dt);
  moveCamera(dt, time);
  const ahead = 38;
  if (evening) grass.material.uniforms.uCentre.value.set(40, 150);
  else grass.material.uniforms.uCentre.value.set(storm.x + Math.sin(camYaw) * ahead, storm.z - Math.cos(camYaw) * ahead);
  dust.material.uniforms.uCentre.value.copy(grass.material.uniforms.uCentre.value);
  if (mode === 'play' && graphics === 'auto') view.adapt(ms); // before drawing: a change of size wipes the canvas
  view.render();
  if (mode === 'play') {
    hud.update(season, camera, dt, frame);
    sound.update({ rain: storm.raining, speed: Math.hypot(storm.vx, storm.vz) / 50, green: tone, drinking: storm.drinking, gust: season.windOnStorm, hills: pouring ? 0.4 + season.surge : soaked ? 0.4 : 0 });
  }
}
newYear();
setLook(painted);
moveCamera(0, 0);
setGraphics(graphics);

// For checking the look: ?auto lets the robot play, &skip=60 jumps ahead that many seconds.
if (auto) {
  play();
  for (let t = 0; t < Number(query.get('skip') || 0) && mode === 'play'; t += 1 / 30) advance(1 / 30);
  tone = clamp((season.time / 285) * 0.55 + sim.cover * 0.7);
  blend = 1;
  camYaw = storm.yaw;
} else screen('title');
if (query.has('fps')) {
  // For finding out why a device is slow: open the game with ?fps at the end of its address.
  const box = document.body.appendChild(Object.assign(document.createElement('p'), { id: 'fps' }));
  const gl = view.renderer.getContext();
  const chip = gl.getExtension('WEBGL_debug_renderer_info');
  const name = chip ? gl.getParameter(chip.UNMASKED_RENDERER_WEBGL).replace(/^ANGLE \(|\)$/g, '').slice(0, 60) : '';
  let was = 0;
  setInterval(() => {
    const { width, height } = view.renderer.domElement;
    box.textContent = `${frame - was} pictures a second, ${view.level.name}, ${width} x ${height}, trial ${view.measured?.toFixed(1) ?? '-'} ms, ${name}`;
    was = frame;
  }, 1000);
}
window.monsoon = { view, sound, get sim() { return sim; }, get storm() { return storm; }, get season() { return season; }, get mode() { return mode; }, get valley() { return valley; }, get game() { return game; } };
requestAnimationFrame(loop);
