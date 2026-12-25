// The painted look, after Pahari and Rajasthani miniatures: flat pigment, ink outlines, marks made one by one.
// Every material has a branch that uses this kit. Opaque things write a number of their own into alpha,
// and the ink lines are drawn wherever that number or the depth jumps.
export const paintKit = /* glsl */ `
vec3 pig(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }

// World units (or whatever q is in) covered by one pixel.
float px(vec2 q) { return max(length(dFdx(q)), length(dFdy(q))) + 1e-5; }
// A crisp step whose edge is one pixel soft.
float cut(float v) { float w = fwidth(v) + 1e-5; return smoothstep(-w, w, v); }
// A drawn line where v crosses zero, about n pixels wide.
float stroke(float v, float n) { float w = fwidth(v) + 1e-5; return 1.0 - smoothstep(n * 0.5, n * 0.5 + 1.0, abs(v) / w); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 9631.7); }

vec3 paintSky(float y) {
  vec3 hot = mix(pig(0.97, 0.80, 0.44), pig(0.87, 0.47, 0.22), smoothstep(0.0, 0.42, y));
  vec3 mild = mix(pig(0.86, 0.87, 0.80), pig(0.25, 0.38, 0.55), smoothstep(0.02, 0.34, y));
  vec3 storm = mix(pig(0.55, 0.58, 0.62), pig(0.10, 0.13, 0.24), smoothstep(0.0, 0.26, y));
  return mix(mix(hot, mild, smoothstep(0.12, 0.62, uGreen)), storm, sat(uGloom * 1.05));
}

// Distance only makes a colour paler. The storm's shadow is one flat darker wash.
vec3 plane(vec3 c, vec3 p) {
  float far = smoothstep(170.0, 1000.0, length(p - cameraPosition));
  c *= mix(vec3(0.66, 0.68, 0.80), vec3(1.0), smoothstep(0.60, 0.68, stormShade(p)));
  c *= mix(vec3(1.0), vec3(0.70, 0.74, 0.84), uGloom);
  c = mix(c, paintSky(0.04), far * 0.62);
  return c + flashLight(p) * 0.10;
}

// Lines of water, each drawn a little unevenly. q runs across the lines in y.
float waves(vec2 q, float gap, float t) {
  float n = texture2D(uNoise, q * 0.013).r;
  float bend = sin(q.x * 1.9 / gap + n * 9.0 + t) * 0.30 + (n - 0.5) * 2.2;
  float v = fract(q.y / gap + bend) - 0.5;
  float w = px(q) / gap;
  float broken = smoothstep(0.40, 0.52, texture2D(uNoise, q * 0.02 + vec2(t * 0.012, 0.3)).r);
  return (1.0 - smoothstep(0.05, 0.05 + w * 1.4, abs(v))) * broken * smoothstep(0.42, 0.16, w);
}

// Small flowers strewn over grass: how much, and a number for the colour.
vec2 flowers(vec2 p, float gap) {
  vec2 cell = floor(p / gap);
  float h = hash(cell);
  vec2 q = (fract(p / gap) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6) * gap;
  float a = atan(q.y, q.x) + h * 6.0;
  float r = length(q) / (0.52 + 0.17 * cos(a * 5.0));
  return vec2(step(h, 0.42) * (1.0 - smoothstep(0.9, 0.9 + px(p) * 1.6, r)) * smoothstep(0.55, 0.2, px(p)), fract(h * 37.0));
}
`;

// Where the billows sit, in cloud radii: a wide foot, a body, a crown and a few strays.
export const PUFFS = 41;
export function billows() {
  const out = [];
  const ring = (n, far, y, size, turn) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + turn;
      const odd = Math.sin(i * 12.9 + turn * 7) * 0.5;
      out.push([Math.cos(a) * far * (1 + odd * 0.3), y + odd * 0.16, Math.sin(a) * far * (1 - odd * 0.25), size * (1 + odd * 0.55)]);
    }
  };
  ring(13, 0.92, -0.08, 0.23, 0.2);
  ring(9, 0.66, 0.10, 0.31, 0.5);
  ring(8, 0.52, 0.38, 0.25, 0.1);
  ring(5, 0.27, 0.58, 0.27, 0.9);
  out.push([-0.12, 0.84, 0.06, 0.24]);
  out.push([0.05, 0.80, 0.02, 0.33], [1.22, -0.10, 0.18, 0.17], [-1.20, -0.02, -0.2, 0.19], [0.30, -0.05, 1.18, 0.16], [-0.25, 0.0, -1.2, 0.18]);
  return out;
}

export const paintJoin = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uScene, uDepth;
uniform vec2 uFine;
uniform mat4 uInvProj, uInvView;
uniform vec3 uEye;
uniform float uShow, uPixel;
uniform vec4 uPuff[${PUFFS}];

