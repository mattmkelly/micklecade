// DreamImation: the animation studio's screens and tools. The engine (layers, curves, brushes, puppets, drawing a
// frame) is anim.js (window.DreamAnim); this file is the workspace: the zoomable / turnable board, the tool rails,
// the timeline, the panels, saving (IndexedDB) and video export.
(function () {
  'use strict';
  const A = window.DreamAnim, M = A.M, clamp = A.clamp, mk = A.mk;
  const $ = (s) => document.querySelector(s);
  const stage = $('#stage'), view = $('#view'), vctx = view.getContext('2d');
  const lrail = $('#lrail'), rrail = $('#rrail'), optsEl = $('#opts'), tl = $('#tl'), tlbar = $('#tlbar'), tlc = $('#tlc'), tctx = tlc.getContext('2d');
  const camEl = $('#cam'), fileEl = $('#file');
  const TAU = Math.PI * 2;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // ================================================================ saved settings
  const KEY = 'dreamImation.save';
  const DEF = {
    tool: { paint: 'brush', pixel: 'pen', vector: 'vpen', puppet: 'pose', photo: 'camera' },
    pupBrush: 'ink', col: '#2a2238', recent: [],
    sizes: {}, alphas: {}, lazy: 0, steady: 0.3, pressure: true, fillAll: true, mirror: false, ik: true,
    ghost: { on: true, before: 2, after: 1, fade: 0.45, tint: true, all: false },
    guides: { thirds: false, golden: false, spiral: false, turn: 0, center: false, safe: false, grid: false, persp: 0, edit: false, snap: false, vp: null },
    tlOpen: true,
  };
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { S = null; }
  S = Object.assign({}, DEF, S || {});
  for (const k of ['tool', 'ghost', 'guides']) S[k] = Object.assign({}, DEF[k], S[k] || {});
  let saveSetT = 0;
  function saveSettings() { clearTimeout(saveSetT); saveSetT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }, 400); }

  // ================================================================ the project
  let doc = null;
  const cur = { f: 0, li: 0 };
  let ver = 1;                 // goes up on every change (ghost pictures are cached per version)
  let playing = false, playT = 0, playAcc = 0;
  let live = null;             // a stroke in progress shown on its layer
  let sel = null;              // vector selection { cel, i }
  let piece = null;            // puppet piece being drawn / picked
  let camera = null;           // { video, stream, L, mirror, facing }
  let pupPick = false;         // the READY PUPPETS choice is showing
  const layer = () => doc.layers[cur.li];
  const tool = () => S.tool[layer().kind];

  function growLen() { for (const L of doc.layers) doc.len = Math.max(doc.len, A.layerEnd(L)); }
  function changed(noSave) {
    ver++; growLen(); dirty(); tlDirty = true; refreshTLBar();
    if (!noSave) saveSoon();
  }

  // ---------------------------------------------------------------- undo
  const U = { s: [], r: [], mem: 0 };
  const MEMCAP = 120e6;
  function pushUndo(e) {
    e.mem = e.mem || 1000;
    U.s.push(e); U.mem += e.mem; U.r = [];
    while (U.s.length > 60 || (U.mem > MEMCAP && U.s.length > 1)) { const o = U.s.shift(); U.mem -= o.mem; }
    refreshUndo();
  }
  function undo() {
    if (busyAct()) return;
    const e = U.s.pop(); if (!e) { toast('NOTHING TO UNDO'); return; }
    U.mem -= e.mem; e.undo(); U.r.push(e); sel = null; afterUndo();
  }
  function redo() {
    if (busyAct()) return;
    const e = U.r.pop(); if (!e) return;
    e.redo(); U.s.push(e); U.mem += e.mem; sel = null; afterUndo();
  }
  function afterUndo() { cur.li = clamp(cur.li, 0, doc.layers.length - 1); fixPiece(); changed(); buildRails(); buildOpts(); refreshUndo(); if (openPanelId === 'pLayers') buildLayers(); }
  // the structure of the whole project (everything but the pixels, which stay in their canvases)
  function snapStruct() {
    return {
      len: doc.len, fps: doc.fps, li: cur.li, layers: doc.layers.slice(),
      ls: doc.layers.map((L) => ({
        L, mode: L.mode, cycle: L.cycle, step: L.step, opacity: L.opacity, visible: L.visible, locked: L.locked, name: L.name, ghost: L.ghost,
        pw: L.pw, ph: L.ph, pivot: L.pivot ? L.pivot.slice() : null, tf: JSON.stringify(L.tf),
        cels: L.cels.map((c) => ({ c, f: c.f, len: c.len, morph: c.morph, cv: c.cv, shapes: c.shapes ? JSON.stringify(c.shapes) : null })),
        rig: L.rig ? L.rig.pieces.map((p) => ({ p, parent: p.parent, px: p.px, py: p.py, name: p.name, r: JSON.stringify(p.r), s: JSON.stringify(p.s) })) : null,
      })),
    };
  }
  function restoreStruct(s) {
    doc.len = s.len; doc.fps = s.fps; doc.layers = s.layers.slice(); cur.li = s.li;
    for (const o of s.ls) {
      const L = o.L;
      Object.assign(L, { mode: o.mode, cycle: o.cycle, step: o.step, opacity: o.opacity, visible: o.visible, locked: o.locked, name: o.name, ghost: o.ghost, pw: o.pw, ph: o.ph });
      L.pivot = o.pivot ? o.pivot.slice() : null;
      L.tf = JSON.parse(o.tf);
      L.cels = o.cels.map((q) => { const c = q.c; c.f = q.f; c.len = q.len; c.morph = q.morph; c.cv = q.cv; if (q.shapes) c.shapes = JSON.parse(q.shapes); return c; });
      if (o.rig) L.rig.pieces = o.rig.map((q) => { const p = q.p; p.parent = q.parent; p.px = q.px; p.py = q.py; p.name = q.name; p.r = JSON.parse(q.r); p.s = JSON.parse(q.s); return p; });
    }
  }
  function structUndo(fn) {
    const b = snapStruct();
    const r = fn();
    const a = snapStruct();
    pushUndo({ undo: () => restoreStruct(b), redo: () => restoreStruct(a), mem: 4000 });
    return r;
  }
  // a gesture that changes structure (pose drag, vector edit): before at the start, pushed at the end
  function structBegin() { return snapStruct(); }
  function structEnd(b) { const a = snapStruct(); pushUndo({ undo: () => restoreStruct(b), redo: () => restoreStruct(a), mem: 4000 }); }
  // a raster change: the pixels of the changed box before and after (plus any structure change, like a new drawing)
  function pushRaster(target, pre, box, sb) {
    const bd = pre.getContext('2d').getImageData(box.x, box.y, box.w, box.h);
    const ad = target.getContext('2d').getImageData(box.x, box.y, box.w, box.h);
    const sa = sb ? snapStruct() : null;
    A.touched(target);
    pushUndo({
      mem: box.w * box.h * 8,
      undo: () => { target.getContext('2d').putImageData(bd, box.x, box.y); A.touched(target); if (sb) restoreStruct(sb); },
      redo: () => { if (sa) restoreStruct(sa); target.getContext('2d').putImageData(ad, box.x, box.y); A.touched(target); },
    });
  }
  const preC = { cv: null };
  function preCopy(target) {
    let c = preC.cv;
    if (!c || c.width !== target.width || c.height !== target.height) c = preC.cv = mk(target.width, target.height);
    const x = c.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(target, 0, 0); x.globalCompositeOperation = 'source-over';
    return c;
  }

  // ================================================================ the view (zoom, turn, flip)
  let SW = 800, SH = 600, dpr = 1, em = 16;
  const V = { z: 1, rot: 0, flip: 1, cx: 400, cy: 300, user: false };
  function VM() {
    const c = Math.cos(V.rot), s = Math.sin(V.rot), z = V.z;
    const a = c * z * V.flip, b = s * z * V.flip, cc = -s * z, d = c * z;
    return [a, b, cc, d, V.cx - (a * doc.w / 2 + cc * doc.h / 2), V.cy - (b * doc.w / 2 + d * doc.h / 2)];
  }
  const toBoard = (sx, sy) => M.ap(M.inv(VM()), sx, sy);
  const toScreen = (x, y) => M.ap(VM(), x, y);
  function fitArea() {
    const lr = lrail.getBoundingClientRect(), rr = rrail.getBoundingClientRect(), tr = tl.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    const or = optsEl.children.length ? optsEl.getBoundingClientRect() : null;
    const x0 = Math.max(lr.right - sr.left, 0) + em * 0.5, x1 = Math.min(rr.left - sr.left, SW) - em * 0.5;
    const y0 = (or ? or.bottom - sr.top : 0) + em * 0.45, y1 = tr.top - sr.top - em * 0.45;
    return { x0, y0, x1: Math.max(x0 + 50, x1), y1: Math.max(y0 + 50, y1) };
  }
  function fitView() {
    const a = fitArea();
    V.z = Math.min((a.x1 - a.x0) / doc.w, (a.y1 - a.y0) / doc.h);
    V.rot = 0; V.flip = 1; V.cx = (a.x0 + a.x1) / 2; V.cy = (a.y0 + a.y1) / 2; V.user = false;
    dirty(); refreshView();
  }
  function zoomAt(sx, sy, k) {
    const q = toBoard(sx, sy);
    V.z = clamp(V.z * k, 0.05, 40); V.user = true;
    const p = toScreen(q[0], q[1]); V.cx += sx - p[0]; V.cy += sy - p[1];
    dirty(); refreshView();
  }
  function turnView(d) {
    const q = toBoard(SW / 2, SH / 2);
    V.rot += d; V.user = true;
    const p = toScreen(q[0], q[1]); V.cx += SW / 2 - p[0]; V.cy += SH / 2 - p[1];
    dirty(); refreshView();
  }
  function flipView() {
    const q = toBoard(SW / 2, SH / 2);
    V.flip = -V.flip; V.user = true;
    const p = toScreen(q[0], q[1]); V.cx += SW / 2 - p[0]; V.cy += SH / 2 - p[1];
    dirty(); refreshView(); toast(V.flip < 0 ? 'FLIPPED -- LOOK FOR MISTAKES!' : 'BACK THE RIGHT WAY');
  }

  function fit() {
    const r = stage.getBoundingClientRect();
    SW = r.width; SH = r.height; dpr = Math.min(2, window.devicePixelRatio || 1);
    em = clamp(Math.min(SW, SH) / 30, 11, 21);
    stage.style.fontSize = em + 'px';
    view.width = Math.round(SW * dpr); view.height = Math.round(SH * dpr);
    layoutTL();
    if (doc && !V.user) fitView();
    dirty();
  }
  window.addEventListener('resize', () => setTimeout(fit, 30));

  // ================================================================ drawing the workspace
  let needDraw = true, tlDirty = true;
  const dirty = () => { needDraw = true; };
  let checker = null;
  function checkerPat(ctx) {
    if (!checker) {
      const c = mk(32, 32), x = c.getContext('2d');
      x.fillStyle = '#f4f1fa'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#ddd6ea'; x.fillRect(0, 0, 16, 16); x.fillRect(16, 16, 16, 16);
      checker = c;
    }
    return ctx.createPattern(checker, 'repeat');
  }
  // ghost pictures (onion skin), cached by frame + version
  const ghostCache = new Map();
  let ghostVer = -1;
  function ghostPic(layers, g, dir) {
    if (ghostVer !== ver) { ghostCache.clear(); ghostVer = ver; }
    const key = layers.map((l) => l.id).join(',') + '|' + g + '|' + dir + '|' + S.ghost.tint;
    let c = ghostCache.get(key);
    if (c) return c;
    c = mk(doc.w, doc.h);
    const x = c.getContext('2d');
    for (const L of layers) A.drawLayer(x, doc, L, g, {});
    if (S.ghost.tint) {
      x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.7;
      x.fillStyle = dir < 0 ? '#e11d74' : '#0ea5a4'; x.fillRect(0, 0, doc.w, doc.h);
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    }
    if (ghostCache.size > 14) ghostCache.delete(ghostCache.keys().next().value);
    ghostCache.set(key, c);
    return c;
  }
  function drawGhosts(ctx) {
    const G = S.ghost, L = layer();
    if (!G.on || playing || (!G.before && !G.after)) return;
    const layers = G.all ? doc.layers.filter((l) => l.visible && l.ghost) : (L.visible && L.ghost ? [L] : []);
    if (!layers.length) return;
    for (const dir of [-1, 1]) {
      const n = dir < 0 ? G.before : G.after;
      if (!n) continue;
      let fr = A.ghostFrames(doc, L, cur.f, dir, n);
      if (!fr.length && G.all) for (let k = 1; k <= n; k++) { const g = cur.f + dir * k * (L.step || 1); if (g >= 0 && g < doc.len) fr.push(g); }
      fr = fr.filter((g) => g !== cur.f);
      for (let k = fr.length - 1; k >= 0; k--) {
        ctx.globalAlpha = G.fade * (1 - k / (fr.length + 0.6));
        ctx.drawImage(ghostPic(layers, fr[k], dir), 0, 0);
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawBoard(ctx, opts) {
    const L = layer(), ai = cur.li;
    const camOn = camera && camera.L === L && !A.celAt(L, cur.f) && !playing;
    const o = { live, camera: camOn ? camera : null, rest: (tool() === 'pin' && L.kind === 'puppet') ? L : null };
    for (let i = 0; i < doc.layers.length; i++) {
      const Li = doc.layers[i];
      if (i === ai && !camOn) drawGhosts(ctx);
      if (Li.visible) A.drawLayer(ctx, doc, Li, cur.f, o);
      if (i === ai && camOn) drawGhosts(ctx);
    }
    void opts;
  }
  function draw() {
    needDraw = false;
    const ctx = vctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SW, SH);
    const m = VM();
    ctx.save();
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 24 * dpr; ctx.shadowOffsetY = 6 * dpr;
    ctx.fillStyle = doc.paper === 'none' ? '#fff' : doc.paper; ctx.fillRect(0, 0, doc.w, doc.h);
    ctx.shadowColor = 'transparent';
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, doc.w, doc.h); ctx.clip();
    if (doc.paper === 'none') { ctx.fillStyle = checkerPat(ctx); ctx.fillRect(0, 0, doc.w, doc.h); }
    ctx.imageSmoothingEnabled = V.z < 2.5;
    drawBoard(ctx);
    ctx.imageSmoothingEnabled = true;
    drawGuides(ctx);
    ctx.restore();
    if (!playing) drawToolMarks(ctx);
    ctx.restore();
    if (!playing) drawScreenMarks(ctx);
  }

  // ---------------------------------------------------------------- guides (thirds, golden ratio, perspective, grid)
  const PHI = (1 + Math.sqrt(5)) / 2;
  function vps() {
    const g = S.guides, w = doc.w, h = doc.h;
    if (!g.vp || g.vp.length !== 3) g.vp = [[w / 2, h * 0.42], [-w * 0.35, h * 0.42], [w * 1.35, h * 0.42]];
    if (!g.vp3) g.vp3 = [w / 2, h * 2.6];
    if (g.persp === 1) return [g.vp[0]];
    if (g.persp === 2) return [g.vp[1], g.vp[2]];
    if (g.persp === 3) return [g.vp[1], g.vp[2], g.vp3];
    return [];
  }
  function drawGuides(ctx) {
    const g = S.guides, w = doc.w, h = doc.h, lw = 1.3 / V.z;
    ctx.save(); ctx.lineWidth = lw;
    const line = (x0, y0, x1, y1) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
    if (g.grid) {
      ctx.strokeStyle = 'rgba(120, 110, 160, .28)';
      const n = 16, st = w / n;
      for (let x = st; x < w; x += st) line(x, 0, x, h);
      for (let y = st; y < h; y += st) line(0, y, w, y);
    }
    if (g.thirds) {
      ctx.strokeStyle = 'rgba(244, 114, 182, .8)'; ctx.setLineDash([8 / V.z, 6 / V.z]);
      line(w / 3, 0, w / 3, h); line(w * 2 / 3, 0, w * 2 / 3, h); line(0, h / 3, w, h / 3); line(0, h * 2 / 3, w, h * 2 / 3);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(244, 114, 182, .9)';
      for (const x of [w / 3, w * 2 / 3]) for (const y of [h / 3, h * 2 / 3]) { ctx.beginPath(); ctx.arc(x, y, 4 / V.z, 0, TAU); ctx.fill(); }
    }
    if (g.golden) {
      ctx.strokeStyle = 'rgba(251, 191, 36, .85)';
      const a = 1 / PHI / PHI + 0;  // 0.382
      line(w * a, 0, w * a, h); line(w * (1 - a), 0, w * (1 - a), h); line(0, h * a, w, h * a); line(0, h * (1 - a), w, h * (1 - a));
    }
    if (g.spiral) drawSpiral(ctx, g.turn | 0);
    if (g.center) {
      ctx.strokeStyle = 'rgba(103, 232, 249, .7)';
      const k = Math.min(w, h) * 0.04; line(w / 2 - k, h / 2, w / 2 + k, h / 2); line(w / 2, h / 2 - k, w / 2, h / 2 + k);
    }
    if (g.safe) {
      ctx.strokeStyle = 'rgba(103, 232, 249, .55)'; ctx.setLineDash([6 / V.z, 6 / V.z]);
      ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9); ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8); ctx.setLineDash([]);
    }
    if (g.persp) {
      const P = vps(), R = Math.hypot(w, h) * 3;
      ctx.strokeStyle = 'rgba(56, 189, 248, .42)';
      P.forEach((v, i) => {
        const n = g.persp === 1 ? 28 : 22;
        for (let k = 0; k < n; k++) { const a = k / n * TAU; line(v[0], v[1], v[0] + Math.cos(a) * R, v[1] + Math.sin(a) * R); }
        void i;
      });
      // horizon line
      ctx.strokeStyle = 'rgba(250, 204, 21, .8)'; ctx.lineWidth = lw * 1.6;
      const hz = g.persp === 1 ? P[0][1] : (P[0][1] + P[1][1]) / 2;
      if (g.persp === 1) line(-w, hz, w * 2, hz); else line(P[0][0] - w, P[0][1] - (P[1][1] - P[0][1]) / (P[1][0] - P[0][0] || 1) * w, P[1][0] + w, P[1][1] + (P[1][1] - P[0][1]) / (P[1][0] - P[0][0] || 1) * w);
      if (g.persp !== 3) { ctx.strokeStyle = 'rgba(56, 189, 248, .25)'; ctx.lineWidth = lw; }
    }
    ctx.restore();
  }
  function drawSpiral(ctx, turn) {
    // the golden spiral, made of quarter circles in shrinking golden rectangles; TURN flips / rotates it
    const w = doc.w, h = doc.h;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    if (turn & 1) ctx.scale(-1, 1);
    if (turn & 2) ctx.scale(1, -1);
    ctx.translate(-w / 2, -h / 2);
    // fit a golden rectangle into the board
    let rw = w, rh = w / PHI;
    if (rh > h) { rh = h; rw = h * PHI; }
    let x = (w - rw) / 2, y = (h - rh) / 2;
    ctx.strokeStyle = 'rgba(251, 191, 36, .9)'; ctx.lineWidth = 1.6 / V.z;
    ctx.beginPath();
    let W = rw, H = rh;
    for (let i = 0; i < 10; i++) {
      const d = i % 4;
      if (d === 0) { const s = H; ctx.moveTo(x, y + s); ctx.arc(x + s, y + s, s, Math.PI, Math.PI * 1.5); x += s; W -= s; }
      else if (d === 1) { const s = W; ctx.moveTo(x + W - s, y); ctx.arc(x + W - s, y + s, s, -Math.PI / 2, 0); y += s; H -= s; }
      else if (d === 2) { const s = H; ctx.moveTo(x + W, y + H - s); ctx.arc(x + W - s, y + H - s, s, 0, Math.PI / 2); W -= s; }
      else { const s = W; ctx.moveTo(x + s, y + H); ctx.arc(x + s, y + H - s, s, Math.PI / 2, Math.PI); H -= s; }
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(251, 191, 36, .35)'; ctx.lineWidth = 1 / V.z;
    ctx.strokeRect((w - rw) / 2, (h - rh) / 2, rw, rh);
    ctx.restore();
  }

  // ---------------------------------------------------------------- tool marks (pins, selection, motion path, pixel grid)
  function drawToolMarks(ctx) {
    const L = layer(), t = tool(), z = V.z;
    if (S.guides.persp && S.guides.edit) {
      for (const v of vps()) { ctx.beginPath(); ctx.arc(v[0], v[1], 11 / z, 0, TAU); ctx.fillStyle = 'rgba(250, 204, 21, .9)'; ctx.fill(); ctx.lineWidth = 2 / z; ctx.strokeStyle = '#3b1d06'; ctx.stroke(); }
    }
    if (L.kind === 'pixel' && z * doc.w / L.pw > 7) {
      const m = A.layerTF(doc, L, cur.f);
      ctx.save(); ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      ctx.strokeStyle = 'rgba(80, 70, 120, .25)'; ctx.lineWidth = 1 / z;
      const cw = doc.w / L.pw, ch = doc.h / L.ph;
      ctx.beginPath();
      for (let i = 1; i < L.pw; i++) { ctx.moveTo(i * cw, 0); ctx.lineTo(i * cw, doc.h); }
      for (let j = 1; j < L.ph; j++) { ctx.moveTo(0, j * ch); ctx.lineTo(doc.w, j * ch); }
      ctx.stroke(); ctx.restore();
    }
    // motion path of the layer
    if (L.tf.p.length > 1 && (t === 'move' || L.kind !== 'paint')) {
      const pv = L.pivot || [doc.w / 2, doc.h / 2], tr = L.tf.p;
      ctx.save();
      ctx.fillStyle = 'rgba(250, 204, 21, .85)';
      for (let f = tr[0].f; f <= tr[tr.length - 1].f; f++) {
        const p = A.value2(tr, f, [0, 0]);
        ctx.beginPath(); ctx.arc(pv[0] + p[0], pv[1] + p[1], (f === cur.f ? 5 : 2.4) / z, 0, TAU); ctx.fill();
      }
      for (const k of tr) {
        const x = pv[0] + k.v[0], y = pv[1] + k.v[1], s = 6 / z;
        ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath();
        ctx.fillStyle = k.f === cur.f ? '#fff' : '#f59e0b'; ctx.fill(); ctx.strokeStyle = '#3b1d06'; ctx.lineWidth = 1.2 / z; ctx.stroke();
      }
      ctx.restore();
    }
    if (L.kind === 'puppet' && (t === 'pin' || t === 'pose' || t === 'pdraw')) drawRig(ctx, L, t);
    if (L.kind === 'vector' && sel && sel.L === L && (t === 'vsel' || t === 'vpts')) drawSel(ctx, L, t);
  }
  function drawRig(ctx, L, t) {
    const rest = t === 'pin', z = V.z;
    const mats = A.poseMats(doc, L, cur.f, null, rest);
    const pin = (p) => M.ap(p.parent ? mats[p.parent] : A.layerTF(doc, L, cur.f), p.px, p.py);
    ctx.save();
    // bones: parent pin -> child pin
    ctx.lineWidth = 3 / z; ctx.lineCap = 'round';
    for (const p of L.rig.pieces) {
      if (!p.parent) continue;
      const par = A.pieceById(L, p.parent); if (!par) continue;
      const a = pin(par), b = pin(p);
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    for (const p of L.rig.pieces) {
      const q = pin(p), on = p === piece;
      if (t === 'pdraw' && !on) continue;
      ctx.beginPath(); ctx.arc(q[0], q[1], (on ? 8 : 6) / z, 0, TAU);
      ctx.fillStyle = on ? '#fcd34d' : (p.parent ? '#a78bfa' : '#f472b6'); ctx.fill();
      ctx.lineWidth = 2 / z; ctx.strokeStyle = '#1e1438'; ctx.stroke();
    }
    if (piece && L.rig.pieces.includes(piece)) {
      if (!piece.box) piece.box = A.inkBox(piece.cv);
      const b = piece.box;
      if (b) {
        const m = mats[piece.id];
        ctx.save(); ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
        ctx.setLineDash([6 / z, 5 / z]); ctx.strokeStyle = 'rgba(252, 211, 77, .9)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeRect(b.x, b.y, b.w, b.h); ctx.restore();
      }
    }
    ctx.restore();
  }
  function selShape() { if (!sel) return null; const c = A.celAt(layer(), cur.f); if (!c || c !== sel.cel) { sel = null; return null; } return c.shapes[sel.i] || null; }
  function selHandles(L) {
    const s = selShape(); if (!s) return null;
    const b = A.shapeBox(s), m = A.layerTF(doc, L, cur.f), pad = 8 / V.z;
    const pts = [[b.x - pad, b.y - pad], [b.x + b.w + pad, b.y - pad], [b.x + b.w + pad, b.y + b.h + pad], [b.x - pad, b.y + b.h + pad]].map((p) => M.ap(m, p[0], p[1]));
    const top = M.ap(m, b.x + b.w / 2, b.y - pad);
    const sc = toScreen(top[0], top[1]), up = [sc[0], sc[1] - 34];
    return { b, m, pts, rot: toBoard(up[0], up[1]), top };
  }
  function drawSel(ctx, L, t) {
    const s = selShape(); if (!s) return;
    const H = selHandles(L), z = V.z;
    ctx.save();
    ctx.setLineDash([6 / z, 5 / z]); ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 1.6 / z;
    ctx.beginPath(); H.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
    if (t === 'vsel') {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#7c3aed';
      for (const p of H.pts) { ctx.beginPath(); ctx.rect(p[0] - 6 / z, p[1] - 6 / z, 12 / z, 12 / z); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(H.top[0], H.top[1]); ctx.lineTo(H.rot[0], H.rot[1]); ctx.stroke();
      ctx.beginPath(); ctx.arc(H.rot[0], H.rot[1], 8 / z, 0, TAU); ctx.fillStyle = '#fcd34d'; ctx.fill(); ctx.stroke();
    } else {
      const m = H.m, n = s.pts.length / 3, st = Math.max(1, Math.ceil(n / 60));
      for (let i = 0; i < n; i += st) {
        const p = M.ap(m, s.pts[i * 3], s.pts[i * 3 + 1]);
        ctx.beginPath(); ctx.arc(p[0], p[1], 4.5 / z, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = 1.5 / z; ctx.stroke();
      }
    }
    ctx.restore();
  }
  // in screen pixels: the move tool's knobs, the lazy-brush string, the brush ring
  let hover = null, lazyVis = null;
  function moveKnobs() {
    puppetPivot(layer());
    const L = layer(), pv = L.pivot || [doc.w / 2, doc.h / 2], m = A.layerTF(doc, L, cur.f);
    const P = M.ap(m, pv[0], pv[1]), s = toScreen(P[0], P[1]), R = em * 3.6;
    return { P, s, rot: [s[0], s[1] - R], size: [s[0] + R, s[1]] };
  }
  function drawScreenMarks(ctx) {
    const t = tool();
    ctx.save();
    if (t === 'move') {
      const k = moveKnobs();
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(k.s[0], k.s[1]); ctx.lineTo(k.rot[0], k.rot[1]); ctx.moveTo(k.s[0], k.s[1]); ctx.lineTo(k.size[0], k.size[1]); ctx.stroke();
      ctx.beginPath(); ctx.arc(k.s[0], k.s[1], 9, 0, TAU); ctx.fillStyle = '#f472b6'; ctx.fill(); ctx.stroke();
      ctx.font = 'bold ' + (em * 1.1) + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.beginPath(); ctx.arc(k.rot[0], k.rot[1], em * 1.1, 0, TAU); ctx.fillStyle = '#fcd34d'; ctx.fill(); ctx.fillStyle = '#3b1d06'; ctx.fillText('⟳', k.rot[0], k.rot[1]);
      ctx.beginPath(); ctx.arc(k.size[0], k.size[1], em * 1.1, 0, TAU); ctx.fillStyle = '#67e8f9'; ctx.fill(); ctx.fillStyle = '#083344'; ctx.fillText('⤢', k.size[0], k.size[1]);
    }
    if (lazyVis) {
      const a = toScreen(lazyVis.bx, lazyVis.by), b = toScreen(lazyVis.px, lazyVis.py);
      ctx.strokeStyle = 'rgba(252, 211, 77, .9)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(b[0], b[1], 4, 0, TAU); ctx.fillStyle = '#fcd34d'; ctx.fill();
    }
    const B = A.BRUSHES[brushTool()];
    if (hover && B && !gest) {
      const p = lazyVis ? toScreen(lazyVis.bx, lazyVis.by) : [hover.sx, hover.sy];
      const r = Math.max(2, size() * V.z / 2);
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.stroke();
      if (S.lazy > 0 && !lazyVis) { ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(252,211,77,.55)'; ctx.beginPath(); ctx.arc(p[0], p[1], S.lazy, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    }
    if (hover && layer().kind === 'pixel' && /^(pen|perase|pline)$/.test(t) && !gest) {
      const L = layer(), c = toCell(L, hover.x, hover.y), n = sizeOf('pen'), m = M.mul(VM(), A.layerTF(doc, L, cur.f)), cw = doc.w / L.pw, ch = doc.h / L.ph;
      ctx.save(); ctx.setTransform(dpr * m[0], dpr * m[1], dpr * m[2], dpr * m[3], dpr * m[4], dpr * m[5]);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 / V.z; ctx.strokeRect((c[0] - (n >> 1)) * cw, (c[1] - (n >> 1)) * ch, n * cw, n * ch); ctx.restore();
    }
    ctx.restore();
  }

  // ================================================================ tools
  const TOOLS = {
    paint: ['pencil', 'ink', 'marker', 'brush', 'air', 'water', 'smudge', 'eraser', 'fill', 'pick', 'move'],
    pixel: ['pen', 'perase', 'pfill', 'pline', 'ppick', 'move'],
    vector: ['vpen', 'vline', 'vrect', 'vell', 'vsel', 'vpts', 'vfill', 'verase', 'move'],
    puppet: ['pdraw', 'pin', 'pose', 'move'],
    photo: ['camera', 'move'],
  };
  const TI = {
    pencil: ['✏️', 'PENCIL'], ink: ['🖋️', 'INK'], marker: ['🖍️', 'MARKER'], brush: ['🖌️', 'BRUSH'], air: ['💨', 'AIRBRUSH'], water: ['💧', 'WATER'],
    smudge: ['👆', 'SMUDGE'], eraser: ['🧽', 'ERASE'], fill: ['🪣', 'FILL'], pick: ['💉', 'PICK'], move: ['✥', 'MOVE'],
    pen: ['🟪', 'PIXEL'], perase: ['🧽', 'ERASE'], pfill: ['🪣', 'FILL'], pline: ['📏', 'LINE'], ppick: ['💉', 'PICK'],
    vpen: ['✒️', 'PEN'], vline: ['📏', 'LINE'], vrect: ['⬛', 'BOX'], vell: ['⚪', 'OVAL'], vsel: ['👉', 'GRAB'], vpts: ['〰️', 'BEND'], vfill: ['🪣', 'FILL'], verase: ['🧽', 'ERASE'],
    pdraw: ['🖌️', 'DRAW'], pin: ['📌', 'PINS'], pose: ['🤸', 'POSE'], camera: ['📷', 'CAMERA'],
  };
  const KIND = { paint: ['🎨', 'PAINT'], pixel: ['👾', 'PIXEL'], vector: ['✒️', 'VECTOR'], puppet: ['🤸', 'PUPPET'], photo: ['📷', 'STOP MOTION'] };
  const KCOL = { paint: '#f472b6', pixel: '#34d399', vector: '#60a5fa', puppet: '#fbbf24', photo: '#fb7185' };
  const VSIZE = { pen: 1, vpen: 6, vline: 6, vrect: 6, vell: 6, vpts: 40, verase: 12 };
  // which brush engine a tool uses (puppet drawing borrows one)
  function brushTool() { const t = tool(); if (t === 'pdraw') return S.pupBrush; return A.BRUSHES[t] ? t : null; }
  function sizeOf(t) {
    if (S.sizes[t] != null) return S.sizes[t];
    if (A.BRUSHES[t]) return A.BRUSHES[t].size * doc.w / 960;
    return VSIZE[t] || 6;
  }
  function size() { const b = brushTool(); return b ? sizeOf(b) : sizeOf(tool()); }
  function alphaOf(t) { return S.alphas[t] != null ? S.alphas[t] : (A.BRUSHES[t] ? A.BRUSHES[t].alpha : 1); }
  function sizeRange(t) {
    const B = A.BRUSHES[t], k = doc.w / 960;
    if (B) return [B.min * k, B.max * k];
    if (t === 'pen') return [1, 6];
    if (t === 'vpts') return [10, 300];
    return [1, 80];
  }
  function useColor(c) {
    S.col = c;
    S.recent = [c].concat(S.recent.filter((x) => x !== c)).slice(0, 8);
    saveSettings(); refreshRails();
  }
  function setTool(t) {
    const L = layer();
    if (t === 'import') { fileEl.click(); return; }
    if (!TOOLS[L.kind].includes(t)) return;
    if (t === 'pick' || t === 'ppick') S.prevTool = tool();
    S.tool[L.kind] = t; saveSettings();
    sel = sel && (t === 'vsel' || t === 'vpts') ? sel : null;
    if (L.kind === 'photo' && t === 'camera') startCamera(); else stopCamera();
    buildRails(); buildOpts(); dirty();
    const B = A.BRUSHES[t];
    toast((B ? B.name : TI[t][1]) + (TIPS[t] ? '<br><small>' + TIPS[t] + '</small>' : ''), 1400);
  }
  const TIPS = {
    move: 'Drag to move. ⟳ turns, ⤢ sizes. Do it on two frames and it glides between them!',
    pin: 'Drag a pin to the joint. Let go on another piece to join them.',
    pose: 'Drag a piece to swing it on its pin. Pick a frame, pose, pick another frame, pose again!',
    pdraw: 'Draw the piece you picked at the top. + PIECE makes a new one.',
    vsel: 'Tap a shape to grab it. Drag the corners to size it, the gold knob to turn it.',
    vpts: 'Drag a line to bend it. SIZE sets how much bends.',
    camera: 'Line up your toys, then SNAP. Move them a tiny bit and SNAP again!',
    water: 'See-through paint that dries with dark edges. Layer washes for deep color.',
    smudge: 'Smear what is already there.',
    fill: 'Fills inside lines. ALL LAYERS lets you color under lines on another layer.',
  };

  // ---------------------------------------------------------------- pointer input
  const ptrs = new Map();
  let gest = null, act = null, pend = null, penMode = false, spaceDown = false, actT = 0;
  const busyAct = () => !!act;
  function ptOf(e) {
    const r = view.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, b = toBoard(sx, sy);
    return { sx, sy, x: b[0], y: b[1], pr: e.pointerType === 'pen' ? (e.pressure || 0.5) : 1, type: e.pointerType };
  }
  view.addEventListener('contextmenu', (e) => e.preventDefault());
  view.addEventListener('pointerdown', (e) => {
    if (closePanels()) { e.preventDefault(); return; }
    if (playing) stopPlay();
    try { view.setPointerCapture(e.pointerId); } catch (er) {}
    const p = ptOf(e);
    ptrs.set(e.pointerId, { sx: p.sx, sy: p.sy, x0: p.sx, y0: p.sy, t0: performance.now(), type: e.pointerType });
    if (e.pointerType === 'pen') penMode = true;
    if (e.pointerType === 'mouse' && (e.button === 1 || spaceDown)) { startPan(e.pointerId); return; }
    if (e.pointerType === 'mouse' && e.button === 2) { pickColor(p); return; }
    const touches = [...ptrs.values()].filter((q) => q.type === 'touch').length;
    if (e.pointerType === 'touch' && touches >= 2) {
      // a second finger: it's a pinch / turn / pan (a stroke just started is taken back)
      if (pend) { clearTimeout(pend.timer); pend = null; }
      if (act) { if (performance.now() - actT < 300 && act.cancel) act.cancel(); else act.up(); act = null; lazyVis = null; }
      startGesture();
      return;
    }
    if (gest) return;
    if (e.pointerType === 'touch' && penMode) { startPan(e.pointerId); return; }  // with a pen, fingers only move the board
    if (e.pointerType === 'touch') {
      pend = { id: e.pointerId, pts: [p], timer: setTimeout(firePend, 90) };
      return;
    }
    beginAct(p);
  });
  function firePend() {
    if (!pend) return;
    const pts = pend.pts; pend = null;
    beginAct(pts[0]);
    for (let i = 1; i < pts.length; i++) if (act) act.move(pts[i]);
  }
  function beginAct(p) {
    hover = p;
    const L = layer();
    if (S.guides.persp && S.guides.edit) { act = vpDrag(p); if (act) return; }
    const t = tool();
    if (t !== 'pick' && t !== 'ppick' && t !== 'camera') {
      if (!L.visible) { toast('THIS LAYER IS HIDDEN -- TAP 👁 IN LAYERS'); return; }
      if (L.locked) { toast('THIS LAYER IS LOCKED 🔒'); return; }
    }
    const fn = ACTIONS[t];
    if (fn) { act = fn(p, L); actT = performance.now(); }
  }
  view.addEventListener('pointermove', (e) => {
    const q = ptrs.get(e.pointerId);
    if (q) { q.sx = ptOf(e).sx; q.sy = ptOf(e).sy; }
    if (gest) { moveGesture(); return; }
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    const list = evs && evs.length ? evs : [e];
    if (pend && pend.id === e.pointerId) {
      for (const ev of list) pend.pts.push(ptOf(ev));
      const a = pend.pts[0], b = pend.pts[pend.pts.length - 1];
      if (Math.hypot(b.sx - a.sx, b.sy - a.sy) > 12) { clearTimeout(pend.timer); firePend(); }
      return;
    }
    if (act) { for (const ev of list) act.move(ptOf(ev)); hover = ptOf(e); dirty(); return; }
    if (e.pointerType !== 'touch') { hover = ptOf(e); dirty(); }
  });
  function endPtr(e) {
    const q = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    if (gest) {
      if (q) gest.moved = gest.moved || Math.hypot(q.sx - q.x0, q.sy - q.y0) > 14;
      if (ptrs.size === 0) endGesture();
      return;
    }
    if (pend && pend.id === e.pointerId) { clearTimeout(pend.timer); firePend(); }
    if (act) { act.up(ptOf(e)); act = null; lazyVis = null; dirty(); }
    if (e.pointerType === 'touch') hover = null;
  }
  view.addEventListener('pointerup', endPtr);
  view.addEventListener('pointercancel', endPtr);
  view.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !act) { hover = null; dirty(); } });

  // two fingers: pinch to zoom, twist to turn, move to slide; a quick two-finger tap = undo, three = redo
  function startGesture() {
    const P = [...ptrs.values()].slice(0, 2);
    const m = [(P[0].sx + P[1].sx) / 2, (P[0].sy + P[1].sy) / 2];
    gest = { two: true, n: ptrs.size, t0: performance.now(), moved: false, q: toBoard(m[0], m[1]), d0: Math.hypot(P[1].sx - P[0].sx, P[1].sy - P[0].sy) || 1,
      a0: Math.atan2(P[1].sy - P[0].sy, P[1].sx - P[0].sx), z0: V.z, r0: V.rot };
  }
  function startPan(id) { const q = ptrs.get(id); gest = { pan: true, id, q: toBoard(q.sx, q.sy), t0: performance.now(), moved: true }; }
  function moveGesture() {
    gest.n = Math.max(gest.n || 1, ptrs.size);
    if (gest.pan) {
      const q = ptrs.get(gest.id); if (!q) return;
      const p = toScreen(gest.q[0], gest.q[1]); V.cx += q.sx - p[0]; V.cy += q.sy - p[1]; V.user = true; dirty(); return;
    }
    const P = [...ptrs.values()].slice(0, 2);
    if (P.length < 2) return;
    const m = [(P[0].sx + P[1].sx) / 2, (P[0].sy + P[1].sy) / 2];
    const d = Math.hypot(P[1].sx - P[0].sx, P[1].sy - P[0].sy), a = Math.atan2(P[1].sy - P[0].sy, P[1].sx - P[0].sx);
    if (Math.abs(d - gest.d0) > 12 || Math.abs(a - gest.a0) > 0.08) gest.moved = true;
    V.z = clamp(gest.z0 * d / gest.d0, 0.05, 40);
    let r = gest.r0 + (a - gest.a0) * V.flip;
    // turning snaps to straight (and to quarter turns) when close
    const q4 = Math.round(r / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(r - q4) < 0.07) r = q4;
    V.rot = r; V.user = true;
    const p = toScreen(gest.q[0], gest.q[1]); V.cx += m[0] - p[0]; V.cy += m[1] - p[1];
    dirty(); refreshView();
  }
  function endGesture() {
    const g = gest; gest = null;
    if (g.two && !g.moved && performance.now() - g.t0 < 350) { if (g.n >= 3) { redo(); toast('REDO'); } else { undo(); toast('UNDO'); } }
    dirty();
  }
  view.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = view.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (e.shiftKey) { turnView(e.deltaY > 0 ? 0.05 : -0.05); return; }
    if (e.ctrlKey || !e.deltaX) zoomAt(sx, sy, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    else { V.cx -= e.deltaX; V.cy -= e.deltaY; V.user = true; dirty(); }
  }, { passive: false });

  // ---------------------------------------------------------------- the stroke helper: lazy drag, steadiness, perspective snapping
  function stroker(p0, onPoint) {
    const R = S.lazy / V.z, k = clamp(S.steady, 0, 0.92);
    let bx = p0.x, by = p0.y, mx = bx, my = by, pr = p0.pr, snap = null;
    onPoint(bx, by, pr);
    const snapDirs = () => {
      const o = [];
      for (const v of vps()) o.push({ vp: v });
      if (S.guides.persp === 1) o.push({ d: [1, 0] }, { d: [0, 1] });
      if (S.guides.persp === 2) o.push({ d: [0, 1] });
      return o;
    };
    return {
      move(p) {
        let x = p.x, y = p.y; pr = p.pr;
        if (S.guides.persp && S.guides.snap) {
          if (!snap && Math.hypot(p.sx - p0.sx, p.sy - p0.sy) > 14) {
            const dx = x - p0.x, dy = y - p0.y, a = Math.atan2(dy, dx);
            let best = 9;
            for (const o of snapDirs()) {
              const d = o.d || [o.vp[0] - p0.x, o.vp[1] - p0.y], b = Math.atan2(d[1], d[0]);
              let diff = Math.abs(((a - b) % Math.PI + Math.PI * 1.5) % Math.PI - Math.PI / 2);
              if (diff < best) { best = diff; const l = Math.hypot(d[0], d[1]) || 1; snap = [d[0] / l, d[1] / l]; }
            }
          }
          if (snap) { const t = (x - p0.x) * snap[0] + (y - p0.y) * snap[1]; x = p0.x + snap[0] * t; y = p0.y + snap[1] * t; }
        }
        if (R > 0) {
          const dx = x - bx, dy = y - by, d = Math.hypot(dx, dy);
          lazyVis = { bx, by, px: x, py: y };
          if (d <= R) return;
          bx += dx * (d - R) / d; by += dy * (d - R) / d;
          lazyVis = { bx, by, px: x, py: y };
        } else { bx = x; by = y; }
        mx += (bx - mx) * (1 - k); my += (by - my) * (1 - k);
        onPoint(mx, my, pr);
      },
      end() { if (k > 0 && Math.hypot(bx - mx, by - my) > 0.5) onPoint(bx, by, pr); lazyVis = null; },
    };
  }

  // the drawing under frame f, made if there's none yet; returns { cel, sb } (sb = structure before, when made)
  function ensureCel(L) {
    let c = A.celAt(L, cur.f), sb = null;
    if (!c) { sb = snapStruct(); c = A.addCel(doc, L, cur.f); growLen(); tlDirty = true; }
    return { cel: c, sb };
  }
  function rasterAction(p, L, target, mat, bt, liveExtra) {
    const pre = preCopy(target);
    const st = A.beginStroke(target, mat, bt, S.col, sizeOf(bt), alphaOf(bt), { pressure: p.type === 'pen' && S.pressure });
    if (st.scr) live = Object.assign({ cv: st.scr, op: st.op, a: st.a }, liveExtra);
    const sk = stroker(p, (x, y, pr) => { A.moveStroke(st, x, y, pr); dirty(); });
    if (bt !== 'eraser' && bt !== 'smudge') pushRecent();
    return {
      move: (q) => sk.move(q),
      up: () => {
        sk.end();
        const box = A.endStroke(st); live = null;
        if (box) pushRaster(target, pre, box, liveExtra.sb);
        else if (liveExtra.sb) restoreStruct(liveExtra.sb);
        if (liveExtra.piece) liveExtra.piece.box = null;
        changed();
      },
      cancel: () => {
        live = null;
        const x = target.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(pre, 0, 0); x.globalCompositeOperation = 'source-over';
        if (liveExtra.sb) restoreStruct(liveExtra.sb);
        changed(true);
      },
    };
  }
  function pushRecent() { if (S.recent[0] !== S.col) { S.recent = [S.col].concat(S.recent.filter((x) => x !== S.col)).slice(0, 8); saveSettings(); } }
  function paintStroke(p, L) {
    const { cel, sb } = ensureCel(L);
    const mat = M.inv(A.layerTF(doc, L, cur.f));
    return rasterAction(p, L, cel.cv, mat, tool(), { L, cel, sb });
  }
  function pickColor(p) {
    const c = mk(1, 1), x = c.getContext('2d');
    x.translate(-Math.floor(p.x), -Math.floor(p.y));
    x.fillStyle = doc.paper === 'none' ? '#ffffff' : doc.paper; x.fillRect(0, 0, doc.w, doc.h);
    A.drawFrame(x, doc, cur.f, { noPaper: true });
    const d = x.getImageData(0, 0, 1, 1).data;
    useColor(A.rgbHex([d[0], d[1], d[2]]));
    toast('<span style="display:inline-block;width:1em;height:1em;border-radius:50%;vertical-align:middle;background:' + S.col + '"></span> GOT IT', 900);
  }
  function compositeRef() {
    const c = mk(doc.w, doc.h);
    A.drawFrame(c.getContext('2d'), doc, cur.f, { noPaper: true });
    return c;
  }
  const isId = (m) => Math.abs(m[0] - 1) < 1e-6 && Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 && Math.abs(m[3] - 1) < 1e-6 && Math.abs(m[4]) < 1e-3 && Math.abs(m[5]) < 1e-3;

  // pixel layers: board point -> cell
  function toCell(L, x, y) {
    const q = M.ap(M.inv(A.layerTF(doc, L, cur.f)), x, y);
    return [Math.floor(q[0] * L.pw / doc.w), Math.floor(q[1] * L.ph / doc.h)];
  }
  function pixPlot(L, cv, cx, cy, erase) {
    const n = Math.round(sizeOf('pen')), x = cv.getContext('2d'), o = n >> 1;
    const put = (X, Y) => { if (erase) x.clearRect(X - o, Y - o, n, n); else { x.fillStyle = S.col; x.fillRect(X - o, Y - o, n, n); } };
    put(cx, cy);
    if (S.mirror) put(L.pw - 1 - cx, cy);
  }
  function pixLine(L, cv, a, b, erase) {
    let [x0, y0] = a; const [x1, y1] = b;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, n = 0;
    while (n++ < 4000) {
      pixPlot(L, cv, x0, y0, erase);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function pixAction(p, L, mode) {
    const { cel, sb } = ensureCel(L), cv = cel.cv, pre = preCopy(cv);
    const full = { x: 0, y: 0, w: cv.width, h: cv.height };
    let last = toCell(L, p.x, p.y);
    const start = last;
    if (mode !== 'line') pixLine(L, cv, last, last, mode === 'erase');
    if (mode !== 'erase') pushRecent();
    dirty();
    return {
      move: (q) => {
        const c = toCell(L, q.x, q.y);
        if (mode === 'line') {
          const x = cv.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(pre, 0, 0); x.globalCompositeOperation = 'source-over';
          pixLine(L, cv, start, c, false);
        } else if (c[0] !== last[0] || c[1] !== last[1]) pixLine(L, cv, last, c, mode === 'erase');
        last = c; dirty();
      },
      up: () => { pushRaster(cv, pre, full, sb); changed(); },
      cancel: () => { const x = cv.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(pre, 0, 0); x.globalCompositeOperation = 'source-over'; if (sb) restoreStruct(sb); changed(true); },
    };
  }
  function fillAction(p, L) {
    const { cel, sb } = ensureCel(L), cv = cel.cv, pre = preCopy(cv);
    let box;
    if (L.kind === 'pixel') {
      const c = toCell(L, p.x, p.y);
      box = A.floodFill(cv, c[0], c[1], S.col, { tol: 0, grow: 0 });
    } else {
      const m = A.layerTF(doc, L, cur.f), q = M.ap(M.inv(m), p.x, p.y);
      const ref = S.fillAll && isId(m) ? compositeRef() : null;
      box = A.floodFill(cv, q[0], q[1], S.col, { ref, tol: 40, grow: 2 });
    }
    if (box) { pushRaster(cv, pre, box, sb); pushRecent(); } else if (sb) restoreStruct(sb);
    changed();
    return null;
  }

  // ---------------------------------------------------------------- vector tools
  function localPt(L, p) { return M.ap(M.inv(A.layerTF(doc, L, cur.f)), p.x, p.y); }
  function layerScale(L) { const m = A.layerTF(doc, L, cur.f); return Math.hypot(m[0], m[1]) || 1; }
  function vecDraw(p, L, kind) {
    const b = structBegin();
    const { cel } = ensureCel(L);
    const w = sizeOf(tool()), col = S.col;
    const q0 = localPt(L, p);
    let shape = { pts: [q0[0], q0[1], 1], w, col, fill: null, closed: false };
    live = { L, shape };
    const pen = p.type === 'pen' && S.pressure;
    if (kind === 'free') {
      // feed a stroker so lazy drag / steady work for vector lines too
      shape.pts = [];
      const st2 = stroker(p, (x, y, pr) => { const q = localPt(L, { x, y }); shape.pts.push(q[0], q[1], pen ? 0.25 + 0.9 * pr : 1); dirty(); });
      pushRecent();
      return {
        move: (q) => st2.move(q),
        up: () => {
          st2.end();
          let pts = A.simplify(shape.pts, 0.6 / (V.z * layerScale(L)) + 0.4);
          const n = pts.length / 3;
          // ends close together: a closed shape (so FILL can fill it)
          if (n > 6) { const d = Math.hypot(pts[0] - pts[(n - 1) * 3], pts[1] - pts[(n - 1) * 3 + 1]) * V.z * layerScale(L); if (d < 14) { pts = pts.slice(0, (n - 1) * 3); shape.closed = true; } }
          shape.pts = pts; live = null;
          cel.shapes.push(shape); structEnd(b); changed();
        },
        cancel: () => { live = null; restoreStruct(b); changed(true); },
      };
    }
    pushRecent();
    return {
      move: (q) => {
        const a = q0, c = localPt(L, q);
        if (kind === 'line') shape.pts = [a[0], a[1], 1, c[0], c[1], 1];
        else if (kind === 'rect') { shape.pts = [a[0], a[1], 1, c[0], a[1], 1, c[0], c[1], 1, a[0], c[1], 1]; shape.closed = true; shape.sharp = true; }
        else {
          const cx = (a[0] + c[0]) / 2, cy = (a[1] + c[1]) / 2, rx = Math.abs(c[0] - a[0]) / 2, ry = Math.abs(c[1] - a[1]) / 2, pts = [];
          for (let i = 0; i < 32; i++) { const t = i / 32 * TAU; pts.push(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry, 1); }
          shape.pts = pts; shape.closed = true;
        }
        dirty();
      },
      up: () => { live = null; if (shape.pts.length >= 6) { cel.shapes.push(shape); structEnd(b); } else restoreStruct(b); changed(); },
      cancel: () => { live = null; restoreStruct(b); changed(true); },
    };
  }
  function hitShape(L, p) {
    const c = A.celAt(L, cur.f); if (!c || !c.shapes) return null;
    const q = localPt(L, p), tol = 10 / (V.z * layerScale(L));
    for (let i = c.shapes.length - 1; i >= 0; i--) if (A.shapeHit(c.shapes[i], q[0], q[1], tol)) return { cel: c, i };
    return null;
  }
  function vecSelect(p, L) {
    const H = sel && sel.L === L ? selHandles(L) : null;
    let mode = null;
    if (H) {
      const near = (b, r) => { const s = toScreen(b[0], b[1]); return Math.hypot(s[0] - p.sx, s[1] - p.sy) < r; };
      if (near(H.rot, 22)) mode = 'rot';
      else for (let i = 0; i < 4; i++) if (near(H.pts[i], 20)) mode = 'size';
      if (!mode && A.shapeHit(selShape(), ...localPt(L, p), 10 / V.z)) mode = 'move';
    }
    if (!mode) {
      const h = hitShape(L, p);
      if (!h) { sel = null; buildOpts(); dirty(); return null; }
      sel = Object.assign(h, { L }); mode = 'move'; buildOpts();
    }
    const s = selShape(), orig = s.pts.slice(), b0 = A.shapeBox(s), c0 = [b0.x + b0.w / 2, b0.y + b0.h / 2];
    const q0 = localPt(L, p), before = structBegin();
    let moved = false;
    return {
      move: (pp) => {
        const q = localPt(L, pp); moved = true;
        if (mode === 'move') { for (let i = 0; i < orig.length; i += 3) { s.pts[i] = orig[i] + q[0] - q0[0]; s.pts[i + 1] = orig[i + 1] + q[1] - q0[1]; } }
        else if (mode === 'size') {
          const k = Math.max(0.05, Math.hypot(q[0] - c0[0], q[1] - c0[1]) / (Math.hypot(q0[0] - c0[0], q0[1] - c0[1]) || 1));
          for (let i = 0; i < orig.length; i += 3) { s.pts[i] = c0[0] + (orig[i] - c0[0]) * k; s.pts[i + 1] = c0[1] + (orig[i + 1] - c0[1]) * k; }
        } else {
          const a = Math.atan2(q[1] - c0[1], q[0] - c0[0]) - Math.atan2(q0[1] - c0[1], q0[0] - c0[0]), co = Math.cos(a), si = Math.sin(a);
          for (let i = 0; i < orig.length; i += 3) { const dx = orig[i] - c0[0], dy = orig[i + 1] - c0[1]; s.pts[i] = c0[0] + dx * co - dy * si; s.pts[i + 1] = c0[1] + dx * si + dy * co; }
        }
        dirty();
      },
      up: () => { if (moved) { structEnd(before); changed(); } },
    };
  }
  function vecBend(p, L) {
    let s = selShape();
    if (!s || !A.shapeHit(s, ...localPt(L, p), 24 / V.z)) {
      const h = hitShape(L, p);
      if (h) { sel = Object.assign(h, { L }); s = selShape(); buildOpts(); }
    }
    if (!s) return null;
    const before = structBegin(), orig = s.pts.slice(), q0 = localPt(L, p), R = sizeOf('vpts') / layerScale(L);
    const wts = [];
    for (let i = 0; i < orig.length; i += 3) { const d = Math.hypot(orig[i] - q0[0], orig[i + 1] - q0[1]); wts.push(d < R ? Math.pow(1 - d / R, 2) * (3 - 2 * (1 - d / R)) / 1 : 0); }
    return {
      move: (pp) => {
        const q = localPt(L, pp), dx = q[0] - q0[0], dy = q[1] - q0[1];
        for (let i = 0, j = 0; i < orig.length; i += 3, j++) { s.pts[i] = orig[i] + dx * Math.min(1, wts[j]); s.pts[i + 1] = orig[i + 1] + dy * Math.min(1, wts[j]); }
        dirty();
      },
      up: () => { structEnd(before); changed(); },
    };
  }
  function vecFill(p, L) {
    const h = hitShape(L, p);
    if (!h) { toast('TAP A SHAPE TO FILL IT'); return null; }
    structUndo(() => { const s = h.cel.shapes[h.i]; s.fill = S.col; s.closed = true; });
    pushRecent(); changed(); return null;
  }
  function vecErase(p, L) {
    const before = structBegin(); let any = false;
    const hit = (q) => { const h = hitShape(L, q); if (h) { h.cel.shapes.splice(h.i, 1); any = true; sel = null; dirty(); } };
    hit(p);
    return { move: hit, up: () => { if (any) { structEnd(before); changed(); } } };
  }

  // ---------------------------------------------------------------- the move tool (layer transform keys)
  // a puppet turns and grows round its root pin (its body), so MOVE's handles sit on the character
  function puppetPivot(L) {
    if (L.kind !== 'puppet' || L.pivot || L.tf.r.length || L.tf.s.length) return;
    const root = L.rig.pieces.find((q) => !q.parent);
    if (root) L.pivot = [root.px, root.py];
  }
  function moveAction(p, L) {
    puppetPivot(L);
    let k = moveKnobs();
    const near = (s, r) => Math.hypot(s[0] - p.sx, s[1] - p.sy) < r;
    let mode = near(k.rot, em * 1.4) ? 'rot' : near(k.size, em * 1.4) ? 'size' : 'move';
    // tapping a different character picks it, then moves it
    if (mode === 'move' && !(L.kind === 'puppet' && A.pieceAt(doc, L, cur.f, p.x, p.y)) && otherPuppet(p, L)) return moveAction(p, layer());
    const before = structBegin(), f = cur.f;
    // moving on a frame past the end of the last drawing: hold that drawing up to here so you see it glide
    if (L.mode === 'frames' && L.kind !== 'puppet' && !A.celAt(L, f)) {
      const prev = L.cels.filter((c) => c.f + c.len <= f).pop();
      if (prev && !L.cels.some((c) => c.f > prev.f && c.f <= f)) { prev.len = f - prev.f + 1; growLen(); toast('YOUR DRAWING IS HELD TO HERE SO IT CAN GLIDE', 1800); }
    }
    const p0 = A.value2(L.tf.p, f, [0, 0]).slice(), r0 = A.value(L.tf.r, f, 0), s0 = A.value(L.tf.s, f, 1);
    const P = k.P, a0 = Math.atan2(p.y - P[1], p.x - P[0]), d0 = Math.hypot(p.x - P[0], p.y - P[1]) || 1;
    let moved = false;
    return {
      move: (q) => {
        moved = true;
        if (mode === 'move') A.setKey(L.tf.p, f, [p0[0] + q.x - p.x, p0[1] + q.y - p.y]);
        else if (mode === 'rot') {
          let a = Math.atan2(q.y - P[1], q.x - P[0]) - a0;
          A.setKey(L.tf.r, f, r0 + a);
          // carry the other tracks so a lone rotate key doesn't jump them
        } else A.setKey(L.tf.s, f, clamp(s0 * Math.hypot(q.x - P[0], q.y - P[1]) / d0, 0.05, 20));
        dirty();
      },
      up: () => { if (moved) { structEnd(before); changed(); if (!S.keyTold) { S.keyTold = 1; saveSettings(); toast('A KEY ◆ WAS SET ON THIS FRAME. GO TO ANOTHER FRAME AND MOVE IT AGAIN TO MAKE IT GLIDE!', 3200); } } },
    };
  }

  // ---------------------------------------------------------------- puppets
  function fixPiece() { const L = layer(); if (L.kind !== 'puppet') return; if (!piece || !L.rig.pieces.includes(piece)) piece = L.rig.pieces[L.rig.pieces.length - 1] || null; }
  function pupDraw(p, L) {
    fixPiece();
    let sb = null;
    if (!piece) { sb = snapStruct(); piece = A.newPiece(doc, L); buildOpts(); }
    const mats = A.poseMats(doc, L, cur.f);
    return rasterAction(p, L, piece.cv, M.inv(mats[piece.id]), S.pupBrush, { L, piece, sb });
  }
  function pinPos(L, p, mats) { return M.ap(p.parent ? mats[p.parent] : A.layerTF(doc, L, cur.f), p.px, p.py); }
  function pinAction(p, L) {
    const mats = A.poseMats(doc, L, cur.f, null, true);
    // grab a pin (the picked piece's first)
    let grab = null, bd = 22;
    const order = piece ? [piece].concat(L.rig.pieces.filter((x) => x !== piece)) : L.rig.pieces;
    for (const pc of order) { const q = pinPos(L, pc, mats), s = toScreen(q[0], q[1]), d = Math.hypot(s[0] - p.sx, s[1] - p.sy); if (d < bd) { bd = d; grab = pc; } }
    if (!grab) {
      const hit = A.pieceAt(doc, L, cur.f, p.x, p.y, mats);
      if (hit) { piece = hit; buildOpts(); dirty(); }
      else if (otherPuppet(p, L)) return pinAction(p, layer());
      return null;
    }
    piece = grab; buildOpts();
    const before = structBegin(), lm = M.inv(A.layerTF(doc, L, cur.f));
    return {
      move: (q) => { const r = M.ap(lm, q.x, q.y); grab.px = r[0]; grab.py = r[1]; dirty(); },
      up: (q) => {
        const hit = q && A.pieceAt(doc, L, cur.f, q.x, q.y, A.poseMats(doc, L, cur.f, null, true));
        let joined = null;
        if (hit && hit !== grab && !A.isAncestor(L, grab, hit) && grab.parent !== hit.id) { grab.parent = hit.id; joined = hit; }
        structEnd(before); changed();
        if (joined) toast(esc(grab.name) + ' JOINED TO ' + esc(joined.name) + ' 📌');
      },
    };
  }
  // a tap on a different character (another puppet layer) picks that character's layer
  function otherPuppet(p, L) {
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const o = doc.layers[i];
      if (o === L || o.kind !== 'puppet' || !o.visible || o.locked || !o.rig.pieces.length) continue;
      if (A.pieceAt(doc, o, cur.f, p.x, p.y)) { selectLayer(i); toast(esc(o.name), 700); return true; }
    }
    return false;
  }
  function poseAction(p, L) {
    const f = cur.f;
    let mats = A.poseMats(doc, L, f);
    const hit = A.pieceAt(doc, L, f, p.x, p.y, mats);
    if (!hit) return otherPuppet(p, L) ? poseAction(p, layer()) : null;
    piece = hit; buildOpts();
    const before = structBegin();
    if (!hit.parent) {
      // the root piece moves the whole puppet
      const p0 = A.value2(L.tf.p, f, [0, 0]).slice();
      return { move: (q) => { A.setKey(L.tf.p, f, [p0[0] + q.x - p.x, p0[1] + q.y - p.y]); dirty(); }, up: () => { structEnd(before); changed(); } };
    }
    const g = M.ap(M.inv(mats[hit.id]), p.x, p.y);       // the spot you grabbed, on the piece
    const chain = [];
    if (S.ik) { let c = hit; while (c && c.parent && chain.length < 3) { chain.push(c); c = A.pieceById(L, c.parent); } }
    else chain.push(hit);
    const pinW = (pc, m) => M.ap(pc.parent ? m[pc.parent] : A.layerTF(doc, L, f), pc.px, pc.py);
    const a0 = (() => { const q = pinW(hit, mats); return Math.atan2(p.y - q[1], p.x - q[0]); })();
    const r0 = A.value(hit.r, f, 0);
    return {
      move: (q) => {
        if (chain.length === 1) {
          const c = pinW(hit, mats), a = Math.atan2(q.y - c[1], q.x - c[0]);
          A.setKey(hit.r, f, r0 + norm(a - a0));
        } else {
          // reach for the finger: bend the joints from the hand up (CCD)
          for (let it = 0; it < 8; it++) {
            for (const j of chain) {
              mats = A.poseMats(doc, L, f);
              const P = pinW(j, mats), E = M.ap(mats[hit.id], g[0], g[1]);
              const d = norm(Math.atan2(q.y - P[1], q.x - P[0]) - Math.atan2(E[1] - P[1], E[0] - P[0]));
              A.setKey(j.r, f, A.value(j.r, f, 0) + d * 0.9);
            }
          }
        }
        dirty();
      },
      up: () => { structEnd(before); changed(); },
    };
  }
  const norm = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

  // ---------------------------------------------------------------- perspective points
  function vpDrag(p) {
    const P = vps();
    for (const v of P) {
      const s = toScreen(v[0], v[1]);
      if (Math.hypot(s[0] - p.sx, s[1] - p.sy) < 26) {
        return { move: (q) => { v[0] = q.x; v[1] = q.y; if (S.guides.persp >= 2) { /* keep both points on one horizon */ const o = P[0] === v ? P[1] : P[0] === P[1] ? null : P[0]; if (o && P.indexOf(v) < 2) o[1] = v[1]; } dirty(); }, up: () => saveSettings() };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- stop motion camera
  function startCamera() {
    const L = layer();
    if (camera && camera.L === L) return;
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('NO CAMERA HERE -- TRY 🖼️ PHOTOS TO ADD PICTURES', 3000); return; }
    const facing = S.facing || 'environment';
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }).then((stream) => {
      if (layer() !== L || tool() !== 'camera') { stream.getTracks().forEach((t) => t.stop()); return; }
      camEl.srcObject = stream; camEl.play().catch(() => {});
      camera = { video: camEl, stream, L, mirror: facing === 'user' };
      dirty();
    }).catch(() => toast('THE CAMERA DIDN\'T OPEN. YOU CAN STILL ADD PICTURES WITH 🖼️ PHOTOS', 3200));
  }
  function stopCamera() {
    if (!camera) return;
    camera.stream.getTracks().forEach((t) => t.stop());
    camEl.srcObject = null; camera = null; dirty();
  }
  // a new photo drawing: at the frame if it's empty, else straight after the drawing there (pushing the rest along)
  function insertCelAfter(L, data) {
    const c0 = A.celAt(L, cur.f);
    let f = cur.f;
    if (c0) {
      f = c0.f + c0.len;
      const st = L.step || 1;
      for (const c of L.cels) if (c.f >= f) c.f += st;
    }
    const c = A.addCel(doc, L, f, L.step, data);
    return c;
  }
  function snapPhoto() {
    const L = layer();
    if (!camera || camera.L !== L || !camEl.videoWidth) { toast('WAITING FOR THE CAMERA...'); return; }
    const cv = mk(doc.w, doc.h);
    A.coverDraw(cv.getContext('2d'), camEl, doc.w, doc.h, camera.mirror);
    let c;
    structUndo(() => { c = insertCelAfter(L, { cv }); growLen(); });
    cur.f = c.f + c.len;
    flash(); beep(880, 0.06);
    changed();
  }
  fileEl.addEventListener('change', () => {
    const files = [...fileEl.files]; fileEl.value = '';
    if (!files.length) return;
    const L = layer();
    if (L.kind !== 'photo') return;
    const sb = snapStruct();
    let n = 0;
    const next = () => {
      if (n >= files.length) { const a = snapStruct(); pushUndo({ undo: () => restoreStruct(sb), redo: () => restoreStruct(a), mem: 4000 }); changed(); busy(false); return; }
      const url = URL.createObjectURL(files[n++]), im = new Image();
      im.onload = () => {
        const cv = mk(doc.w, doc.h); A.coverDraw(cv.getContext('2d'), im, doc.w, doc.h); URL.revokeObjectURL(url);
        const c = insertCelAfter(L, { cv }); growLen(); cur.f = c.f; next();
      };
      im.onerror = () => { URL.revokeObjectURL(url); next(); };
      im.src = url;
    };
    busy(true); next();
  });

  const ACTIONS = {
    pencil: paintStroke, ink: paintStroke, marker: paintStroke, brush: paintStroke, air: paintStroke, water: paintStroke, smudge: paintStroke, eraser: paintStroke,
    fill: fillAction, pfill: fillAction,
    pick: (p) => { pickColor(p); if (S.prevTool && S.prevTool !== 'pick') setTool(S.prevTool); return null; },
    ppick: (p) => { pickColor(p); if (S.prevTool && S.prevTool !== 'ppick') setTool(S.prevTool); return null; },
    move: moveAction,
    pen: (p, L) => pixAction(p, L, 'pen'), perase: (p, L) => pixAction(p, L, 'erase'), pline: (p, L) => pixAction(p, L, 'line'),
    vpen: (p, L) => vecDraw(p, L, 'free'), vline: (p, L) => vecDraw(p, L, 'line'), vrect: (p, L) => vecDraw(p, L, 'rect'), vell: (p, L) => vecDraw(p, L, 'ell'),
    vsel: vecSelect, vpts: vecBend, vfill: vecFill, verase: vecErase,
    pdraw: pupDraw, pin: pinAction, pose: poseAction,
    camera: () => { snapPhoto(); return null; },
  };

  // ================================================================ frames
  function setFrame(f) {
    const max = Math.max(1, doc.len) - 1 + (tool() === 'camera' ? 1 : 0);
    cur.f = clamp(Math.round(f), 0, max);
    sel = null; dirty(); tlDirty = true; refreshTLBar();
    if (layer().kind === 'vector') buildOpts();
  }
  function stepFrame(d) {
    let f = cur.f + d;
    if (f < 0) f = doc.loop ? doc.len - 1 : 0;
    if (f >= doc.len) f = doc.loop ? 0 : doc.len - 1;
    setFrame(f);
  }
  function jumpDrawing(d) {
    // to the next / previous drawing on this layer
    const L = layer();
    if (!L.cels.length || L.mode === 'all') { stepFrame(d); return; }
    const lf = A.layerFrame(L, cur.f);
    const starts = L.cels.map((c) => c.f);
    let t = d > 0 ? starts.find((s) => s > lf) : [...starts].reverse().find((s) => s < (A.celAt(L, cur.f) || { f: lf }).f);
    if (t == null) t = d > 0 ? starts[0] : starts[starts.length - 1];
    setFrame(t + (cur.f - lf));
  }
  function frameAct(a) {
    const L = layer(), f = cur.f;
    if (L.locked && a !== 'key') { toast('THIS LAYER IS LOCKED 🔒'); return; }
    if (a === 'new') {
      if (L.kind === 'puppet') { toast('PUPPETS MOVE WITH POSES -- PICK A FRAME AND POSE!'); return; }
      if (L.mode === 'all') { toast('THIS LAYER SHOWS ONE DRAWING THE WHOLE SHOW -- CHANGE IT IN LAYERS'); return; }
      let to = f;
      structUndo(() => {
        const c = A.celAt(L, f);
        if (c && c.f === A.layerFrame(L, f)) {
          // a drawing starts here: the new one goes straight after it
          const at = c.f + c.len, st = L.step || 1;
          for (const o of L.cels) if (o.f >= at) o.f += st;
          for (const k of ['p', 'r', 's', 'o']) for (const q of L.tf[k]) if (q.f >= at) q.f += st;
          A.addCel(doc, L, at, st); to = f + (at - c.f);
        } else A.addCel(doc, L, f, L.step);
        growLen();
      });
      setFrame(to); changed(); toast('NEW DRAWING ✨', 700);
    } else if (a === 'copy') {
      const c = A.celAt(L, f);
      if (!c) { toast('NO DRAWING HERE TO COPY'); return; }
      if (L.mode === 'all') { toast('THIS LAYER SHOWS ONE DRAWING THE WHOLE SHOW'); return; }
      let to = f;
      structUndo(() => {
        const at = c.f + c.len;
        for (const o of L.cels) if (o.f >= at) o.f += c.len;
        A.addCel(doc, L, at, c.len, A.cloneCelData(doc, L, c)); to = f - (A.layerFrame(L, f) - c.f) + c.len;
        growLen();
      });
      setFrame(to); changed(); toast('COPIED -- NOW CHANGE IT A LITTLE', 900);
    } else if (a === 'hold+' || a === 'hold-') {
      const c = A.celAt(L, f);
      if (!c) { toast(L.kind === 'puppet' ? 'PUPPETS HOLD BY POSING THE SAME ON TWO FRAMES' : 'NO DRAWING HERE TO HOLD'); return; }
      if (L.mode === 'all') { toast('THIS LAYER IS ALREADY HELD FOR THE WHOLE SHOW'); return; }
      structUndo(() => { A.hold(L, c, a === 'hold+' ? 1 : -1); growLen(); if (a === 'hold-') doc.len = Math.max(1, doc.len); });
      changed(); toast('HELD FOR ' + c.len + (c.len === 1 ? ' FRAME' : ' FRAMES'), 700);
    } else if (a === 'del') {
      const c = A.celAt(L, f);
      if (L.kind === 'puppet' || !c) {
        // delete keys on this frame instead
        const had = hasKeysAt(L, f);
        if (!had) { toast('NOTHING TO DELETE HERE'); return; }
        structUndo(() => delKeysAt(L, f)); changed(); toast('KEYS ON THIS FRAME DELETED'); return;
      }
      structUndo(() => A.removeCel(L, c, L.mode !== 'all'));
      changed(); toast('DRAWING DELETED (UNDO BRINGS IT BACK)', 1200);
    } else if (a === 'key') {
      structUndo(() => keyAll(L, f));
      changed(); toast('KEY ◆ SET ON FRAME ' + (f + 1), 800);
    } else if (a === 'morph') {
      const c = A.celAt(L, f);
      if (L.kind !== 'vector' || !c) return;
      structUndo(() => { c.morph = c.morph ? null : (D_EASE()); });
      changed(); buildTLBar(); toast(c.morph ? 'THIS DRAWING NOW MORPHS INTO THE NEXT ONE' : 'MORPH OFF', 1400);
    }
  }
  const D_EASE = () => A.defaultEase;
  function keyAll(L, f) {
    A.setKey(L.tf.p, f, A.value2(L.tf.p, f, [0, 0]).slice());
    A.setKey(L.tf.r, f, A.value(L.tf.r, f, 0));
    A.setKey(L.tf.s, f, A.value(L.tf.s, f, 1));
    if (L.rig) for (const p of L.rig.pieces) A.setKey(p.r, f, A.value(p.r, f, 0));
  }
  function tracksOf(L) {
    const t = [L.tf.p, L.tf.r, L.tf.s, L.tf.o];
    if (L.rig) for (const p of L.rig.pieces) t.push(p.r, p.s);
    return t;
  }
  function hasKeysAt(L, f) { return tracksOf(L).some((tr) => A.keyIndex(tr, f) >= 0); }
  function delKeysAt(L, f) { for (const tr of tracksOf(L)) { const i = A.keyIndex(tr, f); if (i >= 0) tr.splice(i, 1); } }
  function keyFrames(L) { const s = new Set(); for (const tr of tracksOf(L)) for (const k of tr) s.add(k.f); return [...s].sort((a, b) => a - b); }

  // ---------------------------------------------------------------- playback
  function togglePlay() { if (playing) stopPlay(); else startPlay(); }
  function startPlay() { if (act) return; playing = true; playT = performance.now(); playAcc = 0; if (cur.f >= doc.len - 1 && !doc.loop) cur.f = 0; refreshTLBar(); dirty(); }
  function stopPlay() { playing = false; refreshTLBar(); dirty(); }
  function playTick(now) {
    if (!playing) return;
    playAcc += (now - playT) / 1000; playT = now;
    const dt = 1 / doc.fps;
    let n = 0;
    while (playAcc >= dt && n++ < 10) {
      playAcc -= dt; cur.f++;
      if (cur.f >= doc.len) { if (doc.loop) cur.f = 0; else { cur.f = doc.len - 1; stopPlay(); break; } }
      needDraw = true; tlDirty = true;
    }
    if (n) refreshFrameNum();
  }

  // ================================================================ UI: rails
  function rb(a, icon, label, cls, v) { return '<button class="rb ' + (cls || '') + '" data-a="' + a + '"' + (v != null ? ' data-v="' + v + '"' : '') + '><i>' + icon + '</i><b>' + label + '</b></button>'; }
  function buildRails() {
    const L = layer();
    let h = rb('undo', '↶', 'UNDO', U.s.length ? '' : 'off') + rb('redo', '↷', 'REDO', U.r.length ? '' : 'off');
    for (const t of TOOLS[L.kind]) h += rb('tool', TI[t][0], TI[t][1], t === tool() ? 'on' : '', t);
    if (L.kind === 'photo') h += rb('tool', '🖼️', 'PHOTOS', '', 'import');
    lrail.innerHTML = h;
    refreshRails();
  }
  function refreshUndo() {
    const u = lrail.querySelector('[data-a=undo]'), r = lrail.querySelector('[data-a=redo]');
    if (u) u.classList.toggle('off', !U.s.length);
    if (r) r.classList.toggle('off', !U.r.length);
  }
  function refreshRails() {
    const L = layer(), dotS = clamp(size() * V.z, 3, em * 1.4);
    rrail.innerHTML =
      '<button class="rb" data-a="panel" data-v="pFile"><i>📁</i><b>FILE</b></button>' +
      '<button class="rb" data-a="panel" data-v="pColor"><span class="sw" style="background:' + S.col + '"></span><b>COLOR</b></button>' +
      '<button class="rb" data-a="panel" data-v="pBrush"><span class="dot" style="width:' + dotS + 'px;height:' + dotS + 'px;background:' + S.col + '"></span><b>SIZE</b></button>' +
      '<button class="rb" data-a="panel" data-v="pLayers"><i>' + KIND[L.kind][0] + '</i><b>LAYERS</b></button>' +
      '<button class="rb ' + (S.ghost.on ? 'lit' : '') + '" data-a="panel" data-v="pGhost"><i>👻</i><b>GHOSTS</b></button>' +
      '<button class="rb ' + (anyGuide() ? 'lit' : '') + '" data-a="panel" data-v="pGuides"><i>📐</i><b>GUIDES</b></button>' +
      '<button class="rb" data-a="panel" data-v="pView"><i>🔍</i><b id="zoomlbl">' + Math.round(V.z * 100) + '%</b></button>';
  }
  const anyGuide = () => { const g = S.guides; return g.thirds || g.golden || g.spiral || g.center || g.safe || g.grid || g.persp > 0; };
  function refreshView() { const z = $('#zoomlbl'); if (z) z.textContent = Math.round(V.z * 100) + '%'; if (openPanelId === 'pView') buildView(); }

  // ---------------------------------------------------------------- the options bar (what the tool needs)
  function chip(a, label, cls, v) { return '<button class="chip ' + (cls || '') + '" data-a="' + a + '"' + (v != null ? ' data-v="' + esc(v) + '"' : '') + '>' + label + '</button>'; }
  function buildOpts() {
    const L = layer(), t = tool();
    let h = '';
    if (L.kind === 'puppet') {
      fixPiece();
      if (t === 'pdraw') for (const b of ['pencil', 'ink', 'brush', 'marker', 'eraser']) h += chip('pupb', A.BRUSHES[b].icon, S.pupBrush === b ? 'on' : '', b);
      if (piece && (t === 'pdraw' || t === 'pin')) h += chip('pnext', '◀', '', -1) + '<span class="chip on">' + esc(piece.name) + '</span>' + chip('pnext', '▶', '', 1);
      h += chip('addpiece', '+ PIECE', 'gold');
      if (pupPick) { h = Object.keys(FRIENDS).map((k) => chip('readypup', FRIENDS[k].icon + ' ' + FRIENDS[k].name, 'gold', k)).join('') + chip('pupcancel', '✕'); optsEl.innerHTML = h; return; }
      h += chip('pupmenu', '🤸 READY PUPPETS', 'gold');
      if (piece) {
        if (t === 'pin' && piece.parent) h += chip('unjoin', 'UNJOIN');
        if (t === 'pdraw' || t === 'pin') h += chip('pz', '▲', '', 1) + chip('pz', '▼', '', -1);
      }
      if (t === 'pose') h += chip('ik', S.ik ? 'REACH: ON' : 'REACH: OFF', S.ik ? 'on' : '');
      if (L.rig.pieces.length) h += chip('delpup', '🗑 REMOVE ' + esc(L.name));
    } else if (L.kind === 'vector' && (t === 'vsel' || t === 'vpts') && selShape()) {
      h += chip('vs', 'LINE COLOR', '', 'col') + chip('vs', 'FILL COLOR', '', 'fill') + chip('vs', 'NO FILL', '', 'nofill') + chip('vs', 'THICKER', '', 'thick') + chip('vs', 'THINNER', '', 'thin') +
        chip('vs', '⧉ COPY', '', 'dup') + chip('vs', 'TO FRONT', '', 'front') + chip('vs', 'TO BACK', '', 'back') + chip('vs', '🗑', '', 'del');
    } else if (L.kind === 'photo' && t === 'camera') {
      h += chip('snap', '📸 SNAP', 'big') + chip('flipcam', '🔄 CAMERA') + chip('tool', '🖼️ PHOTOS', '', 'import');
    } else if (L.kind === 'pixel') {
      h += '<span class="chip">GRID ' + L.pw + ' × ' + L.ph + '</span>' + chip('pixsize', '−', '', -1) + chip('pixsize', '+', '', 1) + chip('mirror', 'MIRROR', S.mirror ? 'on' : '');
    } else if (t === 'fill') {
      h += chip('fillall', S.fillAll ? 'FILL USES: ALL LAYERS' : 'FILL USES: THIS LAYER', S.fillAll ? 'on' : '');
    } else if (t === 'move') {
      h += chip('resetmove', 'RESET MOVES') + '<span class="chip">SEE-THROUGH <input type="range" min="0" max="100" data-s="kopac" value="' + Math.round(A.value(L.tf.o, cur.f, 1) * 100) + '" style="width:6em"></span>';
    }
    optsEl.innerHTML = h;
  }

  // ================================================================ UI: timeline
  const TL = { cw: 24, rowH: 30, headH: 18, nameW: 100, sx: 0, sy: 0, h: 100 };
  function layoutTL() {
    TL.cw = Math.round(em * 1.55); TL.rowH = Math.round(em * 1.85); TL.headH = Math.round(em * 1.15); TL.nameW = Math.round(em * 6.4);
    const rows = Math.min(doc ? doc.layers.length : 2, SH > 520 ? 4 : 3);
    TL.h = TL.headH + TL.rowH * rows + 4;
    tlc.style.height = TL.h + 'px';
    tlc.width = Math.round(SW * dpr); tlc.height = Math.round(TL.h * dpr);
    tl.classList.toggle('shut', !S.tlOpen);
    railBottoms();
    tlDirty = true;
  }
  // the rails stop just above the timeline (whatever height its bar wraps to)
  function railBottoms() {
    const th = tl.getBoundingClientRect().height || 0;
    lrail.style.bottom = (th + em * 0.4) + 'px';
    rrail.style.bottom = (th + em * 0.4) + 'px';
  }
  if (window.ResizeObserver) new ResizeObserver(() => { railBottoms(); dirty(); }).observe(tl);
  function rowLayer(r) { return doc.layers.length - 1 - r; }
  function drawTL() {
    tlDirty = false;
    if (!S.tlOpen) return;
    const c = tctx, W = SW, H = TL.h, cw = TL.cw, rh = TL.rowH, hh = TL.headH, nw = TL.nameW;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const nFr = doc.len + (tool() === 'camera' ? 1 : 0);
    const maxSx = Math.max(0, nFr * cw - (W - nw) + cw * 2);
    TL.sx = clamp(TL.sx, 0, maxSx);
    const fx = (f) => nw + f * cw - TL.sx;
    // frame columns
    c.font = '800 ' + Math.round(em * 0.62) + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const f0 = Math.max(0, Math.floor(TL.sx / cw)), f1 = Math.min(nFr, Math.ceil((TL.sx + W - nw) / cw) + 1);
    for (let f = f0; f < f1; f++) {
      const x = fx(f);
      c.fillStyle = f % 2 ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.06)';
      if (Math.floor(f / doc.fps) % 2) c.fillStyle = f % 2 ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.08)';
      c.fillRect(x, hh, cw, H - hh);
      if (f === cur.f) { c.fillStyle = 'rgba(167,139,250,.35)'; c.fillRect(x, 0, cw, H); }
      const lab = f + 1;
      if (cw > em * 1.3 || lab % 5 === 0 || lab === 1) { c.fillStyle = f === cur.f ? '#fff' : (lab % doc.fps === 1 ? '#fcd34d' : 'rgba(255,255,255,.55)'); c.fillText(String(lab), x + cw / 2, hh / 2 + 1); }
    }
    if (tool() === 'camera') { const x = fx(doc.len); c.fillStyle = 'rgba(251,113,133,.25)'; c.fillRect(x, hh, cw, H - hh); c.fillStyle = '#fb7185'; c.fillText('📷', x + cw / 2, hh + rh / 2); }
    // rows
    const rows = doc.layers.length;
    for (let r = 0; r < rows; r++) {
      const li = rowLayer(r), L = doc.layers[li], y = hh + r * rh - TL.sy;
      if (y + rh < hh || y > H) continue;
      const on = li === cur.li, col = KCOL[L.kind];
      c.save(); c.beginPath(); c.rect(nw, Math.max(hh, y), W - nw, rh); c.clip();
      c.globalAlpha = L.visible ? 1 : 0.35;
      if (L.mode === 'all') {
        c.fillStyle = col; c.globalAlpha *= 0.55; roundRect(c, fx(0) + 1, y + 4, doc.len * cw - 2, rh - 8, 5); c.fill();
        c.globalAlpha = L.visible ? 1 : 0.35; c.fillStyle = '#1e1438'; c.textAlign = 'left';
        c.fillText(L.kind === 'puppet' ? '' : 'WHOLE SHOW', Math.max(fx(0), nw) + 8, y + rh / 2 + 1);
        c.textAlign = 'center';
      } else {
        const reps = L.mode === 'cycle' ? Math.ceil(doc.len / Math.max(1, L.cycle)) : 1;
        for (let k = 0; k < reps; k++) {
          const off = k * (L.mode === 'cycle' ? L.cycle : 0);
          for (const cel of L.cels) {
            if (L.mode === 'cycle' && cel.f >= L.cycle) continue;
            const x = fx(cel.f + off), w = Math.min(cel.len, L.mode === 'cycle' ? L.cycle - cel.f : cel.len) * cw;
            if (x > W || x + w < nw) continue;
            c.globalAlpha = (L.visible ? 1 : 0.35) * (k ? 0.4 : 1);
            c.fillStyle = col; roundRect(c, x + 1.5, y + 4, w - 3, rh - 8, 5); c.fill();
            c.fillStyle = 'rgba(30,20,56,.75)'; c.beginPath(); c.arc(x + cw / 2, y + rh / 2, Math.min(cw, rh) * 0.17, 0, TAU); c.fill();
            if (cel.len > 1) { c.strokeStyle = 'rgba(30,20,56,.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + cw / 2 + 5, y + rh / 2); c.lineTo(x + w - cw / 2, y + rh / 2); c.stroke(); }
            if (cel.morph) { c.fillStyle = '#1e1438'; c.fillText('➜', x + w - cw / 2, y + rh / 2 + 1); }
          }
        }
        if (L.mode === 'cycle') { const x = fx(L.cycle); c.strokeStyle = '#fcd34d'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y + 2); c.lineTo(x, y + rh - 2); c.stroke(); }
      }
      // keys
      c.globalAlpha = L.visible ? 1 : 0.35;
      for (const f of keyFrames(L)) {
        const x = fx(f) + cw / 2, yy = y + rh - 7, s = Math.min(cw, rh) * 0.2;
        c.beginPath(); c.moveTo(x, yy - s); c.lineTo(x + s, yy); c.lineTo(x, yy + s); c.lineTo(x - s, yy); c.closePath();
        c.fillStyle = f === cur.f ? '#fff' : '#fcd34d'; c.fill(); c.strokeStyle = '#3b1d06'; c.lineWidth = 1; c.stroke();
      }
      c.restore();
      // name
      c.fillStyle = on ? 'rgba(124,58,237,.75)' : 'rgba(40,30,72,.95)'; c.fillRect(0, y, nw, rh);
      c.fillStyle = col; c.fillRect(0, y, 4, rh);
      c.globalAlpha = L.visible ? 1 : 0.4;
      c.fillStyle = '#fff'; c.textAlign = 'left'; c.font = '800 ' + Math.round(em * 0.66) + 'px system-ui';
      c.fillText(KIND[L.kind][0] + ' ' + fitText(c, L.name, nw - em * 2.4), 9, y + rh / 2 + 1);
      c.globalAlpha = 1; c.textAlign = 'center';
      c.fillText(L.visible ? '👁' : '—', nw - em * 0.9, y + rh / 2 + 1);
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y + rh - 0.5); c.lineTo(W, y + rh - 0.5); c.stroke();
    }
    // playhead
    const px = fx(cur.f) + cw / 2;
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(px, hh); c.lineTo(px, H); c.stroke();
    c.fillStyle = 'rgba(28,20,52,1)'; c.fillRect(0, 0, nw, hh);
    c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '800 ' + Math.round(em * 0.55) + 'px system-ui'; c.textAlign = 'left';
    c.fillText(doc.fps + ' FRAMES = 1 SEC', 6, hh / 2 + 1);
  }
  function fitText(c, s, w) { if (c.measureText(s).width <= w) return s; while (s.length > 1 && c.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }
  function roundRect(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function keepPlayheadInView() {
    const x = cur.f * TL.cw - TL.sx, w = SW - TL.nameW;
    if (x < TL.cw) TL.sx = Math.max(0, cur.f * TL.cw - TL.cw * 2);
    else if (x > w - TL.cw * 2) TL.sx = cur.f * TL.cw - w + TL.cw * 3;
  }
  let tlDrag = null;
  tlc.addEventListener('pointerdown', (e) => {
    closePanels();
    if (playing) stopPlay();
    const r = tlc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    try { tlc.setPointerCapture(e.pointerId); } catch (er) {}
    const row = Math.floor((y - TL.headH + TL.sy) / TL.rowH), li = rowLayer(row);
    if (x < TL.nameW && y >= TL.headH && doc.layers[li]) {
      if (x > TL.nameW - em * 1.8) { structUndo(() => { doc.layers[li].visible = !doc.layers[li].visible; }); changed(); return; }
      selectLayer(li);
      tlDrag = { rows: true, y0: y, sy0: TL.sy };
      return;
    }
    if (y >= TL.headH && doc.layers[li] && li !== cur.li) selectLayer(li);
    tlDrag = { x0: x, sx0: TL.sx, scrub: true };
    setFrame(Math.floor((x - TL.nameW + TL.sx) / TL.cw));
  });
  tlc.addEventListener('pointermove', (e) => {
    if (!tlDrag) return;
    const r = tlc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (tlDrag.rows) { TL.sy = clamp(tlDrag.sy0 - (y - tlDrag.y0), 0, Math.max(0, doc.layers.length * TL.rowH - (TL.h - TL.headH - 4))); tlDirty = true; return; }
    // scrub; near the edges it scrolls
    if (x > SW - TL.cw) TL.sx += TL.cw * 0.5; else if (x < TL.nameW + TL.cw && TL.sx > 0) TL.sx -= TL.cw * 0.5;
    setFrame(Math.floor((x - TL.nameW + TL.sx) / TL.cw));
  });
  const tlUp = () => { tlDrag = null; };
  tlc.addEventListener('pointerup', tlUp); tlc.addEventListener('pointercancel', tlUp);
  tlc.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || doc.layers.length <= 3) TL.sx += e.deltaX || e.deltaY;
    else TL.sy = clamp(TL.sy + e.deltaY, 0, Math.max(0, doc.layers.length * TL.rowH - (TL.h - TL.headH - 4)));
    tlDirty = true;
  }, { passive: false });

  function tb(a, label, cls, v, title) { return '<button class="tb ' + (cls || '') + '" data-a="' + a + '"' + (v != null ? ' data-v="' + v + '"' : '') + (title ? ' title="' + title + '"' : '') + '>' + label + '</button>'; }
  function buildTLBar() {
    const L = layer(), c = A.celAt(L, cur.f);
    let h = tb('tlopen', S.tlOpen ? '▾' : '▴', '', null, 'show / hide the timeline');
    h += tb('fr', '<i>＋</i>DRAW', '', 'new', 'a new drawing on this frame') + tb('fr', '<i>⧉</i>COPY', '', 'copy') +
      tb('fr', 'HOLD <i>−</i>', '', 'hold-') + tb('fr', 'HOLD <i>＋</i>', '', 'hold+') + tb('fr', '<i>🗑</i>', '', 'del');
    h += tb('fr', '<i>◆</i>KEY', '', 'key') + tb('panel', '<i>〰</i>CURVE', '', 'pCurve');
    if (L.kind === 'vector') h += tb('fr', 'MORPH', c && c.morph ? 'on' : '', 'morph');
    h += '<span class="tbsp"></span>';
    h += tb('nav', '⏮', '', 'start') + tb('nav', '◀', '', 'prev') + tb('play', playing ? '⏸' : '▶', 'play') + tb('nav', '▶', '', 'next') + tb('nav', '⏭', '', 'end');
    h += '<span class="fnum" id="fnum"></span>';
    h += '<span class="tbsp"></span>';
    h += tb('fps', 'SPEED ' + doc.fps) + tb('len', '−', '', -1) + '<span class="fnum" id="flen" style="min-width:3.4em">' + doc.len + ' FR</span>' + tb('len', '＋', '', 1) +
      tb('loop', '🔁', doc.loop ? 'on' : '');
    tlbar.innerHTML = h;
    refreshFrameNum();
  }
  function refreshTLBar() {
    const p = tlbar.querySelector('[data-a=play]');
    if (p) p.textContent = playing ? '⏸' : '▶';
    const l = $('#flen'); if (l) l.textContent = doc.len + ' FR';
    const m = tlbar.querySelector('[data-v=morph]');
    if (m) { const c = A.celAt(layer(), cur.f); m.classList.toggle('on', !!(c && c.morph)); }
    refreshFrameNum();
  }
  function refreshFrameNum() {
    const n = $('#fnum'); if (n) n.textContent = (cur.f + 1) + ' / ' + doc.len;
    if (playing || tlDrag) keepPlayheadInView();
    tlDirty = true;
  }

  // ================================================================ UI: panels
  let openPanelId = null;
  function closePanels() {
    if (!openPanelId) return false;
    $('#' + openPanelId).classList.remove('open'); openPanelId = null;
    return true;
  }
  const BUILD = { pColor: buildColor, pBrush: buildBrush, pLayers: buildLayers, pGhost: buildGhost, pGuides: buildGuides, pView: buildView, pFile: buildFile, pCurve: buildCurve };
  function openPanel(id, anchor) {
    if (openPanelId === id) { closePanels(); return; }
    closePanels();
    const p = $('#' + id);
    BUILD[id]();
    p.classList.add('open'); openPanelId = id;
    // place it beside the right rail (or above the timeline for the curve)
    const sr = stage.getBoundingClientRect(), ar = anchor ? anchor.getBoundingClientRect() : null, rr = rrail.getBoundingClientRect();
    p.style.left = p.style.right = p.style.top = p.style.bottom = '';
    if (id === 'pCurve' && ar) {
      p.style.left = clamp(ar.left - sr.left - p.offsetWidth / 2, 6, SW - p.offsetWidth - 6) + 'px';
      p.style.bottom = (SH - (tl.getBoundingClientRect().top - sr.top) + 6) + 'px';
    } else {
      p.style.right = (sr.right - rr.left + 6) + 'px';
      const top = ar ? ar.top - sr.top : 6, ph = p.offsetHeight;
      p.style.top = clamp(top, 6, Math.max(6, SH - ph - 6)) + 'px';
    }
  }
  function slider(key, label, min, max, val, fmt, step) {
    return '<label class="slider"><span>' + label + '</span><input type="range" data-s="' + key + '" min="' + min + '" max="' + max + '" step="' + (step || 1) + '" value="' + val + '"><span id="sv_' + key + '">' + (fmt ? fmt(val) : val) + '</span></label>';
  }
  const pct = (v) => Math.round(v) + '%';

  // ---- colour
  const PAL = ['#1a1423', '#4b4f5c', '#8a8fa0', '#c8ccd6', '#ffffff', '#5b2a0b', '#92400e', '#d6a77a',
    '#7f1d1d', '#ef4444', '#fca5a5', '#c2410c', '#f97316', '#fdba74', '#ca8a04', '#facc15',
    '#fef08a', '#15803d', '#22c55e', '#86efac', '#0e7490', '#22d3ee', '#1e40af', '#3b82f6',
    '#93c5fd', '#6b21a8', '#a855f7', '#d8b4fe', '#be185d', '#f472b6', '#fbcfe8', '#f9d7b5'];
  let hsv = [0, 0, 0];
  function hexHSV(hx) {
    const c = A.hexRGB(hx).map((v) => v / 255), mx = Math.max(...c), mn = Math.min(...c), d = mx - mn;
    let h = 0;
    if (d) { if (mx === c[0]) h = ((c[1] - c[2]) / d + 6) % 6; else if (mx === c[1]) h = (c[2] - c[0]) / d + 2; else h = (c[0] - c[1]) / d + 4; }
    return [h / 6, mx ? d / mx : 0, mx];
  }
  function hsvHex(h, s, v) {
    const i = Math.floor(h * 6) % 6, f = h * 6 - Math.floor(h * 6), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    const c = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
    return A.rgbHex(c.map((x) => x * 255));
  }
  function buildColor() {
    hsv = hexHSV(S.col);
    const p = $('#pColor');
    p.innerHTML = '<h3>COLOR <button data-a="close">✕</button></h3><canvas id="sv"></canvas><canvas id="hue"></canvas>' +
      '<div class="swatches">' + PAL.map((c) => '<button data-a="col" data-v="' + c + '" class="' + (c === S.col ? 'on' : '') + '" style="background:' + c + '"></button>').join('') + '</div>' +
      (S.recent.length ? '<div class="lbl">LAST USED</div><div class="swatches">' + S.recent.map((c) => '<button data-a="col" data-v="' + c + '" style="background:' + c + '"></button>').join('') + '</div>' : '');
    requestAnimationFrame(drawPicker);
    bindPicker($('#sv'), (x, y) => { hsv[1] = x; hsv[2] = 1 - y; pickerSet(); });
    bindPicker($('#hue'), (x) => { hsv[0] = Math.min(0.999, x); pickerSet(); });
  }
  function pickerSet() { S.col = hsvHex(hsv[0], hsv[1], hsv[2]); saveSettings(); drawPicker(); refreshRails(); }
  function bindPicker(cv, fn) {
    let on = false;
    const go = (e) => { const r = cv.getBoundingClientRect(); fn(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)); };
    cv.addEventListener('pointerdown', (e) => { on = true; try { cv.setPointerCapture(e.pointerId); } catch (er) {} go(e); });
    cv.addEventListener('pointermove', (e) => { if (on) go(e); });
    cv.addEventListener('pointerup', () => { on = false; pushRecent(); });
  }
  function drawPicker() {
    const sv = $('#sv'), hu = $('#hue'); if (!sv) return;
    for (const c of [sv, hu]) { const r = c.getBoundingClientRect(); c.width = Math.max(10, r.width * dpr | 0); c.height = Math.max(10, r.height * dpr | 0); }
    let x = sv.getContext('2d'), w = sv.width, h = sv.height;
    x.fillStyle = hsvHex(hsv[0], 1, 1); x.fillRect(0, 0, w, h);
    let g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.lineWidth = 3 * dpr; x.strokeStyle = hsv[2] > 0.6 ? '#000' : '#fff';
    x.beginPath(); x.arc(hsv[1] * w, (1 - hsv[2]) * h, 7 * dpr, 0, TAU); x.stroke();
    x = hu.getContext('2d'); w = hu.width; h = hu.height;
    g = x.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, hsvHex((i / 6) % 1, 1, 1));
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.lineWidth = 3 * dpr; x.strokeStyle = '#fff'; x.strokeRect(hsv[0] * w - 3 * dpr, 1, 6 * dpr, h - 2);
  }

  // ---- brush (size, see-through, lazy drag, steadiness)
  function buildBrush() {
    const t = brushTool() || tool(), B = A.BRUSHES[t], rg = sizeRange(t), s = sizeOf(t);
    const toS = (v) => Math.round(100 * Math.log(v / rg[0]) / Math.log(rg[1] / rg[0]));
    let h = '<h3>' + (B ? B.icon + ' ' + B.name : TI[t] ? TI[t][0] + ' ' + TI[t][1] : 'BRUSH') + ' <button data-a="close">✕</button></h3>';
    h += slider('size', 'SIZE', 0, 100, toS(s), () => Math.round(s) + (t === 'pen' ? ' px' : ''));
    if (B && t !== 'eraser') h += slider('alpha', 'STRENGTH', 5, 100, Math.round(alphaOf(t) * 100), pct);
    h += slider('lazy', 'LAZY DRAG', 0, 120, S.lazy, (v) => (v ? v : 'OFF'));
    h += '<div class="note">LAZY DRAG: the brush trails behind your finger on a string, so lines come out smooth and careful.</div>';
    h += slider('steady', 'STEADY', 0, 90, Math.round(S.steady * 100), pct);
    h += '<div class="row">' + tb('pressure', 'PEN PRESSURE: ' + (S.pressure ? 'ON' : 'OFF'), S.pressure ? 'on' : '') + '</div>';
    $('#pBrush').innerHTML = h;
  }

  // ---- layers
  const MODE_NAMES = { frames: 'EVERY FRAME', all: 'WHOLE SHOW', cycle: 'LOOPS' };
  function buildLayers() {
    let h = '<h3>LAYERS <button data-a="close">✕</button></h3>';
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const L = doc.layers[i], on = i === cur.li;
      const sub = KIND[L.kind][1] + ' · ' + (L.kind === 'puppet' ? (L.rig.pieces.length + ' PIECES') : MODE_NAMES[L.mode] + (L.mode === 'cycle' ? ' ' + L.cycle : ''));
      h += '<div class="lay ' + (on ? 'on' : '') + '" data-a="lsel" data-v="' + i + '">' +
        '<button class="ic ' + (L.visible ? '' : 'off') + '" data-a="lvis" data-v="' + i + '">👁</button>' +
        '<div class="nm">' + KIND[L.kind][0] + ' ' + esc(L.name) + '<small>' + sub + '</small></div>' +
        '<button class="ic" data-a="llock" data-v="' + i + '">' + (L.locked ? '🔒' : '🔓') + '</button></div>';
      if (on) {
        h += '<div class="layx">' + slider('lopac', 'SEE-THROUGH', 0, 100, Math.round(L.opacity * 100), pct);
        if (L.kind !== 'puppet') {
          h += '<div class="lbl">THIS LAYER SHOWS</div><div class="row">' + ['frames', 'all', 'cycle'].map((m) => tb('lmode', MODE_NAMES[m], L.mode === m ? 'on' : '', m)).join('') + '</div>';
          if (L.mode === 'cycle') h += '<div class="row"><span class="lbl">LOOP EVERY</span>' + tb('lcyc', '−', '', -1) + '<span class="fnum">' + L.cycle + ' FRAMES</span>' + tb('lcyc', '＋', '', 1) + '</div>';
          if (L.mode !== 'all') h += '<div class="lbl">NEW DRAWINGS LAST</div><div class="row">' + [1, 2, 3, 4].map((n) => tb('lstep', n + (n === 1 ? ' FRAME' : ''), L.step === n ? 'on' : '', n)).join('') + '</div>';
        } else h += '<div class="lbl">GHOST EVERY</div><div class="row">' + [1, 2, 3, 4].map((n) => tb('lstep', n + (n === 1 ? ' FRAME' : ''), L.step === n ? 'on' : '', n)).join('') + '</div>';
        h += '<div class="row">' + tb('lghost', '👻 ' + (L.ghost ? 'ON' : 'OFF'), L.ghost ? 'on' : '') + tb('lmv', '▲', '', 1) + tb('lmv', '▼', '', -1) +
          tb('ldup', '⧉') + tb('lren', '✎') + tb('ldel', '🗑') + '</div></div>';
      }
    }
    h += '<div class="lbl">ADD A LAYER</div><div class="kinds">' + Object.keys(KIND).map((k) => '<button class="kind" data-a="ladd" data-v="' + k + '"><i>' + KIND[k][0] + '</i>' + KIND[k][1] + '</button>').join('') + '</div>';
    h += '<div class="note">WHOLE SHOW = one drawing for every frame (great for backgrounds). LOOPS = its frames repeat (rain, a walk). Layers on top cover layers under them.</div>';
    $('#pLayers').innerHTML = h;
  }
  function selectLayer(i) {
    if (i === cur.li) return;
    cur.li = clamp(i, 0, doc.layers.length - 1); sel = null; piece = null; fixPiece();
    const L = layer();
    if (L.kind === 'photo' && tool() === 'camera') startCamera(); else stopCamera();
    buildRails(); buildOpts(); buildTLBar(); tlDirty = true; dirty();
    if (openPanelId === 'pLayers') buildLayers();
  }
  function addLayer(kind) {
    let L;
    structUndo(() => {
      const n = doc.layers.filter((l) => l.kind === kind).length + 1;
      L = A.newLayer(kind, { name: (kind === 'photo' ? 'PHOTOS' : KIND[kind][1]) + (n > 1 ? ' ' + n : ''), step: kind === 'vector' ? 6 : 2 });
      if (kind === 'pixel') { const pl = doc.layers.find((l) => l.kind === 'pixel'); L.pw = pl ? pl.pw : 64; L.ph = pl ? pl.ph : Math.round(64 * doc.h / doc.w); }
      doc.layers.splice(cur.li + 1, 0, L); cur.li++;
    });
    layoutTL(); stopCamera(); piece = null;
    if (kind === 'photo' && tool() === 'camera') startCamera();
    buildRails(); buildOpts(); buildTLBar(); changed(); buildLayers();
    toast(KIND[kind][0] + ' NEW ' + KIND[kind][1] + ' LAYER', 900);
  }

  // ---- ghosts
  function buildGhost() {
    const G = S.ghost;
    $('#pGhost').innerHTML = '<h3>👻 GHOSTS <button data-a="close">✕</button></h3>' +
      '<div class="row">' + tb('gon', G.on ? 'GHOSTS: ON' : 'GHOSTS: OFF', G.on ? 'on' : '') + '</div>' +
      slider('gbefore', 'BEFORE', 0, 5, G.before) + slider('gafter', 'AFTER', 0, 5, G.after) + slider('gfade', 'HOW STRONG', 5, 90, Math.round(G.fade * 100), pct) +
      '<div class="row">' + tb('gtint', G.tint ? 'RED + BLUE' : 'TRUE COLORS', G.tint ? 'on' : '') + tb('gall', G.all ? 'ALL LAYERS' : 'THIS LAYER', G.all ? 'on' : '') + '</div>' +
      '<div class="note">Ghosts are see-through copies of the drawings before (red) and after (blue) this one, so you can draw the next step in the right place. They never show when you play or save a video.</div>';
  }
  // ---- guides
  function buildGuides() {
    const g = S.guides, t = (k, label) => tb('guide', label, g[k] ? 'on' : '', k);
    $('#pGuides').innerHTML = '<h3>📐 GUIDES <button data-a="close">✕</button></h3>' +
      '<div class="grid2">' + t('thirds', 'RULE OF THIRDS') + t('golden', 'GOLDEN RATIO') + t('spiral', 'GOLDEN SPIRAL') + tb('spturn', '↻ TURN SPIRAL') + t('center', 'CENTER') + t('safe', 'SAFE EDGES') + t('grid', 'GRID') + '</div>' +
      '<div class="lbl">PERSPECTIVE</div><div class="grid4">' + ['OFF', '1 POINT', '2 POINT', '3 POINT'].map((n, i) => tb('persp', n, g.persp === i ? 'on' : '', i)).join('') + '</div>' +
      (g.persp ? '<div class="grid2">' + tb('pedit', 'MOVE POINTS', g.edit ? 'on' : '') + tb('psnap', 'SNAP LINES', g.snap ? 'on' : '') + tb('preset', 'RESET POINTS') + '</div>' +
        '<div class="note">MOVE POINTS: drag the gold dots (vanishing points). SNAP LINES: every line you draw goes straight to a vanishing point or straight up.</div>' : '') +
      '<div class="note">Put the important things on a thirds line, a crossing or the spiral\'s middle for a picture that feels just right.</div>';
  }
  // ---- view
  function buildView() {
    $('#pView').innerHTML = '<h3>🔍 VIEW <button data-a="close">✕</button></h3>' +
      '<div class="row">' + tb('zoom', '−', '', 0.8) + '<span class="fnum">' + Math.round(V.z * 100) + '%</span>' + tb('zoom', '＋', '', 1.25) + '</div>' +
      '<div class="row">' + tb('vfit', 'FIT') + tb('v100', '100%') + '</div>' +
      '<div class="row">' + tb('vturn', '⟲', '', -1) + '<span class="fnum">' + Math.round(((V.rot * 180 / Math.PI) % 360 + 360) % 360) + '°</span>' + tb('vturn', '⟳', '', 1) + tb('vstraight', 'STRAIGHT') + '</div>' +
      '<div class="row">' + tb('vflip', V.flip < 0 ? 'FLIPPED ↔' : 'FLIP ↔', V.flip < 0 ? 'on' : '') + '</div>' +
      '<div class="note">Pinch with two fingers to zoom, twist to turn the board like real paper, slide to move. Mouse: wheel zooms, Shift+wheel turns, middle button or Space drags. Flipping shows mistakes your eyes got used to.</div>';
  }
  // ---- file
  function buildFile() {
    $('#pFile').innerHTML = '<h3>📁 ' + esc(doc.name) + ' <button data-a="close">✕</button></h3>' +
      '<div class="grid2">' + tb('newsheet', '✨ NEW') + tb('gallery', '🗂 MY ANIMATIONS') + tb('rename', '✎ NAME IT') + tb('savecopy', '⧉ SAVE A COPY') + '</div>' +
      '<div class="lbl">SAVE TO THE DEVICE</div><div class="grid2">' + tb('video', '🎬 VIDEO') + tb('png', '🖼 THIS FRAME') + tb('sheet', '🎞 ALL FRAMES') + tb('seegallery', '🖼 SEE GALLERY') + '</div>' +
      '<div class="lbl">PAPER</div><div class="grid4">' + [['#ffffff', 'WHITE'], ['#fbf3e2', 'CREAM'], ['#1b1726', 'BLACK'], ['none', 'CLEAR']].map((p) => tb('paper', p[1], doc.paper === p[0] ? 'on' : '', p[0])).join('') + '</div>' +
      '<div class="note">Your animation saves by itself on this device. ALL FRAMES saves one picture with every frame in a grid (a sprite sheet).</div>';
  }
  // ---- curves: the ease of the keys at (or just before) this frame
  let curveAnim = 0;
  function curveTarget() {
    const L = layer(), c = A.celAt(L, cur.f);
    if (L.kind === 'vector' && c && c.morph) return { kind: 'morph', cel: c, e: c.morph, label: 'MORPH OF THIS DRAWING' };
    const all = keyFrames(L);
    if (all.length < 2) return { kind: 'none' };
    const before = all.filter((f) => f <= cur.f);
    const f = before.length ? before[before.length - 1] : all[0];
    const nx = all.find((q) => q > f);
    if (nx == null) return { kind: 'none', why: 'last' };
    let e = null;
    for (const tr of tracksOf(L)) { const i = A.keyIndex(tr, f); if (i >= 0 && tr[i + 1]) { e = tr[i].e; break; } }
    return { kind: 'keys', f, nx, e: e || A.defaultEase, label: 'FRAMES ' + (f + 1) + ' → ' + (nx + 1) };
  }
  function buildCurve() {
    const T = curveTarget(), p = $('#pCurve');
    let h = '<h3>〰 CURVE <button data-a="close">✕</button></h3>';
    if (T.kind === 'none') {
      h += '<div class="note">' + (T.why === 'last' ? 'This is after the last key. Go back between two keys ◆ to change how it moves there.' :
        'Curves change HOW things move between two keys ◆: slow at the start, a bounce, a wind-up... Use MOVE or POSE on two frames first (or MORPH on vector drawings).') + '</div>';
    } else {
      h += '<div class="lbl">' + T.label + '</div><canvas id="curve"></canvas>';
      const nm = typeof T.e === 'string' ? T.e : 'custom';
      h += '<div class="grid3">' + Object.keys(A.EASES).map((k) => tb('ease', A.EASE_NAMES[k], nm === k ? 'on' : '', k)).join('') + '</div>';
      h += '<div class="note">Drag the two gold dots to make your own curve. Steep = fast, flat = slow.</div>';
    }
    h += '<div class="row">' + tb('easedef', 'NEW KEYS: ' + A.EASE_NAMES[typeof A.defaultEase === 'string' ? A.defaultEase : 'custom']) + '</div>';
    p.innerHTML = h;
    const cv = $('#curve');
    if (cv) {
      let drag = -1;
      const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
      const map = (u, v) => [0.1 + u * 0.8, 0.82 - v * 0.64];
      const unmap = (x, y) => [clamp((x - 0.1) / 0.8, 0, 1), (0.82 - y) / 0.64];
      cv.addEventListener('pointerdown', (e) => {
        const T2 = curveTarget(); let b = A.easeBez(T2.e); if (!b) b = A.EASES.smooth.slice();
        const q = pos(e), h1 = map(b[0], b[1]), h2 = map(b[2], b[3]);
        drag = Math.hypot(q[0] - h1[0], q[1] - h1[1]) < Math.hypot(q[0] - h2[0], q[1] - h2[1]) ? 0 : 1;
        cv._sb = structBegin(); cv._b = b.slice();
        try { cv.setPointerCapture(e.pointerId); } catch (er) {}
      });
      cv.addEventListener('pointermove', (e) => {
        if (drag < 0) return;
        const u = unmap(...pos(e)), b = cv._b;
        b[drag * 2] = u[0]; b[drag * 2 + 1] = clamp(u[1], -0.8, 1.8);
        applyEase(b.slice(), true);
      });
      cv.addEventListener('pointerup', () => { if (drag >= 0) { drag = -1; structEnd(cv._sb); changed(); buildCurveBtns(); } });
      cv._map = map;
      cancelAnimationFrame(curveAnim);
      const t0 = performance.now();
      const loop = (now) => { if (openPanelId !== 'pCurve' || !$('#curve')) return; drawCurve(((now - t0) / 1400) % 1.4); curveAnim = requestAnimationFrame(loop); };
      curveAnim = requestAnimationFrame(loop);
    }
  }
  function buildCurveBtns() { const T = curveTarget(), nm = typeof T.e === 'string' ? T.e : 'custom'; document.querySelectorAll('#pCurve [data-a=ease]').forEach((b) => b.classList.toggle('on', b.dataset.v === nm)); }
  function applyEase(e, quiet) {
    const T = curveTarget(), L = layer();
    if (T.kind === 'morph') T.cel.morph = e;
    else if (T.kind === 'keys') for (const tr of tracksOf(L)) { const i = A.keyIndex(tr, T.f); if (i >= 0) tr[i].e = e; }
    ver++; dirty(); tlDirty = true;
    if (!quiet) { changed(); buildCurveBtns(); }
  }
  function drawCurve(t) {
    const cv = $('#curve'); if (!cv) return;
    const r = cv.getBoundingClientRect(); cv.width = r.width * dpr | 0; cv.height = r.height * dpr | 0;
    const x = cv.getContext('2d'), W = cv.width, H = cv.height, T = curveTarget(), map = cv._map;
    const P = (u, v) => { const q = map(u, v); return [q[0] * W, q[1] * H]; };
    x.strokeStyle = 'rgba(255,255,255,.15)'; x.lineWidth = dpr;
    const a = P(0, 0), b = P(1, 1); x.strokeRect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
    x.strokeStyle = '#a78bfa'; x.lineWidth = 3 * dpr; x.beginPath();
    for (let i = 0; i <= 60; i++) { const u = i / 60, q = P(u, A.ease(T.e, u)); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }
    x.stroke();
    const bz = A.easeBez(T.e);
    if (bz) {
      const h1 = P(bz[0], bz[1]), h2 = P(bz[2], bz[3]);
      x.strokeStyle = 'rgba(252,211,77,.6)'; x.lineWidth = 1.5 * dpr;
      x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(h1[0], h1[1]); x.moveTo(b[0], b[1]); x.lineTo(h2[0], h2[1]); x.stroke();
      for (const h of [h1, h2]) { x.beginPath(); x.arc(h[0], h[1], 7 * dpr, 0, TAU); x.fillStyle = '#fcd34d'; x.fill(); }
    }
    // a ball travelling with the curve
    const u = clamp(t, 0, 1), q = P(u, A.ease(T.e, u));
    x.fillStyle = '#f472b6'; x.beginPath(); x.arc(q[0], q[1], 5 * dpr, 0, TAU); x.fill();
    const bx = a[0] + (b[0] - a[0]) * A.ease(T.e, u);
    x.beginPath(); x.arc(bx, H - 8 * dpr, 6 * dpr, 0, TAU); x.fill();
  }

  // ---- sheets: new animation, my animations
  const STARTERS = [
    { id: 'drawn', icon: '✏️', name: 'DRAWN', sub: 'Pencil and ink, frame by frame' },
    { id: 'painted', icon: '🎨', name: 'PAINTED', sub: 'Brushes and watercolor that move' },
    { id: 'vector', icon: '✒️', name: 'VECTOR', sub: 'Shapes that morph and glide' },
    { id: 'puppet', icon: '🐨', name: 'PUPPET', sub: 'Freddy, Snowbell, Bowie or your own, on pins' },
    { id: 'stop', icon: '📷', name: 'STOP MOTION', sub: 'Photos of toys, one by one' },
    { id: 'pixel', icon: '👾', name: 'PIXEL', sub: 'Little squares, game style' },
  ];
  const BOARDS = { wide: [960, 540, 'WIDE'], square: [720, 720, 'SQUARE'], tall: [540, 960, 'TALL'] };
  let newBoard = 'wide';
  function buildNew() {
    $('#sNew .sbox').innerHTML = '<h2>NEW ANIMATION <button data-a="shut">✕</button></h2>' +
      '<div class="starters">' + STARTERS.map((s) => '<button class="starter" data-a="start" data-v="' + s.id + '"><i>' + s.icon + '</i><b>' + s.name + '</b><small>' + s.sub + '</small></button>').join('') + '</div>' +
      '<div class="row"><span class="lbl">BOARD</span>' + Object.keys(BOARDS).map((k) => tb('board', BOARDS[k][2], newBoard === k ? 'on' : '', k)).join('') + '</div>' +
      '<div class="note">You can mix kinds: add any layer later from LAYERS (paint over a puppet, pixel art on photos...). Your last animation stays in MY ANIMATIONS.</div>';
  }
  function makeStarter(id) {
    const [w, h] = BOARDS[newBoard];
    const d = A.newDoc(w, h, { name: STARTERS.find((s) => s.id === id).name + ' ANIMATION', fps: id === 'pixel' ? 8 : 12, len: 24 });
    const bg = (kind) => A.newLayer(kind || 'paint', { name: 'BACKGROUND', mode: 'all' });
    if (id === 'drawn') { d.layers.push(bg(), A.newLayer('paint', { name: 'DRAWING', step: 2 })); S.tool.paint = 'pencil'; }
    if (id === 'painted') { d.paper = '#fbf3e2'; d.layers.push(bg(), A.newLayer('paint', { name: 'PAINTING', step: 2 })); S.tool.paint = 'water'; }
    if (id === 'vector') { d.layers.push(bg(), A.newLayer('vector', { name: 'SHAPES', step: 6 })); S.tool.vector = 'vpen'; }
    if (id === 'puppet') { d.layers.push(bg(), A.newLayer('puppet', { name: 'PUPPET', step: 2 })); S.tool.puppet = 'pose'; }
    if (id === 'stop') { d.layers.push(A.newLayer('photo', { name: 'PHOTOS', step: 2 }), A.newLayer('paint', { name: 'DRAW ON TOP', step: 2 })); d.len = 12; S.tool.photo = 'camera'; }
    if (id === 'pixel') {
      const pw = w >= h ? 64 : 36 * (w / h) * (64 / 36) | 0, ph = Math.round(pw * h / w);
      const b = A.newLayer('pixel', { name: 'BACKGROUND', mode: 'all' }); b.pw = pw; b.ph = ph;
      const s = A.newLayer('pixel', { name: 'SPRITE', step: 1 }); s.pw = pw; s.ph = ph;
      d.layers.push(b, s); d.len = 8;
    }
    if (id === 'puppet') { const L = d.layers[1]; readyPuppet(d, L, 'freddy'); }
    return d;
  }
  function startDoc(d, keepUndo) {
    saveNow();
    stopCamera(); stopPlay();
    doc = d; cur.f = 0; cur.li = doc.layers.length - 1; sel = null; piece = null; fixPiece();
    if (!keepUndo) { U.s = []; U.r = []; U.mem = 0; }
    ver++; growLen();
    try { localStorage.setItem('dreamImation.current', doc.id); } catch (e) {}
    layoutTL(); buildRails(); buildOpts(); buildTLBar();
    requestAnimationFrame(() => { fitView(); });
    if (layer().kind === 'photo' && tool() === 'camera') startCamera();
    changed();
  }
  function openSheet(id) { closePanels(); if (id === 'sNew') buildNew(); if (id === 'sGal') buildGal(); $('#' + id).classList.add('open'); }
  function shutSheets() { document.querySelectorAll('.sheet.open').forEach((s) => s.classList.remove('open')); }
  function buildGal() {
    const box = $('#sGal .sbox');
    box.innerHTML = '<h2>MY ANIMATIONS <button data-a="shut">✕</button></h2><div class="note">Loading...</div>';
    DB.list((list) => {
      list.sort((a, b) => b.date - a.date);
      box.innerHTML = '<h2>MY ANIMATIONS <button data-a="shut">✕</button></h2>' + (list.length ? '<div class="gal">' + list.map((m) =>
        '<div class="gi"><img src="' + m.thumb + '" alt=""><b>' + esc(m.name) + (m.id === doc.id ? ' (OPEN)' : '') + '</b><div class="row">' + tb('gopen', 'OPEN', '', m.id) + tb('gdel', '🗑', '', m.id) + '</div></div>').join('') + '</div>' :
        '<div class="note">Nothing saved yet.</div>');
    });
  }

  // ================================================================ actions from buttons
  function onAct(a, v, el) {
    switch (a) {
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'tool': setTool(v); break;
      case 'panel': openPanel(v, el); break;
      case 'close': closePanels(); break;
      case 'col': useColor(v); buildColor(); if (layer().kind === 'vector' && sel && selShape()) { /* colours the next shapes */ } break;
      case 'pressure': S.pressure = !S.pressure; saveSettings(); buildBrush(); break;
      // layers
      case 'lsel': selectLayer(+v); break;
      case 'lvis': structUndo(() => { const L = doc.layers[+v]; L.visible = !L.visible; }); changed(); buildLayers(); break;
      case 'llock': structUndo(() => { const L = doc.layers[+v]; L.locked = !L.locked; }); changed(); buildLayers(); break;
      case 'lmode': structUndo(() => setMode(layer(), v)); changed(); buildLayers(); buildTLBar(); break;
      case 'lcyc': structUndo(() => { const L = layer(); L.cycle = clamp(L.cycle + (+v), 2, 120); }); changed(); buildLayers(); break;
      case 'lstep': structUndo(() => { layer().step = +v; }); changed(); buildLayers(); break;
      case 'lghost': structUndo(() => { layer().ghost = !layer().ghost; }); changed(); buildLayers(); break;
      case 'lmv': {
        const i = cur.li, j = i + (+v);
        if (j < 0 || j >= doc.layers.length) break;
        structUndo(() => { const t = doc.layers[i]; doc.layers[i] = doc.layers[j]; doc.layers[j] = t; cur.li = j; });
        changed(); buildLayers(); break;
      }
      case 'ldup': {
        const L = layer();
        structUndo(() => {
          const n = A.newLayer(L.kind, { name: (L.name + ' COPY').slice(0, 24), mode: L.mode, cycle: L.cycle, step: L.step });
          Object.assign(n, { opacity: L.opacity, pw: L.pw, ph: L.ph, pivot: L.pivot ? L.pivot.slice() : null, tf: JSON.parse(JSON.stringify(L.tf)) });
          n.cels = L.cels.map((c) => Object.assign({ id: A.nid(), f: c.f, len: c.len }, A.cloneCelData(doc, L, c)));
          if (L.rig) n.rig = { pieces: L.rig.pieces.map((p) => { const q = Object.assign({}, p, { r: JSON.parse(JSON.stringify(p.r)), s: JSON.parse(JSON.stringify(p.s)), cv: mk(doc.w, doc.h) }); q.cv.getContext('2d').drawImage(p.cv, 0, 0); return q; }) };
          doc.layers.splice(cur.li + 1, 0, n); cur.li++;
        });
        layoutTL(); buildRails(); buildOpts(); changed(); buildLayers(); break;
      }
      case 'lren': rename(layer()); break;
      case 'delpup': {
        // the whole character goes: its layer (or, if it's the only layer, all its pieces)
        const L = layer();
        if (!el.classList.contains('lit')) { el.classList.add('lit'); el.textContent = 'TAP AGAIN TO REMOVE ' + L.name; break; }
        structUndo(() => {
          if (doc.layers.length > 1) { doc.layers.splice(cur.li, 1); cur.li = Math.max(0, cur.li - 1); }
          else L.rig.pieces = [];
        });
        piece = null; fixPiece(); layoutTL(); buildRails(); buildOpts(); buildTLBar(); changed();
        toast(esc(L.name) + ' REMOVED (UNDO BRINGS THEM BACK)', 1800); break;
      }
      case 'ldel': {
        if (doc.layers.length < 2) { toast('A PROJECT NEEDS ONE LAYER'); break; }
        if (!el.classList.contains('lit')) { el.classList.add('lit'); el.innerHTML = 'SURE?'; break; }
        structUndo(() => { doc.layers.splice(cur.li, 1); cur.li = Math.max(0, cur.li - 1); });
        stopCamera(); piece = null; fixPiece(); layoutTL(); buildRails(); buildOpts(); buildTLBar(); changed(); buildLayers(); toast('LAYER DELETED (UNDO BRINGS IT BACK)'); break;
      }
      case 'ladd': addLayer(v); break;
      // ghosts
      case 'gon': S.ghost.on = !S.ghost.on; saveSettings(); buildGhost(); refreshRails(); dirty(); break;
      case 'gtint': S.ghost.tint = !S.ghost.tint; saveSettings(); buildGhost(); dirty(); break;
      case 'gall': S.ghost.all = !S.ghost.all; saveSettings(); buildGhost(); dirty(); break;
      // guides
      case 'guide': S.guides[v] = !S.guides[v]; saveSettings(); buildGuides(); refreshRails(); dirty(); break;
      case 'spturn': S.guides.spiral = true; S.guides.turn = ((S.guides.turn | 0) + 1) % 4; saveSettings(); buildGuides(); refreshRails(); dirty(); break;
      case 'persp': S.guides.persp = +v; if (!+v) S.guides.edit = false; saveSettings(); buildGuides(); refreshRails(); dirty(); break;
      case 'pedit': S.guides.edit = !S.guides.edit; saveSettings(); buildGuides(); dirty(); break;
      case 'psnap': S.guides.snap = !S.guides.snap; saveSettings(); buildGuides(); break;
      case 'preset': S.guides.vp = null; S.guides.vp3 = null; saveSettings(); dirty(); break;
      // view
      case 'zoom': zoomAt(SW / 2, SH / 2, +v); break;
      case 'vfit': fitView(); break;
      case 'v100': zoomAt(SW / 2, SH / 2, 1 / V.z); break;
      case 'vturn': turnView((+v) * Math.PI / 12); break;
      case 'vstraight': turnView(-V.rot); break;
      case 'vflip': flipView(); buildView(); break;
      // file
      case 'newsheet': openSheet('sNew'); break;
      case 'gallery': openSheet('sGal'); break;
      case 'rename': rename(doc); buildFile(); break;
      case 'savecopy': {
        saveNow();
        const o = A.serialize(doc);
        A.deserialize(o, (d) => { d.id = A.nid(); d.name = (doc.name + ' COPY').slice(0, 30); startDoc(d); toast('SAVED A COPY -- YOU ARE NOW IN THE COPY'); });
        closePanels(); break;
      }
      case 'video': closePanels(); exportVideo(); break;
      case 'seegallery': closePanels(); MickleGallery.open(); break;
      case 'png': closePanels(); exportPNG(); break;
      case 'sheet': closePanels(); exportSheet(); break;
      case 'paper': structUndo(() => { doc.paper = v; }); changed(); buildFile(); break;
      case 'shut': shutSheets(); break;
      case 'board': newBoard = v; buildNew(); break;
      case 'start': shutSheets(); startDoc(makeStarter(v)); toast(STARTERS.find((s) => s.id === v).icon + ' ' + STARTERS.find((s) => s.id === v).name + ' -- HAVE FUN!'); break;
      case 'gopen': shutSheets(); if (v !== doc.id) loadProject(v); break;
      case 'gdel':
        if (!el.classList.contains('lit')) { el.classList.add('lit'); el.textContent = 'SURE?'; break; }
        if (v === doc.id) { toast('THAT ONE IS OPEN -- START A NEW ONE FIRST'); break; }
        DB.del(v, () => buildGal()); break;
      // timeline
      case 'tlopen': S.tlOpen = !S.tlOpen; saveSettings(); layoutTL(); buildTLBar(); if (!V.user) fitView(); break;
      case 'fr': frameAct(v); break;
      case 'nav': if (v === 'start') setFrame(0); else if (v === 'end') setFrame(doc.len - 1); else if (v === 'prev') stepFrame(-1); else stepFrame(1); break;
      case 'play': togglePlay(); break;
      case 'fps': { const F = [4, 6, 8, 12, 15, 24, 30]; structUndo(() => { doc.fps = F[(F.indexOf(doc.fps) + 1) % F.length] || 12; }); buildTLBar(); changed(); toast('SPEED: ' + doc.fps + ' FRAMES A SECOND', 900); break; }
      case 'len': {
        const end = Math.max(1, ...doc.layers.map((L) => A.layerEnd(L)));
        const n = doc.len + (+v);
        if (n < end) { toast('DRAWINGS GO TO FRAME ' + end + ' -- DELETE SOME TO MAKE IT SHORTER'); break; }
        structUndo(() => { doc.len = clamp(n, 1, 2000); }); setFrame(cur.f); changed(); break;
      }
      case 'loop': doc.loop = !doc.loop; buildTLBar(); saveSoon(); break;
      case 'ease': structUndo(() => applyEase(v === 'custom' ? A.EASES.smooth.slice() : v, true)); changed(); buildCurve(); break;
      case 'easedef': { const k = Object.keys(A.EASES); const i = k.indexOf(typeof A.defaultEase === 'string' ? A.defaultEase : 'smooth'); A.defaultEase = k[(i + 1) % k.length]; doc.ease = A.defaultEase; saveSoon(); buildCurve(); break; }
      // options bar
      case 'pupb': S.pupBrush = v; saveSettings(); buildOpts(); dirty(); break;
      case 'pnext': { const a2 = layer().rig.pieces, n = a2.length; if (!n) break; piece = a2[((a2.indexOf(piece) + (+v)) % n + n) % n]; buildOpts(); dirty(); break; }
      case 'addpiece': { const L = layer(); structUndo(() => { piece = A.newPiece(doc, L); }); setTool('pdraw'); toast('DRAW ' + piece.name + ', THEN USE 📌 PINS TO JOIN IT'); changed(); break; }
      case 'pupmenu': pupPick = true; buildOpts(); break;
      case 'pupcancel': pupPick = false; buildOpts(); break;
      case 'readypup': {
        pupPick = false;
        // an empty puppet layer gets it; otherwise it arrives on its own new layer, standing beside the others
        let L = layer();
        const n = doc.layers.filter((l) => l.kind === 'puppet' && l.rig.pieces.length).length;
        structUndo(() => {
          if (L.kind !== 'puppet' || L.rig.pieces.length) {
            L = A.newLayer('puppet', { name: FRIENDS[v].name, step: 2 });
            doc.layers.splice(cur.li + 1, 0, L); cur.li++;
          }
          readyPuppet(doc, L, v, [0.5, 0.25, 0.75, 0.38, 0.62][n % 5]);
          L.name = FRIENDS[v].name;
        });
        piece = null; fixPiece(); layoutTL(); buildRails(); buildTLBar(); changed(); buildOpts();
        toast(FRIENDS[v].icon + ' HI, ' + FRIENDS[v].name + '! POSE, THEN GO TO ANOTHER FRAME AND POSE AGAIN.', 3000); break;
      }
      case 'unjoin': if (piece) { structUndo(() => { piece.parent = null; }); changed(); buildOpts(); } break;
      case 'pz': {
        const L = layer(), a2 = L.rig.pieces, i = a2.indexOf(piece), j = i + (+v);
        if (i < 0 || j < 0 || j >= a2.length) break;
        structUndo(() => { a2[i] = a2[j]; a2[j] = piece; }); changed(); buildOpts(); break;
      }
      case 'ik': S.ik = !S.ik; saveSettings(); buildOpts(); toast(S.ik ? 'REACH: drag a hand and the whole arm follows' : 'REACH OFF: each piece swings on its own pin', 1800); break;
      case 'vs': vecSelAct(v); break;
      case 'snap': snapPhoto(); break;
      case 'flipcam': S.facing = S.facing === 'user' ? 'environment' : 'user'; saveSettings(); stopCamera(); startCamera(); break;
      case 'pixsize': pixResize(+v); break;
      case 'mirror': S.mirror = !S.mirror; saveSettings(); buildOpts(); break;
      case 'fillall': S.fillAll = !S.fillAll; saveSettings(); buildOpts(); break;
      case 'resetmove': { const L = layer(); structUndo(() => { L.tf = { p: [], r: [], s: [], o: [] }; }); changed(); buildOpts(); break; }
    }
  }
  function setMode(L, m) {
    if (L.mode === m) return;
    if (m === 'cycle' && L.mode !== 'cycle') L.cycle = Math.max(2, Math.min(doc.len, A.layerEnd(L) || 8));
    L.mode = m;
  }
  function rename(o) {
    let n = null;
    try { n = window.prompt('NAME IT', o.name); } catch (e) { n = null; }
    if (!n) return;
    n = n.toUpperCase().slice(0, 24);
    structUndo(() => { o.name = n; }); changed();
    if (openPanelId === 'pLayers') buildLayers();
  }
  function vecSelAct(v) {
    const L = layer(), s = selShape(); if (!s) return;
    const c = sel.cel, i = sel.i;
    structUndo(() => {
      if (v === 'col') s.col = S.col;
      if (v === 'fill') { s.fill = S.col; s.closed = true; }
      if (v === 'nofill') s.fill = null;
      if (v === 'thick') s.w = Math.min(200, s.w * 1.35 + 0.5);
      if (v === 'thin') s.w = Math.max(0.5, s.w / 1.35);
      if (v === 'dup') { const n = JSON.parse(JSON.stringify(s)); for (let k = 0; k < n.pts.length; k += 3) { n.pts[k] += 20; n.pts[k + 1] += 20; } c.shapes.push(n); sel.i = c.shapes.length - 1; }
      if (v === 'front') { c.shapes.splice(i, 1); c.shapes.push(s); sel.i = c.shapes.length - 1; }
      if (v === 'back') { c.shapes.splice(i, 1); c.shapes.unshift(s); sel.i = 0; }
      if (v === 'del') { c.shapes.splice(i, 1); sel = null; }
    });
    void L; changed(); buildOpts();
  }
  function pixResize(d) {
    const L = layer(), S2 = [16, 24, 32, 48, 64, 96, 128, 192];
    let i = S2.indexOf(L.pw); if (i < 0) i = 4;
    const nw = S2[clamp(i + d, 0, S2.length - 1)]; if (nw === L.pw) return;
    const nh = Math.max(1, Math.round(nw * doc.h / doc.w));
    const old = { pw: L.pw, ph: L.ph, cvs: L.cels.map((c) => c.cv) };
    const next = L.cels.map((c) => { const n = mk(nw, nh), x = n.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(c.cv, 0, 0, nw, nh); return n; });
    const apply = (pw, ph, cvs) => { L.pw = pw; L.ph = ph; L.cels.forEach((c, k) => { if (cvs[k]) c.cv = cvs[k]; }); };
    apply(nw, nh, next);
    pushUndo({ undo: () => apply(old.pw, old.ph, old.cvs), redo: () => apply(nw, nh, next), mem: 2000 });
    changed(); buildOpts();
  }
  function panelClick(e) {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    e.stopPropagation();
    onAct(b.dataset.a, b.dataset.v, b);
  }
  for (const el of [lrail, rrail, optsEl, tlbar, ...document.querySelectorAll('.panel, .sheet')]) el.addEventListener('click', panelClick);
  document.querySelectorAll('.sheet').forEach((s) => s.addEventListener('click', (e) => { if (e.target === s) shutSheets(); }));
  // sliders
  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.s; if (!k) return;
    const v = +e.target.value, out = $('#sv_' + k);
    const L = layer();
    if (k === 'size') {
      const t = brushTool() || tool(), rg = sizeRange(t);
      let s = rg[0] * Math.pow(rg[1] / rg[0], v / 100); if (t === 'pen') s = Math.round(s);
      S.sizes[t] = s; if (out) out.textContent = Math.round(s) + (t === 'pen' ? ' px' : ''); refreshRails(); dirty();
    } else if (k === 'alpha') { S.alphas[brushTool() || tool()] = v / 100; if (out) out.textContent = pct(v); }
    else if (k === 'lazy') { S.lazy = v; if (out) out.textContent = v || 'OFF'; dirty(); }
    else if (k === 'steady') { S.steady = v / 100; if (out) out.textContent = pct(v); }
    else if (k === 'gbefore') { S.ghost.before = v; if (out) out.textContent = v; dirty(); }
    else if (k === 'gafter') { S.ghost.after = v; if (out) out.textContent = v; dirty(); }
    else if (k === 'gfade') { S.ghost.fade = v / 100; if (out) out.textContent = pct(v); dirty(); }
    else if (k === 'lopac') { L.opacity = v / 100; if (out) out.textContent = pct(v); ver++; dirty(); saveSoon(); }
    else if (k === 'kopac') { A.setKey(L.tf.o, cur.f, v / 100); changed(); }
    saveSettings();
  });

  // ================================================================ keyboard + controller
  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (k === ' ') { e.preventDefault(); if (!e.repeat) { spaceDown = true; if (!ptrs.size) togglePlay(); } return; }
    if (ctrl && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (ctrl && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
    if (ctrl) return;
    if (k === 'Escape') { if (!closePanels()) shutSheets(); sel = null; dirty(); return; }
    if (k === ',' || k === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? jumpDrawing(-1) : stepFrame(-1); return; }
    if (k === '.' || k === 'ArrowRight') { e.preventDefault(); e.shiftKey ? jumpDrawing(1) : stepFrame(1); return; }
    if (k === 'ArrowUp') { selectLayer(Math.min(doc.layers.length - 1, cur.li + 1)); return; }
    if (k === 'ArrowDown') { selectLayer(Math.max(0, cur.li - 1)); return; }
    if (k === '[' || k === ']') { const t = brushTool() || tool(), rg = sizeRange(t); S.sizes[t] = clamp(sizeOf(t) * (k === ']' ? 1.2 : 1 / 1.2), rg[0], rg[1]); saveSettings(); refreshRails(); dirty(); return; }
    if (k === '=' || k === '+') { zoomAt(SW / 2, SH / 2, 1.25); return; }
    if (k === '-') { zoomAt(SW / 2, SH / 2, 0.8); return; }
    if (k === '0') { fitView(); return; }
    if (k === 'r') { turnView(Math.PI / 12); return; }
    if (k === 'R') { turnView(-Math.PI / 12); return; }
    if (k === 'h') { flipView(); return; }
    if (k === 'o') { S.ghost.on = !S.ghost.on; saveSettings(); refreshRails(); dirty(); toast('GHOSTS ' + (S.ghost.on ? 'ON' : 'OFF'), 700); return; }
    if (k === 'n') { frameAct('new'); return; }
    if (k === 'c') { frameAct('copy'); return; }
    if (k === 'k') { frameAct('key'); return; }
    if (k === 'Delete' || k === 'Backspace') { if (sel && selShape()) vecSelAct('del'); return; }
    const L = layer(), map = { b: ['brush', 'pen', 'vpen', 'pdraw'], e: ['eraser', 'perase', 'verase'], g: ['fill', 'pfill', 'vfill'], v: ['move'], i: ['pick', 'ppick'], p: ['pencil', 'pose'] };
    if (map[k]) { const t = map[k].find((x) => TOOLS[L.kind].includes(x)); if (t) setTool(t); }
    if (k >= '1' && k <= '9') { const t = TOOLS[L.kind][+k - 1]; if (t) setTool(t); }
  });
  window.addEventListener('keyup', (e) => { if (e.key === ' ') spaceDown = false; });
  function padTick() {
    if (!window.Pad360) return;
    Pad360.poll();
    const B = Pad360.BTN || {};
    if (Pad360.pressed(B.A) || Pad360.pressed(B.START)) togglePlay();
    if (Pad360.pressed(B.B)) undo();
    if (Pad360.pressed(B.Y)) frameAct('new');
    if (Pad360.pressed(B.X)) { const T = TOOLS[layer().kind]; setTool(T[(T.indexOf(tool()) + 1) % T.length]); }
    if (Pad360.pressed(B.LB)) stepFrame(-1);
    if (Pad360.pressed(B.RB)) stepFrame(1);
    const dx = Pad360.dxPressed ? Pad360.dxPressed() : 0, dy = Pad360.dyPressed ? Pad360.dyPressed() : 0;
    if (dx) stepFrame(dx);
    if (dy) selectLayer(clamp(cur.li - dy, 0, doc.layers.length - 1));
    if (B.LT != null && Pad360.down(B.LT)) zoomAt(SW / 2, SH / 2, 0.98);
    if (B.RT != null && Pad360.down(B.RT)) zoomAt(SW / 2, SH / 2, 1.02);
  }

  // ================================================================ little helpers: toast, busy, sound, flash
  let toastT = 0;
  function toast(html, ms) { const t = $('#toast'); t.innerHTML = html; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms || 1800); }
  function busy(on, txt) { const b = $('#busy'); b.textContent = txt || 'WORKING...'; b.classList.toggle('on', !!on); }
  window.addEventListener('micklegallery', (e) => { if ($('#busy').classList.contains('on')) e.preventDefault(); else { stopPlay(); saveNow(); } });
  let actx = null;
  function beep(f, d) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'triangle'; o.frequency.value = f; g.gain.value = 0.08;
      g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + d * 3);
      o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + d * 3);
    } catch (e) {}
  }
  function flash() {
    const f = document.createElement('div');
    f.style.cssText = 'position:absolute;inset:0;background:#fff;z-index:45;pointer-events:none;transition:opacity .35s;opacity:.85';
    stage.appendChild(f); requestAnimationFrame(() => { f.style.opacity = '0'; }); setTimeout(() => f.remove(), 420);
  }

  // ================================================================ the ready-made puppet (a bean buddy on 8 pins)
  // the MickleCade friends, coloured like Freddy Bear Kart draws them
  const FRIENDS = {
    bean: { name: 'BEAN BUDDY', icon: '🙂' },
    freddy: { name: 'FREDDY', icon: '🐨', fur: '#9b9ba3', dark: '#6e6e78', belly: '#c9c9d1', shirt: '#2f8fe0', stripe: '#ffd23f', ears: 'round', nose: '#2b2b2b', cap: true },
    snowbell: { name: 'SNOWBELL', icon: '🐰', fur: '#ffffff', dark: '#dfe6f2', belly: '#eef2fa', shirt: '#ff7ab8', stripe: '#ffffff', ears: 'long', earIn: '#ffb3c8', nose: '#ff8fb0' },
    bowie: { name: 'BOWIE', icon: '⚡', fur: '#ff8a1e', dark: '#e8452c', belly: '#ff8a1e', muzzle: '#ffd84a', shirt: '#35c46a', stripe: '#ffd83d', ears: 'long', earIn: '#e8452c', nose: '#ff7aa8', bolt: '#ffd83d' },
  };
  function readyPuppet(d, L, who, cxf) {
    who = who || 'bean';
    const cx = d.w * (cxf == null ? 0.5 : cxf);
    if (who === 'bean') beanPuppet(d, L, cx); else friendPuppet(d, L, FRIENDS[who], cx);
    const root = L.rig.pieces.find((q) => !q.parent);
    if (root && !L.tf.r.length && !L.tf.s.length) L.pivot = [root.px, root.py];
    if (L.rig.pieces.length && L.name.indexOf('PUPPET') === 0) L.name = FRIENDS[who].name;
  }
  function friendPuppet(d, L, F, cx) {
    const u = Math.min(d.w, d.h) / 540, cy = d.h * 0.56, ink = '#2a2238', lw = 3.5 * u;
    const P = {};
    const make = (name, parent, px, py, fn) => {
      const p = A.newPiece(d, L, name); p.parent = parent ? P[parent].id : null; p.px = px; p.py = py;
      const x = p.cv.getContext('2d'); x.lineCap = 'round'; x.lineJoin = 'round'; fn(x); P[name] = p; return p;
    };
    const oval = (x, X, Y, rx, ry, col, rot, noLine) => { x.beginPath(); x.ellipse(X, Y, rx, ry, rot || 0, 0, TAU); x.fillStyle = col; x.fill(); if (!noLine) { x.lineWidth = lw; x.strokeStyle = ink; x.stroke(); } };
    const limb = (x, ax, ay, bx, by, w, col) => {
      x.strokeStyle = ink; x.lineWidth = w + lw * 2; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
      x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
    };
    const hy = cy - 112 * u, HR = 60 * u;                       // head centre and size (big heads, like the kart drivers)
    const sh = [cx - 40 * u, cy - 38 * u], sh2 = [cx + 40 * u, cy - 38 * u], hip = [cx - 22 * u, cy + 50 * u], hip2 = [cx + 22 * u, cy + 50 * u];
    const arm = (name, parent, s, dir) => {
      const el = [s[0] + dir * 8 * u, s[1] + 46 * u], hd = [s[0] + dir * 12 * u, s[1] + 88 * u];
      make(name, parent, s[0], s[1], (x) => limb(x, s[0], s[1], el[0], el[1], 22 * u, F.shirt));
      make(name.replace('ARM', 'PAW'), name, el[0], el[1], (x) => { limb(x, el[0], el[1], hd[0], hd[1], 17 * u, F.fur); oval(x, hd[0], hd[1] + 6 * u, 14 * u, 13 * u, F.fur); });
    };
    const leg = (name, h, dir) => make(name, 'BODY', h[0], h[1], (x) => {
      limb(x, h[0], h[1], h[0] + dir * 3 * u, h[1] + 70 * u, 26 * u, F.fur);
      oval(x, h[0] + dir * 12 * u, h[1] + 82 * u, (F.ears === 'long' ? 30 : 24) * u, 13 * u, F.dark);
    });
    // drawing order: back arm, legs, body, ears, head, front arm
    make('BODY', null, cx, cy + 30 * u, (x) => {
      oval(x, cx, cy, 52 * u, 70 * u, F.shirt);
      x.save(); x.beginPath(); x.ellipse(cx, cy, 52 * u - lw / 2, 70 * u - lw / 2, 0, 0, TAU); x.clip();
      x.fillStyle = F.stripe; x.fillRect(cx - 60 * u, cy + 8 * u, 120 * u, 14 * u);
      x.restore();
      if (F.bolt) {
        x.beginPath(); x.moveTo(cx + 6 * u, cy - 40 * u); x.lineTo(cx - 16 * u, cy - 4 * u); x.lineTo(cx - 2 * u, cy - 4 * u);
        x.lineTo(cx - 10 * u, cy + 26 * u); x.lineTo(cx + 18 * u, cy - 14 * u); x.lineTo(cx + 3 * u, cy - 14 * u); x.closePath();
        x.fillStyle = F.bolt; x.fill(); x.lineWidth = 2.5 * u; x.strokeStyle = ink; x.stroke();
      }
    });
    const body = L.rig.pieces.pop();
    arm('BACK ARM', 'BODY', sh, -1);
    leg('BACK LEG', hip, -1); leg('FRONT LEG', hip2, 1);
    L.rig.pieces.push(body);
    if (F.ears === 'long') {
      for (const s of [-1, 1]) {
        const bx = cx + s * 24 * u, by = hy - HR * 0.72;
        make(s < 0 ? 'LEFT EAR' : 'RIGHT EAR', 'BODY', bx, by, (x) => {
          oval(x, bx + s * 8 * u, by - 50 * u, 18 * u, 56 * u, F.fur, s * 0.14);
          oval(x, bx + s * 8 * u, by - 46 * u, 8 * u, 40 * u, F.earIn, s * 0.14, true);
        });
      }
    }
    make('HEAD', 'BODY', cx, cy - 62 * u, (x) => {
      if (F.ears === 'round') for (const s of [-1, 1]) { oval(x, cx + s * 54 * u, hy - 36 * u, 32 * u, 30 * u, F.fur); oval(x, cx + s * 54 * u, hy - 34 * u, 18 * u, 17 * u, F.belly, 0, true); }
      oval(x, cx, hy, HR, HR * 0.94, F.fur);
      oval(x, cx, hy + 20 * u, 32 * u, 24 * u, F.muzzle || F.belly, 0, true);
      for (const s of [-1, 1]) {
        oval(x, cx + s * 22 * u, hy - 6 * u, 7.5 * u, 9 * u, ink, 0, true);
        oval(x, cx + s * 22 * u + 2.5 * u, hy - 9 * u, 2.6 * u, 2.6 * u, '#fff', 0, true);
        oval(x, cx + s * 40 * u, hy + 14 * u, 9 * u, 6 * u, 'rgba(244,114,182,.45)', 0, true);
      }
      if (F.ears === 'round') oval(x, cx, hy + 10 * u, 13 * u, 16 * u, F.nose, 0, true);   // a koala's big nose
      else oval(x, cx, hy + 9 * u, 7 * u, 5 * u, F.nose, 0, true);
      x.strokeStyle = ink; x.lineWidth = 3 * u; x.beginPath();
      x.arc(cx - 7 * u, hy + 25 * u, 7 * u, 0.15 * Math.PI, 0.9 * Math.PI); x.moveTo(cx + 14 * u, hy + 25 * u); x.arc(cx + 7 * u, hy + 25 * u, 7 * u, 0.1 * Math.PI, 0.85 * Math.PI); x.stroke();
      if (F.cap) {
        // Freddy's blue cap with its yellow stripe
        x.beginPath(); x.ellipse(cx + 40 * u, hy - 44 * u, 34 * u, 9 * u, 0.05, 0, TAU); x.fillStyle = F.shirt; x.fill(); x.lineWidth = lw; x.strokeStyle = ink; x.stroke();
        x.beginPath(); x.arc(cx, hy - 40 * u, 50 * u, Math.PI, 0); x.closePath(); x.fillStyle = F.shirt; x.fill(); x.stroke();
        x.fillStyle = F.stripe; x.fillRect(cx - 49 * u, hy - 50 * u, 98 * u, 9 * u);
        oval(x, cx, hy - 90 * u, 6 * u, 5 * u, F.stripe);
      }
    });
    arm('FRONT ARM', 'BODY', sh2, 1);
    // a hello wave to start with; long ears flop with it
    A.setKey(P['FRONT ARM'].r, 0, -2.2); A.setKey(P['FRONT PAW'].r, 0, -0.5);
    A.setKey(P['FRONT ARM'].r, 6, -2.5); A.setKey(P['FRONT PAW'].r, 6, 0.4);
    A.setKey(P['FRONT ARM'].r, 12, -2.2); A.setKey(P['FRONT PAW'].r, 12, -0.5);
    A.setKey(P.HEAD.r, 0, 0); A.setKey(P.HEAD.r, 6, 0.1); A.setKey(P.HEAD.r, 12, 0);
    if (P['LEFT EAR']) { A.setKey(P['LEFT EAR'].r, 0, 0); A.setKey(P['LEFT EAR'].r, 6, -0.18); A.setKey(P['LEFT EAR'].r, 12, 0); A.setKey(P['RIGHT EAR'].r, 0, 0); A.setKey(P['RIGHT EAR'].r, 6, 0.08); A.setKey(P['RIGHT EAR'].r, 12, 0); }
  }
  function beanPuppet(d, L, cx) {
    const u = Math.min(d.w, d.h) / 540, cy = d.h * 0.52;
    const P = {};
    const make = (name, parent, px, py, fn) => {
      const p = A.newPiece(d, L, name); p.parent = parent ? P[parent].id : null; p.px = px; p.py = py;
      const x = p.cv.getContext('2d'); x.lineCap = 'round'; x.lineJoin = 'round'; fn(x); P[name] = p; return p;
    };
    const limb = (x, ax, ay, bx, by, w, col) => {
      x.strokeStyle = '#2a2238'; x.lineWidth = w + 6 * u; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
      x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
    };
    const ball = (x, X, Y, r, col) => { x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fillStyle = col; x.fill(); x.lineWidth = 3 * u; x.strokeStyle = '#2a2238'; x.stroke(); };
    const sk = '#f9c99a', shirt = '#60a5fa', pants = '#7c3aed', shoe = '#ef4444';
    const sh = [cx - 40 * u, cy - 50 * u], sh2 = [cx + 40 * u, cy - 50 * u], hip = [cx - 22 * u, cy + 62 * u], hip2 = [cx + 22 * u, cy + 62 * u];
    // order = drawing order (back arm and back leg first)
    make('BODY', null, cx, cy + 40 * u, (x) => {
      x.beginPath(); x.ellipse(cx, cy, 55 * u, 82 * u, 0, 0, TAU); x.fillStyle = shirt; x.fill(); x.lineWidth = 4 * u; x.strokeStyle = '#2a2238'; x.stroke();
      x.beginPath(); x.ellipse(cx, cy + 20 * u, 30 * u, 40 * u, 0, 0, TAU); x.fillStyle = 'rgba(255,255,255,.35)'; x.fill();
    });
    L.rig.pieces.pop();   // re-added below in drawing order
    const body = P.BODY;
    make('BACK ARM', 'BODY', sh[0], sh[1], (x) => limb(x, sh[0], sh[1], sh[0] - 8 * u, sh[1] + 58 * u, 24 * u, shirt));
    make('BACK HAND', 'BACK ARM', sh[0] - 8 * u, sh[1] + 58 * u, (x) => { limb(x, sh[0] - 8 * u, sh[1] + 58 * u, sh[0] - 12 * u, sh[1] + 108 * u, 20 * u, sk); ball(x, sh[0] - 12 * u, sh[1] + 116 * u, 15 * u, sk); });
    make('BACK LEG', 'BODY', hip[0], hip[1], (x) => { limb(x, hip[0], hip[1], hip[0] - 4 * u, hip[1] + 88 * u, 28 * u, pants); x.beginPath(); x.ellipse(hip[0] - 14 * u, hip[1] + 100 * u, 26 * u, 13 * u, 0, 0, TAU); x.fillStyle = shoe; x.fill(); x.lineWidth = 3 * u; x.strokeStyle = '#2a2238'; x.stroke(); });
    make('FRONT LEG', 'BODY', hip2[0], hip2[1], (x) => { limb(x, hip2[0], hip2[1], hip2[0] + 4 * u, hip2[1] + 88 * u, 28 * u, pants); x.beginPath(); x.ellipse(hip2[0] + 14 * u, hip2[1] + 100 * u, 26 * u, 13 * u, 0, 0, TAU); x.fillStyle = shoe; x.fill(); x.lineWidth = 3 * u; x.strokeStyle = '#2a2238'; x.stroke(); });
    L.rig.pieces.push(body);
    make('HEAD', 'BODY', cx, cy - 76 * u, (x) => {
      ball(x, cx, cy - 128 * u, 56 * u, sk);
      x.fillStyle = '#5b2a0b'; x.beginPath(); x.arc(cx, cy - 150 * u, 50 * u, Math.PI * 1.05, Math.PI * 1.95); x.fill();
      ball(x, cx - 20 * u, cy - 130 * u, 9 * u, '#fff'); ball(x, cx + 20 * u, cy - 130 * u, 9 * u, '#fff');
      x.fillStyle = '#2a2238'; x.beginPath(); x.arc(cx - 18 * u, cy - 129 * u, 4.5 * u, 0, TAU); x.arc(cx + 22 * u, cy - 129 * u, 4.5 * u, 0, TAU); x.fill();
      x.strokeStyle = '#2a2238'; x.lineWidth = 4 * u; x.beginPath(); x.arc(cx, cy - 108 * u, 16 * u, 0.2 * Math.PI, 0.8 * Math.PI); x.stroke();
      x.fillStyle = 'rgba(244,114,182,.5)'; x.beginPath(); x.arc(cx - 36 * u, cy - 112 * u, 9 * u, 0, TAU); x.arc(cx + 36 * u, cy - 112 * u, 9 * u, 0, TAU); x.fill();
    });
    make('FRONT ARM', 'BODY', sh2[0], sh2[1], (x) => limb(x, sh2[0], sh2[1], sh2[0] + 8 * u, sh2[1] + 58 * u, 24 * u, shirt));
    make('FRONT HAND', 'FRONT ARM', sh2[0] + 8 * u, sh2[1] + 58 * u, (x) => { limb(x, sh2[0] + 8 * u, sh2[1] + 58 * u, sh2[0] + 12 * u, sh2[1] + 108 * u, 20 * u, sk); ball(x, sh2[0] + 12 * u, sh2[1] + 116 * u, 15 * u, sk); });
    // a little wave to start with
    A.setKey(P['FRONT ARM'].r, 0, -2.2); A.setKey(P['FRONT HAND'].r, 0, -0.5);
    A.setKey(P['FRONT ARM'].r, 6, -2.5); A.setKey(P['FRONT HAND'].r, 6, 0.4);
    A.setKey(P['FRONT ARM'].r, 12, -2.2); A.setKey(P['FRONT HAND'].r, 12, -0.5);
    A.setKey(P.HEAD.r, 0, 0); A.setKey(P.HEAD.r, 6, 0.12); A.setKey(P.HEAD.r, 12, 0);
  }

  // ================================================================ saving (IndexedDB: a "meta" store for the list, "data" for the pictures)
  const DB = (() => {
    let db = null, failed = false;
    function open(cb) {
      if (db) return cb(db);
      if (failed || !window.indexedDB) return cb(null);
      try {
        const r = indexedDB.open('dreamImation', 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta', { keyPath: 'id' }); d.createObjectStore('data', { keyPath: 'id' }); };
        r.onsuccess = () => { db = r.result; cb(db); };
        r.onerror = () => { failed = true; cb(null); };
      } catch (e) { failed = true; cb(null); }
    }
    function run(store, mode, fn, done) {
      open((d) => {
        if (!d) { done && done(null); return; }
        try {
          const t = d.transaction(store, mode), req = fn(t.objectStore(store));
          t.oncomplete = () => done && done(req ? req.result : true);
          t.onerror = t.onabort = () => done && done(null);
        } catch (e) { done && done(null); }
      });
    }
    return {
      put: (meta, data, done) => run('meta', 'readwrite', (s) => s.put(meta), () => run('data', 'readwrite', (s) => s.put({ id: meta.id, data }), done)),
      get: (id, done) => run('data', 'readonly', (s) => s.get(id), (r) => done(r && r.data)),
      list: (done) => run('meta', 'readonly', (s) => s.getAll(), (r) => done(r || [])),
      del: (id, done) => run('meta', 'readwrite', (s) => s.delete(id), () => run('data', 'readwrite', (s) => s.delete(id), done)),
    };
  })();
  let saveT = 0, unsaved = false;      // saves only when something changed, so an animation deleted in the Gallery stays gone
  function saveSoon() { unsaved = true; clearTimeout(saveT); saveT = setTimeout(saveNow, 2500); }
  function saveNow() {
    clearTimeout(saveT);
    if (!doc || !unsaved) return;
    if (act || playing) { saveSoon(); return; }
    try {
      doc.ease = A.defaultEase;
      const data = A.serialize(doc);
      const th = mk(320, Math.round(320 * doc.h / doc.w)), x = th.getContext('2d');
      x.scale(th.width / doc.w, th.height / doc.h);
      A.drawFrame(x, doc, Math.min(cur.f, doc.len - 1), {});
      if (doc.paper === 'none') { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, doc.w, doc.h); }
      DB.put({ id: doc.id, name: doc.name, date: Date.now(), thumb: th.toDataURL('image/jpeg', 0.8) }, data, (ok) => { if (ok == null) unsaved = true; });
      unsaved = false;
    } catch (e) { /* storage full or blocked: keep going */ }
  }
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  function loadProject(id, fallback) {
    busy(true, 'OPENING...');
    DB.get(id, (data) => {
      if (!data) { busy(false); if (fallback) fallback(); else toast('COULDN\'T OPEN IT'); return; }
      A.deserialize(data, (d) => {
        busy(false);
        if (d.ease) A.defaultEase = d.ease;
        startDoc(d);
      });
    });
  }

  // ================================================================ export
  function deliver(blob, name) {
    const kept = MickleGallery.keep(blob, name);
    const file = (() => { try { return new File([blob], name, { type: blob.type }); } catch (e) { return null; } })();
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) {
      navigator.share({ files: [file], title: doc.name }).catch(() => {});
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('SAVED ' + esc(name), 2200);
    kept.then((ok) => { if (ok) toast('SAVED ' + esc(name) + ' -- IT\'S IN THE GALLERY TOO', 3000); });
  }
  const fname = (ext) => (doc.name || 'animation').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + ext;
  function renderFrameTo(x, f, w, h) {
    x.save(); x.setTransform(w / doc.w, 0, 0, h / doc.h, 0, 0);
    x.fillStyle = doc.paper === 'none' ? '#ffffff' : doc.paper; x.fillRect(0, 0, doc.w, doc.h);
    A.drawFrame(x, doc, f, { noPaper: true });
    x.restore();
  }
  function exportPNG() {
    const c = mk(doc.w, doc.h), x = c.getContext('2d');
    if (doc.paper !== 'none') { x.fillStyle = doc.paper; x.fillRect(0, 0, doc.w, doc.h); }
    A.drawFrame(x, doc, cur.f, { noPaper: true });
    c.toBlob((b) => b && deliver(b, fname('-frame-' + (cur.f + 1) + '.png')), 'image/png');
  }
  function exportSheet() {
    const n = doc.len, cols = Math.ceil(Math.sqrt(n * doc.h / doc.w)), rows = Math.ceil(n / cols);
    const k = Math.min(1, 4096 / (cols * doc.w), 4096 / (rows * doc.h)), w = Math.round(doc.w * k), h = Math.round(doc.h * k);
    const c = mk(cols * w, rows * h), x = c.getContext('2d');
    if (doc.layers.some((L) => L.kind === 'pixel')) x.imageSmoothingEnabled = false;
    for (let f = 0; f < n; f++) {
      x.save(); x.translate((f % cols) * w, Math.floor(f / cols) * h); x.scale(k, k);
      if (doc.paper !== 'none') { x.fillStyle = doc.paper; x.fillRect(0, 0, doc.w, doc.h); }
      A.drawFrame(x, doc, f, { noPaper: true }); x.restore();
    }
    c.toBlob((b) => b && deliver(b, fname('-frames.png')), 'image/png');
  }
  function exportVideo() {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { toast('THIS BROWSER CAN\'T MAKE VIDEOS -- TRY 🎞 ALL FRAMES', 3000); return; }
    stopPlay();
    const w = doc.w & ~1, h = doc.h & ~1, c = mk(w, h), x = c.getContext('2d');
    const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const type = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    renderFrameTo(x, 0, w, h);
    let stream;
    try { stream = c.captureStream(doc.fps); } catch (e) { toast('THIS BROWSER CAN\'T MAKE VIDEOS'); return; }
    let rec;
    try { rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 8e6 } : { videoBitsPerSecond: 8e6 }); } catch (e) { toast('THIS BROWSER CAN\'T MAKE VIDEOS'); return; }
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      const mt = rec.mimeType || type || 'video/webm';
      // a browser that can only record WebM gets it turned into an MP4, which plays everywhere
      MickleMp4.from(new Blob(chunks, { type: mt }), 8e6, (p) => busy(true, '🎬 TURNING IT INTO AN MP4... ' + Math.round(p * 100) + '%')).then((b) => {
        busy(false);
        deliver(b, fname(/mp4/.test(b.type) ? '.mp4' : '.webm'));
      });
    };
    const loops = Math.max(1, Math.ceil(3 * doc.fps / doc.len)), total = doc.len * loops;
    let i = 0;
    busy(true, '🎬 MAKING YOUR VIDEO...');
    rec.start(200);
    const t0 = performance.now();
    const step = () => {
      if (i >= total) { setTimeout(() => rec.stop(), 1000 / doc.fps + 60); return; }
      renderFrameTo(x, i % doc.len, w, h);
      $('#busy').textContent = '🎬 MAKING YOUR VIDEO... ' + Math.round(i / total * 100) + '%';
      i++;
      setTimeout(step, Math.max(0, t0 + i * 1000 / doc.fps - performance.now()));
    };
    step();
  }

  // ================================================================ the loop
  function loop(now) {
    requestAnimationFrame(loop);
    if (!doc) return;            // still opening the saved animation
    padTick();
    playTick(now);
    if (camera && camera.L === layer() && !playing) needDraw = true;
    if (needDraw) draw();
    if (tlDirty) drawTL();
  }

  // ================================================================ start
  function boot() {
    fit();
    const id = (() => { try { return localStorage.getItem('dreamImation.current'); } catch (e) { return null; } })();
    const fresh = () => { startDoc(makeStarter('drawn')); setTimeout(() => openSheet('sNew'), 200); };
    if (id) loadProject(id, fresh); else fresh();
    requestAnimationFrame(loop);
  }
  window.DreamImationDebug = { A, get doc() { return doc; }, cur, S, V, act: onAct, setTool, setFrame, frameAct, undo, redo, startDoc, makeStarter, fitView };
  boot();
})();
