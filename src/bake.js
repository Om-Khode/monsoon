// The numbers behind the textures. No picture files: all of it is worked out at start-up, on spare processor cores.
import { noise2, rng, clamp, HN } from './world.js';

function cells2(count, seed) {
  const r = rng(seed);
  const pts = Float32Array.from({ length: count * count * 2 }, () => 0.12 + r() * 0.76);
  // Nearest and second nearest feature point, tileable.
  return (u, v) => {
    const x = u * count;
    const y = v * count;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let a = 81;
    let b = 81;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const k = ((((yi + j) % count) + count) % count) * count + ((((xi + i) % count) + count) % count);
        const dx = xi + i + pts[k * 2] - x;
        const dy = yi + j + pts[k * 2 + 1] - y;
        const d = dx * dx + dy * dy;
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
    }
    return [Math.sqrt(a), Math.sqrt(b)];
  };
}

// R broad noise, G distance to the nearest crack, B cells, A fine noise.
function noise() {
  const n = 512;
  const data = new Uint8Array(n * n * 4);
  const cracks = cells2(13, 3);
  const small = cells2(40, 4);
  const tile = (u, v, f, oct) => {
    let s = 0;
    let a = 0.5;
    for (let o = 0; o < oct; o++, f *= 2, a *= 0.5) s += noise2(u * f, v * f, f) * a;
    return clamp(s * 0.75 + 0.5);
  };
  for (let j = 0, p = 0; j < n; j++) {
    for (let i = 0; i < n; i++, p += 4) {
      const u = i / n;
      const v = j / n;
      const wob = 0.012 * noise2(u * 16, v * 16, 16);
      const [a, b] = cracks((u + wob + 1) % 1, (v - wob + 1) % 1);
      data[p] = tile(u, v, 4, 5) * 255;
      data[p + 1] = clamp((b - a) * 2) * 255;
      data[p + 2] = clamp(small(u, v)[0]) * 255;
      data[p + 3] = tile(u, v, 32, 3) * 255;
    }
  }
  return data;
}

// Billowy 3D noise for the storm. R big billows, G fine billows.
export const CLOUD = 48;
function cloud() {
  const n = CLOUD;
  const data = new Uint8Array(n * n * n * 2);
  const worley = (count, seed) => {
    const r = rng(seed);
    const pts = Float32Array.from({ length: count ** 3 * 3 }, () => r());
    return (x, y, z) => {
      x *= count;
      y *= count;
      z *= count;
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const zi = Math.floor(z);
      let best = 9;
      for (let k = -1; k <= 1; k++) {
        const kz = (zi + k + count) % count;
        for (let j = -1; j <= 1; j++) {
          const jy = (yi + j + count) % count;
          for (let i = -1; i <= 1; i++) {
            const q = ((kz * count + jy) * count + ((xi + i + count) % count)) * 3;
            const dx = xi + i + pts[q] - x;
            const dy = yi + j + pts[q + 1] - y;
            const dz = zi + k + pts[q + 2] - z;
            const d = dx * dx + dy * dy + dz * dz;
            if (d < best) best = d;
          }
        }
      }
      return 1 - Math.min(1, Math.sqrt(best));
    };
  };
  const a = worley(3, 11);
  const b = worley(6, 12);
  const c = worley(12, 13);
  for (let k = 0, p = 0; k < n; k++) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++, p += 2) {
        const vb = b(i / n, j / n, k / n);
        const vc = c(i / n, j / n, k / n);
        data[p] = clamp(a(i / n, j / n, k / n) * 0.62 + vb * 0.28 + vc * 0.1) * 255;
        data[p + 1] = clamp(vb * 0.45 + vc * 0.55) * 255;
      }
    }
  }
  return data;
}

// Numbers of 16 bits, as graphics chips like them.
const float = new Float32Array(1);
const bits = new Uint32Array(float.buffer);
export function half(v) {
  float[0] = v;
  const b = bits[0];
  const sign = (b >>> 16) & 0x8000;
  const e = ((b >>> 23) & 255) - 112;
  if (e <= 0) return sign;
  if (e >= 31) return sign | 0x7bff;
  return sign | ((e << 10) + (((b & 0x7fffff) + 0x1000) >>> 13));
}

// R height, G sun shadow from the hills, B how open the ground is to the sky.
function land({ h, cell, sun }) {
  const out = new Uint16Array(HN * HN * 4);
  const at = (i, j) => h[clamp(j, 0, HN - 1) * HN + clamp(i, 0, HN - 1)];
  // Between grid points, so that slopes do not throw a hatching of shadows on themselves.
  const between = (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const flat = Math.hypot(sun.x, sun.z);
  // Light changes slowly over the land, so every second point is worked out and the rest lie between.
  const M = HN / 2 + 1;
  const light = new Float32Array(M * M);
  const open = new Float32Array(M * M);
  const ring = Array.from({ length: 8 }, (_, a) => [Math.cos(a * 0.785), Math.sin(a * 0.785)]);
  for (let b = 0, k = 0; b < M; b++) {
    for (let a = 0; a < M; a++, k++) {
      const i = a * 2;
      const j = b * 2;
      const h0 = at(i, j);
      let lit = 1;
      for (let s = 2; s < 150 && lit > 0; s *= 1.18) {
        const over = between(i + (sun.x / flat) * s, j + (sun.z / flat) * s) - h0 - 0.5 - (sun.y / flat) * s * cell;
        lit = Math.min(lit, 1 - over / (s * 0.22 + 0.6));
      }
      let around = 0;
      for (const [c, s] of ring) around += at(Math.round(i + c * 4), Math.round(j + s * 4)) + at(Math.round(i + c * 11), Math.round(j + s * 11));
      light[k] = clamp(lit);
      open[k] = around / 16;
    }
  }
  for (let j = 0, p = 0; j < HN; j++) {
    for (let i = 0; i < HN; i++, p += 4) {
      const k = (j >> 1) * M + (i >> 1);
      const x = i & 1;
      const y = j & 1;
      const mix = (f) => (f[k] + f[k + x] + f[k + y * M] + f[k + y * M + x]) / 4;
      const h0 = at(i, j);
      out[p] = half(h0);
      out[p + 1] = half(mix(light));
      out[p + 2] = half(clamp(1 - (mix(open) - h0) * 0.045, 0.35, 1.15));
      out[p + 3] = half(1);
    }
  }
  return out;
}

export const JOBS = { noise, cloud, land };
