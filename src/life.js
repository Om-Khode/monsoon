// Everything that grows, lives or drifts in the valley.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, riverX, coastZ, noise2, clamp, VILLAGES, S, SN } from './world.js';
import { HOMES } from './season.js';
import { material, shared } from './shared.js';

// Adds the attributes used by the plant shader: where a leaf grows from, and whether it is a leaf.
export function part(geometry, leaf, anchor = [0, 0, 0]) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  g.setAttribute('aAnchor', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => anchor).flat(), 3));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(new Float32Array(n).fill(leaf), 1));
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(new Float32Array(n * 2).fill(-99), 2)); // not a spray of leaves
  return g;
}

function limb(a, b, r0, r1, sides = 5) {
  const from = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(from);
  const g = new THREE.CylinderGeometry(r1, r0, dir.length(), sides, 1, true).translate(0, dir.length() / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  return part(g.translate(...a), 0);
}

function blob([x, y, z], r, squash, seed, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const lump = 1 + 0.34 * noise2(v.x * 2.1 + seed, v.y * 2.1 + v.z * 1.7 + seed) + 0.16 * noise2(v.x * 5 + v.z * 4, v.y * 5 + seed);
    n.setXYZ(i, v.x, v.y / squash, v.z);
    p.setXYZ(i, v.x * r * lump, v.y * r * squash * lump, v.z * r * lump);
  }
  return part(g.translate(x, y, z), 1, [x * 0.8, y - r * 0.3, z * 0.8]);
}

