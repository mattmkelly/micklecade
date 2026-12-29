// DreamClay's manipulator: the red / green / blue handles that move, rotate and scale the picked clay.
// window.DreamClayGizmo. Drawn on a flat canvas over the clay, so it is always sharp and always in front.
// It knows nothing about the sculpture: game.js says where it sits and gets back how far a handle was dragged.
//
// A view: { tool: 'move'|'rotate'|'scale', o: [x,y,z], q: which way the handles point, cam, w, h (CSS px) }
(function () {
  'use strict';
  const E = window.DreamClayEngine, V = E.V, Q = E.Q;
  const COLORS = ['#ff4d5e', '#35c94a', '#3d8bff'], NAMES = ['X', 'Y', 'Z'];
  const UNIT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], STEPS = 64;

  function project(b, w, h, p) {
    const d = V.sub(p, b.pos), z = Math.max(0.05, V.dot(d, b.f)), k = b.focal * h / 2 / z;
    return [w / 2 + V.dot(d, b.r) * k, h / 2 - V.dot(d, b.u) * k];
  }
  // where every handle is on the screen right now (it keeps the same size however far you zoom)
  function layout(view) {
    const b = E.basis(view.cam), { w, h, o } = view;
    const px = Math.max(62, Math.min(150, Math.min(w, h) * 0.27));
    const len = px * Math.max(0.3, V.dot(V.sub(o, b.pos), b.f)) / (b.focal * h / 2);
    const at = (p) => project(b, w, h, p), c = at(o), eye = V.norm(V.sub(b.pos, o));
    const axes = UNIT.map((u) => Q.rot(view.q, u));
    const L = { view, b, px, len, c, axes, eye, tips: [], rings: [], dead: [] };
    axes.forEach((a, i) => {
      const tip = at(V.add(o, V.mul(a, len)));
      L.tips.push(tip);
      L.dead.push(view.tool !== 'rotate' && Math.hypot(tip[0] - c[0], tip[1] - c[1]) < px * 0.25);   // pointing right at you: can't be dragged
      const u = axes[(i + 1) % 3], v = axes[(i + 2) % 3], ring = [];
      for (let k = 0; k <= STEPS; k++) {
        const t = k / STEPS * Math.PI * 2, r = V.add(V.mul(u, Math.cos(t)), V.mul(v, Math.sin(t)));
        ring.push({ r, p: at(V.add(o, V.mul(r, len))), front: V.dot(r, eye) > -0.06 });
      }
      L.rings.push(ring);
    });
    return L;
  }
  function segDist(x, y, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
  }
  // which handle is under the finger: 0, 1, 2 (an axis), 3 (the middle) or -1
  function hit(L, x, y, reach) {
    let best = -1, bd = reach;
    if (L.view.tool === 'rotate') {
      L.rings.forEach((ring, i) => {
        for (let k = 0; k < STEPS; k++) if (ring[k].front && ring[k + 1].front) { const d = segDist(x, y, ring[k].p, ring[k + 1].p); if (d < bd) { bd = d; best = i; } }
      });
      return best;
    }
    if (Math.hypot(x - L.c[0], y - L.c[1]) < Math.min(reach, L.px * 0.24)) return 3;
    L.tips.forEach((t, i) => {
      if (L.dead[i]) return;
      const k = 1.12, d = segDist(x, y, [L.c[0] + (t[0] - L.c[0]) * 0.25, L.c[1] + (t[1] - L.c[1]) * 0.25], [L.c[0] + (t[0] - L.c[0]) * k, L.c[1] + (t[1] - L.c[1]) * k]);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  // start dragging a handle at x, y. Returns a function: finger spot -> { move } | { turn } | { axis, by } | { by }
  function grab(L, handle, x0, y0) {
    const { view, b, len } = L, { w, h, o, cam, tool } = view, a = L.axes[handle];
    const ray = (x, y) => E.ray(cam, x / w, y / h, w / h).rd;
    const plane = (x, y, n) => { const d = ray(x, y), dn = V.dot(d, n); return Math.abs(dn) < 1e-4 ? null : V.mul(d, V.dot(V.sub(o, b.pos), n) / dn); };
    const along = (x, y) => {   // the spot on the axis line nearest the finger
      const d = ray(x, y), k = V.dot(a, d), q = V.sub(o, b.pos);
      return (k * V.dot(q, d) - V.dot(q, a)) / Math.max(1e-3, 1 - k * k);
    };
    const limit = (f) => Math.max(0.1, Math.min(8, f));
    if (tool === 'move') {
      if (handle === 3) { const p0 = plane(x0, y0, b.f); return (x, y) => ({ move: V.sub(plane(x, y, b.f), p0) }); }
      const t0 = along(x0, y0);
      return (x, y) => ({ move: V.mul(a, Math.max(-8, Math.min(8, along(x, y) - t0))) });
    }
    if (tool === 'scale') {
      if (handle === 3) return (x, y) => ({ by: limit(Math.exp(((x - x0) - (y - y0)) / (L.px * 1.3))) });
      const t0 = Math.max(len * 0.2, along(x0, y0));
      return (x, y) => ({ axis: a, by: limit(along(x, y) / t0) });
    }
    if (Math.abs(V.dot(L.eye, a)) > 0.35) {   // the ring is open enough to follow the finger round it
      const u = L.axes[(handle + 1) % 3], v = L.axes[(handle + 2) % 3];
      const angle = (x, y) => { const p = plane(x, y, a); if (!p) return null; const d = V.sub(V.add(b.pos, p), o); return Math.atan2(V.dot(d, v), V.dot(d, u)); };
      let last = angle(x0, y0), sum = 0;
      return (x, y) => {
        const t = angle(x, y);
        if (t != null) { sum += Math.atan2(Math.sin(t - last), Math.cos(t - last)); last = t; }
        return { turn: Q.axis(a, sum) };
      };
    }
    // seen edge on: drag along the ring's line
    let near = null, nd = 1e9;
    L.rings[handle].forEach((s) => { const d = Math.hypot(s.p[0] - x0, s.p[1] - y0); if (s.front && d < nd) { nd = d; near = s; } });
    const r = near ? near.r : L.axes[(handle + 1) % 3], e = 0.02;
    const p1 = project(b, w, h, V.add(o, V.mul(r, len))), p2 = project(b, w, h, V.add(o, V.mul(Q.rot(Q.axis(a, e), r), len)));
    const tx = (p2[0] - p1[0]) / e, ty = (p2[1] - p1[1]) / e, tl = Math.max(L.px * L.px * 0.1, tx * tx + ty * ty);
    return (x, y) => ({ turn: Q.axis(a, ((x - x0) * tx + (y - y0) * ty) / tl) });
  }

  // ---------------------------------------------------------------- drawing
  function line(c, pts, color, width) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); pts.forEach((p, i) => { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); });
    c.strokeStyle = 'rgba(30, 14, 56, .55)'; c.lineWidth = width + 3; c.stroke();
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  }
  function blob(c, path, color) { c.beginPath(); path(); c.closePath(); c.fillStyle = color; c.strokeStyle = 'rgba(30, 14, 56, .6)'; c.lineWidth = 2.5; c.stroke(); c.fill(); }
  function letter(c, i, x, y, px) {
    c.font = '900 ' + Math.round(px * 0.17) + 'px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 3.5; c.strokeStyle = 'rgba(30, 14, 56, .75)'; c.strokeText(NAMES[i], x, y); c.fillStyle = '#fff'; c.fillText(NAMES[i], x, y);
  }
  // hot: the handle being dragged or pointed at (-1 none); only: hide the others
  function draw(c, L, hot, only) {
    const tool = L.view.tool, paint = (i) => i === hot ? '#ffe14d' : COLORS[i];
    if (tool === 'rotate') {
      L.rings.forEach((ring, i) => {
        if (only && i !== hot) return;
        c.globalAlpha = 0.28; line(c, ring.map((s) => s.p), paint(i), 1.5); c.globalAlpha = 1;
        let run = [], best = null;
        const flush = () => { if (run.length > 1) line(c, run, paint(i), i === hot ? 6 : 4); run = []; };
        ring.forEach((s) => { if (s.front) { run.push(s.p); const d = V.dot(s.r, V.add(L.eye, V.mul(L.axes[(i + 1) % 3], 0.4))); if (!best || d > best.d) best = { d, p: s.p }; } else flush(); });
        flush();
        if (best) letter(c, i, best.p[0], best.p[1], L.px);
      });
      return;
    }
    // far handles first, so near ones lie on top
    [0, 1, 2].sort((i, j) => V.dot(L.axes[i], L.eye) - V.dot(L.axes[j], L.eye)).forEach((i) => {
      if (only && i !== hot) return;
      const t = L.tips[i], dx = t[0] - L.c[0], dy = t[1] - L.c[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, s = L.px * 0.11;
      c.globalAlpha = L.dead[i] ? 0.25 : 1;
      line(c, [L.c, t], paint(i), i === hot ? 6 : 4);
      if (tool === 'move') blob(c, () => { c.moveTo(t[0] + ux * s * 1.9, t[1] + uy * s * 1.9); c.lineTo(t[0] - uy * s, t[1] + ux * s); c.lineTo(t[0] + uy * s, t[1] - ux * s); }, paint(i));
      else blob(c, () => { c.rect(t[0] - s * 0.9, t[1] - s * 0.9, s * 1.8, s * 1.8); }, paint(i));
      if (!L.dead[i]) letter(c, i, t[0] + ux * s * 3.1, t[1] + uy * s * 3.1, L.px);
      c.globalAlpha = 1;
    });
    if (only && hot !== 3) return;
    const r = L.px * 0.12, mid = hot === 3 ? '#ffe14d' : '#fff';
    if (tool === 'move') blob(c, () => { c.arc(L.c[0], L.c[1], r, 0, 7); }, mid);
    else blob(c, () => { c.rect(L.c[0] - r, L.c[1] - r, r * 2, r * 2); }, mid);
  }
  // the see-through sheet of glass that MIRROR reflects in. F: { o, q } the frame it belongs to
  function drawMirror(c, view, F, i) {
    const b = E.basis(view.cam), u = Q.rot(F.q, UNIT[(i + 1) % 3]), v = Q.rot(F.q, UNIT[(i + 2) % 3]), R = 1.7;
    c.beginPath();
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((s, k) => {
      const p = project(b, view.w, view.h, V.add(F.o, V.add(V.mul(u, s[0] * R), V.mul(v, s[1] * R))));
      if (k) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]);
    });
    c.closePath();
    c.fillStyle = COLORS[i]; c.globalAlpha = 0.16; c.fill(); c.globalAlpha = 0.9;
    c.strokeStyle = COLORS[i]; c.lineWidth = 2.5; c.setLineDash([8, 6]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
  }

  window.DreamClayGizmo = { COLORS, layout, hit, grab, draw, drawMirror };
})();
