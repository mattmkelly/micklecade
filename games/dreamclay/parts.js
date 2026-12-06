// DreamClay's shelf: the plain clay shapes and the Monster Maker parts. window.DreamClayParts.
//
// A part is built in its own little space: the origin is the spot on the monster it sticks to,
// +z points straight out of the monster, +y is up and +x is right (as if the part were on the
// monster's face looking at you). game.js turns that space to fit wherever the part is stuck.
//   upright: true  -> the part keeps its own up/down (legs, hats, bodies) instead of turning with the surface
//   face: 'front'  -> thin parts (ears, wings) turn so their flat side faces the front
//   pair: true     -> added on both sides at once (mirror), unless it is stuck in the middle
//   col            -> the part's own colour: 'body' = same as the monster
// A shape: { t, p, s, r (degrees X,Y,Z), c: 'main' | 'dark' | '#hex', k: melt, carve, round, role }
//   role 'pupil' (with ec = the eyeball's centre) lets eyes look around; 'spin' turns in ALIVE mode.
(function () {
  'use strict';
  const W = '#ffffff', INK = '#1d1626', IVORY = '#f4e9cf', PINK = '#ff9db5', GOLD = '#ffcc33';

  // ---- plain clay (also the CLAY tab in Monster Maker)
  const SHAPES = [
    { id: 'ball', name: 'BALL', t: 'ball', s: [0.5, 0.5, 0.5] },
    { id: 'block', name: 'BLOCK', t: 'block', s: [0.42, 0.42, 0.42], round: 0.3 },
    { id: 'noodle', name: 'NOODLE', t: 'noodle', s: [0.17, 0.5, 0.17] },
    { id: 'donut', name: 'DONUT', t: 'donut', s: [0.42, 0.16, 0.16] },
    { id: 'can', name: 'CAN', t: 'can', s: [0.34, 0.38, 0.34], round: 0.35 },
    { id: 'cone', name: 'CONE', t: 'cone', s: [0.4, 0.48, 0.02] },
    { id: 'egg', name: 'EGG', t: 'ball', s: [0.36, 0.52, 0.36] },
    { id: 'pancake', name: 'PANCAKE', t: 'ball', s: [0.55, 0.16, 0.55] }
  ];

  function eye(r, z, iris) {
    const out = [
      { t: 'ball', p: [0, 0, z], s: [r, r, r], c: W, k: 0.03 },
      { t: 'ball', p: [0, 0, z + r * 0.92], s: [r * 0.46, r * 0.46, r * 0.22], c: INK, k: 0.004, role: 'pupil', ec: [0, 0, z] },
      { t: 'ball', p: [r * 0.17, r * 0.2, z + r * 1.1], s: [r * 0.12, r * 0.12, r * 0.08], c: W, k: 0.003, role: 'pupil', ec: [0, 0, z] }
    ];
    if (iris) out.splice(1, 0, { t: 'ball', p: [0, 0, z + r * 0.82], s: [r * 0.68, r * 0.68, r * 0.26], c: iris, k: 0.004, role: 'pupil', ec: [0, 0, z] });
    return out;
  }
  const rx = (a) => [a, 0, 0];
  function spots(list, color) {
    return list.map(([x, y, r]) => ({ t: 'ball', p: [x, y, -(1 - Math.sqrt(Math.max(0, 1 - x * x - y * y)))], s: [r, r, r * 0.28], c: color, k: 0.03 }));
  }
  // a curve of balls (tentacles, tails)
  function chain(n, from, to, bend, r0, r1, c) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), b = Math.sin(t * Math.PI) * bend;
      out.push({ t: 'ball', p: [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + b, from[2] + (to[2] - from[2]) * t],
        s: Array(3).fill(r0 + (r1 - r0) * t), c, k: 0.09 });
    }
    return out;
  }

  const CATS = [
    { id: 'body', name: 'BODY', parts: [
      { id: 'blob', name: 'BLOB', upright: true, shapes: [{ t: 'ball', p: [0, 0, 0], s: [1, 0.95, 1], c: 'main', k: 0.2 }] },
      { id: 'tall', name: 'TALL', upright: true, shapes: [{ t: 'ball', p: [0, 0.1, 0], s: [0.78, 1.28, 0.78], c: 'main', k: 0.2 }] },
      { id: 'chubby', name: 'CHUBBY', upright: true, shapes: [{ t: 'ball', p: [0, -0.2, 0], s: [1.28, 0.9, 1.08], c: 'main', k: 0.2 }] },
      { id: 'pear', name: 'PEAR', upright: true, shapes: [
        { t: 'ball', p: [0, -0.35, 0], s: [1, 0.85, 0.95], c: 'main', k: 0.2 },
        { t: 'ball', p: [0, 0.55, 0], s: [0.64, 0.64, 0.64], c: 'main', k: 0.45 }] },
      { id: 'cube', name: 'CUBE', upright: true, shapes: [{ t: 'block', p: [0, 0, 0], s: [0.85, 0.85, 0.85], round: 0.35, c: 'main', k: 0.2 }] },
      { id: 'ghost', name: 'GHOST', upright: true, shapes: [
        { t: 'ball', p: [0, 0.25, 0], s: [0.85, 0.9, 0.85], c: 'main', k: 0.2 },
        { t: 'cone', p: [0, -0.55, 0], s: [1.0, 0.55, 0.7], c: 'main', k: 0.3 },
        { t: 'ball', p: [0.62, -1.08, 0.5], s: [0.26, 0.2, 0.26], c: 'main', k: 0.15 },
        { t: 'ball', p: [-0.62, -1.08, 0.5], s: [0.26, 0.2, 0.26], c: 'main', k: 0.15 },
        { t: 'ball', p: [0, -1.08, -0.78], s: [0.26, 0.2, 0.26], c: 'main', k: 0.15 }] },
      { id: 'bean', name: 'BEAN', upright: true, shapes: [
        { t: 'ball', p: [-0.4, -0.1, 0], s: [0.72, 0.8, 0.72], c: 'main', k: 0.2 },
        { t: 'ball', p: [0.45, 0.15, 0], s: [0.66, 0.74, 0.66], c: 'main', k: 0.5 }] },
      { id: 'drop', name: 'DROP', upright: true, shapes: [
        { t: 'ball', p: [0, -0.3, 0], s: [0.95, 0.9, 0.95], c: 'main', k: 0.2 },
        { t: 'cone', p: [0, 0.75, 0], s: [0.62, 0.6, 0.02], c: 'main', k: 0.45 }] }
    ] },

    { id: 'eyes', name: 'EYES', spot: [0.33, 0.33, 1], parts: [
      { id: 'eye', name: 'ROUND', pair: true, shapes: eye(0.19, 0.02) },
      { id: 'bigeye', name: 'BIG', pair: true, shapes: eye(0.27, -0.02, '#3fa9f5') },
      { id: 'cyclops', name: 'ONE BIG', spot: [0, 0.35, 1], shapes: eye(0.42, -0.1, '#7ed957') },
      { id: 'sleepy', name: 'SLEEPY', pair: true, col: 'body', shapes: eye(0.19, 0.02).concat([
        { t: 'ball', p: [0, 0.075, 0.035], s: [0.205, 0.15, 0.205], c: 'main', k: 0.015 }]) },
      { id: 'angry', name: 'GRUMPY', pair: true, shapes: eye(0.18, 0.02).concat([
        { t: 'block', p: [-0.02, 0.24, 0.12], s: [0.2, 0.045, 0.06], r: [0, 0, -18], round: 0.6, c: INK, k: 0.02 }]) },
      { id: 'stalk', name: 'STALK', pair: true, col: 'body', shapes: [
        { t: 'noodle', p: [0, 0.1, 0.25], s: [0.06, 0.25, 0.06], r: rx(70), c: 'main', k: 0.12 }].concat(eye(0.16, 0.5).map((s) => {
          const o = Object.assign({}, s); o.p = [s.p[0], s.p[1] + 0.2, s.p[2]]; if (o.ec) o.ec = [0, 0.2, 0.5]; o.k = s.c === W ? 0.06 : s.k; return o; })) }
    ] },

    { id: 'mouth', name: 'MOUTH', spot: [0, -0.18, 1], parts: [
      { id: 'smile', name: 'SMILE', col: 'body', shapes: [
        { t: 'ball', p: [0, 0, 0], s: [0.32, 0.15, 0.3], c: '#5a1428', carve: true, k: 0.04 },
        { t: 'ball', p: [0, 0.1, -0.02], s: [0.3, 0.12, 0.26], c: 'main', k: 0.05 },
        { t: 'block', p: [-0.07, 0.01, -0.03], s: [0.045, 0.05, 0.05], round: 0.5, c: W, k: 0.01 },
        { t: 'block', p: [0.07, 0.01, -0.03], s: [0.045, 0.05, 0.05], round: 0.5, c: W, k: 0.01 }] },
      { id: 'grin', name: 'BIG GRIN', col: 'body', shapes: [
        { t: 'ball', p: [0, 0, 0], s: [0.42, 0.22, 0.34], c: '#5a1428', carve: true, k: 0.04 },
        { t: 'ball', p: [0, 0.16, -0.02], s: [0.4, 0.14, 0.3], c: 'main', k: 0.05 },
        { t: 'ball', p: [0, -0.1, -0.1], s: [0.17, 0.08, 0.15], c: '#ff6f91', k: 0.02 }] },
      { id: 'fangs', name: 'FANGS', col: 'body', shapes: [
        { t: 'ball', p: [0, 0, 0], s: [0.34, 0.16, 0.3], c: '#5a1428', carve: true, k: 0.04 },
        { t: 'ball', p: [0, 0.11, -0.02], s: [0.32, 0.12, 0.26], c: 'main', k: 0.05 },
        { t: 'cone', p: [-0.13, -0.02, 0.01], s: [0.006, 0.075, 0.05], c: W, k: 0.01 },
        { t: 'cone', p: [0.13, -0.02, 0.01], s: [0.006, 0.075, 0.05], c: W, k: 0.01 }] },
      { id: 'toothy', name: 'TOOTHY', shapes: [
        { t: 'ball', p: [0, 0, 0], s: [0.36, 0.17, 0.3], c: '#5a1428', carve: true, k: 0.04 },
        { t: 'block', p: [-0.15, 0.1, -0.02], s: [0.045, 0.05, 0.05], round: 0.5, c: W, k: 0.01 },
        { t: 'block', p: [-0.05, 0.11, -0.01], s: [0.045, 0.05, 0.05], round: 0.5, c: W, k: 0.01 },
        { t: 'block', p: [0.05, 0.11, -0.01], s: [0.045, 0.05, 0.05], round: 0.5, c: W, k: 0.01 },
        { t: 'block', p: [0.15, 0.1, -0.02], s: [0.045, 0.05, 0.05], round: 0.5, c: W, k: 0.01 },
        { t: 'block', p: [-0.1, -0.1, -0.02], s: [0.045, 0.05, 0.05], round: 0.5, c: W, k: 0.01 },
        { t: 'block', p: [0, -0.11, -0.01], s: [0.045, 0.05, 0.05], round: 0.5, c: W, k: 0.01 },
        { t: 'block', p: [0.1, -0.1, -0.02], s: [0.045, 0.05, 0.05], round: 0.5, c: W, k: 0.01 }] },
      { id: 'oh', name: 'OH!', shapes: [{ t: 'ball', p: [0, 0, 0], s: [0.14, 0.18, 0.26], c: '#5a1428', carve: true, k: 0.04 }] },
      { id: 'beak', name: 'BEAK', col: '#ffa53a', shapes: [
        { t: 'cone', p: [0, 0.03, 0.14], s: [0.17, 0.16, 0.01], r: rx(90), c: 'main', k: 0.04 },
        { t: 'cone', p: [0, -0.08, 0.08], s: [0.11, 0.1, 0.01], r: rx(100), c: 'dark', k: 0.02 }] }
    ] },

    { id: 'nose', name: 'NOSE', spot: [0, 0.05, 1], parts: [
      { id: 'button', name: 'BUTTON', col: '#ff6b8b', shapes: [{ t: 'ball', p: [0, 0, 0.05], s: [0.12, 0.1, 0.11], c: 'main', k: 0.04 }] },
      { id: 'snout', name: 'SNOUT', col: PINK, shapes: [
        { t: 'can', p: [0, 0, 0.06], s: [0.17, 0.07, 0.17], r: rx(90), round: 0.6, c: 'main', k: 0.05 },
        { t: 'ball', p: [-0.055, 0, 0.14], s: [0.03, 0.045, 0.05], c: '#7a2040', carve: true, k: 0.01 },
        { t: 'ball', p: [0.055, 0, 0.14], s: [0.03, 0.045, 0.05], c: '#7a2040', carve: true, k: 0.01 }] },
      { id: 'long', name: 'LONG', col: 'body', shapes: [
        { t: 'noodle', p: [0, -0.02, 0.24], s: [0.07, 0.22, 0.07], r: rx(95), c: 'main', k: 0.08 },
        { t: 'ball', p: [0, -0.06, 0.47], s: [0.1, 0.1, 0.1], c: 'main', k: 0.06 }] },
      { id: 'triangle', name: 'TRIANGLE', col: '#3a2030', shapes: [{ t: 'cone', p: [0, 0, 0.05], s: [0.11, 0.07, 0.01], r: rx(90), c: 'main', k: 0.02 }] },
      { id: 'whiskers', name: 'WHISKERS', col: '#ff8fab', shapes: [
        { t: 'ball', p: [0, 0, 0.04], s: [0.09, 0.07, 0.08], c: 'main', k: 0.03 },
        { t: 'noodle', p: [0.27, 0.02, 0.0], s: [0.01, 0.2, 0.01], r: [0, 0, 84], c: INK, k: 0.004 },
        { t: 'noodle', p: [0.27, -0.06, 0.0], s: [0.01, 0.2, 0.01], r: [0, 0, 100], c: INK, k: 0.004 },
        { t: 'noodle', p: [-0.27, 0.02, 0.0], s: [0.01, 0.2, 0.01], r: [0, 0, -84], c: INK, k: 0.004 },
        { t: 'noodle', p: [-0.27, -0.06, 0.0], s: [0.01, 0.2, 0.01], r: [0, 0, -100], c: INK, k: 0.004 }] }
    ] },

    { id: 'ears', name: 'EARS', spot: [0.72, 0.7, 0.05], parts: [
      { id: 'cat', name: 'CAT', pair: true, face: 'front', col: 'body', shapes: [
        { t: 'cone', p: [0, 0, 0.12], s: [0.22, 0.19, 0.015], r: rx(90), c: 'main', k: 0.06 },
        { t: 'cone', p: [-0.07, 0, 0.11], s: [0.12, 0.14, 0.01], r: rx(90), c: PINK, k: 0.01 }] },
      { id: 'bunny', name: 'BUNNY', pair: true, face: 'front', col: 'body', shapes: [
        { t: 'ball', p: [0, 0, 0.42], s: [0.08, 0.15, 0.48], c: 'main', k: 0.06 },
        { t: 'ball', p: [-0.05, 0, 0.45], s: [0.04, 0.09, 0.37], c: PINK, k: 0.01 }] },
      { id: 'mouse', name: 'ROUND', pair: true, face: 'front', col: 'body', shapes: [
        { t: 'ball', p: [0, 0, 0.2], s: [0.07, 0.3, 0.3], c: 'main', k: 0.06 },
        { t: 'ball', p: [-0.045, 0, 0.21], s: [0.035, 0.2, 0.2], c: PINK, k: 0.01 }] },
      { id: 'pointy', name: 'POINTY', pair: true, col: 'body', shapes: [{ t: 'cone', p: [0, 0, 0.28], s: [0.14, 0.32, 0.008], r: rx(90), c: 'main', k: 0.06 }] },
      { id: 'fin', name: 'FIN', pair: true, face: 'front', col: '#4cc9f0', shapes: [
        { t: 'ball', p: [0, 0.1, 0.24], s: [0.04, 0.28, 0.33], r: rx(-30), c: 'main', k: 0.05 }] }
    ] },

    { id: 'horns', name: 'HORNS', spot: [0.38, 1, 0.1], parts: [
      { id: 'horn', name: 'HORN', pair: true, col: IVORY, shapes: [{ t: 'cone', p: [0, 0, 0.22], s: [0.12, 0.25, 0.008], r: rx(90), c: 'main', k: 0.05 }] },
      { id: 'curly', name: 'CURLY', pair: true, col: IVORY, shapes: [
        { t: 'cone', p: [0, 0, 0.12], s: [0.12, 0.13, 0.09], r: rx(90), c: 'main', k: 0.05 },
        { t: 'cone', p: [0, 0.07, 0.3], s: [0.09, 0.1, 0.055], r: rx(55), c: 'main', k: 0.03 },
        { t: 'cone', p: [0, 0.2, 0.39], s: [0.056, 0.09, 0.006], r: rx(20), c: 'main', k: 0.03 }] },
      { id: 'unicorn', name: 'UNICORN', spot: [0, 0.75, 0.66], col: GOLD, shapes: [
        { t: 'cone', p: [0, 0, 0.42], s: [0.1, 0.45, 0.006], r: rx(90), c: 'main', k: 0.05 },
        { t: 'donut', p: [0, 0, 0.12], s: [0.085, 0.022, 0.022], r: rx(90), c: W, k: 0.01 },
        { t: 'donut', p: [0, 0, 0.32], s: [0.065, 0.018, 0.018], r: rx(90), c: W, k: 0.01 },
        { t: 'donut', p: [0, 0, 0.52], s: [0.04, 0.014, 0.014], r: rx(90), c: W, k: 0.01 }] },
      { id: 'antenna', name: 'ANTENNA', pair: true, col: '#ff4d6d', shapes: [
        { t: 'noodle', p: [0, 0, 0.25], s: [0.025, 0.25, 0.025], r: rx(90), c: '#333344', k: 0.04 },
        { t: 'ball', p: [0, 0, 0.55], s: [0.08, 0.08, 0.08], c: 'main', k: 0.02 }] },
      { id: 'nubs', name: 'NUBS', pair: true, col: IVORY, shapes: [{ t: 'ball', p: [0, 0, 0.06], s: [0.1, 0.1, 0.13], c: 'main', k: 0.05 }] },
      { id: 'antler', name: 'ANTLERS', pair: true, col: '#8a5a36', shapes: [
        { t: 'noodle', p: [0, 0, 0.24], s: [0.04, 0.24, 0.04], r: rx(90), c: 'main', k: 0.05 },
        { t: 'noodle', p: [0, 0.09, 0.24], s: [0.03, 0.1, 0.03], r: rx(30), c: 'main', k: 0.03 },
        { t: 'noodle', p: [0, 0.08, 0.44], s: [0.03, 0.1, 0.03], r: rx(45), c: 'main', k: 0.03 }] }
    ] },

    { id: 'arms', name: 'ARMS', spot: [1, -0.15, 0.15], parts: [
      { id: 'arm', name: 'NOODLE', pair: true, col: 'body', shapes: [
        { t: 'noodle', p: [0, -0.11, 0.29], s: [0.09, 0.3, 0.09], r: rx(110), c: 'main', k: 0.1 },
        { t: 'ball', p: [0, -0.22, 0.6], s: [0.13, 0.13, 0.13], c: 'main', k: 0.06 }] },
      { id: 'wave', name: 'WAVING', pair: true, col: 'body', shapes: [
        { t: 'noodle', p: [0, 0, 0.24], s: [0.085, 0.24, 0.085], r: rx(90), c: 'main', k: 0.1 },
        { t: 'noodle', p: [0, 0.22, 0.5], s: [0.08, 0.2, 0.08], r: rx(10), c: 'main', k: 0.08 },
        { t: 'ball', p: [0, 0.48, 0.55], s: [0.13, 0.13, 0.13], c: 'main', k: 0.06 }] },
      { id: 'claw', name: 'CLAWS', pair: true, col: 'body', shapes: [
        { t: 'noodle', p: [0, -0.11, 0.29], s: [0.09, 0.3, 0.09], r: rx(110), c: 'main', k: 0.1 },
        { t: 'ball', p: [0, -0.22, 0.6], s: [0.14, 0.12, 0.14], c: 'main', k: 0.06 },
        { t: 'cone', p: [0.06, -0.26, 0.78], s: [0.04, 0.07, 0.004], r: rx(110), c: IVORY, k: 0.01 },
        { t: 'cone', p: [-0.06, -0.26, 0.78], s: [0.04, 0.07, 0.004], r: rx(110), c: IVORY, k: 0.01 },
        { t: 'cone', p: [0, -0.18, 0.79], s: [0.04, 0.07, 0.004], r: rx(100), c: IVORY, k: 0.01 }] },
      { id: 'tentacle', name: 'TENTACLE', pair: true, col: 'body', shapes: chain(6, [0, 0, 0.1], [0, -0.55, 0.75], 0.25, 0.14, 0.05, 'main') },
      { id: 'wing', name: 'WING', pair: true, face: 'front', col: 'body', shapes: [
        { t: 'ball', p: [0, 0.18, 0.38], s: [0.05, 0.3, 0.46], r: rx(-25), c: 'main', k: 0.08 },
        { t: 'ball', p: [0, -0.05, 0.42], s: [0.045, 0.2, 0.38], r: rx(-5), c: 'main', k: 0.06 }] },
      { id: 'mitten', name: 'BIG HANDS', pair: true, col: 'body', shapes: [
        { t: 'noodle', p: [0, -0.06, 0.17], s: [0.08, 0.17, 0.08], r: rx(105), c: 'main', k: 0.1 },
        { t: 'ball', p: [0, -0.14, 0.44], s: [0.2, 0.18, 0.17], c: 'main', k: 0.06 },
        { t: 'ball', p: [0, 0.03, 0.4], s: [0.07, 0.1, 0.07], c: 'main', k: 0.05 }] }
    ] },

    { id: 'legs', name: 'LEGS', spot: [0.45, -1, 0.15], parts: [
      { id: 'stubby', name: 'STUBBY', pair: true, upright: true, col: 'body', shapes: [
        { t: 'can', p: [0, -0.1, 0], s: [0.17, 0.2, 0.17], round: 0.5, c: 'main', k: 0.12 },
        { t: 'ball', p: [0, -0.3, 0.07], s: [0.2, 0.1, 0.27], c: 'main', k: 0.06 }] },
      { id: 'long', name: 'LONG', pair: true, upright: true, col: 'body', shapes: [
        { t: 'noodle', p: [0, -0.3, 0], s: [0.07, 0.32, 0.07], c: 'main', k: 0.1 },
        { t: 'ball', p: [0, -0.66, 0.06], s: [0.15, 0.07, 0.22], c: '#e63946', k: 0.04 }] },
      { id: 'boot', name: 'BOOTS', pair: true, upright: true, col: 'body', shapes: [
        { t: 'can', p: [0, -0.12, 0], s: [0.15, 0.2, 0.15], round: 0.4, c: 'main', k: 0.1 },
        { t: 'block', p: [0, -0.35, 0.06], s: [0.16, 0.1, 0.24], round: 0.6, c: '#5b3a29', k: 0.03 }] },
      { id: 'tentleg', name: 'TENTACLE', pair: true, upright: true, col: 'body', shapes: chain(5, [0, 0, 0], [0.25, -0.55, 0.1], -0.05, 0.15, 0.06, 'main') },
      { id: 'wheel', name: 'WHEEL', pair: true, upright: true, col: '#ffcc33', shapes: [
        { t: 'noodle', p: [0, -0.12, 0], s: [0.06, 0.12, 0.06], c: '#888899', k: 0.05 },
        { t: 'donut', p: [0.02, -0.3, 0], s: [0.2, 0.08, 0.08], r: [0, 0, 90], c: '#2b2b33', k: 0.02 },
        { t: 'can', p: [0.02, -0.3, 0], s: [0.12, 0.05, 0.12], r: [0, 0, 90], round: 0.5, c: 'main', k: 0.02 }] },
      { id: 'bird', name: 'BIRD', pair: true, upright: true, col: '#ffa53a', shapes: [
        { t: 'noodle', p: [0, -0.25, 0], s: [0.035, 0.26, 0.035], c: 'main', k: 0.06 },
        { t: 'noodle', p: [0, -0.52, 0.12], s: [0.03, 0.12, 0.03], r: rx(80), c: 'main', k: 0.03 },
        { t: 'noodle', p: [0.08, -0.52, 0.1], s: [0.03, 0.11, 0.03], r: [80, 35, 0], c: 'main', k: 0.03 },
        { t: 'noodle', p: [-0.08, -0.52, 0.1], s: [0.03, 0.11, 0.03], r: [80, -35, 0], c: 'main', k: 0.03 }] }
    ] },

    { id: 'tail', name: 'TAIL', spot: [0, -0.3, -1], parts: [
      { id: 'noodletail', name: 'NOODLE', col: 'body', shapes: [
        { t: 'noodle', p: [0, 0.17, 0.3], s: [0.07, 0.32, 0.07], r: rx(60), c: 'main', k: 0.1 },
        { t: 'ball', p: [0, 0.34, 0.58], s: [0.1, 0.1, 0.1], c: 'main', k: 0.05 }] },
      { id: 'puff', name: 'PUFF', col: W, shapes: [{ t: 'ball', p: [0, 0, 0.12], s: [0.2, 0.2, 0.2], c: 'main', k: 0.05 }] },
      { id: 'dragon', name: 'DRAGON', col: 'body', shapes: chain(6, [0, 0, 0.1], [0, 0.35, 0.9], -0.2, 0.15, 0.05, 'main').concat([
        { t: 'cone', p: [0, 0.48, 1.0], s: [0.12, 0.1, 0.005], r: rx(70), c: '#ffcc33', k: 0.03 },
        { t: 'cone', p: [0, 0.12, 0.42], s: [0.06, 0.08, 0.005], c: '#ffcc33', k: 0.02 },
        { t: 'cone', p: [0, 0.14, 0.64], s: [0.05, 0.07, 0.005], c: '#ffcc33', k: 0.02 }]) },
      { id: 'curlytail', name: 'CURLY', col: PINK, shapes: [
        { t: 'donut', p: [0, 0.06, 0.2], s: [0.12, 0.035, 0.035], r: [0, 0, 90], c: 'main', k: 0.04 }] },
      { id: 'fishtail', name: 'FISH', face: 'front', col: 'body', shapes: [
        { t: 'noodle', p: [0, 0, 0.18], s: [0.08, 0.16, 0.08], r: rx(90), c: 'main', k: 0.1 },
        { t: 'ball', p: [0, 0.18, 0.45], s: [0.04, 0.24, 0.12], r: rx(-35), c: 'main', k: 0.06 },
        { t: 'ball', p: [0, -0.18, 0.45], s: [0.04, 0.24, 0.12], r: rx(35), c: 'main', k: 0.06 }] }
    ] },

    { id: 'spikes', name: 'BUMPS', spot: [0, 0.75, -0.66], parts: [
      { id: 'spikes', name: 'SPIKES', col: GOLD, shapes: [-0.42, -0.14, 0.14, 0.42].map((y, i) => (
        { t: 'cone', p: [0, y, 0.08 + (i === 1 || i === 2 ? 0.04 : 0)], s: [0.12, 0.13 + (i === 1 || i === 2 ? 0.05 : 0), 0.006], r: rx(90), c: 'main', k: 0.04 })) },
      { id: 'bumps', name: 'BUMPS', col: 'body', shapes: [[0, 0, 0.14], [0.3, 0.18, 0.1], [-0.28, 0.12, 0.11], [0.15, -0.3, 0.09], [-0.2, -0.25, 0.1]].map(([x, y, r]) => (
        { t: 'ball', p: [x, y, -(1 - Math.sqrt(1 - x * x - y * y)) + r * 0.3], s: [r, r, r], c: 'dark', k: 0.06 })) },
      { id: 'spots', name: 'SPOTS', col: '#fff3b0', shapes: spots([[0, 0, 0.14], [0.32, 0.2, 0.1], [-0.3, 0.14, 0.11], [0.16, -0.32, 0.09], [-0.22, -0.26, 0.12], [0.42, -0.1, 0.07]], 'main') },
      { id: 'fur', name: 'HAIR', col: 'dark', shapes: [-30, -12, 6, 24].map((a, i) => (
        { t: 'noodle', p: [Math.sin(a * Math.PI / 180) * 0.18, (i % 2) * 0.05, 0.16], s: [0.04, 0.17, 0.04], r: [90, a, 0], c: 'main', k: 0.05 })) },
      { id: 'mohawk', name: 'MOHAWK', col: '#ff4fd8', shapes: [-0.45, -0.22, 0, 0.22, 0.45].map((y) => (
        { t: 'ball', p: [0, y, 0.12], s: [0.05, 0.12, 0.2], c: 'main', k: 0.06 })) },
      { id: 'shell', name: 'SHELL', col: '#52b788', shapes: [
        { t: 'ball', p: [0, 0, 0], s: [0.72, 0.72, 0.36], c: 'main', k: 0.04 }].concat(spots([[0, 0, 0.2], [0.38, 0.2, 0.15], [-0.38, 0.2, 0.15], [0.3, -0.35, 0.14], [-0.3, -0.35, 0.14]], 'dark').map((s) => {
          const o = Object.assign({}, s); o.p = [s.p[0], s.p[1], 0.33 - (0.36 - 0.36 * Math.sqrt(Math.max(0, 1 - (s.p[0] * s.p[0] + s.p[1] * s.p[1]) / 0.52)))]; return o; })) }
    ] },

    { id: 'hats', name: 'HATS', spot: [0, 1, 0], parts: [
      { id: 'party', name: 'PARTY', upright: true, col: '#7b2ff7', shapes: [
        { t: 'cone', p: [0, 0.3, 0], s: [0.3, 0.36, 0.01], c: 'main', k: 0.03 },
        { t: 'ball', p: [0, 0.68, 0], s: [0.08, 0.08, 0.08], c: W, k: 0.02 }] },
      { id: 'tophat', name: 'TOP HAT', upright: true, col: '#22202a', shapes: [
        { t: 'can', p: [0, 0.04, 0], s: [0.44, 0.025, 0.44], round: 0.4, c: 'main', k: 0.03 },
        { t: 'can', p: [0, 0.3, 0], s: [0.27, 0.26, 0.27], round: 0.15, c: 'main', k: 0.02 },
        { t: 'can', p: [0, 0.1, 0], s: [0.275, 0.04, 0.275], round: 0.2, c: '#e63946', k: 0.005 }] },
      { id: 'crown', name: 'CROWN', upright: true, col: GOLD, shapes: [
        { t: 'donut', p: [0, 0.05, 0], s: [0.28, 0.055, 0.055], c: 'main', k: 0.03 }].concat([0, 72, 144, 216, 288].map((a) => {
          const r = a * Math.PI / 180; return { t: 'cone', p: [Math.sin(r) * 0.28, 0.17, Math.cos(r) * 0.28], s: [0.065, 0.11, 0.005], c: 'main', k: 0.02 }; }), [
          { t: 'ball', p: [0, 0.06, 0.33], s: [0.045, 0.045, 0.03], c: '#e63946', k: 0.004 }]) },
      { id: 'bow', name: 'BOW', upright: true, col: '#ff5d8f', shapes: [
        { t: 'cone', p: [-0.17, 0.08, 0], s: [0.02, 0.16, 0.14], r: [0, 0, 90], c: 'main', k: 0.02 },
        { t: 'cone', p: [0.17, 0.08, 0], s: [0.02, 0.16, 0.14], r: [0, 0, -90], c: 'main', k: 0.02 },
        { t: 'ball', p: [0, 0.08, 0], s: [0.07, 0.07, 0.07], c: 'dark', k: 0.02 }] },
      { id: 'viking', name: 'VIKING', upright: true, col: '#9aa3b5', shapes: [
        { t: 'ball', p: [0, 0.02, 0], s: [0.55, 0.36, 0.55], c: 'main', k: 0.03 },
        { t: 'cone', p: [0.5, 0.3, 0], s: [0.1, 0.25, 0.006], r: [0, 0, -50], c: IVORY, k: 0.03 },
        { t: 'cone', p: [-0.5, 0.3, 0], s: [0.1, 0.25, 0.006], r: [0, 0, 50], c: IVORY, k: 0.03 }] },
      { id: 'beanie', name: 'BEANIE', upright: true, col: '#ff9f1c', shapes: [
        { t: 'ball', p: [0, 0.02, 0], s: [0.56, 0.4, 0.56], c: 'main', k: 0.03 },
        { t: 'donut', p: [0, -0.06, 0], s: [0.52, 0.07, 0.07], c: 'dark', k: 0.03 },
        { t: 'ball', p: [0, 0.48, 0], s: [0.13, 0.13, 0.13], c: W, k: 0.04 }] },
      { id: 'propeller', name: 'PROPELLER', upright: true, col: '#3a86ff', shapes: [
        { t: 'ball', p: [0, 0.02, 0], s: [0.45, 0.25, 0.45], c: 'main', k: 0.03 },
        { t: 'noodle', p: [0, 0.32, 0], s: [0.025, 0.1, 0.025], c: '#888899', k: 0.02 },
        { t: 'ball', p: [0, 0.44, 0], s: [0.38, 0.025, 0.08], c: '#ffcc33', k: 0.02, role: 'spin' },
        { t: 'ball', p: [0, 0.44, 0], s: [0.08, 0.025, 0.38], c: '#e63946', k: 0.02, role: 'spin' }] }
    ] }
  ];
  CATS.forEach((c) => c.parts.forEach((p) => { p.cat = c.id; }));
  const BY = {}; CATS.forEach((c) => c.parts.forEach((p) => { BY[c.id + '/' + p.id] = p; }));

  window.DreamClayParts = { SHAPES, CATS, BY };
})();