// Small sprays of leaves standing off a blob, so that no canopy has a smooth outline.
function leaves([x, y, z], r, squash, count, seed, big = 1) {
  const rand = rng(seed);
  const verts = [];
  const nor = [];
  const uv = [];
  for (let i = 0; i < count; i++) {
    const n = new THREE.Vector3(rand() * 2 - 1, rand() * 1.5 - 0.42, rand() * 2 - 1).normalize();
    const lump = 1 + 0.34 * noise2(n.x * 2.1 + seed, n.y * 2.1 + n.z * 1.7 + seed);
    const c = new THREE.Vector3(n.x * r * lump, n.y * r * squash * lump, n.z * r * lump).multiplyScalar(0.98);
    const face = n.clone().add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(1.9)).normalize();
    const a = new THREE.Vector3().crossVectors(face, new THREE.Vector3(0.3, 1, 0.2)).normalize();
    const b = new THREE.Vector3().crossVectors(face, a);
    const size = r * (0.36 + 0.2 * rand()) * big;
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      verts.push(x + c.x + (a.x * p + b.x * q) * size, y + c.y + (a.y * p + b.y * q) * size, z + c.z + (a.z * p + b.z * q) * size);
      nor.push(n.x, n.y, n.z);
      uv.push(p + i * 4, q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const out = part(g, 1, [x * 0.8, y - r * 0.3, z * 0.8]);
  out.setAttribute('aCard', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

function broadTree() {
  return mergeGeometries([
    leaves([1.7, 4.9, 0.6], 1.95, 0.72, 24, 1),
    leaves([-1.6, 5.0, 0.7], 1.9, 0.75, 24, 5),
    leaves([0.1, 5.9, -0.9], 2.15, 0.75, 28, 9),
    leaves([0.1, 4.7, 1.5], 1.5, 0.7, 12, 14),
    limb([0, -0.6, 0], [0.1, 2.6, 0], 0.42, 0.26),
    limb([0.1, 2.4, 0], [1.7, 4.6, 0.5], 0.22, 0.07, 4),
    limb([0.1, 2.5, 0], [-1.5, 4.8, 0.8], 0.22, 0.07, 4),
    limb([0.1, 2.6, 0], [0.1, 5.4, -1.2], 0.2, 0.06, 4),
    limb([1.0, 3.7, 0.3], [2.6, 4.3, -0.6], 0.1, 0.04, 3),
    limb([-0.8, 3.8, 0.5], [-2.5, 4.4, -0.2], 0.1, 0.04, 3),
    blob([1.7, 4.9, 0.6], 1.95, 0.72, 1, 1),
    blob([-1.6, 5.0, 0.7], 1.9, 0.75, 5, 1),
    blob([0.1, 5.9, -0.9], 2.15, 0.75, 9, 1),
    blob([0.1, 4.7, 1.5], 1.5, 0.7, 14, 1),
  ]);
}

// The same tree for further away, and for very far away.
const treeAfar = () =>
  mergeGeometries([
    leaves([1.7, 4.9, 0.6], 1.95, 0.72, 9, 1, 1.45),
    leaves([-1.6, 5.0, 0.7], 1.9, 0.75, 9, 5, 1.45),
    leaves([0.1, 5.9, -0.9], 2.15, 0.75, 10, 9, 1.45),
    limb([0, -0.6, 0], [0.1, 3.4, 0], 0.42, 0.24, 3),
    limb([0.1, 2.4, 0], [1.7, 4.6, 0.5], 0.22, 0.07, 3),
    limb([0.1, 2.5, 0], [-1.5, 4.8, 0.8], 0.22, 0.07, 3),
    blob([1.7, 4.9, 0.6], 2.05, 0.72, 1, 0),
    blob([-1.6, 5.0, 0.7], 2.0, 0.75, 5, 0),
    blob([0.1, 5.9, -0.9], 2.25, 0.75, 9, 0),
    blob([0.1, 4.7, 1.5], 1.6, 0.7, 14, 0),
  ]);
const treeFar = () =>
  mergeGeometries([
    limb([0, -0.6, 0], [0.1, 4.4, 0], 0.42, 0.2, 3),
    blob([1.7, 4.9, 0.6], 2.25, 0.74, 1, 0),
    blob([-1.6, 5.0, 0.7], 2.2, 0.77, 5, 0),
    blob([0.1, 5.8, -0.5], 2.45, 0.77, 9, 0),
  ]);

const treeTiny = () => blob([0.05, 5.0, 0], 3.3, 0.62, 5, 0);

function palm(joints = 5, sides = 5, fronds = 10, bends = 5) {
  const parts = [];
  const pts = [];
  for (let i = 0; i <= joints; i++) {
    const t = i / joints;
    pts.push([1.5 * t * t, 7.4 * t - 0.5, 0.25 * t]);
  }
  const thin = 0.11 / joints;
  for (let i = 0; i < joints; i++) parts.push(limb(pts[i], pts[i + 1], 0.23 - i * thin, 0.21 - i * thin, sides));
  const top = pts[joints];
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + (f % 2) * 0.2;
    const lift = f % 2 ? 0.95 : 0.45;
    const verts = [];
    const nor = [];
    let prev = null;
    for (let s = 0; s <= bends; s++) {
      const t = s / bends;
      const out = 3.5 * t;
      const y = top[1] + lift * out * 0.55 - 2.6 * t * t;
      const w = 0.62 * Math.sin(Math.min(1, t * 1.05 + 0.12) * Math.PI) + 0.03;
      const c = Math.cos(a);
      const q = Math.sin(a);
      const l = [top[0] + c * out - q * w, y - 0.18 * w, top[2] + q * out + c * w];
      const r = [top[0] + c * out + q * w, y - 0.18 * w, top[2] + q * out - c * w];
      if (prev) {
        verts.push(...prev[0], ...l, ...prev[1], ...prev[1], ...l, ...r);
        for (let k = 0; k < 6; k++) nor.push(c * 0.35, 0.9, q * 0.35);
      }
      prev = [l, r];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    parts.push(part(g, 1, top));
  }
  return mergeGeometries(parts);
}

const bush = () => mergeGeometries([leaves([0, 0.55, 0], 1.05, 0.72, 16, 3), blob([0, 0.55, 0], 1.05, 0.72, 3, 1), blob([0.8, 0.4, 0.4], 0.72, 0.75, 7, 0)]);
const bushAfar = () => mergeGeometries([leaves([0, 0.55, 0], 1.05, 0.72, 6, 3, 1.4), blob([0, 0.55, 0], 1.12, 0.72, 3, 0), blob([0.8, 0.4, 0.4], 0.75, 0.75, 7, 0)]);
const bushFar = () => blob([0.2, 0.5, 0.1], 1.25, 0.68, 3, 0);

const plantVertex = /* glsl */ `
attribute vec4 aPos;   // x, y, z, turn
attribute vec4 aRnd;   // size, how far it has grown, colour, size while still bare
attribute vec3 aAnchor;
attribute float aLeaf;
attribute vec2 aCard;
varying vec2 vK;
varying vec3 vP, vN;
varying vec3 vC;       // colour, leaf, height in plant
void main() {
  float grow = aRnd.y;
  grow *= 1.0 + 0.14 * sin(grow * 3.14159);
  vec3 p = mix(aAnchor, position, aLeaf > 0.5 ? grow : 1.0);
  vK = aCard;
  float tall = fract(aRnd.z * 17.0);
  p *= vec3(1.12 - 0.3 * tall, 0.82 + 0.5 * tall, 1.12 - 0.3 * tall); // some spread wide, some stand tall
  float size = aRnd.x * mix(aRnd.w, 1.0, sat(grow));
  float c = cos(aPos.w), s = sin(aPos.w);
  mat2 turn = mat2(c, s, -s, c);
  p.xz = turn * p.xz;
  vec3 n = normal;
  n.xz = turn * n.xz;
  float gust = smoothstep(3.0, 0.4, length(aPos.xz - uStorm.xz) / uStormR);
  float sway = (0.012 + 0.05 * gust) * p.y * (0.6 + 0.4 * aLeaf);
  p.x += sway * sin(uTime * (1.4 + gust * 2.0) + aPos.x * 0.12 + p.y * 0.35);
  p.z += sway * 0.7 * cos(uTime * (1.1 + gust * 1.7) + aPos.z * 0.13);
  vP = aPos.xyz + p * size;
  vN = n;
  vC = vec3(aRnd.z, aLeaf, position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

const plantFragment = /* glsl */ `
varying vec3 vP, vN;
varying vec3 vC;
varying vec2 vK;
uniform vec3 uLeafA, uLeafB;
uniform float uTall;
void main() {
  if (vK.x > -50.0) {
    vec2 q = vec2(mod(vK.x + 1.0, 4.0) - 1.0, vK.y);
    float cut = texture2D(uNoise, vK * vec2(0.055, 0.055) + 0.13).b;
    if (cut + dot(q, q) * 0.34 > 0.50) discard;
  }
  if (uPaint > 0.5) {
    // A dark mass, then the leaves put on one dab at a time, lighter towards the top.
    float kind = fract(vC.x * 41.0);
    vec2 q = vec2(vP.x + vP.z * 0.55, vP.y * 1.15 + vP.z * 0.35);
    float w = px(q);
    float b = texture2D(uNoise, q * (uTall > 5.0 ? 0.030 : 0.042)).b;
    float up = smoothstep(-0.45, 0.75, normalize(vN).y);
    vec3 base = kind > 0.72 ? pig(0.07, 0.22, 0.20) : mix(pig(0.09, 0.23, 0.13), pig(0.17, 0.35, 0.17), fract(vC.x * 7.0));
    vec3 tip = mix(pig(0.24, 0.43, 0.20), mix(pig(0.56, 0.69, 0.29), pig(0.75, 0.78, 0.36), step(0.45, fract(vC.x * 13.0))), up);
    if (uTall > 5.0 && kind < 0.10) tip = kind < 0.055 ? mix(pig(0.72, 0.20, 0.12), pig(0.93, 0.42, 0.20), up) : mix(pig(0.80, 0.58, 0.14), pig(0.97, 0.83, 0.32), up);
    if (uTall < 0.0) { base = mix(pig(0.16, 0.36, 0.20), pig(0.42, 0.60, 0.26), up); tip = base; }
    float dab = (1.0 - smoothstep(0.30, 0.38 + w * 0.5, b)) * (0.35 + 0.65 * up);
    vec3 c = mix(mix(base, tip, dab), mix(base, tip, 0.30 * up + 0.08), smoothstep(0.35, 1.1, w));
    if (vC.y < 0.5) c = pig(0.42, 0.27, 0.20);
    gl_FragColor = vec4(plane(c, vP), 0.30 + 0.60 * fract(vC.x * 7.3));
    return;
  }
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vP);
  if (vC.y > 0.5 && uTall < 0.0) N = dot(N, V) < 0.0 ? -N : N;
  float fine = texture2D(uNoise, vP.xz * 0.21 + vP.y * 0.13).a;
  float leafy = texture2D(uNoise, vP.xz * 0.37 + vP.yy * vec2(0.29, 0.41)).a;
  if (vC.y > 0.5) N = normalize(N + (vec3(fine, leafy, 1.0 - fine) - 0.5) * 1.5);
  float clump = texture2D(uNoise, vP.xz * 0.06 + vP.yx * 0.05).r;
  float shade = stormShade(vP) * texture2D(uLand, vP.xz / W + 0.5).g;
  vec3 leaf = mix(uLeafA, uLeafB, sat(vC.x * 0.75 + (clump - 0.5) * 0.9)) * (0.45 + 0.6 * fine + 0.55 * leafy);
  if (uTall > 5.0) {
    // A few trees in flower: gulmohar and amaltas.
    float kind = fract(vC.x * 41.0);
    vec3 bloom = kind < 0.035 ? vec3(0.78, 0.13, 0.03) : vec3(0.86, 0.58, 0.05);
    leaf = mix(leaf, bloom * (0.5 + 0.9 * leafy), step(kind, 0.06) * smoothstep(0.42, 0.62, clump * 0.5 + leafy * 0.5 + 0.08));
    leaf = mix(leaf, leaf * vec3(0.75, 0.9, 1.15), step(0.72, kind)); // darker mango
  }
  vec3 bark = vec3(0.23, 0.155, 0.10) * (0.7 + 0.6 * fine);
  vec3 alb = mix(bark, leaf, step(0.5, vC.y));
  float inside = mix(1.0, 0.40 + 0.60 * smoothstep(0.35, 1.0, vC.z / abs(uTall)), step(0.5, vC.y));
  float nl = dot(N, uSun);
  float wrap = sat((nl + 0.35) / 1.35);
  float through = pow(sat(dot(-V, uSun)), 3.0) * 0.55 * step(0.5, vC.y);
  vec3 col = alb * (sunColor() * (wrap * wrap + through) * shade + ambient(N) * 0.95 * (0.5 + 0.5 * shade) + flashLight(vP)) * inside;
  gl_FragColor = vec4(haze(col, vP), 1.0);
}`;

function scatter(field, count, seed, accept) {
  const r = rng(seed);
  const pos = [];
  const rnd = [];
  for (let tries = 0; tries < count * 14 && pos.length < count * 4; tries++) {
    const x = (r() - 0.5) * 620;
    const z = -310 + r() * 530;
    const y = field.at(x, z);
    const slope = field.normal(x, z)[1];
    const v = accept(x, y, z, slope, r);
    if (!v) continue;
    pos.push(x, y - 0.1, z, r() * 6.283);
    rnd.push(...v);
  }
  return { pos, rnd, count: pos.length / 4 };
}

function instanced(base, spots) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(spots.pos), 4));
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(new Float32Array(spots.rnd), 4));
  g.instanceCount = spots.count;
  return g;
}

export function add(group, geometry, mat, order = 0) {
  const m = new THREE.Mesh(geometry, mat);
  m.frustumCulled = false;
  m.renderOrder = order;
  group.add(m);
  return m;
}

const inVillage = (x, z, d = 45) => VILLAGES.some((v) => Math.hypot(x - v.x, z - v.z) < d);

// One kind of plant. Its lists are filled anew as the camera moves: only what is in view and has grown, simpler further away.
class Stand {
  constructor(group, spots, shapes, mat, order = 0) {
    this.spots = spots;
    this.levels = shapes.map((shape) => {
      const base = mergeVertices(shape);
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
      const data = new THREE.InstancedInterleavedBuffer(new Float32Array(spots.count * 8), 8).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aPos', new THREE.InterleavedBufferAttribute(data, 4, 0));
      g.setAttribute('aRnd', new THREE.InterleavedBufferAttribute(data, 4, 4));
      return { g, data, n: 0, mesh: add(group, g, mat, order) };
    });
  }

  begin() {
    for (const l of this.levels) l.n = 0;
  }

  end() {
    for (const l of this.levels) {
      l.g.instanceCount = l.n;
      l.mesh.visible = l.n > 0;
      if (!l.n) continue;
      l.data.clearUpdateRanges();
      l.data.addUpdateRange(0, l.n * 8);
      l.data.needsUpdate = true;
    }
  }
}

const CELL = 40;
export function makePlants(field, detail = 1) {
  const group = new THREE.Group();
  const forest = (x, z) => noise2(x * 0.017 + 4, z * 0.017) + 0.5 * noise2(x * 0.05, z * 0.05 + 9);
  const trees = scatter(field, Math.round(5200 * detail), 31, (x, y, z, slope, r) => {
    const river = Math.abs(x - riverX(z));
    if (y < 2.2 || y > 95 || slope < 0.8 || river < 10 || inVillage(x, z)) return null;
    const want = 0.32 + 0.75 * forest(x, z) + (river < 32 ? 0.35 : 0);
    if (r() > want) return null;
    return [0.72 + r() * 0.75, 0.26 + r() * 0.4, r(), r() < 0.13 ? 0.55 + r() * 0.25 : 0];
  });
  const palms = scatter(field, Math.round(900 * detail), 32, (x, y, z, slope, r) => {
    const shore = coastZ(x) - z;
    const river = Math.abs(x - riverX(z));
    if (y < 1.1 || slope < 0.86 || river < 9 || (inVillage(x, z) && !(inVillage(x, z, 25.5) && !inVillage(x, z, 23)))) return null;
    if (!(shore < 48 || (river < 26 && r() < 0.25) || inVillage(x, z, 26))) return null;
    return [0.75 + r() * 0.6, 0.1 + r() * 0.3, r(), 0];
  });
  const bushes = scatter(field, Math.round(6500 * detail), 33, (x, y, z, slope, r) => {
    if (y < 1.6 || y > 110 || slope < 0.72 || Math.abs(x - riverX(z)) < 8 || inVillage(x, z)) return null;
    return r() < 0.55 + 0.5 * forest(x, z) ? [0.55 + r() * 1.1, 0.16 + r() * 0.45, r(), 0] : null;
  });
  const look = (a, b, tall, side) =>
    material(plantVertex, plantFragment, {
      side: side ?? THREE.FrontSide,
      uniforms: { uLeafA: { value: new THREE.Color(...a) }, uLeafB: { value: new THREE.Color(...b) }, uTall: { value: tall } },
    });
  const stands = [
    new Stand(group, trees, [broadTree(), treeAfar(), treeFar(), treeTiny()], look([0.045, 0.125, 0.022], [0.17, 0.27, 0.04], 6.6, THREE.DoubleSide)),
    new Stand(group, palms, [palm(), palm(3, 3, 9, 3), palm(2, 3, 7, 2), palm(1, 3, 6, 2)], look([0.09, 0.2, 0.035], [0.24, 0.33, 0.06], -7, THREE.DoubleSide)),
    new Stand(group, bushes, [bush(), bushAfar(), bushFar(), bushFar()], look([0.07, 0.17, 0.03], [0.24, 0.32, 0.06], 1.2, THREE.DoubleSide)),
  ];

  // Soft shadows on the ground, leaning away from the sun.
  const shadow = material(
    /* glsl */ `
    attribute vec4 aPos, aRnd;
    varying vec2 vQ;
    varying float vA;
    varying vec3 vP;
    void main() {
      float grow = aRnd.y;
      vec2 away = -normalize(uSun.xz);
      vec2 q = position.xy;
      float size = aRnd.x * grow;
      vec2 o = away * (q.y * 3.9 + 2.2) + vec2(-away.y, away.x) * q.x * 2.9;
      vec2 at = aPos.xz + o * size;
      vP = vec3(at.x, texture2D(uLand, at / W + 0.5).r + 0.35, at.y);
      vQ = q;
      vA = grow * texture2D(uLand, aPos.xz / W + 0.5).g * stormShade(vP);
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }`,
    /* glsl */ `
    varying vec2 vQ;
    varying float vA;
    varying vec3 vP;
    void main() {
      float a = smoothstep(1.0, 0.2, length(vQ)) * 0.40 * vA * smoothstep(500.0, 200.0, length(vP - cameraPosition));
      if (uPaint > 0.5) a = cut(0.62 - length(vQ)) * 0.30 * vA;
      gl_FragColor = vec4(0.012, 0.022, 0.018, a);
    }`,
    { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide },
  );
  const both = { pos: [...trees.pos, ...palms.pos], rnd: [...trees.rnd, ...palms.rnd], count: trees.count + palms.count };
  const shade = new Stand(group, both, [new THREE.PlaneGeometry(2, 2, 2, 2)], shadow, 1);

  // Where each plant reads its growth from, as the ground shader does.
  const noise = shared.uNoise.value.image;
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const cells = new Map();
  stands.forEach(({ spots }, kind) => {
    spots.pos = Float32Array.from(spots.pos);
    spots.rnd = Float32Array.from(spots.rnd);
    spots.outside = new Float32Array(spots.count);
    spots.noise = new Float32Array(spots.count);
    spots.cell = new Int32Array(spots.count); // the cell of the rules it stands in, and where in it
    spots.fu = new Float32Array(spots.count);
    spots.fv = new Float32Array(spots.count);
    spots.grown = new Float32Array(spots.count);
    for (let i = 0; i < spots.count; i++) {
      const x = spots.pos[i * 4];
      const y = spots.pos[i * 4 + 1];
      const z = spots.pos[i * 4 + 2];
      spots.outside[i] = Math.max(smooth(160, 215, Math.abs(x)), smooth(-210, -265, z));
      const wrap = (v) => Math.floor((v * 0.007 - Math.floor(v * 0.007)) * noise.width) % noise.width;
      spots.noise[i] = noise.data[(wrap(z) * noise.width + wrap(x)) * 4] / 255;
      const u = clamp(((x + S / 2) * SN) / S - 0.5, 0, SN - 1.001);
      const v = clamp(((z + S / 2) * SN) / S - 0.5, 0, SN - 1.001);
      spots.cell[i] = Math.floor(v) * SN + Math.floor(u);
      spots.fu[i] = u % 1;
      spots.fv[i] = v % 1;
      const key = Math.floor((x + 400) / CELL) + 100 * Math.floor((z + 400) / CELL);
      if (!cells.has(key)) cells.set(key, { kinds: [[], [], []], box: new THREE.Box3(), ball: new THREE.Sphere(), far: 0 });
      const c = cells.get(key);
      c.kinds[kind].push(i);
      c.box.expandByPoint(new THREE.Vector3(x, y, z));
    }
  });
  const all = [...cells.values()];
  for (const c of all) {
    c.box.getBoundingSphere(c.ball);
    c.ball.radius += 16; // the height of a tree and its shadow
  }

  const frustum = new THREE.Frustum();
  const matrix = new THREE.Matrix4();
  const seen = [];
  // near and mid: how far away the plants become simpler. Runs often, so it is written plainly.
  let turn = 0;
  group.userData.cull = (camera, green, tone, { near, mid, tiny, bushes: bushFar, shade: shadeFar }, whole) => {
    const tiny2 = tiny * tiny;
    const bushes2 = bushFar * bushFar;
    const shade2 = shadeFar * shadeFar;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const { x: ex, y: ey, z: ez } = camera.position;
    seen.length = 0;
    for (const c of all) {
      const { center, radius } = c.ball;
      c.far = center.distanceTo(camera.position);
      const room = -radius - c.far * 0.11; // the camera turns a little before the next list is made
      let inside = true;
      for (let k = 0; k < 4 && inside; k++) inside = frustum.planes[k].distanceToPoint(center) > room;
      if (inside) seen.push(c);
    }
    seen.sort((a, b) => a.far - b.far); // near ones first, so that they hide what is behind them
    for (const st of stands) st.begin();
    shade.begin();
    // Growth is slow, so a quarter of the plants is looked at each time.
    turn = (turn + 1) & 3;
    for (const { spots } of stands) {
      const { rnd, outside, noise: n, cell, fu, fv, grown } = spots;
      for (let i = whole ? 0 : turn; i < spots.count; i += whole ? 1 : 4) {
        const k = cell[i];
        const u = fu[i];
        const v = fv[i];
        let g = (green[k] * (1 - u) + green[k + 1] * u) * (1 - v) + (green[k + SN] * (1 - u) + green[k + SN + 1] * u) * v;
        if (outside[i] > 0 && tone > 0.1) g = Math.max(g, outside[i] * smooth(0.1 + n[i] * 0.5, 1, tone) * 0.95);
        const t = (g - rnd[i * 4 + 1]) / 0.38;
        grown[i] = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
      }
    }
    const near2 = near * near;
    const mid2 = mid * mid;
    const under = shade.levels[0];
    const dark = under.data.array;
    for (let kind = 0; kind < 3; kind++) {
      const { spots, levels } = stands[kind];
      const { pos, rnd, grown } = spots;
      const reach = kind === 2 ? bushes2 : 1e9;
      for (let s = 0; s < seen.length; s++) {
        const list = seen[s].kinds[kind];
        for (let q = 0; q < list.length; q++) {
          const i = list[q];
          const k = i * 4;
          const grow = grown[i];
          if (grow < 0.004 && rnd[k + 3] === 0) continue;
          const x = pos[k];
          const y = pos[k + 1];
          const z = pos[k + 2];
          const far = (x - ex) * (x - ex) + (y - ey) * (y - ey) + (z - ez) * (z - ez);
          if (far > reach) continue;
          const l = levels[far < near2 ? 0 : far < mid2 ? 1 : far < tiny2 ? 2 : 3];
          const to = l.data.array;
          let o = l.n++ * 8;
          to[o] = x;
          to[o + 1] = y;
          to[o + 2] = z;
          to[o + 3] = pos[k + 3];
          to[o + 4] = rnd[k];
          to[o + 5] = grow;
          to[o + 6] = rnd[k + 2];
          to[o + 7] = rnd[k + 3];
          if (kind === 2 || grow < 0.004 || far > shade2) continue;
          o = under.n++ * 8;
          dark[o] = x;
          dark[o + 1] = y;
          dark[o + 2] = z;
          dark[o + 4] = rnd[k];
          dark[o + 5] = grow;
        }
      }
    }
    for (const st of stands) st.end();
    shade.end();
  };
  group.userData.count = trees.count + palms.count + bushes.count;
  return group;
}

// Grass is only drawn around the storm and wraps as it moves.
export function makeGrass(detail = 1) {
  const count = Math.round(70000 * detail);
  const r = rng(77);
  const base = new THREE.BufferGeometry();
  const v = [];
  for (let b = 0; b < 3; b++) {
    const a = b * 2.1 + 0.3;
    const x = Math.cos(a);
    const z = Math.sin(a);
    v.push(x * 0.12 - z * 0.09, 0, z * 0.12 + x * 0.09, x * 0.12 + z * 0.09, 0, z * 0.12 - x * 0.09, x * 0.5, 1, z * 0.5);
  }
  base.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', base.attributes.position);
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.instanceCount = count;
  const m = material(
    /* glsl */ `
    attribute vec4 aRnd;
    uniform vec2 uCentre;
    varying vec3 vP;
    varying vec3 vC;
    void main() {
      const float A = 230.0;
      vec2 at = (fract(aRnd.xy - uCentre / A) - 0.5) * A + uCentre;
      vec2 uv = at / W + 0.5;
      vec4 land = texture2D(uLand, uv);
      const float e = 1.0 / 512.0;
      float steep = length(vec2(texture2D(uLand, uv + vec2(e, 0.0)).r - land.r, texture2D(uLand, uv + vec2(0.0, e)).r - land.r));
      float g = groundState(at).y;
      float edge = smoothstep(0.5, 0.38, length(at - uCentre) / A);
      float h = smoothstep(0.12 + aRnd.z * 0.45, 0.75 + aRnd.z * 0.25, g) * edge * step(1.6, land.r) * smoothstep(1.5, 0.9, steep);
      for (int i = 0; i < 3; i++) h *= step(44.0, length(at - uVill[i].xy));
      h *= 0.8 + 1.1 * aRnd.w;
      if (uPaint > 0.5) h *= step(0.72, fract(aRnd.z * 29.0)) * 1.25;
      vec3 p = position * vec3(1.0 + aRnd.w, 1.0, 1.0 + aRnd.w);
      float c = cos(aRnd.z * 40.0), s = sin(aRnd.z * 40.0);
      p.xz = mat2(c, s, -s, c) * p.xz;
      float gust = smoothstep(2.4, 0.5, length(at - uStorm.xz) / uStormR);
      float wave = texture2D(uNoise, at * 0.012 + uTime * 0.05).r - 0.4;
      p.xz += position.y * (wave * (0.7 + gust) + 0.10) * vec2(0.9, 0.4);
      vP = vec3(at.x, land.r, at.y) + p * h * 1.25;
      vC = vec3(position.y, aRnd.z, land.g * stormShade(vP));
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }`,
    /* glsl */ `
    varying vec3 vP;
    varying vec3 vC;
    void main() {
      if (uPaint > 0.5) {
        gl_FragColor = vec4(plane(fract(vC.y * 7.0) < 0.5 ? pig(0.27, 0.45, 0.21) : pig(0.66, 0.75, 0.38), vP), 0.10);
        return;
      }
      vec3 V = normalize(cameraPosition - vP);
      vec3 alb = mix(vec3(0.045, 0.11, 0.018), mix(vec3(0.20, 0.33, 0.05), vec3(0.36, 0.42, 0.10), fract(vC.y * 7.0)), vC.x);
      float kind = fract(vC.y * 91.0);
      vec3 petal = kind < 0.5 ? vec3(0.95, 0.70, 0.10) : vec3(0.85, 0.35, 0.55);
      alb = mix(alb, petal, step(0.955, fract(vC.y * 53.0)) * smoothstep(0.55, 0.8, vC.x));
      float through = pow(sat(dot(-V, uSun)), 3.0) * 0.6;
      vec3 col = alb * (sunColor() * (0.55 + through) * vC.z + ambient(vec3(0.0, 1.0, 0.0)) * (0.5 + 0.5 * vC.z) + flashLight(vP));
      gl_FragColor = vec4(haze(col, vP), 1.0);
    }`,
    { side: THREE.DoubleSide, uniforms: { uCentre: { value: new THREE.Vector2() } } },
  );
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.userData.thin = (share) => (g.instanceCount = Math.round(count * share));
  return mesh;
}

// Homes, cooking smoke and people. Each home can be lived in, left, washed away or burnt.
const LEFT = 1;
const WASHED = 2;
const BURNT = 3;
const CLOTH = [[0.85, 0.42, 0.04], [0.62, 0.06, 0.07], [0.09, 0.14, 0.42], [0.86, 0.82, 0.74], [0.78, 0.16, 0.36], [0.10, 0.36, 0.20], [0.88, 0.66, 0.10]];

export function makeVillages(field) {
  const group = new THREE.Group();
  const r = rng(5);
  const spots = { pos: [], rnd: [], count: 0 };
  VILLAGES.forEach((v) => {
    const placed = [];
    for (let i = 0; i < HOMES; i++) {
      // Two loose rings around the tank, doors facing the water.
      const ring = i % 5 < 3 ? 20.4 : 14.8;
      const a = (i / HOMES) * 6.283 + (r() - 0.5) * 0.16;
      const d = ring + (r() - 0.5) * 1.4;
      const x = v.x + Math.cos(a) * d;
      const z = v.z + Math.sin(a) * d;
      placed.push([x, z]);
      spots.pos.push(x, field.at(x, z), z, a + Math.PI + (r() - 0.5) * 0.5);
      spots.rnd.push(0.92 + r() * 0.34, r(), r(), spots.count);
      spots.count++;
    }
  });
  const walls = part(new THREE.BoxGeometry(2.6, 2.4, 3.4).translate(0, 0.9, 0), 0);
  const roof = new THREE.BufferGeometry();
  const A = [-1.75, 1.95, -2.1];
  const B = [1.75, 1.95, -2.1];
  const C = [1.75, 1.95, 2.1];
  const D = [-1.75, 1.95, 2.1];
  const E = [0, 3.35, -1.5];
  const F = [0, 3.35, 1.5];
  roof.setAttribute('position', new THREE.Float32BufferAttribute([D, E, A, D, F, E, B, E, F, B, F, C, A, E, B, C, F, D].flat(), 3));
  roof.computeVertexNormals();
  const door = part(new THREE.BoxGeometry(0.1, 1.5, 0.8).translate(1.3, 0.55, 0.4), 0.5);
  const homes = instanced(mergeGeometries([walls, part(roof, 1), door]), spots);
  const fate = new THREE.InstancedBufferAttribute(new Float32Array(spots.count * 2), 2);
  homes.setAttribute('aFate', fate);
  add(group, homes, material(
    /* glsl */ `
    attribute vec4 aPos, aRnd;
    attribute vec2 aFate;
    attribute float aLeaf;
    varying vec3 vP, vN;
    varying vec4 vC;
    varying float vLamp;
    void main() {
      vLamp = lamp(aRnd.z) * (1.0 - step(0.5, aFate.x));
      float washed = step(1.5, aFate.x) * step(aFate.x, 2.5) * aFate.y;
      float burnt = step(2.5, aFate.x) * aFate.y;
      vec3 p = position * aRnd.x;
      p.y *= 1.0 - 0.45 * burnt;
      float t = washed * 0.75;
      p.xy = mat2(cos(t), sin(t), -sin(t), cos(t)) * p.xy;
      p.y -= washed * washed * 3.9;
      float c = cos(aPos.w), s = sin(aPos.w);
      mat2 m = mat2(c, s, -s, c);
      p.xz = m * p.xz;
      p.z += washed * 7.0;
      vN = normal;
      vN.xz = m * vN.xz;
      vP = aPos.xyz + p;
      vC = vec4(aLeaf, aRnd.y, position.y, aFate.x * step(0.01, aFate.y));
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }`,
    /* glsl */ `
    varying vec3 vP, vN;
    varying vec4 vC;
    varying float vLamp;
    void main() {
      vec3 N = normalize(vN);
      if (uPaint > 0.5) {
        float lit = step(0.0, dot(N, uSun));
        vec3 c = vC.y < 0.4 ? pig(0.97, 0.93, 0.84) : vC.y < 0.7 ? pig(0.55, 0.70, 0.74) : pig(0.93, 0.66, 0.56);
        if (vC.x > 0.75) c = mix(pig(0.80, 0.25, 0.14), pig(0.60, 0.13, 0.12), 0.8 * smoothstep(0.30, 0.42, abs(fract(vP.y * 2.4) - 0.5)));
        else if (vC.x > 0.25) c = mix(pig(0.22, 0.12, 0.12), pig(1.0, 0.94, 0.45), vLamp);
        c *= mix(0.80, 1.0, lit);
        if (vC.w > 0.5) c = mix(vec3(dot(c, vec3(0.33))), pig(0.58, 0.54, 0.52), 0.6) * 0.75;
        if (vC.w > 2.5) c = pig(0.18, 0.14, 0.14);
        gl_FragColor = vec4(plane(c, vP), 0.14 + 0.05 * lit + (vC.x > 0.75 ? 0.06 : 0.0) + (abs(N.y) < 0.3 && abs(N.x) > 0.7 ? 0.025 : 0.0));
        return;
      }
      float fine = texture2D(uNoise, vec2(vP.x + vP.z, vP.y) * 0.12).a;
      vec3 wall = vC.y < 0.4 ? vec3(0.78, 0.68, 0.52) : vC.y < 0.7 ? vec3(0.30, 0.47, 0.56) : vec3(0.76, 0.46, 0.33);
      vec3 tile = vec3(0.50, 0.165, 0.085) * (0.65 + 0.7 * fine) * (0.82 + 0.3 * step(0.5, fract(vP.y * 3.2)));
      vec3 alb = vC.x > 0.75 ? tile : vC.x > 0.25 ? vec3(0.10, 0.06, 0.04) : wall * (0.75 + 0.5 * fine);
      alb *= mix(0.55, 1.0, smoothstep(-0.2, 0.9, vC.z));
      if (vC.w > 0.5) alb = mix(alb, vec3(dot(alb, vec3(0.4)) + 0.05), 0.8) * 0.72; // empty
      if (vC.w > 2.5) alb = vec3(0.035, 0.030, 0.028) * (0.6 + fine);
      alb *= mix(1.0, 0.7, texture2D(uState, vP.xz / S + 0.5).r);
      float shade = stormShade(vP);
      vec3 col = alb * (sunColor() * sat(dot(N, uSun)) * shade + ambient(N) * (0.5 + 0.5 * shade) + flashLight(vP));
      col += vLamp * (vC.x > 0.25 && vC.x < 0.75 ? vec3(3.4, 1.7, 0.5) : wall * vec3(0.42, 0.19, 0.06) * (1.0 - step(0.75, vC.x)));
      gl_FragColor = vec4(haze(col, vP), 1.0);
    }`,
  ));

  // Smoke from every kitchen that is still in use.
  const puff = new THREE.BufferGeometry();
  const quad = [];
  for (let i = 0; i < 6; i++) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) quad.push(x, y, i);
  puff.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3));
  const smoke = instanced(puff, spots);
  smoke.setAttribute('aFate', fate);
  add(group, smoke, material(
    /* glsl */ `
    attribute vec4 aPos, aRnd;
    attribute vec2 aFate;
    varying vec2 vQ;
    varying float vA;
    varying vec3 vP;
    void main() {
      float t = fract(position.z / 6.0 + uTime * 0.075 + aRnd.z);
      vec3 c = aPos.xyz + vec3(0.0, 3.4 * aRnd.x + t * 9.0, 0.0);
      c.x += t * t * 5.0 + sin(uTime * 0.7 + aRnd.z * 30.0 + t * 4.0) * t * 0.8;
      float size = 0.45 + t * 1.9;
      vec4 v = viewMatrix * vec4(c, 1.0);
      v.xy += position.xy * size;
      vP = c;
      vQ = position.xy;
      vA = smoothstep(0.0, 0.12, t) * (1.0 - t) * (1.0 - step(0.5, aFate.x)) * (1.0 - 0.8 * smoothstep(1.3, 0.6, length(aPos.xz - uStorm.xz) / uStormR) * uRain);
      gl_Position = projectionMatrix * v;
    }`,
    /* glsl */ `
    varying vec2 vQ;
    varying float vA;
    varying vec3 vP;
    void main() {
      float a = smoothstep(1.0, 0.1, length(vQ)) * vA * 0.42;
      if (uPaint > 0.5) {
        gl_FragColor = vec4(plane(pig(0.95, 0.94, 0.90), vP), cut(vA * 0.8 - length(vQ)) * 0.45);
        return;
      }
      if (a < 0.01) discard;
      gl_FragColor = vec4(haze(ambient(vec3(0.0, 1.0, 0.0)) * 1.25 + sunColor() * 0.10, vP), a);
    }`,
    { transparent: true, depthWrite: false },
  ), 4);

  // Evening: a lamp at every door behind which somebody lives, and the light it throws on the ground.
  const lamps = new THREE.Group();
  const flat = new THREE.BufferGeometry();
  flat.setAttribute('position', new THREE.Float32BufferAttribute([0, 1].flatMap((up) => [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([x, y]) => [x, y, up])), 3));
  const glow = instanced(flat, spots);
  glow.setAttribute('aFate', fate);
  add(lamps, glow, material(
    /* glsl */ `
    attribute vec4 aPos, aRnd;
    attribute vec2 aFate;
    varying vec3 vQ;
    varying float vA;
    void main() {
      float c = cos(aPos.w), s = sin(aPos.w);
      vec2 door = mat2(c, s, -s, c) * vec2(2.3, 0.4) * aRnd.x;
      vec3 at = aPos.xyz + vec3(door.x, 0.0, door.y);
      vA = lamp(aRnd.z) * (1.0 - step(0.5, aFate.x)) * (0.92 + 0.08 * sin(uTime * (5.0 + aRnd.y * 3.0) + aRnd.y * 40.0));
      vQ = position;
      vec4 v;
      if (position.z > 0.5) {
        v = viewMatrix * vec4(at + vec3(0.0, 1.3, 0.0), 1.0);
        v.xy += position.xy * mix(3.6, 2.7, uPaint);
        v.z += 2.0; // in front of its own wall
      } else v = viewMatrix * vec4(at + vec3(position.x * 6.5, 0.35, position.y * 6.5), 1.0);
      gl_Position = projectionMatrix * v;
    }`,
    /* glsl */ `
    varying vec3 vQ;
    varying float vA;
    void main() {
      float r = length(vQ.xy);
      if (r > 1.0 || vA < 0.01) discard;
      if (uPaint > 0.5) {
        // A round flame in two flat yellows.
        if (vQ.z < 0.5) discard;
        gl_FragColor = vec4(mix(pig(1.0, 0.86, 0.22), pig(1.0, 0.98, 0.62), cut(0.42 - r)), cut(0.8 - r) * vA);
        return;
      }
      float fall = (1.0 - r) * (1.0 - r);
      gl_FragColor = vQ.z > 0.5 ? vec4(vec3(3.2, 1.65, 0.55), (fall * 0.55 + smoothstep(0.16, 0.02, r) * 0.45) * vA) : vec4(vec3(0.95, 0.46, 0.14), fall * 0.62 * vA);
    }`,
    { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 },
  ), 6);
  lamps.visible = false;
  group.add(lamps);

  // Two people for each home. They dance in good rain and run to higher ground in a flood.
  const crowd = { pos: [], rnd: [], count: 0 };
  const cloth = [];
  VILLAGES.forEach((v, i) => {
    for (let k = 0; k < HOMES * 2; k++) {
      crowd.pos.push(v.x, v.ground, v.z, r() * 6.283);
      crowd.rnd.push(r(), r(), k, i);
      cloth.push(...CLOTH[Math.floor(r() * CLOTH.length)]);
      crowd.count++;
    }
  });
  const body = part(new THREE.CylinderGeometry(0.17, 0.42, 1.25, 6).translate(0, 0.62, 0), 0);
  const head = part(new THREE.IcosahedronGeometry(0.24, 1).translate(0, 1.45, 0), 1);
  const arm = (side) => limb([side * 0.18, 1.05, 0], [side * 0.62, 1.5, 0], 0.07, 0.06, 4);
  const people = instanced(mergeGeometries([body, head, arm(1), arm(-1)]), crowd);
  people.setAttribute('aCloth', new THREE.InstancedBufferAttribute(new Float32Array(cloth), 3));
  const lives = { uHomes: { value: new THREE.Vector3(HOMES, HOMES, HOMES) } };
  add(group, people, material(
    /* glsl */ `
    attribute vec4 aPos, aRnd;
    attribute vec3 aCloth;
    attribute float aLeaf;
    uniform vec3 uHomes;
    varying vec3 vP, vN, vC;
    void main() {
      int i = int(aRnd.w + 0.5);
      float tank = uVill[i].w;
      float here = step(aRnd.z, uHomes[i] * 2.0 - 0.5);
      float rain = smoothstep(1.3, 0.7, length(aPos.xz - uStorm.xz) / uStormR) * uRain;
      float flood = smoothstep(0.92, 1.08, tank);
      float joy = rain * (1.0 - flood);
      float a = aPos.w + sin(uTime * (0.10 + aRnd.x * 0.12) + aRnd.y * 20.0) * 0.9;
      float d = mix(11.8 + aRnd.y * 11.0, 11.9 + aRnd.y * 2.4, max(joy, smoothstep(0.25, 0.1, tank))); // gather at the tank
      d = mix(d, 25.5 + aRnd.y * 5.0, flood);
      vec2 at = aPos.xz + vec2(cos(a), sin(a)) * d;
      float hop = abs(sin(uTime * (5.0 + aRnd.x * 2.0) + aRnd.y * 9.0)) * joy;
      vec3 p = position * (1.0 + 0.45 * uPaint);
      p.y += step(0.9, position.y) * step(0.25, abs(position.x)) * (0.55 * joy - 0.75 * (1.0 - joy)); // arms up
      float t = a + (joy > 0.4 ? uTime * 1.6 : 0.0) + 1.57;
      float c = cos(t), s = sin(t);
      p.xz = mat2(c, s, -s, c) * p.xz;
      vN = normal;
      vN.xz = mat2(c, s, -s, c) * vN.xz;
      vP = vec3(at.x, texture2D(uLand, at / W + 0.5).r + hop * 0.7, at.y) + p * 1.15 * here;
      vC = mix(aCloth, vec3(0.16, 0.085, 0.05), max(aLeaf, step(0.25, abs(position.x)) * step(0.9, position.y)));
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }`,
    /* glsl */ `
    varying vec3 vP, vN, vC;
    void main() {
      if (uPaint > 0.5) {
        gl_FragColor = vec4(plane(pow(clamp(vC * 1.12, 0.0, 1.0), vec3(0.85)), vP), 0.24);
        return;
      }
      float shade = stormShade(vP);
      vec3 N = normalize(vN);
      vec3 col = vC * (sunColor() * sat(dot(N, uSun) * 0.7 + 0.3) * shade + ambient(N) * (0.5 + 0.5 * shade) + flashLight(vP));
      gl_FragColor = vec4(haze(col, vP), 1.0);
    }`,
    { uniforms: lives },
  ));

  const target = new Float32Array(spots.count);
  const start = new Float32Array(spots.count * 2); // houses that already stood empty when the year began
  const order = (village, k) => village * HOMES + ((k * 5) % HOMES);
  group.userData = {
    lamps,
    // Shows every home as it was at the start of the year, or of all years, while a picture is taken.
    whole(yes, all) {
      if (yes) {
        this.kept = fate.array.slice();
        if (all) fate.array.fill(0);
        else fate.array.set(start);
      } else fate.array.set(this.kept);
      fate.needsUpdate = true;
    },
    reset(homes) {
      start.fill(0);
      target.fill(0);
      homes.forEach((n, village) => {
        for (let k = 0; k < HOMES - n; k++) {
          const h = order(village, k);
          target[h] = start[h * 2] = LEFT;
          start[h * 2 + 1] = 1;
        }
      });
      fate.array.set(start);
      fate.needsUpdate = true;
    },
    lose(village, how, n) {
      const kind = { left: LEFT, washed: WASHED, burnt: BURNT }[how];
      for (let k = 0; k < HOMES && n > 0; k++) {
        const h = order(village, k);
        if (target[h]) continue;
        target[h] = kind;
        fate.array[h * 2] = kind;
        n--;
      }
    },
    update(dt, villages) {
      let moved = false;
      for (let h = 0; h < target.length; h++) {
        if (target[h] && fate.array[h * 2 + 1] < 1) {
          fate.array[h * 2 + 1] = Math.min(1, fate.array[h * 2 + 1] + dt * 0.5);
          moved = true;
        }
      }
      if (moved) fate.needsUpdate = true;
      lives.uHomes.value.set(...villages.map((v) => v.homes));
    },
  };
  return group;
}

export function makeRain() {
  const count = 5200;
  const r = rng(91);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.instanceCount = count;
  const m = material(
    /* glsl */ `
    attribute vec4 aRnd;
    varying float vA;
    varying vec3 vP;
    void main() {
      float up = uDrink * (1.0 - uRain);
      float a = aRnd.x * 6.2832 + up * uTime * 0.5, d = sqrt(aRnd.y) * uStormR * mix(1.02, 0.62, step(0.05, up));
      vec2 at = uStorm.xz + vec2(cos(a), sin(a)) * d;
      float top = uStorm.y - uStormR * 0.18;
      float ground = max(0.0, texture2D(uLand, at / W + 0.5).r);
      float fall = fract(aRnd.z + uTime * (0.95 + aRnd.w * 0.5));
      if (up > 0.05) fall = 1.0 - fract(aRnd.z + uTime * (0.35 + aRnd.w * 0.3)); // lifted off the water
      float y = mix(top, ground, fall);
      vec3 p = vec3(at.x, y, at.y);
      vec3 V = normalize(cameraPosition - p);
      vec3 down = normalize(vec3(0.10, -1.0, 0.04));
      vec3 side = normalize(cross(down, V));
      float dist = length(cameraPosition - p);
      p += side * position.x * max(0.045, dist * 0.00062) * (1.0 + 0.5 * uPaint) - down * position.y * (2.6 + aRnd.w * 2.4) * (1.0 + 0.8 * uPaint);
      vP = p;
      vA = max(smoothstep(aRnd.w * 0.6, aRnd.w * 0.6 + 0.4, uRain), step(0.55, aRnd.w) * up * 0.8) * (1.0 - position.y * 0.8) * 0.62;
      if (uPaint > 0.5) vA *= step(0.58, fract(aRnd.w * 13.0));
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
    /* glsl */ `
    varying float vA;
    varying vec3 vP;
    void main() {
      if (vA < 0.01) discard;
      if (uPaint > 0.5) {
        gl_FragColor = vec4(pig(0.97, 0.96, 0.92), step(0.08, vA) * (0.45 + 0.6 * vA));
        return;
      }
      vec3 V = normalize(vP - cameraPosition);
      vec3 col = ambient(vec3(0.0, 1.0, 0.0)) * 1.3 + sunColor() * pow(sat(dot(V, uSun)), 3.0) * 0.5 + flashLight(vP) * 0.3;
      gl_FragColor = vec4(col, vA);
    }`,
    { transparent: true, depthWrite: false, side: THREE.DoubleSide },
  );
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}

// The short hard rain that falls out of a broken wind.
export function makeShower() {
  const count = 2600;
  const r = rng(92);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.instanceCount = count;
  const u = { uAt: { value: new THREE.Vector4(0, 0, 38, 0) } };
  const m = material(
    /* glsl */ `
    attribute vec4 aRnd;
    uniform vec4 uAt;
    varying float vA;
    varying vec3 vP;
    void main() {
      float a = aRnd.x * 6.2832, d = sqrt(aRnd.y) * uAt.z * 1.25;
      vec2 at = uAt.xy + vec2(cos(a), sin(a)) * d;
      float ground = max(0.0, texture2D(uLand, at / W + 0.5).r);
      float fall = fract(aRnd.z + uTime * (1.3 + aRnd.w * 0.6));
      vec3 p = vec3(at.x + fall * 9.0 - 4.5, mix(ground + 50.0 + 14.0 * aRnd.w, ground, fall), at.y);
      vec3 down = normalize(vec3(0.17, -1.0, 0.0));
      vec3 side = normalize(cross(down, normalize(cameraPosition - p)));
      p += side * position.x * max(0.05, length(cameraPosition - p) * 0.0007) - down * position.y * (3.4 + aRnd.w * 2.6);
      vP = p;
      vA = smoothstep(aRnd.w * 0.7, aRnd.w * 0.7 + 0.3, uAt.w) * (1.0 - position.y * 0.8) * 0.7 * smoothstep(0.0, 0.12, fall);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
    /* glsl */ `
    varying float vA;
    varying vec3 vP;
    void main() {
      if (vA < 0.01) discard;
      if (uPaint > 0.5) gl_FragColor = vec4(pig(0.97, 0.96, 0.92), step(0.08, vA) * (0.45 + 0.6 * vA));
      else gl_FragColor = vec4(ambient(vec3(0.0, 1.0, 0.0)) * 1.4 + flashLight(vP) * 0.3, vA);
    }`,
    { transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u },
  );
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;
  mesh.userData.update = (shower, dt) => {
    const at = u.uAt.value;
    if (shower) at.set(shower.x, shower.z, shower.radius, at.w);
    at.w = Math.max(0, Math.min(1, at.w + (shower && shower.left > 0.4 ? dt * 3 : -dt * 1.4)));
    mesh.visible = at.w > 0.01;
  };
  return mesh;
}

// Dust hanging over dry land.
export function makeDust() {
  const count = 1600;
  const r = rng(12);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from({ length: count * 3 }, () => r()), 3));
  const m = material(
    /* glsl */ `
    uniform vec2 uCentre;
    varying float vA;
    void main() {
      const float A = 260.0;
      vec2 at = (fract(position.xz - (uCentre - vec2(uTime * 5.0, uTime * 1.5)) / A) - 0.5) * A + uCentre;
      float ground = max(0.0, texture2D(uLand, at / W + 0.5).r);
      vec3 p = vec3(at.x, ground + 1.0 + position.y * position.y * 34.0 + sin(uTime * 0.6 + position.x * 50.0), at.y);
      vec2 st = groundState(at);
      vec4 v = viewMatrix * vec4(p, 1.0);
      vA = (1.0 - sat(st.y * 2.0 + st.x * 2.0)) * step(0.5, texture2D(uLand, at / W + 0.5).r) * smoothstep(5.0, 40.0, -v.z) * smoothstep(0.5, 0.35, length(at - uCentre) / A) * (1.0 - uGreen);
      gl_PointSize = (0.5 + position.y) * 420.0 / -v.z;
      gl_Position = projectionMatrix * v;
    }`,
    /* glsl */ `
    varying float vA;
    void main() {
      float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vA * 0.30;
      if (a < 0.004 || uPaint > 0.5) discard;
      gl_FragColor = vec4(horizonColor() * 1.25, a);
    }`,
    { transparent: true, depthWrite: false, uniforms: { uCentre: { value: new THREE.Vector2() } } },
  );
  const mesh = new THREE.Points(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

// Egrets arrive once the valley starts to recover.
export function makeBirds() {
  const count = 54;
  const r = rng(63);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.9, 0, 0, 0.7, 1.9, 0, 0.25, 0, 0, -0.9, -1.9, 0, 0.25, 0, 0, 0.7], 3));
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.instanceCount = count;
  const m = material(
    /* glsl */ `
    attribute vec4 aRnd;
    varying float vL;
    varying vec3 vP;
    void main() {
      float flock = floor(aRnd.x * 3.0);
      float show = smoothstep(0.18 + flock * 0.2, 0.28 + flock * 0.2, uGreen);
      vec2 home = flock < 0.5 ? vec2(20.0, 90.0) : flock < 1.5 ? vec2(-50.0, -30.0) : vec2(40.0, -130.0);
      float a = uTime * (0.16 + flock * 0.02) + flock * 2.0 + aRnd.y * 0.75;
      float rad = 46.0 + flock * 12.0 + aRnd.z * 14.0;
      vec3 c = vec3(home.x + cos(a) * rad, 26.0 + flock * 7.0 + aRnd.w * 9.0 + sin(uTime * 0.5 + aRnd.y * 9.0) * 2.0, home.y + sin(a) * rad);
      vec3 p = position;
      p.y += abs(p.x) * (0.15 + 0.55 * sin(uTime * 7.0 + aRnd.y * 40.0));
      float t = -a;
      float cs = cos(t), sn = sin(t);
      p.xz = mat2(cs, sn, -sn, cs) * p.xz;
      vP = c + p * vec3(0.85, 0.85, 0.6) * show * (1.0 - 0.15 * uPaint);
      vL = 0.75 + 0.25 * step(0.5, abs(position.x));
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }`,
    /* glsl */ `
    varying float vL;
    varying vec3 vP;
    void main() {
      if (uPaint > 0.5) {
        gl_FragColor = vec4(pig(0.99, 0.98, 0.94), 0.6);
        return;
      }
      gl_FragColor = vec4(haze(vec3(0.95, 0.94, 0.90) * vL * (sunColor() * 0.28 + ambient(vec3(0.0, 1.0, 0.0)) * 0.6), vP), 1.0);
    }`,
    { side: THREE.DoubleSide },
  );
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
