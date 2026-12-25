// The things that go wrong, and the lightning: dust front, landslides, fire, rain over the hills.
import * as THREE from 'three';
import { rng, SN, S } from './world.js';
import { material } from './shared.js';

const corner = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0];

function cards(count, seed) {
  const r = rng(seed);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corner, 3));
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.instanceCount = count;
  return g;
}
function mesh(g, m, order) {
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = order;
  return o;
}

// A rolling wall of dust. Rows that trees or rain have broken go thin.
export function makeDustFront() {
  const power = new Uint8Array(48 * 4);
  const tex = new THREE.DataTexture(power, 48, 1);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  const u = { uGust: { value: new THREE.Vector4(0, 0, 95, 0) }, uPower: { value: tex }, uDeep: { value: 88 } };
  const m = material(
    /* glsl */ `
    attribute vec4 aRnd;
    uniform vec4 uGust;
    uniform float uDeep;
    uniform sampler2D uPower;
    varying vec2 vQ, vR;
    varying float vA;
    varying vec3 vP;
    void main() {
      float p = texture2D(uPower, vec2(aRnd.y, 0.5)).r;
      float back = aRnd.x * aRnd.x;
      vec2 at = vec2(uGust.x - back * uDeep, uGust.y + (aRnd.y - 0.5) * 2.0 * uGust.z);
      at.y += sin(uTime * 0.8 + aRnd.w * 20.0) * 5.0;
      float ground = max(0.0, texture2D(uLand, at / W + 0.5).r);
      float roll = fract(aRnd.w + uTime * 0.22);
      vec3 c = vec3(at.x + (roll - 0.5) * 16.0, ground + 2.0 + aRnd.z * aRnd.z * 40.0 * (1.0 - 0.6 * back) + sin(roll * 6.28) * 3.0, at.y);
      float size = (9.0 + 13.0 * aRnd.w) * (uDeep > 100.0 ? 1.35 : 1.0);
      vec4 v = viewMatrix * vec4(c, 1.0);
      v.xy += position.xy * size;
      vQ = position.xy;
      vR = aRnd.zw;
      vP = c;
      float ends = smoothstep(0.0, 0.12, aRnd.y) * smoothstep(1.0, 0.88, aRnd.y);
      vA = uGust.w * p * ends * (1.0 - back * 0.7) * sin(roll * 3.14159) * smoothstep(10.0, 60.0, -v.z);
      gl_Position = projectionMatrix * v;
    }`,
    /* glsl */ `
    varying vec2 vQ, vR;
    varying float vA;
    varying vec3 vP;
    void main() {
      float n = texture2D(uNoise, vQ * 0.16 + vR * 3.0 + vec2(-uTime * 0.05, 0.0)).r;
      if (uPaint > 0.5) {
        float v = smoothstep(0.10, 0.45, vA) * 0.92 - length(vQ) - (n - 0.5) * 0.45;
        if (v < 0.0 || vA < 0.12) discard;
        vec3 c = mix(pig(0.78, 0.44, 0.25), pig(0.90, 0.62, 0.37), sat(vP.y / 42.0));
        // On some of it, the curl of the wind.
        vec2 q = vQ + vec2(0.1, -0.05);
        float curl = abs(fract(length(q) * 2.3 + atan(q.y, q.x) / 6.28318 - uTime * 0.10 + vR.x) - 0.5);
        c = mix(c, pig(0.99, 0.88, 0.62), (1.0 - smoothstep(0.05, 0.09, curl)) * step(0.62, vR.y) * smoothstep(0.02, 0.10, v));
        gl_FragColor = vec4(plane(c, vP), 0.90);
        return;
      }
      float a = smoothstep(1.0, 0.2, length(vQ) + (n - 0.5) * 1.1) * vA * 0.62;
      if (a < 0.01) discard;
      vec3 dust = mix(vec3(0.62, 0.34, 0.16), vec3(0.78, 0.52, 0.28), n);
      vec3 col = dust * (sunColor() * 0.26 * stormShade(vP) + ambient(vec3(0.0, 1.0, 0.0)) * 0.95) * (0.75 + 0.35 * vQ.y);
      gl_FragColor = vec4(haze(col, vP), a);
    }`,
    { transparent: true, depthWrite: false, uniforms: u },
  );
  const g = cards(1100, 41);
  g.instanceCount = 620;
  const o = mesh(g, m, 5);
  o.visible = false;
  o.userData.update = (gust, dt, lite) => {
    const at = u.uGust.value;
    at.w = Math.max(0, Math.min(1, at.w + (gust && gust.x < 330 ? dt * 0.8 : -dt * 0.6)));
    o.visible = at.w > 0.01;
    if (!gust) return;
    at.x = gust.x;
    at.y = gust.z;
    at.z = gust.half;
    u.uDeep.value = gust.deep - 7;
    g.instanceCount = !gust.great ? 620 : lite ? 400 : 950; // its cards are larger, so it takes fewer of them
    for (let i = 0; i < 48; i++) power[i * 4] = gust.power[i] * 255;
    tex.needsUpdate = true;
  };
  o.userData.reset = () => {
    u.uGust.value.w = 0;
    o.visible = false;
  };
  return o;
}