// The storm is a heap of curled billows: an indigo wash each, a white edge, and a scroll inside.
vec4 storm(vec2 uv, float d0) {
  vec4 far = uInvProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 view = normalize(far.xyz / far.w);
  vec3 dir = mat3(uInvView) * view;
  float limit = 5000.0 / (5000.0 - d0 * 4999.0) / max(-view.z, 0.01);
  vec3 right = uInvView[0].xyz, up = uInvView[1].xyz;
  // Nothing to do for most of the picture.
  vec3 whole = uStorm + vec3(0.0, 0.3 * uStormR, 0.0) - uEye;
  if (length(dir * dot(whole, dir) - whole) > uStormR * 1.75) return vec4(0.0);
  float best = 1e9, cover = 0.0, deep = 0.0, h = 0.0, high = 0.0;
  vec2 q = vec2(0.0);
  for (int i = 0; i < ${PUFFS}; i++) {
    float k = float(i);
    vec3 c = uStorm + (uPuff[i].xyz + 0.03 * vec3(sin(uTime * 0.31 + k * 2.1), 0.6 * sin(uTime * 0.43 + k), cos(uTime * 0.27 + k * 1.3))) * uStormR;
    float r = uPuff[i].w * uStormR * (1.0 + 0.04 * sin(uTime * 0.6 + k * 1.7));
    vec3 oc = c - uEye;
    float b = dot(oc, dir);
    vec3 off = dir * b - oc;
    float perp = length(off);
    if (perp > r * 1.1) continue;
    // No two are quite round.
    float turned = atan(dot(off, up), dot(off, right));
    r *= 1.0 + 0.045 * sin(turned * 3.0 + k * 2.3) + 0.03 * sin(turned * 5.0 + k * 4.1);
    float inside = (r - perp) / (b * uPixel); // pixels in from the edge
    if (b < 0.0 || inside < -0.5) continue;
    float t = b - sqrt(max(r * r - perp * perp, 0.0));
    if (t > limit) continue;
    cover = max(cover, sat(inside + 0.5));
    if (t < best) {
      best = t;
      deep = inside;
      q = vec2(dot(off, right), dot(off, up)) / r;
      h = fract(k * 0.618);
      high = uPuff[i].y;
    }
  }
  if (cover < 0.01) return vec4(0.0);
  float size = uStormR * 0.35 / (best * uPixel); // rough radius in pixels
  float rad = length(q);
  float lift = sat(high * 0.95 + 0.30 + (h - 0.5) * 0.35);
  vec3 full = mix(pig(0.07, 0.11, 0.29), pig(0.24, 0.37, 0.64), lift);
  vec3 thin = mix(pig(0.58, 0.61, 0.68), pig(0.90, 0.89, 0.86), lift);
  vec3 c = mix(thin, full, smoothstep(0.15, 0.85, uWater));
  vec3 white = pig(0.98, 0.96, 0.90);
  vec3 line = mix(pig(0.45, 0.47, 0.55), pig(0.80, 0.84, 0.88), smoothstep(0.2, 0.7, uWater));
  // A darker belly, washed in.
  c = mix(c, c * 0.72, smoothstep(0.15, -0.75, q.y) * 0.8);
  // The scroll.
  float turn = h < 0.5 ? 1.0 : -1.0;
  float a = atan(q.y, q.x * turn) / 6.28318;
  float v = abs(fract(rad * 2.1 - a + h) - 0.5);
  float wide = 0.055 + 1.5 / size;
  c = mix(c, line, (1.0 - smoothstep(wide, wide + 2.6 / size, v)) * smoothstep(0.88, 0.80, rad) * step(0.10, rad) * step(0.28, fract(h * 7.3)));
  // White edge, thicker on top, then ink.
  float edge = 0.10 + 0.07 * smoothstep(-0.5, 0.8, q.y);
  c = mix(c, white, smoothstep(1.0 - edge - 2.0 / size, 1.0 - edge, rad));
  c = mix(c, pig(0.12, 0.11, 0.19), 1.0 - smoothstep(1.0, 2.2, deep));
  c = mix(c, c * 2.6 + vec3(0.02, 0.03, 0.06), min(uFlash * 1.5, 0.85) * sat(0.9 - high * 0.6)); // lit from inside
  return vec4(c, cover);
}

void main() {
  // The hand is not perfectly steady.
  vec2 wob = (texture2D(uNoise, vUv * vec2(3.1, 1.8)).ra - 0.5) * uFine * 2.6;
  vec2 uv = vUv + wob;
  vec4 mid = texture2D(uScene, uv);
  vec3 col = mid.rgb;

  float d0 = texture2D(uDepth, uv).r;
  float id = 0.0, bend = 0.0;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 0.785398;
    vec2 o = vec2(cos(a), sin(a)) * uFine * 0.95;
    float da = texture2D(uDepth, uv + o).r, db = texture2D(uDepth, uv - o).r;
    bend = max(bend, abs(da + db - 2.0 * d0) / max(1.0 - d0, 1e-6));
    id = max(id, max(abs(texture2D(uScene, uv + o).a - mid.a), abs(texture2D(uScene, uv - o).a - mid.a)));
  }
  float dist = 5000.0 / (5000.0 - d0 * 4999.0);
  float ink = max(smoothstep(0.035, 0.11, bend), smoothstep(0.018, 0.06, id));
  ink *= mix(0.92, 0.25, smoothstep(140.0, 900.0, dist)) * step(d0, 0.9999);
  col = mix(col, col * col * 0.55 + vec3(0.004, 0.003, 0.004), ink);

  if (uShow > 0.5) {
    vec4 s = storm(uv, d0);
    col = mix(col, s.rgb, s.a);
  }

  // Evening is an indigo wash over all but the lamps.
  col *= mix(vec3(1.0), pig(0.40, 0.44, 0.66), uDusk * (1.0 - smoothstep(0.50, 0.62, min(col.r, col.g) - col.b)));

  // Pigment laid on burnished paper.
  float wash = texture2D(uNoise, vUv * vec2(1.7, 1.0)).r;
  float grain = texture2D(uNoise, vUv * vec2(8.9, 5.0)).a;
  col *= 0.90 + 0.12 * wash + 0.09 * grain;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  #include <colorspace_fragment>
}`;
