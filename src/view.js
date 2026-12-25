// Draws the scene, then the storm as a real volume of cloud, then glow and film response.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { material, setShaders } from './shared.js';
import { paintJoin, billows } from './paint.js';

// pixels: the most that are drawn, smooth: samples along edges, cloud: share of the width and height it is drawn at,
// near, mid and tiny: how far away the plants become simpler, bushes and shade: how far away they are drawn at all, grass: share of the blades.
export const LEVELS = {
  full: { name: 'full', pixels: 2.1e6, density: 1.5, smooth: 4, glow: true, lite: false, cloud: 0.5, steps: 44, lights: 4, sharp: 8, near: 150, mid: 300, tiny: 1000, bushes: 1000, shade: 500, grass: 0.8 },
  medium: { name: 'medium', pixels: 1.3e6, density: 1.5, smooth: 2, glow: true, lite: false, cloud: 0.42, steps: 32, lights: 3, sharp: 4, near: 105, mid: 220, tiny: 440, bushes: 420, shade: 400, grass: 0.5 },
  light: { name: 'light', pixels: 0.52e6, density: 1.25, smooth: 0, glow: false, lite: true, cloud: 0.36, steps: 22, lights: 2, sharp: 2, near: 0, mid: 130, tiny: 240, bushes: 260, shade: 260, grass: 0.25 },
};
const LOWER = { full: 'medium', medium: 'light' };

const quadVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const cloudFragment = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uDepth;
uniform sampler3D uVol;
uniform mat4 uInvProj, uInvView;
uniform vec3 uEye;
uniform float uGroundY, uShow;

float cloud(vec3 p, bool fine) {
  vec3 q = (p - uStorm) / uStormR;
  float r = length(q.xz);
  // Heaped towers on a flat base.
  float heap = 0.10 * sin(q.x * 4.1 + 0.6) * cos(q.z * 3.7 + 1.1);
  float tall = q.y > 0.0 ? q.y / (0.80 + heap) : -q.y / 0.27;
  float shape = 1.0 - length(vec2(r * 0.90, tall));
  if (shape < -0.42) return 0.0;
  vec3 w = (p - uStorm) * 0.0165 * pow(35.0 / uStormR, 0.7) + vec3(uTime * 0.0040, -uTime * 0.0070, uTime * 0.0022);
  float n = textureLod(uVol, w, 0.0).r;
  float d = shape * 1.25 + (n - 0.42) * 1.30;
  if (d < -0.12) return 0.0;
  if (fine && d < 0.70) d -= (1.0 - textureLod(uVol, w * 3.9 + 0.3, 0.0).g) * 0.40 - 0.13;
  return smoothstep(0.02, 0.42, d) * smoothstep(-0.36, -0.20, q.y + (n - 0.5) * 0.10);
}

float hg(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (k * sqrt(k)); }

