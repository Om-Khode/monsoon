// Ground, sea, river and sky.
import * as THREE from 'three';
import { HN, RN, W, TANK, VILLAGES, riverX } from './world.js';
import { material } from './shared.js';

// The land as 64 pieces, so that those out of view are not drawn. Inside a piece, every tile of 32 cells has only
// as many triangles as its shape needs: all of them along the river and in the villages, very few on a plain slope.
export function groundPieces(field) {
  const N = HN - 1;
  const TILE = 32;
  const tiles = Math.ceil(N / TILE);
  const { h, cell } = field;
  const at = (i, j) => h[j * HN + i];
  const place = (i) => (i + 0.5) * cell - W / 2;
  const lines = (from, step) => {
    const out = [];
    for (let i = from; i < Math.min(N, from + TILE); i += step) out.push(i);
    out.push(Math.min(N, from + TILE));
    return out;
  };
  // The largest gap between the true land and the land drawn with this step.
  const gap = (i0, j0, step) => {
    const is = lines(i0, step);
    const js = lines(j0, step);
    let worst = 0;
    for (let b = 0; b < js.length - 1; b++) {
      for (let a = 0; a < is.length - 1; a++) {
        const [x0, x1, y0, y1] = [is[a], is[a + 1], js[b], js[b + 1]];
        const [p, q, r, t] = [at(x0, y0), at(x1, y0), at(x0, y1), at(x1, y1)];
        for (let j = y0; j <= y1; j++) {
          for (let i = x0; i <= x1; i++) {
            const u = (i - x0) / (x1 - x0);
            const v = (j - y0) / (y1 - y0);
            const flat = u + v <= 1 ? p + (q - p) * u + (r - p) * v : t + (r - t) * (1 - u) + (q - t) * (1 - v);
            worst = Math.max(worst, Math.abs(at(i, j) - flat));
          }
        }
      }
    }
    return worst;
  };
  const steps = new Uint8Array(tiles * tiles); // 0 is not drawn: deep under the sea
  for (let tj = 0; tj < tiles; tj++) {
    for (let ti = 0; ti < tiles; ti++) {
      let low = 1e9;
      let high = -1e9;
      let close = 1e9; // to the river or a village
      for (let j = tj * TILE; j <= Math.min(N, (tj + 1) * TILE); j++) {
        for (let i = ti * TILE; i <= Math.min(N, (ti + 1) * TILE); i++) {
          low = Math.min(low, at(i, j));
          high = Math.max(high, at(i, j));
          const x = place(i);
          const z = place(j);
          if (z > -320 && z < 240) close = Math.min(close, Math.abs(x - riverX(z)) - 8, ...VILLAGES.map((v) => Math.hypot(x - v.x, z - v.z) - 14));
        }
      }
      if (high < -4) continue;
      const shore = low < 1.5 && high > -3;
      const x = place(ti * TILE + TILE / 2);
      const z = place(tj * TILE + TILE / 2);
      const away = Math.max(0, Math.abs(x) - 190, -270 - z); // hills are only seen from the valley
      const allowed = close < 0 ? 0.1 : (shore ? 0.35 : 0.6) + away * 0.05;
      let step = 1;
      while (step < 8 && gap(ti * TILE, tj * TILE, step * 2) < allowed) step *= 2;
      steps[tj * tiles + ti] = step;
    }
  }
  const pieces = [];
  for (let pj = 0; pj < tiles; pj += 2) {
    for (let pi = 0; pi < tiles; pi += 2) {
      const pos = [];
      const idx = [];
      const used = new Map();
      const point = (i, j, sunk = 0) => {
        const key = (j * HN + i) * 2 + (sunk ? 1 : 0);
        if (!used.has(key)) {
          used.set(key, pos.length / 3);
          pos.push(place(i), at(i, j) - sunk, place(j));
        }
        return used.get(key);
      };
      for (let tj = pj; tj < Math.min(tiles, pj + 2); tj++) {
        for (let ti = pi; ti < Math.min(tiles, pi + 2); ti++) {
          const step = steps[tj * tiles + ti];
          if (!step) continue;
          const is = lines(ti * TILE, step);
          const js = lines(tj * TILE, step);
          for (let b = 0; b < js.length - 1; b++) {
            for (let a = 0; a < is.length - 1; a++) {
              const [p, q, r, t] = [point(is[a], js[b]), point(is[a + 1], js[b]), point(is[a], js[b + 1]), point(is[a + 1], js[b + 1])];
              idx.push(p, r, q, q, r, t);
            }
          }
          // Where a neighbour is coarser or finer, a small curtain hangs from the edge and closes the gap.
          const curtain = (list, di, dj, make) => {
            const [ni, nj] = [ti + di, tj + dj];
            if (ni < 0 || nj < 0 || ni >= tiles || nj >= tiles || steps[nj * tiles + ni] === step) return;
            for (let k = 0; k < list.length - 1; k++) {
              const [a, b] = [make(list[k]), make(list[k + 1])];
              const [p, q, r, t] = [point(...a), point(...b), point(...a, 2.5), point(...b, 2.5)];
              idx.push(p, r, q, q, r, t, p, q, r, q, t, r);
            }
          };
          curtain(is, 0, -1, (i) => [i, js[0]]);
          curtain(is, 0, 1, (i) => [i, js.at(-1)]);
          curtain(js, -1, 0, (j) => [is[0], j]);
          curtain(js, 1, 0, (j) => [is.at(-1), j]);
        }
      }
      if (idx.length) pieces.push({ pos, idx });
    }
  }
  return pieces;
}