// The ground tears open on a slope that is about to fall. A patch laid over the land, one for each slope.
export function makeCracks(field) {
  const group = new THREE.Group();
  const N = 16;
  const R = 26;
  const patch = () => {
    const g = new THREE.PlaneGeometry(2, 2, N, N).rotateX(-Math.PI / 2);
    const u = { uAge: { value: 0 }, uShow: { value: 0 } };
    const m = material(
      /* glsl */ `
      varying vec3 vP;
      varying vec2 vQ;
      void main() {
        vP = position;
        vQ = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
      /* glsl */ `
      uniform float uAge, uShow;
      varying vec3 vP;
      varying vec2 vQ;
      void main() {
        vec4 n = texture2D(uNoise, vP.xz * 0.011);
        float r = length(vQ * vec2(1.0, 0.86)) + (n.r - 0.5) * 0.5;
        float open = smoothstep(1.0, 0.35, r) * (0.35 + 0.65 * uAge);
        float line = smoothstep(open * 0.42, open * 0.42 - 0.10, n.g) * step(0.02, open);
        vec3 c = mix(vec3(0.26, 0.15, 0.09), vec3(0.055, 0.032, 0.022), line);
        float a = max(line, smoothstep(0.95, 0.55, r) * 0.45) * uShow;
        if (a < 0.02) discard;
        if (uPaint > 0.5) {
          gl_FragColor = vec4(mix(pig(0.80, 0.50, 0.36), pig(0.22, 0.12, 0.13), line), max(line, 0.5 * cut(0.9 - r)) * uShow);
          return;
        }
        vec3 col = c * (sunColor() * 0.6 * stormShade(vP) + ambient(vec3(0.0, 1.0, 0.0)));
        gl_FragColor = vec4(haze(col, vP), a);
      }`,
      { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: u },
    );
    const o = mesh(g, m, 1);
    o.visible = false;
    o.userData = { u, crack: null };
    return o;
  };
  group.add(patch(), patch());
  group.userData = {
    update(cracks, dt) {
      for (const o of group.children) {
        const d = o.userData;
        if (d.crack && !cracks.includes(d.crack)) d.crack = null;
        if (!d.crack && d.u.uShow.value < 0.01) {
          const c = cracks.find((q) => !group.children.some((p) => p.userData.crack === q));
          if (c) {
            d.crack = c;
            const p = o.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
              const x = c.x + ((i % (N + 1)) / N - 0.5) * 2 * R;
              const z = c.z + (Math.floor(i / (N + 1)) / N - 0.5) * 2 * R;
              p.setXYZ(i, x, field.at(x, z) + 0.35, z);
            }
            p.needsUpdate = true;
          }
        }
        d.u.uShow.value = Math.max(0, Math.min(1, d.u.uShow.value + (d.crack ? dt * 2 : -dt * 0.8)));
        if (d.crack) d.u.uAge.value = 1 - Math.max(0, d.crack.left) / 14;
        o.visible = d.u.uShow.value > 0.01;
      }
    },
    reset() {
      for (const o of group.children) {
        o.userData.crack = null;
        o.userData.u.uShow.value = 0;
        o.visible = false;
      }
    },
  };
  return group;
}

// Rocks and mud that fall across the river, and fly apart when struck.
export function makeSlides(field) {
  const group = new THREE.Group();
  const rock = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
  rock.computeVertexNormals();
  group.userData = {
    fall({ x, z }) {
      const n = 70;
      const r = rng(Math.round(x * 13 + z * 7) + 5);
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', rock.attributes.position);
      g.setAttribute('normal', rock.attributes.normal);
      const pos = [];
      const rnd = [];
      for (let i = 0; i < n; i++) {
        const a = (r() + r() - 1) * 15;
        const b = (r() + r() - 1) * 6.5;
        const size = 0.9 + r() * r() * 2.6;
        pos.push(x + a, field.at(x + a, z + b) + (1 - Math.abs(a) / 15) * 2.6 * r() + size * 0.25, z + b, r() * 6.28);
        rnd.push(size, r(), r(), r());
      }
      g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 4));
      g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(new Float32Array(rnd), 4));
      g.instanceCount = n;
      const u = { uAge: { value: 0 }, uOpen: { value: 0 } };
      const m = material(
        /* glsl */ `
        attribute vec4 aPos, aRnd;
        uniform float uAge, uOpen;
        varying vec3 vP, vN;
        varying float vK;
        void main() {
          float t = clamp(uAge * 0.9 - aRnd.y * 0.7, 0.0, 1.0);
          float spin = aPos.w + (1.0 - t) * 7.0 + uOpen * 5.0 * (aRnd.z - 0.5);
          float c = cos(spin), s = sin(spin);
          vec3 p = position * vec3(1.0, 0.7 + 0.4 * aRnd.z, 1.0 + 0.3 * aRnd.w) * aRnd.x;
          vec3 n = normal;
          p.xy = mat2(c, s, -s, c) * p.xy; n.xy = mat2(c, s, -s, c) * n.xy;
          p.xz = mat2(s, c, -c, s) * p.xz; n.xz = mat2(s, c, -c, s) * n.xz;
          vec3 from = vec3(38.0 + aRnd.w * 14.0, 26.0 + aRnd.z * 16.0, (aRnd.w - 0.5) * 10.0);
          vec3 at = aPos.xyz + from * (1.0 - t) * (1.0 - t);
          at += vec3((aRnd.z - 0.5) * 34.0, 24.0 * aRnd.w, 10.0 + 26.0 * aRnd.y) * uOpen - vec3(0.0, 46.0 * uOpen * uOpen, 0.0);
          vP = at + p;
          vN = n;
          vK = aRnd.z;
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
        /* glsl */ `
        varying vec3 vP, vN;
        varying float vK;
        void main() {
          vec3 N = normalize(vN);
          if (uPaint > 0.5) {
            float lit = floor(sat(dot(N, uSun) * 0.5 + 0.5) * 3.0) / 3.0;
            gl_FragColor = vec4(plane(mix(pig(0.48, 0.30, 0.36), pig(0.92, 0.72, 0.62), lit) * (0.85 + 0.25 * vK), vP), 0.3 + 0.6 * fract(vK * 9.0));
            return;
          }
          float fine = texture2D(uNoise, vP.xz * 0.15 + vP.y * 0.1).a;
          vec3 alb = mix(vec3(0.20, 0.125, 0.08), vec3(0.42, 0.30, 0.21), vK) * (0.6 + 0.8 * fine);
          float shade = stormShade(vP);
          vec3 col = alb * (sunColor() * sat(dot(N, uSun)) * shade + ambient(N) * (0.5 + 0.5 * shade) + flashLight(vP));
          gl_FragColor = vec4(haze(col, vP), 1.0);
        }`,
        { uniforms: u },
      );
      const o = mesh(g, m, 0);
      o.userData = { u, x, z, open: false };
      group.add(o);
    },
    open({ x, z }) {
      const o = group.children.find((c) => !c.userData.open && Math.hypot(c.userData.x - x, c.userData.z - z) < 8);
      if (o) o.userData.open = true;
    },
    update(dt) {
      for (const o of [...group.children]) {
        o.userData.u.uAge.value += dt;
        if (o.userData.open) o.userData.u.uOpen.value += dt * 0.75;
        if (o.userData.u.uOpen.value > 1.4) {
          group.remove(o);
          o.geometry.dispose();
          o.material.dispose();
        }
      }
    },
    reset: () => group.clear(),
  };
  return group;
}

