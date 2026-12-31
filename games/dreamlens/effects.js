// DreamLens's effects, all drawn by the graphics chip (WebGL), so they stay live on a tablet.
//
// One draw per camera frame: a LOOK (colours and textures) reads the camera through a MIRROR (which bends where
// each dot comes from), then the frame and stickers are laid on top. Any look works with any mirror.
//   To add one: put { id, name, glsl } in LOOKS or MIRRORS. Points p run 0..1 from the bottom left.
//     a mirror's glsl is the body of   vec2 warp(vec2 p)   KW is HOW MUCH (0..1), C where you tapped
//     a look's glsl is the body of     vec3 look(vec2 p)   K is HOW MUCH, cam(p) the camera after the mirror
//   amount: where HOW MUCH starts (none: no slider). spot: tapping the picture moves it.
//
//   var fx = DreamFX.create(canvas)    null when there's no WebGL
//   fx.frame(video)                    a new camera frame has come
//   fx.draw({ look, mirror, k, kw, spot, pick, time, crop, tone, size }, overlay?)
//   fx.blend()                         draws the picture halfway between the last two (for slow motion)
(function () {
  'use strict';

  var MIRRORS = [
    { id: 'none', name: 'NORMAL', glsl: 'return p;' },
    { id: 'twin', name: 'TWINS', glsl: 'p.x = p.x > 0.5 ? 1.0 - p.x : p.x; return vec2(p.x + (KW - 0.5) * 0.5, p.y);', amount: 0.5 },
    { id: 'lake', name: 'LAKE', glsl: 'float s = 0.5; if (p.y < s) { float d = s - p.y; p.y = s + d; p.x += sin(d * 60.0 + t * 3.0) * 0.012 * KW * (0.3 + d * 3.0); } p.y = p.y * 1.0 - 0.0; return p;', amount: 0.5 },
    { id: 'four', name: 'FOUR WAY', glsl: 'return vec2(p.x > 0.5 ? 1.0 - p.x : p.x, p.y > 0.5 ? p.y : 1.0 - p.y) + vec2(0.25, -0.25) * KW;', amount: 0.5 },
    { id: 'kaleido', name: 'KALEIDO', glsl:
      'vec2 q = (p - 0.5) * vec2(A, 1.0); float n = 3.0 + floor(KW * 5.99), s = 3.14159265 / n, r = length(q);' +
      'float g = mod(atan(q.y, q.x) + t * 0.15, 2.0 * s); g = abs(g - s); q = r * vec2(cos(g), sin(g)); return C + (q - vec2(0.25, 0.1)) / vec2(A, 1.0);', amount: 0.5, spot: true },
    { id: 'big', name: 'BIG NOSE', glsl:
      'vec2 q = (p - C) * vec2(A, 1.0); float r = length(q) / 0.45; if (r < 1.0) q *= mix(1.0, smoothstep(0.0, 1.0, r * 0.75 + 0.25), KW); return C + q / vec2(A, 1.0);', amount: 0.7, spot: true },
    { id: 'tiny', name: 'TINY FACE', glsl:
      'vec2 q = (p - C) * vec2(A, 1.0); float r = length(q) / 0.6; if (r < 1.0) q *= 1.0 + KW * 1.8 * (1.0 - r) * (1.0 - r); return C + q / vec2(A, 1.0);', amount: 0.7, spot: true },
    { id: 'swirl', name: 'SWIRL', glsl:
      'vec2 q = (p - C) * vec2(A, 1.0); float r = length(q) / 0.6; if (r < 1.0) { float g = (1.0 - r) * (1.0 - r) * KW * 7.0; q = mat2(cos(g), sin(g), -sin(g), cos(g)) * q; } return C + q / vec2(A, 1.0);', amount: 0.5, spot: true },
    { id: 'alien', name: 'ALIEN', glsl:
      'float w = mix(0.0, 0.62, KW) * smoothstep(0.0, 1.0, p.y); return vec2(0.5 + (p.x - 0.5) * (1.0 + 0.5 * KW - w * 1.3), pow(p.y, 1.0 + KW * 0.5));', amount: 0.6 },
    { id: 'wide', name: 'WIDE', glsl: 'float x = p.x - 0.5; return vec2(0.5 + x * mix(1.0, 0.25 + abs(x) * 1.5, KW), p.y);', amount: 0.7 },
    { id: 'long', name: 'STRETCHY', glsl: 'float y = p.y - 0.5; return vec2(p.x, 0.5 + y * mix(1.0, 0.25 + abs(y) * 1.5, KW));', amount: 0.7 },
    { id: 'fish', name: 'FISH EYE', glsl: 'vec2 q = (p - 0.5) * 2.0; float r = dot(q, q); return 0.5 + q * 0.5 * (1.0 - KW * 0.6 + KW * 0.32 * r);', amount: 0.7 },
    { id: 'wave', name: 'WOBBLE', glsl: 'return p + KW * 0.07 * vec2(sin(p.y * 14.0 + t * 3.0), cos(p.x * 11.0 + t * 2.4));', amount: 0.5 },
    { id: 'ripple', name: 'SPLASH', glsl:
      'vec2 q = (p - C) * vec2(A, 1.0); float r = length(q) + 0.0001; float w = sin(r * 46.0 - t * 7.0) * exp(-r * 2.2) * 0.035 * KW * 1.6; return p + q / r * w / vec2(A, 1.0);', amount: 0.5, spot: true },
    { id: 'crowd', name: 'CROWD', glsl:
      'float n = 2.0 + floor(KW * 4.99); vec2 g = p * n, c = floor(g), q = fract(g); if (mod(c.x + c.y, 2.0) > 0.5) q.x = 1.0 - q.x; return q;', amount: 0.3 },
    { id: 'tunnel', name: 'TUNNEL', glsl:
      'vec2 q = abs(p - 0.5) * 2.0; float r = max(q.x, q.y), z = mix(0.75, 0.45, KW); float k = 1.0; for (int i = 0; i < 8; i++) { if (r < z) { r /= z; k /= z; } } return 0.5 + (p - 0.5) * k;', amount: 0.4 },
    { id: 'slices', name: 'SLICES', glsl: 'float c = floor(p.y * 9.0); return vec2(p.x + (hash(vec2(c, floor(t * 1.5))) - 0.5) * 0.5 * KW, p.y);', amount: 0.5 },
    { id: 'upside', name: 'UPSIDE DOWN', glsl: 'return vec2(p.x, 1.0 - p.y);' },
    // reads a strip of the last 20 frames: lower down the picture is further back in time
    { id: 'jelly', name: 'TIME JELLY', glsl: 'return p;', history: true, amount: 0.8 }
  ];

  var LOOKS = [
    { id: 'none', name: 'NORMAL', glsl: 'return cam(p);' },
    { id: 'candy', name: 'CANDY', glsl: 'vec3 c = cam(p); float l = luma(c); c = mix(vec3(l), c, 1.0 + K); c = mix(c, 1.0 - (1.0 - c) * (1.0 - vec3(0.42, 0.10, 0.36)), K * 0.8); return c;', amount: 0.6 },
    { id: 'golden', name: 'SUNSHINE', glsl: 'vec3 c = cam(p); vec3 g = pow(c, vec3(0.82, 0.95, 1.25)) * vec3(1.10, 1.0, 0.82) + vec3(0.05, 0.02, 0.0); float s = 1.0 - smoothstep(0.0, 1.1, distance(p, vec2(0.95, 1.0))); g += vec3(0.6, 0.32, 0.08) * s * 0.7; return mix(c, g, K);', amount: 0.8 },
    { id: 'frost', name: 'FROSTY', glsl:
      'vec2 e = abs(p - 0.5) * 2.0; float f = smoothstep(1.25 - K * 0.75, 1.5, max(e.x, e.y) + noise(p * vec2(A, 1.0) * 14.0) * 0.45 + noise(p * vec2(A, 1.0) * 42.0) * 0.15);' +
      'vec3 c = cam(p + (vec2(noise(p * 60.0), noise(p * 60.0 + 9.0)) - 0.5) * 0.05 * f); float l = luma(c); c = mix(c, vec3(l * 0.75, l * 0.95, l * 1.15 + 0.08), 0.65); return mix(c, vec3(0.9, 0.97, 1.0), f * 0.85);', amount: 0.5 },
    { id: 'movie', name: 'OLD MOVIE', glsl:
      'float f = floor(t * 12.0); vec2 q = p + vec2(0.0, (hash(vec2(f, 1.0)) - 0.5) * 0.008 * K); float l = luma(cam(q)); l = smoothstep(0.05, 0.95, l);' +
      'l += (hash(p * 731.0 + f) - 0.5) * 0.22 * K; l *= 0.92 + 0.12 * hash(vec2(f, 7.0)); float x = hash(vec2(floor(f / 3.0), 3.0)); l += K * 0.35 * smoothstep(0.0016, 0.0, abs(p.x - x)) * step(0.3, hash(vec2(f, 5.0)));' +
      'vec2 v = p - 0.5; l *= 1.0 - dot(v, v) * 1.7 * K; return vec3(l) * vec3(1.08, 0.98, 0.82);', amount: 0.6 },
    { id: 'comic', name: 'COMIC', glsl:
      'vec3 c = cam(p); float n = 4.0; c = mix(vec3(luma(c)), c, 1.7); c = floor(clamp(c, 0.0, 1.0) * n + 0.5) / n; float l = luma(c); vec2 g = mat2(0.707, 0.707, -0.707, 0.707) * (p * vec2(A, 1.0)) * mix(110.0, 45.0, K);' +
      'float d = length(fract(g) - 0.5); c = mix(c, c * 0.62, smoothstep(0.02, -0.02, d - 0.55 * (1.0 - l)) * step(l, 0.72)); return c * (1.0 - smoothstep(0.16, 0.34, edge(p, 1.6)));', amount: 0.5 },
    { id: 'sketch', name: 'PENCIL', glsl:
      'float e = edge(p, 1.3), l = luma(cam(p)); float s = smoothstep(0.03, 0.03 + mix(0.5, 0.14, K), e); vec2 q = p * vec2(A, 1.0) * 720.0; float h = 0.0;' +
      'h += step(l, 0.55) * smoothstep(0.55, 0.9, sin((q.x + q.y) * 0.75) * 0.5 + 0.5) * 0.45; h += step(l, 0.3) * smoothstep(0.55, 0.9, sin((q.x - q.y) * 0.75) * 0.5 + 0.5) * 0.45;' +
      'float g = 0.93 + noise(p * 300.0) * 0.07; return mix(vec3(1.0, 0.985, 0.94) * g, vec3(0.16, 0.16, 0.22), clamp(s + h * K, 0.0, 1.0));', amount: 0.6 },
    { id: 'neon', name: 'NEON', glsl: 'float e = edge(p, 1.6) * mix(2.5, 8.0, K); vec3 c = hue(p.x * 0.5 + p.y * 0.4 + t * 0.12); return cam(p) * 0.10 + c * e + vec3(max(e - 1.0, 0.0) * 0.5);', amount: 0.5 },
    { id: 'pop', name: 'POP ART', glsl:
      'float l = luma(cam(p)); l = floor(l * 3.99); float o = floor(K * 5.99) / 6.0; vec3 a = hue(o + 0.70) * 0.45, b = hue(o + 0.92), c = hue(o + 0.10), d = mix(hue(o + 0.17), vec3(1.0), 0.55); return l < 1.0 ? a : l < 2.0 ? b : l < 3.0 ? c : d;', amount: 0.2 },
    { id: 'rainbow', name: 'RAINBOW', glsl: 'vec3 c = cam(p); float l = luma(c); vec3 h = hue(p.x * 0.7 + p.y * 0.5 + t * 0.15); vec3 s = l < 0.5 ? 2.0 * l * h : 1.0 - 2.0 * (1.0 - l) * (1.0 - h); return mix(c, s, K);', amount: 0.7 },
    { id: 'splash', name: 'ONE COLOR', glsl:
      'vec3 c = cam(p), k = normalize(PICK - luma(PICK) + 0.0001), d = c - luma(c); float m = dot(normalize(d + 0.0001), k); float s = smoothstep(1.0 - K * 0.55 - 0.12, 1.0 - K * 0.55 + 0.08, m) * smoothstep(0.05, 0.13, length(d)); return mix(vec3(luma(c)), mix(vec3(luma(c)), c, 1.25), s);', amount: 0.4, spot: true, pick: true },
    { id: 'pixel', name: 'PIXELS', glsl: 'float n = mix(120.0, 24.0, K); vec2 g = vec2(n * A, n); vec3 c = cam((floor(p * g) + 0.5) / g); c = mix(vec3(luma(c)), c, 1.35); return floor(c * 7.0 + 0.5) / 7.0;', amount: 0.5 },
    { id: 'bricks', name: 'BRICKS', glsl:
      'float n = mix(70.0, 18.0, K); vec2 g = vec2(n * A, n), q = fract(p * g); vec3 c = cam((floor(p * g) + 0.5) / g); c = mix(vec3(luma(c)), c, 1.5); c = floor(c * 5.0 + 0.5) / 5.0 * 0.92 + 0.04; vec2 v = q - 0.5; float r = length(v);' +
      'float s = smoothstep(0.34, 0.29, r); float hl = smoothstep(0.05, 0.0, abs(r - 0.30)) * dot(normalize(v + 0.0001), vec2(-0.6, 0.8)); c *= 1.0 - 0.28 * smoothstep(0.44, 0.5, max(abs(v.x), abs(v.y))) - 0.16 * smoothstep(0.34, 0.29, length(v - vec2(0.06, -0.08))) * (1.0 - s); return c * (1.0 + 0.07 * s) + hl * 0.3;', amount: 0.4 },
    { id: 'glass', name: 'STAINED GLASS', glsl:
      'float n = mix(26.0, 8.0, K); vec2 q = p * vec2(A, 1.0) * n, b = vec2(0.0); float d1 = 9.0, d2 = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = floor(q) + vec2(float(x), float(y)); c += 0.15 + 0.7 * vec2(hash(c), hash(c + 17.0)); float d = distance(q, c); if (d < d1) { d2 = d1; d1 = d; b = c; } else if (d < d2) d2 = d; }' +
      'vec3 c = cam(b / n / vec2(A, 1.0)); c = mix(vec3(luma(c)), c, 1.6); c = c * c * (1.35 - 0.35 * c) * 0.85 + 0.03; return c * smoothstep(0.03, 0.12, d2 - d1) * (1.0 + 0.25 * (0.4 - d1));', amount: 0.4 },
    { id: 'dots', name: 'DISCO DOTS', glsl: 'float n = mix(90.0, 26.0, K); vec2 g = vec2(n * A, n), q = fract(p * g) - 0.5; vec3 c = cam((floor(p * g) + 0.5) / g); float l = luma(c); c = mix(vec3(l), c, 1.6) * 1.35; return c * smoothstep(0.03, -0.05, length(q) - 0.18 - 0.32 * sqrt(l));', amount: 0.4 },
    { id: 'heat', name: 'HEAT', glsl: 'float l = clamp(pow(luma(cam(p)), mix(1.7, 0.6, K)), 0.0, 1.0); vec3 c = mix(vec3(0.02, 0.0, 0.22), vec3(0.45, 0.0, 0.62), smoothstep(0.0, 0.25, l)); c = mix(c, vec3(0.95, 0.15, 0.25), smoothstep(0.22, 0.45, l)); c = mix(c, vec3(1.0, 0.65, 0.05), smoothstep(0.42, 0.7, l)); return mix(c, vec3(1.0, 1.0, 0.8), smoothstep(0.7, 1.0, l));', amount: 0.5 },
    { id: 'spy', name: 'NIGHT SPY', glsl: 'float l = luma(cam(p)); l = pow(l, mix(1.0, 0.5, K)) + (hash(p * 517.0 + t) - 0.5) * 0.16; l *= 0.88 + 0.12 * sin(p.y * 700.0); vec2 q = (p - 0.5) * vec2(A, 1.0); float r = length(q); l *= smoothstep(0.62, 0.45, r); float x = smoothstep(0.002, 0.0, min(abs(q.x), abs(q.y))) * step(r, 0.45) * step(0.05, r) + smoothstep(0.003, 0.0, abs(r - 0.2)); return vec3(0.15, 1.0, 0.3) * (l + x * 0.35);', amount: 0.5 },
    { id: 'ghosts', name: 'GHOSTS', glsl: 'vec3 c = cam(p), o = texture2D(PREV, p).rgb; return mix(c, max(c, o * 0.985 - 0.004), 0.55 + 0.42 * K);', amount: 0.6, feedback: true },
    { id: 'glitch', name: 'GLITCH', glsl:
      'float f = floor(t * 9.0), b = floor(p.y * 18.0), h = hash(vec2(b, f)); float o = step(1.0 - 0.45 * K, h) * (hash(vec2(f, b)) - 0.5) * 0.22; vec2 q = vec2(p.x + o, p.y); float s = 0.012 * K * (1.0 + 2.0 * step(0.8, hash(vec2(f, 2.0)))); vec3 c = vec3(cam(q + vec2(s, 0.0)).r, cam(q).g, cam(q - vec2(s, 0.0)).b); return c * (0.92 + 0.08 * sin(p.y * 900.0));', amount: 0.5 },
    { id: 'holo', name: 'HOLOGRAM', glsl: 'float w = sin(p.y * 6.0 - t * 2.0); vec2 q = p + vec2(step(0.985, sin(p.y * 3.0 + t * 1.7)) * 0.03, 0.0); float l = luma(cam(q)), e = edge(q, 1.6); float s = 0.7 + 0.3 * sin(p.y * 520.0 - t * 14.0); return vec3(0.12, 0.75, 1.0) * (l * 0.75 + e * (0.6 + 2.0 * K)) * s * (1.0 + 0.18 * w) + vec3(0.0, 0.04, 0.10);', amount: 0.5 },
    { id: 'sea', name: 'UNDER THE SEA', glsl:
      'vec2 q = p + 0.010 * vec2(sin(p.y * 16.0 + t * 1.8), cos(p.x * 13.0 + t * 1.5)); vec3 c = cam(q); vec2 u = p * vec2(A, 1.0) * 6.0; float r = 0.0; for (int i = 0; i < 3; i++) { u += vec2(sin(u.y * 1.3 + t), cos(u.x * 1.2 - t * 0.8)) * 0.6; r += 0.07 / (abs(sin(u.x + u.y * 0.5)) + 0.06); }' +
      'c = mix(c, c * vec3(0.5, 0.95, 1.08) + vec3(0.0, 0.08, 0.15), 0.4 + 0.6 * K); return c + vec3(0.35, 0.8, 0.8) * r * 0.16 * (0.3 + p.y) * (0.4 + K);', amount: 0.6 },
    { id: 'xray', name: 'X-RAY', glsl: 'float l = 1.0 - luma(cam(p)); float e = edge(p, 2.0); l = pow(l, mix(2.4, 1.0, K)); return vec3(0.30, 0.62, 1.0) * l * 0.8 + vec3(0.7, 0.9, 1.0) * (pow(l, 3.0) * 0.5 + e * 0.5);', amount: 0.4 },
    { id: 'soft', name: 'DREAMY', glsl: 'vec3 c = cam(p), b = vec3(0.0); float s = 0.03; for (int i = 0; i < 8; i++) { float g = float(i) * 0.785; vec3 x = cam(p + vec2(cos(g) / A, sin(g)) * s * (mod(float(i), 2.0) > 0.5 ? 1.0 : 0.5)); b += x * x; } b = sqrt(b / 8.0); return mix(c, 1.0 - (1.0 - c) * (1.0 - b * vec3(0.75, 0.62, 0.8)), K);', amount: 0.6 }
  ];

  var HEAD = [
    'precision highp float;',
    'varying vec2 v;',
    'uniform sampler2D T, PREV, OVER, HIST;',
    'uniform vec4 CROP; uniform vec2 C; uniform vec3 PICK, TONE;',
    'uniform float t, K, KW, A, HEADAT, LAID;',
    'float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }',
    'float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030) + 0.13); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13 + p.y * 3.71); }',
    'float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }',
    'vec3 hue(float h) { return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }',
    // past the edge the picture folds back, so nothing smears
    'vec2 fold(vec2 p) { return 1.0 - abs(1.0 - mod(p, 2.0)); }',
    'vec3 raw(vec2 p) { return texture2D(T, fold(p) * CROP.xy + CROP.zw).rgb; }'
  ].join('\n');
  var CAM = 'vec3 cam(vec2 p) { return raw(warp(p)); }';
  var COLS = 4, ROWS = 5, SLOTS = COLS * ROWS, HW = 384, HH = 216;
  var CAM_HIST = [
    'vec3 at(vec2 p, float back) { float s = mod(HEADAT - back + 40.0, 20.0); vec2 c = vec2(mod(s, 4.0), floor(s / 4.0));',
    '  return texture2D(HIST, (c + clamp(p, 0.004, 0.996)) / vec2(4.0, 5.0)).rgb; }',
    'vec3 cam(vec2 p) { p = fold(p); float b = (1.0 - p.y) * 18.0 * KW, i = floor(b); return mix(at(p, i), at(p, i + 1.0), b - i); }'
  ].join('\n');
  var TAIL = [
    'float edge(vec2 p, float w) { vec2 d = vec2(w / 720.0 / A, w / 720.0); float a = luma(cam(p + d)), b = luma(cam(p - d)), c = luma(cam(p + vec2(d.x, -d.y))), e = luma(cam(p + vec2(-d.x, d.y))); return length(vec2(a - b, c - e)) * 1.6; }',
    'vec3 look(vec2 p) { LOOK }',
    'void main() { vec3 c = clamp(look(v), 0.0, 1.0);',
    '  c = mix(vec3(luma(c)), c, 1.0 + TONE.y); c *= vec3(1.0 + TONE.z * 0.25, 1.0, 1.0 - TONE.z * 0.25); c = pow(clamp(c, 0.0, 1.0), vec3(exp2(-TONE.x)));',
    '  if (LAID > 0.5) { vec4 o = texture2D(OVER, v); c = c * (1.0 - o.a) + o.rgb; }',
    '  gl_FragColor = vec4(c, 1.0); }'
  ].join('\n');
  var VERT = 'attribute vec2 a; varying vec2 v; void main() { v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }';
  var COPY = 'precision mediump float; varying vec2 v; uniform sampler2D T, PREV; uniform float K; void main() { gl_FragColor = mix(texture2D(T, v), texture2D(PREV, v), K); }';

  function create(canvas) {
    var gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl || (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT) || {}).precision === 0) return null;
    var progs = {}, lost = false;
    var vs, buf, cam, prev, cur, over, hist, histFb, head = 0, filled = 0, copySize = '';
    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('DreamLens shader', gl.getShaderInfoLog(s), src);
      return s;
    }
    function program(key, frag) {
      if (progs[key]) return progs[key];
      var p = gl.createProgram(), fs = shader(gl.FRAGMENT_SHADER, frag);
      gl.attachShader(p, vs); gl.attachShader(p, fs);
      gl.bindAttribLocation(p, 0, 'a');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) console.error('DreamLens program', key, gl.getProgramInfoLog(p));
      gl.deleteShader(fs);
      var u = {};
      ['T', 'PREV', 'OVER', 'HIST', 'CROP', 'C', 'PICK', 'TONE', 't', 'K', 'KW', 'A', 'HEADAT', 'LAID'].forEach(function (n) { u[n] = gl.getUniformLocation(p, n); });
      gl.useProgram(p);
      gl.uniform1i(u.T, 0); gl.uniform1i(u.PREV, 1); gl.uniform1i(u.OVER, 2); gl.uniform1i(u.HIST, 3);
      return (progs[key] = { p: p, u: u });
    }
    function texture(unit, w, h) {
      var x = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x);
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); });
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w || 1, h || 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      return x;
    }
    function setup() {
      progs = {}; copySize = ''; hist = histFb = null; filled = 0; head = 0;
      vs = shader(gl.VERTEX_SHADER, VERT);
      buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      cam = texture(0); prev = texture(1); cur = texture(1); over = texture(2);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    }
    setup();
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', function () { lost = false; setup(); api.fresh = true; });

    var byId = function (list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; };
    function bind(unit, x) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x); }
    function tri() { gl.drawArrays(gl.TRIANGLES, 0, 3); }
    function mainProg(look, mirror) {
      return program(look.id + '+' + mirror.id, HEAD + '\nvec2 warp(vec2 p) { ' + mirror.glsl + ' }\n' + (mirror.history ? CAM_HIST : CAM) + '\n' + TAIL.replace('LOOK', look.glsl));
    }
    function run(o, w, h, laid) {
      var look = byId(LOOKS, o.look), mirror = byId(MIRRORS, o.mirror), g = mainProg(look, mirror), u = g.u;
      gl.useProgram(g.p);
      bind(0, cam); bind(1, prev); bind(2, over);
      if (hist) bind(3, hist);
      gl.uniform4fv(u.CROP, o.crop);
      gl.uniform2fv(u.C, o.spot); gl.uniform3fv(u.PICK, o.pick); gl.uniform3fv(u.TONE, o.tone);
      gl.uniform1f(u.t, o.time % 1000); gl.uniform1f(u.K, o.k); gl.uniform1f(u.KW, o.kw); gl.uniform1f(u.A, o.aspect || w / h);
      gl.uniform1f(u.HEADAT, head); gl.uniform1f(u.LAID, laid ? 1 : 0);
      tri();
    }
    // what's on the canvas now, kept as a texture
    function grab(x) {
      var s = canvas.width + 'x' + canvas.height;
      if (copySize !== s) {
        [prev, cur].forEach(function (y) { bind(1, y); gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, canvas.width, canvas.height, 0); });
        copySize = s;
        return;
      }
      bind(1, x);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, canvas.width, canvas.height);
    }
    var api = {
      fresh: false,          // true once after the graphics chip was reset: the overlay has to be handed over again
      get lost() { return lost || gl.isContextLost(); },
      max: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      frame: function (video) {
        bind(0, cam);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      },
      overlay: function (c) { bind(2, over); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); },
      // TIME JELLY: put this frame in the strip. The first one fills the whole strip.
      remember: function (o) {
        if (!hist) {
          hist = texture(3, HW * COLS, HH * ROWS); histFb = gl.createFramebuffer(); filled = 0;
          gl.bindFramebuffer(gl.FRAMEBUFFER, histFb);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hist, 0);
        }
        // drawing into the strip while it's bound for reading isn't allowed
        bind(3, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, histFb);
        var plain = { look: 'none', mirror: 'none', k: 0, kw: 0, spot: o.spot, pick: o.pick, tone: [0, 0, 0], time: 0, crop: o.crop }, keep = hist;
        hist = null;
        head = (head + 1) % SLOTS;
        for (var i = 0; i < (filled ? 1 : SLOTS); i++) {
          var s = (head + i) % SLOTS;
          gl.viewport((s % COLS) * HW, Math.floor(s / COLS) * HH, HW, HH);
          run(plain, HW, HH, false);
        }
        hist = keep; filled = 1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      },
      forget: function () { filled = 0; },
      draw: function (o, laid) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        run(o, canvas.width, canvas.height, laid);
        if (byId(LOOKS, o.look).feedback) grab(prev);
      },
      // a little one in the corner, for the buttons. The big picture has to be drawn again after it.
      tile: function (o, w, h) {
        gl.viewport(0, 0, w, h);
        run(o, w, h, false);
      },
      // slow motion: keep each picture, and draw the one halfway between it and the one before
      keep: function () { grab(cur); },
      halfway: function () { copy(0.5); },
      again: function () { copy(0); },
      turn: function () { var x = prev; prev = cur; cur = x; },
      color: function (x, y) { var b = new Uint8Array(4); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return [b[0] / 255, b[1] / 255, b[2] / 255]; }
    };
    function copy(k) {
      var g = program('copy', COPY);
      gl.useProgram(g.p);
      bind(0, cur); bind(1, prev);
      gl.uniform1f(g.u.K, k);
      gl.viewport(0, 0, canvas.width, canvas.height);
      tri();
    }
    return api;
  }

  window.DreamFX = { create: create, LOOKS: LOOKS, MIRRORS: MIRRORS };
})();