export function makeGround(field) {
  const m = material(
    /* glsl */ `
    varying vec3 vP;
    void main() {
      vP = position;
      gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
    }`,
    /* glsl */ `
    varying vec3 vP;

    // Everything about the ground of a village at one point.
    struct Plot { float d, sq, field, yard, id, edge, rows; };
    Plot plotAt(int i, vec2 p, float y, float up, float n) {
      Plot o = Plot(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
      vec2 q = p - uVill[i].xy;
      o.d = length(q);
      if (o.d > 56.0) return o;
      float tc = cos(uTurn[i]), ts = sin(uTurn[i]);
      vec2 u = vec2(q.x * tc + q.y * ts, q.y * tc - q.x * ts);
      o.sq = pow(pow(abs(u.x), 7.0) + pow(abs(u.y), 7.0), 1.0 / 7.0);
      vec2 bent = u + (vec2(textureLod(uNoise, p * 0.0024, 0.0).r, textureLod(uNoise, p * 0.0024 + 0.5, 0.0).r) - 0.5) * 16.0;
      float lane = floor(bent.y / 7.5);
      float wide = 9.0 + 3.5 * fract(lane * 0.37);
      vec2 c = vec2(bent.x / wide + lane * 0.43, bent.y / 7.5);
      // Whole plots are in or out, so the edge of the fields is uneven.
      vec2 mid = vec2((floor(c.x) + 0.5 - lane * 0.43) * wide, (lane + 0.5) * 7.5);
      float wild = fract(sin(dot(floor(c) + float(i) * 7.0, vec2(41.3, 17.9))) * 9631.7);
      o.field = step(length(mid), 34.0 + 15.0 * wild) * smoothstep(23.0, 25.0, o.d + (n - 0.5) * 9.0) * smoothstep(uVill[i].z - 1.2, uVill[i].z - 0.2, y) * smoothstep(0.88, 0.95, up);
      o.yard = smoothstep(26.0, 20.5, o.d + (n - 0.5) * 9.0);
      o.id = fract(sin(dot(floor(c), vec2(12.99, 78.23))) * 43758.5);
      vec2 f = abs(fract(c) - 0.5);
      o.edge = max(f.x + 0.012, f.y);
      o.rows = 0.5 + 0.5 * sin((o.id > 0.5 ? bent.x : bent.y) * 5.2);
      return o;
    }

    vec3 paintGround(vec2 p, float up, float wet, float green, vec4 n1, vec4 n2) {
      float w = px(p);
      float close = smoothstep(0.8, 0.22, w);
      // Bare earth in flat washes of ochre.
      vec3 c = mix(pig(0.93, 0.76, 0.48), pig(0.86, 0.60, 0.35), cut(n1.r - 0.52));
      c = mix(c, pig(0.96, 0.85, 0.62), cut(n2.r - 0.63) * 0.7);
      float crack = texture2D(uNoise, p * 0.017).g;
      c = mix(c, pig(0.66, 0.38, 0.21), smoothstep(0.075, 0.03, crack) * close * 0.75 * smoothstep(0.5, 0.2, wet));
      float dash = texture2D(uNoise, p * 0.011 + 0.4).b;
      c = mix(c, pig(0.74, 0.44, 0.24), smoothstep(0.13, 0.09, dash) * close);

      // Grass is a cut-out shape with an inked edge, sprinkled with dabs and flowers.
      float g = green * 1.25 - mix(n2.r, n1.r, 0.55) * 0.66 - n2.a * 0.12 + 0.10;
      g = min(g, (green - 0.10) * 2.0);
      vec3 grass = mix(pig(0.55, 0.67, 0.31), pig(0.41, 0.58, 0.28), cut(n1.r - 0.48));
      float dabs = texture2D(uNoise, p * 0.019).b;
      grass = mix(grass, pig(0.24, 0.42, 0.21), smoothstep(0.23, 0.17, dabs) * close * 0.85);
      vec2 fl = flowers(p, 5.5);
      grass = mix(grass, fl.y < 0.35 ? pig(0.97, 0.94, 0.86) : fl.y < 0.6 ? pig(0.93, 0.72, 0.22) : fl.y < 0.8 ? pig(0.88, 0.45, 0.50) : pig(0.80, 0.24, 0.14), fl.x);
      grass = mix(pig(0.30, 0.45, 0.20), grass, smoothstep(0.0, 0.05, g));
      c = mix(c, grass, cut(g));
      c = mix(c, pig(0.17, 0.25, 0.14), stroke(g, 1.6) * 0.8 * smoothstep(1.6, 0.4, w));

      // Hills are heaps of rounded rock, each one shaded towards its rim.
      float r = 0.76 - (up + (n2.r - 0.5) * 0.20);
      vec2 rp = vec2(p.x + vP.y * 0.7 * clamp(p.x / 60.0, -1.0, 1.0), p.y - vP.y * 0.8) * 0.0040;
      vec4 heap = texture2D(uNoise, rp);
      float hue = texture2D(uNoise, p * 0.0016 + 0.2).r;
      vec3 rim = mix(pig(0.66, 0.40, 0.40), pig(0.52, 0.42, 0.56), cut(hue - 0.5));
      vec3 rock = mix(rim, mix(pig(0.93, 0.74, 0.62), pig(0.80, 0.72, 0.78), cut(hue - 0.5)), smoothstep(0.05, 0.42, heap.g));
      float moss = cut(green - 0.35 - (up < 0.6 ? 0.35 : 0.0) - (n2.r - 0.5) * 0.5);
      rock = mix(rock, mix(pig(0.34, 0.50, 0.30), pig(0.62, 0.72, 0.44), smoothstep(0.05, 0.42, heap.g)), moss);
      rock = mix(rock, pig(0.26, 0.17, 0.20), smoothstep(0.055, 0.02, heap.g) * smoothstep(3.0, 1.0, w) * 0.8);
      c = mix(c, rock, cut(r));

      float sand = 2.2 - (vP.y + (n2.r - 0.5) * 2.0);
      c = mix(c, pig(0.97, 0.90, 0.72), cut(sand) * (1.0 - cut(r)));

      for (int i = 0; i < 3; i++) {
        Plot o = plotAt(i, p, vP.y, up, n2.r);
        if (o.d > 56.0) continue;
        float ripe = smoothstep(0.30, 0.42, green);
        vec3 crop = o.id < 0.3 ? pig(0.36, 0.56, 0.27) : o.id < 0.62 ? pig(0.60, 0.72, 0.30) : o.id < 0.85 ? pig(0.47, 0.64, 0.33) : pig(0.90, 0.78, 0.30);
        vec3 plot = mix(pig(0.78, 0.52, 0.32), crop, ripe);
        plot = mix(plot, plot * vec3(0.55, 0.60, 0.55), smoothstep(0.80, 0.95, o.rows) * smoothstep(0.45, 0.15, w));
        plot = mix(plot, pig(0.95, 0.84, 0.60), cut(o.edge - 0.445));
        plot = mix(plot, pig(0.30, 0.20, 0.13), stroke(o.edge - 0.445, 1.0) * 0.6 * close);
        c = mix(c, plot, step(0.5, o.field));
        c = mix(c, pig(0.95, 0.83, 0.64), cut(o.yard - 0.5));
        c = mix(c, pig(0.45, 0.28, 0.18), stroke(o.yard - 0.5, 1.4) * 0.7);
        vec3 stone = mix(pig(0.86, 0.80, 0.72), pig(0.68, 0.62, 0.60), step(0.42, fract(o.sq * 0.95)));
        c = mix(c, stone, cut(9.3 - o.sq));
        c = mix(c, pig(0.32, 0.20, 0.16), stroke(9.3 - o.sq, 1.8));
      }
      vec4 raw = texture2D(uState, p / S + 0.5);
      c = mix(c, pig(0.20, 0.15, 0.15), cut(raw.a - 0.35));
      float ember = texture2D(uNoise, p * 0.03 + vec2(uTime * 0.02, 0.0)).b;
      c = mix(c, pig(0.90, 0.35, 0.12), cut(raw.b - 0.4) * smoothstep(0.30, 0.22, ember));
      return c * mix(1.0, 0.86, cut(wet - 0.4));
    }

    void main() {
      vec2 p = vP.xz;
      vec2 uv = p / W + 0.5;
      const float e = 1.0 / 512.0;
      vec4 land = texture2D(uLand, uv);
      vec3 N = normalize(vec3(
        texture2D(uLand, uv - vec2(e, 0.0)).r - texture2D(uLand, uv + vec2(e, 0.0)).r, 4.0,
        texture2D(uLand, uv - vec2(0.0, e)).r - texture2D(uLand, uv + vec2(0.0, e)).r));
      float dist = length(vP - cameraPosition);
      float near = smoothstep(420.0, 60.0, dist);
      vec4 n1 = texture2D(uNoise, p * 0.0043);
      vec4 n2 = texture2D(uNoise, p * 0.023 + 0.37);
      vec4 n3 = texture2D(uNoise, p * 0.09);
      vec2 st = groundState(p);
      float wet = st.x, green = st.y;
      if (uPaint > 0.5) {
        gl_FragColor = vec4(plane(paintGround(p, N.y, wet, green, n1, n2), vP), 0.10);
        return;
      }

      float rock = smoothstep(0.84, 0.66, N.y + (n2.r - 0.5) * 0.22);
      float sand = smoothstep(3.4, 1.0, vP.y + (n2.r - 0.5) * 2.0) * (1.0 - rock);

      // Dry earth, cracked where it is flat.
      vec3 earth = mix(vec3(0.40, 0.185, 0.085), vec3(0.66, 0.42, 0.21), smoothstep(0.25, 0.75, n1.r));
      earth = mix(earth, vec3(0.64, 0.45, 0.26), smoothstep(0.55, 0.85, n2.r) * 0.45);
      earth *= 0.80 + 0.4 * n3.a;
      vec4 ck = texture2D(uNoise, p * 0.017);
      float crack = smoothstep(0.13, 0.03, ck.g);
      #ifndef LITE
      crack = max(crack, 0.65 * smoothstep(0.16, 0.04, texture2D(uNoise, p * 0.049 + 0.21).g));
      #endif
      crack *= near * (1.0 - rock) * (1.0 - sand) * smoothstep(0.55, 0.15, wet) * smoothstep(0.5, 0.1, green);
      earth *= 1.0 - 0.62 * crack;
      earth = mix(earth, vec3(0.80, 0.64, 0.42) * (0.9 + 0.2 * n3.a), sand);

      float band = texture2D(uNoise, vec2(vP.y * 0.021 + n1.r * 0.25, 0.3)).r;
      vec3 stone = mix(vec3(0.21, 0.135, 0.095), vec3(0.47, 0.32, 0.215), smoothstep(0.3, 0.7, band));
      stone *= 0.72 + 0.56 * n3.a;
      stone = mix(stone, stone * vec3(0.62, 0.72, 0.62), uGreen * 0.8);

      // Grass arrives in patches, then closes up.
      float cover = smoothstep(0.0, 0.26, green * 1.25 - (n2.a * 0.55 + n3.a * 0.35) * 0.9 + 0.12) * smoothstep(0.02, 0.2, green);
      vec3 grass = mix(vec3(0.075, 0.17, 0.028), vec3(0.24, 0.34, 0.055), smoothstep(0.25, 0.8, n1.r * 0.6 + n2.r * 0.4));
      grass = mix(grass, vec3(0.30, 0.42, 0.08), smoothstep(0.55, 0.8, n2.a) * 0.4);
      grass *= 0.72 + 0.56 * n3.a;
      vec3 alb = mix(earth, grass, cover * (1.0 - sand * 0.8));
      alb = mix(alb, mix(stone, grass * 0.8, cover * smoothstep(0.55, 0.78, N.y + (n3.a - 0.5) * 0.3)), rock);
      // Fields and the stone steps of the tank, around each village.
      for (int i = 0; i < 3; i++) {
        Plot o = plotAt(i, p, vP.y, N.y, n2.r);
        if (o.d > 56.0) continue;
        vec3 soil = mix(vec3(0.27, 0.145, 0.075), vec3(0.45, 0.27, 0.145), o.rows * near + 0.5 * (1.0 - near));
        vec3 crop = mix(vec3(0.085, 0.23, 0.03), vec3(0.42, 0.46, 0.07), o.id) * mix(1.0, 0.62 + 0.6 * o.rows, near);
        vec3 plot = mix(soil, crop, smoothstep(0.12, 0.6, green));
        plot = mix(plot, vec3(0.46, 0.32, 0.19), smoothstep(0.43, 0.46, o.edge));
        alb = mix(alb, plot, o.field);
        alb = mix(alb, vec3(0.56, 0.38, 0.23) * (0.8 + 0.4 * n3.a), o.yard * 0.85);
        float steps = smoothstep(9.4, 9.0, o.sq);
        alb = mix(alb, vec3(0.50, 0.43, 0.35) * (0.66 + 0.42 * step(0.42, fract(o.sq * 0.95))) * (0.8 + 0.4 * n3.a), steps);
        cover *= 1.0 - max(o.field, max(o.yard, steps)) * 0.7;
      }
      vec4 raw = texture2D(uState, p / S + 0.5);
      alb = mix(alb, vec3(0.030, 0.026, 0.024) * (0.6 + 0.8 * n3.a), sat(raw.a * 1.2) * 0.9);
      alb *= mix(1.0, 0.50, sat(wet * 1.3) * (1.0 - cover * 0.55));

      // Small bumps.
      float b0 = n3.a, bx = texture2D(uNoise, (p + vec2(0.5, 0.0)) * 0.09).a, bz = texture2D(uNoise, (p + vec2(0.0, 0.5)) * 0.09).a;
      vec2 bump = vec2(b0 - bx, b0 - bz) * 0.7;
      #ifndef LITE
      if (N.y < 0.97) {
        // On slopes the fine noise shows its grid, so broken stone is used there, turned off the axes.
        vec2 k = mat2(0.8, -0.6, 0.6, 0.8) * p;
        float s0 = texture2D(uNoise, k * 0.031).r;
        vec2 stoneBump = vec2(s0 - texture2D(uNoise, (k + vec2(0.64, -0.48)) * 0.031).r, s0 - texture2D(uNoise, (k + vec2(0.48, 0.64)) * 0.031).r) * 4.0;
        bump = mix(stoneBump, bump, smoothstep(0.90, 0.97, N.y));
      }
      #else
      bump *= smoothstep(0.90, 0.97, N.y);
      #endif
      N = normalize(N + vec3(bump.x, 0.0, bump.y) * near);

      float light = sat(dot(N, uSun)) * land.g * stormShade(vP);
      vec3 col = alb * (sunColor() * light + ambient(N) * land.b * (0.45 + 0.55 * stormShade(vP)) + flashLight(vP));

      // Wet ground shines, puddles mirror the sky.
      vec3 V = normalize(cameraPosition - vP);
      float puddle = smoothstep(0.45, 0.8, wet) * smoothstep(0.955, 0.985, N.y) * smoothstep(0.50, 0.60, n2.r) * (1.0 - cover * 0.75);
      vec3 Nw = normalize(mix(N, vec3(0.0, 1.0, 0.0), puddle));
      vec3 R = reflect(-V, Nw);
      float fres = 0.03 + 0.97 * pow(1.0 - sat(dot(Nw, V)), 5.0);
      float shine = max(wet * 0.35 * (1.0 - cover), puddle);
      col = mix(col, skyBase(R) * (0.5 + 0.5 * stormShade(vP)), fres * shine);
      col += sunColor() * pow(sat(dot(R, uSun)), mix(24.0, 300.0, puddle)) * shine * land.g * 0.55 * stormShade(vP);

      float ember = smoothstep(0.35, 0.75, texture2D(uNoise, p * 0.13 + vec2(uTime * 0.21, -uTime * 0.34)).a);
      col += raw.b * vec3(1.5, 0.34, 0.03) * ember * ember * 1.6;
      gl_FragColor = vec4(haze(col, vP), 1.0);
    }`,
  );
  const group = new THREE.Group();
  for (const { pos, idx } of groundPieces(field)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 5; // after the plants, which hide much of it
    group.add(mesh);
  }
  return group;
}