void main() {
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  if (uShow < 0.5) return;
  float z = texture2D(uDepth, vUv).r;
  vec4 far = uInvProj * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  vec3 vp = far.xyz / far.w;
  float limit = length(vp);
  vec3 dir = normalize(mat3(uInvView) * vp);

  float R = uStormR;
  vec3 lo = vec3(uStorm.x - R * 1.45, uRain > 0.01 ? uGroundY : uStorm.y - R * 0.45, uStorm.z - R * 1.45);
  vec3 hi = vec3(uStorm.x + R * 1.45, uStorm.y + R * 1.25, uStorm.z + R * 1.45);
  vec3 a = (lo - uEye) / dir, b = (hi - uEye) / dir;
  vec3 mn = min(a, b), mx = max(a, b);
  float t0 = max(max(max(mn.x, mn.y), mn.z), 0.0);
  float t1 = min(min(min(mx.x, mx.y), mx.z), limit);
  if (t1 <= t0) return;

  float dt = (t1 - t0) / float(STEPS);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = t0 + dt * jitter;
  float T = 1.0;
  vec3 L = vec3(0.0);
  float c = dot(dir, uSun);
  float phase = mix(hg(c, 0.62), hg(c, -0.18), 0.45);
  vec3 sunL = sunColor() * (0.17 + phase * 0.40);
  vec3 up = mix(horizonColor(), zenithColor(), 0.5) * mix(1.25, 0.95, uWater);
  vec3 under = mix(vec3(0.085, 0.066, 0.060), vec3(0.042, 0.060, 0.070), uGreen);
  float heavy = 0.55 + 1.15 * uWater;
  float sigma = 0.21 * heavy;

  for (int i = 0; i < STEPS; i++) {
    vec3 p = uEye + dir * t;
    float d = cloud(p, true);
    if (d > 0.01) {
      float tau = 0.0;
      float ls = R * 0.10;
      vec3 q = p;
      for (int k = 0; k < LIGHTS; k++) {
        q += uSun * ls;
        tau += cloud(q, false) * ls;
        ls *= LIGHT_STRIDE;
      }
      tau *= sigma;
      float lit = exp(-tau * 0.70) * 0.82 + exp(-tau * 0.14) * 0.18;
      float high = sat((p.y - uStorm.y) / R * 0.9 + 0.32);
      float powder = 1.0 - 0.55 * exp(-d * 3.2);
      vec3 S = sunL * lit * powder + mix(under, up, high) * mix(1.0, 0.62, uWater * (1.0 - high));
      S *= mix(vec3(1.0), vec3(0.60, 0.66, 0.74), smoothstep(0.3, 1.0, uWater) * (1.0 - 0.75 * high));
      vec3 f = p - uFlashPos;
      S += vec3(0.72, 0.82, 1.0) * uFlash * 9.0 / (1.0 + dot(f, f) * 0.030);
      float s = d * sigma;
      float tr = exp(-s * dt);
      L += T * S * (1.0 - tr);
      T *= tr;
    } else if (uRain > 0.01 && p.y < uStorm.y) {
      // Curtain of rain.
      float r = length(p.xz - uStorm.xz) / R;
      float edge = smoothstep(1.12, 0.35, r);
      if (edge > 0.0) {
        float n = texture2D(uNoise, vec2(atan(p.z - uStorm.z, p.x - uStorm.x) * 0.32 + r * 0.2, p.y * 0.0045 + uTime * 0.42)).r;
        float mist = exp(-max(p.y - uGroundY, 0.0) * 0.13) * 0.8;
        float s = uRain * edge * (0.15 + 2.2 * smoothstep(0.34, 0.72, n) + mist) * 0.036;
        float tr = exp(-s * dt);
        vec3 S = up * 0.50 + sunL * 0.10 + vec3(0.72, 0.82, 1.0) * uFlash * 0.35;
        L += T * S * (1.0 - tr);
        T *= tr;
      }
    }
    if (T < 0.015) { T = 0.0; break; }
    t += dt;
  }
  gl_FragColor = vec4(haze(L / max(1.0 - T, 1e-3), uEye + dir * mix(t0, t1, 0.35)) * (1.0 - T), T);
}`;

const joinFragment = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uScene, uCloud;
uniform vec2 uTexel;
void main() {
  vec3 col = texture2D(uScene, vUv).rgb;
  vec4 c = vec4(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    float w = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
    c += texture2D(uCloud, vUv + vec2(float(x), float(y)) * uTexel) * w;
  }
  c /= 16.0;
  col = col * c.a + c.rgb;
  vec2 q = vUv - 0.5;
  col *= 1.0 - dot(q, q) * 0.55;
  gl_FragColor = vec4(min(col, vec3(24.0)), 1.0);
  // These two do something only when this is the last step before the screen.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class WorldPass extends Pass {
  constructor(scene, camera, volume) {
    super();
    this.painting = false;
    this.share = 0.5;
    this.scene = scene;
    this.camera = camera;
    this.sceneRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.sceneRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    this.cloudRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.cloud = new FullScreenQuad(
      material(quadVertex, cloudFragment, {
        defines: { STEPS: 44, LIGHTS: 4, LIGHT_STRIDE: '1.55' },
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uDepth: { value: this.sceneRT.depthTexture },
          uVol: { value: volume },
          uInvProj: { value: camera.projectionMatrixInverse },
          uInvView: { value: camera.matrixWorld },
          uEye: { value: camera.position },
          uGroundY: { value: 0 },
          uShow: { value: 1 },
        },
      }),
    );
    this.join = new FullScreenQuad(
      material(quadVertex, joinFragment, {
        depthTest: false,
        depthWrite: false,
        uniforms: { uScene: { value: this.sceneRT.texture }, uCloud: { value: this.cloudRT.texture }, uTexel: { value: new THREE.Vector2() } },
      }),
    );
    this.painted = new FullScreenQuad(
      material(quadVertex, paintJoin, {
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uScene: { value: this.sceneRT.texture },
          uDepth: { value: this.sceneRT.depthTexture },
          uInvProj: { value: camera.projectionMatrixInverse },
          uInvView: { value: camera.matrixWorld },
          uEye: { value: camera.position },
          uShow: this.cloud.material.uniforms.uShow,
          uPuff: { value: billows().map((p) => new THREE.Vector4(...p)) },
          uPixel: { value: 0.001 },
          uFine: { value: new THREE.Vector2() },
        },
      }),
    );
  }

  setSize(w, h) {
    this.painted.material.uniforms.uFine.value.set(1, 1).multiplyScalar(Math.max(1, h / 900)).divide(new THREE.Vector2(w, h));
    this.sceneRT.setSize(w, h);
    const cw = Math.max(1, Math.round(w * this.share));
    const ch = Math.max(1, Math.round(h * this.share));
    this.cloudRT.setSize(cw, ch);
    this.join.material.uniforms.uTexel.value.set(1 / cw, 1 / ch);
  }

  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.sceneRT);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    const painted = this.painting;
    if (painted) this.painted.material.uniforms.uPixel.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.sceneRT.height;
    else {
      renderer.setRenderTarget(this.cloudRT);
      this.cloud.render(renderer);
    }
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    (painted ? this.painted : this.join).render(renderer);
  }
}

export class View {
  constructor(canvas, volume) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.autoClear = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 5000);
    this.composer = new EffectComposer(this.renderer);
    this.world = new WorldPass(this.scene, this.camera, volume);
    this.composer.addPass(this.world);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.65, 1.1);
    this.composer.addPass(this.bloom);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
    this.shrink = 1; // below 1 on a device that cannot keep up
    this.slow = 0;
    this.painted = false;
    this.setLevel('full');
    window.addEventListener('resize', () => {
      this.resize();
      this.render(); // the loop does not draw while the game is paused
    });
  }

  setLevel(name) {
    const l = (this.level = LEVELS[name]);
    const { world } = this;
    world.share = l.cloud;
    world.sceneRT.samples = l.smooth;
    world.sceneRT.dispose();
    const cloud = world.cloud.material;
    Object.assign(cloud.defines, { STEPS: l.steps, LIGHTS: l.lights, LIGHT_STRIDE: l.lights < 3 ? '2.4' : l.lights < 4 ? '1.9' : '1.55' });
    cloud.needsUpdate = true;
    this.shrink = 1;
    this.stale = true;
    this.onLevel?.(l);
    this.setPainted(this.painted);
    this.resize();
  }

  // Paint colours are chosen exactly, so they skip the film response and the glow.
  setPainted(on) {
    this.painted = on;
    this.world.painting = on;
    setShaders({ painted: on, lite: this.level.lite });
    this.renderer.toneMapping = on ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    this.bloom.enabled = this.level.glow && !on;
    this.output.enabled = this.bloom.enabled; // otherwise the world itself is the last step
  }

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 66 : 50;
    this.camera.updateProjectionMatrix();
    const l = this.level;
    this.scale = Math.min(window.devicePixelRatio || 1, l.density, Math.sqrt(l.pixels / (w * h))) * this.shrink;
    this.stale = true;
    this.renderer.setPixelRatio(this.scale);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.scale);
    this.composer.setSize(w, h);
  }

  // How long one picture takes, in milliseconds. The graphics chip is made to finish before the clock is read.
  time() {
    const gl = this.renderer.getContext();
    const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.render();
    finish();
    // A resting chip needs some work before it runs at full speed.
    const start = performance.now();
    let best = 1e9;
    while (performance.now() - start < 450) {
      const t = performance.now();
      for (let k = 0; k < 4; k++) this.render();
      finish();
      best = Math.min(best, (performance.now() - t) / 4);
    }
    return best;
  }

  // Chooses how much to draw by trying it out. Phones begin at the bottom, computers at the top.
  choose(phone) {
    this.setLevel(phone ? 'light' : 'full');
    let ms = this.time();
    this.measured = ms;
    if (phone && ms < 4) this.setLevel('medium');
    while (!phone && ms > 7 && LOWER[this.level.name]) {
      this.setLevel(LOWER[this.level.name]);
      ms = this.time();
    }
    if (this.level.name === 'light' && ms > 17) {
      this.shrink = Math.max(0.6, Math.sqrt(17 / ms));
      this.resize();
    }
  }

  // Draws less when the device falls behind while playing: first fewer pixels, then a lower level.
  // When it is far behind, the lower level comes at once.
  adapt(ms) {
    // The worse the lag, the sooner it acts. One long gap, such as after changing tabs, is not enough.
    if (ms > 27) this.slow += Math.min(ms, 150) / 27;
    else this.slow = Math.max(0, this.slow - 0.5);
    if (this.slow < 60) return;
    this.slow = 0;
    const lower = LOWER[this.level.name];
    if (this.shrink > 0.65 && !(lower && ms > 45)) {
      this.shrink *= 0.84;
      this.resize();
    } else if (lower) this.setLevel(lower);
  }

  render() {
    this.camera.updateMatrixWorld();
    this.prepare?.();
    this.composer.render();
  }
}