export function makeFlames(field) {
  const max = 150;
  const g = cards(max, 52);
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aAt', pos);
  g.instanceCount = 0;
  const m = material(
    /* glsl */ `
    attribute vec4 aRnd;
    attribute vec3 aAt;
    varying vec2 vQ;
    varying float vK;
    varying vec3 vP;
    void main() {
      float smoky = step(0.68, aRnd.x);
      float t = fract(aRnd.y + uTime * mix(1.3, 0.28, smoky));
      vec3 c = aAt + vec3((aRnd.z - 0.5) * 2.5 + smoky * t * 7.0, mix(1.6, 3.0 + t * 20.0, smoky), (aRnd.w - 0.5) * 2.5);
      vec4 v = viewMatrix * vec4(c, 1.0);
      v.xy += position.xy * mix(vec2(1.9, 2.5) * (0.5 + 0.8 * sin(t * 3.14)) * (0.7 + 0.7 * aRnd.w), vec2(2.0 + t * 6.0), smoky);
      vQ = position.xy;
      vK = smoky > 0.5 ? -1.0 + t : t + 0.001;
      vP = c;
      gl_Position = projectionMatrix * v;
    }`,
    /* glsl */ `
    varying vec2 vQ;
    varying float vK;
    varying vec3 vP;
    void main() {
      if (uPaint > 0.5 && vK < 0.0) {
        gl_FragColor = vec4(pig(0.30, 0.24, 0.26), cut(-vK * 0.9 - length(vQ)) * 0.6);
        return;
      }
      if (vK < 0.0) {
        float a = smoothstep(1.0, 0.1, length(vQ)) * -vK * 0.5;
        gl_FragColor = vec4(haze(vec3(0.05, 0.045, 0.042), vP), a);
        return;
      }
      float n = texture2D(uNoise, vec2(vQ.x * 0.12 + vP.x, vQ.y * 0.09 - uTime * 0.55)).a;
      float y = vQ.y * 0.5 + 0.5;
      float lick = texture2D(uNoise, vec2(vP.x * 0.3 + vP.z * 0.2, vQ.y * 0.06 - uTime * 0.8)).a - 0.5;
      float body = 1.0 - abs(vQ.x + lick * 2.6 * y) / (0.95 * pow(1.0 - y, 0.7) + 0.05) + (n - 0.5) * 2.2;
      if (uPaint > 0.5) {
        float tongue = 1.0 - abs(vQ.x + lick * 1.8 * y) / (0.95 * pow(1.0 - y, 0.7) + 0.05);
        if (tongue < 0.0) discard;
        vec3 c = mix(pig(0.55, 0.08, 0.08), pig(0.88, 0.24, 0.10), cut(tongue - 0.14));
        c = mix(c, pig(0.96, 0.58, 0.14), cut(tongue - 0.42));
        c = mix(c, pig(0.98, 0.86, 0.36), cut(tongue - 0.68));
        gl_FragColor = vec4(c, 1.0);
        return;
      }
      float a = smoothstep(0.05, 0.5, body) * smoothstep(1.0, 0.7, y);
      if (a < 0.02) discard;
      gl_FragColor = vec4(mix(vec3(1.25, 0.20, 0.015), vec3(2.1, 0.95, 0.16), smoothstep(0.35, 1.1, body) * (1.0 - y)), a * 0.85);
    }`,
    { transparent: true, depthWrite: false },
  );
  const o = mesh(g, m, 5);
  o.userData.update = (sim) => {
    let n = 0;
    // Flames stand along the burning edge. Behind it there is only ash and smoke.
    const step = Math.max(1, Math.ceil(sim.fire.size / 260));
    let i = 0;
    for (const [k, left] of sim.fire) {
      if (left < 1.6 || i++ % step || n >= max) continue;
      const x = (((k % SN) + 0.5) * S) / SN - S / 2;
      const z = ((Math.floor(k / SN) + 0.5) * S) / SN - S / 2;
      pos.setXYZ(n++, x, field.at(x, z), z);
    }
    g.instanceCount = n;
    o.visible = n > 0;
    if (n) pos.needsUpdate = true;
  };
  return o;
}

