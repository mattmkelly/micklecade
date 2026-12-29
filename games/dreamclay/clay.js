// DreamClay engine: draws squishy clay made of signed distance fields with a WebGL raymarcher,
// and answers "what did my finger touch?" with the same distance functions on the CPU.
// window.DreamClayEngine. No three.js -- one fragment shader does everything.
//
// A render list is an array of shapes in world space:
//   { t: 'ball'|'block'|'noodle'|'donut'|'can'|'cone', p:[x,y,z], s:[x,y,z], q:[x,y,z,w] (rotation),
//     col:[r,g,b] (sRGB 0..1), k: melt (smooth-blend radius), carve: bool, round: 0..1, sel: bool }
// Shapes are combined in order with a smooth union (or a smooth subtraction for carve), so clay
// melts into the clay before it and a carve scoops out everything before it.
(function () {
  'use strict';

  const TYPES = { ball: 0, block: 1, noodle: 2, donut: 3, can: 4, cone: 5 };
  const STRIDE = 20; // 5 vec4 per shape

  // ---------------------------------------------------------------- small vector helpers
  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  };
  const Q = {
    id: () => [0, 0, 0, 1],
    mul: (a, b) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ],
    conj: (q) => [-q[0], -q[1], -q[2], q[3]],
    axis: (ax, ang) => { const n = V.norm(ax), s = Math.sin(ang / 2); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(ang / 2)]; },
    rot: (q, v) => { // rotate v by q
      const t = V.mul(V.cross(q, v), 2);
      return V.add(V.add(v, V.mul(t, q[3])), V.cross(q, t));
    },
    norm: (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; },
    euler: (dx, dy, dz) => { // degrees, X first then Y then Z
      const r = Math.PI / 180;
      return Q.mul(Q.axis([0, 0, 1], (dz || 0) * r), Q.mul(Q.axis([0, 1, 0], (dy || 0) * r), Q.axis([1, 0, 0], (dx || 0) * r)));
    },
    fromBasis: (X, Y, Z) => { // columns X,Y,Z of a rotation matrix
      const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2];
      const tr = m00 + m11 + m22; let q;
      if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
      else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
      else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
      else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
      return Q.norm(q);
    },
    fromTo: (a, b) => { // shortest rotation taking unit a to unit b
      const d = V.dot(a, b);
      if (d > 0.99999) return Q.id();
      if (d < -0.99999) { let ax = V.cross([1, 0, 0], a); if (V.len(ax) < 0.01) ax = V.cross([0, 1, 0], a); return Q.axis(ax, Math.PI); }
      const c = V.cross(a, b); return Q.norm([c[0], c[1], c[2], 1 + d]);
    }
  };

  // MIRROR: copies of a shape across the X (sides), Y (up and down) and Z (front and back) planes of a frame { o, q }.
  // A group's mirror is a string of axes such as 'x' or 'xz' (older saves: true means 'x').
  // A "side" is the list of planes one copy is flipped across; [] is the shape itself. The 3D gallery uses this too.
  const M = {
    axes: (m) => m === true ? 'x' : m || '',
    // the copies a group with this mirror gets, given its middle. Clay that sits on a plane isn't doubled across it
    sides: (m, F, pivot) => {
      const l = Q.rot(Q.conj(F.q), V.sub(pivot, F.o)); let out = [[]];
      M.axes(m).split('').forEach((c) => { const a = 'xyz'.indexOf(c); if (Math.abs(l[a]) > 0.05) out = out.concat(out.map((s) => s.concat(a))); });
      return out;
    },
    dir: (F, d, side) => { const l = Q.rot(Q.conj(F.q), d); side.forEach((a) => { l[a] = -l[a]; }); return Q.rot(F.q, l); },
    pt: (F, p, side) => V.add(F.o, M.dir(F, V.sub(p, F.o), side)),
    // A flip isn't a turn, so the shape is also flipped in its own X, which no shape can show; the two together are a turn
    quat: (F, q, side) => {
      let l = Q.mul(Q.conj(F.q), q);
      side.forEach((a) => {
        l = a === 0 ? [l[0], -l[1], -l[2], l[3]] : a === 1 ? Q.mul([-l[0], l[1], -l[2], l[3]], [0, 0, 1, 0]) : Q.mul([-l[0], -l[1], l[2], l[3]], [0, 1, 0, 0]);
      });
      return Q.norm(Q.mul(F.q, l));
    }
  };

  function boundOf(t, s) {
    switch (t) {
      case 'ball': return Math.max(s[0], s[1], s[2]);
      case 'block': return Math.hypot(s[0], s[1], s[2]);
      case 'noodle': return s[1] + s[0];
      case 'donut': return s[0] + s[1];
      case 'can': return Math.hypot(s[0], s[1]);
      case 'cone': return Math.hypot(Math.max(s[0], s[2]), s[1]);
    }
    return Math.max(s[0], s[1], s[2]) * 1.8;
  }
  const lin = (c) => Math.pow(Math.max(0, c), 2.2);

  // ---------------------------------------------------------------- the shader
  const VS = 'attribute vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }';
  const BLIT_FS = 'precision mediump float; uniform sampler2D uT; uniform vec2 uRes; void main(){ gl_FragColor = texture2D(uT, gl_FragCoord.xy / uRes); }';

  function sceneFS(maxS) {
    return `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define MAXS ${maxS}
uniform vec2 uRes;
uniform vec3 uCamPos, uCamR, uCamU, uCamF, uLight;
uniform float uFocal;
uniform vec4 uS[MAXS * 5];
uniform int uN;
uniform vec4 uBound;
uniform float uFloor, uTime, uJig, uEps, uPulse, uThumb, uScene;
uniform int uLook, uSteps, uShSteps, uAoSteps;
uniform vec3 uBg1, uBg2, uPlate;

vec3 qrot(vec4 q, vec3 v){ vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
float sdCone(vec3 p, float h, float r1, float r2){
  vec2 q = vec2(length(p.xz), p.y);
  vec2 k1 = vec2(r2, h); vec2 k2 = vec2(r2 - r1, 2.0 * h);
  vec2 ca = vec2(q.x - min(q.x, (q.y < 0.0) ? r1 : r2), abs(q.y) - h);
  vec2 cb = q - k1 + k2 * clamp(dot(k1 - q, k2) / dot(k2, k2), 0.0, 1.0);
  float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}
float prim(float t, vec3 p, vec3 s, float rd){
  if (t < 0.5) { float k0 = length(p / s); float k1 = length(p / (s * s)); return k0 * (k0 - 1.0) / max(k1, 1e-4); }
  if (t < 1.5) { float r = rd * min(s.x, min(s.y, s.z)); vec3 q = abs(p) - s + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
  if (t < 2.5) { p.y -= clamp(p.y, -s.y, s.y); return length(p) - s.x; }
  if (t < 3.5) { vec2 q = vec2(length(p.xz) - s.x, p.y); return length(q) - s.y; }
  if (t < 4.5) { float r = rd * min(s.x, s.y) * 0.9; vec2 d = vec2(length(p.xz) - s.x + r, abs(p.y) - s.y + r); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - r; }
  return sdCone(p, s.y, s.x, s.z) - 0.006;
}
vec3 jig(vec3 p){ return p + uJig * 0.035 * sin(p.yzx * 5.0 + uTime * vec3(3.1, 2.7, 3.6)); }

float mapD(vec3 p){
  p = jig(p);
  float d = 1e5;
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 A = uS[i * 5]; vec4 B = uS[i * 5 + 1]; vec4 D = uS[i * 5 + 3]; vec4 E = uS[i * 5 + 4];
    vec3 rel = p - A.xyz;
    float lb = length(rel) - E.x;
    float k = B.w;
    if (D.w < 0.5) { if (lb > d + k) continue; }
    else { if (lb > k - d) continue; }
    float di = prim(A.w, qrot(uS[i * 5 + 2], rel), B.xyz, E.y);
    if (D.w < 0.5) { float h = clamp(0.5 + 0.5 * (di - d) / k, 0.0, 1.0); d = mix(di, d, h) - k * h * (1.0 - h); }
    else { float h = clamp(0.5 - 0.5 * (d + di) / k, 0.0, 1.0); d = mix(d, -di, h) + k * h * (1.0 - h); }
  }
  return d;
}
// same as mapD, but also blends the colour and the "selected" glow
float mapC(vec3 p, out vec3 col, out float sel){
  p = jig(p);
  float d = 1e5; col = vec3(1.0); sel = 0.0;
  for (int i = 0; i < MAXS; i++) {
    if (i >= uN) break;
    vec4 A = uS[i * 5]; vec4 B = uS[i * 5 + 1]; vec4 D = uS[i * 5 + 3]; vec4 E = uS[i * 5 + 4];
    vec3 rel = p - A.xyz;
    float lb = length(rel) - E.x;
    float k = B.w;
    if (D.w < 0.5) { if (lb > d + k) continue; }
    else { if (lb > k - d) continue; }
    float di = prim(A.w, qrot(uS[i * 5 + 2], rel), B.xyz, E.y);
    if (D.w < 0.5) { float h = clamp(0.5 + 0.5 * (di - d) / k, 0.0, 1.0); d = mix(di, d, h) - k * h * (1.0 - h); col = mix(D.rgb, col, h); sel = mix(E.z, sel, h); }
    else { float h = clamp(0.5 - 0.5 * (d + di) / k, 0.0, 1.0); d = mix(d, -di, h) + k * h * (1.0 - h); col = mix(col, D.rgb, h); sel = mix(sel, E.z, h); }
  }
  return d;
}
vec3 calcN(vec3 p){
  vec3 n = vec3(0.0);
  for (int i = 0; i < 4; i++) {   // a loop, so the compiler keeps one copy of mapD
    vec3 e = 0.5773 * (2.0 * vec3(float(((i + 3) / 2) - 2 * ((i + 3) / 4)), float((i / 2) - 2 * (i / 4)), float(i - 2 * (i / 2))) - 1.0);
    n += e * mapD(p + 0.0015 * e);
  }
  return normalize(n);
}
vec2 sph(vec3 ro, vec3 rd, vec4 s){
  vec3 oc = ro - s.xyz; float b = dot(oc, rd); float c = dot(oc, oc) - s.w * s.w; float h = b * b - c;
  if (h < 0.0) return vec2(-1.0); h = sqrt(h); return vec2(-b - h, -b + h);
}
float hash3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
vec3 env(vec3 d){
  vec3 c = mix(uBg2 * 0.55, uBg1 * 1.05 + 0.08, smoothstep(-0.35, 0.75, d.y));
  c += vec3(1.25) * pow(max(dot(d, normalize(vec3(-0.6, 0.55, 0.55))), 0.0), 36.0);
  c += vec3(1.6) * pow(max(dot(d, uLight), 0.0), 70.0);
  return c;
}
// ALIVE's own world: a sunny meadow with rolling hills and slow clouds
float hillH(vec3 rd){
  float a = atan(rd.z, rd.x);
  return 0.035 + 0.03 * sin(a * 3.0 + 0.6) + 0.018 * sin(a * 7.0 + 2.1) + 0.008 * sin(a * 17.0);
}
vec3 meadowSky(vec3 rd){
  float y = rd.y;
  vec3 c = mix(vec3(0.62, 0.8, 0.95), vec3(0.16, 0.42, 0.85), smoothstep(0.0, 0.55, y));
  c += vec3(1.0, 0.85, 0.6) * pow(max(dot(rd, normalize(vec3(-0.5, 0.45, -0.6))), 0.0), 220.0) * 3.0;
  c += vec3(1.0, 0.8, 0.55) * pow(max(dot(rd, normalize(vec3(-0.5, 0.45, -0.6))), 0.0), 8.0) * 0.18;
  if (y > 0.02) {
    vec2 q = rd.xz / (y + 0.15) * 1.3 + vec2(uTime * 0.03, 0.0);
    float cl = sin(q.x * 1.7 + sin(q.y * 1.3)) * sin(q.y * 2.1 + q.x * 0.6) + 0.5 * sin(q.x * 3.9 - q.y * 2.7);
    c = mix(c, vec3(0.98), smoothstep(0.55, 1.1, cl) * smoothstep(0.02, 0.2, y) * 0.85);
  }
  float h = hillH(rd);
  if (y < h + 0.035) {
    float far = smoothstep(h + 0.035, h + 0.03, y);
    c = mix(c, mix(vec3(0.5, 0.68, 0.72), c, 0.35), far);
  }
  if (y < h) c = mix(vec3(0.36, 0.6, 0.32), vec3(0.55, 0.72, 0.62), smoothstep(-0.05, h, y) * 0.6);
  return c;
}
vec3 backdrop(vec2 uv, vec3 rd){
  if (uScene > 0.5) return meadowSky(rd);
  float g = clamp(rd.y * 0.9 + 0.5, 0.0, 1.0);
  vec3 c = mix(uBg2, uBg1, g);
  return c * (1.0 - 0.16 * dot(uv * 0.55, uv * 0.55));
}

void main(){
  vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / uRes.y;
  vec3 rd = normalize(uCamF * uFocal + uCamR * uv.x + uCamU * uv.y);
  vec3 ro = uCamPos;
  vec3 bg = backdrop(uv, rd);
  vec3 col = bg;
  float alpha = 1.0;

  float tObj = 1e9;
  if (uN > 0) {
    vec2 tb = sph(ro, rd, uBound);
    if (tb.y > 0.0) {
      float t = max(tb.x, 0.0);
      for (int i = 0; i < 128; i++) {
        if (i >= uSteps) break;
        float d = mapD(ro + rd * t);
        if (d < uEps * t) { tObj = t; break; }
        t += d * 0.85;
        if (t > tb.y) break;
      }
    }
  }
  float tF = (rd.y < 0.0 && uThumb < 0.5) ? (uFloor - ro.y) / rd.y : 1e9;
  if (uScene > 0.5 && tF < 1e8 && length((ro + rd * tF).xz) > 40.0) tF = 1e9;   // past the grass: the hills
  int kind = 0;
  vec3 P = vec3(0.0); vec3 N = vec3(0.0, 1.0, 0.0);
  if (tObj < 1e8 && tObj < tF) { kind = 1; P = ro + rd * tObj; N = calcN(P); }
  else if (tF < 1e8) { kind = 2; P = ro + rd * tF; }

  if (kind == 0) { if (uThumb > 0.5) alpha = 0.0; }
  else {
    // soft shadow toward the light (one call site for both clay and floor)
    float sh = 1.0;
    if (uShSteps > 0 && uN > 0) {
      vec3 so = P + N * 0.02;
      vec2 tb = sph(so, uLight, uBound);
      if (tb.y > 0.0) {
        float t = max(tb.x, 0.02);
        for (int i = 0; i < 40; i++) {
          if (i >= uShSteps) break;
          float h = mapD(so + uLight * t);
          sh = min(sh, 9.0 * h / t);
          t += clamp(h, 0.03, 0.35);
          if (sh < 0.01 || t > tb.y) break;
        }
        sh = clamp(sh, 0.0, 1.0);
      }
    }
    if (kind == 2) {
      // the floor: a soft round clay board that fades into the backdrop
      float r = length(P.xz);
      vec3 fc = mix(uBg2 * 0.92, uPlate, smoothstep(3.05, 2.95, r));
      fc *= 1.0 - 0.18 * smoothstep(2.75, 3.0, r) * smoothstep(3.1, 3.0, r);
      if (uScene > 0.5) {
        vec2 g = P.xz;
        float patchy = sin(g.x * 0.9 + sin(g.y * 0.7) * 1.5) * sin(g.y * 1.1 - g.x * 0.4);
        fc = mix(vec3(0.24, 0.52, 0.2), vec3(0.42, 0.7, 0.28), 0.5 + 0.5 * patchy);
        vec2 cell = floor(g * 1.6), f = fract(g * 1.6) - 0.5;
        float hsh = fract(sin(dot(cell, vec2(41.3, 289.1))) * 43758.5);
        if (hsh > 0.86 && length(f - (hsh - 0.93) * 3.0) < 0.07) fc = hsh > 0.93 ? vec3(1.0, 0.95, 0.4) : vec3(1.0, 0.98, 0.98);
      }
      float occ = 1.0;
      if (uN > 0 && length(P - uBound.xyz) < uBound.w * 1.6 + 0.5) occ = 0.45 + 0.55 * smoothstep(0.0, 0.9, mapD(P + vec3(0.0, 0.25, 0.0)));
      fc *= occ * (0.5 + 0.5 * sh);
      float fog = uScene > 0.5 ? smoothstep(12.0, 40.0, length(P - ro)) : smoothstep(4.0, 15.0, length(P - ro) * 0.6 + r * 0.5);
      col = mix(fc, bg, fog);
    } else {
      vec3 alb; float sel;
      mapC(P, alb, sel);
      vec3 n = N;
      vec3 v = -rd;
      if (uLook == 0) n = normalize(n + 0.018 * sin(P * 31.0 + sin(P.yzx * 17.0) * 1.5) + 0.012 * sin(P.zxy * 53.0));
      float ao = 1.0;
      if (uAoSteps > 0) {
        float o = 0.0, s = 1.0;
        for (int i = 0; i < 5; i++) {
          if (i >= uAoSteps) break;
          float h = 0.025 + 0.11 * float(i);
          o += (h - mapD(P + n * h)) * s; s *= 0.72;
        }
        ao = clamp(1.0 - 2.2 * o, 0.0, 1.0);
      }
      float ndl = dot(n, uLight);
      float ndv = max(dot(n, v), 0.0);
      vec3 H = normalize(uLight + v);
      float ndh = max(dot(n, H), 0.0);
      float fre = pow(1.0 - ndv, 5.0);
      vec3 R = reflect(rd, n);
      vec3 amb = mix(uBg2 * 0.6, uBg1 * 0.9 + 0.12, 0.5 + 0.5 * n.y);
      float dif = max(ndl, 0.0) * sh;
      if (uLook == 0) {          // CLAY: soft, matte, a little sheen
        float wrap = pow(clamp(ndl * 0.6 + 0.4, 0.0, 1.0), 1.4) * mix(0.35, 1.0, sh);
        col = alb * (amb * 0.45 * ao + wrap * 1.05) + vec3(0.07) * pow(ndh, 14.0) * sh;
      } else if (uLook == 1 || uLook == 4) {   // TOY plastic (and GLITTER)
        col = alb * (amb * 0.4 * ao + dif * 0.95) + vec3(1.0) * pow(ndh, 90.0) * 0.9 * sh + env(R) * mix(0.03, 0.9, fre) * 0.4 * ao;
        if (uLook == 4) {
          vec3 cell = floor(P * 46.0);
          float h = hash3(cell);
          vec3 jn = normalize(n + (vec3(hash3(cell + 1.3), hash3(cell + 2.7), hash3(cell + 4.1)) - 0.5) * 1.2);
          float sp = step(0.82, h) * pow(max(dot(reflect(rd, jn), uLight), 0.0), 24.0) * (0.55 + 0.45 * sin(uTime * 5.0 + h * 60.0));
          col += (vec3(1.0) + alb) * sp * 1.6 * sh;
          col += alb * 0.08;
        }
      } else if (uLook == 2) {   // JELLY: light glows through the thin parts
        float inside = -mapD(P - n * 0.28);
        float thick = clamp(inside / 0.28, 0.0, 1.0);
        vec3 deep = alb * alb * 0.8;
        vec3 body = mix(alb * 1.25 + 0.05, deep, thick * 0.85);
        float back = pow(clamp(dot(rd, uLight) * 0.5 + 0.5, 0.0, 1.0), 2.0);
        col = body * (0.55 + 0.45 * max(ndl, 0.0) * mix(0.6, 1.0, sh)) + alb * back * (1.0 - thick) * 0.6;
        col += vec3(1.0) * pow(ndh, 120.0) * 1.2 * sh + env(R) * mix(0.05, 1.0, fre) * 0.45;
      } else if (uLook == 3) {   // METAL
        vec3 e = env(R);
        col = alb * e * (0.75 + 0.35 * ao) + alb * dif * 0.2 + vec3(1.0) * pow(ndh, 140.0) * 1.4 * sh;
        col *= mix(0.6, 1.0, ao);
      } else {                   // GLOW: neon light-up clay
        col = alb * (0.12 + 0.18 * max(ndl, 0.0)) + alb * pow(1.0 - ndv, 2.2) * 2.4 + alb * 0.35 * pow(ndv, 6.0);
      }
      if (uLook != 5) col *= mix(1.0, ao, 0.35);
      col = mix(col, vec3(1.0, 0.86, 0.35), clamp(sel, 0.0, 1.0) * (0.3 + 0.2 * uPulse) * (0.35 + 0.65 * pow(1.0 - ndv, 1.5)));
      // a hint of fog so the clay sits in the same air as the floor
      col = mix(col, bg, smoothstep(10.0, 22.0, tObj) * 0.6);
    }
  }
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(col * alpha, alpha);
}`;
  }

  // ---------------------------------------------------------------- engine state
  const E = { ok: false, maxShapes: 0, err: '', webgl2: false };
  let gl = null, cv = null, progScene = null, progBlit = null, U = {}, UB = {}, quad = null;
  let fbLo = null, fbHi = null, fbTmp = null;
  let still = { rows: 0, band: 48, active: false };
  E.V = V; E.Q = Q; E.mirror = M; E.TYPES = TYPES; E.boundOf = boundOf;
  E.quality = 1;          // 0 low (no shadows), 1 medium, 2 high -- for the moving picture
  E.fastScale = 0.5;      // moving picture = this fraction of full size

  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(log || 'shader'); }
    return s;
  }
  function program(fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aP'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    return p;
  }
  function makeFB(w, h) {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex, w, h };
  }
  function freeFB(f) { if (!f) return; gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.tex); }
  function ensureFB(f, w, h) { if (f && f.w === w && f.h === h) return f; freeFB(f); return makeFB(w, h); }

  function setup() {
    const max = gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) || 64;
    let maxS = Math.min(48, Math.floor((max - 26) / 5));
    if (maxS < 8) throw new Error('not enough uniforms');
    // some drivers fail big shaders: step down until one compiles
    let lastErr = null;
    while (maxS >= 8) {
      try { progScene = program(sceneFS(maxS)); break; } catch (e) { lastErr = e; maxS = Math.floor(maxS * 0.7); }
    }
    if (!progScene) throw lastErr || new Error('shader');
    E.maxShapes = maxS;
    progBlit = program(BLIT_FS);
    ['uRes', 'uCamPos', 'uCamR', 'uCamU', 'uCamF', 'uLight', 'uFocal', 'uN', 'uBound', 'uFloor', 'uTime', 'uJig', 'uEps', 'uPulse',
      'uThumb', 'uScene', 'uLook', 'uSteps', 'uShSteps', 'uAoSteps', 'uBg1', 'uBg2', 'uPlate'].forEach((n) => { U[n] = gl.getUniformLocation(progScene, n); });
    U.uS = gl.getUniformLocation(progScene, 'uS[0]') || gl.getUniformLocation(progScene, 'uS');
    UB.uT = gl.getUniformLocation(progBlit, 'uT'); UB.uRes = gl.getUniformLocation(progBlit, 'uRes');
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    fbLo = fbHi = fbTmp = null;
  }

  E.init = function (canvas) {
    cv = canvas;
    const attrs = { antialias: false, depth: false, stencil: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    try {
      gl = cv.getContext('webgl2', attrs); E.webgl2 = !!gl;
      if (!gl) gl = cv.getContext('webgl', attrs) || cv.getContext('experimental-webgl', attrs);
      if (!gl) throw new Error('no webgl');
      setup();
      E.ok = true;
    } catch (e) { E.ok = false; E.err = String(e && e.message || e); }
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); E.ok = false; if (E.onLost) E.onLost(); });
    cv.addEventListener('webglcontextrestored', () => { try { setup(); E.ok = true; still.active = false; if (E.onRestored) E.onRestored(); } catch (e) { E.ok = false; } });
    return E.ok;
  };

  // size the canvas buffer to its on-screen size (capped so tablets don't drown)
  E.resize = function () {
    if (!cv) return false;
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = Math.max(16, Math.round(r.width * dpr)), h = Math.max(16, Math.round(r.height * dpr));
    const cap = 1500 / Math.max(w, h); if (cap < 1) { w = Math.round(w * cap); h = Math.round(h * cap); }
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; still.active = false; return true; }
    return false;
  };

  // ---------------------------------------------------------------- scenes
  // compile a render list into packed uniforms + a bounding sphere + CPU copies
  E.compile = function (list) {
    const n = Math.min(list.length, E.maxShapes || list.length);
    const data = new Float32Array(Math.max(1, E.maxShapes || n) * STRIDE);
    const shapes = [];
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], any = false, kmax = 0;
    for (let i = 0; i < n; i++) {
      const r = list[i], o = i * STRIDE;
      const type = TYPES[r.t] || 0, k = Math.max(0.002, r.k || 0), br = boundOf(r.t, r.s);
      const qi = Q.conj(Q.norm(r.q || [0, 0, 0, 1]));
      data[o] = r.p[0]; data[o + 1] = r.p[1]; data[o + 2] = r.p[2]; data[o + 3] = type;
      data[o + 4] = r.s[0]; data[o + 5] = r.s[1]; data[o + 6] = r.s[2]; data[o + 7] = k;
      data[o + 8] = qi[0]; data[o + 9] = qi[1]; data[o + 10] = qi[2]; data[o + 11] = qi[3];
      data[o + 12] = lin(r.col[0]); data[o + 13] = lin(r.col[1]); data[o + 14] = lin(r.col[2]); data[o + 15] = r.carve ? 1 : 0;
      data[o + 16] = br; data[o + 17] = r.round || 0; data[o + 18] = r.sel ? 1 : 0; data[o + 19] = 0;
      shapes.push({ type, p: r.p, s: r.s, qi, k, carve: !!r.carve, br, round: r.round || 0, src: r });
      kmax = Math.max(kmax, k);
      if (!r.carve) {
        any = true;
        for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], r.p[a] - br); hi[a] = Math.max(hi[a], r.p[a] + br); }
      }
    }
    let bound = [0, 0, 0, 0];
    if (any) {
      const c = V.mul(V.add(lo, hi), 0.5); let rad = 0;
      shapes.forEach((s) => { if (!s.carve) rad = Math.max(rad, V.len(V.sub(s.p, c)) + s.br + s.k * 0.3); });
      bound = [c[0], c[1], c[2], rad + kmax * 0.3 + 0.08];
    }
    return { data, n, bound, shapes, list, empty: !any };
  };

  // ---------------------------------------------------------------- CPU distance (for picking)
  function sdCone(p, h, r1, r2) {
    const qx = Math.hypot(p[0], p[2]), qy = p[1];
    const k1x = r2, k1y = h, k2x = r2 - r1, k2y = 2 * h;
    const cax = qx - Math.min(qx, qy < 0 ? r1 : r2), cay = Math.abs(qy) - h;
    const t = Math.max(0, Math.min(1, ((k1x - qx) * k2x + (k1y - qy) * k2y) / (k2x * k2x + k2y * k2y)));
    const cbx = qx - k1x + k2x * t, cby = qy - k1y + k2y * t;
    const s = (cbx < 0 && cay < 0) ? -1 : 1;
    return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
  }
  function prim(type, p, s, rd) {
    switch (type) {
      case 0: { const k0 = Math.hypot(p[0] / s[0], p[1] / s[1], p[2] / s[2]); const k1 = Math.hypot(p[0] / (s[0] * s[0]), p[1] / (s[1] * s[1]), p[2] / (s[2] * s[2])); return k0 * (k0 - 1) / Math.max(k1, 1e-4); }
      case 1: { const r = rd * Math.min(s[0], s[1], s[2]); const qx = Math.abs(p[0]) - s[0] + r, qy = Math.abs(p[1]) - s[1] + r, qz = Math.abs(p[2]) - s[2] + r;
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r; }
      case 2: { const y = p[1] - Math.max(-s[1], Math.min(s[1], p[1])); return Math.hypot(p[0], y, p[2]) - s[0]; }
      case 3: return Math.hypot(Math.hypot(p[0], p[2]) - s[0], p[1]) - s[1];
      case 4: { const r = rd * Math.min(s[0], s[1]) * 0.9; const dx = Math.hypot(p[0], p[2]) - s[0] + r, dy = Math.abs(p[1]) - s[1] + r;
        return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - r; }
      default: return sdCone(p, s[1], s[0], s[2]) - 0.006;
    }
  }
  E.shapeDist = function (sc, i, p) {
    const s = sc.shapes[i];
    return prim(s.type, Q.rot(s.qi, V.sub(p, s.p)), s.s, s.round);
  };
  E.dist = function (sc, p) {
    let d = 1e5;
    for (let i = 0; i < sc.n; i++) {
      const s = sc.shapes[i], lb = V.len(V.sub(p, s.p)) - s.br, k = s.k;
      if (!s.carve) { if (lb > d + k) continue; } else if (lb > k - d) continue;
      const di = prim(s.type, Q.rot(s.qi, V.sub(p, s.p)), s.s, s.round);
      if (!s.carve) { const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (di - d) / k)); d = di + (d - di) * h - k * h * (1 - h); }
      else { const h = Math.max(0, Math.min(1, 0.5 - 0.5 * (d + di) / k)); d = d + (-di - d) * h + k * h * (1 - h); }
    }
    return d;
  };
  E.normal = function (sc, p) {
    const e = 0.002;
    return V.norm([
      E.dist(sc, [p[0] + e, p[1], p[2]]) - E.dist(sc, [p[0] - e, p[1], p[2]]),
      E.dist(sc, [p[0], p[1] + e, p[2]]) - E.dist(sc, [p[0], p[1] - e, p[2]]),
      E.dist(sc, [p[0], p[1], p[2] + e]) - E.dist(sc, [p[0], p[1], p[2] - e])
    ]);
  };
  function raySphere(ro, rd, s) {
    const oc = V.sub(ro, s), b = V.dot(oc, rd), c = V.dot(oc, oc) - s[3] * s[3], h = b * b - c;
    if (h < 0) return null; const r = Math.sqrt(h); return [-b - r, -b + r];
  }
  // march a ray through the clay; returns { t, p, n, idx } (idx = which shape you touched) or null
  E.march = function (sc, ro, rd) {
    if (!sc || sc.empty) return null;
    const tb = raySphere(ro, rd, sc.bound); if (!tb || tb[1] < 0) return null;
    let t = Math.max(0, tb[0]);
    for (let i = 0; i < 160; i++) {
      const p = V.add(ro, V.mul(rd, t)), d = E.dist(sc, p);
      if (d < 0.0015 * t + 0.0005) {
        const n = E.normal(sc, p);
        let best = -1, bd = 1e9;
        for (let j = 0; j < sc.n; j++) {
          const dj = Math.abs(E.shapeDist(sc, j, p)) - (sc.shapes[j].carve ? 0.01 : 0);
          if (dj < bd) { bd = dj; best = j; }
        }
        return { t, p, n, idx: best };
      }
      t += d * 0.9;
      if (t > tb[1]) return null;
    }
    return null;
  };

  // ---------------------------------------------------------------- camera
  // cam: { yaw, pitch, dist, target:[x,y,z], focal }
  E.basis = function (cam) {
    const cp = Math.cos(cam.pitch);
    const pos = V.add(cam.target, V.mul([cp * Math.sin(cam.yaw), Math.sin(cam.pitch), cp * Math.cos(cam.yaw)], cam.dist));
    const f = V.norm(V.sub(cam.target, pos));
    const r = V.norm(V.cross(f, [0, 1, 0]));
    const u = V.cross(r, f);
    const light = V.norm(V.add(V.add(V.mul(r, 0.55), [0, 0.95, 0]), V.mul(f, -0.42)));
    return { pos, f, r, u, focal: cam.focal || 2.2, light };
  };
  // ray through a point given in canvas fractions (0..1, top-left origin)
  E.ray = function (cam, fx, fy, aspect) {
    const b = E.basis(cam);
    const ux = (fx * 2 - 1) * aspect, uy = 1 - fy * 2;
    const rd = V.norm(V.add(V.add(V.mul(b.f, b.focal), V.mul(b.r, ux)), V.mul(b.u, uy)));
    return { ro: b.pos, rd, b };
  };
  E.aspect = function () { return cv ? cv.width / cv.height : 16 / 9; };

  // ---------------------------------------------------------------- drawing
  // opts: { look, bg1, bg2, plate, floor, jig, time, pulse, thumb }
  function drawScene(sc, cam, opts, w, h, q) {
    const b = E.basis(cam);
    gl.useProgram(progScene);
    gl.uniform2f(U.uRes, w, h);
    gl.uniform3fv(U.uCamPos, b.pos); gl.uniform3fv(U.uCamR, b.r); gl.uniform3fv(U.uCamU, b.u); gl.uniform3fv(U.uCamF, b.f);
    gl.uniform3fv(U.uLight, b.light); gl.uniform1f(U.uFocal, b.focal);
    gl.uniform4fv(U.uS, sc.data); gl.uniform1i(U.uN, sc.empty ? 0 : sc.n); gl.uniform4fv(U.uBound, sc.bound);
    gl.uniform1f(U.uFloor, opts.floor != null ? opts.floor : -1.6);
    gl.uniform1f(U.uTime, opts.time || 0); gl.uniform1f(U.uJig, opts.jig || 0); gl.uniform1f(U.uPulse, opts.pulse || 0);
    gl.uniform1f(U.uThumb, opts.thumb ? 1 : 0); gl.uniform1f(U.uScene, opts.scene ? 1 : 0);
    gl.uniform1i(U.uLook, opts.look || 0);
    gl.uniform3fv(U.uBg1, (opts.bg1 || [0.8, 0.75, 0.95]).map(lin));
    gl.uniform3fv(U.uBg2, (opts.bg2 || [0.95, 0.8, 0.75]).map(lin));
    gl.uniform3fv(U.uPlate, (opts.plate || [0.97, 0.94, 0.9]).map(lin));
    // q: 0 low, 1 medium, 2 high, 3 still
    const steps = [56, 72, 90, 120][q], eps = [0.004, 0.0028, 0.002, 0.0009][q];
    const sh = [0, 10, 18, 36][q], ao = [0, 2, 3, 5][q];
    gl.uniform1i(U.uSteps, steps); gl.uniform1f(U.uEps, eps); gl.uniform1i(U.uShSteps, sh); gl.uniform1i(U.uAoSteps, ao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function blit(f, w, h) {
    gl.useProgram(progBlit);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.tex);
    gl.uniform1i(UB.uT, 0); gl.uniform2f(UB.uRes, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // the moving picture: a smaller render, stretched to fit. Also restarts the sharp one.
  E.drawFast = function (sc, cam, opts) {
    if (!E.ok) return;
    const W = cv.width, H = cv.height;
    const w = Math.max(8, Math.round(W * E.fastScale)), h = Math.max(8, Math.round(H * E.fastScale));
    fbLo = ensureFB(fbLo, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbLo.fb); gl.viewport(0, 0, w, h);
    drawScene(sc, cam, opts, w, h, E.quality);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    blit(fbLo, W, H);
    still.active = false;
  };
  // the sharp picture, drawn a band at a time over several frames. Returns true when finished.
  E.stillStart = function () { still.active = true; still.rows = 0; };
  E.stillActive = function () { return still.active; };
  E.stillStep = function (sc, cam, opts, lastDt) {
    if (!E.ok || !still.active) return true;
    const W = cv.width, H = cv.height;
    fbHi = ensureFB(fbHi, W, H);
    if (lastDt != null) {   // keep each frame's slice affordable
      if (lastDt > 45) still.band = Math.max(8, Math.round(still.band * 0.6));
      else if (lastDt < 22) still.band = Math.min(H, Math.round(still.band * 1.4) + 4);
    }
    const y0 = still.rows, y1 = Math.min(H, y0 + still.band);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbHi.fb); gl.viewport(0, 0, W, H);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, H - y1, W, y1 - y0);   // top-down
    drawScene(sc, cam, opts, W, H, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    still.rows = y1;
    if (fbLo) blit(fbLo, W, H);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, H - y1, W, y1); blit(fbHi, W, H); gl.disable(gl.SCISSOR_TEST);
    if (y1 >= H) { still.active = false; return true; }
    return false;
  };

  // render once at any size into a 2D canvas (thumbnails, saved pictures)
  E.snapshot = function (sc, cam, opts, w, h) {
    if (!E.ok) return null;
    fbTmp = ensureFB(fbTmp, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbTmp.fb); gl.viewport(0, 0, w, h);
    drawScene(sc, cam, opts, w, h, 3);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const c2 = c.getContext('2d'), img = c2.createImageData(w, h), row = w * 4;
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    c2.putImageData(img, 0, 0);
    return c;
  };

  window.DreamClayEngine = E;
})();
