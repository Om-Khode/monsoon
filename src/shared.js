// Values and shader code shared by everything that is drawn.
import * as THREE from 'three';
import { VILLAGES } from './world.js';
import { paintKit } from './paint.js';

export const sun = new THREE.Vector3(-0.74, 0.5, -0.45).normalize();

export const shared = {
  uTime: { value: 0 },
  uGreen: { value: 0 },
  uSun: { value: sun },
  uStorm: { value: new THREE.Vector3() },
  uStormR: { value: 25 },
  uRain: { value: 0 },
  uWater: { value: 0.4 },
  uFlash: { value: 0 },
  uFlashPos: { value: new THREE.Vector3() },
  uGloom: { value: 0 }, // how dark the sky is
  uDrink: { value: 0 },
  uDusk: { value: 0 }, // evening, at the end of the fifth year
  uLamps: { value: 0 }, // how many of the lamps are lit
  uVill: { value: VILLAGES.map((v) => new THREE.Vector4(v.x, v.z, 0, 0.3)) }, // x, z, ground, water in the tank
  uTurn: { value: new THREE.Vector3(...VILLAGES.map((v) => v.turn)) },
  uState: { value: null },
  uLand: { value: null },
  uNoise: { value: null },
};

export const common = /* glsl */ `
uniform float uTime, uGreen, uStormR, uRain, uWater, uFlash, uGloom, uDrink, uDusk, uLamps;
// The two looks are compiled apart, so that neither carries the weight of the other.
#ifdef PAINTED
#define uPaint 1.0
#else
#define uPaint 0.0
#endif
uniform vec4 uVill[3];
uniform vec3 uTurn;
uniform vec3 uSun, uStorm, uFlashPos;
uniform sampler2D uState, uLand, uNoise;
const float W = 1024.0;
const float S = 640.0;

float sat(float x) { return clamp(x, 0.0, 1.0); }

// In the evening the sun of the day serves as the moon.
vec3 sunColor() { return mix(mix(vec3(2.75, 1.86, 1.13), vec3(3.2, 2.7, 2.05), uGreen) * (1.0 - 0.68 * uGloom), vec3(0.32, 0.42, 0.64), uDusk); }
vec3 horizonColor() { return mix(mix(mix(vec3(0.60, 0.345, 0.175), vec3(0.33, 0.45, 0.49), uGreen), vec3(0.185, 0.225, 0.245), uGloom * 0.9), vec3(0.058, 0.078, 0.122), uDusk); }
vec3 zenithColor() { return mix(mix(mix(vec3(0.135, 0.165, 0.195), vec3(0.035, 0.105, 0.21), uGreen), vec3(0.050, 0.064, 0.078), uGloom * 0.9), vec3(0.014, 0.026, 0.066), uDusk); }

vec3 skyBase(vec3 d) {
  vec3 c = mix(horizonColor(), zenithColor(), 1.0 - exp(-max(d.y, 0.0) * 3.0));
  float s = max(dot(d, uSun), 0.0);
  return c + sunColor() * (pow(s, 6.0) * 0.055 + pow(s, 60.0) * 0.12);
}

vec3 ambient(vec3 n) {
  vec3 up = mix(horizonColor(), zenithColor(), 0.5) * 1.25;
  vec3 down = mix(vec3(0.30, 0.17, 0.09), vec3(0.09, 0.13, 0.06), uGreen) * (1.0 - 0.85 * uDusk);
  return mix(down, up, n.y * 0.5 + 0.5);
}

vec3 haze(vec3 c, vec3 p) {
  vec3 v = p - cameraPosition;
  float d = length(v);
  v /= d;
  float low = exp(-max(p.y, 0.0) * 0.012);
  float f = 1.0 - exp(-pow(d * mix(0.0019, 0.00135, uGreen), 1.6) * (0.55 + 0.45 * low));
  return mix(c, skyBase(vec3(v.x, max(v.y, 0.0) * 0.5, v.z)), f);
}

// x wetness, y greenness. Land outside the playable valley follows the total score.
vec2 groundState(vec2 p) {
  vec2 s = texture2D(uState, p / S + 0.5).rg;
  float outside = max(smoothstep(160.0, 215.0, abs(p.x)), smoothstep(-210.0, -265.0, p.y));
  float n = texture2D(uNoise, p * 0.007).r;
  s.y = max(s.y, outside * smoothstep(0.1 + n * 0.5, 1.0, uGreen) * 0.95);
  return s;
}

float stormShade(vec3 p) {
  vec2 q = p.xz + uSun.xz / uSun.y * (uStorm.y - p.y);
  return 1.0 - 0.74 * smoothstep(1.2, 0.4, length(q - uStorm.xz) / uStormR);
}

// For colours that do not come from the light: water and foam.
float night() { return 1.0 - 0.86 * uDusk; }

// One lamp after another, each at its own moment.
float lamp(float moment) { return smoothstep(moment, moment + 0.06, uLamps * 1.06); }

vec3 flashLight(vec3 p) {
  vec3 v = p - uFlashPos;
  return vec3(0.75, 0.85, 1.0) * uFlash * 3.0 / (1.0 + dot(v, v) * 0.0011);
}
`;

const made = [];
// painted: the miniature look. lite: less fine detail, for phones and other small graphics chips.
export function setShaders({ painted, lite }) {
  for (const m of made) {
    if (!!m.defines.PAINTED === painted && !!m.defines.LITE === lite) continue;
    delete m.defines.PAINTED;
    delete m.defines.LITE;
    if (painted) m.defines.PAINTED = 1;
    if (lite) m.defines.LITE = 1;
    m.needsUpdate = true;
  }
}

export function material(vertexShader, fragmentShader, options = {}) {
  const { uniforms = {}, ...rest } = options;
  // Alpha in the picture belongs to the opaque things, which keep their outline number there.
  if (rest.transparent) {
    Object.assign(rest, {
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
  }
  const m = new THREE.ShaderMaterial({
    uniforms: { ...shared, ...uniforms },
    vertexShader: common + vertexShader,
    fragmentShader: common + paintKit + fragmentShader,
    ...rest,
  });
  m.defines = { ...rest.defines };
  made.push(m);
  return m;
}