const waterLook = /* glsl */ `
vec3 ripples(vec2 p, float t, float amount) {
  vec2 a = texture2D(uNoise, p * 0.021 + vec2(t * 0.010, t * 0.006)).ra;
  vec2 b = texture2D(uNoise, p * 0.057 + vec2(-t * 0.014, t * 0.017)).ra;
  vec2 c = texture2D(uNoise, p.yx * 0.13 + vec2(t * 0.03, -t * 0.021)).ra;
  vec2 s = (a - 0.5) * 0.7 + (b - 0.5) * 0.6 + (c - 0.5) * 0.5;
  return normalize(vec3(s.x * amount, 1.0, s.y * amount));
}
vec3 stormMirror(vec3 p, vec3 R, vec3 sky) {
  float t = (uStorm.y - p.y) / max(R.y, 0.03);
  float d = length(p.xz + R.xz * t - uStorm.xz) / uStormR;
  return mix(sky, vec3(0.16, 0.19, 0.22) * (0.7 + ambient(vec3(0.0, 1.0, 0.0))), smoothstep(1.15, 0.5, d) * 0.85);
}`;

export function makeSea() {
  const g = new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2);
  const m = material(
    /* glsl */ `
    varying vec3 vP;
    void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    waterLook +
      /* glsl */ `
    varying vec3 vP;
    void main() {
      vec2 p = vP.xz;
      if (p.y < -509.0 || (abs(p.x) < 509.0 && p.y < 150.0)) discard; // land here
      float h = abs(p.x) < 508.0 && p.y < 508.0 ? texture2D(uLand, p / W + 0.5).r : -20.0;
      float depth = max(0.0, -h);
      if (uPaint > 0.5) {
        float n = texture2D(uNoise, p * 0.02).r;
        vec3 c = mix(pig(0.50, 0.68, 0.66), pig(0.20, 0.33, 0.48), cut(depth - 2.4 - n * 3.0) * 0.55 + cut(depth - 6.0 - n * 5.0) * 0.45);
        c = mix(c, pig(0.90, 0.93, 0.90), waves(p + vec2(uTime * 0.8, uTime * 0.5), 6.0, uTime * 0.5) * 0.85);
        float lap = depth - 0.55 - 0.5 * sin(uTime * 0.9 + n * 20.0) * n - n * 0.8;
        c = mix(pig(0.98, 0.96, 0.90), c, cut(lap));
        c = mix(c, pig(0.16, 0.22, 0.30), stroke(lap, 1.4) * 0.7);
        gl_FragColor = vec4(plane(c, vP), cut(depth - 0.05));
        return;
      }
      float dist = length(vP - cameraPosition);
      float calm = 1.0 / (1.0 + dist * 0.006);
      float under = smoothstep(1.2, 0.2, length(p - uStorm.xz) / uStormR);
      vec3 N = ripples(p, uTime, 0.16 + 0.42 * calm + under * 0.25);
      vec3 V = normalize(cameraPosition - vP);
      vec3 R = reflect(-V, N);
      R.y = abs(R.y);
      float fres = 0.02 + 0.98 * pow(1.0 - sat(dot(N, V)), 5.0);
      vec3 deep = mix(vec3(0.010, 0.070, 0.085), vec3(0.008, 0.075, 0.105), uGreen);
      vec3 shallow = mix(vec3(0.17, 0.36, 0.29), vec3(0.09, 0.40, 0.36), uGreen);
      float shade = stormShade(vP);
      vec3 body = mix(shallow, deep, 1.0 - exp(-depth * 0.24)) * (0.45 + 0.75 * shade) * night();
      vec3 sky = stormMirror(vP, R, skyBase(R));
      vec3 col = mix(body, sky, fres);
      col += sunColor() * pow(sat(dot(R, uSun)), 260.0) * 0.8 * shade;
      float n = texture2D(uNoise, p * 0.035 + uTime * 0.01).r;
      float lap = sin(depth * 2.6 - uTime * 1.1 + n * 7.0) * 0.5 + 0.5;
      float foam = smoothstep(2.6, 0.1, depth) * smoothstep(0.55, 0.95, lap * 0.7 + n * 0.55);
      foam = max(foam, smoothstep(0.5, 0.0, depth + (n - 0.5) * 0.8) * 0.85);
      col = mix(col, vec3(0.92, 0.9, 0.85) * (0.4 + 0.6 * shade) * night(), foam * 0.8);
      col += flashLight(vP) * 0.05;
      gl_FragColor = vec4(haze(col, vP), sat(max(depth * 1.1 + 0.05, foam)));
    }`,
    { transparent: true },
  );
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  return mesh;
}

export function makeRiver(points) {
  const flow = new Uint8Array(RN * 4);
  const tex = new THREE.DataTexture(flow, RN, 1);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  const pos = [];
  const data = [];
  const idx = [];
  let run = 0;
  points.forEach((q, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (i) run += Math.hypot(q.x - points[i - 1].x, q.z - points[i - 1].z);
    for (const side of [-1, 1]) {
      pos.push(q.x, q.bed, q.z);
      data.push((-(b.z - a.z) / l) * side, ((b.x - a.x) / l) * side, (i + 0.5) / RN, run);
    }
    if (i) {
      const k = i * 2;
      idx.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aData', new THREE.Float32BufferAttribute(data, 4));
  g.setIndex(idx);
  const m = material(
    /* glsl */ `
    attribute vec4 aData;
    uniform sampler2D uFlow;
    varying vec3 vP;
    varying vec3 vF;
    varying float vEnd;
    void main() {
      vEnd = smoothstep(1.0, 0.93, aData.z);
      float f = texture2D(uFlow, vec2(aData.z, 0.5)).r * 2.0;
      float side = mod(float(gl_VertexID), 2.0) * 2.0 - 1.0;
      vec3 p = position;
      p.xz += aData.xy * (2.0 + 7.5 * f);
      p.y += 0.15 + 2.5 * f;
      vP = p;
      vF = vec3(side, aData.w, f);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
    waterLook +
      /* glsl */ `
    varying vec3 vP;
    varying vec3 vF;
    varying float vEnd;
    void main() {
      float f = vF.z;
      if (f < 0.03) discard;
      vec2 q = vec2(vF.x * 6.0, vF.y - uTime * 7.0);
      if (uPaint > 0.5) {
        float deep = vP.y - texture2D(uLand, vP.xz / W + 0.5).r;
        vec3 c = mix(pig(0.80, 0.66, 0.46), pig(0.42, 0.60, 0.68), smoothstep(0.10, 0.45, uGreen + f * 0.3));
        c = mix(c, pig(0.70, 0.56, 0.38), cut(f - 1.05) * 0.8); // a flood runs brown
        c = mix(c, pig(0.95, 0.96, 0.92), waves(vec2(q.y * 0.55, vF.x * 9.0), 3.0, 0.0));
        c = mix(c, pig(0.15, 0.20, 0.27), 1.0 - smoothstep(0.12, 0.34, deep));
        gl_FragColor = vec4(plane(c, vP), cut(deep - 0.03) * smoothstep(0.05, 0.12, f) * vEnd);
        return;
      }
      vec3 N = ripples(q * vec2(1.6, 0.8), uTime, 0.5);
      vec3 V = normalize(cameraPosition - vP);
      vec3 R = reflect(-V, N);
      R.y = abs(R.y);
      float fres = 0.03 + 0.97 * pow(1.0 - sat(dot(N, V)), 5.0);
      float shade = stormShade(vP);
      float bed = vP.y - texture2D(uLand, vP.xz / W + 0.5).r;
      vec3 body = mix(vec3(0.23, 0.17, 0.09), vec3(0.03, 0.13, 0.12), sat(uGreen * 1.4)) * (0.5 + 0.7 * shade) * night();
      vec3 col = mix(body, stormMirror(vP, R, skyBase(R)), fres * 0.9 + 0.06);
      col += sunColor() * pow(sat(dot(R, uSun)), 160.0) * 1.4 * shade;
      float streak = texture2D(uNoise, q * vec2(0.05, 0.012)).r;
      float foam = smoothstep(0.62, 0.8, streak) * 0.35 + smoothstep(0.55, 0.0, bed) * 0.4;
      col = mix(col, vec3(0.85) * (0.4 + 0.6 * shade) * night(), foam);
      gl_FragColor = vec4(haze(col, vP), smoothstep(0.03, 0.28, f + (texture2D(uNoise, vP.xz * 0.05).r - 0.5) * 0.12) * sat(bed * 2.0) * vEnd);
    }`,
    { transparent: true, uniforms: { uFlow: { value: tex } }, side: THREE.DoubleSide },
  );
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.userData.update = (river) => {
    for (let i = 0; i < RN; i++) {
      let sum = 0;
      for (let k = -4; k <= 4; k++) sum += river[Math.min(RN - 1, Math.max(0, i + k))] * (5 - Math.abs(k));
      flow[i * 4] = Math.min(255, (sum / 25) * 127.5);
    }
    tex.needsUpdate = true;
  };
  return mesh;
}

