// Noise textures, all generated at start-up.
import * as THREE from 'three';
import { noise2, rng, clamp, HN, W } from './world.js';

function cells2(count, seed) {
  const r = rng(seed);
  const pts = Float32Array.from({ length: count * count * 2 }, () => 0.12 + r() * 0.76);
  // Nearest and second nearest feature point, tileable.
  return (u, v) => {
    const x = u * count;
    const y = v * count;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let a = 9;
    let b = 9;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const k = ((((yi + j) % count) + count) % count) * count + ((((xi + i) % count) + count) % count);
        const d = Math.hypot(xi + i + pts[k * 2] - x, yi + j + pts[k * 2 + 1] - y);
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
    }
    return [a, b];
  };
}

// R broad noise, G distance to the nearest crack, B cells, A fine noise.
export function noiseTexture() {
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
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Billowy 3D noise for the storm. R big billows, G fine billows.
export function cloudVolume() {
  const n = 64;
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
        const kz = (((zi + k) % count) + count) % count;
        for (let j = -1; j <= 1; j++) {
          const jy = (((yi + j) % count) + count) % count;
          for (let i = -1; i <= 1; i++) {
            const q = ((kz * count + jy) * count + ((((xi + i) % count) + count) % count)) * 3;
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
        const x = i / n;
        const y = j / n;
        const z = k / n;
        const vb = b(x, y, z);
        const vc = c(x, y, z);
        data[p] = clamp(a(x, y, z) * 0.62 + vb * 0.28 + vc * 0.1) * 255;
        data[p + 1] = clamp(vb * 0.45 + vc * 0.55) * 255;
      }
    }
  }
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RGFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

// R height, G sun shadow from the hills, B how open the ground is to the sky.
export function landTexture(field, sun) {
  const { h, cell } = field;
  const out = new Uint16Array(HN * HN * 4);
  const half = THREE.DataUtils.toHalfFloat;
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
  for (let j = 0, p = 0; j < HN; j++) {
    for (let i = 0; i < HN; i++, p += 4) {
      const h0 = at(i, j);
      let light = 1;
      for (let s = 2; s < 150 && light > 0; s *= 1.18) {
        const x = i + (sun.x / flat) * s;
        const y = j + (sun.z / flat) * s;
        const over = between(x, y) - h0 - 0.5 - (sun.y / flat) * s * cell;
        light = Math.min(light, 1 - over / (s * 0.22 + 0.6));
      }
      let around = 0;
      for (let a = 0; a < 8; a++) {
        const c = Math.cos(a * 0.785);
        const s = Math.sin(a * 0.785);
        around += at(Math.round(i + c * 4), Math.round(j + s * 4)) + at(Math.round(i + c * 11), Math.round(j + s * 11));
      }
      out[p] = half(h0);
      out[p + 1] = half(clamp(light));
      out[p + 2] = half(clamp(1 - (around / 16 - h0) * 0.045, 0.35, 1.15));
      out[p + 3] = half(1);
    }
  }
  const t = new THREE.DataTexture(out, HN, HN, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export const terrainEdge = W / 2;