// One forked bolt from the cloud to the ground.
export function makeBolt(field) {
  const segs = 22;
  const g = new THREE.BufferGeometry();
  const count = 3 * segs * 6;
  const a = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const b = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const w = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
  g.setAttribute('position', a);
  g.setAttribute('aNext', b);
  g.setAttribute('aSide', w);
  const u = { uLife: { value: 0 } };
  const m = material(
    /* glsl */ `
    attribute vec3 aNext;
    attribute vec2 aSide;
    varying float vS;
    void main() {
      vec4 p = projectionMatrix * viewMatrix * vec4(position, 1.0);
      vec4 q = projectionMatrix * viewMatrix * vec4(aNext, 1.0);
      vec2 d = normalize((q.xy / q.w - p.xy / p.w) * vec2(1.78, 1.0) + 1e-5);
      p.xy += vec2(-d.y / 1.78, d.x) * aSide.x * aSide.y * p.w * 0.0052 * (1.0 + 1.9 * uPaint);
      vS = aSide.x;
      gl_Position = p;
    }`,
    /* glsl */ `
    uniform float uLife;
    varying float vS;
    void main() {
      float core = 1.0 - abs(vS);
      if (uPaint > 0.5) {
        // Gold leaf, drawn with a red outline.
        gl_FragColor = vec4(mix(pig(0.62, 0.12, 0.08), mix(pig(0.95, 0.73, 0.20), pig(1.0, 0.93, 0.62), cut(core - 0.75)), cut(core - 0.42)), smoothstep(0.02, 0.3, uLife) * smoothstep(0.05, 0.2, core));
        return;
      }
      gl_FragColor = vec4(mix(vec3(1.6, 1.9, 3.0), vec3(7.0, 7.0, 7.5), core), uLife * smoothstep(0.0, 0.5, core));
    }`,
    { transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u },
  );
  const o = mesh(g, m, 7);
  o.visible = false;
  o.userData = {
    strike(from, x, z) {
      const to = new THREE.Vector3(x, Math.max(0, field.at(x, z)), z);
      let v = 0;
      const line = (p, q, size, wild) => {
        const pts = [];
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const bend = Math.sin(t * Math.PI) * wild;
          pts.push(new THREE.Vector3().lerpVectors(p, q, t).add(new THREE.Vector3((Math.random() - 0.5) * bend, (Math.random() - 0.5) * bend * 0.4, (Math.random() - 0.5) * bend)));
        }
        for (let i = 0; i < segs; i++) {
          const s = pts[i];
          const e = pts[i + 1];
          const far = e.clone().multiplyScalar(2).sub(s);
          for (const [c, n, side] of [[s, e, -1], [s, e, 1], [e, far, 1], [s, e, -1], [e, far, 1], [e, far, -1]]) {
            a.setXYZ(v, c.x, c.y, c.z);
            b.setXYZ(v, n.x, n.y, n.z);
            w.setXY(v++, side, size * (1 - (i / segs) * 0.35));
          }
        }
        return pts;
      };
      const main = line(from, to, 1, 9);
      for (const at of [7, 12]) {
        const s = main[at];
        line(s, s.clone().add(new THREE.Vector3((Math.random() - 0.5) * 34, -13 - Math.random() * 8, (Math.random() - 0.5) * 34)), 0.4, 6);
      }
      a.needsUpdate = b.needsUpdate = w.needsUpdate = true;
      u.uLife.value = 1;
    },
    update(dt) {
      u.uLife.value = Math.max(0, u.uLife.value - dt * 2.1);
      o.visible = u.uLife.value > 0.01;
    },
  };
  return o;
}