// Water in the village tanks. Past the brim it runs out among the houses.
export function makeTanks() {
  const g = new THREE.InstancedBufferGeometry();
  const base = new THREE.CircleGeometry(44, 48).rotateX(-Math.PI / 2);
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  g.setAttribute('aIndex', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2]), 1));
  g.instanceCount = 3;
  const m = material(
    /* glsl */ `
    attribute float aIndex;
    varying vec3 vP;
    varying vec2 vQ;
    void main() {
      vec4 v = uVill[int(aIndex + 0.5)];
      float y = v.z - ${TANK.depth.toFixed(1)} + ${TANK.depth.toFixed(1)} * min(v.w, 1.0) + max(v.w - 1.0, 0.0) * 2.7 + 0.04;
      vP = vec3(v.x, y, v.y) + position;
      vQ = vec2(length(position.xz), v.w);
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }`,
    waterLook +
      /* glsl */ `
    varying vec3 vP;
    varying vec2 vQ;
    void main() {
      float bed = vP.y - texture2D(uLand, vP.xz / W + 0.5).r;
      if (bed < 0.0 || (vQ.y < 1.0 && vQ.x > 11.8)) discard;
      if (uPaint > 0.5) {
        float swell = cut(vQ.y - 1.0);
        vec3 c = mix(pig(0.36, 0.58, 0.62), pig(0.74, 0.57, 0.36), swell);
        c = mix(c, pig(0.95, 0.96, 0.90), waves(vP.xz, 2.1, uTime * 0.8) * 0.9);
        c = mix(c, pig(0.20, 0.18, 0.20), 1.0 - smoothstep(0.03, 0.14, bed));
        gl_FragColor = vec4(plane(c, vP), cut(bed - 0.01) * smoothstep(41.0, 39.0, vQ.x));
        return;
      }
      vec3 N = ripples(vP.xz * 2.2, uTime, 0.22);
      vec3 V = normalize(cameraPosition - vP);
      vec3 R = reflect(-V, N);
      R.y = abs(R.y);
      float fres = 0.03 + 0.97 * pow(1.0 - sat(dot(N, V)), 5.0);
      float shade = stormShade(vP);
      float mud = smoothstep(0.95, 1.1, vQ.y);
      vec3 body = mix(vec3(0.035, 0.135, 0.125), vec3(0.24, 0.155, 0.080), mud) * (0.5 + 0.7 * shade) * (1.0 - 0.45 * uGloom) * night();
      vec3 col = mix(body, stormMirror(vP, R, skyBase(R)), fres * 0.9 + 0.05);
      col += sunColor() * pow(sat(dot(R, uSun)), 160.0) * shade;
      col = mix(col, vec3(0.8, 0.76, 0.68) * (0.4 + 0.6 * shade) * (1.0 - 0.5 * uGloom) * night(), smoothstep(0.25, 0.0, bed) * 0.45);
      col += vec3(0.42, 0.20, 0.06) * uLamps * smoothstep(0.2, 1.0, N.x * 2.0 + 0.5) * 0.22; // the lamps in the water
      gl_FragColor = vec4(haze(col, vP), sat(bed * 4.0) * smoothstep(43.0, 34.0, vQ.x) * 0.94);
    }`,
    { transparent: true },
  );
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

