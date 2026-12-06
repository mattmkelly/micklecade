// Jelly Planet: a tiny world drawn by raymarching a signed distance field in a WebGL shader.
// The SDF is one sphere pushed in and out by a height map wrapped round it (craters, hills, the
// planet's own bumps), plus a jelly ripple when something lands. The height map lives on the CPU
// (Float32Array, 256 x 128, equirectangular) and is uploaded as a texture, so each march step is one
// texture read -- cheap enough for a Fire tablet. The shader runs at a fraction of the screen's size
// and is stretched up; if frames get slow, the fraction drops (QUALITY).
// Creatures and rocks roll on the CPU, with gravity pointing down the SDF's gradient, and are drawn
// as 2D sprites over the picture. window.JellyWorld.
(function (global) {
  'use strict';
  const HW = 256, HH = 128, N = HW * HH;
  const TAN = 0.42;                    // half the vertical field of view, as a tangent
  const QUALITY = [0.75, 0.55, 0.42, 0.32, 0.24];   // render size as a fraction of the CSS size
  const MAXH = 0.3;

  // ---- per-kind looks ----
  const LOOKS = {
    rocky: { c0: '#2f7a46', c1: '#73d36a', c2: '#fff6c8', amp: 0.07, wl: -9, rim: '#b8ffb0' },
    ocean: { c0: '#e9d8a0', c1: '#4cc265', c2: '#ffffff', amp: 0.08, wl: 0.012, w: '#2f86ff', rim: '#9fd8ff' },
    lava:  { c0: '#3a1714', c1: '#6e2f28', c2: '#b0653e', amp: 0.07, wl: -0.004, w: '#ff5a18', glow: 1, rim: '#ffb070' },
    ice:   { c0: '#8fd0ee', c1: '#d8f4ff', c2: '#ffffff', amp: 0.05, wl: -0.01, w: '#6cc4ee', rim: '#e8fbff' },
    giant: { c0: '#f2b66c', c1: '#c9713a', c2: '#fff1d6', amp: 0.012, wl: -9, bands: 1, rim: '#ffd9a0', gas: 1 },
    moon:  { c0: '#77738a', c1: '#bdb8d0', c2: '#f4f2fb', amp: 0.04, wl: -9, rim: '#e8e4ff', pits: 14 },
  };
  // kid paint choices (game.js CHANGE panel): land = [low, middle, peaks], sea = water colour
  const LAND = [
    ['#2f7a46', '#73d36a', '#fff6c8'], ['#a8327a', '#ff8ad0', '#fff0fa'], ['#3d2a8a', '#9b6bff', '#f0e6ff'], ['#8a4a1a', '#f0a040', '#fff1c8'],
    ['#5a1414', '#d8402e', '#ffc0a0'], ['#1a3a8a', '#4aa8ff', '#e8f6ff'], ['#7a5a10', '#ffd34d', '#fffbe0'], ['#1a7a6a', '#7af0c8', '#ffffff'],
    ['#4a4658', '#a8a4bc', '#f4f2fb'], ['#202030', '#3a3a58', '#9090c0'],
  ];
  const SEA = ['#2f86ff', '#20c8b0', '#8a4dff', '#ff5aa8', '#ff5a18', '#ffc23a', '#f4f8ff'];
  // a body's look: its kind's look plus whatever the kid painted (body.paint = { land, sea, style, ring })
  function lookFor(body) {
    const L = Object.assign({}, LOOKS[body.kind] || LOOKS.rocky), p = body.paint;
    if (!p) return L;
    if (p.land != null && LAND[p.land]) { [L.c0, L.c1, L.c2] = LAND[p.land]; L.rim = L.c2; }
    if (p.sea === 'none') L.wl = -9;
    else if (p.sea != null && SEA[p.sea]) { L.w = SEA[p.sea]; if (L.wl <= -1) L.wl = 0; }
    if (p.style === 'plain') { L.bands = 0; L.glow = 0; }
    else if (p.style === 'stripes') { L.bands = 1; L.glow = 0; }
    else if (p.style === 'spots') { L.bands = 0; L.spots = 1; L.glow = 0; }
    else if (p.style === 'glow') { L.bands = 0; L.glow = 1; L.glowL = 1; }
    return L;
  }
  function repaint(body) { if (body.world) { body.world.look = lookFor(body); body.world.ver = (body.world.ver || 0) + 1; } }
  function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }

  // ---- seeded noise for each planet's own bumps ----
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  function noise3(seed) {
    const r = rng(seed), P = new Uint8Array(512), V = new Float32Array(256);
    for (let i = 0; i < 256; i++) { P[i] = i; V[i] = r() * 2 - 1; }
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = P[i]; P[i] = P[j]; P[j] = t; }
    for (let i = 0; i < 256; i++) P[i + 256] = P[i];
    const s = (t) => t * t * (3 - 2 * t);
    const h = (x, y, z) => V[P[P[P[x & 255] + (y & 255)] + (z & 255)]];
    return (x, y, z) => {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
      const u = s(x - xi), v = s(y - yi), w = s(z - zi);
      const L = (a, b, t) => a + (b - a) * t;
      return L(L(L(h(xi, yi, zi), h(xi + 1, yi, zi), u), L(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
        L(L(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), L(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w);
    };
  }

  // direction of every texel
  const DIRS = new Float32Array(N * 3);
  for (let j = 0; j < HH; j++) for (let i = 0; i < HW; i++) {
    const th = ((i + 0.5) / HW - 0.5) * Math.PI * 2, ph = (j + 0.5) / HH * Math.PI, k = (j * HW + i) * 3;
    DIRS[k] = Math.sin(ph) * Math.cos(th); DIRS[k + 1] = Math.cos(ph); DIRS[k + 2] = Math.sin(ph) * Math.sin(th);
  }

  // A planet's world: height (h), scorch (sc, dark crater floors), glow (fresh lava in a crater).
  function buildWorld(body) {
    const look = lookFor(body);
    const w = { h: new Float32Array(N), sc: new Float32Array(N), gl: new Float32Array(N), look, applied: 0 };
    const n = noise3(body.seed);
    for (let t = 0; t < N; t++) {
      const x = DIRS[t * 3] * 2.2, y = DIRS[t * 3 + 1] * 2.2, z = DIRS[t * 3 + 2] * 2.2;
      let v = n(x, y, z) * 0.6 + n(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.3 + n(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.15;
      w.h[t] = v * look.amp;
    }
    if (look.gas) w.h0 = w.h.slice();   // gas giants drift back to their own clouds (relax)
    if (look.pits) { const r = rng(body.seed + 5); for (let i = 0; i < look.pits; i++) { const d = randDir(r); applyOp(w, { t: 'crater', d, size: 0.08 + r() * 0.2, depth: 0.5, scorch: 0 }); } }
    body.world = w;
    syncCraters(body);
    for (const op of body.edits || []) applyOp(w, op);
    return w;
  }
  function randDir(r) { const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u); return [s * Math.cos(a), u, s * Math.sin(a)]; }

  // crashes from space become craters: angle in the space view's plane -> a direction on the sphere
  function craterDir(c) { const cl = Math.cos(c.lat); return [Math.cos(c.ang) * cl, Math.sin(c.lat), Math.sin(c.ang) * cl]; }
  function syncCraters(body) {
    const w = body.world;
    while (w.applied < body.craters.length) {
      const c = body.craters[w.applied++];
      applyOp(w, { t: 'crater', d: craterDir(c), size: c.size, depth: 1, scorch: 1, glow: c.size > 0.22 ? 1 : 0.5 });
    }
  }

  // ops: crater (bowl + raised rim), hill (smooth bump), dig / squish (small brush strokes)
  function applyOp(w, op) {
    if (w.look.gas && op.t === 'crater') { stormOp(w, op); return; }
    const d = op.d, cosMax = Math.cos(Math.min(Math.PI, op.size * 2.2));
    const H = w.h;
    for (let t = 0; t < N; t++) {
      const c = DIRS[t * 3] * d[0] + DIRS[t * 3 + 1] * d[1] + DIRS[t * 3 + 2] * d[2];
      if (c < cosMax) continue;
      const s = Math.acos(Math.min(1, c)) / op.size;
      if (op.t === 'crater') {
        const depth = op.size * 0.33 * op.depth;
        let f = 0;
        if (s < 1) f = depth * (s * s - 1) * 0.95;
        f += depth * 0.45 * Math.exp(-(((s - 1) / 0.28) ** 2));
        H[t] += f;
        if (op.scorch && s < 1.15) w.sc[t] = Math.min(1, w.sc[t] + (1 - s * 0.7) * 0.7 * op.scorch);
        if (op.glow && s < 0.7) w.gl[t] = Math.max(w.gl[t], (0.7 - s) / 0.7 * op.glow);
      } else {
        const sign = op.t === 'dig' ? -1 : 1;
        H[t] += sign * op.amt * Math.exp(-s * s * 2.2);
        if (op.t === 'dig') w.sc[t] = Math.min(0.6, w.sc[t] + op.amt * 3 * Math.exp(-s * s * 2.2));
        else w.sc[t] = Math.max(0, w.sc[t] - op.amt * 4 * Math.exp(-s * s * 2.2));
      }
      if (H[t] > MAXH) H[t] = MAXH; else if (H[t] < -MAXH) H[t] = -MAXH;
    }
    w.dirty = true; w.settled = false;
    w.ver = (w.ver || 0) + 1;     // the 3D space view rebuilds its planet mesh when this changes
  }

  // a hit on a gas giant: no hole, a swirling storm spot -- spiral arms bend the cloud bands around a dark middle
  function stormOp(w, op) {
    const d = op.d, size = op.size * 1.3, cosMax = Math.cos(Math.min(Math.PI, size * 2.4));
    let ux = 0, uy = 1, uz = 0; if (Math.abs(d[1]) > 0.9) { ux = 1; uy = 0; }
    let e1 = [uy * d[2] - uz * d[1], uz * d[0] - ux * d[2], ux * d[1] - uy * d[0]];
    const l1 = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
    const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
    const amp = 0.035 * op.depth * Math.min(1.6, size / 0.15);
    for (let t = 0; t < N; t++) {
      const x = DIRS[t * 3], y = DIRS[t * 3 + 1], z = DIRS[t * 3 + 2];
      const c = x * d[0] + y * d[1] + z * d[2];
      if (c < cosMax) continue;
      const s = Math.acos(Math.min(1, c)) / size, fall = Math.exp(-s * s * 1.6);
      const a = Math.atan2(x * e2[0] + y * e2[1] + z * e2[2], x * e1[0] + y * e1[1] + z * e1[2]);
      w.h[t] += amp * (Math.sin(a * 2 + s * 5) * 0.8 - 0.6) * fall;
      if (op.scorch) w.sc[t] = Math.min(0.8, w.sc[t] + 0.75 * op.scorch * Math.exp(-s * s * 3.5));
      if (op.glow && s < 0.4) w.gl[t] = Math.max(w.gl[t], (0.4 - s) / 0.4 * op.glow * 0.6);
      if (w.h[t] > MAXH) w.h[t] = MAXH; else if (w.h[t] < -MAXH) w.h[t] = -MAXH;
    }
    w.dirty = true; w.settled = false; w.ver = (w.ver || 0) + 1;
  }

  // bilinear height at a direction (same mapping as the shader)
  function heightAt(w, x, y, z) {
    const l = Math.hypot(x, y, z) || 1;
    const u = Math.atan2(z / l, x / l) / (Math.PI * 2) + 0.5, v = Math.acos(Math.max(-1, Math.min(1, y / l))) / Math.PI;
    let fx = u * HW - 0.5, fy = v * HH - 0.5;
    let i0 = Math.floor(fx), j0 = Math.floor(fy); const ax = fx - i0, ay = fy - j0;
    const i1 = (i0 + 1 + HW) % HW; i0 = (i0 + HW) % HW;
    const j1 = Math.min(HH - 1, Math.max(0, j0 + 1)); j0 = Math.min(HH - 1, Math.max(0, j0));
    const H = w.h;
    const a = H[j0 * HW + i0] + (H[j0 * HW + i1] - H[j0 * HW + i0]) * ax;
    const b = H[j1 * HW + i0] + (H[j1 * HW + i1] - H[j1 * HW + i0]) * ax;
    return a + (b - a) * ay;
  }
  // Gas giants have no ground: a crash or a brush only stirs the cloud bands (the height map bends the stripes, it
  // doesn't move the surface) and leaves a dark spot, and over a minute or so the clouds swirl back as they were.
  function relax(w, dt) {
    if (!w.h0 || w.settled) return;
    const kh = 1 - Math.pow(0.5, dt / 30), ks = Math.pow(0.5, dt / 25), kg = Math.pow(0.5, dt / 6);
    let most = 0;
    for (let t = 0; t < N; t++) {
      const d = (w.h0[t] - w.h[t]) * kh; w.h[t] += d;
      w.sc[t] *= ks; w.gl[t] *= kg;
      const m = Math.max(Math.abs(w.h0[t] - w.h[t]), w.sc[t], w.gl[t]); if (m > most) most = m;
    }
    if (most < 0.004) { w.h.set(w.h0); w.sc.fill(0); w.gl.fill(0); w.settled = true; }
    w.dirty = true; w.ver = (w.ver || 0) + 1;
  }
  function surfR(w, x, y, z) {
    if (w.look.gas) return 1; let h = heightAt(w, x, y, z); if (w.look.wl > -1 && h < w.look.wl) h = w.look.wl; return 1 + h; }
  function sdf(w, x, y, z) { return Math.hypot(x, y, z) - surfR(w, x, y, z); }
  function grad(w, x, y, z) {
    const e = 0.01;
    const gx = sdf(w, x + e, y, z) - sdf(w, x - e, y, z), gy = sdf(w, x, y + e, z) - sdf(w, x, y - e, z), gz = sdf(w, x, y, z + e) - sdf(w, x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  }

  // ---------------- WebGL ----------------
  const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
  const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uH;
uniform vec2 uRes;
uniform mat3 uRot;
uniform float uDist, uTan, uTime;
uniform vec3 uSun, uC0, uC1, uC2, uW, uRim;
uniform float uWL, uGlow, uBands, uSpots, uGlowL, uGas;
uniform vec3 uGC;
uniform vec4 uRip;     // xyz = where, w = strength
uniform float uRipT;
const float RB = 1.0 + ${(MAXH + 0.08).toFixed(2)};
vec4 tex(vec3 d) {
  vec2 uv = vec2(atan(d.z, d.x) * 0.1591549 + 0.5, acos(clamp(d.y, -1.0, 1.0)) * 0.3183099);
  return texture2D(uH, uv);
}
float hgt(vec4 t) { return (t.r - 0.5) * 0.64; }   // stored as h / 0.64 + 0.5
float rip(vec3 d) {
  float a = 1.0 - dot(d, uRip.xyz);
  return uRip.w * sin(a * 16.0 - uRipT * 13.0) * exp(-a * 2.2);
}
float surf(vec3 d) {
  float h = uGas > 0.5 ? 0.0 : hgt(tex(d));   // gas: no ground, the map only bends the cloud bands
  if (uWL > -1.0) h = max(h, uWL);
  return 1.0 + h + rip(d) + sin(uTime * 2.1 + d.y * 3.0) * 0.004;
}
float map(vec3 p) { float l = length(p); return (l - surf(p / l)) * 0.72; }
vec3 nrm(vec3 p) {
  const vec2 k = vec2(1.0, -1.0); const float e = 0.018;   // about one height-map texel: smooth, not faceted
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
vec3 sky(vec3 rd, vec3 ro) {
  vec3 c = mix(vec3(0.02, 0.01, 0.07), vec3(0.08, 0.04, 0.18), rd.y * 0.5 + 0.5);
  vec3 g = floor(rd * 220.0); float s = hash(g);
  if (s > 0.996) c += vec3(0.6 + 0.4 * fract(s * 91.0)) * (s - 0.996) * 200.0;
  float sd = max(dot(rd, uSun), 0.0);
  c += vec3(1.0, 0.8, 0.45) * (pow(sd, 400.0) * 3.0 + pow(sd, 18.0) * 0.25);
  float b = dot(ro, rd); float dm = sqrt(max(dot(ro, ro) - b * b, 0.0));
  if (b < 0.0 && dm > 1.0) c += uRim * exp(-(dm - 1.0) * 7.0) * 0.55;
  return c;
}
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  vec3 ro = uRot * vec3(0.0, 0.0, uDist);
  vec3 rd = uRot * normalize(vec3(uv * uTan * 2.0, -1.0));
  vec3 col = sky(rd, ro);
  float b = dot(ro, rd), c = dot(ro, ro) - RB * RB, disc = b * b - c;
  if (disc > 0.0) {
    float sq = sqrt(disc), t = -b - sq, tEnd = -b + sq;
    bool hit = false; vec3 p = ro;
    for (int i = 0; i < 44; i++) {
      p = ro + rd * t;
      float d = map(p);
      if (d < 0.0012 * t) { hit = true; break; }
      t += d;
      if (t > tEnd) break;
    }
    if (!hit && t < tEnd) hit = true;   // a grazing ray that ran out of steps is still on the planet
    if (hit) {
      vec3 n = nrm(p); vec3 d = normalize(p);
      vec4 tx = tex(d); float h = hgt(tx);
      bool water = uWL > -1.0 && h < uWL;
      float k = smoothstep(-0.09, 0.13, h);
      vec3 base = mix(uC0, uC1, smoothstep(0.0, 0.5, k));
      base = mix(base, uC2, smoothstep(0.6, 1.0, k));
      if (uBands > 0.5) {
        float band = sin(d.y * 15.0 + h * 60.0 + sin(d.x * 3.0 + d.z * 2.0) * 1.2) * 0.5 + 0.5;
        base = mix(uC0, uC1, band); base = mix(base, uC2, smoothstep(0.7, 1.0, sin(d.y * 7.0 + 1.3) * 0.5 + 0.5) * 0.7);
      }
      if (uSpots > 0.5) base = mix(base, uC2, smoothstep(0.2, 0.35, sin(d.x * 13.0 + 1.0) * sin(d.y * 13.0) * sin(d.z * 13.0 + 2.0)));
      if (water) { base = uW; n = normalize(n + 0.03 * vec3(sin(d.x * 40.0 + uTime * 2.0), 0.0, cos(d.z * 40.0 + uTime * 1.7))); }
      base *= 1.0 - tx.b * 0.55;
      float ndl = dot(n, uSun);
      float wrap = clamp((ndl + 0.25) / 1.25, 0.0, 1.0);
      vec3 hv = normalize(uSun - rd);
      float spec = pow(max(dot(n, hv), 0.0), water ? 90.0 : 26.0) * (water ? 1.1 : 0.45) * step(0.0, ndl);
      float fres = pow(clamp(1.0 + dot(n, rd), 0.0, 1.0), 2.5);
      col = base * (0.16 + 0.95 * wrap * wrap) + spec + uRim * fres * 0.35;
      col += mix(base, uRim, 0.5) * 0.06 * (1.0 - wrap);   // jelly glow from inside on the night side
      float pulse = 0.75 + 0.25 * sin(uTime * 3.0 + d.x * 9.0);
      col += vec3(1.0, 0.45, 0.1) * tx.a * pulse;
      col += uGC * (water ? uGlow * 0.9 : uGlowL * (1.0 - k) * 0.55) * pulse;
    }
  }
  gl_FragColor = vec4(pow(col, vec3(0.92)), 1.0);
}`;

  let gl = null, prog = null, tex = null, U = {}, canvas = null, ok = false, texData = null, texType = 0, texMode = 'byte';
  // half float -> 16 bits
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  function toHalf(v) {
    f32[0] = v; const x = u32[0]; const sign = (x >> 16) & 0x8000; let e = ((x >> 23) & 0xff) - 112; const m = x & 0x7fffff;
    if (e <= 0) return sign; if (e >= 31) return sign | 0x7c00; return sign | (e << 10) | (m >> 13);
  }
  function initGL(cv) {
    canvas = cv;
    try { gl = cv.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' }) || cv.getContext('experimental-webgl'); } catch (e) { gl = null; }
    if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null; } return s; };
    const v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, FS);
    if (!v || !f) return false;
    prog = gl.createProgram(); gl.attachShader(prog, v); gl.attachShader(prog, f); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); return false; }
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uH', 'uRes', 'uRot', 'uDist', 'uTan', 'uTime', 'uSun', 'uC0', 'uC1', 'uC2', 'uW', 'uRim', 'uWL', 'uGlow', 'uBands', 'uSpots', 'uGlowL', 'uGC', 'uGas', 'uRip', 'uRipT'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // smooth heights need more than 8 bits AND smooth filtering: float, else half float, else bytes
    const fl = gl.getExtension('OES_texture_float'), fll = gl.getExtension('OES_texture_float_linear');
    const hf = gl.getExtension('OES_texture_half_float'), hfl = gl.getExtension('OES_texture_half_float_linear');
    const tryMode = (mode, type, data) => { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, HW, HH, 0, gl.RGBA, type, data); if (gl.getError() === gl.NO_ERROR) { texMode = mode; texType = type; texData = data; return true; } return false; };
    while (gl.getError() !== gl.NO_ERROR) { /* clear */ }
    if (!(fl && fll && tryMode('float', gl.FLOAT, new Float32Array(N * 4))) && !(hf && hfl && tryMode('half', hf.HALF_FLOAT_OES, new Uint16Array(N * 4)))) tryMode('byte', gl.UNSIGNED_BYTE, new Uint8Array(N * 4));
    gl.uniform1i(U.uH, 0);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ok = false; });
    cv.addEventListener('webglcontextrestored', () => { ok = initGL(cv); if (J.body) J.body.world.dirty = true; });
    return true;
  }
  function upload(w) {
    const D = texData;
    for (let t = 0; t < N; t++) {
      const v = w.h[t] / 0.64 + 0.5, k = t * 4;
      if (texMode === 'float') { D[k] = v; D[k + 2] = w.sc[t]; D[k + 3] = w.gl[t]; }
      else if (texMode === 'half') { D[k] = toHalf(v); D[k + 2] = toHalf(w.sc[t]); D[k + 3] = toHalf(w.gl[t]); }
      else { D[k] = Math.round(v * 255); D[k + 2] = Math.round(w.sc[t] * 255); D[k + 3] = Math.round(w.gl[t] * 255); }
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, HW, HH, gl.RGBA, texType, D);
    w.dirty = false;
  }

  // ---------------- the view ----------------
  const J = {
    body: null, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], dist: 3.0, spinV: [0, 0], sun: [0.6, 0.4, 0.7],
    rip: [0, 1, 0], ripA: 0, ripT: 0, time: 0, things: [], meteors: [], bursts: [],
    q: 1, qStart: 1, frameT: [], fps: 60, lastGlowFade: 0,
  };

  // rotation helpers: R maps view space -> planet space
  function mul(a, b) { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; }
  function rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
  function rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
  function orth(m) {
    let x = [m[0], m[3], m[6]], y = [m[1], m[4], m[7]];
    const nx = Math.hypot(...x); x = x.map((v) => v / nx);
    const d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; y = y.map((v, i) => v - d * x[i]);
    const ny = Math.hypot(...y); y = y.map((v) => v / ny);
    const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
  }
  function spin(dx, dy) { J.R = orth(mul(mul(J.R, rotY(-dx)), rotX(-dy))); }
  function toView(p) { const R = J.R; return [R[0] * p[0] + R[3] * p[1] + R[6] * p[2], R[1] * p[0] + R[4] * p[1] + R[7] * p[2], R[2] * p[0] + R[5] * p[1] + R[8] * p[2]]; }
  function toObj(v) { const R = J.R; return [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]]; }
  let FW = 480, FH = 270;               // the 2D frame: 480 x 270 sideways, 270 x 480 upright
  function setFrame(w, h) { FW = w; FH = h; }
  // planet point -> screen frame, or null if behind the camera
  function project(p) {
    const v = toView(p); const z = J.dist - v[2];
    if (z <= 0.05) return null;
    const m = Math.min(FW, FH), k = m / (2 * TAN) / z;
    return { x: FW / 2 + v[0] * k, y: FH / 2 - v[1] * k, k, vz: v[2], v };
  }
  // screen -> the planet point under it (CPU march of the same SDF), or null
  function pick(sx, sy) {
    const w = J.body && J.body.world; if (!w) return null;
    const m = Math.min(FW, FH), ux = (sx - FW / 2) / m, uy = -(sy - FH / 2) / m;
    let rd = [ux * TAN * 2, uy * TAN * 2, -1]; const l = Math.hypot(...rd); rd = rd.map((v) => v / l);
    const ro = toObj([0, 0, J.dist]), r = toObj(rd);
    let t = J.dist - 1.4;
    for (let i = 0; i < 80; i++) {
      const p = [ro[0] + r[0] * t, ro[1] + r[1] * t, ro[2] + r[2] * t];
      const d = sdf(w, p[0], p[1], p[2]) * 0.7;
      if (d < 0.002) { const n = Math.hypot(...p); return [p[0] / n, p[1] / n, p[2] / n]; }
      t += d; if (t > J.dist + 1.5) break;
    }
    return null;
  }

  function open(body, sunAng, opts) {
    J.body = body;
    if (!body.world) buildWorld(body); else syncCraters(body);
    body.world.dirty = true;
    if (!body.things) body.things = [];
    J.things = body.things;
    J.meteors = []; J.bursts = []; J.ripA = 0;
    // the star's direction in the space view becomes the sunlight
    const a = sunAng == null ? -0.6 : sunAng;
    J.sun = [Math.cos(a) * 0.92, 0.38, Math.sin(a) * 0.92]; const sl = Math.hypot(...J.sun); J.sun = J.sun.map((v) => v / sl);
    // start looking at the sunny side, a little from above
    const look = (opts && opts.look) || [J.sun[0], 0.2, J.sun[2]];
    faceDir(look);
    J.dist = 3.0; J.spinV = [0, 0];
    if (!body.things.length && body.kind !== 'giant') {
      for (let i = 0; i < 3; i++) addThing('jelling', jitterDir(look, 0.5));
      for (let i = 0; i < 2; i++) addThing('rock', jitterDir(look, 0.7));
    }
  }
  function jitterDir(d, s) { const v = [d[0] + (Math.random() - 0.5) * s * 2, d[1] + (Math.random() - 0.5) * s * 2, d[2] + (Math.random() - 0.5) * s * 2]; const l = Math.hypot(...v); return v.map((x) => x / l); }
  // turn the planet so planet-direction d faces the camera
  function faceDir(d) {
    const l = Math.hypot(...d); const z = d.map((v) => v / l);
    let up = [0, 1, 0]; if (Math.abs(z[1]) > 0.95) up = [1, 0, 0];
    let x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]]; const xl = Math.hypot(...x); x = x.map((v) => v / xl);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    J.R = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
  }

  const PALS = [['#ff7ab8', '#ffd1e6'], ['#7af0c8', '#d4fff0'], ['#ffd34d', '#fff2b8'], ['#8fb0ff', '#dbe6ff'], ['#ff9a4d', '#ffd8b8'], ['#c08bff', '#ecdcff']];
  function addThing(type, d) {
    if (J.things.length >= 14) J.things.shift();
    const rad = type === 'rock' ? 0.035 + Math.random() * 0.02 : 0.045;
    const r = surfR(J.body.world, d[0], d[1], d[2]) + rad + 0.08;
    const th = { type, p: [d[0] * r, d[1] * r, d[2] * r], v: [0, 0, 0], rad, pal: PALS[Math.floor(Math.random() * PALS.length)], squash: 0, hop: 1 + Math.random() * 2, roll: 0, ground: false, blink: Math.random() * 4, seed: Math.random() };
    J.things.push(th);
    return th;
  }

  // gravity points down the SDF's gradient; things slide, roll and settle in craters
  function stepThings(dt) {
    const w = J.body.world;
    for (const th of J.things) {
      // "down" is the SDF gradient (straight into the ground) blended with a pull to the centre,
      // so on a slope there's a sideways part too and things roll downhill into craters
      const g = grad(w, th.p[0], th.p[1], th.p[2]);
      const pl = Math.hypot(th.p[0], th.p[1], th.p[2]) || 1, gs = 2.2;
      th.v[0] -= (g[0] * 0.45 + th.p[0] / pl * 0.55) * gs * dt; th.v[1] -= (g[1] * 0.45 + th.p[1] / pl * 0.55) * gs * dt; th.v[2] -= (g[2] * 0.45 + th.p[2] / pl * 0.55) * gs * dt;
      // jellings wander and hop
      if (th.type === 'jelling' && th.ground) {
        th.hop -= dt;
        if (th.hop <= 0) {
          th.hop = 1.2 + Math.random() * 2.5;
          const tj = jitterDir(g, 0.6);
          const s = 0.55 + Math.random() * 0.35;
          th.v[0] += (g[0] * 1.2 + (tj[0] - g[0]) * 0.8) * s; th.v[1] += (g[1] * 1.2 + (tj[1] - g[1]) * 0.8) * s; th.v[2] += (g[2] * 1.2 + (tj[2] - g[2]) * 0.8) * s;
          th.squash = -0.35;
        }
      }
      th.p[0] += th.v[0] * dt; th.p[1] += th.v[1] * dt; th.p[2] += th.v[2] * dt;
      const s = sdf(w, th.p[0], th.p[1], th.p[2]) - th.rad;
      th.ground = false;
      if (s < 0.004) {
        const n = grad(w, th.p[0], th.p[1], th.p[2]);
        if (s < 0) { th.p[0] -= n[0] * s; th.p[1] -= n[1] * s; th.p[2] -= n[2] * s; }
        const vn = th.v[0] * n[0] + th.v[1] * n[1] + th.v[2] * n[2];
        if (vn < 0) {
          const bounce = th.type === 'jelling' ? 0.35 : 0.2;
          th.v[0] -= n[0] * vn * (1 + bounce); th.v[1] -= n[1] * vn * (1 + bounce); th.v[2] -= n[2] * vn * (1 + bounce);
          if (vn < -0.4 && th.type === 'jelling') th.squash = Math.min(0.5, -vn * 0.4);
        }
        const fr = Math.pow(th.type === 'rock' ? 0.55 : 0.08, dt);
        th.v[0] *= fr; th.v[1] *= fr; th.v[2] *= fr;
        th.ground = true;
      }
      const sp = Math.hypot(...th.v);
      th.roll += sp * dt / th.rad;
      th.squash *= Math.pow(0.02, dt);
      th.blink -= dt; if (th.blink < -0.12) th.blink = 2 + Math.random() * 4;
      // never lose anything to space
      const l = Math.hypot(...th.p); if (l > 2.4) { th.p = th.p.map((v) => v / l * 1.3); th.v = [0, 0, 0]; }
    }
  }

  // something lands at direction d: crater, jelly ripple, everyone jumps
  function impact(d, size, fromSpace) {
    const w = J.body.world;
    applyOp(w, { t: 'crater', d, size, depth: 1, scorch: 1, glow: size > 0.2 ? 1 : 0.6 });
    J.rip = d; J.ripA = Math.min(0.09, 0.03 + size * 0.2); J.ripT = 0;
    for (const th of J.things) {
      const n = grad(w, th.p[0], th.p[1], th.p[2]);
      const k = 0.6 + Math.random() * 0.8;
      th.v[0] += n[0] * k; th.v[1] += n[1] * k; th.v[2] += n[2] * k; th.squash = -0.4;
    }
    J.bursts.push({ d, t: 0, size });
    if (!fromSpace && J.body) { J.body.edits = J.body.edits || []; J.body.edits.push({ t: 'crater', d, size, depth: 1, scorch: 1, glow: size > 0.2 ? 1 : 0.6 }); }
  }
  function poke(d) {
    J.rip = d; J.ripA = 0.07; J.ripT = 0;
    for (const th of J.things) {
      const c = th.p[0] * d[0] + th.p[1] * d[1] + th.p[2] * d[2];
      const n = grad(J.body.world, th.p[0], th.p[1], th.p[2]);
      const k = 0.4 + Math.max(0, c) * 1.2;
      th.v[0] += n[0] * k; th.v[1] += n[1] * k; th.v[2] += n[2] * k; th.squash = -0.3;
    }
  }
  function brush(type, d, amt) {
    const op = { t: type, d, size: 0.2, amt };
    applyOp(J.body.world, op);
    J.body.edits = J.body.edits || [];
    // merge brush dabs so the list stays short (they're baked into the height map anyway)
    const last = J.body.edits[J.body.edits.length - 1];
    if (last && last.t === type && last.d[0] * d[0] + last.d[1] * d[1] + last.d[2] * d[2] > 0.9995) last.amt += amt;
    else J.body.edits.push(op);
    if (J.body.edits.length > 400) J.body.edits.splice(0, 100);   // very long sessions: oldest dabs only live in the map
  }
  function dropMeteor(d) { J.meteors.push({ d, t: 0, dur: 0.7 }); }

  // ---- drawing ----
  function setQuality(i) { J.q = Math.max(0, Math.min(QUALITY.length - 1, i)); resize(); }
  function resize() {
    if (!canvas) return;
    const cw = canvas.clientWidth || 480, ch = canvas.clientHeight || 270;
    const f = QUALITY[J.q];
    let w = Math.round(cw * f), h = Math.round(ch * f);
    const big = Math.max(w, h); if (big > 760) { w = Math.round(w * 760 / big); h = Math.round(h * 760 / big); }
    w = Math.max(54, w); h = Math.max(54, h);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  function render() {
    if (!ok || !J.body) return;
    const w = J.body.world;
    if (w.dirty) upload(w);
    resize();
    gl.viewport(0, 0, canvas.width, canvas.height);
    const R = J.R;
    gl.uniformMatrix3fv(U.uRot, false, [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uDist, J.dist); gl.uniform1f(U.uTan, TAN); gl.uniform1f(U.uTime, J.time);
    gl.uniform3fv(U.uSun, J.sun);
    const L = w.look;
    gl.uniform3fv(U.uC0, hex(L.c0)); gl.uniform3fv(U.uC1, hex(L.c1)); gl.uniform3fv(U.uC2, hex(L.c2));
    gl.uniform3fv(U.uW, hex(L.w || '#3070ff')); gl.uniform3fv(U.uRim, hex(L.rim));
    gl.uniform1f(U.uWL, L.wl); gl.uniform1f(U.uGlow, L.glow || 0); gl.uniform1f(U.uBands, L.bands || 0);
    gl.uniform1f(U.uGas, L.gas || 0); gl.uniform1f(U.uSpots, L.spots || 0); gl.uniform1f(U.uGlowL, L.glowL || 0); gl.uniform3fv(U.uGC, hex(L.wl > -1 ? (L.w || '#3070ff') : L.c1));
    gl.uniform4f(U.uRip, J.rip[0], J.rip[1], J.rip[2], J.ripA); gl.uniform1f(U.uRipT, J.ripT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function update(dt, frameMs) {
    if (!J.body) return;
    J.time += dt;
    // auto quality: slow frames -> a smaller picture (stretched up)
    if (frameMs) {
      J.frameT.push(frameMs); if (J.frameT.length > 45) J.frameT.shift();
      if (J.frameT.length === 45) {
        const avg = J.frameT.reduce((a, b) => a + b, 0) / 45;
        J.fps = 1000 / avg;
        if (avg > 26 && J.q < QUALITY.length - 1) { setQuality(J.q + 1); J.frameT = []; }
        else if (avg < 14 && J.q > J.qStart) { setQuality(J.q - 1); J.frameT = []; }
      }
    }
    // spin with a little glide after letting go
    if (Math.abs(J.spinV[0]) + Math.abs(J.spinV[1]) > 1e-4) { spin(J.spinV[0] * dt, J.spinV[1] * dt); J.spinV[0] *= Math.pow(0.08, dt); J.spinV[1] *= Math.pow(0.08, dt); }
    J.ripT += dt; J.ripA *= Math.pow(0.25, dt);
    // fresh crater lava cools down
    J.lastGlowFade += dt;
    if (J.lastGlowFade > 0.5) {
      J.lastGlowFade = 0; const gl2 = J.body.world.gl; let any = false;
      for (let t = 0; t < N; t++) if (gl2[t] > 0) { gl2[t] = Math.max(0, gl2[t] - 0.025); any = true; }
      if (any) J.body.world.dirty = true;
    }
    for (const m of J.meteors) { m.t += dt; if (m.t >= m.dur && !m.done) { m.done = true; impact(m.d, 0.14 + Math.random() * 0.1); if (J.onImpact) J.onImpact(m.d); } }
    J.meteors = J.meteors.filter((m) => !m.done);
    for (const b of J.bursts) b.t += dt;
    J.bursts = J.bursts.filter((b) => b.t < 0.9);
    const sub = Math.ceil(dt / 0.01);
    for (let i = 0; i < sub; i++) stepThings(dt / sub);
  }

  // creatures, rocks, meteors and dust drawn over the shader picture
  function drawOver(ctx) {
    if (!J.body) return;
    const list = [];
    for (const th of J.things) {
      const pr = project(th.p); if (!pr) continue;
      const pv = pr.v, nv = [pv[0], pv[1], pv[2]]; const l = Math.hypot(...nv);
      const toCam = [-pv[0], -pv[1], J.dist - pv[2]]; const tl = Math.hypot(...toCam);
      const facing = (nv[0] * toCam[0] + nv[1] * toCam[1] + nv[2] * toCam[2]) / (l * tl);
      if (facing < 0.08) continue;
      list.push({ th, pr, facing, z: pr.vz });
    }
    list.sort((a, b) => a.z - b.z);
    for (const it of list) {
      const { th, pr, facing } = it;
      const s = th.rad * pr.k;
      const up = (() => { const c = project([th.p[0] * 1.1, th.p[1] * 1.1, th.p[2] * 1.1]); return c ? Math.atan2(c.y - pr.y, c.x - pr.x) + Math.PI / 2 : 0; })();
      ctx.save(); ctx.translate(pr.x, pr.y); ctx.rotate(up);
      const edge = Math.min(1, facing * 3);
      ctx.globalAlpha = edge;
      // shadow
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(0, s * 0.85, s * 1.05, s * 0.32, 0, 0, Math.PI * 2); ctx.fill();
      if (th.type === 'rock') {
        ctx.rotate(th.roll);
        ctx.fillStyle = '#8b7d70'; ctx.strokeStyle = '#4a4038'; ctx.lineWidth = Math.max(0.6, s * 0.12);
        ctx.beginPath();
        for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, rr = s * (0.82 + 0.22 * Math.sin(i * 2.7 + th.seed * 9)); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.arc(-s * 0.3, -s * 0.3, s * 0.25, 0, Math.PI * 2); ctx.fill();
      } else {
        const sq = th.squash;
        const sx = s * (1 + sq * 0.6), sy = s * (1 - sq);
        const g = ctx.createRadialGradient(-sx * 0.3, -sy * 0.4, s * 0.1, 0, 0, s * 1.2);
        g.addColorStop(0, th.pal[1]); g.addColorStop(1, th.pal[0]);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(0, -sy * 0.15 + s * 0.15, sx, sy, 0, 0, Math.PI * 2); ctx.fill();
        // eyes (looking the way they're going)
        const vv = toView(th.v); const lookX = Math.max(-1, Math.min(1, vv[0] * 3)) * s * 0.12;
        const eyeH = th.blink < 0 ? s * 0.04 : s * 0.22;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.ellipse(-s * 0.32 + lookX, -s * 0.1, s * 0.2, Math.max(s * 0.04, eyeH), 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(s * 0.32 + lookX, -s * 0.1, s * 0.2, Math.max(s * 0.04, eyeH), 0, 0, Math.PI * 2); ctx.fill();
        if (th.blink >= 0) {
          ctx.fillStyle = '#1a1030';
          ctx.beginPath(); ctx.arc(-s * 0.29 + lookX * 1.4, -s * 0.06, s * 0.1, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(s * 0.35 + lookX * 1.4, -s * 0.06, s * 0.1, 0, Math.PI * 2); ctx.fill();
        }
        ctx.strokeStyle = '#1a1030'; ctx.lineWidth = Math.max(0.5, s * 0.08);
        ctx.beginPath(); ctx.arc(lookX, s * 0.2, s * 0.18, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-sx * 0.45, -sy * 0.55, s * 0.18, s * 0.1, -0.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // meteors falling in
    for (const m of J.meteors) {
      const f = m.t / m.dur, h = 1 + (1 - f) * 1.6;
      const a = project([m.d[0] * h, m.d[1] * h, m.d[2] * h]), b = project([m.d[0] * (h + 0.35), m.d[1] * (h + 0.35), m.d[2] * (h + 0.35)]);
      if (!a || !b) continue;
      const g = ctx.createLinearGradient(b.x, b.y, a.x, a.y); g.addColorStop(0, 'rgba(255,160,60,0)'); g.addColorStop(1, 'rgba(255,240,180,1)');
      ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke();
      ctx.fillStyle = '#fff4c8'; ctx.beginPath(); ctx.arc(a.x, a.y, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    // impact flashes
    for (const b of J.bursts) {
      const p = project([b.d[0] * 1.02, b.d[1] * 1.02, b.d[2] * 1.02]); if (!p || p.vz < 0) continue;
      const f = b.t / 0.9;
      ctx.globalAlpha = 1 - f;
      ctx.fillStyle = '#fff3c0'; ctx.beginPath(); ctx.arc(p.x, p.y, (8 + 60 * b.size) * (0.4 + f), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, (14 + 120 * b.size) * f, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function init(cv, startQuality) {
    ok = initGL(cv);
    J.qStart = J.q = startQuality || 0;
    return ok;
  }

  global.JellyWorld = {
    setFrame,
    init, open, update, render, drawOver, pick, project, spin, poke, brush, impact, dropMeteor, addThing,
    buildWorld, syncCraters, craterDir, setQuality, heightAt, relax, LOOKS, LAND, SEA, lookFor, repaint,
    get ok() { return ok; }, get state() { return J; }, get texMode() { return texMode; }, QUALITY,
    set onImpact(f) { J.onImpact = f; },
    zoom(f) { J.dist = Math.max(2.1, Math.min(4.6, J.dist * f)); },
    fling(vx, vy) { J.spinV = [vx, vy]; },
    close() { J.body = null; },
  };
})(window);
