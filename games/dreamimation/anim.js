// DreamImation engine (window.DreamAnim). Plain script, no modules, runs from file://.
//
// A project ("doc") is a board of w x h pixels, a frame rate and a stack of layers (bottom first).
// Layer kinds:
//   paint   raster drawings (pencil, ink, marker, brush, airbrush, watercolour, smudge, eraser, fill)
//   pixel   low-res raster drawings (pw x ph cells) shown with hard square pixels
//   vector  shapes made of points (freehand, line, box, ellipse); can MORPH into the next drawing
//   puppet  cut-out pieces on pins (a rig); pieces turn round their pins, posed with keyframes
//   photo   stop-motion photos (camera or imported pictures)
// Cel layers (paint / pixel / vector / photo) hold drawings ("cels"): { f: first frame, len: frames it is held }.
// A layer's SHOW mode is its persistence: 'frames' (each frame looks up its cel), 'all' (one drawing for the whole
// show -- backgrounds) or 'cycle' (its frames loop every layer.cycle frames -- rain, a walk cycle under a long shot).
// Every layer also has a transform (move / turn / size / see-through) animated by keyframes with curves: tracks
// { p: [x,y] offset, r: radians, s: scale, o: opacity }, each a sorted list of { f, v, e } where e is the ease of the
// segment that starts at that key: a preset name or a cubic bezier [x1, y1, x2, y2]. Position keys follow a smooth
// Catmull-Rom motion path. Puppet pieces have their own r / s tracks.
(function () {
  'use strict';
  const D = {};
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; }
  let uidN = 1;
  const nid = () => (uidN++).toString(36) + Math.random().toString(36).slice(2, 7);
  D.mk = mk; D.nid = nid; D.clamp = clamp;

  // ================================================================ curves
  // preset eases are cubic beziers (so the curve editor can show and bend them) except bounce / elastic / hold
  const EASES = {
    linear: [0, 0, 1, 1], smooth: [0.42, 0, 0.58, 1], in: [0.55, 0, 1, 0.45], out: [0, 0.55, 0.45, 1],
    overshoot: [0.3, 1.5, 0.6, 1], anticipate: [0.5, -0.45, 0.75, 1], bounce: 'bounce', elastic: 'elastic', hold: 'hold',
  };
  const EASE_NAMES = { linear: 'EVEN', smooth: 'SMOOTH', in: 'SPEED UP', out: 'SLOW DOWN', overshoot: 'OVERSHOOT',
    anticipate: 'WIND UP', bounce: 'BOUNCE', elastic: 'BOING', hold: 'HOLD (POP)', custom: 'MY CURVE' };
  function bez(x1, y1, x2, y2, x) {
    // solve bx(t) = x, return by(t)
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const xt = ((ax * t + bx) * t + cx) * t - x, d = (3 * ax * t + 2 * bx) * t + cx;
      if (Math.abs(xt) < 1e-5) break;
      if (Math.abs(d) < 1e-6) break;
      t -= xt / d;
    }
    if (t < 0 || t > 1 || Math.abs(((ax * t + bx) * t + cx) * t - x) > 1e-3) {
      let lo = 0, hi = 1; t = x;
      for (let i = 0; i < 30; i++) { const xt = ((ax * t + bx) * t + cx) * t; if (xt < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    }
    return ((ay * t + by) * t + cy) * t;
  }
  function bounce(t) {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  }
  function ease(e, t) {
    t = clamp(t, 0, 1);
    if (!e) e = 'smooth';
    let b = typeof e === 'string' ? EASES[e] : e;
    if (b === undefined) b = EASES.smooth;
    if (b === 'bounce') return bounce(t);
    if (b === 'elastic') return t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -9 * t) * Math.sin((t * 10 - 0.75) * TAU / 3) + 1;
    if (b === 'hold') return t < 1 ? 0 : 1;
    return bez(b[0], b[1], b[2], b[3], t);
  }
  D.EASES = EASES; D.EASE_NAMES = EASE_NAMES; D.ease = ease;
  D.easeBez = (e) => { const b = typeof e === 'string' ? EASES[e] : e; return Array.isArray(b) ? b : null; };

  // ================================================================ keyframe tracks
  function keyIndex(tr, f) { for (let i = 0; i < tr.length; i++) if (tr[i].f === f) return i; return -1; }
  function setKey(tr, f, v, e) {
    const i = keyIndex(tr, f);
    if (i >= 0) { tr[i].v = v; if (e) tr[i].e = e; return tr[i]; }
    // a new key takes the ease of the segment it splits
    let pe = D.defaultEase;
    for (const k of tr) if (k.f < f) pe = k.e || pe;
    const k = { f, v, e: e || pe };
    tr.push(k); tr.sort((a, b) => a.f - b.f);
    return k;
  }
  D.defaultEase = 'smooth';
  function seg(tr, f) {
    // [key before or at f, key after] -- null when there is no segment
    if (!tr || !tr.length) return null;
    if (f <= tr[0].f) return [tr[0], null, 0];
    for (let i = 0; i < tr.length - 1; i++) if (f < tr[i + 1].f) return [tr[i], tr[i + 1], i];
    return [tr[tr.length - 1], null, tr.length - 1];
  }
  function value(tr, f, def) {
    const s = seg(tr, f);
    if (!s) return def;
    const [a, b] = s;
    if (!b) return a.v;
    const u = ease(a.e, (f - a.f) / (b.f - a.f));
    return lerp(a.v, b.v, u);
  }
  // position: a Catmull-Rom path through the keys, travelled with each segment's ease
  function crPt(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return [0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)];
  }
  function pathAt(tr, i, u) {
    const p1 = tr[i].v, p2 = tr[i + 1].v, p0 = (tr[i - 1] || tr[i]).v, p3 = (tr[i + 2] || tr[i + 1]).v;
    return crPt(p0, p1, p2, p3, u);
  }
  function value2(tr, f, def) {
    const s = seg(tr, f);
    if (!s) return def;
    const [a, b, i] = s;
    if (!b) return a.v;
    return pathAt(tr, i, ease(a.e, (f - a.f) / (b.f - a.f)));
  }
  D.setKey = setKey; D.keyIndex = keyIndex; D.value = value; D.value2 = value2; D.pathAt = pathAt; D.seg = seg;

  // ================================================================ the document
  function newLayer(kind, o) {
    o = o || {};
    const L = {
      id: nid(), kind, name: o.name || kind.toUpperCase(), visible: true, locked: false, opacity: 1, ghost: true,
      mode: o.mode || 'frames', cycle: o.cycle || 8, step: o.step || 2,
      cels: [], tf: { p: [], r: [], s: [], o: [] },
    };
    if (kind === 'pixel') { L.pw = o.pw || 64; L.ph = o.ph || 36; }
    if (kind === 'puppet') { L.mode = 'all'; L.rig = { pieces: [] }; }
    return L;
  }
  function newDoc(w, h, o) {
    o = o || {};
    return { id: nid(), name: o.name || 'MY ANIMATION', w, h, fps: o.fps || 12, len: o.len || 24, loop: true,
      paper: o.paper || '#ffffff', layers: [], made: Date.now() };
  }
  D.newLayer = newLayer; D.newDoc = newDoc;

  // the frame a layer looks at for doc frame f
  function layerFrame(L, f) {
    if (L.mode === 'all') return 0;
    if (L.mode === 'cycle') { const n = Math.max(1, L.cycle | 0); return ((f % n) + n) % n; }
    return f;
  }
  function celIndexAt(L, f) {
    const lf = layerFrame(L, f), c = L.cels;
    if (L.mode === 'all') return c.length ? 0 : -1;
    for (let i = 0; i < c.length; i++) if (lf >= c[i].f && lf < c[i].f + c[i].len) return i;
    return -1;
  }
  function celAt(L, f) { const i = celIndexAt(L, f); return i >= 0 ? L.cels[i] : null; }
  function layerEnd(L) {
    let e = 0;
    if (L.mode === 'frames') for (const c of L.cels) e = Math.max(e, c.f + c.len);
    for (const k of ['p', 'r', 's', 'o']) for (const q of L.tf[k]) e = Math.max(e, q.f + 1);
    if (L.rig) for (const pc of L.rig.pieces) for (const k of ['r', 's']) for (const q of pc[k]) e = Math.max(e, q.f + 1);
    return e;
  }
  D.layerFrame = layerFrame; D.celAt = celAt; D.celIndexAt = celIndexAt; D.layerEnd = layerEnd;

  function newCelData(doc, L) {
    if (L.kind === 'paint' || L.kind === 'photo') return { cv: mk(doc.w, doc.h) };
    if (L.kind === 'pixel') return { cv: mk(L.pw, L.ph) };
    if (L.kind === 'vector') return { shapes: [], morph: null };
    return {};
  }
  // put a new drawing at frame f (cutting a held drawing there, pushing nothing); returns it
  function addCel(doc, L, f, len, data) {
    if (L.mode === 'all') {
      if (L.cels.length) return L.cels[0];
      const c = Object.assign({ id: nid(), f: 0, len: 1 }, data || newCelData(doc, L));
      L.cels.push(c); return c;
    }
    f = layerFrame(L, f);
    len = Math.max(1, len || L.step || 1);
    const i = celIndexAt(L, f);
    if (i >= 0) {
      const o = L.cels[i];
      if (o.f === f) return o;
      // cut the held drawing at f: the new one gets what was left of the hold
      const rest = o.f + o.len - f;
      o.len = f - o.f;
      len = rest;
    } else {
      // up to the next drawing at most
      let nxt = Infinity;
      for (const c of L.cels) if (c.f > f) nxt = Math.min(nxt, c.f);
      len = Math.min(len, nxt - f);
    }
    const c = Object.assign({ id: nid(), f, len }, data || newCelData(doc, L));
    L.cels.push(c); L.cels.sort((a, b) => a.f - b.f);
    return c;
  }
  // grow / shrink a drawing's hold, sliding the drawings after it
  function hold(L, cel, d) {
    const nl = Math.max(1, cel.len + d), dd = nl - cel.len;
    if (!dd) return 0;
    for (const c of L.cels) if (c.f > cel.f) c.f += dd;
    for (const k of ['p', 'r', 's', 'o']) for (const q of L.tf[k]) if (q.f > cel.f) q.f += dd;
    cel.len = nl;
    return dd;
  }
  function removeCel(L, cel, close) {
    const i = L.cels.indexOf(cel);
    if (i < 0) return;
    L.cels.splice(i, 1);
    if (close) for (const c of L.cels) if (c.f > cel.f) c.f -= cel.len;
  }
  function cloneCelData(doc, L, c) {
    if (L.kind === 'vector') return { shapes: JSON.parse(JSON.stringify(c.shapes)), morph: c.morph };
    if (c.cv) { const n = mk(c.cv.width, c.cv.height); n.getContext('2d').drawImage(c.cv, 0, 0); return { cv: n }; }
    return newCelData(doc, L);
  }
  D.addCel = addCel; D.hold = hold; D.removeCel = removeCel; D.cloneCelData = cloneCelData; D.newCelData = newCelData;

  // ================================================================ transforms
  // 2D affine matrices as [a, b, c, d, e, f] (canvas order)
  const M = {
    id: () => [1, 0, 0, 1, 0, 0],
    mul: (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]],
    inv: (m) => { const d = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; },
    ap: (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]],
    trs: (tx, ty, r, s, px, py) => {
      // translate(px+tx, py+ty) rotate(r) scale(s) translate(-px, -py)
      const c = Math.cos(r) * s, si = Math.sin(r) * s;
      return [c, si, -si, c, px + tx - (c * px - si * py), py + ty - (si * px + c * py)];
    },
  };
  D.M = M;
  function layerTF(doc, L, f) {
    const p = value2(L.tf.p, f, [0, 0]), r = value(L.tf.r, f, 0), s = value(L.tf.s, f, 1);
    const pv = L.pivot || [doc.w / 2, doc.h / 2];
    return M.trs(p[0], p[1], r, s, pv[0], pv[1]);
  }
  function layerAlpha(L, f) { return clamp(value(L.tf.o, f, 1), 0, 1) * L.opacity; }
  D.layerTF = layerTF; D.layerAlpha = layerAlpha;

  // ---- puppets: each piece is a drawing (board-sized canvas) on a pin, joined to a parent piece
  function pieceById(L, id) { for (const p of L.rig.pieces) if (p.id === id) return p; return null; }
  function newPiece(doc, L, name) {
    const p = { id: nid(), name: name || ('PIECE ' + (L.rig.pieces.length + 1)), parent: null, px: doc.w / 2, py: doc.h / 2,
      cv: mk(doc.w, doc.h), r: [], s: [], box: null };
    L.rig.pieces.push(p);
    return p;
  }
  // world matrix of every piece at frame f (overrides: { id: { r } } for live posing)
  function poseMats(doc, L, f, base, rest) {
    const out = {}, pcs = L.rig.pieces;
    base = base || layerTF(doc, L, f);
    function mat(p, depth) {
      if (out[p.id]) return out[p.id];
      if (depth > 40) return base;
      const par = p.parent ? pieceById(L, p.parent) : null;
      const pm = par ? mat(par, depth + 1) : base;
      const m = rest ? pm : M.mul(pm, M.trs(0, 0, value(p.r, f, 0), value(p.s, f, 1), p.px, p.py));
      out[p.id] = m;
      return m;
    }
    for (const p of pcs) mat(p, 0);
    return out;
  }
  function isAncestor(L, a, b) { // is a an ancestor of b?
    let p = pieceById(L, b.parent), n = 0;
    while (p && n++ < 50) { if (p === a) return true; p = pieceById(L, p.parent); }
    return false;
  }
  D.newPiece = newPiece; D.pieceById = pieceById; D.poseMats = poseMats; D.isAncestor = isAncestor;
  // bounding box of a piece's ink (in its own board coords), cached in p.box until it is redrawn
  function inkBox(cv) {
    const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    const st = Math.max(1, Math.round(Math.min(w, h) / 270));
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) if (d[(y * w + x) * 4 + 3] > 8) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x: x0 - st, y: y0 - st, w: x1 - x0 + st * 2, h: y1 - y0 + st * 2 };
  }
  D.inkBox = inkBox;
  // which piece is under a board point (top-most first)? uses the ink's alpha
  function pieceAt(doc, L, f, x, y, mats) {
    mats = mats || poseMats(doc, L, f);
    const pcs = L.rig.pieces;
    for (let i = pcs.length - 1; i >= 0; i--) {
      const p = pcs[i], q = M.ap(M.inv(mats[p.id]), x, y);
      const qx = Math.round(q[0]), qy = Math.round(q[1]);
      if (qx < 0 || qy < 0 || qx >= p.cv.width || qy >= p.cv.height) continue;
      // a little search ring so thin lines are easy to grab
      const r = 6, d = p.cv.getContext('2d').getImageData(Math.max(0, qx - r), Math.max(0, qy - r), r * 2 + 1, r * 2 + 1).data;
      for (let j = 3; j < d.length; j += 4) if (d[j] > 20) return p;
    }
    return null;
  }
  D.pieceAt = pieceAt;

  // ================================================================ vector shapes
  // shape: { pts: [x, y, w, ...] (w = width factor 0..1.5), w: line width, col, fill: colour|null, closed, a: alpha }
  function smoothPath(ctx, pts, closed) {
    const n = pts.length / 3;
    ctx.beginPath();
    if (n === 1) { ctx.moveTo(pts[0], pts[1]); ctx.lineTo(pts[0] + 0.01, pts[1]); return; }
    if (closed && n > 2) {
      const mx = (pts[(n - 1) * 3] + pts[0]) / 2, my = (pts[(n - 1) * 3 + 1] + pts[1]) / 2;
      ctx.moveTo(mx, my);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        ctx.quadraticCurveTo(pts[i * 3], pts[i * 3 + 1], (pts[i * 3] + pts[j * 3]) / 2, (pts[i * 3 + 1] + pts[j * 3 + 1]) / 2);
      }
      ctx.closePath();
      return;
    }
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(pts[i * 3], pts[i * 3 + 1], (pts[i * 3] + pts[i * 3 + 3]) / 2, (pts[i * 3 + 1] + pts[i * 3 + 4]) / 2);
    ctx.lineTo(pts[(n - 1) * 3], pts[(n - 1) * 3 + 1]);
  }
  function drawShape(ctx, s) {
    const pts = s.pts, n = pts.length / 3;
    if (!n) return;
    ctx.save();
    ctx.globalAlpha *= s.a == null ? 1 : s.a;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (s.fill && n > 2) { smoothPath(ctx, pts, true); ctx.fillStyle = s.fill; ctx.fill(); }
    if (s.w > 0 && s.col) {
      let even = true;
      for (let i = 1; i < n; i++) if (Math.abs(pts[i * 3 + 2] - pts[2]) > 0.05) { even = false; break; }
      ctx.strokeStyle = s.col;
      if (even || s.closed) { smoothPath(ctx, pts, s.closed); ctx.lineWidth = s.w * (pts[2] || 1); ctx.stroke(); }
      else {
        // pressure lines: little curved pieces, each as wide as its point says
        ctx.fillStyle = s.col;
        let px = pts[0], py = pts[1];
        for (let i = 1; i < n; i++) {
          const x = pts[i * 3], y = pts[i * 3 + 1];
          const nx = i < n - 1 ? (x + pts[i * 3 + 3]) / 2 : x, ny = i < n - 1 ? (y + pts[i * 3 + 4]) / 2 : y;
          ctx.beginPath(); ctx.moveTo(px, py);
          if (i < n - 1) ctx.quadraticCurveTo(x, y, nx, ny); else ctx.lineTo(x, y);
          ctx.lineWidth = Math.max(0.5, s.w * pts[i * 3 + 2]); ctx.stroke();
          px = nx; py = ny;
        }
      }
    }
    ctx.restore();
  }
  function shapePath2D(s) {
    const p = new Path2D(), pts = s.pts, n = pts.length / 3;
    if (!n) return p;
    if (s.closed || s.fill) {
      p.moveTo(pts[0], pts[1]);
      for (let i = 1; i < n; i++) p.lineTo(pts[i * 3], pts[i * 3 + 1]);
      p.closePath();
    }
    return p;
  }
  function distSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = clamp(t, 0, 1);
    const x = ax + dx * t - px, y = ay + dy * t - py;
    return Math.sqrt(x * x + y * y);
  }
  let hitCtx = null;
  function shapeHit(s, x, y, tol) {
    const pts = s.pts, n = pts.length / 3;
    for (let i = 0; i < n - 1; i++) if (distSeg(x, y, pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 3], pts[i * 3 + 4]) < tol + s.w / 2) return true;
    if (s.closed && n > 2 && distSeg(x, y, pts[(n - 1) * 3], pts[(n - 1) * 3 + 1], pts[0], pts[1]) < tol + s.w / 2) return true;
    if (n === 1 && Math.hypot(x - pts[0], y - pts[1]) < tol + s.w / 2) return true;
    if (s.fill && n > 2) {
      if (!hitCtx) hitCtx = mk(2, 2).getContext('2d');
      if (hitCtx.isPointInPath(shapePath2D(s), x, y)) return true;
    }
    return false;
  }
  function shapeBox(s) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < s.pts.length; i += 3) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // Ramer-Douglas-Peucker: drop the points a freehand line doesn't need
  function simplify(pts, tol) {
    const n = pts.length / 3;
    if (n < 3) return pts.slice();
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
    const st = [[0, n - 1]];
    while (st.length) {
      const [a, b] = st.pop();
      let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = distSeg(pts[i * 3], pts[i * 3 + 1], pts[a * 3], pts[a * 3 + 1], pts[b * 3], pts[b * 3 + 1])
          + Math.abs(pts[i * 3 + 2] - (pts[a * 3 + 2] + pts[b * 3 + 2]) / 2) * 6;
        if (d > md) { md = d; mi = i; }
      }
      if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    const o = [];
    for (let i = 0; i < n; i++) if (keep[i]) o.push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
    return o;
  }
  // points evenly spaced along a shape (for morphing two drawings into each other)
  function resample(s, N) {
    const pts = s.pts, n = pts.length / 3, out = new Array(N * 3);
    if (n === 1) { for (let i = 0; i < N; i++) { out[i * 3] = pts[0]; out[i * 3 + 1] = pts[1]; out[i * 3 + 2] = pts[2]; } return out; }
    const segs = s.closed ? n : n - 1, L = [0];
    for (let i = 0; i < segs; i++) { const j = (i + 1) % n; L.push(L[i] + Math.hypot(pts[j * 3] - pts[i * 3], pts[j * 3 + 1] - pts[i * 3 + 1])); }
    const tot = L[segs] || 1;
    let k = 0;
    for (let q = 0; q < N; q++) {
      const d = tot * q / (s.closed ? N : N - 1);
      while (k < segs - 1 && L[k + 1] < d) k++;
      const t = clamp((d - L[k]) / ((L[k + 1] - L[k]) || 1), 0, 1), j = (k + 1) % n;
      out[q * 3] = lerp(pts[k * 3], pts[j * 3], t); out[q * 3 + 1] = lerp(pts[k * 3 + 1], pts[j * 3 + 1], t); out[q * 3 + 2] = lerp(pts[k * 3 + 2], pts[j * 3 + 2], t);
    }
    return out;
  }
  function hexRGB(h) {
    if (!h) return null;
    if (h[0] === '#') { const v = parseInt(h.length === 4 ? h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h.slice(1, 7), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; }
    return [0, 0, 0];
  }
  const rgbHex = (c) => '#' + c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  function mixHex(a, b, t) { const x = hexRGB(a), y = hexRGB(b); if (!x) return t < 0.5 ? a : b; if (!y) return t < 0.5 ? a : b; return rgbHex([lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)]); }
  D.hexRGB = hexRGB; D.rgbHex = rgbHex; D.mixHex = mixHex;
  function morphShapes(A, B, t) {
    const out = [], n = Math.max(A.length, B.length);
    for (let i = 0; i < n; i++) {
      const a = A[i], b = B[i];
      if (a && b) {
        const N = Math.max(12, Math.min(160, Math.max(a.pts.length, b.pts.length) / 3 * 2 | 0));
        const pa = resample(a, N), pb = resample(b, N), p = new Array(pa.length);
        for (let j = 0; j < p.length; j++) p[j] = lerp(pa[j], pb[j], t);
        out.push({ pts: p, w: lerp(a.w, b.w, t), col: mixHex(a.col, b.col, t), fill: a.fill || b.fill ? mixHex(a.fill || b.fill, b.fill || a.fill, t) : null,
          closed: t < 0.5 ? a.closed : b.closed, a: lerp(a.a == null ? 1 : a.a, b.a == null ? 1 : b.a, t) });
      } else if (a) out.push(Object.assign({}, a, { a: (a.a == null ? 1 : a.a) * (1 - t) }));
      else out.push(Object.assign({}, b, { a: (b.a == null ? 1 : b.a) * t }));
    }
    return out;
  }
  D.drawShape = drawShape; D.shapeHit = shapeHit; D.shapeBox = shapeBox; D.simplify = simplify; D.smoothPath = smoothPath;
  // the shapes a vector layer shows at frame f (morphing into the next drawing when the cel says so)
  function vectorShapes(L, f) {
    const i = celIndexAt(L, f);
    if (i < 0) return null;
    const c = L.cels[i];
    if (c.morph && L.mode !== 'all') {
      const nx = L.cels[i + 1] || (L.mode === 'cycle' && L.cels[0] !== c ? L.cels[0] : null);
      if (nx && (nx.f === c.f + c.len || L.mode === 'cycle')) {
        const lf = layerFrame(L, f), t = ease(c.morph, (lf - c.f) / c.len);
        if (t > 0) return morphShapes(c.shapes, nx.shapes, t);
      }
    }
    return c.shapes;
  }
  D.vectorShapes = vectorShapes;

  // ================================================================ drawing a frame
  // draws layer L at frame f into ctx (which is set to board coordinates). opts.live = { L, cel, cv, op, a } shows a
  // stroke in progress; opts.camera = a video element shown in place of the photo layer's frame.
  function drawLayer(ctx, doc, L, f, opts) {
    opts = opts || {};
    const a = layerAlpha(L, f);
    if (a <= 0.003) return;
    const m = layerTF(doc, L, f);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    if (L.kind === 'puppet') {
      const mats = poseMats(doc, L, f, M.id(), opts.rest === L);
      for (const p of L.rig.pieces) {
        const pm = mats[p.id];
        ctx.save(); ctx.transform(pm[0], pm[1], pm[2], pm[3], pm[4], pm[5]);
        ctx.drawImage(p.cv, 0, 0);
        const lv = opts.live;
        if (lv && lv.piece === p) { ctx.globalAlpha *= lv.a; ctx.globalCompositeOperation = lv.op; ctx.drawImage(lv.cv, 0, 0); }
        ctx.restore();
      }
    } else if (L.kind === 'photo' && opts.camera && opts.camera.L === L) {
      coverDraw(ctx, opts.camera.video, doc.w, doc.h, opts.camera.mirror);
    } else {
      const cel = celAt(L, f);
      if (L.kind === 'vector') {
        const sh = vectorShapes(L, f);
        if (sh) for (const s of sh) drawShape(ctx, s);
        const lv = opts.live;
        if (lv && lv.L === L && lv.shape) drawShape(ctx, lv.shape);
      } else if (cel && cel.cv) {
        if (L.kind === 'pixel') { ctx.imageSmoothingEnabled = false; ctx.drawImage(cel.cv, 0, 0, doc.w, doc.h); ctx.imageSmoothingEnabled = true; }
        else ctx.drawImage(cel.cv, 0, 0);
        const lv = opts.live;
        if (lv && lv.L === L && lv.cel === cel && lv.cv) { ctx.globalAlpha *= lv.a; ctx.globalCompositeOperation = lv.op; ctx.drawImage(lv.cv, 0, 0); }
      }
    }
    ctx.restore();
  }
  function coverDraw(ctx, img, w, h, mirror) {
    const iw = img.videoWidth || img.naturalWidth || img.width, ih = img.videoHeight || img.naturalHeight || img.height;
    if (!iw || !ih) return;
    const k = Math.max(w / iw, h / ih), dw = iw * k, dh = ih * k;
    ctx.save();
    if (mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
  }
  D.coverDraw = coverDraw;
  function drawFrame(ctx, doc, f, opts) {
    opts = opts || {};
    if (!opts.noPaper) { ctx.fillStyle = doc.paper; ctx.fillRect(0, 0, doc.w, doc.h); }
    for (const L of doc.layers) {
      if (!L.visible && !opts.all) continue;
      if (opts.only && opts.only !== L) continue;
      drawLayer(ctx, doc, L, f, opts);
    }
  }
  D.drawLayer = drawLayer; D.drawFrame = drawFrame;

  // the frames to show as ghosts (onion skin) round frame f, nearest first: for drawings it's the drawings before and
  // after (a held drawing looks the same on every frame it's held), for moving things it's every few frames
  function ghostFrames(doc, L, f, dir, count) {
    const out = [];
    const moving = L.kind === 'puppet' || L.tf.p.length > 1 || L.tf.r.length > 1 || L.tf.s.length > 1 ||
      (L.kind === 'vector' && L.cels.some((c) => c.morph));
    if (L.mode !== 'frames' && !moving) return out;
    if (moving || !L.cels.length) {
      const st = Math.max(1, L.step || 1);
      for (let k = 1; k <= count; k++) {
        const g = f + dir * k * st;
        if (g < 0 || g >= doc.len) { if (!doc.loop) break; out.push(((g % doc.len) + doc.len) % doc.len); } else out.push(g);
      }
      return out;
    }
    let i = celIndexAt(L, f);
    if (i < 0) {
      // between drawings: the nearest ones on each side
      const lf = layerFrame(L, f);
      i = dir < 0 ? L.cels.filter((c) => c.f + c.len <= lf).length : L.cels.filter((c) => c.f <= lf).length - 1;
      for (let k = 0; k < count; k++) { const c = L.cels[i + dir * k]; if (!c) break; out.push(c.f); }
      return out;
    }
    for (let k = 1; k <= count; k++) {
      let j = i + dir * k;
      if (j < 0 || j >= L.cels.length) { if (!doc.loop || L.cels.length < 3) break; j = ((j % L.cels.length) + L.cels.length) % L.cels.length; if (j === i) break; }
      out.push(L.cels[j].f);
    }
    return out;
  }
  D.ghostFrames = ghostFrames;

  // ================================================================ raster brushes
  // A stroke draws into a target canvas through a matrix (board -> target pixels), so you can paint on a layer that has
  // been moved / turned, or on a posed puppet piece. Some media draw into a scratch canvas first (marker = even ink in
  // one pass, watercolour = a see-through wash with dark drying edges) and are laid down when the stroke ends.
  const BRUSHES = {
    pencil: { name: 'PENCIL', icon: '✏️', size: 4, alpha: 0.85, min: 1, max: 24 },
    ink: { name: 'INK PEN', icon: '🖋️', size: 6, alpha: 1, min: 1, max: 60 },
    marker: { name: 'MARKER', icon: '🖍️', size: 18, alpha: 0.6, min: 4, max: 120, scratch: 'multiply' },
    brush: { name: 'PAINT BRUSH', icon: '🖌️', size: 24, alpha: 1, min: 2, max: 200 },
    air: { name: 'AIRBRUSH', icon: '💨', size: 60, alpha: 0.5, min: 8, max: 400 },
    water: { name: 'WATERCOLOR', icon: '💧', size: 40, alpha: 0.5, min: 6, max: 300, scratch: 'source-over' },
    smudge: { name: 'SMUDGE', icon: '👆', size: 30, alpha: 0.7, min: 4, max: 200 },
    eraser: { name: 'ERASER', icon: '🧽', size: 30, alpha: 1, min: 2, max: 300 },
  };
  D.BRUSHES = BRUSHES;
  const tipCache = {};
  function tip(col, hard) {
    const k = col + '|' + hard;
    if (tipCache[k]) return tipCache[k];
    const S = 64, c = mk(S, S), x = c.getContext('2d'), g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    const rgb = hexRGB(col) || [0, 0, 0], s = 'rgba(' + rgb.join(',') + ',';
    g.addColorStop(0, s + '1)'); g.addColorStop(clamp(hard, 0, 0.98), s + '1)'); g.addColorStop(1, s + '0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    const keys = Object.keys(tipCache); if (keys.length > 60) delete tipCache[keys[0]];
    return (tipCache[k] = c);
  }
  // grain for the pencil and the watercolour (a fixed noise tile)
  let grainC = null;
  function grain() {
    if (grainC) return grainC;
    grainC = mk(128, 128);
    const x = grainC.getContext('2d'), im = x.createImageData(128, 128);
    let s = 12345;
    const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000) / 1000; };
    for (let i = 0; i < 128 * 128; i++) { const v = r(); im.data[i * 4 + 3] = v > 0.55 ? 255 * (v - 0.55) / 0.45 : 0; }
    x.putImageData(im, 0, 0);
    return grainC;
  }
  function beginStroke(target, mat, tool, col, size, alpha, o) {
    o = o || {};
    const B = BRUSHES[tool];
    const st = { target, ctx: target.getContext('2d'), mat, tool, col, size, alpha, last: null, acc: 0, pts: 0, box: null, pressure: !!o.pressure };
    if (B.scratch) {
      st.scr = mk(target.width, target.height); st.sctx = st.scr.getContext('2d');
      st.op = B.scratch; st.a = tool === 'water' ? alpha * 0.55 : alpha;
    }
    if (tool === 'smudge') { st.carry = null; }
    return st;
  }
  function grow(st, x, y, r) {
    // keep the changed area in target pixels (for undo)
    const p = M.ap(st.mat, x, y), sc = Math.hypot(st.mat[0], st.mat[1]) || 1, rr = r * sc + 3;
    const b = st.box;
    if (!b) st.box = { x0: p[0] - rr, y0: p[1] - rr, x1: p[0] + rr, y1: p[1] + rr };
    else { b.x0 = Math.min(b.x0, p[0] - rr); b.y0 = Math.min(b.y0, p[1] - rr); b.x1 = Math.max(b.x1, p[0] + rr); b.y1 = Math.max(b.y1, p[1] + rr); }
  }
  function useMat(ctx, m) { ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); }
  function stamp(st, x, y, pr) {
    const c = st.sctx || st.ctx, t = st.tool, r = Math.max(0.5, st.size * (st.pressure ? 0.25 + 0.75 * pr : 1) / 2);
    grow(st, x, y, r * (t === 'smudge' ? 1.5 : 1));
    if (t === 'pencil') {
      // graphite: a few specks inside the tip, lighter with light pressure
      const n = Math.max(2, r * r * 0.9 | 0);
      c.fillStyle = st.col; c.globalAlpha = st.alpha * (st.pressure ? 0.3 + 0.7 * pr : 0.8);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * r;
        const s = 0.6 + Math.random() * 0.9;
        c.fillRect(x + Math.cos(a) * d - s / 2, y + Math.sin(a) * d - s / 2, s, s);
      }
      c.globalAlpha = 1;
      return;
    }
    if (t === 'brush' || t === 'eraser' || t === 'water') {
      const T = tip(t === 'eraser' ? '#000000' : st.col, t === 'water' ? 0.55 : 0.82);
      c.globalCompositeOperation = t === 'eraser' ? 'destination-out' : 'source-over';
      c.globalAlpha = t === 'water' ? 1 : st.alpha * (st.pressure && t === 'brush' ? 0.6 + 0.4 * pr : 1);
      c.drawImage(T, x - r, y - r, r * 2, r * 2);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      return;
    }
    if (t === 'air') {
      c.globalAlpha = st.alpha * 0.09 * (st.pressure ? 0.3 + pr : 1);
      c.drawImage(tip(st.col, 0), x - r, y - r, r * 2, r * 2);
      c.globalAlpha = 1;
      return;
    }
    if (t === 'smudge') smudgeStamp(st, x, y, r);
  }
  function smudgeStamp(st, x, y, r) {
    // carry a little round piece of the picture along with the finger, mixing in what it passes over
    const sc = Math.hypot(st.mat[0], st.mat[1]) || 1, R = Math.max(2, Math.ceil(r * sc)), S = R * 2;
    const p = M.ap(st.mat, x, y), px = Math.round(p[0] - R), py = Math.round(p[1] - R);
    const ctx = st.ctx;
    if (!st.carry || st.carry.width !== S) {
      st.carry = mk(S, S); st.cc = st.carry.getContext('2d'); st.mask = tip('#000000', 0.3);
      st.cc.drawImage(st.target, px, py, S, S, 0, 0, S, S);
      return;
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    // the carried paint, faded at its rim
    const tmp = st.tmp || (st.tmp = mk(S, S)), tx = tmp.getContext('2d');
    tx.globalCompositeOperation = 'copy'; tx.drawImage(st.carry, 0, 0);
    tx.globalCompositeOperation = 'destination-in'; tx.drawImage(st.mask, 0, 0, S, S);
    // a true blend (picture * (1 - k) + carried * k), so smearing never piles up darker than the paint it carries
    const k = st.alpha * 0.6;
    ctx.globalAlpha = k;
    ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(st.mask, px, py, S, S);
    ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(tmp, px, py);
    ctx.restore();
    // pick up some of what's here now
    st.cc.globalAlpha = 0.35; st.cc.drawImage(st.target, px, py, S, S, 0, 0, S, S); st.cc.globalAlpha = 1;
  }
  function moveStroke(st, x, y, pr) {
    if (pr == null) pr = 1;
    const c = st.sctx || st.ctx;
    useMat(c, st.mat);
    if (st.tool === 'smudge') useMat(st.ctx, st.mat);
    if (st.tool === 'ink' || st.tool === 'marker') {
      const w = st.size * (st.pressure ? 0.2 + 0.8 * pr : 1);
      grow(st, x, y, w / 2 + 1);
      c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = st.col;
      c.globalAlpha = st.tool === 'ink' ? st.alpha : 1;
      if (!st.last) { c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fillStyle = st.col; c.fill(); }
      else {
        // a smooth curve through the midpoints, so fast lines don't go corner-y
        const l = st.last, mx = (l.x + x) / 2, my = (l.y + y) / 2;
        c.beginPath(); c.moveTo(l.mx, l.my); c.quadraticCurveTo(l.x, l.y, mx, my);
        c.lineWidth = (l.w + w) / 2; c.stroke();
        st.last = { x, y, mx, my, w, pr }; c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); return;
      }
      st.last = { x, y, mx: x, my: y, w, pr }; c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); return;
    }
    const B = BRUSHES[st.tool];
    const rr = Math.max(0.5, st.size * (st.pressure ? 0.25 + 0.75 * pr : 1) / 2);
    const gap = Math.max(0.5, rr * (st.tool === 'pencil' ? 0.5 : st.tool === 'air' ? 0.25 : st.tool === 'smudge' ? 0.18 : 0.16));
    if (!st.last) { stamp(st, x, y, pr); st.last = { x, y, pr }; }
    else {
      const l = st.last, d = Math.hypot(x - l.x, y - l.y);
      let t = st.acc;
      while (t + gap <= d) {
        t += gap;
        const u = t / d;
        stamp(st, lerp(l.x, x, u), lerp(l.y, y, u), lerp(l.pr, pr, u));
      }
      st.acc = t - d;
      st.last = { x, y, pr };
    }
    void B;
    c.setTransform(1, 0, 0, 1, 0, 0);
    st.ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  // lay the scratch canvas down; returns the changed box in target pixels (or null)
  function endStroke(st) {
    if (st.last && st.tool === 'ink') {
      // finish the last half-segment
      const c = st.ctx, l = st.last;
      useMat(c, st.mat); c.lineCap = 'round'; c.strokeStyle = st.col; c.globalAlpha = st.alpha;
      c.beginPath(); c.moveTo(l.mx, l.my); c.lineTo(l.x, l.y); c.lineWidth = l.w; c.stroke();
      c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0);
    }
    if (st.last && st.tool === 'marker') {
      const c = st.sctx, l = st.last;
      useMat(c, st.mat); c.lineCap = 'round'; c.strokeStyle = st.col;
      c.beginPath(); c.moveTo(l.mx, l.my); c.lineTo(l.x, l.y); c.lineWidth = l.w; c.stroke(); c.setTransform(1, 0, 0, 1, 0, 0);
    }
    if (st.scr) {
      const ctx = st.ctx;
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (st.tool === 'water') waterLay(st);
      else { ctx.globalAlpha = st.a; ctx.globalCompositeOperation = st.op; ctx.drawImage(st.scr, 0, 0); }
      ctx.restore();
    }
    const b = st.box;
    if (!b) return null;
    const W = st.target.width, H = st.target.height;
    const x0 = clamp(Math.floor(b.x0), 0, W), y0 = clamp(Math.floor(b.y0), 0, H), x1 = clamp(Math.ceil(b.x1), 0, W), y1 = clamp(Math.ceil(b.y1), 0, H);
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }
  // watercolour: a see-through wash with grainy pigment and a darker rim where it "dried"
  function waterLay(st) {
    const ctx = st.ctx, b = st.box; if (!b) return;
    const W = st.target.width, H = st.target.height;
    const x0 = clamp(Math.floor(b.x0) - 8, 0, W), y0 = clamp(Math.floor(b.y0) - 8, 0, H), w = clamp(Math.ceil(b.x1) + 8, 0, W) - x0, h = clamp(Math.ceil(b.y1) + 8, 0, H) - y0;
    if (w <= 0 || h <= 0) return;
    const body = mk(w, h), bx = body.getContext('2d');
    bx.drawImage(st.scr, x0, y0, w, h, 0, 0, w, h);
    // rim = the wash minus a blurred, shrunk copy of itself
    const rim = mk(w, h), rx = rim.getContext('2d');
    rx.drawImage(body, 0, 0);
    rx.globalCompositeOperation = 'destination-out';
    if ('filter' in rx) { rx.filter = 'blur(' + Math.max(2, st.size * 0.12) + 'px)'; rx.drawImage(body, 0, 0); rx.filter = 'none'; }
    else { rx.globalAlpha = 0.8; rx.drawImage(body, 2, 2, w - 4, h - 4); }
    // grain: pigment settles in the paper's dips
    bx.globalCompositeOperation = 'destination-out'; bx.globalAlpha = 0.45;
    bx.fillStyle = bx.createPattern(grain(), 'repeat'); bx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = st.a; ctx.drawImage(body, x0, y0);
    ctx.globalAlpha = Math.min(1, st.a * 1.1); ctx.drawImage(rim, x0, y0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  D.beginStroke = beginStroke; D.moveStroke = moveStroke; D.endStroke = endStroke;

  // ================================================================ fill bucket
  // fills the area round (x, y) in target canvas tc. ref (optional) = a canvas the same size whose lines are the walls
  // (all layers); grow pushes the fill a couple of pixels under the lines so no white halo is left.
  function floodFill(tc, x, y, col, o) {
    o = o || {};
    const W = tc.width, H = tc.height;
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    const ref = o.ref || tc;
    const rd = ref.getContext('2d').getImageData(0, 0, W, H).data;
    const i0 = (y * W + x) * 4;
    const r0 = rd[i0], g0 = rd[i0 + 1], b0 = rd[i0 + 2], a0 = rd[i0 + 3];
    const tol = o.tol == null ? 40 : o.tol;
    const same = (i) => {
      const a = rd[i + 3];
      if (a0 < 10) return a < 60 + tol;
      return Math.abs(rd[i] - r0) + Math.abs(rd[i + 1] - g0) + Math.abs(rd[i + 2] - b0) + Math.abs(a - a0) <= tol * 2;
    };
    const mask = new Uint8Array(W * H), st = [x, y];
    let x0 = x, x1 = x, y0 = y, y1 = y;
    while (st.length) {
      const yy = st.pop(), xx = st.pop();
      let l = xx;
      while (l >= 0 && !mask[yy * W + l] && same((yy * W + l) * 4)) l--;
      l++;
      let r = xx;
      while (r < W && !mask[yy * W + r] && same((yy * W + r) * 4)) r++;
      if (r <= l) continue;
      for (let i = l; i < r; i++) mask[yy * W + i] = 1;
      if (l < x0) x0 = l; if (r - 1 > x1) x1 = r - 1; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
      for (const ny of [yy - 1, yy + 1]) {
        if (ny < 0 || ny >= H) continue;
        let i = l;
        while (i < r) {
          while (i < r && (mask[ny * W + i] || !same((ny * W + i) * 4))) i++;
          if (i >= r) break;
          st.push(i, ny);
          while (i < r && !mask[ny * W + i] && same((ny * W + i) * 4)) i++;
        }
      }
    }
    const g = o.grow == null ? 2 : o.grow;
    x0 = Math.max(0, x0 - g); y0 = Math.max(0, y0 - g); x1 = Math.min(W - 1, x1 + g); y1 = Math.min(H - 1, y1 + g);
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const tctx = tc.getContext('2d'), im = tctx.getImageData(x0, y0, bw, bh), d = im.data;
    const rgb = hexRGB(col) || [0, 0, 0], A = Math.round(255 * (o.alpha == null ? 1 : o.alpha));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      let on = mask[yy * W + xx];
      if (!on && g > 0) {
        for (let dy = -g; dy <= g && !on; dy++) for (let dx = -g; dx <= g; dx++) {
          const X = xx + dx, Y = yy + dy;
          if (X >= 0 && Y >= 0 && X < W && Y < H && mask[Y * W + X]) { on = 1; break; }
        }
      }
      if (!on) continue;
      const j = ((yy - y0) * bw + (xx - x0)) * 4;
      if (o.erase) { d[j + 3] = 0; continue; }
      // paint under what's there (lines keep their dark edge)
      const da = d[j + 3] / 255, sa = A / 255, oa = sa + da * (1 - sa);
      if (oa <= 0) continue;
      d[j] = (rgb[0] * sa + d[j] * da * (1 - sa)) / oa; d[j + 1] = (rgb[1] * sa + d[j + 1] * da * (1 - sa)) / oa; d[j + 2] = (rgb[2] * sa + d[j + 2] * da * (1 - sa)) / oa;
      d[j + 3] = oa * 255;
    }
    tctx.putImageData(im, x0, y0);
    return { x: x0, y: y0, w: bw, h: bh };
  }
  D.floodFill = floodFill;

  // ================================================================ saving
  // a canvas keeps its saved picture in cv._u until something draws on it (game.js clears it with D.touched)
  function canvasURL(cv) { return cv._u || (cv._u = cv.toDataURL('image/png')); }
  D.touched = (cv) => { if (cv) cv._u = null; };
  function isBlank(cv) {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 3; i < d.length; i += 64) if (d[i]) return false;
    return true;
  }
  D.isBlank = isBlank;
  function serialize(doc) {
    const o = JSON.parse(JSON.stringify(doc, (k, v) => (v instanceof HTMLCanvasElement ? undefined : v)));
    doc.layers.forEach((L, li) => {
      L.cels.forEach((c, ci) => { if (c.cv) o.layers[li].cels[ci].img = canvasURL(c.cv); });
      if (L.rig) L.rig.pieces.forEach((p, pi) => { o.layers[li].rig.pieces[pi].img = canvasURL(p.cv); });
    });
    return o;
  }
  function loadImg(url, cv, done) {
    const im = new Image();
    im.onload = () => { cv.getContext('2d').drawImage(im, 0, 0); done(); };
    im.onerror = () => done();
    im.src = url;
  }
  function deserialize(o, done) {
    const doc = JSON.parse(JSON.stringify(o, (k, v) => (k === 'img' ? undefined : v)));
    let wait = 1;
    const fin = () => { if (--wait === 0) done(doc); };
    doc.layers.forEach((L, li) => {
      const ol = o.layers[li];
      L.cels.forEach((c, ci) => {
        const url = ol.cels[ci].img;
        if (L.kind === 'vector') return;
        c.cv = L.kind === 'pixel' ? mk(L.pw, L.ph) : mk(doc.w, doc.h);
        if (url) { wait++; c.cv._u = url; loadImg(url, c.cv, fin); }
      });
      if (L.rig) L.rig.pieces.forEach((p, pi) => {
        p.cv = mk(doc.w, doc.h);
        const url = ol.rig.pieces[pi].img;
        if (url) { wait++; p.cv._u = url; loadImg(url, p.cv, () => { p.box = null; fin(); }); }
      });
    });
    fin();
  }
  D.serialize = serialize; D.deserialize = deserialize;

  window.DreamAnim = D;
})();