export function makeSky() {
  const m = material(
    /* glsl */ `
    varying vec3 vD;
    void main() {
      vD = position;
      vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
      gl_Position = p.xyww;
    }`,
    /* glsl */ `
    varying vec3 vD;
    void main() {
      vec3 d = normalize(vD);
      if (uPaint > 0.5) {
        vec3 c = paintSky(d.y);
        if (d.y > 0.0) {
          // Rolls of cloud, each edged in white.
          vec2 q = vec2(atan(d.x, -d.z) * 2.2, d.y * 5.0);
          float n = texture2D(uNoise, q * vec2(0.10, 0.17) + vec2(uTime * 0.0006, 0.0)).r;
          float curl = texture2D(uNoise, q * 0.16).b;
          float v = n + (0.42 - curl) * 0.16 - 0.60 + 0.10 * uGloom + smoothstep(0.1, 0.5, d.y) * 0.03;
          vec3 roll = mix(mix(pig(0.98, 0.86, 0.60), pig(0.80, 0.84, 0.84), smoothstep(0.12, 0.62, uGreen)), pig(0.20, 0.25, 0.38), uGloom);
          c = mix(c, roll, cut(v) * smoothstep(0.02, 0.06, d.y));
          c = mix(c, pig(0.98, 0.96, 0.90), stroke(v, 2.4) * smoothstep(0.02, 0.06, d.y));
          // A streak of gold low in the sky.
          float gold = abs(d.y - 0.045 - (n - 0.5) * 0.05) - 0.006 * smoothstep(0.35, 0.7, n);
          c = mix(c, pig(0.93, 0.72, 0.20), (1.0 - cut(gold)) * (0.35 + 0.65 * uGloom));
        }
        float az = atan(d.x, -d.z);
        float back = smoothstep(2.1, 1.2, abs(az));
        float above = step(0.0, d.y) * step(0.001, back); // no hills below the horizon, nor over the sea
        float h1 = (0.055 + 0.13 * texture2D(uNoise, vec2(az * 0.16, 0.13)).r) * back - d.y;
        float h2 = (0.015 + 0.13 * texture2D(uNoise, vec2(az * 0.21 + 0.4, 0.71)).r) * back - d.y;
        vec3 ridge = mix(pig(0.86, 0.62, 0.50), pig(0.56, 0.66, 0.66), smoothstep(0.12, 0.62, uGreen));
        c = mix(c, mix(ridge, paintSky(0.04), 0.35), cut(h1) * above);
        c = mix(c, mix(pig(0.72, 0.48, 0.46), pig(0.44, 0.57, 0.56), smoothstep(0.12, 0.62, uGreen)), cut(h2) * above);
        c = mix(c, pig(0.30, 0.20, 0.22), max(stroke(h1, 1.2) * (1.0 - cut(h2)), stroke(h2, 1.2)) * 0.6 * above);
        gl_FragColor = vec4(c, 0.10);
        return;
      }
      vec3 col = skyBase(d);
      float s = max(dot(d, uSun), 0.0);
      col += sunColor() * smoothstep(0.99925, 0.9997, s) * 9.0;
      if (d.y > 0.0) {
        vec2 q = d.xz / (d.y + 0.16);
        vec2 drift = vec2(uTime * 0.0016, 0.0);
        float n = texture2D(uNoise, q * 0.11 + drift).r * 0.62 + texture2D(uNoise, q * 0.31 - drift).r * 0.28 + texture2D(uNoise, q * 0.9).a * 0.10;
        float c = smoothstep(0.52 - 0.05 * uGreen, 0.80, n) * smoothstep(0.02, 0.22, d.y);
        vec3 lit = mix(horizonColor() * 1.15, vec3(0.95, 0.93, 0.90), 0.32 + 0.2 * uGreen) + sunColor() * pow(s, 7.0) * 0.28;
        col = mix(col, lit * (1.0 - 0.9 * uDusk), c * mix(0.45, 0.72, uGreen));
        if (uDusk > 0.0) {
          vec2 sky = vec2(atan(d.x, -d.z) * 60.0, d.y * 75.0);
          vec2 cell = floor(sky);
          float h = hash(cell);
          float star = step(0.93, h) * smoothstep(0.16, 0.02, length(fract(sky) - 0.3 - 0.4 * vec2(hash(cell + 5.0), hash(cell + 9.0))));
          col += vec3(0.8, 0.85, 1.0) * star * uDusk * uDusk * (0.3 + 14.0 * (h - 0.93)) * smoothstep(0.08, 0.3, d.y) * (1.0 - c);
        }
      }
      // Two faint ranges of hills behind the valley.
      float a = atan(d.x, -d.z);
      float north = smoothstep(2.1, 1.2, abs(a));
      float above = step(0.0, d.y) * smoothstep(0.0, 0.1, north); // no hills below the horizon, nor over the sea
      float r1 = (0.055 + 0.13 * texture2D(uNoise, vec2(a * 0.16, 0.13)).r) * north;
      float r2 = (0.015 + 0.13 * texture2D(uNoise, vec2(a * 0.21 + 0.4, 0.71)).r) * north;
      vec3 far = mix(mix(vec3(0.42, 0.30, 0.25), vec3(0.20, 0.33, 0.37), uGreen), vec3(0.030, 0.042, 0.070), uDusk);
      // The last red of the day, low in the west.
      col += vec3(0.30, 0.105, 0.045) * uDusk * exp(-max(d.y, 0.0) * 9.0) * smoothstep(0.1, 0.95, -d.x);
      col = mix(col, mix(skyBase(vec3(d.x, 0.0, d.z)), far, 0.28), above * smoothstep(r1 + 0.003, r1 - 0.003, d.y));
      col = mix(col, mix(skyBase(vec3(d.x, 0.0, d.z)), far, 0.5), above * smoothstep(r2 + 0.003, r2 - 0.003, d.y));
      gl_FragColor = vec4(col, 1.0);
    }`,
    { side: THREE.BackSide, depthWrite: false },
  );
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10; // last of the solid things: only where nothing else is
  return mesh;
}