// Grey sheets of rain over the northern hills.
export function makeHillRain() {
  const n = 9;
  const g = cards(n, 66);
  const u = { uPour: { value: 0 } };
  const m = material(
    /* glsl */ `
    attribute vec4 aRnd;
    varying vec2 vQ;
    varying float vK;
    varying vec3 vP;
    void main() {
      float i = float(gl_InstanceID);
      vec3 c = vec3(-235.0 + i * 59.0 + (aRnd.x - 0.5) * 30.0, 0.0, -205.0 - aRnd.y * 120.0);
      vP = c + vec3(position.x * 68.0, position.y * 92.0 + 78.0, 0.0);
      vP.x += (1.0 - position.y) * -9.0;
      vQ = position.xy;
      vK = aRnd.z;
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }`,
    /* glsl */ `
    uniform float uPour;
    varying vec2 vQ;
    varying float vK;
    varying vec3 vP;
    void main() {
      float n = texture2D(uNoise, vec2(vQ.x * 0.55 + vK * 3.0 + vQ.y * 0.035, vQ.y * 0.05 + uTime * 0.13)).r;
      float s = texture2D(uNoise, vec2(vQ.x * 2.6 + vK, vQ.y * 0.09 + uTime * 0.33)).a;
      float a = smoothstep(1.0, 0.45, abs(vQ.x)) * smoothstep(1.0, 0.6, vQ.y) * (0.25 + 0.95 * smoothstep(0.35, 0.7, n) * (0.55 + 0.7 * s)) * uPour;
      if (uPaint > 0.5) {
        float lines = smoothstep(0.80, 0.95, sin(vQ.x * 150.0 + vQ.y * 8.0)) * step(0.35, texture2D(uNoise, vec2(floor(vQ.x * 23.9) * 0.13 + vK, vQ.y * 0.10 + uTime * 0.25)).r);
        gl_FragColor = vec4(pig(0.88, 0.90, 0.92), (lines * 0.62 + 0.10) * smoothstep(1.0, 0.55, abs(vQ.x)) * smoothstep(1.0, 0.6, vQ.y) * uPour);
        return;
      }
      vec3 col = mix(horizonColor(), zenithColor(), 0.35) * 1.05 + flashLight(vP) * 0.1;
      gl_FragColor = vec4(col, sat(a) * 0.62);
    }`,
    { transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u },
  );
  const o = mesh(g, m, 3);
  o.userData.update = (amount, dt) => {
    u.uPour.value += (amount - u.uPour.value) * Math.min(1, dt * 0.9);
    o.visible = u.uPour.value > 0.01;
  };
  return o;
}
