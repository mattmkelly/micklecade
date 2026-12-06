// DreamDraw lessons (window.DrawLessons). Plain data + a few helpers, no modules.
//
// Every drawing is made of ops on a 400 x 300 board (y goes down). A step adds ops; the board animates them.
//   ['c', cx, cy, r]                    circle
//   ['e', cx, cy, rx, ry, rot]          ellipse (rot in degrees, optional)
//   ['a', cx, cy, r, a0, a1]            arc of a circle, degrees, 0 = right, 90 = DOWN
//   ['ea', cx, cy, rx, ry, a0, a1, rot] arc of an ellipse
//   ['l', x, y, x, y, ...]              open line through points
//   ['p', x, y, x, y, ...]              closed shape through points
//   ['s', x, y, ...] / ['sp', ...]      smooth curve through points / closed smooth shape
//   ['r', x, y, w, h] / ['rr', x, y, w, h, rad]   box / rounded box
//   ['d', x, y, r]                      a filled dot
//   ['m', [[x, y, ...], ...]]           several open lines (made by peek() and tube())
// Wrappers:
//   ['G', op]                light guide line (the "draw lightly" pencil); hidden from a step with erase: true on
//   ['K', colour, op]        a coloured line
//   ['F', colour, op, z]     fill only (no line), z orders fills (default 0)
//   ['T', alpha, op, z]      grey shading, alpha 0..1 (default z 1)
//   ['SH', op]               soft cast shadow on the ground (drawn under everything)
//   ['SPH', cx, cy, r, lightDeg, colour, mode, z]   a shaded ball; lightDeg = where the light comes from
//                            (225 = upper left); mode 'full' adds core shadow + reflected light
//   ['CYL', x0, x1, yTop, yBot, ry, colour]         a shaded cylinder (light from the left)
// Flipbook lessons have frames: [[ops], [ops], ...] and steps that each point at a frame.
(function () {
  'use strict';
  const R = (d) => d * Math.PI / 180;

  function rays(cx, cy, r1, r2, n, start) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = R((start || 0) + i * 360 / n);
      out.push(['l', +(cx + Math.cos(a) * r1).toFixed(1), +(cy + Math.sin(a) * r1).toFixed(1), +(cx + Math.cos(a) * r2).toFixed(1), +(cy + Math.sin(a) * r2).toFixed(1)]);
    }
    return out;
  }
  function star(cx, cy, r) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = R(-90 + i * 36), rr = i % 2 ? r * 0.45 : r;
      pts.push(+(cx + Math.cos(a) * rr).toFixed(1), +(cy + Math.sin(a) * rr).toFixed(1));
    }
    return ['p'].concat(pts);
  }
  // the parts of a circle you can still see when other circles sit in front of it (OVERLAPPING)
  function peek(cx, cy, r, occ) {
    const polys = []; let cur = null;
    for (let k = 0; k <= 144; k++) {
      const a = R(k * 2.5), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      const hid = occ.some((o) => (x - o[0]) * (x - o[0]) + (y - o[1]) * (y - o[1]) < o[2] * o[2]);
      if (hid) { cur = null; continue; }
      if (!cur) { cur = []; polys.push(cur); }
      cur.push(+x.toFixed(1), +y.toFixed(1));
    }
    // join the run that wraps past 0 degrees
    if (polys.length > 1) {
      const f = polys[0], l = polys[polys.length - 1];
      if (Math.abs(f[0] - l[l.length - 2]) < 0.5 && Math.abs(f[1] - l[l.length - 1]) < 0.5) { polys[0] = l.concat(f.slice(2)); polys.pop(); }
    }
    return ['m', polys];
  }
  // a bendy tube (arm, leg) around a centre line: two sides + a round end
  function tube(pts, w) {
    const L = [], Rr = [], n = pts.length, h = w / 2;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      L.push(+(pts[i][0] - dy * h).toFixed(1), +(pts[i][1] + dx * h).toFixed(1));
      Rr.push(+(pts[i][0] + dy * h).toFixed(1), +(pts[i][1] - dx * h).toFixed(1));
    }
    return ['m', [L, Rr]];
  }
  function smoothPts(pts) { return pts.reduce((a, p) => a.concat([p[0], p[1]]), []); }
  // a lollipop tree standing at (x, yb), s tall
  function tree(x, yb, s) {
    const top = yb - s * 0.6;
    return [['l', x, yb, x, +top.toFixed(1)], ['c', x, +(top - s * 0.32).toFixed(1), +(s * 0.34).toFixed(1)]];
  }
  function treeFill(x, yb, s, col) { const top = yb - s * 0.6; return ['F', col, ['c', x, +(top - s * 0.32).toFixed(1), +(s * 0.34).toFixed(1)]]; }

  // ================================================================== ROOM 1: SHAPE ZOO (ages 4+)
  const zoo = [
    { id: 'sun', name: 'SUNNY SUN', word: 'CIRCLE + LINES', steps: [
      { say: 'Draw a big circle in the middle.', d: [['c', 200, 150, 60]] },
      { say: 'Add short lines all the way around. That is the sunshine!', d: rays(200, 150, 74, 104, 12) },
      { say: 'Two dots for eyes.', d: [['d', 180, 135, 6], ['d', 220, 135, 6]] },
      { say: 'A curvy line for a big smile.', d: [['a', 200, 152, 28, 25, 155]] },
      { say: 'Color it in! Sunny yellow and orange.', color: true, d: [['F', '#facc15', ['c', 200, 150, 60]]].concat(rays(200, 150, 74, 104, 12).map((o) => ['K', '#f97316', o])) }
    ] },
    { id: 'cat', name: 'KITTY CAT', word: 'CIRCLE + TRIANGLES', steps: [
      { say: 'Start with a circle for the head.', d: [['c', 200, 118, 50]] },
      { say: 'Two pointy triangle ears on top.', d: [['l', 157, 93, 160, 50, 187, 70], ['l', 243, 93, 240, 50, 213, 70]] },
      { say: 'Dot, dot for eyes. A little triangle nose. A curly mouth.', d: [['d', 182, 110, 6], ['d', 218, 110, 6], ['p', 194, 126, 206, 126, 200, 134], ['s', 188, 140, 194, 145, 200, 136, 206, 145, 212, 140]] },
      { say: 'Whiskers! Three lines on each side... or two.', d: [['l', 174, 130, 138, 124], ['l', 174, 137, 138, 142], ['l', 226, 130, 262, 124], ['l', 226, 137, 262, 142]] },
      { say: 'A big round body under the head, and two little feet.', d: [['s', 168, 158, 156, 200, 164, 248, 200, 260, 236, 248, 244, 200, 232, 158], ['a', 183, 256, 13, 0, 180], ['a', 217, 256, 13, 0, 180]] },
      { say: 'A curly tail.', d: [['s', 240, 238, 276, 232, 290, 204, 278, 180]] },
      { say: 'Color your kitty any color you like!', color: true, d: [['F', '#fdba74', ['sp', 168, 158, 156, 200, 164, 248, 200, 260, 236, 248, 244, 200, 232, 158]], ['F', '#fdba74', ['c', 200, 118, 50]], ['F', '#fdba74', ['p', 157, 93, 160, 50, 187, 70]], ['F', '#fdba74', ['p', 243, 93, 240, 50, 213, 70]], ['F', '#f9a8d4', ['p', 194, 126, 206, 126, 200, 134]]] }
    ] },
    { id: 'fish', name: 'SWISHY FISH', word: 'OVAL + TRIANGLE', steps: [
      { say: 'Draw a long oval. That is an egg shape lying down.', d: [['e', 190, 150, 90, 55]] },
      { say: 'A triangle tail on the end.', d: [['l', 276, 138, 340, 98, 340, 202, 276, 162]] },
      { say: 'A circle eye with a dot inside, and a little smile.', d: [['c', 135, 135, 12], ['d', 138, 135, 5], ['a', 124, 158, 14, 30, 120]] },
      { say: 'A curvy fin on top.', d: [['s', 170, 97, 196, 70, 226, 100]] },
      { say: 'Scales! Little curves like the letter C.', d: [[185, 135], [185, 165], [212, 122], [212, 150], [212, 178], [239, 138], [239, 166]].map((p) => ['a', p[0], p[1], 13, 100, 260]) },
      { say: 'Bubbles: circles big and small.', d: [['c', 72, 92, 8], ['c', 56, 62, 11], ['c', 76, 34, 6]] },
      { say: 'Color it in!', color: true, d: [['F', '#fb923c', ['e', 190, 150, 90, 55]], ['F', '#f97316', ['p', 276, 138, 340, 98, 340, 202, 276, 162], -1], ['F', '#fde047', ['c', 135, 135, 12]], ['F', '#bae6fd', ['c', 72, 92, 8]], ['F', '#bae6fd', ['c', 56, 62, 11]], ['F', '#bae6fd', ['c', 76, 34, 6]]] }
    ] },
    { id: 'bug', name: 'LADYBUG', word: 'CIRCLES + DOTS', steps: [
      { say: 'A big circle for the body.', d: [['c', 200, 170, 80]] },
      { say: 'A half circle on top for the head.', d: [['a', 200, 95, 38, 173, 367]] },
      { say: 'A straight line down the middle. Now it has wings!', d: [['l', 200, 92, 200, 250]] },
      { say: 'Big dots on the wings.', d: [['d', 160, 148, 13], ['d', 240, 148, 13], ['d', 163, 205, 10], ['d', 237, 205, 10], ['d', 188, 115, 7], ['d', 212, 115, 7]] },
      { say: 'Two curly feelers with dots on the ends.', d: [['s', 188, 60, 180, 40, 165, 30], ['d', 165, 30, 5], ['s', 212, 60, 220, 40, 235, 30], ['d', 235, 30, 5]] },
      { say: 'Six little legs, three on each side.', d: [['l', 125, 140, 100, 128], ['l', 121, 175, 94, 178], ['l', 128, 210, 105, 228], ['l', 275, 140, 300, 128], ['l', 279, 175, 306, 178], ['l', 272, 210, 295, 228]] },
      { say: 'Two white eyes, then color it red!', color: true, d: [['F', '#ef4444', ['c', 200, 170, 80]], ['F', '#1f2937', ['a', 200, 95, 38, 173, 367]], ['F', '#fff', ['c', 186, 80, 7], 2], ['F', '#fff', ['c', 214, 80, 7], 2], ['c', 186, 80, 7], ['c', 214, 80, 7]] }
    ] },
    { id: 'house', name: 'LITTLE HOUSE', word: 'SQUARE + TRIANGLE', steps: [
      { say: 'A big square for the walls.', d: [['r', 120, 130, 160, 130]] },
      { say: 'A triangle roof on top, like a hat.', d: [['l', 104, 131, 200, 55, 296, 131]] },
      { say: 'A tall rectangle door with a dot for the knob.', d: [['r', 180, 195, 40, 65], ['d', 211, 230, 3]] },
      { say: 'Two square windows with a cross in each.', d: [['r', 134, 152, 34, 34], ['l', 151, 152, 151, 186], ['l', 134, 169, 168, 169], ['r', 232, 152, 34, 34], ['l', 249, 152, 249, 186], ['l', 232, 169, 266, 169]] },
      { say: 'A chimney, and a squiggle of smoke.', d: [['l', 245, 91, 245, 62, 265, 62, 265, 107], ['s', 255, 54, 245, 41, 262, 28, 250, 12]] },
      { say: 'A line for the ground, and some grass.', d: [['l', 40, 260, 360, 260]].concat([60, 82, 300, 322, 344].map((x) => ['l', x, 260, x - 5, 248, x + 2, 260, x + 6, 247, x + 9, 260])) },
      { say: 'Color your house!', color: true, d: [['F', '#fca5a5', ['r', 120, 130, 160, 130]], ['F', '#b45309', ['p', 104, 131, 200, 55, 296, 131]], ['F', '#b45309', ['p', 245, 91, 245, 62, 265, 62, 265, 107]], ['F', '#60a5fa', ['r', 180, 195, 40, 65], 1], ['F', '#fde68a', ['r', 134, 152, 34, 34], 1], ['F', '#fde68a', ['r', 232, 152, 34, 34], 1]] }
    ] },
    { id: 'owl', name: 'NIGHT OWL', word: 'OVAL + CIRCLES', steps: [
      { say: 'A big tall oval for the body.', d: [['e', 200, 165, 75, 95]] },
      { say: 'Two pointy ear tufts.', d: [['l', 149, 95, 140, 58, 167, 80], ['l', 251, 95, 260, 58, 233, 80]] },
      { say: 'Two big circle eyes with dots. Owls have HUGE eyes!', d: [['c', 172, 125, 24], ['c', 228, 125, 24], ['d', 176, 128, 9], ['d', 224, 128, 9]] },
      { say: 'A little triangle beak.', d: [['p', 192, 148, 208, 148, 200, 165]] },
      { say: 'Curvy wings on the sides, and U shapes for feathers.', d: [['s', 136, 138, 150, 182, 176, 216], ['s', 264, 138, 250, 182, 224, 216]].concat([[188, 190], [212, 190], [200, 206], [186, 222], [214, 222]].map((p) => ['a', p[0], p[1], 8, 10, 170])) },
      { say: 'Little feet holding on to a branch.', d: [['l', 60, 266, 340, 266], ['l', 60, 280, 340, 280], ['l', 182, 256, 176, 272], ['l', 188, 258, 188, 274], ['l', 194, 256, 200, 272], ['l', 206, 256, 200, 272], ['l', 212, 258, 212, 274], ['l', 218, 256, 224, 272]] },
      { say: 'Color it in!', color: true, d: [['F', '#a16207', ['e', 200, 165, 75, 95]], ['F', '#a16207', ['p', 149, 95, 140, 58, 167, 80]], ['F', '#a16207', ['p', 251, 95, 260, 58, 233, 80]], ['F', '#fef3c7', ['c', 172, 125, 24], 1], ['F', '#fef3c7', ['c', 228, 125, 24], 1], ['F', '#f59e0b', ['p', 192, 148, 208, 148, 200, 165], 1], ['F', '#78350f', ['r', 60, 266, 280, 14]]] }
    ] },
    { id: 'robot', name: 'BEEP ROBOT', word: 'RECTANGLES', steps: [
      { say: 'A rectangle head with round corners.', d: [['rr', 160, 50, 80, 60, 8]] },
      { say: 'An antenna with a ball on top.', d: [['l', 200, 50, 200, 29], ['c', 200, 22, 7]] },
      { say: 'Circle eyes and a rectangle mouth with teeth.', d: [['c', 182, 76, 9], ['c', 218, 76, 9], ['r', 182, 92, 36, 9], ['l', 191, 92, 191, 101], ['l', 200, 92, 200, 101], ['l', 209, 92, 209, 101]] },
      { say: 'A short neck and a big box body.', d: [['r', 190, 110, 20, 10], ['r', 140, 120, 120, 95]] },
      { say: 'Buttons and a screen on the tummy.', d: [['c', 172, 148, 8], ['c', 172, 180, 8], ['r', 202, 138, 42, 30], ['l', 208, 156, 216, 146, 224, 160, 232, 148, 238, 154]] },
      { say: 'Bendy arms with claw hands.', d: [['l', 140, 135, 106, 168, 106, 198], ['a', 106, 210, 11, -60, 240], ['l', 260, 135, 294, 168, 294, 198], ['a', 294, 210, 11, -60, 240]] },
      { say: 'Two legs and big feet.', d: [['r', 158, 215, 22, 40], ['r', 220, 215, 22, 40], ['rr', 150, 255, 38, 14, 6], ['rr', 212, 255, 38, 14, 6]] },
      { say: 'Color your robot!', color: true, d: [['F', '#94a3b8', ['rr', 160, 50, 80, 60, 8]], ['F', '#94a3b8', ['r', 140, 120, 120, 95]], ['F', '#64748b', ['r', 158, 215, 22, 40]], ['F', '#64748b', ['r', 220, 215, 22, 40]], ['F', '#ef4444', ['c', 200, 22, 7]], ['F', '#86efac', ['r', 202, 138, 42, 30], 1], ['F', '#facc15', ['c', 172, 148, 8], 1], ['F', '#38bdf8', ['c', 172, 180, 8], 1]] }
    ] },
    { id: 'rocket', name: 'ZOOM ROCKET', word: 'CURVES + TRIANGLES', steps: [
      { say: 'A tall rocket shape: curve up to a point, and down the other side.', d: [['s', 170, 230, 166, 150, 176, 90, 200, 40, 224, 90, 234, 150, 230, 230], ['l', 170, 230, 230, 230]] },
      { say: 'A round window. Draw a circle inside a circle.', d: [['c', 200, 120, 18], ['c', 200, 120, 11]] },
      { say: 'Triangle fins on both sides.', d: [['l', 168, 186, 134, 236, 170, 230], ['l', 232, 186, 266, 236, 230, 230]] },
      { say: 'A zig-zag flame. WHOOSH!', d: [['l', 178, 232, 186, 262, 195, 248, 202, 276, 210, 250, 216, 262, 222, 232]] },
      { say: 'Stars in the sky.', d: [star(80, 70, 13), star(322, 88, 10), star(304, 214, 8), star(88, 206, 9)] },
      { say: 'Color it in!', color: true, d: [['F', '#e5e7eb', ['sp', 170, 230, 166, 150, 176, 90, 200, 40, 224, 90, 234, 150, 230, 230]], ['F', '#ef4444', ['p', 168, 186, 134, 236, 170, 230]], ['F', '#ef4444', ['p', 232, 186, 266, 236, 230, 230]], ['F', '#60a5fa', ['c', 200, 120, 18], 1], ['F', '#fb923c', ['p', 178, 232, 186, 262, 195, 248, 202, 276, 210, 250, 216, 262, 222, 232]]].concat([star(80, 70, 13), star(322, 88, 10), star(304, 214, 8), star(88, 206, 9)].map((s) => ['F', '#facc15', s])) }
    ] }
  ];

  // ================================================================== ROOM 2: 3D WORKSHOP (ages 6+)
  const cat1 = [[95, 180, 50], [160, 160, 40], [212, 145, 33], [255, 133, 27], [291, 124, 22], [320, 117, 17]];
  const caterpillarBalls = cat1.map((b, i) => (i === 0 ? ['c', b[0], b[1], b[2]] : peek(b[0], b[1], b[2], cat1.slice(0, i))));
  const workshop = [
    { id: 'ball', name: 'POP-OUT BALL', word: 'SHADING + SHADOW', steps: [
      { say: 'First draw a little sun up in the corner. It shows where the LIGHT comes from.', d: [['c', 60, 50, 15]].concat(rays(60, 50, 22, 33, 8)) },
      { say: 'Now draw a circle. Right now it looks flat, like a plate.', d: [['F', '#fff', ['c', 210, 140, 70]], ['c', 210, 140, 70]] },
      { say: 'Draw a SHADOW on the ground: a flat oval on the side away from the sun. Color it dark.', d: [['SH', ['e', 245, 213, 82, 17]]] },
      { say: 'Now SHADING: color the side of the ball away from the light darker, and leave the side near the sun light. Make it smooth, from light to dark.', d: [['SPH', 210, 140, 70, 225]] },
      { say: 'Leave a little white shine spot near the sun. Wow, it pops out of the page!', d: [['c', 182, 112, 9]] },
      { say: 'Make it a colored ball: light color near the sun, darker color away from it.', color: true, d: [['SPH', 210, 140, 70, 225, '#ef4444']] }
    ] },
    { id: 'cube', name: 'MAGIC CUBE', word: '3D BOX', steps: [
      { say: 'Draw a square. It is the front of a box.', d: [['F', '#fff', ['r', 130, 120, 110, 110]], ['r', 130, 120, 110, 110]] },
      { say: 'From three corners, draw short lines going back and up. They all point the SAME way and are the SAME length.', d: [['l', 130, 120, 176, 80], ['l', 240, 120, 286, 80], ['l', 240, 230, 286, 190]] },
      { say: 'Connect the ends: one line across the top, one line down the side. A cube!', d: [['F', '#fff', ['p', 130, 120, 176, 80, 286, 80, 286, 190, 240, 230, 240, 120]], ['l', 176, 80, 286, 80, 286, 190]] },
      { say: 'Shade the side a little dark. The top stays light because it faces the sun.', d: [['T', 0.45, ['p', 240, 120, 286, 80, 286, 190, 240, 230]], ['T', 0.1, ['p', 130, 120, 176, 80, 286, 80, 240, 120]]] },
      { say: 'Add a shadow on the ground on the dark side.', d: [['SH', ['p', 130, 230, 240, 230, 286, 190, 360, 196, 330, 238]]] },
      { say: 'Color it! Use the same color, lighter on top and darker on the side.', color: true, d: [['F', '#60a5fa', ['r', 130, 120, 110, 110], 0.5], ['F', '#93c5fd', ['p', 130, 120, 176, 80, 286, 80, 240, 120], 0.5], ['F', '#2563eb', ['p', 240, 120, 286, 80, 286, 190, 240, 230], 0.5]] }
    ] },
    { id: 'caterpillar', name: 'CATERPILLAR', word: 'OVERLAP + SIZE', steps: [
      { say: 'Draw a big circle for the head. It is closest to you, so it is the BIGGEST.', d: [caterpillarBalls[0]] },
      { say: 'Draw the next ball behind it. STOP when you touch the head! The head is in front. That is called OVERLAPPING.', d: [caterpillarBalls[1]] },
      { say: 'Keep going: each ball a little SMALLER and a little higher. Smaller things look farther away!', d: caterpillarBalls.slice(2) },
      { say: 'Give it a face and two feelers.', d: [['c', 80, 168, 8], ['c', 112, 168, 8], ['d', 82, 170, 4], ['d', 114, 170, 4], ['a', 96, 186, 16, 25, 155], ['s', 82, 133, 72, 108, 58, 96], ['d', 58, 96, 5], ['s', 108, 132, 116, 106, 128, 94], ['d', 128, 94, 5]] },
      { say: 'Little legs under each ball.', d: cat1.slice(1).reduce((a, b) => a.concat([['l', b[0] - b[2] * 0.3, b[1] + b[2] * 0.95, b[0] - b[2] * 0.4, b[1] + b[2] * 1.3], ['l', b[0] + b[2] * 0.3, b[1] + b[2] * 0.95, b[0] + b[2] * 0.4, b[1] + b[2] * 1.3]]), []) },
      { say: 'Shade every ball on the side away from the light, and put shadows under them.', d: cat1.map((b) => ['SH', ['e', b[0] + b[2] * 0.4, b[1] + b[2] * 1.05, b[2] * 1.05, b[2] * 0.22]]).concat(cat1.map((b, i) => ['SPH', b[0], b[1], b[2], 225, null, null, (cat1.length - i) * 2 + 1])) },
      { say: 'Color it green, or rainbow!', color: true, d: cat1.map((b, i) => ['SPH', b[0], b[1], b[2], 225, ['#4ade80', '#22c55e', '#a3e635', '#4ade80', '#22c55e', '#a3e635'][i], null, (cat1.length - i) * 2 + 1]) }
    ] },
    { id: 'tower', name: 'ROUND TOWER', word: 'CONTOUR LINES', steps: [
      { say: 'A flat oval for the top of the tower. It is a circle seen from the side.', d: [['e', 200, 92, 60, 16]] },
      { say: 'Two straight lines down for the sides.', d: [['l', 140, 92, 140, 232], ['l', 260, 92, 260, 232]] },
      { say: 'The bottom is a CURVE, like a smile, not a straight line. That makes it round!', d: [['ea', 200, 232, 60, 16, 0, 180]] },
      { say: 'CONTOUR LINES: draw curves that wrap around it, just like the bottom. They show it is round.', d: [['ea', 200, 127, 60, 16, 0, 180], ['ea', 200, 162, 60, 16, 0, 180], ['ea', 200, 197, 60, 16, 0, 180]] },
      { say: 'A pointy cone roof and a round-top door.', d: [['l', 132, 93, 200, 20, 268, 93], ['l', 186, 237, 186, 213], ['a', 200, 213, 14, 180, 360], ['l', 214, 213, 214, 237]] },
      { say: 'Shade the right side darker, from light to dark, and add a shadow.', d: [['SH', ['p', 140, 232, 260, 232, 360, 240, 330, 262, 200, 250]], ['CYL', 140, 260, 92, 232, 16]] },
      { say: 'Color it!', color: true, d: [['CYL', 140, 260, 92, 232, 16, '#fcd34d'], ['F', '#ef4444', ['p', 132, 93, 200, 20, 268, 93], 2], ['F', '#7c2d12', ['p', 186, 237, 186, 213, 189, 204, 200, 199, 211, 204, 214, 213, 214, 237], 2]] }
    ] },
    { id: 'road', name: 'ROAD TO FOREVER', word: 'HORIZON + SIZE', steps: [
      { say: 'Draw a straight line across. That is the HORIZON, where the sky meets the ground.', d: [['l', 0, 120, 400, 120]] },
      { say: 'Put a dot in the middle of the horizon. Everything far away shrinks to that dot.', d: [['d', 200, 120, 4]] },
      { say: 'Two lines from the bottom corners to the dot. A road going far, far away!', d: [['l', 60, 300, 200, 120], ['l', 340, 300, 200, 120]] },
      { say: 'Dashes down the middle. They get SHORTER and closer together as they go back.', d: [['l', 200, 292, 200, 262], ['l', 200, 242, 200, 222], ['l', 200, 207, 200, 194], ['l', 200, 183, 200, 175], ['l', 200, 168, 200, 163], ['l', 200, 158, 200, 155]] },
      { say: 'Trees! A big tree close to you, then smaller and smaller ones going back. Higher up the page means farther away.', d: [].concat(tree(40, 290, 110), tree(96, 230, 72), tree(136, 188, 44), tree(165, 157, 24), tree(360, 290, 110), tree(304, 230, 72), tree(264, 188, 44), tree(235, 157, 24)) },
      { say: 'Hills far away behind the horizon.', d: [['s', 0, 118, 70, 90, 150, 112], ['s', 250, 112, 330, 88, 400, 116]] },
      { say: 'Color it!', color: true, d: [['F', '#bae6fd', ['r', 0, 0, 400, 120], -3], ['F', '#86efac', ['p', 0, 118, 0, 120, 150, 112, 70, 90], -2], ['F', '#86efac', ['p', 250, 112, 330, 88, 400, 116, 400, 120], -2], ['F', '#4ade80', ['r', 0, 120, 400, 180], -1], ['F', '#9ca3af', ['p', 60, 300, 200, 120, 340, 300]]].concat([[40, 290, 110], [96, 230, 72], [136, 188, 44], [165, 157, 24], [360, 290, 110], [304, 230, 72], [264, 188, 44], [235, 157, 24]].map((t) => treeFill(t[0], t[1], t[2], '#16a34a'))) }
    ] },
    { id: 'letter', name: 'POP-UP LETTER', word: 'DEPTH', steps: [
      { say: 'Draw a big letter T made of boxes.', d: [['F', '#fff', ['p', 120, 80, 280, 80, 280, 120, 220, 120, 220, 240, 180, 240, 180, 120, 120, 120], 1], ['p', 120, 80, 280, 80, 280, 120, 220, 120, 220, 240, 180, 240, 180, 120, 120, 120]] },
      { say: 'From the corners on the top and right, draw short slanted lines. All the same way, all the same length!', d: [['l', 120, 80, 150, 55], ['l', 280, 80, 310, 55], ['l', 280, 120, 310, 95], ['l', 220, 240, 250, 215]] },
      { say: 'Connect the ends with lines that match the letter. Only draw the parts you can see!', d: [['l', 150, 55, 310, 55, 310, 95], ['l', 250, 120, 250, 215]] },
      { say: 'Shade the sides dark and the top light. It POPS up!', d: [['T', 0.5, ['p', 280, 80, 310, 55, 310, 95, 280, 120]], ['T', 0.5, ['p', 220, 120, 250, 120, 250, 215, 220, 240]], ['T', 0.12, ['p', 120, 80, 150, 55, 310, 55, 280, 80]]] },
      { say: 'Now color it. Then try the first letter of YOUR name the same way!', color: true, d: [['F', '#c084fc', ['p', 120, 80, 280, 80, 280, 120, 220, 120, 220, 240, 180, 240, 180, 120, 120, 120], 1], ['F', '#e9d5ff', ['p', 120, 80, 150, 55, 310, 55, 280, 80], 1], ['F', '#7e22ce', ['p', 280, 80, 310, 55, 310, 95, 280, 120], 1], ['F', '#7e22ce', ['p', 220, 120, 250, 120, 250, 215, 220, 240], 1]] }
    ] },
    { id: 'island', name: 'FLOATING ISLAND', word: 'PUT IT ALL TOGETHER', steps: [
      { say: 'A wide flat oval: the top of a floating island.', d: [['e', 200, 170, 130, 30]] },
      { say: 'A big rocky point underneath, like an ice cream cone.', d: [['s', 70, 170, 108, 214, 158, 250, 196, 290, 232, 246, 290, 210, 330, 170]] },
      { say: 'Cracks in the rock that follow its shape.', d: [['s', 120, 196, 150, 206, 175, 201], ['s', 210, 226, 240, 216, 270, 206], ['s', 178, 256, 200, 250]] },
      { say: 'A little cube house: square front, slanted lines back, connect the ends.', d: [['r', 130, 120, 60, 50], ['l', 130, 120, 152, 104], ['l', 190, 120, 212, 104], ['l', 190, 170, 212, 154], ['l', 152, 104, 212, 104, 212, 154], ['r', 152, 145, 16, 25]] },
      { say: 'A round tower: oval top, straight sides, curved bottom. A cone roof and a flag!', d: [['e', 260, 90, 20, 7], ['l', 240, 90, 240, 175], ['l', 280, 90, 280, 175], ['ea', 260, 175, 20, 7, 0, 180], ['l', 236, 91, 260, 50, 284, 91], ['l', 260, 50, 260, 32], ['p', 260, 32, 279, 38, 260, 44]] },
      { say: 'A waterfall pouring off the edge, and fluffy clouds.', d: [['l', 302, 186, 304, 240], ['l', 314, 182, 316, 234], ['d', 306, 252, 3], ['d', 314, 246, 3], ['s', 40, 70, 50, 52, 72, 52, 82, 40, 104, 46, 112, 62, 98, 72, 40, 70], ['s', 300, 260, 312, 246, 334, 248, 346, 240, 366, 250, 364, 266, 300, 260]] },
      { say: 'Shade the bottom of the rock, the side of the house, and the tower.', d: [['T', 0.3, ['sp', 70, 170, 108, 214, 158, 250, 196, 290, 232, 246, 290, 210, 330, 170, 200, 200]], ['T', 0.4, ['p', 190, 120, 212, 104, 212, 154, 190, 170], 3], ['CYL', 240, 280, 90, 175, 7, null, 3]] },
      { say: 'Color your island!', color: true, d: [['F', '#a16207', ['sp', 70, 170, 108, 214, 158, 250, 196, 290, 232, 246, 290, 210, 330, 170, 200, 200]], ['F', '#4ade80', ['e', 200, 170, 130, 30], 1], ['F', '#fca5a5', ['r', 130, 120, 60, 50], 2], ['F', '#ef4444', ['p', 130, 120, 152, 104, 212, 104, 190, 120], 2], ['F', '#f87171', ['p', 190, 120, 212, 104, 212, 154, 190, 170], 2], ['CYL', 240, 280, 90, 175, 7, '#e5e7eb', 3], ['F', '#3b82f6', ['p', 236, 91, 260, 50, 284, 91], 4], ['F', '#facc15', ['p', 260, 32, 279, 38, 260, 44], 4], ['F', '#7dd3fc', ['p', 302, 186, 314, 182, 316, 234, 304, 240], 4]] }
    ] }
  ];

  // ================================================================== ROOM 3: THINKING STUDIO (ages 9+)
  const studio = [
    { id: 'teapot', name: 'SEE THE SHAPES', word: 'SIMPLE FORMS', steps: [
      { say: 'Artists look for the big simple shapes first. A teapot is mostly a BALL. Draw it lightly, like a whisper.', d: [['G', ['c', 200, 170, 75]]] },
      { say: 'The lid is a flat oval sitting on top, with a small ball for the knob.', d: [['G', ['e', 200, 106, 56, 12]], ['G', ['c', 200, 76, 9]]] },
      { say: 'The spout is a tube leaning out: two lines that get closer together.', d: [['G', ['l', 262, 168, 340, 100]], ['G', ['l', 262, 206, 346, 106]]] },
      { say: 'The handle is half of a ring.', d: [['G', ['ea', 130, 170, 50, 44, 90, 270]]] },
      { say: 'Now draw the REAL outline over your light shapes. Press harder. Squash the bottom a bit flat so it can stand.', d: [['s', 145, 110, 128, 150, 132, 195, 155, 235, 200, 248, 245, 235, 268, 195, 272, 150, 255, 110], ['e', 200, 108, 58, 12], ['s', 160, 108, 170, 88, 200, 82, 230, 88, 240, 108], ['c', 200, 74, 8], ['s', 268, 172, 300, 152, 322, 120, 338, 102], ['s', 265, 206, 300, 182, 330, 132, 346, 106], ['e', 342, 103, 8, 4, -40], ['s', 135, 130, 96, 128, 82, 166, 100, 206, 140, 216], ['s', 134, 146, 108, 146, 100, 168, 112, 193, 136, 199], ['ea', 200, 241, 45, 8, 0, 180]] },
      { say: 'Erase the light guide lines. See? It was just simple shapes all along!', erase: true, d: [] },
      { say: 'Shade it like a ball: light on one side, dark on the other.', d: [['SPH', 200, 170, 75, 225, null, null, 1]] },
      { say: 'Color it, or add a pattern like stripes or flowers.', color: true, d: [['SPH', 200, 170, 75, 225, '#5eead4', null, 1]] }
    ] },
    { id: 'box2pt', name: 'BOX IN PERSPECTIVE', word: 'TWO-POINT PERSPECTIVE', steps: [
      { say: 'Draw the horizon line: your eye level.', d: [['l', 0, 110, 400, 110]] },
      { say: 'Put two VANISHING POINTS on it, far apart, one near each side.', d: [['d', 20, 110, 5], ['d', 380, 110, 5]] },
      { say: 'Draw one straight up-and-down line below the horizon. It is the corner of the box closest to you.', d: [['l', 200, 150, 200, 250]] },
      { say: 'Lightly draw lines from the top and bottom of that corner to BOTH vanishing points.', d: [['G', ['l', 200, 150, 20, 110]], ['G', ['l', 200, 250, 20, 110]], ['G', ['l', 200, 150, 380, 110]], ['G', ['l', 200, 250, 380, 110]]] },
      { say: 'Draw two more up-and-down lines, one on each side, between the guide lines. Those are the side corners.', d: [['l', 120, 132.2, 120, 187.8], ['l', 290, 130, 290, 180]] },
      { say: 'Press hard on the edges of the two sides you can see.', d: [['l', 120, 132.2, 200, 150, 290, 130], ['l', 120, 187.8, 200, 250, 290, 180]] },
      { say: 'For the top: from each side corner, draw a light line to the OPPOSITE vanishing point. Where they cross is the back corner.', d: [['G', ['l', 120, 132.2, 380, 110]], ['G', ['l', 290, 130, 20, 110]], ['l', 120, 132.2, 212.8, 124.3, 290, 130]] },
      { say: 'Erase the guide lines. Every line goes to a vanishing point or straight up and down!', erase: true, d: [] },
      { say: 'Shade: the top lightest, one side medium, one side darkest. Add a shadow.', d: [['SH', ['p', 200, 250, 290, 180, 375, 190, 330, 245]], ['F', '#fff', ['p', 120, 132.2, 212.8, 124.3, 290, 130, 290, 180, 200, 250, 120, 187.8]], ['T', 0.06, ['p', 120, 132.2, 212.8, 124.3, 290, 130, 200, 150]], ['T', 0.22, ['p', 120, 132.2, 200, 150, 200, 250, 120, 187.8]], ['T', 0.5, ['p', 200, 150, 290, 130, 290, 180, 200, 250]]] },
      { say: 'Now turn it into something: a present, a building, a robot body?', color: true, d: [['F', '#f472b6', ['p', 120, 132.2, 212.8, 124.3, 290, 130, 290, 180, 200, 250, 120, 187.8], 0.5], ['K', '#facc15', ['l', 160, 141.1, 160, 218.9]], ['K', '#facc15', ['l', 245, 140, 245, 215]], ['K', '#facc15', ['l', 160, 141.1, 252, 127.6]], ['K', '#facc15', ['l', 245, 140, 166, 128.3]]] }
    ] },
    { id: 'room1pt', name: 'ONE-POINT ROOM', word: 'ONE-POINT PERSPECTIVE', steps: [
      { say: 'Put ONE vanishing point near the middle of your page.', d: [['d', 200, 130, 5]] },
      { say: 'Draw a rectangle around it. That is the back wall of a room.', d: [['r', 140, 90, 120, 90]] },
      { say: 'From each corner of the back wall, draw a line out to the corners of the page. Line them up with the dot!', d: [['G', ['l', 200, 130, 140, 90]], ['G', ['l', 200, 130, 260, 90]], ['G', ['l', 200, 130, 140, 180]], ['G', ['l', 200, 130, 260, 180]], ['l', 140, 90, 20, 10], ['l', 260, 90, 380, 10], ['l', 140, 180, 20, 280], ['l', 260, 180, 380, 280]] },
      { say: 'You are standing inside a room! Add a door on the back wall.', d: [['r', 182, 125, 32, 55], ['d', 208, 155, 2.5]] },
      { say: 'A window on the side wall: its top and bottom edges point to the vanishing point too.', d: [['p', 300, 100.8, 340, 89.2, 340, 162.7, 300, 153.3], ['l', 320, 95, 320, 158]] },
      { say: 'Floor tiles: lines that fan out from the dot, and lines straight across that get farther apart as they come closer.', d: [['G', ['l', 200, 130, 170, 180]], ['G', ['l', 200, 130, 230, 180]], ['l', 170, 180, 98, 300], ['l', 230, 180, 302, 300], ['l', 200, 180, 200, 300], ['l', 104, 210, 296, 210], ['l', 56, 250, 344, 250]] },
      { say: 'Erase the guides, then shade: the floor a bit darker, the side walls a little.', erase: true, d: [['T', 0.08, ['p', 20, 10, 140, 90, 140, 180, 20, 280]], ['T', 0.08, ['p', 380, 10, 260, 90, 260, 180, 380, 280]], ['T', 0.2, ['p', 140, 180, 260, 180, 380, 280, 380, 300, 20, 300, 20, 280]]] },
      { say: 'Make it YOUR room! Add a bed, a rug, a picture... Their edges point to the dot too.', color: true, d: [['F', '#fde68a', ['r', 140, 90, 120, 90], -1], ['F', '#bfdbfe', ['p', 20, 10, 140, 90, 140, 180, 20, 280], -1], ['F', '#bfdbfe', ['p', 380, 10, 260, 90, 260, 180, 380, 280], -1], ['F', '#d6a77a', ['p', 140, 180, 260, 180, 380, 280, 380, 300, 20, 300, 20, 280], -1], ['F', '#7dd3fc', ['p', 300, 100.8, 340, 89.2, 340, 162.7, 300, 153.3]], ['F', '#b45309', ['r', 182, 125, 32, 55]]] }
    ] },
    { id: 'light', name: 'LIGHT ON A BALL', word: 'LIGHT + SHADOW SHAPES', steps: [
      { say: 'Decide where the light comes from. Draw a little sun.', d: [['c', 55, 45, 14]].concat(rays(55, 45, 20, 30, 8)) },
      { say: 'Draw a circle. Fill it white so it blocks what is behind it.', d: [['F', '#fff', ['c', 210, 150, 80]], ['c', 210, 150, 80]] },
      { say: 'Lightly draw the TERMINATOR: a curve where the light stops. It wraps around the ball like a belt, away from the sun.', d: [['G', ['ea', 210, 150, 80, 30, 0, 180, -45]]] },
      { say: 'HALFTONE: shade softly from the bright spot toward the terminator. The HIGHLIGHT is the whitest spot.', d: [['SPH', 210, 150, 80, 225, null, 'soft']] },
      { say: 'CORE SHADOW: the darkest band, just past the terminator. Then REFLECTED LIGHT: the edge gets a little lighter again, from light bouncing off the ground.', d: [['SPH', 210, 150, 80, 225, null, 'full']] },
      { say: 'CAST SHADOW: the shadow on the ground, pointing away from the light. It is darkest right under the ball, where no light can reach.', d: [['SH', ['e', 248, 228, 92, 18]], ['SH', ['e', 222, 229, 32, 6]]] },
      { say: 'Erase the guide. Those six words (highlight, halftone, terminator, core shadow, reflected light, cast shadow) work on EVERYTHING you draw!', erase: true, d: [] },
      { say: 'Try it in color. Shadows are a darker, deeper version of the color, not just black.', color: true, d: [['SPH', 210, 150, 80, 225, '#f97316', 'full']] }
    ] },
    { id: 'bean', name: 'CHARACTER FROM A BEAN', word: 'GESTURE', steps: [
      { say: 'Draw a LINE OF ACTION: one curvy line that shows how the whole body moves. Lightly!', d: [['G', ['s', 236, 40, 214, 120, 192, 200, 178, 270]]] },
      { say: 'Draw a bean shape along the line for the body. Beans can bend and squash. Bodies can too!', d: [['sp', 205, 108, 236, 118, 240, 162, 222, 204, 190, 210, 172, 180, 180, 140]] },
      { say: 'A circle for the head, sitting on the line.', d: [['c', 216, 70, 32]] },
      { say: 'Guide lines on the face: a curve across for the eyes and one down the middle. Curving them shows which way the head turns.', d: [['G', ['ea', 216, 72, 32, 9, 0, 180]], ['G', ['s', 222, 39, 228, 70, 222, 101]]] },
      { say: 'Arms are bendy tubes. One waves hello!', d: [tube([[190, 126], [162, 110], [150, 80]], 14), tube([[236, 134], [262, 160], [288, 160]], 14)] },
      { say: 'Mitten hands: a circle with a thumb.', d: [['c', 149, 69, 11], ['a', 160, 62, 5, 200, 420], ['c', 299, 160, 11], ['a', 300, 148, 5, 100, 330]] },
      { say: 'Legs are tubes too, with oval feet.', d: [tube([[196, 207], [188, 246], [176, 274]], 16), tube([[222, 200], [240, 240], [262, 262]], 16), ['e', 166, 282, 19, 8], ['e', 274, 266, 19, 8, -20]] },
      { say: 'Put the face on the guide lines: eyes on the curve, smile below.', d: [['d', 210, 70, 4.5], ['d', 233, 70, 4.5], ['a', 223, 82, 11, 20, 160], ['s', 190, 50, 206, 36, 226, 36, 244, 50]] },
      { say: 'Erase the guides. Shapes + a line of action = a character with life!', erase: true, d: [] },
      { say: 'Color your character. Give them a name!', color: true, d: [['F', '#fcd34d', ['sp', 205, 108, 236, 118, 240, 162, 222, 204, 190, 210, 172, 180, 180, 140], 1], ['F', '#fde7c7', ['c', 216, 70, 32], 2], ['F', '#38bdf8', ['e', 166, 282, 19, 8]], ['F', '#38bdf8', ['e', 274, 266, 19, 8, -20]]] }
    ] },
    { id: 'faces', name: 'FACES & FEELINGS', word: 'EXPRESSION', steps: [
      { say: 'Draw three circles in a row. Three heads, three feelings.', d: [['c', 75, 150, 52], ['c', 200, 150, 52], ['c', 325, 150, 52]] },
      { say: 'Lightly put a cross on each: a line down the middle and a curve across for the eyes.', d: [75, 200, 325].reduce((a, x) => a.concat([['G', ['l', x, 98, x, 202]], ['G', ['ea', x, 150, 52, 12, 0, 180]]]), []) },
      { say: 'HAPPY: eyes like little rainbows, eyebrows up high, a big smile and round cheeks.', d: [['a', 57, 160, 9, 200, 340], ['a', 93, 160, 9, 200, 340], ['a', 57, 140, 10, 210, 330], ['a', 93, 140, 10, 210, 330], ['a', 75, 172, 22, 15, 165], ['c', 48, 178, 6], ['c', 102, 178, 6]] },
      { say: 'SAD: dot eyes, eyebrows that go UP in the middle, a frown, and a tear.', d: [['d', 182, 162, 5], ['d', 218, 162, 5], ['l', 168, 148, 192, 140], ['l', 232, 148, 208, 140], ['a', 200, 200, 16, 210, 330], ['s', 180, 172, 177, 182, 180, 186, 183, 182, 180, 172]] },
      { say: 'SURPRISED: big round eyes, eyebrows WAY up, and an O mouth.', d: [['c', 307, 160, 9], ['c', 343, 160, 9], ['d', 307, 161, 4], ['d', 343, 161, 4], ['a', 307, 136, 11, 200, 340], ['a', 343, 136, 11, 200, 340], ['e', 325, 186, 8, 11]] },
      { say: 'Erase the guides. Notice: the EYEBROWS do most of the work! Now try ANGRY or SLEEPY on your own.', erase: true, d: [] },
      { say: 'Color them in!', color: true, d: [['F', '#fde68a', ['c', 75, 150, 52]], ['F', '#bfdbfe', ['c', 200, 150, 52]], ['F', '#fbcfe8', ['c', 325, 150, 52]], ['F', '#fca5a5', ['c', 48, 178, 6], 1], ['F', '#fca5a5', ['c', 102, 178, 6], 1], ['F', '#38bdf8', ['sp', 180, 172, 177, 182, 180, 186, 183, 182], 1]] }
    ] },
    { id: 'pose', name: 'ACTION POSE', word: 'LINE OF ACTION', steps: [
      { say: 'One big swoopy line of action: the path of a giant leap!', d: [['G', ['s', 100, 260, 160, 182, 240, 118, 320, 64]]] },
      { say: 'A head at the front end of the line.', d: [['c', 304, 72, 18]] },
      { say: 'A stick skeleton: a bendy spine, then lines for arms and legs. Dots for the joints.', d: [['G', ['s', 292, 88, 268, 112, 242, 140]], ['G', ['l', 284, 98, 314, 108, 344, 100]], ['G', ['l', 280, 100, 256, 116, 238, 100]], ['G', ['l', 246, 138, 272, 160, 258, 192]], ['G', ['l', 238, 142, 206, 160, 170, 166]], ['G', ['d', 314, 108, 3]], ['G', ['d', 256, 116, 3]], ['G', ['d', 272, 160, 3]], ['G', ['d', 206, 160, 3]]] },
      { say: 'A bean for the body, along the spine.', d: [['sp', 288, 86, 296, 98, 270, 132, 248, 150, 232, 140, 252, 112, 276, 86]] },
      { say: 'Tubes for the arms, reaching out.', d: [tube([[286, 98], [314, 108], [338, 101]], 11), tube([[278, 102], [256, 116], [240, 103]], 11), ['c', 346, 99, 8], ['c', 234, 99, 8]] },
      { say: 'Tubes for the legs: one tucked, one stretched back.', d: [tube([[248, 140], [272, 160], [259, 190]], 14), tube([[240, 144], [206, 160], [172, 166]], 14), ['e', 262, 198, 13, 6, 10], ['e', 162, 168, 13, 6, -20]] },
      { say: 'Speed lines behind, to show it moving fast!', d: [['l', 110, 120, 170, 132], ['l', 96, 150, 160, 152], ['l', 120, 186, 162, 178]] },
      { say: 'Erase the guides. See how the whole body follows ONE line? That is what makes it look alive.', erase: true, d: [] },
      { say: 'Color them like a superhero!', color: true, d: [['F', '#ef4444', ['sp', 288, 86, 296, 98, 270, 132, 248, 150, 232, 140, 252, 112, 276, 86]], ['F', '#fde7c7', ['c', 304, 72, 18]], ['F', '#2563eb', ['e', 262, 198, 13, 6, 10]], ['F', '#2563eb', ['e', 162, 168, 13, 6, -20]]] }
    ] }
  ];

  // ================================================================== ROOM 4: MOTION LAB (flipbooks)
  function face(eyes) {
    const base = [['c', 200, 150, 90], ['a', 200, 175, 34, 25, 155]];
    if (eyes === 'open') return base.concat([['c', 168, 130, 16], ['c', 232, 130, 16], ['d', 168, 132, 7], ['d', 232, 132, 7]]);
    if (eyes === 'half') return base.concat([['ea', 168, 130, 16, 16, 0, 180], ['l', 152, 130, 184, 130], ['ea', 232, 130, 16, 16, 0, 180], ['l', 216, 130, 248, 130], ['a', 168, 132, 7, 0, 180], ['a', 232, 132, 7, 0, 180]]);
    return base.concat([['a', 168, 126, 16, 20, 160], ['a', 232, 126, 16, 20, 160]]);
  }
  const ground = ['l', 20, 262, 380, 262];
  const bounceY = [52, 72, 118, 186, 240, 186, 118, 72];
  const bounce = bounceY.map((y, i) => [ground, ['c', 60 + i * 40, y, 22]]);
  const sq = [[22, 22], [21, 24], [19, 27], [17, 30], [32, 14], [17, 30], [19, 27], [21, 24]];
  const sqY = [52, 72, 118, 186, 248, 186, 118, 72];
  const squash = sq.map((s, i) => [ground, ['e', 60 + i * 40, sqY[i], s[0], s[1]]]);
  function flower(k) {
    const f = [['l', 60, 262, 340, 262]];
    const h = [18, 50, 95, 138, 150, 150][k];
    f.push(['s', 200, 262, 204, 262 - h * 0.5, 200, 262 - h]);
    if (k >= 0) f.push(['s', 201, 252, 188, 244, 182, 246, 192, 252, 201, 252]);
    if (k >= 1) f.push(['s', 202, 236, 218, 226, 226, 228, 214, 236, 202, 236]);
    if (k >= 2) f.push(['s', 202, 200, 184, 190, 176, 192, 188, 200, 202, 200]);
    if (k === 3) f.push(['e', 200, 116, 10, 14]);
    if (k === 4) { f.push(['c', 200, 110, 12]); for (let i = 0; i < 6; i++) { const a = R(i * 60 - 90); f.push(['c', +(200 + Math.cos(a) * 20).toFixed(1), +(110 + Math.sin(a) * 20).toFixed(1), 9]); } }
    if (k === 5) { for (let i = 0; i < 6; i++) { const a = R(i * 60 - 90); f.push(['c', +(200 + Math.cos(a) * 30).toFixed(1), +(110 + Math.sin(a) * 30).toFixed(1), 16]); } f.push(['F', '#fff', ['c', 200, 110, 17], 1], ['c', 200, 110, 17], ['d', 194, 106, 2.5], ['d', 206, 106, 2.5], ['a', 200, 112, 7, 25, 155]); }
    return f;
  }
  const flowerFrames = [0, 1, 2, 3, 4, 5].map(flower);
  // jumping bean: [cx, cy, rx, ry]
  const beanK = [[200, 215, 30, 45], [200, 230, 38, 30], [200, 172, 24, 58], [200, 92, 30, 42], [200, 168, 24, 56], [200, 232, 40, 28], [200, 215, 30, 45]];
  const bean = beanK.map((b) => [ground, ['e', b[0], b[1], b[2], b[3]], ['d', b[0] - 9, b[1] - b[3] * 0.35, 4], ['d', b[0] + 9, b[1] - b[3] * 0.35, 4], ['a', b[0], b[1] - b[3] * 0.1, Math.min(9, b[2] * 0.35), 25, 155]]);
  // walking stick figure, side view, walking in place: [head y, hip y, near knee, near foot, far knee, far foot, arm A elbow, hand, arm B elbow, hand]
  const W = [
    { hy: 70, hip: 170, nk: [222, 212], nf: [242, 256], fk: [186, 212], ff: [168, 252], ae: [213, 132], ah: [226, 156], be: [187, 132], bh: [175, 154] },
    { hy: 78, hip: 178, nk: [216, 216], nf: [228, 258], fk: [190, 220], ff: [174, 250], ae: [208, 140], ah: [216, 164], be: [192, 140], bh: [184, 162] },
    { hy: 72, hip: 172, nk: [203, 216], nf: [205, 259], fk: [214, 206], ff: [196, 236], ae: [201, 138], ah: [202, 164], be: [199, 138], bh: [198, 164] },
    { hy: 64, hip: 165, nk: [192, 208], nf: [180, 254], fk: [222, 200], ff: [226, 240], ae: [190, 128], ah: [180, 150], be: [210, 128], bh: [220, 150] }
  ];
  function walker(p, swap) {
    const near = swap ? [p.fk, p.ff] : [p.nk, p.nf], far = swap ? [p.nk, p.nf] : [p.fk, p.ff];
    const aA = swap ? [p.be, p.bh] : [p.ae, p.ah], aB = swap ? [p.ae, p.ah] : [p.be, p.bh];
    const sh = p.hy + 34;
    return [['l', 20, 262, 380, 262],
      ['K', '#2563eb', ['l', 200, p.hip, far[0][0], far[0][1], far[1][0], far[1][1], far[1][0] + 12, far[1][1] + 2]],
      ['K', '#2563eb', ['l', 200, sh, aB[0][0], aB[0][1], aB[1][0], aB[1][1]]],
      ['c', 200, p.hy, 18], ['l', 200, p.hy + 18, 200, p.hip],
      ['l', 200, p.hip, near[0][0], near[0][1], near[1][0], near[1][1], near[1][0] + 12, near[1][1] + 2],
      ['l', 200, sh, aA[0][0], aA[0][1], aA[1][0], aA[1][1]]];
  }
  const walk = [0, 1, 2, 3].map((i) => walker(W[i], false)).concat([0, 1, 2, 3].map((i) => walker(W[i], true)));

  const motion = [
    { id: 'blink', name: 'BLINK BLINK', word: 'FRAMES', flip: true, fps: 6, frames: [face('open'), face('half'), face('closed'), face('half')], steps: [
      { frame: 0, say: 'An animation is lots of drawings shown fast. Each drawing is a FRAME. Frame 1: a face with open eyes.' },
      { frame: 1, say: 'Frame 2: tap COPY to copy frame 1. ERASE the eyes and draw them half closed. The faint red ghost is the last frame. That is called ONION SKIN.' },
      { frame: 2, say: 'Frame 3: copy again, and draw the eyes closed: just curvy lines.' },
      { frame: 3, say: 'Frame 4: half open again.' },
      { frame: 3, play: true, say: 'Now press PLAY! Blink, blink. You made an animation!' }
    ] },
    { id: 'bounce', name: 'BOUNCING BALL', word: 'TIMING + SPACING', flip: true, fps: 10, frames: bounce, steps: [
      { frame: 0, say: 'Frame 1: draw the ground line and a ball up high on the left.' },
      { frame: 1, say: 'Frame 2: the ball starts to fall. It moves only a LITTLE bit, because falling starts slow.' },
      { frame: 2, say: 'Frame 3: falling faster, so a bigger gap.' },
      { frame: 3, say: 'Frame 4: even faster! An even bigger gap.' },
      { frame: 4, say: 'Frame 5: BOINK! The ball touches the ground.' },
      { frame: 5, say: 'Frame 6: it bounces up fast.' },
      { frame: 6, say: 'Frame 7: slowing down as it goes up.' },
      { frame: 7, say: 'Frame 8: almost at the top, so it moves just a little. Far apart = fast. Close together = slow. That is SPACING.' },
      { frame: 7, play: true, say: 'PLAY it! See how it speeds up when it falls?' }
    ] },
    { id: 'squash', name: 'SQUASH & STRETCH', word: 'SQUASH + STRETCH', flip: true, fps: 10, frames: squash, steps: [
      { frame: 0, say: 'Same bounce, but now the ball is SQUISHY. Frame 1: a round ball up high.' },
      { frame: 1, say: 'Frame 2: as it falls, it STRETCHES a little: a tall oval.' },
      { frame: 2, say: 'Frame 3: stretch more, it is going faster.' },
      { frame: 3, say: 'Frame 4: the most stretched, right before it hits.' },
      { frame: 4, say: 'Frame 5: SQUASH! Flat and wide on the ground, like a pancake.' },
      { frame: 5, say: 'Frame 6: stretch again as it shoots up.' },
      { frame: 6, say: 'Frame 7: less stretch as it slows.' },
      { frame: 7, say: 'Frame 8: nearly round again at the top.' },
      { frame: 7, play: true, say: 'PLAY! Squash and stretch makes things feel alive and bouncy.' }
    ] },
    { id: 'flower', name: 'GROWING FLOWER', word: 'BUILD IT UP', flip: true, fps: 4, frames: flowerFrames, steps: [
      { frame: 0, say: 'Frame 1: the ground, and a tiny sprout with one leaf.' },
      { frame: 1, say: 'Frame 2: COPY the frame, then make the stem taller and add a leaf.' },
      { frame: 2, say: 'Frame 3: copy, taller, one more leaf.' },
      { frame: 3, say: 'Frame 4: copy, taller, and a little bud on top.' },
      { frame: 4, say: 'Frame 5: the bud opens: small petals.' },
      { frame: 5, say: 'Frame 6: big petals and a happy face. Ta-da!' },
      { frame: 5, play: true, say: 'PLAY it! Copy-and-add is a super quick way to animate.' }
    ] },
    { id: 'jump', name: 'JUMPING BEAN', word: 'ANTICIPATION', flip: true, fps: 8, frames: bean, steps: [
      { frame: 0, say: 'Frame 1: a bean standing on the ground with a little face.' },
      { frame: 1, say: 'Frame 2: before jumping, it SQUATS down. Getting ready is called ANTICIPATION.' },
      { frame: 2, say: 'Frame 3: BOING! It stretches up as it pushes off.' },
      { frame: 3, say: 'Frame 4: way up high in the air, round again.' },
      { frame: 4, say: 'Frame 5: stretching as it falls.' },
      { frame: 5, say: 'Frame 6: SQUASH on landing.' },
      { frame: 6, say: 'Frame 7: back to standing.' },
      { frame: 6, play: true, say: 'PLAY it! Without the squat, the jump would look stiff.' }
    ] },
    { id: 'walk', name: 'WALK CYCLE', word: 'CYCLE', flip: true, fps: 8, frames: walk, steps: [
      { frame: 0, say: 'A walk is four poses, then the same four with the other leg. Frame 1, CONTACT: legs apart, front heel down, arms swing the opposite way.' },
      { frame: 1, say: 'Frame 2, DOWN: the body drops lower and the front knee bends to take the weight.' },
      { frame: 2, say: 'Frame 3, PASSING: one leg is straight under the body, the other passes by with the knee bent.' },
      { frame: 3, say: 'Frame 4, UP: pushing off, the body rises highest.' },
      { frame: 4, say: 'Frame 5: CONTACT again, but with the OTHER leg in front. The blue leg and arm are the far side.' },
      { frame: 5, say: 'Frame 6: DOWN with the other leg.' },
      { frame: 6, say: 'Frame 7: PASSING with the other leg.' },
      { frame: 7, say: 'Frame 8: UP with the other leg. Then it loops back to frame 1. A loop like that is a CYCLE.' },
      { frame: 7, play: true, say: 'PLAY! Animators use these four poses for almost every walk.' }
    ] }
  ];

  window.DrawLessons = {
    rooms: [
      { id: 'zoo', name: 'SHAPE ZOO', age: 'AGES 4+', blurb: 'Build anything out of circles, lines, triangles and dots.', color: '#f59e0b', lessons: zoo },
      { id: 'workshop', name: '3D WORKSHOP', age: 'AGES 6+', blurb: 'Shading, shadows, overlapping: make drawings pop off the page!', color: '#3b82f6', lessons: workshop },
      { id: 'studio', name: 'THINKING STUDIO', age: 'AGES 9+', blurb: 'Think like an artist: simple forms, perspective, light and poses.', color: '#a855f7', lessons: studio },
      { id: 'motion', name: 'MOTION LAB', age: 'AGES 7+', blurb: 'Flipbook animation: make your drawings MOVE.', color: '#ec4899', lessons: motion }
    ]
  };
})();
