// DreamClay: squishy 3D clay made of signed distance fields. Two studios share one engine:
//   SCULPT        -- stick balls, blocks, noodles, donuts, cans and cones together; they melt into each other.
//   MONSTER MAKER -- pick a body, stick on eyes, mouths, horns, arms, legs, tails and hats; ALIVE makes it wiggle.
// clay.js draws (window.DreamClayEngine), parts.js is the shelf (window.DreamClayParts), gizmo.js is the
// move / rotate / scale handles (window.DreamClayGizmo), this file is the rest.
// No score -- it's an art toy.
(function () {
  'use strict';
  const E = window.DreamClayEngine, PARTS = window.DreamClayParts, GIZ = window.DreamClayGizmo;
  const V = E.V, Q = E.Q, M = E.mirror, ID = [0, 0, 0, 1];
  const stage = document.getElementById('stage');
  const screen = document.getElementById('screen');
  const PREF_KEY = 'dreamClay.save', GAL_KEY = 'dreamClay.gallery';
  const SCENE_KEY = { sculpt: 'dreamClay.sculpt', monster: 'dreamClay.monster' };
  const FLOOR = -1.6, UNDO_MAX = 40;

  function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  const pref = load(PREF_KEY) || {};
  function storePref() { put(PREF_KEY, pref); }

  // ---------------------------------------------------------------- colours, looks, backdrops
  const PALETTE = [
    ['RED', '#e63946'], ['ORANGE', '#ff8c2a'], ['YELLOW', '#ffd23f'], ['LIME', '#a7e05a'], ['GREEN', '#2fb36b'], ['TEAL', '#1fbfb0'],
    ['SKY', '#5ec8f5'], ['BLUE', '#3a6ff0'], ['PURPLE', '#8a4fe0'], ['PINK', '#ff8fc7'], ['MAGENTA', '#e0399b'], ['PEACH', '#ffc8a2'],
    ['TAN', '#d9a066'], ['BROWN', '#8a5232'], ['WHITE', '#f7f4ef'], ['GRAY', '#9a98a8'], ['BLACK', '#2a2433'], ['GOLD', '#e8b931']
  ];
  const MONSTER_COLORS = ['#a7e05a', '#2fb36b', '#1fbfb0', '#5ec8f5', '#3a6ff0', '#8a4fe0', '#ff8fc7', '#e0399b', '#ff8c2a', '#ffd23f', '#e63946'];
  const LOOKS = [
    { id: 'clay', name: 'CLAY', css: 'radial-gradient(circle at 35% 30%, #ffd9bd, #e0895a 55%, #9c4c2a)' },
    { id: 'toy', name: 'TOY', css: 'radial-gradient(circle at 32% 28%, #fff 0 8%, #ff5d73 20%, #c81d3c 78%)' },
    { id: 'jelly', name: 'JELLY', css: 'radial-gradient(circle at 35% 30%, #fff 0 6%, #9cf7cf 22%, #22b07a 80%)' },
    { id: 'metal', name: 'METAL', css: 'radial-gradient(circle at 35% 30%, #fff, #d0d4de 25%, #6b7080 55%, #eceef3 78%, #4a4d58)' },
    { id: 'glitter', name: 'GLITTER', css: 'radial-gradient(circle at 70% 40%, #fff 0 4%, transparent 7%), radial-gradient(circle at 40% 70%, #fff 0 3%, transparent 6%), radial-gradient(circle at 35% 30%, #fff 0 6%, #c77dff 25%, #6a1fb0 80%)' },
    { id: 'glow', name: 'GLOW', css: 'radial-gradient(circle, #1b0f3a 38%, #ff4fd8 66%, #ffd6fb 76%, #1b0f3a 96%)' }
  ];
  const BGS = [
    { name: 'DREAMY', bg1: '#cdb8f0', bg2: '#f6c9b5', plate: '#fff4ec' },
    { name: 'SKY', bg1: '#9fd3ff', bg2: '#eef7ff', plate: '#ffffff' },
    { name: 'MINT', bg1: '#a9ebcd', bg2: '#f3fff8', plate: '#ffffff' },
    { name: 'CANDY', bg1: '#ffbfe1', bg2: '#fff0f7', plate: '#ffffff' },
    { name: 'SUNNY', bg1: '#ffd977', bg2: '#fff6dc', plate: '#fffaf0' },
    { name: 'NIGHT', bg1: '#1c1747', bg2: '#3a2d6b', plate: '#4b3f80' }
  ];
  const rgbCache = {};
  function hexRGB(h) {
    if (rgbCache[h]) return rgbCache[h];
    return (rgbCache[h] = [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]);
  }
  function rgbHex(c) { return '#' + c.map((v) => ('0' + Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16)).slice(-2)).join(''); }
  function darken(h, f) { return rgbHex(hexRGB(h).map((v) => v * (f || 0.68))); }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // ---------------------------------------------------------------- state
  const ST = {
    screen: 'title', mode: 'sculpt',
    groups: [], sel: -1,
    cat: 'body', scoop: false, mirror: M.axes(pref.mirror), squishMode: 'pull', squishSize: 2, moveAll: false,
    // Sculpt's mirror line, carried along when MOVE ALL moves the whole sculpture
    sframe: { kind: 'frame', pivot: [0, 0, 0], bq: [0, 0, 0, 1], n: [0, 0, 1], shapes: [] },
    color: typeof pref.color === 'number' ? pref.color : 1,
    look: typeof pref.look === 'number' ? pref.look : 0,
    bg: typeof pref.bg === 'number' ? pref.bg : 0,
    // the handles: which tool ('' = put away) and which way they point
    tool: typeof pref.tool === 'string' ? pref.tool : 'move', space: pref.space || 'world',
    jiggle: false, alive: !!pref.alive,
    undo: [], redo: [], galId: null, name: '',
    cam: defaultCam()
  };
  let nextId = 1;
  function defaultCam() { return { yaw: 0.45, pitch: 0.28, dist: 7.2, target: [0, -0.25, 0], focal: 2.2 }; }
  const now = () => performance.now() / 1000;
  const curHex = () => PALETTE[ST.color][1];

  // ---------------------------------------------------------------- sizing
  function fit() {
    const typing = document.activeElement;
    if (typing && typing.matches('.namebox')) return;       // the tablet's keyboard came up: the room it takes is no reason to rebuild the page
    const tall = window.innerHeight > window.innerWidth * 1.05;
    document.documentElement.classList.toggle('tall', tall);
    const r = stage.getBoundingClientRect();
    // the stage fills the window: 1em is a 30th of its short side, capped so the long side still has the 53.3em the layout needs
    stage.style.fontSize = (tall ? Math.min(r.width / 30, r.height / 53.33) : Math.min(r.height / 30, r.width / 53.33)) + 'px';
  }
  window.addEventListener('resize', fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);

  // ---------------------------------------------------------------- little helpers
  let toastEl = null, toastT = 0;
  function toast(msg, ms) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast hide'; stage.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.remove('hide');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.add('hide'), ms || 3000);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  let actx = null;
  function tone(f0, f1, d, type, vol) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
      g.gain.setValueAtTime(vol || 0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
    } catch (e) { /* no audio */ }
  }
  const sfx = {
    pop: () => { tone(300, 900, 0.12, 'sine', 0.09); },
    squish: () => { tone(180, 110, 0.18, 'triangle', 0.07); },
    boing: () => { tone(200, 520, 0.08, 'sine', 0.08); setTimeout(() => tone(520, 260, 0.22, 'sine', 0.06), 70); },
    bloop: () => { tone(500, 120, 0.2, 'sine', 0.08); },
    click: () => { tone(700, 700, 0.05, 'triangle', 0.05); }
  };

  // ---------------------------------------------------------------- the canvas + engine
  const cv = document.createElement('canvas'); cv.id = 'clay';
  screen.appendChild(cv);
  fit();
  E.init(cv);
  let SC = E.ok ? E.compile([]) : null;  // the compiled scene that is on screen
  let dirty = true, redraw = true, stillWanted = false, lastFast = 0, pointerBusy = false;
  function changed() { dirty = true; redraw = true; scheduleSave(); }
  function poke() { redraw = true; }
  if (window.ResizeObserver) new ResizeObserver(() => { if (E.ok && E.resize()) poke(); }).observe(cv);
  E.onLost = () => toast('The clay picture took a nap. It will wake up in a moment...');
  E.onRestored = () => { dirty = true; redraw = true; };
  if (/Android|Silk|Kindle|KF[A-Z]/i.test(navigator.userAgent)) { E.fastScale = 0.36; E.quality = 0; }
  else if (!/iPhone|iPad|Mobile/i.test(navigator.userAgent)) { E.fastScale = 0.55; E.quality = 1; }

  // ---------------------------------------------------------------- the scene: groups of shapes
  // group: { id, kind: 'free'|'body'|'part'|'ghost', part, cat, mirror, color, follow, pivot, n, shapes:[...] }
  // shape: { t, p, s, q, c ('main'|'dark'|'#hex'), k, carve, round, role, ec }
  function newGroup(o) {
    return Object.assign({ id: nextId++, kind: 'free', part: '', cat: '', mirror: '', color: curHex(), follow: false, pivot: [0, 0, 0], n: [0, 0, 1], shapes: [] }, o);
  }
  const bodyG = () => ST.groups.find((g) => g.kind === 'body');
  const groupById = (id) => ST.groups.find((g) => g.id === id);
  function colOf(g) { if (g.follow) { const b = bodyG(); if (b) return b.color; } return g.color; }
  function resolveCol(c, base) { return c === 'main' ? hexRGB(base) : c === 'dark' ? hexRGB(darken(base)) : hexRGB(c || base); }
  function live(g) { return g.kind !== 'ghost' && g.dying == null; }
  // the mirror line runs down the middle of the body and travels and turns with it (the world middle in Sculpt)
  function mframe() { const b = bodyG(); return b ? { o: b.pivot, q: b.bq || ID } : { o: ST.sframe.pivot, q: ST.sframe.bq || ID }; }
  function resetSframe() { ST.sframe = { kind: 'frame', pivot: [0, 0, 0], bq: ID.slice(), n: [0, 0, 1], shapes: [] }; }
  const allMode = () => ST.mode === 'sculpt' && ST.moveAll;
  const toL = (F, p) => Q.rot(Q.conj(F.q), V.sub(p, F.o));
  const LEFT = [0];   // the side across the X plane, where the other eye goes
  const sidesOf = (g, F) => M.sides(g.mirror, F || mframe(), g.pivot);
  function slots(g) { return g.shapes.length * sidesOf(g).length; }
  function usedSlots() { return ST.groups.reduce((n, g) => n + (g.kind === 'ghost' ? 0 : slots(g)), 0); }

  function moveGroup(g, d) {
    g.pivot = V.add(g.pivot, d);
    g.shapes.forEach((s) => { s.p = V.add(s.p, d); if (s.ec) s.ec = V.add(s.ec, d); });
  }
  function scaleGroup(g, f, about) {
    const sc = (v) => V.add(about, V.mul(V.sub(v, about), f));
    g.pivot = sc(g.pivot);
    g.shapes.forEach((s) => { s.p = sc(s.p); if (s.ec) s.ec = sc(s.ec); s.s = s.s.map((v) => Math.max(0.012, Math.min(4, v * f))); s.k = Math.max(0.002, s.k * f); });
  }
  // stretch along one direction. Balls and blocks can go any shape; the round ones stay round and get fatter
  function stretchGroup(g, f, axis, about) {
    const st = (v) => V.add(v, V.mul(axis, V.dot(v, axis) * (f - 1))), at = (p) => V.add(about, st(V.sub(p, about)));
    g.pivot = at(g.pivot);
    g.shapes.forEach((s) => {
      s.p = at(s.p); if (s.ec) s.ec = at(s.ec);
      const k = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((u) => V.len(st(Q.rot(s.q, u))));
      const round = Math.abs(Math.log(k[0])) > Math.abs(Math.log(k[2])) ? k[0] : k[2];
      const m = s.t === 'ball' || s.t === 'block' ? k : s.t === 'donut' ? [round, k[1], k[1]] : [round, k[1], round];
      s.s = s.s.map((v, i) => Math.max(0.012, Math.min(4, v * m[i])));
    });
  }
  function rotateGroup(g, q, about) {
    const rt = (v) => V.add(about, Q.rot(q, V.sub(v, about)));
    g.pivot = rt(g.pivot); g.n = Q.rot(q, g.n);
    if (g.kind === 'body' || g.kind === 'frame') g.bq = Q.norm(Q.mul(q, g.bq || ID));
    g.shapes.forEach((s) => { s.p = rt(s.p); if (s.ec) s.ec = rt(s.ec); s.q = Q.norm(Q.mul(q, s.q)); });
  }
  function reflectShapeData(s, F, side) {
    const o = Object.assign({}, s);
    o.p = M.pt(F, s.p, side); o.q = M.quat(F, s.q, side);
    if (s.ec) o.ec = M.pt(F, s.ec, side);
    return o;
  }
  // you touched a mirror copy: that one becomes the real one, so it follows your finger. Looks just the same
  function takeSide(g, side) {
    const F = mframe();
    g.shapes = g.shapes.map((s) => reflectShapeData(s, F, side));
    g.pivot = M.pt(F, g.pivot, side); g.n = M.dir(F, g.n, side);
  }
  // which way a group itself is turned (LOCAL). Parts don't store it: their first plain shape, minus the tilt it has on the shelf
  function turnOf(g) {
    if (g.kind === 'body' || g.kind === 'frame') return g.bq || ID;
    const def = PARTS.BY[g.part];
    if (!def || def.shapes.length !== g.shapes.length) return g.shapes[0].q;
    const i = Math.max(0, def.shapes.findIndex((s) => !s.r || (!s.r[1] && !s.r[2])));
    return Q.norm(Q.mul(g.shapes[i].q, Q.conj(Q.euler.apply(null, def.shapes[i].r || [0, 0, 0]))));
  }
  function copyShapes(list) { return list.map((s) => Object.assign({}, s, { p: s.p.slice(), s: s.s.slice(), q: s.q.slice(), ec: s.ec ? s.ec.slice() : undefined })); }
  // the groups a gesture moves: in Monster Maker the body carries the whole monster
  function affected(g) {
    if (ST.mode === 'monster' && g.kind === 'body') return ST.groups.filter(live);
    if (allMode()) return ST.groups.filter(live).concat([ST.sframe]);   // MOVE ALL: the whole sculpture, mirror line too
    return [g];
  }
  // what BIGGER, TURN and pinches turn around: the shape, or the middle of everything with MOVE ALL
  function aboutOf(g) {
    if (!allMode()) return g.pivot.slice();
    const L = ST.groups.filter(live); if (!L.length) return g.pivot.slice();
    return V.mul(L.reduce((a, x) => V.add(a, x.pivot), [0, 0, 0]), 1 / L.length);
  }

  // ---------------------------------------------------------------- animation
  function spring(u) { if (u <= 0) return 0; if (u >= 0.9) return 1; return 1 - Math.exp(-7 * u) * Math.cos(13 * u); }
  function easeOut(u) { u = Math.min(1, Math.max(0, u)); return 1 - (1 - u) * (1 - u) * (1 - u); }
  function axisRot(ax, ang) { return V.len(ax) < 0.15 ? null : Q.axis(ax, ang); }
  function groupAnim(g, t) {
    if (t == null) return null;
    let f = 1, sq = null, rot = null, off = null;
    if (g.born != null) { const u = t - g.born; if (u < 0.9) f = spring(u); }
    if (g.dying != null) f *= Math.max(0, 1 - (t - g.dying) / 0.3);
    if (g.boing != null) { const u = t - g.boing; if (u < 1.3) { const a = -0.3 * Math.exp(-5 * u) * Math.cos(16 * u); sq = [1 - a * 0.5, 1 + a, 1 - a * 0.5]; } }
    if (g.slide != null) { const u = (t - g.slide.t0) / 0.45; if (u < 1) off = V.mul(g.slide.d, -(1 - easeOut(u))); }
    if (ST.alive && ST.mode === 'monster' && ST.screen === 'studio') {
      const ph = g.id * 1.37, n = g.n || [0, 0, 1];
      if (g.cat === 'eyes') { const b = (t + ph) % 4.3; if (b < 0.16) { const y = 0.1 + 0.9 * Math.abs(b - 0.08) / 0.08; sq = sq ? [sq[0], sq[1] * y, sq[2]] : [1, y, 1]; } }
      if (g.cat === 'arms') rot = axisRot(V.cross(n, [0, 1, 0]), 0.3 * Math.sin(t * 3.4 + ph));
      else if (g.cat === 'tail') rot = Q.axis([0, 1, 0], 0.42 * Math.sin(t * 5 + ph));
      else if (g.cat === 'ears' || g.cat === 'horns') rot = axisRot(V.cross(n, [0, 1, 0]), 0.1 * Math.sin(t * 2.6 + ph));
    }
    if (f === 1 && !sq && !rot && !off) return null;
    return { f, sq: sq || [1, 1, 1], rot, off, about: g.pivot };
  }
  function xf(r, A) {
    if (!A) return r;
    const sc = [A.sq[0] * A.f, A.sq[1] * A.f, A.sq[2] * A.f];
    const tp = (v) => {
      let d = V.sub(v, A.about); d = [d[0] * sc[0], d[1] * sc[1], d[2] * sc[2]];
      if (A.rot) d = Q.rot(A.rot, d);
      let o = V.add(A.about, d); if (A.off) o = V.add(o, A.off); return o;
    };
    const ax = [Q.rot(r.q, [1, 0, 0]), Q.rot(r.q, [0, 1, 0]), Q.rot(r.q, [0, 0, 1])];
    return {
      p: tp(r.p), ec: r.ec ? tp(r.ec) : r.ec,
      s: r.s.map((v, i) => v * Math.hypot(ax[i][0] * sc[0], ax[i][1] * sc[1], ax[i][2] * sc[2])),
      q: A.rot ? Q.mul(A.rot, r.q) : r.q, k: r.k * A.f
    };
  }
  function lookPupil(sh, T) {
    const rel = V.sub(sh.p, sh.ec), dist = V.len(rel), dir0 = V.mul(rel, 1 / (dist || 1));
    const want = V.norm(V.sub(T, sh.ec));
    const dw = V.dot(want, dir0);
    let tan = V.sub(want, V.mul(dir0, dw));
    const tl = V.len(tan); if (tl > 0.55) tan = V.mul(tan, 0.55 / tl);
    if (dw < 0) tan = V.mul(tan, 0.3);
    const dir = V.norm(V.add(dir0, tan));
    return { p: V.add(sh.ec, V.mul(dir, dist)), q: Q.mul(Q.fromTo(dir0, dir), sh.q) };
  }
  let lookPtr = null, lookPtrT = 0;
  function lookTarget(t) {
    if (lookPtr && t - lookPtrT < 3) return lookPtr;
    const b = E.basis(ST.cam);
    return V.add(b.pos, [Math.sin(t * 0.7) * 1.2, Math.sin(t * 0.43) * 0.6, 0]);
  }
  function anyAnim(t) {
    if (ST.screen === 'title') return true;
    if (ST.jiggle || (ST.alive && ST.mode === 'monster')) return true;
    if (camTween) return true;
    return ST.groups.some((g) => (g.born != null && t - g.born < 0.95) || g.dying != null || (g.boing != null && t - g.boing < 1.35) || (g.slide && t - g.slide.t0 < 0.5));
  }

  // the render list: groups -> world-space shapes for the engine (t = null: no animation, the resting pose)
  // ALIVE: the whole monster turns a little toward your finger (eased), the pupils do the rest
  const head = { y: 0, p: 0, t: -1 };
  function headTurn(t, T, F) {
    const l = toL(F, T), dz = Math.max(0.3, l[2]);
    const yT = Math.max(-0.42, Math.min(0.42, Math.atan2(l[0], dz) * 0.55));
    const pT = Math.max(-0.12, Math.min(0.16, Math.atan2(l[1], Math.hypot(l[0], dz)) * 0.45));
    const dt = head.t < 0 ? 0 : Math.min(0.1, Math.max(0, t - head.t)); head.t = t;
    const e = 1 - Math.exp(-dt * 4);
    head.y += (yT - head.y) * e; head.p += (pT - head.p) * e;
    if (Math.abs(head.y) < 1e-4 && Math.abs(head.p) < 1e-4) return null;
    const local = Q.mul(Q.axis([0, 1, 0], head.y), Q.axis([1, 0, 0], -head.p));
    return { q: Q.norm(Q.mul(Q.mul(F.q, local), Q.conj(F.q))), about: F.o };
  }
  // ALIVE meadow: the monster walks after your finger. Only the picture moves; the build itself stays put.
  const walk = { off: [0, 0, 0], wy: 0, target: null, move: 0, camSave: null };
  function resetWalk() { walk.off = [0, 0, 0]; walk.wy = 0; walk.target = null; walk.move = 0; }
  function walkTarget(R) {
    const p = planeHit(R, [0, FLOOR, 0], [0, 1, 0]); if (!p) return null;
    const b = bodyG(), c = b ? b.pivot : [0, 0, 0];
    let d = [p[0] - c[0], 0, p[2] - c[2]]; const l = Math.hypot(d[0], d[2]); if (l > 9) d = V.mul(d, 9 / l);
    return d;   // where the monster's middle should end up, as an offset from its studio spot
  }
  function stepWalk(t, dt) {
    let moving = false;
    if (walk.target) {
      const d = [walk.target[0] - walk.off[0], 0, walk.target[2] - walk.off[2]], l = Math.hypot(d[0], d[2]);
      if (l > 0.12) {
        const st = Math.min(l, dt * (1.2 + Math.min(2.2, l * 1.4)));
        walk.off = V.add(walk.off, V.mul(d, st / l)); moving = true;
        const fr = Q.rot(mframe().q, [0, 0, 1]);
        let want = Math.atan2(d[0], d[2]) - Math.atan2(fr[0], fr[2]), dy = want - walk.wy;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        walk.wy += dy * Math.min(1, dt * 7);
      } else walk.target = walk.target && gest && gest.type === 'walk' ? walk.target : null;
    }
    walk.move += ((moving ? 1 : 0) - walk.move) * Math.min(1, dt * 6);
    // the camera strolls along, keeping its own angle and zoom
    if (walk.camSave) {
      const want = V.add(walk.camSave.target, [walk.off[0], 0, walk.off[2]]);
      ST.cam.target = V.lerp(ST.cam.target, want, Math.min(1, dt * 3));
    }
  }
  function walkXf(t, MF) {
    if (!aliveScene() || t == null) return null;
    if (!walk.wy && !walk.move && !walk.off[0] && !walk.off[2]) return null;
    const m = walk.move, Qy = Q.axis([0, 1, 0], walk.wy);
    const fw = Q.rot(Qy, Q.rot(MF.q, [0, 0, 1]));
    const q = Q.norm(Q.mul(Q.axis([fw[0], 0, fw[2]], Math.sin(t * 11) * 0.11 * m), Qy));
    return { q, about: [MF.o[0], FLOOR, MF.o[2]], add: V.add(walk.off, [0, Math.abs(Math.sin(t * 11)) * 0.07 * m, 0]) };
  }
  function buildList(t, o) {
    o = o || {};
    const out = [];
    const anim = t != null, MF = mframe();
    let T = anim && ST.alive && ST.mode === 'monster' ? lookTarget(t) : null;
    const WK = walkXf(t, MF);
    if (WK && T) T = V.add(WK.about, Q.rot(Q.conj(WK.q), V.sub(V.sub(T, WK.add), WK.about)));
    const HEAD = T && ST.screen === 'studio' ? headTurn(t, T, MF) : null;
    if (HEAD) T = V.add(HEAD.about, Q.rot(Q.conj(HEAD.q), V.sub(T, HEAD.about)));   // the eyes finish what the head starts
    const bb = (T && ST.screen === 'studio') ? 0.035 * Math.sin(t * 2.6) : 0;
    const BOB = bb ? { f: 1, sq: [1 - bb * 0.5, 1 + bb, 1 - bb * 0.5], rot: null, off: null, about: [0, FLOOR, 0] } : null;
    for (const g of ST.groups) {
      if (o.exclude === g.id) continue;
      if (o.only && o.only.indexOf(g.id) < 0) continue;
      if (!anim && g.kind === 'ghost') continue;
      const A = anim ? groupAnim(g, t) : null;
      if (A && A.f < 0.03) continue;
      const base = colOf(g), sel = g.id === ST.sel || (ST.sel >= 0 && allMode() && live(g));
      for (const side of sidesOf(g, MF)) {
        for (const sh of g.shapes) {
          let r = { p: sh.p, q: sh.q, s: sh.s, k: sh.k, ec: sh.ec };
          if (T && sh.role === 'pupil' && sh.ec) { const L = lookPupil(sh, side.length ? M.pt(MF, T, side) : T); r.p = L.p; r.q = L.q; }
          if (anim && ST.alive && sh.role === 'spin') r.q = Q.mul(Q.axis([0, 1, 0], t * 9), r.q);
          r = xf(r, A);
          if (side.length) r = reflectShapeData(r, MF, side);
          if (HEAD) r = { p: V.add(HEAD.about, Q.rot(HEAD.q, V.sub(r.p, HEAD.about))), q: Q.mul(HEAD.q, r.q), s: r.s, k: r.k, ec: r.ec };
          if (BOB) r = xf(r, BOB);
          if (WK) r = { p: V.add(V.add(WK.about, Q.rot(WK.q, V.sub(r.p, WK.about))), WK.add), q: Q.mul(WK.q, r.q), s: r.s, k: r.k, ec: r.ec };
          out.push({ t: sh.t, p: r.p, s: r.s, q: r.q, k: r.k, col: resolveCol(sh.c, base), carve: sh.carve, round: sh.round, sel, gid: g.id, side });
        }
      }
    }
    return out;
  }
  const staticScene = (o) => E.compile(buildList(null, o));

  // ---------------------------------------------------------------- undo + saving
  function serialize() {
    return {
      v: 1, mode: ST.mode, name: ST.name, look: ST.look, bg: ST.bg, sf: { pivot: ST.sframe.pivot, bq: ST.sframe.bq },
      groups: ST.groups.filter((g) => g.kind !== 'ghost').map((g) => ({
        id: g.id, kind: g.kind, part: g.part, cat: g.cat, mirror: g.mirror, color: g.color, follow: g.follow, pivot: g.pivot, n: g.n, bq: g.bq, squish: g.squish,
        shapes: g.shapes.map((s) => {
          const o = { t: s.t, p: s.p, s: s.s, q: s.q, c: s.c, k: s.k };
          if (s.carve) o.carve = true; if (s.round) o.round = s.round; if (s.role) o.role = s.role; if (s.ec) o.ec = s.ec;
          return o;
        })
      }))
    };
  }
  function restore(data, keepLook) {
    if (!data || !Array.isArray(data.groups)) return false;
    ST.groups = data.groups.map((g) => Object.assign({}, g, { shapes: copyShapes(g.shapes) }));
    nextId = ST.groups.reduce((m, g) => Math.max(m, g.id), 0) + 1;
    resetSframe();
    if (data.sf && data.sf.pivot) { ST.sframe.pivot = data.sf.pivot.slice(); ST.sframe.bq = (data.sf.bq || ID).slice(); }
    if (!keepLook) {
      if (typeof data.look === 'number') ST.look = data.look;
      if (typeof data.bg === 'number') ST.bg = data.bg;
      ST.name = data.name || '';
    }
    ST.sel = -1;
    return true;
  }
  // named: also the monster's name, for a step that swaps it for another monster
  const snap = (named) => { const s = serialize(); return JSON.stringify({ groups: s.groups, sf: s.sf, name: named ? s.name : undefined }); };
  function stepTo(from, to) {
    const back = JSON.parse(from.pop()), named = back.name != null;
    to.push(snap(named));
    restore(back, true);
    if (named) { ST.name = back.name; showName(); }
  }
  function pushUndo(named) {
    ST.undo.push(snap(named));
    if (ST.undo.length > UNDO_MAX) ST.undo.shift();
    ST.redo.length = 0;
    updateTop();
  }
  function undo() {
    if (!ST.undo.length) { toast('Nothing to undo'); return; }
    stepTo(ST.undo, ST.redo);
    sfx.squish(); changed(); renderSide(); updateTop();
  }
  function redo() {
    if (!ST.redo.length) return;
    stepTo(ST.redo, ST.undo);
    sfx.squish(); changed(); renderSide(); updateTop();
  }
  let saveT = 0, warned = false;
  function scheduleSave() {
    if (ST.screen !== 'studio') return;
    clearTimeout(saveT); saveT = setTimeout(saveNow, 1000);
  }
  function saveNow() {
    if (ST.screen !== 'studio') return;
    if (!put(SCENE_KEY[ST.mode], Object.assign(serialize(), { galId: ST.galId })) && !warned) {
      warned = true;
      toast('This tablet is out of room, so this clay may not be here next time. Delete some old ones in MY CLAY!', 6000);
    }
    pref.look = ST.look; pref.bg = ST.bg; pref.color = ST.color; pref.mirror = ST.mirror; pref.tool = ST.tool; pref.space = ST.space; pref.alive = ST.alive;
    storePref();
  }

  // ---------------------------------------------------------------- making things
  function planePoint(ray) {
    const b = ray.b, tgt = ST.cam.target;
    const t = V.dot(V.sub(tgt, ray.ro), b.f) / Math.max(0.05, V.dot(ray.rd, b.f));
    return V.add(ray.ro, V.mul(ray.rd, t));
  }
  function freeFromDef(def, hit) {
    const s = def.s.slice();
    const ext = { ball: s[1], block: s[1], noodle: s[1] + s[0], donut: s[1], can: s[1], cone: s[1] }[def.t] || 0.4;
    let p, q = ID.slice(), n = [0, 0, 1];
    if (hit.n) { n = hit.n; q = Q.fromTo([0, 1, 0], n); p = V.add(hit.p, V.mul(n, ST.scoop ? -ext * 0.15 : ext * 0.55)); }
    else p = hit.p;
    const g = newGroup({ kind: 'free', part: 'shape/' + def.id, mirror: ST.mirror, color: curHex(), pivot: p, n });
    g.shapes = [{ t: def.t, p, s, q, c: 'main', k: ST.scoop ? 0.06 : 0.18, carve: ST.scoop, round: def.round || 0 }];
    return g;
  }
  function frameFor(def, n) {
    if (def.upright) return ID.slice();
    const Z = V.norm(n);
    if (def.face === 'front') {
      const tz = V.sub([0, 0, 1], V.mul(Z, Z[2]));
      if (V.len(tz) > 0.25) { const X = V.mul(V.norm(tz), -1); return Q.fromBasis(X, V.cross(Z, X), Z); }
    }
    const Y = Math.abs(Z[1]) < 0.97 ? V.norm(V.sub([0, 1, 0], V.mul(Z, Z[1]))) : V.norm(V.sub([0, 0, -1], V.mul(Z, Z[2])));
    return Q.fromBasis(V.cross(Y, Z), Y, Z);
  }
  function partColor(def) {
    const b = bodyG(), bc = b ? b.color : curHex();
    if (!def.col || def.col === 'body') return { color: bc, follow: true };
    if (def.col === 'dark') return { color: darken(bc), follow: false };
    return { color: def.col, follow: false };
  }
  function partShapes(def, at, R) {
    return def.shapes.map((sh) => ({
      t: sh.t, p: V.add(at, Q.rot(R, sh.p)), s: sh.s.slice(), q: Q.norm(Q.mul(R, Q.euler.apply(null, sh.r || [0, 0, 0]))),
      c: sh.c || 'main', k: sh.k != null ? sh.k : 0.05, carve: !!sh.carve, round: sh.round || 0, role: sh.role,
      ec: sh.ec ? V.add(at, Q.rot(R, sh.ec)) : undefined
    }));
  }
  function partFromDef(def, hit) {
    let at = hit.p.slice(), n = (hit.n || [0, 0, 1]).slice();
    const F = mframe(), lx = toL(F, at)[0];
    const left = def.pair && lx < -0.08, at0 = at.slice(), n0 = n.slice();
    if (left) { at = M.pt(F, at, LEFT); n = M.dir(F, n, LEFT); }   // build it on the right, then flip, so both sides look the same
    const R = frameFor(def, n);
    const pc = partColor(def);
    const g = newGroup({ kind: 'part', part: def.cat + '/' + def.id, cat: def.cat, mirror: def.pair && Math.abs(lx) > 0.08 ? 'x' : '',
      color: pc.color, follow: pc.follow, pivot: at, n });
    g.shapes = partShapes(def, at, R);
    if (left) { g.shapes = g.shapes.map((s) => reflectShapeData(s, F, LEFT)); g.pivot = at0; g.n = n0; }
    return g;
  }
  function makeFromKey(key, hit) {
    const [kind, a, b] = key.split('/');
    if (kind === 'shape') return freeFromDef(SHAPE_BY[a], hit);
    return partFromDef(PARTS.BY[a + '/' + b], hit);
  }
  function fits(g) {
    if (usedSlots() + slots(g) <= E.maxShapes) return true;
    toast('Your clay is full! Delete something first.', 3500);
    return false;
  }
  function addGroup(g, select) {
    if (!fits(g)) return false;
    g.born = now();
    ST.groups.push(g);
    if (select) ST.sel = g.id;
    sfx.pop(); changed(); renderSide();
    return true;
  }
  // tap on the shelf: put it in a good spot
  function defaultHit(key) {
    const [kind, a, b] = key.split('/');
    if (kind === 'shape') {
      const R = E.ray(ST.cam, 0.5, 0.5, E.aspect());
      const h = E.march(staticScene(), R.ro, R.rd);
      return h ? { p: h.p, n: h.n } : { p: planePoint(R) };
    }
    const cat = CAT_BY[a], def = PARTS.BY[a + '/' + b];
    const body = bodyG(), c = body ? body.pivot : [0, 0, 0];
    const same = ST.groups.filter((g) => g.cat === a && live(g)).length;
    const J = [[0, 0], [0, 0.32], [0, -0.26], [0.3, 0.16], [-0.24, 0.22], [0.12, -0.4]], j = J[same % J.length];
    const dir = Q.rot(body && body.bq || ID, V.norm(V.add(V.norm(def.spot || cat.spot || [0, 0, 1]), [j[0], j[1], 0])));
    const h = E.march(staticScene(), V.add(c, V.mul(dir, 7)), V.mul(dir, -1));
    return h ? { p: h.p, n: h.n } : { p: V.add(c, dir), n: dir };
  }
  function addFromShelf(key) {
    if (key.indexOf('squish/') === 0) { pickSquish(key); return; }
    if (key.indexOf('part/body/') === 0) { setBody(PARTS.BY[key.slice(5)]); return; }
    pushUndo();
    if (!addGroup(makeFromKey(key, defaultHit(key)), true)) ST.undo.pop();
    hint(ST.mode === 'monster' ? 'Drag it to move it. Pinch it to make it bigger!' : 'Drag it to move it. Pinch to grow or turn it!');
  }

  // ---- SQUISH: pull lumps out of the monster or push dents into it, right on the skin
  function squishing() { return ST.screen === 'studio' && ST.mode === 'monster' && ST.cat === 'squish' && !ST.alive; }
  function squishHint() { hint(ST.squishMode === 'pull' ? 'PULL: drag on your monster to pull clay out of it. Tap for a little bump.' : 'PUSH: drag on your monster to press a dent in it. Tap for a little dimple.'); }
  function pickSquish(key) { ST.squishSize = +key.split('/')[2] || 2; sfx.click(); renderShelf(); squishHint(); }
  function newSquish(at, n) {
    const b = bodyG(); if (!b) return null;
    const g = newGroup({ kind: 'part', part: 'squish/' + ST.squishMode, cat: 'squish', mirror: ST.mirror,
      color: b.color, follow: true, pivot: at.slice(), n: n.slice() });
    g.squish = { mode: ST.squishMode, r: SQUISH_SIZES[ST.squishSize - 1][1] };
    g.shapes = [{ t: 'ball', p: at.slice(), s: [0.1, 0.1, 0.1], q: ID.slice(), c: 'main', k: 0.05, carve: g.squish.mode === 'push', round: 0 }];
    if (usedSlots() + slots(g) > E.maxShapes) { hint('Your monster is full! Take something off first.'); return null; }
    // after the body and earlier squishes (so a dent can press into a lump), before parts (so it never cuts eyes or hats)
    let at2 = ST.groups.indexOf(b);
    ST.groups.forEach((x, i) => { if (x.cat === 'squish' && i > at2) at2 = i; });
    ST.groups.splice(at2 + 1, 0, g);
    return g;
  }
  // d: how far the finger moved (in the camera's plane); cur: where the finger is on the skin now (push grooves)
  function shapeSquish(g, d, cur) {
    const r = g.squish.r, n = V.norm(g.n), at = g.pivot, sh = g.shapes[0];
    let a, b;
    if (g.squish.mode === 'pull') {
      let L = V.len(d); const dd = L > 1.6 ? V.mul(d, 1.6 / L) : d; L = Math.min(1.6, L);
      a = V.sub(at, V.mul(n, r * 0.5));
      b = V.add(V.add(at, V.mul(n, r * 0.45 + L * 0.8)), V.mul(dd, 0.45));
      sh.k = r * 0.8; sh.carve = false;
    } else {
      a = V.add(at, V.mul(n, r * 0.4));
      b = cur ? V.add(cur.p, V.mul(cur.n || n, r * 0.4)) : a;
      const gl = V.sub(b, a), l = V.len(gl); if (l > 1.5) b = V.add(a, V.mul(gl, 1.5 / l));
      sh.k = r * 0.3; sh.carve = true;
    }
    const ax = V.sub(b, a), len = V.len(ax);
    sh.p = V.mul(V.add(a, b), 0.5);
    if (len < 0.01) { sh.t = 'ball'; sh.s = [r, r, r]; sh.q = ID.slice(); }
    else { sh.t = 'noodle'; sh.s = [r, len / 2, r]; sh.q = Q.fromTo([0, 1, 0], V.mul(ax, 1 / len)); }
  }

  function setBody(def, quiet) {
    if (!quiet) pushUndo();
    const t = now();
    let b = bodyG();
    if (!b) { b = newGroup({ kind: 'body', cat: 'body', color: pick(MONSTER_COLORS), pivot: [0, 0, 0] }); ST.groups.unshift(b); }
    else if (!quiet) {
      const ghost = Object.assign({}, b, { id: nextId++, kind: 'ghost', dying: t, born: null, boing: null, shapes: copyShapes(b.shapes) });
      ST.groups.splice(ST.groups.indexOf(b) + 1, 0, ghost);
    }
    b.part = 'body/' + def.id;
    b.shapes = partShapes(def, b.pivot, b.bq || ID);
    b.born = quiet ? null : t;
    // the parts slide onto the new body's skin
    const sc = staticScene({ only: [b.id] });
    ST.groups.forEach((g) => {
      if (g.kind !== 'part' || !live(g)) return;
      const rel = V.sub(g.pivot, b.pivot); if (V.len(rel) < 0.05) return;
      const dir = V.norm(rel), h = E.march(sc, V.add(b.pivot, V.mul(dir, 7)), V.mul(dir, -1));
      if (!h) return;
      const d = V.sub(h.p, g.pivot);
      moveGroup(g, d); if (!quiet) g.slide = { d, t0: t };
    });
    if (!quiet) { sfx.boing(); changed(); renderSide(); }
  }
  function partByKey(cat, id) { return PARTS.BY[cat + '/' + id]; }
  function starterMonster() {
    ST.groups = []; nextId = 1;
    setBody(partByKey('body', 'blob'), true);
    [['eyes', 'eye'], ['mouth', 'smile']].forEach(([c, id]) => { const g = makeFromKey('part/' + c + '/' + id, defaultHit('part/' + c + '/' + id)); ST.groups.push(g); });
  }
  function randomMonster() {
    pushUndo();
    const t = now();
    ST.groups.forEach((g) => { if (g.kind !== 'ghost') { g.kind = 'ghost'; g.dying = t; } });
    const body = newGroup({ kind: 'body', cat: 'body', color: pick(MONSTER_COLORS), pivot: [0, 0, 0] });
    body.shapes = partShapes(pick(CAT_BY.body.parts), body.pivot, ID);
    body.part = 'body/x'; body.born = t + 0.15;
    ST.groups.push(body);
    const plan = [['eyes', 1], ['mouth', 1], ['nose', 0.45], [Math.random() < 0.5 ? 'ears' : 'horns', 0.75], ['arms', 0.8], ['legs', 0.85], ['tail', 0.45], ['spikes', 0.35], ['hats', 0.3]];
    let i = 0;
    plan.forEach(([cat, chance]) => {
      if (Math.random() > chance) return;
      const def = pick(CAT_BY[cat].parts), key = 'part/' + cat + '/' + def.id;
      const g = makeFromKey(key, defaultHit(key));
      if (usedSlots() + slots(g) > E.maxShapes) return;
      g.born = t + 0.35 + i * 0.11; i++;
      ST.groups.push(g);
    });
    ST.sel = -1;
    sfx.boing(); changed(); renderSide();
  }
  function startScene(mode, kind) {
    resetSframe();
    ST.groups = []; ST.sel = -1; nextId = 1; ST.galId = null; ST.name = '';
    if (mode === 'monster') { if (kind === 'random') { randomMonster(); ST.undo.length = 0; } else starterMonster(); }
    else if (kind !== 'empty') {
      const g = newGroup({ kind: 'free', part: 'shape/ball', color: curHex(), pivot: [0, -0.75, 0] });
      g.shapes = [{ t: 'ball', p: [0, -0.75, 0], s: [0.85, 0.85, 0.85], q: ID.slice(), c: 'main', k: 0.18 }];
      ST.groups.push(g);
    }
    ST.groups.forEach((g) => { if (g.born == null && g.kind !== 'ghost') g.born = now() + 0.05; });
    changed();
  }

  // ---------------------------------------------------------------- the shelf
  const SHAPE_BY = {}; PARTS.SHAPES.forEach((s) => { SHAPE_BY[s.id] = s; });
  const CAT_BY = {}; PARTS.CATS.forEach((c) => { CAT_BY[c.id] = c; });
  const MONSTER_TABS = PARTS.CATS.map((c) => c.id).concat(['clay']);
  MONSTER_TABS.splice(1, 0, 'squish');
  const SQUISH_SIZES = [['SMALL', 0.13], ['MEDIUM', 0.21], ['BIG', 0.32]];
  function tabItems(cat) {
    if (cat === 'squish') return SQUISH_SIZES.map((z, i) => ({ key: 'squish/' + ST.squishMode + '/' + (i + 1), name: z[0] }));
    if (cat === 'clay') return PARTS.SHAPES.map((s) => ({ key: 'shape/' + s.id, name: s.name }));
    return CAT_BY[cat].parts.map((p) => ({ key: 'part/' + cat + '/' + p.id, name: p.name }));
  }
  function shelfItems() { return ST.mode === 'sculpt' ? tabItems('clay') : tabItems(ST.cat); }

  // thumbnails: the engine draws every shelf item once, a few per frame, when nothing else is busy
  const thumbs = {}, thumbQueue = [];
  const THUMB_BODY = '#8fd14f', THUMB_STUB = '#e4dafc';
  const THUMB_YAW = { eyes: 0.3, mouth: 0.25, nose: 0.6, ears: 0.9, horns: 0.9, arms: 1.15, legs: 0.5, tail: 1.3, spikes: 0.8, hats: 0.4, body: 0.5 };
  function thumbHTML(key) {
    if (thumbs[key]) return '<img src="' + thumbs[key] + '" alt="">';
    if (thumbQueue.indexOf(key) < 0) thumbQueue.push(key);
    return '<span class="ph" data-thumb="' + key + '"></span>';
  }
  function makeThumb(key) {
    const [kind, a, b] = key.split('/');
    let list = [], cam = { yaw: 0.5, pitch: 0.3, dist: 3, target: [0, 0, 0], focal: 2.2 }, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    const grow = (p, r) => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i] - r); hi[i] = Math.max(hi[i], p[i] + r); } };
    if (kind === 'squish') {
      const r = [0.2, 0.3, 0.42][(+b || 2) - 1], body = hexRGB(THUMB_BODY);
      list.push({ t: 'ball', p: [0, 0, -0.5], s: [0.8, 0.8, 0.8], q: ID, col: body, k: 0.02 });
      if (a === 'pull') list.push({ t: 'noodle', p: [0.55, 0.05, -0.25], s: [r * 0.8, 0.32, r * 0.8], q: Q.fromTo([0, 1, 0], V.norm([0.9, 0.35, 0.15])), col: body, k: r * 0.7 });
      else list.push({ t: 'ball', p: [0, 0.05, 0.22], s: [r, r, r], q: ID, col: body, k: r * 0.3, carve: true });
      grow([0, 0, -0.3], 0.95); cam.yaw = 0.35; cam.pitch = 0.25;
    } else if (kind === 'shape') {
      const d = SHAPE_BY[a], q = d.t === 'donut' ? Q.euler(65, 0, 0) : d.t === 'noodle' ? Q.euler(0, 0, 35) : Q.euler(12, 25, 0);
      list.push({ t: d.t, p: [0, 0, 0], s: d.s, q, col: hexRGB('#ff9f43'), k: 0.1, round: d.round || 0 });
      grow([0, 0, 0], E.boundOf(d.t, d.s) * 0.95);
    } else {
      const def = PARTS.BY[a + '/' + b];
      const base = !def.col || def.col === 'body' ? THUMB_BODY : def.col === 'dark' ? darken(THUMB_BODY) : def.col;
      if (a !== 'body') {
        const sc = a === 'legs' ? [0, 0.95, 0] : a === 'hats' ? [0, -0.95, 0] : [0, 0, -0.95];
        list.push({ t: 'ball', p: sc, s: [0.95, 0.95, 0.95], q: ID, col: hexRGB(THUMB_STUB), k: 0.02 });
      }
      def.shapes.forEach((sh) => {
        list.push({ t: sh.t, p: sh.p, s: sh.s, q: Q.euler.apply(null, sh.r || [0, 0, 0]), col: resolveCol(sh.c || 'main', base), k: sh.k != null ? sh.k : 0.05, carve: sh.carve, round: sh.round || 0 });
        grow(sh.p, E.boundOf(sh.t, sh.s) * (sh.carve ? 0.8 : 1));
      });
      cam.yaw = THUMB_YAW[a] != null ? THUMB_YAW[a] : 0.5;
      if (a === 'legs') cam.pitch = 0.12;
    }
    const c = V.mul(V.add(lo, hi), 0.5), R = Math.max(0.12, V.len(V.sub(hi, lo)) * 0.5);
    cam.target = c; cam.dist = R * 3.1 + 0.2;
    const sc = E.compile(list);
    const img = E.snapshot(sc, cam, { look: 1, thumb: true, bg1: [0.9, 0.88, 1], bg2: [1, 0.95, 0.9], time: 0 }, 112, 112);
    return img ? img.toDataURL('image/png') : null;
  }
  function serviceThumbs() {
    if (!thumbQueue.length || !E.ok) return;
    const key = thumbQueue.shift();
    const url = makeThumb(key);
    if (!url) return;
    thumbs[key] = url;
    screen.querySelectorAll('[data-thumb="' + key + '"]').forEach((el) => {
      const img = document.createElement('img'); img.src = url; img.alt = ''; el.replaceWith(img);
    });
  }

  // ---------------------------------------------------------------- screens
  let cur = { name: '' };
  let sheet = null;
  function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }
  function openSheet(html, onClick) {
    closeSheet();
    sheet = document.createElement('div'); sheet.className = 'sheet';
    sheet.innerHTML = '<div class="glass">' + html + '</div>';
    sheet.addEventListener('click', (e) => {
      const b = e.target.closest('[data-s]');
      if (b) { sfx.click(); onClick(b.dataset.s, b); }
      else if (e.target === sheet) closeSheet();
    });
    stage.appendChild(sheet);
    navFirst();
  }

  // ---- title
  function goTitle() {
    saveNow();
    closeSheet();
    ST.screen = 'title'; cur = { name: 'title' };
    ST.jiggle = false;
    screen.innerHTML = '';
    const wrap = document.createElement('div'); wrap.className = 'title-scr';
    wrap.appendChild(cv);
    const col = document.createElement('div'); col.className = 'title-col';
    const letters = 'DreamClay'.split('').map((ch, i) => '<span style="--c:' + ['#ff8c2a', '#ffd23f', '#a7e05a', '#5ec8f5', '#ff8fc7', '#ffd23f', '#ff8c2a', '#a7e05a', '#5ec8f5'][i] + ';--d:' + (i * 0.09) + 's">' + ch + '</span>').join('');
    col.innerHTML = '<h1 class="logo">' + letters + '</h1>' +
      '<div class="tagline">Squish it, blob it, make a monster!</div>' +
      '<button class="go orange nav" data-a="sculpt">SCULPT<small>Squishy shapes that melt together</small></button>' +
      '<button class="go nav" data-a="monster">MONSTER MAKER<small>Eyes, horns, arms, legs... and ALIVE!</small></button>' +
      '<button class="go blue nav" data-a="gallery">MY CLAY<small>Things you saved</small></button>' +
      '<button class="go purple nav" data-a="seegallery">GALLERY<small>All your art, in one place</small></button>';
    col.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      sfx.click();
      if (b.dataset.a === 'seegallery') MickleGallery.open(); else if (b.dataset.a === 'gallery') goGallery(); else goStudio(b.dataset.a);
    });
    wrap.appendChild(col);
    if (!E.ok) { const m = document.createElement('div'); m.className = 'nogl'; m.textContent = 'This device can\'t make 3D clay pictures, sorry! (No WebGL.)'; wrap.appendChild(m); }
    screen.appendChild(wrap);
    requestAnimationFrame(() => { if (E.ok) E.resize(); poke(); });
    navFirst();
  }
  function titleList(t) {
    const cols = ['#ff8c2a', '#3a6ff0', '#e0399b', '#2fb36b', '#ffd23f', '#8a4fe0'];
    const out = [];
    for (let i = 0; i < 6; i++) {
      const a = t * 0.45 + i * 1.047, r = 0.95 + 0.45 * Math.sin(t * 0.6 + i * 2.1), s = 0.4 + 0.12 * Math.sin(t * 0.9 + i);
      out.push({ t: 'ball', p: [Math.cos(a) * r, 0.3 * Math.sin(t * 1.1 + i * 1.7), Math.sin(a) * r], s: [s, s, s], q: ID, col: hexRGB(cols[i]), k: 0.42 });
    }
    out.push({ t: 'donut', p: [0, 0, 0], s: [0.75, 0.16, 0.16], q: Q.euler(70 + 20 * Math.sin(t * 0.5), t * 20, 0), col: hexRGB('#ffffff'), k: 0.3 });
    return out;
  }
  function titleCam(t) {
    const tall = document.documentElement.classList.contains('tall');
    const yaw = t * 0.12;
    const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const target = tall ? [0, -1.25, 0] : V.mul(r, -1.35);
    return { yaw, pitch: 0.3, dist: 5.0, target, focal: 2.2 };
  }

  // ---- studio
  let els = {};
  function goStudio(mode) {
    closeSheet();
    ST.mode = mode; ST.screen = 'studio'; cur = { name: 'studio' };
    ST.undo.length = 0; ST.redo.length = 0; ST.sel = -1; ST.jiggle = false; ST.scoop = false; ST.alive = false; ST.moveAll = false; mirrorShow.until = 0; resetWalk(); walk.camSave = null;
    if (mode === 'monster' && MONSTER_TABS.indexOf(ST.cat) < 0) ST.cat = 'body';
    const saved = load(SCENE_KEY[mode]);
    if (saved && restore(saved)) { ST.galId = saved.galId || null; ST.groups.forEach((g) => { g.born = now() + 0.05; }); changed(); }
    else startScene(mode);
    ST.cam = defaultCam();
    buildStudio();
    hint(mode === 'monster' ? 'Tap a part to stick it on, or drag it right where you want it!' : 'Tap a shape to stick it on, or drag it onto your clay!', 5000);
  }
  function svg(name) {
    const P = {
      undo: '<path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 -4)"/>',
      redo: '<path d="M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 -4)"/>',
      view: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" fill="currentColor"/>',
      new: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
      save: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" fill="currentColor"/>',
      wiggle: '<path d="M3 12c2-5 4-5 6 0s4 5 6 0 4-5 6 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
      alive: '<circle cx="8.5" cy="10" r="3" fill="currentColor"/><circle cx="15.5" cy="10" r="3" fill="currentColor"/><path d="M7 16c2.5 2.5 7.5 2.5 10 0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
      big: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>',
      small: '<path d="M5 12h14" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>',
      tall: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
      flat: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
      spinl: '<path d="M19 12a7 7 0 1 1-2.1-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M17.5 2.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
      spinr: '<path d="M5 12a7 7 0 1 0 2.1-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M6.5 2.5v5h5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
      tip: '<path d="M12 19a7 7 0 1 1 5-2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M21 13.5l-4 3.5-2.5-4.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
      tmove: '<path d="M12 3v18M3 12h18M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
      trotate: '<ellipse cx="12" cy="12" rx="9" ry="3.6" fill="none" stroke="currentColor" stroke-width="2.2"/><ellipse cx="12" cy="12" rx="3.6" ry="9" fill="none" stroke="currentColor" stroke-width="2.2"/>',
      tscale: '<rect x="3.5" y="13" width="7.5" height="7.5" rx="1.5" fill="currentColor"/><path d="M12 12l7.5-7.5M13.5 4.5h6v6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
      copy: '<rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M5 15V6a2 2 0 0 1 2-2h8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
      del: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
      pencil: '<path d="M4 20l1-5L16 4l4 4L9 19z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>',
      scoop: '<path d="M4 9a8 8 0 0 0 16 0z" fill="currentColor"/>',
      done: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
      dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="8.5" cy="8.5" r="1.7" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.7" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.7" fill="currentColor"/>'
    };
    return '<svg viewBox="0 0 24 24">' + (P[name] || '') + '</svg>';
  }
  function buildStudio() {
    screen.innerHTML = '';
    const st = document.createElement('div'); st.className = 'studio ' + ST.mode + (ST.mode === 'monster' && ST.alive ? ' alive' : '');
    st.innerHTML =
      '<div class="shelf"></div>' +
      '<div class="top">' +
        '<div class="mode">' + (ST.mode === 'monster' ? 'MONSTER<br>MAKER' : 'SCULPT') + '</div>' +
        '<button class="tb ico nav" data-t="undo" aria-label="Undo">' + svg('undo') + '</button>' +
        '<button class="tb ico nav" data-t="redo" aria-label="Redo">' + svg('redo') + '</button>' +
        (ST.mode === 'monster' ? '<button class="tb nav" data-t="alive">' + svg('alive') + 'ALIVE</button>' : '<button class="tb nav" data-t="jiggle">' + svg('wiggle') + 'JIGGLE</button>') +
        '<button class="tb nav" data-t="view">' + svg('view') + 'VIEW</button>' +
        '<button class="tb nav" data-t="new">' + svg('new') + 'NEW</button>' +
        '<button class="tb save nav" data-t="save">' + svg('save') + 'SAVE</button>' +
      '</div>' +
      '<div class="view"><canvas id="giz"></canvas><div class="gtools hide"></div><div class="gspace hide"></div><div class="vhint hide"></div>' +
        (ST.mode === 'monster' ? '<button class="mname nav"></button>' : '') + '</div>' +
      '<div class="side glass"></div>';
    screen.appendChild(st);
    els = { st, shelf: st.querySelector('.shelf'), top: st.querySelector('.top'), view: st.querySelector('.view'), side: st.querySelector('.side'), vhint: st.querySelector('.vhint'),
      giz: st.querySelector('#giz'), gtools: st.querySelector('.gtools'), gspace: st.querySelector('.gspace'), mname: st.querySelector('.mname') };
    els.view.insertBefore(cv, els.giz);
    // on touch, not on click: a browser drops the click of a tap that comes right after a drag
    els.view.addEventListener('pointerdown', gizTap);
    els.view.addEventListener('click', (e) => { if (e.detail === 0) gizTap(e); });   // keyboard / controller press
    els.top.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { sfx.click(); topAct(b.dataset.t); } });
    els.side.addEventListener('click', sideClick);
    els.side.addEventListener('input', sideInput);
    els.side.addEventListener('pointerdown', sidePointer);
    if (els.mname) els.mname.addEventListener('click', () => { sfx.click(); nameSheet(); });
    showName();
    renderShelf(); renderSide(); updateTop();
    requestAnimationFrame(() => { if (E.ok) E.resize(); poke(); });
    navFirst();
  }
  function updateTop() {
    if (!els.top) return;
    const q = (t) => els.top.querySelector('[data-t="' + t + '"]');
    if (q('undo')) q('undo').classList.toggle('dim', !ST.undo.length);
    if (q('redo')) q('redo').classList.toggle('dim', !ST.redo.length);
    if (q('alive')) q('alive').classList.toggle('on', ST.alive);
    if (q('jiggle')) q('jiggle').classList.toggle('on', ST.jiggle);
  }
  let camTween = null;
  function topAct(t) {
    if (t === 'undo') undo();
    else if (t === 'redo') redo();
    else if (t === 'alive') {
      ST.alive = !ST.alive; updateTop(); scheduleSave();
      resetWalk();
      if (ST.alive) walk.camSave = Object.assign({}, ST.cam, { target: ST.cam.target.slice() });
      else if (walk.camSave) { ST.cam = walk.camSave; walk.camSave = null; }
      dirty = true; redraw = true;
      els.st.classList.toggle('alive', ST.alive); ST.sel = -1; renderSide();
      requestAnimationFrame(() => { if (E.ok) E.resize(); poke(); });
      if (ST.alive) { sfx.boing(); hint('Your monster is ALIVE! It looks around at your finger. Tap ALIVE again to go back to building.'); }
    }
    else if (t === 'jiggle') { ST.jiggle = !ST.jiggle; updateTop(); poke(); if (ST.jiggle) sfx.boing(); }
    else if (t === 'view') { camTween = { from: Object.assign({}, ST.cam, { target: ST.cam.target.slice() }), to: defaultCam(), t0: now() }; }
    else if (t === 'new') newSheet();
    else if (t === 'save') saveSheet();
  }
  function hint(msg, ms) {
    if (!els.vhint || ST.screen !== 'studio') return;
    els.vhint.textContent = msg; els.vhint.classList.remove('hide');
    clearTimeout(hint.t); hint.t = setTimeout(() => { if (els.vhint) els.vhint.classList.add('hide'); }, ms || 3500);
  }

  // ---- mirror: any mix of X (side to side), Y (up and down) and Z (front and back)
  const MIRROR_WORDS = { x: 'side to side', y: 'top to bottom', z: 'front to back' };
  const flipAxis = (m, c) => 'xyz'.split('').filter((a) => (m.indexOf(a) >= 0) !== (a === c)).join('');
  const mirrorSays = (m) => m.split('').map((c) => MIRROR_WORDS[c]).join(' and ');

  // ---- shelf
  let shelfCursor = 0;
  function renderShelf() {
    const sh = els.shelf; if (!sh) return;
    let html = '<div class="srow">';
    if (ST.mode === 'monster') {
      html += '<div class="cats">' + MONSTER_TABS.map((c) => {
        const key = c === 'clay' ? 'shape/ball' : c === 'squish' ? 'squish/pull/2' : 'part/' + c + '/' + CAT_BY[c].parts[0].id;
        const name = c === 'clay' ? 'CLAY' : c === 'squish' ? 'SQUISH' : CAT_BY[c].name;
        return '<button class="cat nav' + (c === ST.cat ? ' on' : '') + '" data-cat="' + c + '">' + thumbHTML(key) + name + '</button>';
      }).join('') + '</div>';
    }
    const sq = ST.mode === 'monster' && ST.cat === 'squish';
    html += '<div class="items">' + shelfItems().map((it, i) => '<button class="item nav' + (sq && i + 1 === ST.squishSize ? ' on' : '') + '" data-key="' + it.key + '" data-i="' + i + '">' + thumbHTML(it.key) + esc(it.name) + '</button>').join('') + '</div></div>';
    // ADD / SCOOP (or PULL / PUSH) and MIRROR sit under the list on their own, never scrolled away
    const mirrorBtn = '<div class="mir"><span>MIRROR</span><div class="switch">' + 'xyz'.split('').map((c, i) => '<button class="nav' + (ST.mirror.indexOf(c) >= 0 ? ' on' : '') + '" data-sw="mirror" data-ax="' + c + '" style="--ax:' + GIZ.COLORS[i] + '" aria-label="Mirror ' + MIRROR_WORDS[c] + '">' + c.toUpperCase() + '</button>').join('') + '</div></div>';
    if (sq) {
      html += '<div class="stools"><div class="switch"><button class="nav' + (ST.squishMode === 'pull' ? ' on' : '') + '" data-sw="pull">PULL</button><button class="nav scoop' + (ST.squishMode === 'push' ? ' on' : '') + '" data-sw="push">PUSH</button></div>' + mirrorBtn + '</div>';
    } else if (ST.mode === 'sculpt' || ST.cat === 'clay') {
      html += '<div class="stools"><div class="switch"><button class="nav' + (!ST.scoop ? ' on' : '') + '" data-sw="add">ADD</button><button class="nav scoop' + (ST.scoop ? ' on' : '') + '" data-sw="scoop">SCOOP</button></div>' + mirrorBtn + '</div>';
    }
    // keep the lists where the player scrolled them (the parts list only while it shows the same group)
    const oc = sh.querySelector('.cats'), oi = sh.querySelector('.items');
    const keep = { cl: oc ? oc.scrollLeft : 0, ct: oc ? oc.scrollTop : 0, il: oi ? oi.scrollLeft : 0, it: oi ? oi.scrollTop : 0 };
    const sameList = renderShelf.list === ST.mode + '/' + ST.cat;
    renderShelf.list = ST.mode + '/' + ST.cat;
    sh.innerHTML = html;
    const nc = sh.querySelector('.cats'), ni = sh.querySelector('.items');
    if (nc) { nc.scrollLeft = keep.cl; nc.scrollTop = keep.ct; }
    if (ni && sameList) { ni.scrollLeft = keep.il; ni.scrollTop = keep.it; }
    shelfCursor = Math.min(shelfCursor, shelfItems().length - 1);
  }
  function shelfDown(e) {
    const c = e.target.closest('[data-cat]');
    if (c) { ST.cat = c.dataset.cat; shelfCursor = 0; sfx.click(); renderShelf(); navFirstIn('.items'); if (ST.cat === 'squish') squishHint(); return; }
    const sw = e.target.closest('[data-sw]');
    if (sw) {
      sfx.click();
      if (sw.dataset.sw === 'pull' || sw.dataset.sw === 'push') { ST.squishMode = sw.dataset.sw; renderShelf(); squishHint(); return; }
      if (sw.dataset.sw === 'mirror') { ST.mirror = flipAxis(ST.mirror, sw.dataset.ax); showMirror(ST.mirror); } else ST.scoop = sw.dataset.sw === 'scoop';
      if (sw.dataset.sw === 'scoop') hint('SCOOP OUT: new shapes dig holes in your clay.');
      if (sw.dataset.sw === 'mirror') hint(ST.mirror ? 'MIRROR: new clay is copied ' + mirrorSays(ST.mirror) + '.' : 'MIRROR is off for new clay.');
      renderShelf(); scheduleSave();
      return;
    }
  }
  // dragging an item off the shelf onto the clay
  let shelfDrag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (ST.screen !== 'studio' || sheet || !els.shelf || !els.shelf.contains(e.target)) return;
    const it = e.target.closest('.item');
    if (!it) { shelfDown(e); return; }
    if (it.dataset.key.indexOf('squish/') === 0) { pickSquish(it.dataset.key); return; }
    shelfDrag = { key: it.dataset.key, el: it, id: e.pointerId, x0: e.clientX, y0: e.clientY, started: false, g: null, ghost: null };
  });
  window.addEventListener('pointermove', (e) => {
    const d = shelfDrag; if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    const tall = document.documentElement.classList.contains('tall');
    if (!d.started) {
      if (tall ? (dy < -12 && Math.abs(dy) > Math.abs(dx)) : (dx > 12 && Math.abs(dx) > Math.abs(dy))) {
        d.started = true; d.el.classList.add('drag'); pushUndo();
        try { d.el.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
        d.ghost = document.createElement('div'); d.ghost.className = 'ghost-item';
        const img = d.el.querySelector('img'); if (img) d.ghost.innerHTML = '<img src="' + img.src + '" style="width:100%;height:100%">';
        stage.appendChild(d.ghost);
      } else return;
    }
    const sr = stage.getBoundingClientRect();
    d.ghost.style.left = (e.clientX - sr.left) + 'px'; d.ghost.style.top = (e.clientY - sr.top) + 'px';
    const vr = cv.getBoundingClientRect();
    const over = e.clientX > vr.left && e.clientX < vr.right && e.clientY > vr.top && e.clientY < vr.bottom;
    if (d.key.indexOf('part/body/') === 0) return;   // bodies are swapped on drop
    if (d.g) { ST.groups = ST.groups.filter((g) => g !== d.g); }
    if (over) {
      const fx = (e.clientX - vr.left) / vr.width, fy = (e.clientY - vr.top) / vr.height;
      const R = E.ray(ST.cam, fx, fy, vr.width / vr.height);
      const h = E.march(staticScene(), R.ro, R.rd);
      const id = d.g ? d.g.id : null;
      const g = makeFromKey(d.key, h ? { p: h.p, n: h.n } : { p: planePoint(R) });
      if (id) { g.id = id; nextId--; }
      if (!d.g) g.born = now();
      else g.born = d.g.born;
      if (usedSlots() + slots(g) <= E.maxShapes) { ST.groups.push(g); d.g = g; ST.sel = g.id; }
      d.ghost.style.opacity = '0';
    } else { d.g = d.g ? Object.assign(d.g, {}) : null; if (d.g) { d.g.offstage = true; } d.ghost.style.opacity = '.85'; }
    dirty = true; redraw = true;
  });
  function endShelfDrag(e, cancel) {
    const d = shelfDrag; if (!d || (e && e.pointerId !== d.id)) return;
    shelfDrag = null;
    d.el.classList.remove('drag');
    if (d.ghost) d.ghost.remove();
    if (!d.started) { if (!cancel) { sfx.click(); addFromShelf(d.key); } return; }
    const vr = cv.getBoundingClientRect();
    const over = e && e.clientX > vr.left && e.clientX < vr.right && e.clientY > vr.top && e.clientY < vr.bottom;
    if (d.key.indexOf('part/body/') === 0) { ST.undo.pop(); if (over && !cancel) setBody(PARTS.BY[d.key.slice(5)]); return; }
    if (d.g && over && !cancel && ST.groups.indexOf(d.g) >= 0) { delete d.g.offstage; ST.sel = d.g.id; sfx.pop(); changed(); renderSide(); hint('Drag it to move it. Pinch it to make it bigger!'); }
    else { if (d.g) ST.groups = ST.groups.filter((g) => g !== d.g); ST.undo.pop(); if (ST.sel === (d.g && d.g.id)) ST.sel = -1; changed(); renderSide(); updateTop(); }
  }
  window.addEventListener('pointerup', (e) => endShelfDrag(e, false));
  window.addEventListener('pointercancel', (e) => endShelfDrag(e, true));
  // keyboard / controller "click" on a shelf item
  stage.addEventListener('click', (e) => {
    if (ST.screen !== 'studio' || !els.shelf || !els.shelf.contains(e.target) || e.detail !== 0) return;
    const it = e.target.closest('.item'); if (it) { addFromShelf(it.dataset.key); return; }
    shelfDown(e);
  });

  // ---- side panel
  function selGroup() { return ST.sel >= 0 ? groupById(ST.sel) : null; }
  function renderSide() {
    const s = els.side; if (!s || ST.screen !== 'studio') return;
    renderGizBar();
    const g = selGroup();
    const curCol = g ? colOf(g) : curHex();
    let html = '<h3 class="wide">' + (g ? 'COLOR' : (ST.mode === 'monster' ? 'COLOR FOR NEW CLAY' : 'CLAY COLOR')) + '</h3>' +
      '<div class="pal wide">' + PALETTE.map((p, i) => '<button class="sw nav' + (p[1] === curCol ? ' on' : '') + '" data-a="color" data-i="' + i + '" style="background:' + p[1] + '" aria-label="' + p[0] + '"></button>').join('') + '</div>';
    if (g) {
      const isBody = g.kind === 'body', single = g.kind === 'free' && g.shapes.length === 1;
      const melt = Math.round((g.shapes[0].k || 0) / 0.6 * 100);
      if (ST.mode === 'sculpt') html += '<button class="act nav big wide' + (ST.moveAll ? ' on' : '') + '" data-a="moveall">' + svg('view') + 'MOVE ALL ' + (ST.moveAll ? 'ON' : 'OFF') + '</button>';
      html += '<h3 class="wide">' + (isBody ? 'THE WHOLE MONSTER' : allMode() ? 'ALL YOUR CLAY' : g.kind === 'free' ? 'THIS SHAPE' : 'THIS PART') + '</h3>' +
        '<div class="grid2 wide">' +
          '<button class="act nav" data-h="big">' + svg('big') + 'BIGGER</button>' +
          '<button class="act nav" data-h="small">' + svg('small') + 'SMALLER</button>' +
          (single ? '<button class="act nav" data-h="tall">' + svg('tall') + 'STRETCH</button><button class="act nav" data-h="flat">' + svg('flat') + 'FLATTEN</button>' : '') +
        '</div>' +
        '<div class="grid3 wide">' +
          '<button class="act nav" data-h="spinl">' + svg('spinl') + 'TURN</button>' +
          '<button class="act nav" data-h="spinr">' + svg('spinr') + 'TURN</button>' +
          '<button class="act nav" data-h="tip">' + svg('tip') + 'TIP</button>' +
        '</div>' +
        (!isBody ? '<h3 class="wide">MIRROR ACROSS</h3><div class="grid3 wide">' + [['x', 'SIDES'], ['y', 'TOP'], ['z', 'FRONT']].map((m, i) => '<button class="act nav' + (M.axes(g.mirror).indexOf(m[0]) >= 0 ? ' on' : '') + '" data-a="mirror" data-ax="' + m[0] + '" aria-label="Mirror ' + MIRROR_WORDS[m[0]] + '"><b class="axis" style="--ax:' + GIZ.COLORS[i] + '">' + m[0].toUpperCase() + '</b>' + m[1] + '</button>').join('') + '</div>' : '') +
        '<div class="sl wide"><div class="row"><span>SHARP</span><b>MELT</b><span>GOOEY</span></div><input class="nav" type="range" min="0" max="100" value="' + melt + '" data-sl="melt"></div>' +
        '<div class="grid2 wide">' +
          (g.kind === 'free' ? '<button class="act nav' + (g.shapes[0].carve ? ' on' : '') + '" data-a="scoop">' + svg('scoop') + (g.shapes[0].carve ? 'SCOOPING' : 'SCOOP') + '</button>' : '') +
          (!isBody ? '<button class="act nav" data-a="copy">' + svg('copy') + 'COPY</button>' : '') +
          (!isBody ? '<button class="act red nav" data-a="del">' + svg('del') + 'DELETE</button>' : '') +
          '<button class="act nav big" data-a="done" style="grid-column: span 2">' + svg('done') + 'DONE</button>' +
        '</div>';
    } else {
      html += '<h3 class="wide">LOOK</h3><div class="looks wide">' + LOOKS.map((l, i) => '<button class="look nav' + (i === ST.look ? ' on' : '') + '" data-a="look" data-i="' + i + '"><i style="background:' + l.css + '"></i>' + l.name + '</button>').join('') + '</div>' +
        '<h3 class="wide">BACKDROP</h3><div class="bgs wide">' + BGS.map((b, i) => '<button class="nav' + (i === ST.bg ? ' on' : '') + '" data-a="bg" data-i="' + i + '" style="background:linear-gradient(' + b.bg1 + ',' + b.bg2 + ')" aria-label="' + b.name + '"></button>').join('') + '</div>';
      if (ST.mode === 'monster') html += '<button class="act nav big wide" data-a="dice" style="margin-top:.3em">' + svg('dice') + 'SURPRISE MONSTER</button>';
      html += '<div class="tip wide">' + (ST.mode === 'monster'
        ? 'Tap a part to stick it on. Tap your monster to pick a part. Drag the body to move the whole monster!'
        : 'Tap your clay to pick a shape. Drag empty space to spin around. Pinch to zoom.') + '</div>';
    }
    s.innerHTML = html;
  }
  function sideClick(e) {
    const b = e.target.closest('[data-a]'); if (!b) {
      const h = e.target.closest('[data-h]');
      if (h && e.detail === 0) { pushUndo(); holdAct(h.dataset.h); }   // keyboard / controller press
      return;
    }
    sfx.click();
    const g = selGroup(), a = b.dataset.a;
    if (a === 'color') {
      const hex = PALETTE[+b.dataset.i][1];
      if (g) { pushUndo(); const tgt = g; tgt.color = hex; tgt.follow = false; changed(); }
      else { ST.color = +b.dataset.i; scheduleSave(); }
      renderSide();
    } else if (a === 'look') {
      ST.look = +b.dataset.i;
      if (LOOKS[ST.look].id === 'glow' && ST.bg !== 5) ST.bg = 5;
      else if (LOOKS[ST.look].id !== 'glow' && ST.bg === 5) ST.bg = 0;
      poke(); scheduleSave(); renderSide();
    } else if (a === 'bg') { ST.bg = +b.dataset.i; poke(); scheduleSave(); renderSide(); }
    else if (a === 'dice') randomMonster();
    else if (!g) return;
    else if (a === 'moveall') {
      ST.moveAll = !ST.moveAll; dirty = true; redraw = true; renderSide();
      hint(ST.moveAll ? 'MOVE ALL: drag, pinch, turn or resize and your whole clay goes together.' : 'Back to moving one shape at a time.');
    }
    else if (a === 'scoop') { pushUndo(); g.shapes[0].carve = !g.shapes[0].carve; if (g.shapes[0].carve) g.shapes[0].k = Math.min(g.shapes[0].k, 0.08); changed(); renderSide(); }
    else if (a === 'mirror') {
      const c = b.dataset.ax, i = 'xyz'.indexOf(c), F = mframe(), was = M.axes(g.mirror);
      pushUndo(); g.mirror = flipAxis(was, c);
      const d = [0, 0, 0];   // sitting right on the plane there is nothing to copy: scoot it off first
      if (g.mirror.indexOf(c) >= 0 && Math.abs(toL(F, g.pivot)[i]) < 0.06) { d[i] = 0.5; moveGroup(g, Q.rot(F.q, d)); }
      if (!fitsNow()) { if (d[i]) moveGroup(g, V.mul(Q.rot(F.q, d), -1)); g.mirror = was; ST.undo.pop(); updateTop(); }
      else { showMirror(g.mirror); hint(g.mirror ? 'MIRROR: copied ' + mirrorSays(g.mirror) + '.' : 'MIRROR is off for this one.'); }
      changed(); renderSide();
    } else if (a === 'copy') {
      const b0 = E.basis(ST.cam);
      const c = Object.assign({}, g, { id: nextId++, born: now(), boing: null, slide: null, shapes: copyShapes(g.shapes), pivot: g.pivot.slice(), n: g.n.slice() });
      moveGroup(c, V.add(V.mul(b0.r, 0.35), V.mul(b0.u, 0.2)));
      pushUndo();
      if (!addGroup(c, true)) ST.undo.pop();
    } else if (a === 'del') { pushUndo(); deleteGroup(g); }
    else if (a === 'done') { ST.sel = -1; changed(); renderSide(); }
  }
  function fitsNow() { if (usedSlots() <= E.maxShapes) return true; toast('Your clay is full! Delete something first.', 3500); return false; }
  function deleteGroup(g) {
    if (g.kind === 'body') { toast('Pick a new BODY on the left to change it.'); return; }
    g.kind = 'ghost'; g.dying = now();
    ST.sel = -1; sfx.bloop(); changed(); renderSide();
  }
  function sideInput(e) {
    const sl = e.target.closest('[data-sl]'); if (!sl) return;
    const g = selGroup(); if (!g) return;
    const k = Math.max(0.004, (+sl.value / 100) * 0.6);
    if (g.kind === 'part') g.shapes[0].k = k;
    else g.shapes.forEach((s) => { s.k = s.carve ? Math.min(k, 0.25) : k; });
    dirty = true; redraw = true; scheduleSave();
  }
  let hold = null;
  function sidePointer(e) {
    if (e.target.closest('[data-sl]')) { pushUndo(); return; }
    const h = e.target.closest('[data-h]'); if (!h) return;
    e.preventDefault();
    pushUndo(); holdAct(h.dataset.h); h.classList.add('held');
    const stop = () => { clearTimeout(hold.to); clearInterval(hold.iv); h.classList.remove('held'); hold = null; window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
    if (hold) { clearTimeout(hold.to); clearInterval(hold.iv); }
    hold = { to: setTimeout(() => { hold.iv = setInterval(() => holdAct(h.dataset.h), 70); }, 380) };
    window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
  }
  function holdAct(a) {
    const g = selGroup(); if (!g) return;
    const set = affected(g), about = aboutOf(g), b = E.basis(ST.cam);
    if (a === 'big' || a === 'small') { const f = a === 'big' ? 1.07 : 1 / 1.07; set.forEach((x) => scaleGroup(x, f, about)); }
    else if (a === 'tall' || a === 'flat') {
      const s = g.shapes[0], f = a === 'tall' ? 1.07 : 1 / 1.07;
      s.s = [s.s[0] / Math.sqrt(f), Math.min(4, s.s[1] * f), s.s[2] / Math.sqrt(f)].map((v) => Math.max(0.012, v));
      if (s.t === 'donut') s.s = [s.s[0] * Math.sqrt(f), s.s[1], s.s[1]];
    } else if (a === 'spinl' || a === 'spinr') { const q = Q.axis([0, 1, 0], (a === 'spinl' ? -1 : 1) * Math.PI / 12); set.forEach((x) => rotateGroup(x, q, about)); }
    else if (a === 'tip') { const q = Q.axis(b.r, Math.PI / 12); set.forEach((x) => rotateGroup(x, q, about)); }
    sfx.click();
    changed();
  }

  // ---- the handles: MOVE / ROTATE / SCALE, pointing along the WORLD, the CHARACTER or the shape itself (LOCAL)
  const TOOLS = [['move', 'MOVE', 'W'], ['rotate', 'ROTATE', 'E'], ['scale', 'SCALE', 'R']];
  const spaces = () => [['world', 'WORLD'], ['character', ST.mode === 'monster' ? 'CHARACTER' : 'SCULPTURE'], ['local', 'LOCAL']];
  let gizHot = -1, gizKey = '', mirrorShow = { axes: '', until: 0 };
  function showMirror(axes) { mirrorShow = { axes, until: now() + 2.5 }; }
  function renderGizBar() {
    if (!els.gtools) return;
    const show = !!selGroup() && !ST.alive;
    els.gtools.classList.toggle('hide', !show); els.gspace.classList.toggle('hide', !show || !ST.tool);
    if (!show) return;
    els.gtools.innerHTML = TOOLS.map((t) => '<button class="nav' + (ST.tool === t[0] ? ' on' : '') + '" data-tool="' + t[0] + '" title="' + t[1] + ' (' + t[2] + ')">' + svg('t' + t[0]) + t[1] + '</button>').join('');
    els.gspace.innerHTML = spaces().map((s) => '<button class="nav' + (ST.space === s[0] ? ' on' : '') + '" data-space="' + s[0] + '">' + s[1] + '</button>').join('');
  }
  function pickTool(t) {
    ST.tool = ST.tool === t ? '' : t;
    hint({ move: 'MOVE: drag an arrow, or the white dot.', rotate: 'ROTATE: drag a ring to spin it.', scale: 'SCALE: drag a box. White does all of it.',
      '': 'Handles put away. Tap a tool to get them back.' }[ST.tool]);
    renderGizBar(); scheduleSave();
  }
  function gizTap(e) {
    const t = e.target.closest('[data-tool]'), s = e.target.closest('[data-space]');
    if (!t && !s) return;
    sfx.click();
    if (t) { pickTool(t.dataset.tool); return; }
    ST.space = s.dataset.space;
    hint({ world: 'WORLD: the handles line up with the floor.', character: ST.mode === 'monster' ? 'CHARACTER: the handles turn with your monster.' : 'SCULPTURE: the handles turn with all your clay.', local: 'LOCAL: the handles turn with this one piece.' }[ST.space]);
    renderGizBar(); scheduleSave();
  }
  // where the handles are now, or null when they are put away
  function gizLayout() {
    const g = selGroup();
    if (!g || !ST.tool || !live(g) || ST.screen !== 'studio' || ST.alive || squishing() || !cv.clientWidth) return null;
    const q = ST.space === 'world' ? ID : ST.space === 'character' ? mframe().q : turnOf(allMode() ? ST.sframe : g);
    return GIZ.layout({ tool: ST.tool, o: aboutOf(g), q, cam: ST.cam, w: cv.clientWidth, h: cv.clientHeight });
  }
  function gizAt(e) {
    const L = gizLayout(); if (!L) return -1;
    const r = cv.getBoundingClientRect();
    return GIZ.hit(L, e.clientX - r.left, e.clientY - r.top, e.pointerType === 'mouse' ? 13 : 24);
  }
  function dragGiz(e) {
    const r = cv.getBoundingClientRect();
    if (!gest.moved) {
      if (Math.hypot(e.clientX - gest.x0, e.clientY - gest.y0) < 5) return;
      const L = gizLayout(); if (!L) return;
      pushUndo(); sfx.squish();
      gest.base = keepBase(affected(gest.g)); gest.about = L.view.o;
      gest.to = GIZ.grab(L, gest.handle, gest.x0 - r.left, gest.y0 - r.top); gest.moved = true;
    }
    const c = gest.to(e.clientX - r.left, e.clientY - r.top);
    gest.base.forEach((b) => {
      toBase(b);
      if (c.move) moveGroup(b.g, c.move);
      else if (c.turn) rotateGroup(b.g, c.turn, gest.about);
      else if (c.axis) stretchGroup(b.g, c.by, c.axis, gest.about);
      else scaleGroup(b.g, c.by, gest.about);
    });
    dirty = true; redraw = true;
  }
  // redraw the handles only when something about them changed
  function drawGiz() {
    const el = els.giz; if (!el) return;
    const L = gizLayout(), dragging = !!(gest && gest.type === 'giz' && gest.moved), g = selGroup();
    const axes = ST.alive ? '' : dragging && g && !allMode() ? M.axes(g.mirror) : now() < mirrorShow.until ? mirrorShow.axes : '';
    const w = cv.clientWidth, h = cv.clientHeight, F = mframe(), hot = dragging ? gest.handle : gizHot;
    const key = !L && !axes ? 'none' : JSON.stringify([w, h, ST.cam, L && L.view, hot, dragging, axes, F]);
    if (key === gizKey && el.dataset.on) return;
    gizKey = key; el.dataset.on = '1';
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
    const c = el.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    axes.split('').forEach((a) => GIZ.drawMirror(c, { cam: ST.cam, w, h }, F, 'xyz'.indexOf(a)));
    if (L) GIZ.draw(c, L, hot, dragging && ST.tool !== 'scale');
  }

  // ---- sheets: new + save
  function newSheet() {
    const m = ST.mode === 'monster';
    openSheet('<h2>START SOMETHING NEW?</h2><p>(You can UNDO if you change your mind.)</p><div class="btns">' +
      (m ? '<button class="go nav" data-s="fresh">NEW MONSTER</button><button class="go purple nav" data-s="random">SURPRISE MONSTER</button>'
        : '<button class="go orange nav" data-s="fresh">ONE BALL</button><button class="go purple nav" data-s="empty">EMPTY TABLE</button>') +
      '<button class="go ghost nav" data-s="cancel">KEEP GOING</button></div>', (s) => {
      closeSheet();
      if (s === 'cancel') return;
      pushUndo(true);
      const keep = ST.undo.slice();
      startScene(ST.mode, s);
      ST.undo = keep; ST.redo.length = 0;
      ST.cam = defaultCam();
      renderSide(); updateTop(); showName();
    });
  }
  // saved pictures: keep the angle you chose, but center and fill the frame with your clay
  function fitCamFor(w, h, sc) {
    const cam = Object.assign({}, ST.cam, { target: ST.cam.target.slice() });
    const L = sc && sc.list ? sc.list.filter((r) => !r.carve) : [];
    if (!L.length) return cam;
    const b = E.basis(cam), lo = [1e9, 1e9], hi = [-1e9, -1e9];
    let c = [0, 0, 0];
    L.forEach((r) => { c = V.add(c, r.p); });
    c = V.mul(c, 1 / L.length);
    L.forEach((r) => {
      const rr = E.boundOf(r.t, r.s) * 0.85, d = V.sub(r.p, c), x = V.dot(d, b.r), y = V.dot(d, b.u);
      lo[0] = Math.min(lo[0], x - rr); hi[0] = Math.max(hi[0], x + rr); lo[1] = Math.min(lo[1], y - rr); hi[1] = Math.max(hi[1], y + rr);
    });
    cam.target = V.add(c, V.add(V.mul(b.r, (lo[0] + hi[0]) / 2), V.mul(b.u, (lo[1] + hi[1]) / 2)));
    const hw = (hi[0] - lo[0]) / 2, hh = (hi[1] - lo[1]) / 2, asp = w / h;
    cam.dist = Math.max(2.2, (cam.focal || 2.2) * Math.max(hh, hw / asp) / 0.9 + Math.min(hw, hh) * 0.45);
    return cam;
  }
  // ALIVE takes the monster out of the studio into its own sunny meadow (panels tuck away)
  const MEADOW = { bg1: '#8cc8ff', bg2: '#d9f0c8', plate: '#ffffff' };
  function aliveScene() { return ST.alive && ST.mode === 'monster' && ST.screen === 'studio'; }
  function viewOpts(t, still) {
    const B = aliveScene() ? MEADOW : BGS[ST.bg];
    return { look: ST.look, bg1: hexRGB(B.bg1), bg2: hexRGB(B.bg2), plate: hexRGB(B.plate), floor: FLOOR, scene: aliveScene(),
      jig: ST.jiggle ? 1 : (ST.alive && ST.mode === 'monster' ? 0.35 : 0), time: t || 0, pulse: still ? 0.5 : 0.5 + 0.5 * Math.sin((t || 0) * 5) };
  }
  function picture(w, h) {
    const keepSel = ST.sel; ST.sel = -1;
    const sc = staticScene(); ST.sel = keepSel;
    const c = E.snapshot(sc, fitCamFor(w, h, sc), viewOpts(now(), true), w, h);
    redraw = true;
    return c;
  }
  const shelf = MickleKeep.open(GAL_KEY, { picture: (e) => e.img, info: (e) => ({ mode: e.mode, title: e.name || '' }) });   // the Gallery's art.js and walk.html say the same
  let storing = false;

  // ---- the monster's name: on a tag in the studio, and on its label in the Gallery (shared/names.js keeps it nice)
  function showName() {
    if (!els.mname) return;
    els.mname.innerHTML = svg('pencil') + '<span>' + (esc(ST.name) || 'NAME ME!') + '</span>';
    els.mname.classList.toggle('none', !ST.name);
  }
  // saving: SAVE brought us here, so go on and save afterwards
  function nameSheet(saving) {
    openSheet('<h2>' + (saving ? 'WHAT IS ITS NAME?' : 'NAME YOUR MONSTER') + '</h2>' +
      '<input class="namebox" type="text" maxlength="' + MickleNames.MAX + '" placeholder="TYPE A NAME" aria-label="Monster name" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done">' +
      '<p class="nameno" role="status"></p>' +
      '<div class="btns"><button class="go purple nav" data-s="pick">PICK ONE FOR ME</button><button class="go nav" data-s="ok">' + (saving ? 'SAVE' : 'DONE') + '</button></div>',
      (s) => { if (s === 'pick') { box.value = MickleNames.surprise(); no.textContent = ''; } else done(); });
    sheet.classList.add('naming');
    const box = sheet.querySelector('.namebox'), no = sheet.querySelector('.nameno');
    const blank = saving ? 'No name yet? You can leave it empty.' : '';
    box.value = ST.name; no.textContent = blank;
    box.addEventListener('input', () => { no.textContent = blank; });
    // typing is typing: no shortcuts, no moving between the buttons
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return;
      e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(); }
    });
    if (!document.body.classList.contains('navmode')) box.focus();
    function done() {
      if (!MickleNames.ok(box.value)) { sfx.bloop(); no.textContent = "Let's pick a different name!"; box.select(); return; }
      const name = MickleNames.clean(box.value), fresh = name !== ST.name;
      box.blur(); closeSheet();
      ST.name = name; showName(); saveNow();
      if (saving) { saveSheet(true); return; }
      if (fresh && ST.galId) rename(ST.galId, name);
    }
  }
  // one that's already in MY CLAY gets its new name there right away; the clay itself waits for SAVE
  function rename(id, name) {
    if (storing) return;
    storing = true;
    const over = () => { storing = false; };
    shelf.get(id).then((e) => e && shelf.save(Object.assign({}, e, { name, scene: Object.assign({}, e.scene, { name }) })))
      .then((r) => { if (r === false) toast('This tablet is full, so the new name is not in MY CLAY yet.', 4000); }).then(over, over);
  }

  function saveSheet(asked) {
    // a new monster is asked for its name once
    if (ST.mode === 'monster' && !ST.name && !ST.galId && !asked) { nameSheet(true); return; }
    const c = picture(480, 270); if (!c) return;
    const img = c.toDataURL('image/jpeg', 0.85);
    const entry = { id: ST.galId || Date.now(), at: Date.now(), mode: ST.mode, name: ST.name, img, scene: serialize() };
    const toDevice = () => { const big = picture(1280, 720); if (big) saveToDevice(big.toDataURL('image/png')); };
    if (storing) return;
    storing = true;
    const same = ST.mode;
    shelf.save(entry).then((r) => {
      storing = false;
      if (ST.screen !== 'studio' || ST.mode !== same) return;
      if (r) { savedSheet(entry, toDevice, r.before && r.before.img !== img ? r.before : null); return; }
      // the tablet itself is full. Nothing is deleted to make room: that's for the kid to choose
      openSheet('<h2>THIS TABLET IS FULL</h2><img src="' + img + '" alt=""><p>This one is not in MY CLAY yet. Delete some old ones there, then save it again.</p>' +
        '<div class="btns"><button class="go nav" data-s="ok">OK</button><button class="go blue nav" data-s="device">SAVE TO DEVICE</button></div>', (s) => {
        if (s === 'device') toDevice(); else closeSheet();
      });
    });
  }
  // old: the version this one was saved over
  function savedSheet(entry, toDevice, old) {
    const img = entry.img;
    ST.galId = entry.id; saveNow();
    sfx.pop();
    openSheet('<h2>' + (old ? 'YOUR CLAY IS UPDATED!' : 'SAVED TO MY CLAY!') + '</h2><img src="' + img + '" alt="">' + (entry.name ? '<p class="called">' + esc(entry.name) + '</p>' : '') +
      '<div class="btns"><button class="go nav" data-s="ok">KEEP MAKING</button>' + (old ? '<button class="go orange nav" data-s="old">KEEP THE OLD ONE TOO</button>' : '') + '<button class="go blue nav" data-s="device">SAVE TO DEVICE</button><button class="go purple nav" data-s="gallery">MY CLAY</button><button class="go purple nav" data-s="seegallery">SEE GALLERY</button></div>', (s, b) => {
      if (s === 'seegallery') { closeSheet(); MickleGallery.open(); }
      else if (s === 'old') { b.remove(); shelf.saveOld(old).then((ok) => toast(ok ? 'Both are in MY CLAY!' : 'This tablet is full, so the old one could not be kept.', 3000)); }
      else if (s === 'ok') closeSheet();
      else if (s === 'gallery') goGallery();
      else if (s === 'device') toDevice();
    });
  }
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function urlToBlob(url) {
    const [head, data] = url.split(','), mime = head.match(/:(.*?);/)[1], bin = atob(data), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }
  function saveToDevice(url) {
    const d = new Date(), p = (n) => (n < 10 ? '0' : '') + n;
    const name = 'dreamclay-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.png';
    const blob = urlToBlob(url);
    let share = false;
    try { share = IOS && !!navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: blob.type })] }); } catch (e) { share = false; }
    if (share) { navigator.share({ files: [new File([blob], name, { type: blob.type })] }).then(() => toast('SAVED!')).catch((err) => { if (!err || err.name !== 'AbortError') download(blob, name); }); return; }
    download(blob, name);
    toast('SAVED AS ' + name.toUpperCase(), 3500);
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---- gallery
  function goGallery() {
    saveNow(); closeSheet();
    ST.screen = 'gallery'; cur = { name: 'gallery' };
    screen.innerHTML = '<div class="gal-scr"><div class="gal-head"><h2>MY CLAY</h2><button class="go ghost nav" data-g="back">BACK</button></div>' +
      '<div class="empty">Opening...</div></div>';
    const wait = screen.querySelector('.empty');
    shelf.list().then((g) => {
      if (!wait.isConnected) return;
      if (!g.length) { wait.innerHTML = 'Nothing saved yet.<br>Press SAVE in SCULPT or MONSTER MAKER!'; return; }
      wait.outerHTML = '<div class="gal">' + g.map((x) => '<div class="gcard"><button class="nav" data-g="open" data-id="' + x.id + '" style="display:block;width:100%"><img src="' + x.thumb + '" alt="" loading="lazy" decoding="async"></button>' +
        '<span class="tag">' + (x.mode === 'monster' ? 'MONSTER' : 'SCULPT') + '</span>' + (x.title ? '<span class="who">' + esc(x.title) + '</span>' : '') + '<button class="del nav" data-g="del" data-id="' + x.id + '" aria-label="Delete">&#10005;</button></div>').join('') + '</div>';
      MickleKeep.select({ gal: screen.querySelector('.gal'), item: '.gcard', idOf: (el) => el.querySelector('[data-id]').dataset.id, head: screen.querySelector('.gal-head'), host: screen.querySelector('.gal-scr'),
        chip: 'go blue nav', remove: shelf.remove, done: () => { if (ST.screen === 'gallery') goGallery(); },
        ask: (title, text, keep, gone, yes) => openSheet('<h2>' + title + '</h2><p>' + text + '</p><div class="btns"><button class="go nav" data-s="no">' + keep + '</button><button class="go red nav" data-s="yes">' + gone + '</button></div>',
          (s) => { closeSheet(); if (s === 'yes') { sfx.bloop(); yes(); } }) });
      navFirst();
    });
    screen.firstChild.addEventListener('click', (e) => {
      const b = e.target.closest('[data-g]'); if (!b) return;
      sfx.click();
      if (b.dataset.g === 'back') { goTitle(); return; }
      shelf.get(b.dataset.id).then((entry) => {
        if (!entry || ST.screen !== 'gallery' || sheet) return;
        if (b.dataset.g === 'del') {
          openSheet('<h2>DELETE THIS?</h2><img src="' + entry.img + '" alt=""><p>It will be gone for good.</p><div class="btns"><button class="go red nav" data-s="yes">DELETE</button><button class="go ghost nav" data-s="no">KEEP IT</button></div>', (s) => {
            closeSheet();
            if (s === 'yes') { sfx.bloop(); shelf.remove(b.dataset.id).then(() => { if (ST.screen === 'gallery') goGallery(); }); }
          });
          return;
        }
        put(SCENE_KEY[entry.mode], Object.assign({}, entry.scene, { galId: entry.id }));
        goStudio(entry.mode);
      });
    });
    navFirst();
  }

  // ---------------------------------------------------------------- touching the clay
  const ptrs = new Map();
  let gest = null;
  // gestures that start over from how things were on every move, so nothing drifts
  function keepBase(set) { return set.map((x) => ({ g: x, shapes: copyShapes(x.shapes), pivot: x.pivot.slice(), n: x.n.slice(), bq: x.bq ? x.bq.slice() : null })); }
  function toBase(b) { b.g.shapes = copyShapes(b.shapes); b.g.pivot = b.pivot.slice(); b.g.n = b.n.slice(); b.g.bq = b.bq && b.bq.slice(); }
  function viewFrac(e) { const r = cv.getBoundingClientRect(); return { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height, asp: r.width / r.height }; }
  function rayAt(e) { const f = viewFrac(e); return E.ray(ST.cam, f.fx, f.fy, f.asp); }
  function pickAt(e) {
    const R = rayAt(e);
    const h = SC ? E.march(SC, R.ro, R.rd) : null;
    if (!h) return { ray: R };
    const r = SC.list[h.idx], g = r ? groupById(r.gid) : null;
    return { ray: R, hit: h, g: g && live(g) ? g : null, side: r ? r.side : null };
  }
  function planeHit(R, point, normal) {
    const dn = V.dot(R.rd, normal); if (Math.abs(dn) < 1e-4) return null;
    const t = V.dot(V.sub(point, R.ro), normal) / dn; if (t < 0) return null;
    return V.add(R.ro, V.mul(R.rd, t));
  }
  function two() { const a = [...ptrs.values()]; return { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), ang: Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x), cx: (a[0].x + a[1].x) / 2, cy: (a[0].y + a[1].y) / 2 }; }
  cv.addEventListener('pointerdown', (e) => {
    if (ST.screen !== 'studio' || sheet) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pointerBusy = true;
    if (ptrs.size === 1) {
      const handle = gizAt(e);
      if (handle >= 0) { gest = { type: 'giz', id: e.pointerId, handle, g: selGroup(), x0: e.clientX, y0: e.clientY, moved: false }; return; }
      const p = pickAt(e);
      if (aliveScene()) {
        gest = { type: 'walk', x0: e.clientX, y0: e.clientY, moved: false, g: p.g };
        if (!p.g) walk.target = walkTarget(p.ray);
      } else if (squishing() && p.hit) gest = { type: 'squish', at: p.hit.p.slice(), n: (p.hit.n || [0, 0, 1]).slice(), x0: e.clientX, y0: e.clientY, moved: false, g: null };
      else if (p.g) {
        const was = ST.sel === p.g.id;
        if (p.side && p.side.length) takeSide(p.g, p.side);
        ST.sel = p.g.id; dirty = true; redraw = true; renderSide();
        gest = { type: 'shape', g: p.g, x0: e.clientX, y0: e.clientY, moved: false, was, last: null };
      } else gest = { type: 'orbit', x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    } else if (ptrs.size === 2 && gest) {
      const t2 = two();
      if (gest.type === 'giz' && gest.moved) return;   // a second finger doesn't disturb a handle
      if (gest.type === 'shape' || gest.type === 'giz') {
        if (!gest.moved) pushUndo();
        const set = affected(gest.g);
        gest = { type: 'shapePinch', g: gest.g, set, base: keepBase(set), about: aboutOf(gest.g), d0: t2.d, a0: t2.ang };
      } else gest = { type: 'camPinch', d0: t2.d, dist0: ST.cam.dist, a0: t2.ang, yaw0: ST.cam.yaw };
    }
  });
  cv.addEventListener('pointermove', (e) => {
    if (ST.screen !== 'studio') return;
    if (ST.alive) { const R = rayAt(e); lookPtr = V.add(R.ro, V.mul(R.rd, ST.cam.dist * 0.7)); lookPtrT = now(); }
    if (!ptrs.size && e.pointerType === 'mouse') { gizHot = gizAt(e); cv.style.cursor = gizHot >= 0 ? 'pointer' : ''; }
    if (!ptrs.has(e.pointerId) || !gest) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gest.type === 'giz') { if (e.pointerId === gest.id) dragGiz(e); return; }
    if (gest.type === 'walk') {
      if (!gest.moved && Math.hypot(e.clientX - gest.x0, e.clientY - gest.y0) < 7) return;
      gest.moved = true;
      const w = walkTarget(rayAt(e)); if (w) walk.target = w;
      return;
    }
    if (gest.type === 'squish') {
      if (!gest.moved) {
        if (Math.hypot(e.clientX - gest.x0, e.clientY - gest.y0) < 7) return;
        gest.moved = true; pushUndo(); sfx.squish();
        gest.g = newSquish(gest.at, gest.n);
        if (!gest.g) { ST.undo.pop(); gest = { type: 'none' }; return; }
        ST.sel = -1; renderSide();
      }
      const R = rayAt(e), p = planeHit(R, gest.at, E.basis(ST.cam).f);
      const d = p ? V.sub(p, gest.at) : [0, 0, 0];
      const cur = gest.g.squish.mode === 'push' ? E.march(staticScene({ exclude: gest.g.id }), R.ro, R.rd) : null;
      shapeSquish(gest.g, d, cur);
      dirty = true; redraw = true;
      return;
    }
    if (gest.type === 'shape') {
      if (!gest.moved) {
        if (Math.hypot(e.clientX - gest.x0, e.clientY - gest.y0) < 7) return;
        gest.moved = true; pushUndo(); sfx.squish();
        gest.set = affected(gest.g);
        gest.normal = E.basis(ST.cam).f; gest.point = gest.g.pivot.slice();
        gest.last = planeHit(rayAt({ clientX: gest.x0, clientY: gest.y0 }), gest.point, gest.normal);
      }
      // monster parts glide over the skin, turning to stand up off it
      if (ST.mode === 'monster' && gest.g.kind === 'part') {
        const R = rayAt(e), h = E.march(staticScene({ exclude: gest.g.id }), R.ro, R.rd);
        if (h) {
          const g = gest.g, def = PARTS.BY[g.part] || {};
          moveGroup(g, V.sub(h.p, g.pivot));
          if (!def.upright) rotateGroup(g, Q.fromTo(V.norm(g.n), h.n), g.pivot.slice());
          g.n = h.n.slice();
          gest.point = g.pivot.slice(); gest.last = planeHit(R, gest.point, gest.normal);
          dirty = true; redraw = true;
          return;
        }
      }
      const p = planeHit(rayAt(e), gest.point, gest.normal);
      if (p && gest.last) {
        const d = V.sub(p, gest.last);
        gest.set.forEach((x) => moveGroup(x, d));
        gest.last = p;
        dirty = true; redraw = true;
      }
    } else if (gest.type === 'orbit') {
      const dx = e.clientX - gest.lx, dy = e.clientY - gest.ly;
      if (!gest.moved && Math.hypot(e.clientX - gest.x0, e.clientY - gest.y0) < 6) return;
      gest.moved = true;
      const r = cv.getBoundingClientRect(), k = 5.5 / Math.max(200, r.height);
      ST.cam.yaw -= dx * k; ST.cam.pitch = Math.max(-0.35, Math.min(1.35, ST.cam.pitch + dy * k * 0.8));
      gest.lx = e.clientX; gest.ly = e.clientY;
      redraw = true;
    } else if (gest.type === 'shapePinch' && ptrs.size >= 2) {
      const t2 = two();
      const f = Math.max(0.25, Math.min(4, t2.d / Math.max(10, gest.d0)));
      const ang = t2.ang - gest.a0;
      const fwd = E.basis(ST.cam).f, q = Q.axis(fwd, ang);
      gest.base.forEach((b) => {
        toBase(b);
        scaleGroup(b.g, f, gest.about); rotateGroup(b.g, q, gest.about);
      });
      dirty = true; redraw = true;
    } else if (gest.type === 'camPinch' && ptrs.size >= 2) {
      const t2 = two();
      ST.cam.dist = Math.max(2.4, Math.min(16, gest.dist0 * gest.d0 / Math.max(10, t2.d)));
      redraw = true;
    }
  });
  function ptrEnd(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (gest && gest.type === 'giz') {
      if (e.pointerId === gest.id) {
        if (gest.moved) changed();
        else {   // just a tap: it was meant for whatever is behind the handle
          const p = pickAt(e);
          if (p.g && p.g.id !== ST.sel) { if (p.side.length) takeSide(p.g, p.side); ST.sel = p.g.id; sfx.click(); dirty = true; redraw = true; renderSide(); }
        }
        gest = { type: 'none' }; gizHot = -1;
      }
      if (!ptrs.size) { gest = null; pointerBusy = false; }
      return;
    }
    if (gest && gest.type === 'walk' && ptrs.size === 0) {
      if (!gest.moved && gest.g) { gest.g.boing = now(); sfx.boing(); poke(); }
    } else if (gest && gest.type === 'squish' && ptrs.size === 0) {
      if (!gest.moved) {
        pushUndo();
        const g = newSquish(gest.at, gest.n);
        if (g) { shapeSquish(g, [0, 0, 0], null); g.boing = now(); } else ST.undo.pop();
      }
      if (gest.g || !gest.moved) { sfx.pop(); changed(); updateTop(); }
    } else if (gest && gest.type === 'shape' && ptrs.size === 0) {
      if (!gest.moved && gest.was) { gest.g.boing = now(); sfx.boing(); poke(); }
      else if (!gest.moved) { sfx.click(); hint(gest.g.kind === 'body' ? 'Drag to move your whole monster. Pinch to make it bigger!' : 'Drag to move it. Pinch with two fingers to grow or turn it.'); }
      if (gest.moved) changed();
    } else if (gest && gest.type === 'orbit' && ptrs.size === 0 && !gest.moved) {
      if (ST.sel >= 0) { ST.sel = -1; dirty = true; redraw = true; renderSide(); }
    } else if (gest && gest.type === 'shapePinch') changed();
    if (ptrs.size === 0) { gest = null; pointerBusy = false; }
    else if (gest && (gest.type === 'shapePinch' || gest.type === 'camPinch')) gest = { type: 'none' };
  }
  cv.addEventListener('pointerup', ptrEnd);
  cv.addEventListener('pointercancel', ptrEnd);
  cv.addEventListener('wheel', (e) => {
    if (ST.screen !== 'studio') return;
    e.preventDefault();
    ST.cam.dist = Math.max(2.4, Math.min(16, ST.cam.dist * Math.exp(e.deltaY * 0.0012)));
    redraw = true;
  }, { passive: false });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------------------------------------------------------------- keyboard + controller
  let focusEl = null;
  function navEls(root) {
    root = root || sheet || screen;
    return [...root.querySelectorAll('.nav')].filter((b) => b.offsetParent !== null);
  }
  function setFocus(el) {
    if (focusEl) focusEl.classList.remove('foc');
    focusEl = el; if (el) { el.classList.add('foc'); if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  function navFirst() { if (document.body.classList.contains('navmode')) setFocus(navEls()[0] || null); }
  function navFirstIn(sel) { if (document.body.classList.contains('navmode')) { const r = screen.querySelector(sel); setFocus(r ? navEls(r)[0] : null); } }
  function navMove(dx, dy) {
    document.body.classList.add('navmode');
    const list = navEls(); if (!list.length) return;
    if (!focusEl || list.indexOf(focusEl) < 0) { setFocus(list[0]); return; }
    const a = focusEl.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bd = 1e9;
    list.forEach((el) => {
      if (el === focusEl) return;
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, ddx = x - ax, ddy = y - ay;
      const along = dx ? ddx * dx : ddy * dy, across = dx ? Math.abs(ddy) : Math.abs(ddx);
      if (along <= 2) return;
      const d = along + across * 2.2;
      if (d < bd) { bd = d; best = el; }
    });
    if (best) setFocus(best);
  }
  function pressFocus() {
    if (!focusEl || focusEl.matches('input[type=range]')) return;
    focusEl.click();
  }
  function back() {
    if (sheet) { closeSheet(); navFirst(); return; }
    if (cur.name === 'studio') { if (ST.sel >= 0) { ST.sel = -1; changed(); renderSide(); return; } goTitle(); return; }
    if (cur.name === 'gallery') { goTitle(); return; }
    if (window.MickleMenu) MickleMenu.backToArcade();
  }
  function cycleSel(d) {
    const list = ST.groups.filter(live); if (!list.length) return;
    let i = list.findIndex((g) => g.id === ST.sel);
    i = (i + d + list.length) % list.length;
    ST.sel = list[i].id; changed(); renderSide();
  }
  window.addEventListener('keydown', (e) => {
    if (window.MickleMenu && MickleMenu.isOpen()) return;
    const k = e.key;
    if (cur.name === 'studio' && !sheet) {
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
      if ((k === 'Delete' || k === 'Backspace') && selGroup()) { e.preventDefault(); pushUndo(); deleteGroup(selGroup()); return; }
      if ((k === '+' || k === '=') && selGroup()) { pushUndo(); holdAct('big'); return; }
      if ((k === '-' || k === '_') && selGroup()) { pushUndo(); holdAct('small'); return; }
      if (k === 'u' || k === 'U') { undo(); return; }
      const tool = !e.ctrlKey && !e.metaKey && !e.altKey && selGroup() && !ST.alive && TOOLS.find((t) => t[2] === k.toUpperCase());
      if (tool) { if (ST.tool !== tool[0]) pickTool(tool[0]); return; }
      if (!document.body.classList.contains('navmode') && (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') && !e.shiftKey) {
        // arrows turn the view; hold Shift (or use a controller) to move between buttons
        e.preventDefault();
        if (k === 'ArrowLeft') ST.cam.yaw += 0.12; if (k === 'ArrowRight') ST.cam.yaw -= 0.12;
        if (k === 'ArrowUp') ST.cam.pitch = Math.min(1.35, ST.cam.pitch + 0.08); if (k === 'ArrowDown') ST.cam.pitch = Math.max(-0.35, ST.cam.pitch - 0.08);
        poke(); return;
      }
    }
    if (k === 'Escape') { e.preventDefault(); if (document.body.classList.contains('navmode') && cur.name === 'studio' && !sheet) { document.body.classList.remove('navmode'); setFocus(null); return; } back(); return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
      if (document.activeElement && document.activeElement.type === 'range') return;
      e.preventDefault();
      navMove(k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0);
      return;
    }
    if ((k === 'Enter' || k === ' ') && document.body.classList.contains('navmode') && focusEl) { e.preventDefault(); pressFocus(); }
  });
  window.addEventListener('pointerdown', () => { document.body.classList.remove('navmode'); setFocus(null); }, true);

  // controller in the studio: left stick turns the view, right stick moves the picked part,
  // up/down picks from the shelf and A sticks it on, X picks the next part, LB/RB size, B undo, Y surprise / look
  function padStudio(dt) {
    const B = Pad360.BTN;
    const ax = Pad360.axis(0), ay = Pad360.axis(1), rx = Pad360.axis(2) || 0, ry = Pad360.axis(3) || 0;
    if (Math.abs(ax) > 0.15 || Math.abs(ay) > 0.15) {
      ST.cam.yaw -= ax * 2.2 * dt; ST.cam.pitch = Math.max(-0.35, Math.min(1.35, ST.cam.pitch + ay * 1.6 * dt)); redraw = true;
    }
    const g = selGroup();
    if (Math.abs(rx) > 0.15 || Math.abs(ry) > 0.15) {
      if (g) {
        if (!padStudio.moving) { pushUndo(); padStudio.moving = true; }
        const b = E.basis(ST.cam), d = V.add(V.mul(b.r, rx * 2 * dt), V.mul(b.u, -ry * 2 * dt));
        affected(g).forEach((x) => moveGroup(x, d)); dirty = true; redraw = true;
      } else { ST.cam.dist = Math.max(2.4, Math.min(16, ST.cam.dist * Math.exp(ry * 1.5 * dt))); redraw = true; }
    } else if (padStudio.moving) { padStudio.moving = false; changed(); }
    const dy = Pad360.dyPressed(), dx = Pad360.dxPressed();
    if (dy) { const n = shelfItems().length; shelfCursor = (shelfCursor + dy + n) % n; markShelf(); }
    if (dx && ST.mode === 'monster') { const i = MONSTER_TABS.indexOf(ST.cat); ST.cat = MONSTER_TABS[(i + dx + MONSTER_TABS.length) % MONSTER_TABS.length]; shelfCursor = 0; renderShelf(); markShelf(); }
    if (Pad360.pressed(B.A)) { const it = shelfItems()[shelfCursor]; if (it) { sfx.click(); addFromShelf(it.key); } }
    if (Pad360.pressed(B.X)) cycleSel(1);
    if (Pad360.pressed(B.B)) undo();
    if (Pad360.pressed(B.Y)) { if (ST.mode === 'monster') randomMonster(); else { ST.look = (ST.look + 1) % LOOKS.length; poke(); renderSide(); } }
    if (g && (Pad360.pressed(B.LB) || Pad360.pressed(B.RB))) { pushUndo(); holdAct(Pad360.pressed(B.RB) ? 'big' : 'small'); }
    if (B.START !== undefined && Pad360.pressed(B.START)) saveSheet();
    if (B.BACK !== undefined && Pad360.pressed(B.BACK)) goTitle();
  }
  function markShelf() {
    if (!els.shelf) return;
    els.shelf.querySelectorAll('.item').forEach((el, i) => el.classList.toggle('foc', i === shelfCursor));
    document.body.classList.add('navmode');
    const el = els.shelf.querySelectorAll('.item')[shelfCursor]; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function padMenus() {
    const B = Pad360.BTN, dx = Pad360.dxPressed(), dy = Pad360.dyPressed();
    if (dx || dy) navMove(dx, dx ? 0 : dy);
    if (Pad360.pressed(B.A) || Pad360.pressed(B.START)) { if (!focusEl) navMove(0, 1); else pressFocus(); }
    if (Pad360.pressed(B.B)) back();
  }

  // ---------------------------------------------------------------- loop
  let thumbTick = 0, last = performance.now(), slowN = 0, fastN = 0, frameAvg = 16, contFrames = 0;
  function adapt(ms) {
    frameAvg = frameAvg * 0.9 + ms * 0.1;
    if (++contFrames < 20) return;
    if (frameAvg > 48) { if (++slowN > 10) { slowN = 0; fastN = 0; if (E.fastScale > 0.24) E.fastScale = Math.max(0.22, E.fastScale * 0.85); else if (E.quality > 0) E.quality--; } }
    else if (frameAvg < 20) { if (++fastN > 60) { fastN = 0; slowN = 0; if (E.quality < 1 && E.fastScale >= 0.5) E.quality++; else if (E.fastScale < 0.7) E.fastScale = Math.min(0.7, E.fastScale * 1.08); } }
    else { slowN = Math.max(0, slowN - 1); fastN = 0; }
  }
  function loop(nowMs) {
    const dms = nowMs - last, dt = Math.min(0.1, dms / 1000); last = nowMs;
    const t = nowMs / 1000;
    if (window.Pad360) {
      Pad360.poll();
      if (!(window.MickleMenu && MickleMenu.isOpen())) {
        if (cur.name === 'studio' && !sheet) padStudio(dt); else padMenus();
      }
    }
    if (camTween) {
      const u = easeOut((t - camTween.t0) / 0.6), a = camTween.from, b = camTween.to;
      ST.cam.yaw = a.yaw + (b.yaw - a.yaw) * u; ST.cam.pitch = a.pitch + (b.pitch - a.pitch) * u; ST.cam.dist = a.dist + (b.dist - a.dist) * u;
      ST.cam.target = V.lerp(a.target, b.target, u);
      if (u >= 1) camTween = null;
    }
    // ghosts that finished melting away
    if (ST.groups.some((g) => g.dying != null && t - g.dying > 0.32)) { ST.groups = ST.groups.filter((g) => !(g.dying != null && t - g.dying > 0.32)); dirty = true; }
    if (aliveScene()) stepWalk(t, Math.min(0.1, dt));
    if (E.ok && (ST.screen === 'title' || ST.screen === 'studio')) {
      const animating = anyAnim(t);
      if (ST.screen === 'title') {
        SC = E.compile(titleList(t));
        const B = BGS[0];
        E.drawFast(SC, titleCam(t), { look: [1, 2, 0, 3, 4][Math.floor(t / 5) % 5], bg1: hexRGB(B.bg1), bg2: hexRGB(B.bg2), plate: hexRGB(B.plate), floor: -1.45, time: t, jig: 0.6 });
        adapt(dms);
      } else {
        if (animating || dirty) { SC = E.compile(buildList(t)); dirty = false; }
        if (animating || redraw) {
          E.drawFast(SC, ST.cam, viewOpts(t)); redraw = false; lastFast = nowMs; stillWanted = true;
          if (animating) { adapt(dms); if (thumbQueue.length && ++thumbTick % 8 === 0) serviceThumbs(); } else contFrames = 0;
        } else {
          contFrames = 0;
          if (stillWanted && !pointerBusy && nowMs - lastFast > 160) { E.stillStart(); stillWanted = false; }
          if (E.stillActive()) E.stillStep(SC, ST.cam, viewOpts(t, true), dms);
          serviceThumbs();
        }
        drawGiz();
      }
    }
    requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  window.addEventListener('pagehide', saveNow);

  // ---------------------------------------------------------------- start
  goTitle();
  requestAnimationFrame(loop);

  window.DreamClayDebug = { E, ST, SC: () => SC, buildList, goStudio, goTitle, goGallery, randomMonster, setBody, addFromShelf, undo, thumbs, thumbQueue, serialize };
})();
