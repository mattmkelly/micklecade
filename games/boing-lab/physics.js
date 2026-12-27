// Boing Lab physics: balls (circles) moving among fixed lines, bumpers, fans, magnets, seesaws
// and swinging pendulums. No DOM here, so levels can be run headless (index.html#check runs every level's solution).
//
//   const w = BoingPhys.makeWorld(level, placedPieces, { gravity })
//   BoingPhys.step(w)          -- one fixed 1/240 s step; w.events gets bounces, stars, pops, win/fail
//   BoingPhys.runHeadless(level, placed, maxSeconds) -> { win, stars, time }
(function (global) {
  'use strict';

  const DT = 1 / 240;
  const G = 600;                  // px / s^2 -- "Earth" in Boing Lab units
  const FIELD = { top: 22, bottom: 236, w: 480 };

  // Each ball kind. bounce: how much of its speed it keeps hitting a plain wall.
  // drag: air slowing (per second). lift: gravity multiplier (balloons float up).
  const BALLS = {
    red:     { r: 8,  mass: 1,    bounce: 0.55, drag: 0.03, roll: 1,   name: 'RUBBER BALL' },
    bowl:    { r: 10, mass: 5,    bounce: 0.12, drag: 0.0,  roll: 0.6, name: 'BOWLING BALL' },
    beach:   { r: 12, mass: 0.25, bounce: 0.75, drag: 1.0,  roll: 1,   name: 'BEACH BALL' },
    steel:   { r: 7,  mass: 2,    bounce: 0.3,  drag: 0.0,  roll: 0.6, metal: true, name: 'STEEL BALL' },
    balloon: { r: 11, mass: 0.15, bounce: 0.4,  drag: 2.2,  roll: 1,   lift: -0.45, name: 'BALLOON' },
    super:   { r: 7,  mass: 0.8,  bounce: 0.9,  drag: 0.01, roll: 1,   name: 'SUPER BALL' },
    clay:    { r: 8,  mass: 1.2,  bounce: 0.0,  drag: 0.03, roll: 3,   name: 'CLAY BALL' },
  };

  // Surface kinds. bounce multiplies the ball's own bounce; fixed replaces it.
  // roll: how fast rolling slows (per second) -- ice 0, carpet a lot.
  const MATS = {
    wall:   { bounce: 1,   roll: 0.25 },
    wood:   { bounce: 1,   roll: 0.25 },
    ice:    { bounce: 1,   roll: 0, slide: true },
    carpet: { bounce: 0.3, roll: 5 },
    tramp:  { fixed: 0.96, roll: 0.25 },
    bumper: { fixed: 1.0,  roll: 0 },
    spike:  { bounce: 0.5, roll: 0.25, spike: true },
    belt:   { bounce: 0.25, roll: 0.25, belt: true },
    gear:   { bounce: 0.35, roll: 0 },
  };

  // Pieces a player can place. len for line pieces; r for round ones.
  const PIECES = {
    ramp:   { name: 'RAMP',        len: 80,  mat: 'wood',   step: 15 },
    long:   { name: 'LONG RAMP',   len: 120, mat: 'wood',   step: 15 },
    ice:    { name: 'ICE RAMP',    len: 80,  mat: 'ice',    step: 15 },
    carpet: { name: 'CARPET',      len: 80,  mat: 'carpet', step: 15 },
    tramp:  { name: 'TRAMPOLINE',  len: 46,  mat: 'tramp',  step: 15 },
    bumper: { name: 'BUMPER',      r: 11,    mat: 'bumper', step: 0 },
    fan:    { name: 'FAN',         step: 45, power: 380, reach: 170, width: 48 },
    magnet: { name: 'MAGNET',      r: 9,     step: 45, pull: 9000, reach: 90 },
    seesaw: { name: 'SEESAW',      len: 50,  step: 0 },
    spike:  { name: 'SPIKES',      len: 60,  mat: 'spike',  step: 15 },   // pops balloons
    // the machine lab: a moving floor, gears that drive each other, and a rope-and-wheel lift
    belt:   { name: 'BELT',        len: 90,  mat: 'belt',   step: 15, speed: 110 },
    gear:   { name: 'GEAR',        r: 16,    step: 0 },
    gearS:  { name: 'SMALL GEAR',  r: 9,     step: 0 },
    gearB:  { name: 'BIG GEAR',    r: 27,    step: 0 },
    block:  { name: 'PULLEY WHEEL', step: 0 },   // dropped on a lift: one more rope holds the load
    motor:  { name: 'MOTOR',       r: 16,    step: 0, spin: 2.4 },
    pulley: { name: 'PULLEY',      step: 0, half: 22, drop: 60, range: 34 },
    weight: { name: 'WEIGHT',      step: 0, kg: 20 },   // dropped on an elevator's counterweight: 20 kg more
  };
  const GEAR_TEETH = 2.5;   // gears count as touching when their rims are this close

  const rad = (d) => d * Math.PI / 180;

  function lineOf(x, y, a, len) {
    const c = Math.cos(a) * len / 2, s = Math.sin(a) * len / 2;
    return [x - c, y - s, x + c, y + s];
  }

  function makeBall(kind, x, y, vx, vy, extra) {
    const k = BALLS[kind] || BALLS.red;
    return Object.assign({
      kind, x, y, vx: vx || 0, vy: vy || 0, r: k.r, mass: k.mass, inv: 1 / k.mass,
      bounce: k.bounce, drag: k.drag, lift: k.lift == null ? 1 : k.lift, metal: !!k.metal, rollMul: k.roll,
      ang: 0, spin: 0, contact: 0, alive: true, hero: false, trail: [], restT: 0, lastHit: 0,
    }, extra || {});
  }

  // Build a world from a level + the pieces the player placed: [{ kind, x, y, a }] (a in radians).
  function makeWorld(level, placed, opts) {
    opts = opts || {};
    const w = {
      t: 0, g: G * (opts.gravity != null ? opts.gravity : (level.g == null ? 1 : level.g)), gdir: 1,
      balls: [], segs: [], circles: [], fans: [], magnets: [], seesaws: [], stars: [], goals: [],
      gears: [], pulleys: [], buttons: [], powered: false, winches: [], chains: [], pegs: [], liftLevel: !!level.lift, stall: false,
      events: [], done: null, starGot: [], won: false, frozen: false, trails: !!opts.trails,
      bounds: level.bounds !== false,
    };
    (level.segs || []).forEach((s) => w.segs.push({ x1: s[0], y1: s[1], x2: s[2], y2: s[3], mat: s[4] || 'wall', t: 3 }));
    (level.bumpers || []).forEach((b) => w.circles.push({ x: b[0], y: b[1], r: b[2] || 11, mat: b[3] || 'bumper' }));
    (level.fans || []).forEach((f) => addFan(w, f[0], f[1], rad(f[2]), f[3], f[4]));
    (level.magnets || []).forEach((m) => addMagnet(w, m[0], m[1]));
    (level.seesaws || []).forEach((s) => addSeesaw(w, s[0], s[1], s[2] || 50, rad(s[3] || 0)));
    // belts: [x1, y1, x2, y2, speed, wait]   gears: [x, y, r, motorSpin, arms, wait]
    // pulleys: [x, y, half, drop, range, start]   buttons: [x, y] (a ball on one switches on every 'wait' machine)
    (level.belts || []).forEach((b) => w.segs.push({ x1: b[0], y1: b[1], x2: b[2], y2: b[3], mat: 'belt', t: 3, speed: b[4] == null ? 110 : b[4], wait: !!b[5], shift: 0 }));
    // gears: [..., strength] (a motor's turning strength, its TORQUE: 1 = lifts a 20 kg crate on its own)
    (level.gears || []).forEach((g) => { addGear(w, g[0], g[1], g[2] || 16, g[3] || 0, g[4] || 0, !!g[5]); w.gears[w.gears.length - 1].strength = g[6] || 1; });
    // pulleys: [..., ropes] -- with more ropes holding the load it feels lighter, but rises less far
    (level.pulleys || []).forEach((p) => { addPulley(w, p[0], p[1], p[2], p[3], p[4]); const q = w.pulleys[w.pulleys.length - 1]; q.s = p[5] || 0; q.n = p[6] || 1; q.n0 = q.n; });
    // pegs: [x, y, arms] empty axles a gear snaps onto   chains: [x1, y1, x2, y2, crossed] join the gears on two axles
    // winches: [x, y, drumR, need, side, floorY, target] a drum on the gear at (x, y) winds a rope and lifts a crate
    //   (need = how strong it must turn, in motor strengths; side = which side of the drum the rope hangs, 1 = right)
    //   [..., counterweight, mostWeights] makes it an ELEVATOR: the drum is the wheel at the top of the shaft, the car
    //   hangs on one side and a counterweight on the other. They pull against each other, so the motor only has to
    //   lift the DIFFERENCE between them (both in motor strengths, 1 = 20 kg).
    (level.pegs || []).forEach((q) => w.pegs.push({ x: q[0], y: q[1], arms: q[2] || 0 }));
    (level.chains || []).forEach((c) => w.chains.push({ ax: c[0], ay: c[1], bx: c[2], by: c[3], crossed: !!c[4], shift: 0 }));
    (level.winches || []).forEach((q) => w.winches.push({ x: q[0], y: q[1], dr: q[2] || 9, need: q[3] || 1, side: q[4] || 1, floor: q[5] || 232, target: q[6] || 80,
      lift: 0, tq: 0, stallT: 0, wrongT: 0, stillT: 0, max: (q[5] || 232) - q[1] - 34,
      elev: q[7] !== undefined, cw: q[7] || 0, cwMax: q[8] || 4 }));
    (level.buttons || []).forEach((b) => w.buttons.push({ x: b[0], y: b[1], down: 0 }));
    (level.stars || []).forEach((s) => { w.stars.push({ x: s[0], y: s[1], got: false }); });
    const goals = level.goal ? (Array.isArray(level.goal) ? level.goal : [level.goal]) : [];
    goals.forEach((gl) => addGoal(w, gl));
    (placed || []).forEach((p) => addPiece(w, p));
    (level.balls || []).forEach((b) => {
      const ball = makeBall(b.kind, b.x, b.y, b.vx, b.vy, { hero: !!b.hero, label: b.label });
      if (b.lift != null) ball.lift = b.lift;
      if (b.tether) {
        ball.tether = { x: b.tether[0], y: b.tether[1], len: Math.hypot(b.x - b.tether[0], b.y - b.tether[1]) };
      }
      w.balls.push(ball);
    });
    (level.drops || []).forEach((d) => {
      w.balls.push(makeBall(d.kind, d.x, d.y, d.vx, d.vy, { hero: d.hero !== false }));
    });
    return w;
  }

  function addGoal(w, gl) {
    const g = Object.assign({ type: 'basket', w: 44, h: 30 }, gl);
    if (g.type === 'basket') {
      const l = g.x - g.w / 2, r = g.x + g.w / 2;
      const top = g.down ? g.y + g.h : g.y - g.h;          // the open side
      w.segs.push({ x1: l, y1: top, x2: l, y2: g.y, mat: 'wall', t: 3, goal: true });
      w.segs.push({ x1: l, y1: g.y, x2: r, y2: g.y, mat: g.soft ? 'carpet' : 'wall', t: 3, goal: true });
      w.segs.push({ x1: r, y1: g.y, x2: r, y2: top, mat: 'wall', t: 3, goal: true });
    }
    w.goals.push(g);
  }

  function addFan(w, x, y, a, on, wait) {
    const P = PIECES.fan;
    const dx = Math.cos(a), dy = Math.sin(a);
    // the fan box: a short wall across the back of the fan so balls don't pass through it
    const px = -dy, py = dx;
    w.segs.push({ x1: x + px * 12, y1: y + py * 12, x2: x - px * 12, y2: y - py * 12, mat: 'wall', t: 5, fan: true });
    w.fans.push({ x, y, a, dx, dy, on: on !== false && !wait, wait: !!wait, power: P.power, reach: P.reach, width: P.width, spin: 0 });
  }

  function addMagnet(w, x, y) {
    w.circles.push({ x, y, r: PIECES.magnet.r, mat: 'wall', magnet: true });
    w.magnets.push({ x, y, on: true, pull: PIECES.magnet.pull, reach: PIECES.magnet.reach });
  }

  function addSeesaw(w, x, y, half, a) {
    // a plank balanced on a pivot (x, y). The triangle stand is solid too.
    w.segs.push({ x1: x - 9, y1: y + 16, x2: x, y2: y + 3, mat: 'wall', t: 2 });
    w.segs.push({ x1: x, y1: y + 3, x2: x + 9, y2: y + 16, mat: 'wall', t: 2 });
    const mass = 1.5;
    w.seesaws.push({ x, y, half, ang: a || 0, w: 0, max: rad(28), mass, I: mass * half * half / 3 });
  }

  function addGear(w, x, y, r, motor, arms, wait, piece) {
    w.gears.push({ x, y, r, motor, arms, wait, w: 0, ang: 0, piece });
  }
  function addPulley(w, x, y, half, drop, range, piece) {
    const P = PIECES.pulley;
    w.pulleys.push({ x, y, half: half || P.half, drop: drop || P.drop, range: range || P.range, s: 0, v: 0, mass: 1.2, piece });
  }

  function addPiece(w, p) {
    const P = PIECES[p.kind];
    if (!P) return;
    if (P.len && p.kind !== 'seesaw') {
      const l = lineOf(p.x, p.y, p.a, P.len);
      w.segs.push({ x1: l[0], y1: l[1], x2: l[2], y2: l[3], mat: P.mat, t: 3, piece: p.kind, speed: P.speed, shift: 0 });
    } else if (p.kind === 'gear' || p.kind === 'gearS' || p.kind === 'gearB' || p.kind === 'motor') {
      // a gear dropped near an empty axle (a peg) goes onto it
      let peg = null;
      for (const q of w.pegs) if (Math.hypot(p.x - q.x, p.y - q.y) < 16 && !w.gears.some((g) => g.piece && Math.hypot(g.x - q.x, g.y - q.y) < 1.5)) { peg = q; break; }
      if (peg) { p.x = peg.x; p.y = peg.y; }
      // gears click into place: dropped near another gear, it slides over until the teeth touch
      let best = null, bd = 12;
      if (!peg) for (const g of w.gears) {
        const d = Math.hypot(p.x - g.x, p.y - g.y), gap = Math.abs(d - g.r - P.r);
        if (d > 1 && gap < bd) { bd = gap; best = { g, d }; }
      }
      if (best) {
        const { g, d } = best, k = (g.r + P.r) / d;
        p.x = Math.round((g.x + (p.x - g.x) * k) * 10) / 10; p.y = Math.round((g.y + (p.y - g.y) * k) * 10) / 10;
      }
      addGear(w, p.x, p.y, P.r, p.kind === 'motor' ? P.spin : 0, peg ? peg.arms : 0, false, p.kind);
    } else if (p.kind === 'block') {
      // a pulley wheel dropped on a lift adds one more rope to hold the load (up to 4)
      let best = null, bd = 80;
      for (const q of w.pulleys) { const d = Math.hypot(p.x - (q.x + q.half), p.y - q.y - q.drop * 0.5); if (d < bd) { bd = d; best = q; } }
      if (best) best.n = Math.min(4, (best.n || 1) + 1);
    } else if (p.kind === 'weight') {
      // a weight dropped by an elevator goes onto its counterweight (it hangs on the other side of the top wheel)
      let best = null, bd = 90;
      for (const q of w.winches) if (q.elev) { const d = Math.abs(p.x - (q.x - q.side * q.dr)); if (d < bd) { bd = d; best = q; } }
      if (best) best.cw = Math.min(best.cwMax, best.cw + 1);
    } else if (p.kind === 'pulley') {
      addPulley(w, p.x, p.y, 0, 0, 0, 'pulley');
    } else if (p.kind === 'bumper') {
      w.circles.push({ x: p.x, y: p.y, r: P.r, mat: 'bumper', piece: 'bumper' });
    } else if (p.kind === 'fan') {
      addFan(w, p.x, p.y, p.a, true);
    } else if (p.kind === 'magnet') {
      addMagnet(w, p.x, p.y);
    } else if (p.kind === 'seesaw') {
      addSeesaw(w, p.x, p.y, P.len, 0);
    }
  }

  // ---------- the step ----------

  function bounceOff(w, b, nx, ny, mat, vcx, vcy, tx, ty) {
    // velocity of the ball relative to the surface (the surface may be moving: seesaws)
    vcx = vcx || 0; vcy = vcy || 0;
    const rvx = b.vx - vcx, rvy = b.vy - vcy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return 0;
    const M = MATS[mat] || MATS.wall;
    let e = M.fixed != null ? M.fixed : b.bounce * M.bounce;
    if (-vn < 28 && M.fixed == null) e = 0;          // too slow to bounce: settle
    if (M.fixed != null && -vn < 18) e = 0;
    let tvx = rvx - vn * nx, tvy = rvy - vn * ny;
    b.vx = vcx + tvx - e * vn * nx;
    b.vy = vcy + tvy - e * vn * ny;
    if (M.spike && b.kind === 'balloon') b.popped = true;
    if (-vn > 60) {
      w.events.push({ type: 'bounce', x: b.x - nx * b.r, y: b.y - ny * b.r, speed: -vn, mat, kind: b.kind });
    }
    return -vn;
  }

  function touch(b, mat, nx, ny, dt) {
    // rolling along a surface: rolling resistance, and spin for the drawing
    const M = MATS[mat] || MATS.wall;
    b.contact = 3;
    const tx = -ny, ty = nx;
    let vt = b.vx * tx + b.vy * ty;
    const slow = Math.max(0, 1 - M.roll * b.rollMul * dt);
    const vt2 = vt * slow;
    b.vx += (vt2 - vt) * tx; b.vy += (vt2 - vt) * ty;
    if (!M.slide) b.spin = vt2 / b.r;
    b.onIce = !!M.slide;
  }

  function collideSeg(w, b, s, dt) {
    const ax = s.x1, ay = s.y1, ex = s.x2 - ax, ey = s.y2 - ay;
    const L2 = ex * ex + ey * ey || 1;
    let u = ((b.x - ax) * ex + (b.y - ay) * ey) / L2;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const qx = ax + ex * u, qy = ay + ey * u;
    let dx = b.x - qx, dy = b.y - qy;
    const d2 = dx * dx + dy * dy, R = b.r + s.t;
    if (d2 >= R * R) return;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { dx = -ey; dy = ex; d = Math.hypot(dx, dy); }
    const nx = dx / d, ny = dy / d;
    b.x += nx * (R - d); b.y += ny * (R - d);
    bounceOff(w, b, nx, ny, s.mat);
    touch(b, s.mat, nx, ny, dt);
    if (s.mat === 'belt' && (!s.wait || w.powered)) {
      // the belt's surface grips the ball and drags it along at the belt's speed
      const L = Math.sqrt(L2), tx = ex / L, ty = ey / L;
      const vt = b.vx * tx + b.vy * ty, k = Math.min(1, 9 * dt);
      b.vx += (s.speed - vt) * k * tx; b.vy += (s.speed - vt) * k * ty;
      b.spin = 0;
    }
  }

  // A gear: its rim moves (w x r), so a ball touching it is carried round; arms are paddles that swat.
  function collideGear(w, b, g, dt) {
    let dx = b.x - g.x, dy = b.y - g.y;
    const R = b.r + g.r + 1.5, d2 = dx * dx + dy * dy;
    if (d2 < R * R) {
      const d = Math.sqrt(d2) || 1e-6, nx = dx / d, ny = dy / d;
      b.x = g.x + nx * R; b.y = g.y + ny * R;
      const vcx = -g.w * ny * (g.r + 1.5), vcy = g.w * nx * (g.r + 1.5);
      bounceOff(w, b, nx, ny, 'gear', vcx, vcy);
      // teeth grip: the ball's sliding speed along the rim goes to the rim's speed
      const tx = -ny, ty = nx, vt = (b.vx - vcx) * tx + (b.vy - vcy) * ty, k = Math.min(1, 7 * dt);
      b.vx -= vt * k * tx; b.vy -= vt * k * ty;
      b.contact = 3;
    }
    for (let a = 0; a < g.arms; a++) {
      const an = g.ang + a * Math.PI * 2 / g.arms, L = g.r + 18;
      const ex = Math.cos(an) * L, ey = Math.sin(an) * L;
      let u = ((b.x - g.x) * ex + (b.y - g.y) * ey) / (L * L);
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const qx = g.x + ex * u, qy = g.y + ey * u;
      let px = b.x - qx, py = b.y - qy;
      const RR = b.r + 3, pd2 = px * px + py * py;
      if (pd2 >= RR * RR) continue;
      const pd = Math.sqrt(pd2) || 1e-6, nx = px / pd, ny = py / pd;
      b.x += nx * (RR - pd); b.y += ny * (RR - pd);
      const rx = qx - g.x, ry = qy - g.y;
      bounceOff(w, b, nx, ny, 'wood', -g.w * ry, g.w * rx);
      b.contact = 3;
    }
  }

  // A pulley: two trays on one rope over a wheel. One goes down exactly as far as the other goes up,
  // so a heavy ball in one tray lifts a light ball in the other.
  function trayOf(p, side) {
    // side -1 = left tray, which goes down as s grows; the right one goes up just as much -- or, held by n ropes
    // (a block and tackle), up only 1/n as far, so it feels n times lighter
    const k = side < 0 ? 1 : 1 / (p.n || 1);
    return { cx: p.x + side * p.half, y: side < 0 ? p.y + p.drop + p.s : p.y + p.drop - p.s * k, vy: side < 0 ? p.v : -p.v * k, k };
  }
  function collidePulley(w, b, p, dt) {
    for (const side of [-1, 1]) {
      const t = trayOf(p, side), hw = 15;
      // the tray floor and its two little lips
      const parts = [[t.cx - hw, t.y, t.cx + hw, t.y], [t.cx - hw, t.y, t.cx - hw, t.y - 6], [t.cx + hw, t.y, t.cx + hw, t.y - 6]];
      for (const q of parts) {
        const ax = q[0], ay = q[1], ex = q[2] - ax, ey = q[3] - ay;
        let u = ((b.x - ax) * ex + (b.y - ay) * ey) / (ex * ex + ey * ey);
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const qx = ax + ex * u, qy = ay + ey * u;
        let dx = b.x - qx, dy = b.y - qy;
        const R = b.r + 2.5, d2 = dx * dx + dy * dy;
        if (d2 >= R * R) continue;
        const d = Math.sqrt(d2) || 1e-6, nx = dx / d, ny = dy / d;
        b.x += nx * (R - d); b.y += ny * (R - d);
        const vn = b.vx * nx + (b.vy - t.vy) * ny;
        if (vn < 0) {
          const n = p.n || 1, M = p.mass * (1 + 1 / (n * n));      // how heavy the rope + both trays feel
          let e = b.bounce * 0.4; if (-vn < 28) e = 0;
          const j = -(1 + e) * vn / (b.inv + ny * ny * t.k * t.k / M);
          b.vx += j * nx * b.inv; b.vy += j * ny * b.inv;
          p.v += (side < 0 ? -1 : 1) * j * ny * t.k / M;   // the push on the tray goes into the rope
          if (-vn > 60) w.events.push({ type: 'bounce', x: qx, y: qy, speed: -vn, mat: 'wood', kind: b.kind });
        }
        touch(b, 'wood', nx, ny, dt);
      }
    }
  }

  function collideCircle(w, b, c, dt) {
    let dx = b.x - c.x, dy = b.y - c.y;
    const R = b.r + c.r, d2 = dx * dx + dy * dy;
    if (d2 >= R * R) return;
    let d = Math.sqrt(d2) || 1e-6;
    const nx = dx / d, ny = dy / d;
    b.x = c.x + nx * R; b.y = c.y + ny * R;
    const hit = bounceOff(w, b, nx, ny, c.mat);
    if (c.mat === 'bumper' && hit > 40) c.flash = 1;
    touch(b, c.mat, nx, ny, dt);
  }

  function collideSeesaw(w, b, sw, dt) {
    const c = Math.cos(sw.ang), s = Math.sin(sw.ang);
    const ax = sw.x - c * sw.half, ay = sw.y - s * sw.half;
    const ex = 2 * c * sw.half, ey = 2 * s * sw.half;
    let u = ((b.x - ax) * ex + (b.y - ay) * ey) / (ex * ex + ey * ey);
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const qx = ax + ex * u, qy = ay + ey * u;
    let dx = b.x - qx, dy = b.y - qy;
    const R = b.r + 4, d2 = dx * dx + dy * dy;
    if (d2 >= R * R) return;
    const d = Math.sqrt(d2) || 1e-6;
    const nx = dx / d, ny = dy / d;
    b.x += nx * (R - d); b.y += ny * (R - d);
    // plank point velocity: w x r
    const rx = qx - sw.x, ry = qy - sw.y;
    const pvx = -sw.w * ry, pvy = sw.w * rx;
    const vn = (b.vx - pvx) * nx + (b.vy - pvy) * ny;
    if (vn < 0) {
      let e = b.bounce * 0.6;
      if (-vn < 28) e = 0;
      const rn = rx * ny - ry * nx;                 // r x n
      const j = -(1 + e) * vn / (b.inv + rn * rn / sw.I);
      b.vx += j * nx * b.inv; b.vy += j * ny * b.inv;
      sw.w -= j * rn / sw.I;
      if (-vn > 60) w.events.push({ type: 'bounce', x: qx, y: qy, speed: -vn, mat: 'wood', kind: b.kind });
    }
    touch(b, 'wood', nx, ny, dt);
  }

  function collideBalls(w, a, b) {
    let dx = b.x - a.x, dy = b.y - a.y;
    const R = a.r + b.r, d2 = dx * dx + dy * dy;
    if (d2 >= R * R) return;
    const d = Math.sqrt(d2) || 1e-6;
    const nx = dx / d, ny = dy / d;
    const over = R - d, inv = a.inv + b.inv;
    a.x -= nx * over * a.inv / inv; a.y -= ny * over * a.inv / inv;
    b.x += nx * over * b.inv / inv; b.y += ny * over * b.inv / inv;
    const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn >= 0) return;
    let e = Math.min(0.92, (a.bounce + b.bounce) / 2 + 0.25);
    if (-vn < 20) e = 0;
    const j = -(1 + e) * vn / inv;
    a.vx -= j * nx * a.inv; a.vy -= j * ny * a.inv;
    b.vx += j * nx * b.inv; b.vy += j * ny * b.inv;
    if (-vn > 50) w.events.push({ type: 'clack', x: a.x + nx * a.r, y: a.y + ny * a.r, speed: -vn });
  }

  function step(w) {
    const dt = DT;
    w.t += dt;
    if (w.frozen) return;
    const g = w.g * w.gdir;
    // seesaws turn
    w.seesaws.forEach((sw) => {
      sw.ang += sw.w * dt;
      sw.w *= 1 - 0.4 * dt;
      if (sw.ang > sw.max) { sw.ang = sw.max; if (sw.w > 0) sw.w *= -0.25; }
      if (sw.ang < -sw.max) { sw.ang = -sw.max; if (sw.w < 0) sw.w *= -0.25; }
    });
    w.fans.forEach((f) => { if (f.wait && w.powered) f.on = true; f.spin += (f.on ? 20 : 0) * dt; });
    // gears: motors drive, and every gear touching a turning gear turns the other way
    // (a smaller gear spins faster: rim speeds match, so w2 = -w1 * r1 / r2)
    if (w.gears.length) gearsStep(w, dt);
    // pulley trays: the rope keeps them balanced; they only move when the weights differ
    w.pulleys.forEach((p) => {
      p.v *= 1 - 0.6 * dt;
      p.s += p.v * dt;
      if (p.s > p.range) { p.s = p.range; if (p.v > 0) p.v = 0; }
      if (p.s < -p.range) { p.s = -p.range; if (p.v < 0) p.v = 0; }
    });
    w.segs.forEach((sg) => { if (sg.mat === 'belt' && (!sg.wait || w.powered)) sg.shift += sg.speed * dt; });
    // buttons: a ball sitting on one switches the machines on
    w.buttons.forEach((bt) => {
      const on = w.balls.some((b) => b.alive && Math.abs(b.x - bt.x) < 12 && b.y < bt.y && b.y > bt.y - b.r - 7);
      bt.down = Math.max(0, Math.min(1, bt.down + (on ? dt * 8 : -dt * 3)));
      if (on && !w.powered) { w.powered = true; w.events.push({ type: 'click', x: bt.x, y: bt.y }); }
    });
    for (const b of w.balls) {
      if (!b.alive) continue;
      b.vy += g * b.lift * dt;
      // fans push -- harder on light things (a push makes small masses speed up more)
      for (const f of w.fans) {
        if (!f.on) continue;
        const rx = b.x - f.x, ry = b.y - f.y;
        const along = rx * f.dx + ry * f.dy, side = Math.abs(rx * -f.dy + ry * f.dx);
        if (along > 0 && along < f.reach && side < f.width / 2 + b.r * 0.5) {
          const k = f.power * (1 - 0.6 * along / f.reach) * b.inv;
          b.vx += f.dx * k * dt; b.vy += f.dy * k * dt;
          b.inFan = true;
        }
      }
      // magnets only pull metal
      if (b.metal) {
        for (const m of w.magnets) {
          if (!m.on) continue;
          const dx = m.x - b.x, dy = m.y - b.y, d = Math.hypot(dx, dy);
          if (d < m.reach && d > 1) {
            const k = m.pull / Math.max(d, 14);
            b.vx += dx / d * k * dt; b.vy += dy / d * k * dt;
          }
        }
      }
      if (b.drag) { const k = Math.max(0, 1 - b.drag * dt); b.vx *= k; b.vy *= k; }
      // speed limit keeps things sane
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 1100) { b.vx *= 1100 / sp; b.vy *= 1100 / sp; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.contact > 0) b.contact--;
      else b.onIce = false;
      b.ang += b.spin * dt;
    }
    // balls hit each other
    for (let i = 0; i < w.balls.length; i++) {
      const a = w.balls[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < w.balls.length; j++) if (w.balls[j].alive) collideBalls(w, a, w.balls[j]);
    }
    for (const b of w.balls) {
      if (!b.alive) continue;
      for (const s of w.segs) collideSeg(w, b, s, dt);
      for (const c of w.circles) collideCircle(w, b, c, dt);
      for (const sw of w.seesaws) collideSeesaw(w, b, sw, dt);
      for (const gr of w.gears) collideGear(w, b, gr, dt);
      for (const pl of w.pulleys) collidePulley(w, b, pl, dt);
      for (const bt of w.buttons) {     // the button's plate is solid
        if (Math.abs(b.x - bt.x) < 12 + b.r * 0.5) {
          const top = bt.y - 4 + bt.down * 2.5;
          if (b.y > top - b.r && b.y < bt.y + 2) { b.y = top - b.r; if (b.vy > 0) b.vy = 0; touch(b, 'wall', 0, -1, dt); }
        }
      }
      if (b.tether) {
        const t = b.tether, dx = b.x - t.x, dy = b.y - t.y, d = Math.hypot(dx, dy);
        if (d > t.len) {
          const ux = dx / d, uy = dy / d;
          b.x = t.x + ux * t.len; b.y = t.y + uy * t.len;
          const vr = b.vx * ux + b.vy * uy;
          if (vr > 0) { b.vx -= vr * ux; b.vy -= vr * uy; }
          if (!b.contact) b.spin *= 0.99;
        }
      }
      if (b.popped) {
        b.alive = false;
        w.events.push({ type: 'pop', x: b.x, y: b.y });
        if (b.hero && !w.done) { w.done = 'fail'; w.why = 'pop'; }
        continue;
      }
      // trails
      if (w.trails && ((w.t * 240) | 0) % 6 === 0) {
        b.trail.push(b.x, b.y);
        if (b.trail.length > 400) b.trail.splice(0, 2);
      }
      // off the screen
      if (b.x < -40 || b.x > FIELD.w + 40 || b.y > FIELD.bottom + 60 || b.y < -60) {
        b.alive = false;
        if (b.hero && !w.done) { w.done = 'fail'; w.why = 'gone'; }
        w.events.push({ type: 'gone', x: b.x, y: b.y });
      }
    }
    // stars, goals, resting
    let heroes = 0, home = 0;
    for (const b of w.balls) {     // how long each ball has been sitting still (not just the red one)
      const sp = Math.hypot(b.vx, b.vy);
      b.restT = sp < 5 ? b.restT + dt : 0;
    }
    for (const b of w.balls) {
      if (!b.hero) continue;
      heroes++;
      if (!b.alive) continue;
      w.stars.forEach((s, i) => {
        if (!s.got && Math.hypot(b.x - s.x, b.y - s.y) < b.r + 8) {
          s.got = true; w.events.push({ type: 'star', x: s.x, y: s.y, i });
        }
      });
      if (b.home || inGoal(w, b)) {
        if (!b.home) { b.home = true; w.events.push({ type: 'home', x: b.x, y: b.y }); }
        home++;
      }
    }
    if (!w.done && heroes && home === heroes) { w.done = 'win'; w.won = true; }
    if (!w.done) {
      // stuck only once EVERYTHING has stopped: a red ball waiting to be hit by a bowling ball that
      // is still rolling at it isn't stuck yet (that failed BUMP! and SEESAW LAUNCH too early)
      const still = (b) => !b.alive || b.home || b.tether || b.restT > 1.4;
      const stuck = w.balls.some((b) => b.hero && b.alive && !b.home && b.restT > 1.4) && w.balls.every(still);
      if (stuck && w.bounds) { w.done = 'fail'; w.why = 'stuck'; }
    }
  }

  // Gears pass on SPEED and TORQUE (turning strength). Power stays the same, so what one gains the other loses:
  //   meshing gears turn opposite ways, w2 = -w1 * r1 / r2 and torque2 = torque1 * r2 / r1 (big gear: slow but strong)
  //   gears on one axle turn together (same speed, same torque): stack them and the gearing multiplies
  //   a chain (or belt) joins two axles far apart: same direction, and the same r1 / r2 trade as meshing gears
  // how strong a winch's drum has to turn: the crate, or for an elevator the car minus its counterweight
  // (too MUCH counterweight is just as bad: then the motor has to hold the weight back)
  function winchNeed(q) { return q.elev ? Math.abs(q.need - q.cw) : q.need; }
  function gearAt(w, x, y) { let best = null; for (const g of w.gears) if (Math.hypot(g.x - x, g.y - y) < 2 && (!best || g.r > best.r)) best = g; return best; }
  function gearsStep(w, dt) {
    w.gears.forEach((g) => { g.w = g.motor && (!g.wait || w.powered) ? g.motor : 0; g.tq = g.w ? (g.strength || 1) : 0; g.set = !!g.w; g.stall = false; });
    const queue = w.gears.filter((g) => g.set);
    const pass = (a, g, wv, tq) => { if (g.set) return; g.w = wv; g.tq = tq; g.set = true; queue.push(g); };
    while (queue.length) {
      const a = queue.shift();
      for (const g of w.gears) {
        if (g.set) continue;
        const d = Math.hypot(g.x - a.x, g.y - a.y);
        if (d < 1.5) pass(a, g, a.w, a.tq);
        else if (Math.abs(d - a.r - g.r) < GEAR_TEETH + 1.5) pass(a, g, -a.w * a.r / g.r, a.tq * g.r / a.r);
      }
      for (const c of w.chains) {
        const A = gearAt(w, c.ax, c.ay), B = gearAt(w, c.bx, c.by);
        if (!A || !B) continue;
        const from = Math.hypot(a.x - c.ax, a.y - c.ay) < 2 ? A : Math.hypot(a.x - c.bx, a.y - c.by) < 2 ? B : null;
        if (!from) continue;
        const to = from === A ? B : A;
        pass(from, to, (c.crossed ? -1 : 1) * from.w * from.r / to.r, from.tq * to.r / from.r);
      }
    }
    // winches: is the drum's gear strong enough for the crate? Too weak and the motor STALLS (it stops, straining).
    // Strong enough, and it slows down a bit under the load, more when the load is close to what it can do.
    let stall = false, f = 1;
    for (const q of w.winches) {
      const g = gearAt(w, q.x, q.y);
      q.gear = g; q.tq = g && g.set ? g.tq : 0;
      if (!g || !g.set || q.lift <= 0 && -q.side * g.w < 0) continue;      // not turning, or unwinding a rope that's already slack
      const need = winchNeed(q);
      if (q.tq < need - 1e-6) stall = true;
      else f = Math.min(f, 1 - 0.5 * need / q.tq);
    }
    w.stall = stall;
    w.gears.forEach((g) => { if (stall && g.set) { g.stall = true; g.w = 0; } else g.w *= f; g.ang += g.w * dt; });
    for (const c of w.chains) { const A = gearAt(w, c.ax, c.ay); if (A) c.shift += A.w * A.r * dt; }
    for (const q of w.winches) {
      const g = q.gear, v = g ? -q.side * g.w * q.dr : 0;
      q.lift = Math.max(0, Math.min(q.max, q.lift + v * dt));
      q.stallT = stall && g && g.set ? q.stallT + dt : 0;
      q.wrongT = g && g.set && v < 0 && q.lift <= 0 ? q.wrongT + dt : 0;
      q.stillT = !g || !g.set ? q.stillT + dt : 0;
      // the crate picks up stars on its way up
      const cx = q.x + q.side * q.dr, bot = q.floor - q.lift;
      w.stars.forEach((st, i) => { if (!st.got && Math.abs(st.x - cx) < 14 && st.y > bot - 28 && st.y < bot + 2) { st.got = true; w.events.push({ type: 'star', x: st.x, y: st.y, i }); } });
    }
    if (w.liftLevel && !w.done && w.winches.length) {
      if (w.winches.every((q) => q.lift >= q.target)) { w.done = 'win'; w.won = true; w.events.push({ type: 'home', x: w.winches[0].x, y: w.winches[0].y }); }
      else if (w.winches.some((q) => q.stallT > 1.6)) { w.done = 'fail'; w.why = 'heavy'; }
      else if (w.winches.some((q) => q.wrongT > 1.6)) { w.done = 'fail'; w.why = 'wrong'; }
      else if (w.winches.some((q) => q.stillT > 2.5)) { w.done = 'fail'; w.why = 'still'; }
    }
  }

  function inGoal(w, b) {
    for (const g of w.goals) {
      if (g.type === 'ring') {
        if (Math.hypot(b.x - g.x, b.y - g.y) < (g.r || 16)) return true;
      } else if (Math.abs(b.x - g.x) < g.w / 2) {
        if (!g.down && b.y > g.y - g.h + 4 && b.y < g.y) return true;
        if (g.down && b.y < g.y + g.h - 4 && b.y > g.y) return true;
      }
    }
    return false;
  }

  function runHeadless(level, placed, maxSec) {
    const w = makeWorld(level, placed);
    const n = (maxSec || 14) / DT;
    for (let i = 0; i < n && !w.done; i++) { step(w); w.events.length = 0; }
    return { win: w.done === 'win', why: w.why, stars: w.stars.filter((s) => s.got).length, time: w.t };
  }

  global.BoingPhys = { DT, G, FIELD, BALLS, MATS, PIECES, rad, lineOf, makeBall, makeWorld, addPiece, step, inGoal, runHeadless, trayOf, gearAt, winchNeed };
})(typeof window !== 'undefined' ? window : globalThis);
