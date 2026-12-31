// DreamDraw: learn to draw, step by step. Four rooms of lessons (lessons.js, window.DrawLessons):
// SHAPE ZOO (build things out of simple shapes), 3D WORKSHOP (shading, shadow, overlap, size, horizon),
// THINKING STUDIO (forms, perspective, light, gesture) and MOTION LAB (flipbook animation).
// The teacher board on the left animates each step; the kid draws it on the paper on the right.
// Finished drawings go to the sketchbook, or over to DreamCanvas to be painted (localStorage 'dreamCanvas.ink').
(function () {
  'use strict';
  const L = window.DrawLessons;
  const stage = document.getElementById('stage');
  const screen = document.getElementById('screen');
  const SAVE_KEY = 'dreamDraw.save', BOOK_KEY = 'dreamDraw.book', FREE_KEY = 'dreamDraw.free', FLIP_KEY = 'dreamDraw.flip';
  const INK_KEY = 'dreamCanvas.ink';
  const FRAMES_MAX = 24;
  const FPS_LIST = [4, 6, 8, 10, 12, 24, 30, 60];      // with every speed the lessons and examples start at, so you can always get back
  const FPS_SAY = { 4: 'slow and choppy', 6: 'like a flip book', 8: 'like old video games', 10: 'nearly a cartoon', 12: 'like cartoons', 24: 'like movies', 30: 'like TV', 60: 'like video games' };

  function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  const save = load(SAVE_KEY) || {};
  save.stars = save.stars || {};
  // the read-aloud voice is OFF until a kid turns it on (save.speak; an older save.voice was on by default and is ignored)
  save.speak = save.speak === true;
  delete save.voice;
  function store() { put(SAVE_KEY, save); }

  const ROOM_BY = {}, LESSON_BY = {};
  L.rooms.forEach((r) => { ROOM_BY[r.id] = r; r.lessons.forEach((l, i) => { LESSON_BY[l.id] = l; l.room = r; l.idx = i; }); });
  // PIXEL ART is its own section (pixel.js), not one of the drawing rooms, but its lessons run the same way
  ROOM_BY.pixel = window.DrawPixel.room;
  window.DrawPixel.lessons.forEach((l, i) => { LESSON_BY[l.id] = l; l.room = ROOM_BY.pixel; l.idx = i; l.pixel = true; if (l.frames) l.flip = true; });

  let lessonHidden = false;     // the lesson pane folded away (this visit only)
  // ---------------------------------------------------------------- sizing
  function fit() {
    const tall = window.innerHeight > window.innerWidth * 1.05;
    document.documentElement.classList.toggle('tall', tall);
    const r = stage.getBoundingClientRect();
    // the stage fills the whole window: 1em is a 30th of its short side, but never so big that the
    // long side has less than the 16:9 layout needs (53.3em)
    stage.style.fontSize = (tall ? Math.min(r.width / 30, r.height / 53.33) : Math.min(r.height / 30, r.width / 53.33)) + 'px';
    if (pad) pad.fit();
    if (pad && lopen) placePanel(screen.querySelector('.tpanel'));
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
  function blip(f, d, type, vol) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(vol || 0.06, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + (d || 0.1));
      o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + (d || 0.1) + 0.02);
    } catch (e) { /* no audio */ }
  }
  const click = () => blip(660, 0.06);
  function fanfare() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.18, 'triangle', 0.07), i * 110)); }
  function say(text) {
    if (!save.speak || !window.MickleVoice || !MickleVoice.can) return;
    try { MickleVoice.cancel(); MickleVoice.speak(text.replace(/\bCOPY\b/g, 'copy').replace(/\b([A-Z]{2,})\b/g, (w) => w.toLowerCase()), { rate: 0.95 }); } catch (e) { /* */ }
  }
  function hush() { try { if (window.MickleVoice) MickleVoice.cancel(); } catch (e) { /* */ } }
  function hexRGB(h) {
    if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function mix(hex, to, t) {
    const a = hexRGB(hex), b = to === 'w' ? [255, 255, 255] : [24, 12, 40];
    return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';
  }

  // ================================================================ the drawing-step renderer
  // Ops (see lessons.js) compile into items: strokes (lines + dots, animated by length) and paints (fills, shading).
  const INK = '#2a2238', HI = '#e11d48', GUIDE = '#5fa8ee';
  function crPts(p, closed) {
    const n = p.length / 2, out = [];
    if (n < 3 && !closed) return p.slice();
    const P = (i) => { i = closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)); return [p[i * 2], p[i * 2 + 1]]; };
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      const steps = Math.max(4, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6));
      for (let k = 0; k < steps; k++) {
        const t = k / steps, t2 = t * t, t3 = t2 * t;
        for (let c = 0; c < 2; c++) {
          out.push(0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3));
        }
      }
    }
    const e = closed ? P(0) : P(n - 1); out.push(e[0], e[1]);
    return out;
  }
  function ellPts(cx, cy, rx, ry, a0, a1, rot) {
    const out = [], n = Math.max(8, Math.ceil(Math.abs(a1 - a0) / 4)), cr = Math.cos((rot || 0) * Math.PI / 180), sr = Math.sin((rot || 0) * Math.PI / 180);
    for (let k = 0; k <= n; k++) {
      const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
      out.push(cx + x * cr - y * sr, cy + x * sr + y * cr);
    }
    return out;
  }
  function geom(op) {
    const t = op[0], a = op;
    switch (t) {
      case 'c': return { polys: [ellPts(a[1], a[2], a[3], a[3], -90, 270)], closed: true };
      case 'e': return { polys: [ellPts(a[1], a[2], a[3], a[4], -90, 270, a[5])], closed: true };
      case 'a': return { polys: [ellPts(a[1], a[2], a[3], a[3], a[4], a[5])] };
      case 'ea': return { polys: [ellPts(a[1], a[2], a[3], a[4], a[5], a[6], a[7])] };
      case 'l': return { polys: [a.slice(1)] };
      case 'p': { const p = a.slice(1); return { polys: [p.concat([p[0], p[1]])], closed: true }; }
      case 's': return { polys: [crPts(a.slice(1), false)] };
      case 'sp': return { polys: [crPts(a.slice(1), true)], closed: true };
      case 'r': { const [x, y, w, h] = a.slice(1); return { polys: [[x, y, x + w, y, x + w, y + h, x, y + h, x, y]], closed: true }; }
      case 'rr': {
        const [x, y, w, h, r] = a.slice(1);
        const p = [].concat(ellPts(x + w - r, y + r, r, r, -90, 0), ellPts(x + w - r, y + h - r, r, r, 0, 90), ellPts(x + r, y + h - r, r, r, 90, 180), ellPts(x + r, y + r, r, r, 180, 270));
        return { polys: [p.concat([p[0], p[1]])], closed: true };
      }
      case 'm': return { polys: a[1].map((q) => q.slice()) };
      case 'd': return { dot: [a[1], a[2], a[3] || 4] };
    }
    return { polys: [] };
  }
  function polyLen(p) { let s = 0; for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return s; }
  function pathOf(ctx, g) {
    ctx.beginPath();
    if (g.dot) { ctx.arc(g.dot[0], g.dot[1], g.dot[2], 0, Math.PI * 2); return; }
    g.polys.forEach((p) => { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); });
  }
  function compileOp(op, st, out) {
    const t = op[0];
    if (t === 'G') return compileOp(op[1], Object.assign({}, st, { guide: true }), out);
    if (t === 'K') return compileOp(op[2], Object.assign({}, st, { color: op[1] }), out);
    if (t === 'F' || t === 'T') {
      const g = geom(op[2]), col = t === 'F' ? op[1] : 'rgba(30,18,50,' + op[1] + ')';
      out.push({ k: 'paint', z: op[3] != null ? op[3] : (t === 'F' ? 0 : 1), step: st.step, draw: (c) => { pathOf(c, g); c.fillStyle = col; c.fill(); } });
      return;
    }
    if (t === 'SH') {
      const sop = op[1];
      out.push({ k: 'paint', z: -10, step: st.step, draw: (c) => {
        if (sop[0] === 'e') {
          c.save(); c.translate(sop[1], sop[2]); c.rotate((sop[5] || 0) * Math.PI / 180); c.scale(sop[3], sop[4]);
          const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1);
          gr.addColorStop(0, 'rgba(30,18,50,.5)'); gr.addColorStop(0.55, 'rgba(30,18,50,.32)'); gr.addColorStop(1, 'rgba(30,18,50,0)');
          c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.fill(); c.restore();
        } else { pathOf(c, geom(sop)); c.fillStyle = 'rgba(30,18,50,.24)'; c.fill(); }
      } });
      return;
    }
    if (t === 'SPH') {
      const [cx, cy, r, ang, col, mode, z] = op.slice(1);
      out.push({ k: 'paint', z: z != null ? z : 1, step: st.step, draw: (c) => {
        const a = ang * Math.PI / 180, hx = cx + Math.cos(a) * r * 0.42, hy = cy + Math.sin(a) * r * 0.42;
        const gr = c.createRadialGradient(hx, hy, 0, hx, hy, r * 1.45);
        if (col) {
          gr.addColorStop(0, mix(col, 'w', 0.85)); gr.addColorStop(0.12, mix(col, 'w', 0.45)); gr.addColorStop(0.45, col);
          if (mode === 'full') { gr.addColorStop(0.7, mix(col, 'k', 0.55)); gr.addColorStop(0.86, mix(col, 'k', 0.32)); gr.addColorStop(1, mix(col, 'k', 0.4)); }
          else { gr.addColorStop(0.8, mix(col, 'k', 0.4)); gr.addColorStop(1, mix(col, 'k', 0.55)); }
        } else if (mode === 'full') {
          gr.addColorStop(0, 'rgba(30,18,50,0)'); gr.addColorStop(0.16, 'rgba(30,18,50,.03)'); gr.addColorStop(0.5, 'rgba(30,18,50,.2)');
          gr.addColorStop(0.7, 'rgba(30,18,50,.6)'); gr.addColorStop(0.86, 'rgba(30,18,50,.4)'); gr.addColorStop(1, 'rgba(30,18,50,.45)');
        } else {
          gr.addColorStop(0, 'rgba(30,18,50,0)'); gr.addColorStop(0.2, 'rgba(30,18,50,.04)'); gr.addColorStop(0.7, 'rgba(30,18,50,.3)'); gr.addColorStop(1, 'rgba(30,18,50,.48)');
        }
        c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
        if (col) { c.fillStyle = '#fff'; c.fill(); }
        c.fillStyle = gr; c.fillRect(cx - r, cy - r, r * 2, r * 2); c.restore();
      } });
      return;
    }
    if (t === 'CYL') {
      const [x0, x1, yt, yb, ry, col, z] = op.slice(1), rx = (x1 - x0) / 2, cx = (x0 + x1) / 2;
      out.push({ k: 'paint', z: z != null ? z : 1, step: st.step, draw: (c) => {
        c.save(); c.beginPath(); c.moveTo(x0, yt); c.lineTo(x0, yb); c.ellipse(cx, yb, rx, ry, 0, Math.PI, 0, true); c.lineTo(x1, yt); c.ellipse(cx, yt, rx, ry, 0, 0, Math.PI, true); c.closePath();
        const gr = c.createLinearGradient(x0, 0, x1, 0);
        if (col) { gr.addColorStop(0, mix(col, 'k', 0.1)); gr.addColorStop(0.3, mix(col, 'w', 0.5)); gr.addColorStop(0.55, col); gr.addColorStop(0.85, mix(col, 'k', 0.45)); gr.addColorStop(1, mix(col, 'k', 0.3)); c.fillStyle = '#fff'; c.fill(); }
        else { gr.addColorStop(0, 'rgba(30,18,50,.12)'); gr.addColorStop(0.3, 'rgba(30,18,50,0)'); gr.addColorStop(0.6, 'rgba(30,18,50,.12)'); gr.addColorStop(0.88, 'rgba(30,18,50,.48)'); gr.addColorStop(1, 'rgba(30,18,50,.32)'); }
        c.fillStyle = gr; c.fill(); c.restore();
      } });
      return;
    }
    const g = geom(op);
    if (g.dot) out.push({ k: 'dot', g, len: 16, step: st.step, guide: st.guide, color: st.color });
    else out.push({ k: 'stroke', g, len: g.polys.reduce((s, p) => s + polyLen(p), 0), step: st.step, guide: st.guide, color: st.color, closed: g.closed });
  }
  // compile a list of steps (or frames) once
  function compileSteps(steps) {
    return steps.map((s, i) => { const out = []; (s.d || s).forEach((op) => compileOp(op, { step: i }, out)); return out; });
  }
  function lessonItems(les) {
    if (!les._c) {
      if (les.flip) les._c = compileSteps(les.frames);
      else {
        les._c = compileSteps(les.steps);
        les._erase = les.steps.map((s, i) => (s.erase ? i : -1)).filter((i) => i >= 0);
      }
    }
    return les._c;
  }
  // is a guide from step s still showing at step i?
  function guideShows(les, s, i) { return !(les._erase || []).some((e) => e > s && e <= i); }

  function strokePartial(c, p, budget) {
    c.moveTo(p[0], p[1]);
    let tip = [p[0], p[1]];
    for (let i = 2; i < p.length; i += 2) {
      const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      if (budget >= d) { c.lineTo(p[i], p[i + 1]); budget -= d; tip = [p[i], p[i + 1]]; continue; }
      const f = budget / d; tip = [p[i - 2] + (p[i] - p[i - 2]) * f, p[i - 1] + (p[i + 1] - p[i - 1]) * f];
      c.lineTo(tip[0], tip[1]); return { left: 0, tip };
    }
    return { left: budget, tip };
  }
  function drawStrokeItem(c, it, color, lw, budget) {
    if (it.k === 'dot') {
      const d = it.g.dot, s = budget == null ? 1 : Math.min(1, budget / it.len);
      if (s <= 0) return { left: budget, tip: null };
      c.beginPath(); c.arc(d[0], d[1], d[2] * (s < 1 ? 0.4 + 0.6 * s : 1), 0, Math.PI * 2); c.fillStyle = color; c.fill();
      return { left: budget == null ? null : Math.max(0, budget - it.len), tip: [d[0], d[1]] };
    }
    c.beginPath(); c.strokeStyle = color; c.lineWidth = lw;
    let left = budget, tip = null;
    for (const p of it.g.polys) {
      if (left == null) { c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); continue; }
      if (left <= 0) break;
      const r = strokePartial(c, p, left); left = r.left; tip = r.tip;
    }
    c.stroke();
    return { left, tip };
  }
  // the speed the board "pen" draws at, in board units per second
  function penSpeed(items) { const tot = items.reduce((s, it) => s + (it.k === 'paint' ? 0 : it.len), 0); return { tot, v: Math.max(240, tot / 3.2) }; }

  // Draws a lesson at step i on a 400x300 context. o: { t (seconds into this step's animation), faint (trace), final }
  function drawLesson(c, les, i, o) {
    o = o || {};
    const C = lessonItems(les);
    const t = o.t == null ? 1e9 : o.t;
    const cur = C[i] || [];
    const sp = penSpeed(cur), strokeDur = o.strokeDur != null ? o.strokeDur : sp.tot / sp.v;
    const fade = Math.max(0, Math.min(1, (t - strokeDur) / 0.5));
    // erasing: guides fade away during an erase step
    const eraseNow = les.steps[i] && les.steps[i].erase;
    const eraseA = eraseNow ? Math.max(0, 1 - t / 0.9) : 0;
    const paints = [];
    for (let s = 0; s <= i; s++) C[s].forEach((it) => { if (it.k === 'paint') paints.push(it); });
    paints.sort((a, b) => a.z - b.z);
    paints.forEach((it) => { c.globalAlpha = (it.step === i ? fade : 1) * (o.alpha || 1); it.draw(c); });
    c.globalAlpha = o.alpha || 1;
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let s = 0; s <= i; s++) {
      for (const it of C[s]) {
        if (it.k === 'paint') continue;
        if (it.guide && !guideShows(les, s, i)) {
          if (eraseNow && guideShows(les, s, i - 1) && eraseA > 0) { c.globalAlpha = eraseA * (o.alpha || 1); drawStrokeItem(c, it, GUIDE, 1.8); c.globalAlpha = o.alpha || 1; }
          continue;
        }
        const col = it.guide ? GUIDE : (it.color || (s === i && !o.final && !o.faint ? HI : INK));
        drawStrokeItem(c, it, col, it.guide ? 1.8 : 3);
      }
    }
    c.globalAlpha = 1;
    return null;
  }
  // the animated version: previous steps done, this step drawn by a pen
  function drawLessonAnim(c, les, i, t) {
    const C = lessonItems(les), cur = C[i] || [];
    // draw everything except this step's strokes, then this step's strokes partially
    const sp = penSpeed(cur);
    let budget = t * sp.v;
    const strokes = cur.filter((it) => it.k !== 'paint');
    // all earlier stuff (and this step's paints, which fade in after the strokes)
    const saved = C[i]; C[i] = cur.filter((it) => it.k === 'paint');
    drawLesson(c, les, i, { t, strokeDur: sp.tot / sp.v });
    C[i] = saved;
    c.lineCap = 'round'; c.lineJoin = 'round';
    let tip = null;
    for (const it of strokes) {
      if (budget <= 0) break;
      const col = it.guide ? GUIDE : (it.color || HI);
      const r = drawStrokeItem(c, it, col, it.guide ? 1.8 : 3, budget);
      budget = r.left; if (r.tip) tip = r.tip;
    }
    if (tip && budget <= 0) drawPencil(c, tip[0], tip[1]);
    return budget > 0;
  }
  function drawPencil(c, x, y) {
    c.save(); c.translate(x, y); c.rotate(-0.6);
    c.fillStyle = '#facc15'; c.strokeStyle = '#78350f'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(7, -4); c.lineTo(40, -4); c.lineTo(40, 4); c.lineTo(7, 4); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#fde7c7'; c.beginPath(); c.moveTo(0, 0); c.lineTo(7, -4); c.lineTo(7, 4); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#2a2238'; c.beginPath(); c.moveTo(0, 0); c.lineTo(2.6, -1.5); c.lineTo(2.6, 1.5); c.closePath(); c.fill();
    c.fillStyle = '#f9a8d4'; c.fillRect(40, -4, 6, 8); c.strokeRect(40, -4, 6, 8);
    c.restore();
  }
  // flipbook lessons: frame k strong, the frames before it as faint ghosts (shows the spacing)
  function drawFlipFrame(c, les, k, o) {
    o = o || {};
    const C = lessonItems(les);
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (o.ghosts) for (let g = 0; g < k; g++) drawItems(c, C[g], { alpha: 0.16, color: '#7c3aed' });
    if (o.t != null) {
      const sp = penSpeed(C[k]); let budget = o.t * sp.v, tip = null;
      C[k].filter((it) => it.k === 'paint').forEach((it) => { c.globalAlpha = Math.min(1, Math.max(0, (o.t - sp.tot / sp.v) / 0.4)); it.draw(c); });
      c.globalAlpha = 1;
      for (const it of C[k]) { if (it.k === 'paint' || budget <= 0) continue; const r = drawStrokeItem(c, it, it.color || HI, 3, budget); budget = r.left; if (r.tip) tip = r.tip; }
      if (tip && budget <= 0) drawPencil(c, tip[0], tip[1]);
      return budget > 0;
    }
    drawItems(c, C[k], { alpha: o.alpha || 1, color: o.color });
    return true;
  }
  function drawItems(c, items, o) {
    const ps = items.filter((it) => it.k === 'paint').sort((a, b) => a.z - b.z);
    c.globalAlpha = o.alpha; ps.forEach((it) => it.draw(c));
    items.forEach((it) => { if (it.k !== 'paint') drawStrokeItem(c, it, o.color || it.color || INK, 3); });
    c.globalAlpha = 1;
  }
  function drawGrid(c, w, h, col) {
    c.save(); c.strokeStyle = col || 'rgba(95,168,238,.45)'; c.lineWidth = 1; c.setLineDash([4, 4]);
    c.beginPath();
    for (let k = 1; k < 4; k++) { c.moveTo(w * k / 4, 0); c.lineTo(w * k / 4, h); }
    for (let k = 1; k < 3; k++) { c.moveTo(0, h * k / 3); c.lineTo(w, h * k / 3); }
    c.stroke(); c.restore();
  }
  // a finished lesson picture on any canvas (cards, title)
  function thumb(cv, les) {
    if (les.pixel) { pixThumb(cv, les); return; }
    const c = cv.getContext('2d'), s = cv.width / 400;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#fffdf7'; c.fillRect(0, 0, cv.width, cv.height);
    c.setTransform(s, 0, 0, s, 0, 0);
    if (les.flip) {
      const n = les.frames.length;
      for (let k = 0; k < n - 1; k++) drawFlipFrame(c, les, k, { alpha: 0.22, color: '#7c3aed' });
      drawFlipFrame(c, les, n - 1, {});
    } else drawLesson(c, les, les.steps.length - 1, { final: true });
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // ================================================================ the drawing paper
  const PW = 960, PH = 720, BS = PW / 400;     // paper pixels, and paper pixels per board unit
  // colours: a gray ramp (for shading), then every colour light / medium / dark (lit side, middle, shadow side)
  const GRAYS = 6;
  const HUES = [['RED', '#fca5a5', '#ef4444', '#991b1b'], ['ORANGE', '#fdba74', '#f97316', '#c2410c'], ['YELLOW', '#fef08a', '#facc15', '#ca8a04'],
    ['GREEN', '#86efac', '#22c55e', '#15803d'], ['BLUE', '#93c5fd', '#3b82f6', '#1e40af'], ['PURPLE', '#d8b4fe', '#a855f7', '#6b21a8'],
    ['PINK', '#fbcfe8', '#f472b6', '#be185d'], ['BROWN', '#d6a77a', '#92400e', '#5b2a0b'], ['SKIN', '#f9d7b5', '#e0a878', '#8d5a3b']];
  const COLORS = ['#2a2238', '#4b4f5c', '#7c8494', '#a7adb8', '#d3d6dc', '#ffffff'].concat(...HUES.map((h) => h.slice(1)));
  const SIZES = { pencil: [3, 6, 11], marker: [9, 17, 30], shade: [26, 48, 84], blend: [26, 48, 84], eraser: [16, 32, 64] };
  const tools = { tool: 'pencil', color: 0, size: 1, grid: !!save.grid, ptool: 'pen', pcolor: 0, mirror: false, pgrid: save.pgrid !== false };

  // PAINT BUCKET: fills the area under (sx, sy) that matches the colour there, stopping at lines. Empty paper is filled
  // BEHIND the lines (so their soft edges stay crisp); an already-coloured area is recoloured in place. Fills are stored
  // as strokes { t: 'fill', c, p: [x, y] } and re-run whenever the page is redrawn, so undo and frames just work.
  let fillCv = null;
  function floodFill(c, sx, sy, hex) {
    const W = c.canvas.width, H = c.canvas.height;
    sx = Math.max(0, Math.min(W - 1, sx | 0)); sy = Math.max(0, Math.min(H - 1, sy | 0));
    const im = c.getImageData(0, 0, W, H), d = im.data;
    const k0 = (sy * W + sx) * 4, r0 = d[k0], g0 = d[k0 + 1], b0 = d[k0 + 2], empty = d[k0 + 3] < 128;
    const same = (i) => { const k = i * 4; return empty ? d[k + 3] < 128 : d[k + 3] >= 128 && Math.abs(d[k] - r0) + Math.abs(d[k + 1] - g0) + Math.abs(d[k + 2] - b0) < 90; };
    let mask = new Uint8Array(W * H);
    let bx0 = sx, bx1 = sx, by0 = sy, by1 = sy;      // box around the fill, so the rest only touches that
    const stack = [sx, sy];
    while (stack.length) {
      const y = stack.pop(); let x = stack.pop(), i = y * W + x;
      if (mask[i] || !same(i)) continue;
      while (x > 0 && !mask[i - 1] && same(i - 1)) { x--; i--; }
      let up = false, dn = false;
      if (x < bx0) bx0 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      for (; x < W && !mask[i] && same(i); x++, i++) {
        if (x > bx1) bx1 = x;
        mask[i] = 1;
        if (y > 0) { const u = !mask[i - W] && same(i - W); if (u && !up) stack.push(x, y - 1); up = u; }
        if (y < H - 1) { const v = !mask[i + W] && same(i + W); if (v && !dn) stack.push(x, y + 1); dn = v; }
      }
    }
    // grow the fill a little so it tucks under the lines' soft edges
    const grow = empty ? 3 : 1;
    bx0 = Math.max(0, bx0 - grow); by0 = Math.max(0, by0 - grow); bx1 = Math.min(W - 1, bx1 + grow); by1 = Math.min(H - 1, by1 + grow);
    for (let pass = 0; pass < grow; pass++) {
      const m2 = mask.slice();
      for (let y = by0; y <= by1; y++) for (let x = bx0, i = y * W + bx0; x <= bx1; x++, i++) {
        if (mask[i]) continue;
        if ((x > 0 && mask[i - 1]) || (x < W - 1 && mask[i + 1]) || (y > 0 && mask[i - W]) || (y < H - 1 && mask[i + W])) m2[i] = 1;
      }
      mask = m2;
    }
    const [R, G, B] = hexRGB(hex), bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
    if (empty) {
      if (!fillCv || fillCv.width !== W || fillCv.height !== H) fillCv = makeCanvas(W, H);
      const fx = fillCv.getContext('2d'), out = fx.createImageData(bw, bh), o = out.data;
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        if (!mask[(y + by0) * W + x + bx0]) continue;
        const k = (y * bw + x) * 4; o[k] = R; o[k + 1] = G; o[k + 2] = B; o[k + 3] = 255;
      }
      fx.clearRect(0, 0, W, H); fx.putImageData(out, bx0, by0);
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-over'; c.drawImage(fillCv, bx0, by0, bw, bh, bx0, by0, bw, bh); c.restore();
    } else {
      for (let y = by0; y <= by1; y++) for (let x = bx0, i = y * W + bx0; x <= bx1; x++, i++) if (mask[i]) { d[i * 4] = R; d[i * 4 + 1] = G; d[i * 4 + 2] = B; d[i * 4 + 3] = 255; }
      c.putImageData(im, 0, 0, bx0, by0, bw, bh);
    }
  }
  // SHADE and BLEND, the soft tools. SHADE lays down a soft, see-through layer (each pass makes it darker, so shading
  // builds up from light to dark); BLEND is a finger smudge that blurs whatever is under it, to make shading smooth.
  // Both work on a small box round the stroke. The soft edge comes from a canvas shadow: the stroke is drawn far off to
  // the left and only its blurred shadow lands on the box, which works in every browser.
  const SOFT = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
  const OFF = 4000;
  const SCR = {};
  function scr(name, w, h) {
    let c = SCR[name];
    if (!c) c = SCR[name] = makeCanvas(w, h);
    if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
    return c;
  }
  function strokeBox(p, m) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    x0 = Math.max(0, Math.floor(x0 - m)); y0 = Math.max(0, Math.floor(y0 - m)); x1 = Math.min(PW, Math.ceil(x1 + m)); y1 = Math.min(PH, Math.ceil(y1 + m));
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }
  function pathOf(x, p, ox, oy) {
    x.beginPath(); x.moveTo(p[0] + ox, p[1] + oy);
    if (p.length <= 2) { x.lineTo(p[0] + ox + 0.1, p[1] + oy); return; }
    for (let i = 2; i < p.length - 2; i += 2) x.quadraticCurveTo(p[i] + ox, p[i + 1] + oy, (p[i] + p[i + 2]) / 2 + ox, (p[i + 1] + p[i + 3]) / 2 + oy);
    x.lineTo(p[p.length - 2] + ox, p[p.length - 1] + oy);
  }
  // a soft-edged stroke (its blurred shadow) into a scratch canvas the size of box b
  function softMask(name, s, b, col, width, blur) {
    const t = scr(name, b.w, b.h), x = t.getContext('2d');
    x.clearRect(0, 0, b.w, b.h); x.save();
    x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = width; x.strokeStyle = '#000';
    x.shadowColor = col; x.shadowBlur = blur; x.shadowOffsetX = OFF;
    pathOf(x, s.p, -b.x - OFF, -b.y); x.stroke(); x.restore();
    return t;
  }
  function drawShade(c, s, tint) {
    const blur = s.w * 0.35, b = strokeBox(s.p, s.w / 2 + blur * 2 + 2); if (!b) return;
    const t = softMask('a', s, b, tint || s.c, s.w * 0.6, blur);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = s.a || 0.18;
    c.drawImage(t, 0, 0, b.w, b.h, b.x, b.y, b.w, b.h); c.restore();
  }
  function blurCopy(tx, src, b, rad) {
    if (SOFT) { tx.filter = 'blur(' + rad + 'px)'; tx.drawImage(src, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); tx.filter = 'none'; return; }
    // no canvas filter: shrink and grow back, which blurs too
    const k = Math.max(2, rad * 0.8), sw = Math.max(1, Math.round(b.w / k)), sh = Math.max(1, Math.round(b.h / k));
    const sm = scr('sm', sw, sh), sx = sm.getContext('2d');
    sx.clearRect(0, 0, sw, sh); sx.imageSmoothingEnabled = true; sx.drawImage(src, b.x, b.y, b.w, b.h, 0, 0, sw, sh);
    tx.imageSmoothingEnabled = true; tx.drawImage(sm, 0, 0, sw, sh, 0, 0, b.w, b.h);
  }
  function drawBlend(c, s) {
    const rad = Math.max(3, s.w * 0.14), b = strokeBox(s.p, s.w / 2 + rad * 3 + 2); if (!b) return;
    const m = softMask('m', s, b, '#000', s.w * 0.7, s.w * 0.25);          // where the finger went, soft-edged
    const t = scr('t', b.w, b.h), tx = t.getContext('2d');                // the picture under it, blurred, inside the mask
    tx.clearRect(0, 0, b.w, b.h); blurCopy(tx, c.canvas, b, rad);
    tx.globalCompositeOperation = 'destination-in'; tx.drawImage(m, 0, 0, b.w, b.h, 0, 0, b.w, b.h); tx.globalCompositeOperation = 'source-over';
    const o = scr('o', b.w, b.h), ox = o.getContext('2d');                // the picture outside the mask, as it was
    ox.clearRect(0, 0, b.w, b.h); ox.drawImage(c.canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    ox.globalCompositeOperation = 'destination-out'; ox.drawImage(m, 0, 0, b.w, b.h, 0, 0, b.w, b.h);
    ox.globalCompositeOperation = 'lighter'; ox.drawImage(t, 0, 0, b.w, b.h, 0, 0, b.w, b.h); ox.globalCompositeOperation = 'source-over';
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(b.x, b.y, b.w, b.h); c.drawImage(o, 0, 0, b.w, b.h, b.x, b.y, b.w, b.h); c.restore();
  }
  function renderStrokes(c, strokes, tint) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const s of strokes) {
      if (s.t === 'clear') { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); c.restore(); continue; }
      if (s.t === 'fill') { c.globalCompositeOperation = 'source-over'; floodFill(c, s.p[0], s.p[1], tint || s.c); continue; }
      if (s.t === 'shade') { drawShade(c, s, tint); continue; }
      if (s.t === 'blend') { drawBlend(c, s); continue; }
      c.globalCompositeOperation = s.t === 'eraser' ? 'destination-out' : 'source-over';
      const col = s.t === 'eraser' ? '#000' : (tint || s.c), p = s.p;
      if (p.length <= 2) { c.beginPath(); c.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2); c.fillStyle = col; c.fill(); continue; }
      c.beginPath(); c.strokeStyle = col; c.lineWidth = s.w; c.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length - 2; i += 2) c.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
      c.lineTo(p[p.length - 2], p[p.length - 1]); c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
  }

  // One paper: an ink canvas over an "under" canvas (trace guide, grid, onion skin).
  // opts.frames = flipbook mode. opts.onChange() after every stroke.
  let pad = null;
  function makePad(box, opts) {
    const paper = document.createElement('div'); paper.className = 'paper';
    const under = makeCanvas(PW, PH), ink = makeCanvas(PW, PH); ink.className = 'ink';
    paper.appendChild(under); paper.appendChild(ink); box.appendChild(paper);
    const uc = under.getContext('2d'), ic = ink.getContext('2d');
    const P = {
      paper, ink, frames: opts.frames || [opts.strokes || []], cur: 0, trace: false, onion: true, playing: false, fps: opts.fps || 8,
      used: { trace: false, color: false, play: false }, guide: null, onChange: opts.onChange || (() => {}),
      strokes() { return this.frames[this.cur]; },
      fit() {
        const r = box.getBoundingClientRect();
        let w = r.width, h = w * 3 / 4;
        if (h > r.height) { h = r.height; w = h * 4 / 3; }
        paper.style.width = Math.floor(w) + 'px'; paper.style.height = Math.floor(h) + 'px';
      },
      redraw() { ic.clearRect(0, 0, PW, PH); renderStrokes(ic, this.strokes()); this.drawUnder(); },
      drawUnder() {
        uc.clearRect(0, 0, PW, PH);
        if (this.playing) return;
        if (tools.grid) drawGrid(uc, PW, PH, 'rgba(95,168,238,.5)');
        if (this.onion && this.frames.length > 1 && this.cur > 0) {
          const o = onionCanvas(); const oc = o.getContext('2d');
          oc.clearRect(0, 0, PW, PH); renderStrokes(oc, this.frames[this.cur - 1], '#e11d48');
          uc.globalAlpha = 0.28; uc.drawImage(o, 0, 0); uc.globalAlpha = 1;
        }
        if (this.trace && this.guide) { uc.save(); uc.setTransform(BS, 0, 0, BS, 0, 0); this.guide(uc); uc.restore(); }
      },
      undo() {
        const s = this.strokes(); if (!s.length) return false;
        s.pop(); this.redraw(); this.onChange(); return true;
      },
      clear() { const s = this.strokes(); if (!s.length || s[s.length - 1].t === 'clear') return; s.push({ t: 'clear' }); this.redraw(); this.onChange(); },
      empty() { const s = this.strokes(); let n = 0; for (const k of s) { if (k.t === 'clear') n = 0; else if (k.t !== 'eraser') n++; } return n === 0; },
      // the drawing alone (no guide), on white or see-through
      image(w, h, white, frame) {
        const c = makeCanvas(w, h), x = c.getContext('2d');
        if (white) { x.fillStyle = '#fffdf7'; x.fillRect(0, 0, w, h); }
        const t = makeCanvas(PW, PH), tx = t.getContext('2d'); renderStrokes(tx, this.frames[frame == null ? this.cur : frame]);
        x.imageSmoothingQuality = 'high'; x.drawImage(t, 0, 0, w, h);
        return c;
      },
      setFrame(k) { this.cur = Math.max(0, Math.min(this.frames.length - 1, k)); this.redraw(); },
      // the same small interface the pixel paper has (frames, thumbnails, playback)
      kind: 'ink', blank: () => [],
      frameEmpty(k) { let n = 0; for (const q of this.frames[k]) { if (q.t === 'clear') n = 0; else if (q.t !== 'eraser') n++; } return n === 0; },
      thumb(cv, k) { const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(this.image(cv.width, cv.height, false, k), 0, 0); },
      frameImage(k) { return this.image(PW, PH, false, k); },
      show(img) { const x = this.ink.getContext('2d'); x.clearRect(0, 0, PW, PH); x.drawImage(img, 0, 0); }
    };
    let onion = null;
    function onionCanvas() { if (!onion) onion = makeCanvas(PW, PH); return onion; }

    // drawing
    let live = null, pid = null, snap = null, softRaf = 0;
    const isSoft = (t) => t === 'shade' || t === 'blend';
    function softRender() {
      softRaf = 0; if (!live || !isSoft(live.t)) return;
      ic.save(); ic.setTransform(1, 0, 0, 1, 0, 0); ic.globalCompositeOperation = 'copy'; ic.drawImage(snap, 0, 0); ic.restore();
      if (live.t === 'shade') drawShade(ic, live); else drawBlend(ic, live);
    }
    function toPaper(e) { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) * PW / r.width, (e.clientY - r.top) * PH / r.height]; }
    function seg(s) {
      const p = s.p, n = p.length;
      ic.lineCap = 'round'; ic.lineJoin = 'round';
      ic.globalCompositeOperation = s.t === 'eraser' ? 'destination-out' : 'source-over';
      ic.strokeStyle = s.t === 'eraser' ? '#000' : s.c; ic.lineWidth = s.w;
      ic.beginPath();
      if (n === 4) { ic.moveTo(p[0], p[1]); ic.lineTo((p[0] + p[2]) / 2, (p[1] + p[3]) / 2); }
      else { ic.moveTo((p[n - 6] + p[n - 4]) / 2, (p[n - 5] + p[n - 3]) / 2); ic.quadraticCurveTo(p[n - 4], p[n - 3], (p[n - 4] + p[n - 2]) / 2, (p[n - 3] + p[n - 1]) / 2); }
      ic.stroke(); ic.globalCompositeOperation = 'source-over';
    }
    ink.addEventListener('pointerdown', (e) => {
      if (live || P.playing) { if (P.playing && opts.onTapWhilePlaying) opts.onTapWhilePlaying(); return; }
      e.preventDefault();
      pid = e.pointerId; try { ink.setPointerCapture(pid); } catch (er) { /* */ }
      const [x, y] = toPaper(e);
      if (tools.tool === 'fill') {
        const f = { t: 'fill', c: COLORS[tools.color], p: [Math.round(x), Math.round(y)] };
        if (tools.color >= GRAYS) P.used.color = true;
        P.strokes().push(f); floodFill(ic, f.p[0], f.p[1], f.c); blip(520, 0.08);
        try { ink.releasePointerCapture(pid); } catch (er) { /* */ }
        pid = null; P.onChange(); return;
      }
      const t = tools.tool, w = SIZES[t][tools.size] * (e.pointerType === 'pen' && e.pressure > 0 ? 0.5 + e.pressure : 1);
      live = { t, c: t === 'eraser' ? null : COLORS[tools.color], w: Math.round(w * 10) / 10, p: [Math.round(x), Math.round(y)] };
      if (t !== 'eraser' && t !== 'blend' && tools.color >= GRAYS) P.used.color = true;
      P.strokes().push(live);
      if (isSoft(t)) {
        if (t === 'blend') live.c = null; else live.a = Math.round(0.18 * (e.pointerType === 'pen' && e.pressure > 0 ? 0.5 + e.pressure : 1) * 100) / 100;
        if (!snap) snap = makeCanvas(PW, PH);
        const sx = snap.getContext('2d'); sx.clearRect(0, 0, PW, PH); sx.drawImage(ink, 0, 0);
        softRender(); return;
      }
      ic.globalCompositeOperation = t === 'eraser' ? 'destination-out' : 'source-over';
      ic.beginPath(); ic.arc(x, y, live.w / 2, 0, Math.PI * 2); ic.fillStyle = live.c || '#000'; ic.fill(); ic.globalCompositeOperation = 'source-over';
    });
    ink.addEventListener('pointermove', (e) => {
      if (!live || e.pointerId !== pid) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of (evs.length ? evs : [e])) {
        const [x, y] = toPaper(ev), p = live.p;
        if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 2) continue;
        p.push(Math.round(x), Math.round(y));
        if (!isSoft(live.t)) seg(live);
      }
      if (isSoft(live.t) && !softRaf) softRaf = requestAnimationFrame(softRender);
    });
    function up(e) {
      if (!live || e.pointerId !== pid) return;
      const p = live.p;
      if (isSoft(live.t)) { cancelAnimationFrame(softRaf); softRender(); live = null; pid = null; P.onChange(); return; }
      if (p.length > 2) { ic.lineCap = 'round'; ic.globalCompositeOperation = live.t === 'eraser' ? 'destination-out' : 'source-over'; ic.strokeStyle = live.c || '#000'; ic.lineWidth = live.w; ic.beginPath(); const n = p.length; ic.moveTo((p[n - 4] + p[n - 2]) / 2, (p[n - 3] + p[n - 1]) / 2); ic.lineTo(p[n - 2], p[n - 1]); ic.stroke(); ic.globalCompositeOperation = 'source-over'; }
      live = null; pid = null;
      P.onChange();
    }
    ink.addEventListener('pointerup', up); ink.addEventListener('pointercancel', up);
    requestAnimationFrame(() => { P.fit(); P.redraw(); renderLoupe(); });
    return P;
  }

  // ================================================================ PIXEL ART (its data is in pixel.js)
  const PX = window.DrawPixel;
  const PIXC = {}; PX.PIX.forEach((q) => { PIXC[q[0]] = q[1]; });
  const PIX_KEY = 'dreamDraw.pixel', PIX_SIZES = [8, 12, 16, 24, 32, 48];
  // rows of letters -> { n, g: n*n letters }; half rows get their mirror image added on the right
  function pixGrid(rows, half) {
    const r = half ? rows.map((q) => q + q.split('').reverse().join('')) : rows;
    const n = Math.max(r.length, ...r.map((q) => q.length)), g = new Array(n * n).fill('.');
    r.forEach((q, y) => { for (let x = 0; x < q.length; x++) g[y * n + x] = q[x]; });
    return { n, g };
  }
  function pixPrep(les) {
    if (!les._px) { const gs = (les.frames || [les.art]).map((a) => pixGrid(a, les.half)); les._px = { n: gs[0].n, frames: gs.map((o) => o.g) }; }
    return les._px;
  }
  const palOf = (les, ch) => (les && les.alias && les.alias[ch]) || ch;      // a lesson's letter -> its palette letter
  const pcol = (les, ch) => (ch === '.' ? null : PIXC[palOf(les, ch)] || null);
  function checker(c, n, x0, y0, size) {
    const cs = size / n;
    // empty pixels are a soft lavender checkerboard, so white pixels still show up
    c.fillStyle = '#dcd6ea'; c.fillRect(x0, y0, size, size);
    c.fillStyle = '#cfc8e0';
    for (let y = 0; y < n; y++) for (let x = (y & 1); x < n; x += 2) c.fillRect(x0 + x * cs, y0 + y * cs, cs, cs);
  }
  function drawCells(c, g, n, x0, y0, size, colOf, keep) {
    const cs = size / n;
    for (let i = 0; i < g.length; i++) {
      const col = colOf(g[i]); if (!col || (keep && !keep(i, g[i]))) continue;
      const x = i % n, y = (i / n) | 0, X = Math.floor(x0 + x * cs), Y = Math.floor(y0 + y * cs);
      c.fillStyle = col; c.fillRect(X, Y, Math.floor(x0 + (x + 1) * cs) - X, Math.floor(y0 + (y + 1) * cs) - Y);
    }
  }
  function pixLines(c, n, x0, y0, size, col, lw) {
    const cs = size / n;
    c.save(); c.strokeStyle = col; c.lineWidth = lw; c.beginPath();
    for (let k = 0; k <= n; k++) { c.moveTo(x0 + k * cs, y0); c.lineTo(x0 + k * cs, y0 + size); c.moveTo(x0, y0 + k * cs); c.lineTo(x0 + size, y0 + k * cs); }
    c.stroke(); c.restore();
  }
  // a darker line every 8 pixels (the middle of a 16 grid) helps with counting -- on the paper and the lesson board alike
  function boldLines(c, n, x0, y0, size, col, lw) {
    if (n < 16) return;
    const cs = size / n;
    c.save(); c.strokeStyle = col; c.lineWidth = lw; c.beginPath();
    for (let q = 8; q < n; q += 8) { c.moveTo(x0 + q * cs, y0); c.lineTo(x0 + q * cs, y0 + size); c.moveTo(x0, y0 + q * cs); c.lineTo(x0 + size, y0 + q * cs); }
    c.stroke(); c.restore();
  }
  // the teacher board for a pixel lesson (400x300 board units): the pixels from earlier steps, this step's popping in
  function drawPixBoard(c, les, i, t) {
    // (the art stops above the bottom strip, where the frame label and SHOW ME AGAIN sit)
    const P = pixPrep(les), n = P.n, size = 236, x0 = 82, y0 = 6, st = les.steps[i];
    checker(c, n, x0, y0, size);
    const colOf = (ch) => pcol(les, ch);
    const pop = (all) => all.slice(0, Math.min(all.length, Math.floor(t * Math.max(all.length / 1.6, 14))));
    let fresh = [];
    if (les.frames) {
      const k = st.play ? Math.floor(t * (les.fps || 6)) % P.frames.length : st.frame, g = P.frames[k];
      if (st.play) drawCells(c, g, n, x0, y0, size, colOf);
      else {
        if (k > 0) { c.globalAlpha = 0.25; drawCells(c, P.frames[k - 1], n, x0, y0, size, colOf); c.globalAlpha = 1; }
        const all = []; g.forEach((ch, j) => { if (ch !== '.') all.push(j); });
        const set = new Set(pop(all)); drawCells(c, g, n, x0, y0, size, colOf, (j) => set.has(j));
      }
      c.fillStyle = 'rgba(124,58,237,.85)'; c.font = '900 15px system-ui, sans-serif';
      c.fillText(st.play ? '▶ PLAYING  ' + (k + 1) + '/' + P.frames.length : 'FRAME ' + (k + 1), 6, 296);
    } else {
      const before = les.steps.slice(0, i).map((q) => q.keys).join(''), keys = st.keys || '', g = P.frames[0];
      drawCells(c, g, n, x0, y0, size, colOf, (j, ch) => before.indexOf(ch) >= 0);
      g.forEach((ch, j) => { if (keys.indexOf(ch) >= 0) fresh.push(j); });
      fresh = pop(fresh);
      const set = new Set(fresh); drawCells(c, g, n, x0, y0, size, colOf, (j) => set.has(j));
    }
    pixLines(c, n, x0, y0, size, 'rgba(46,26,71,.16)', 0.6);
    boldLines(c, n, x0, y0, size, 'rgba(46,26,71,.5)', 1.6);
    // a ring round each pixel this step adds
    if (fresh.length) {
      const cs = size / n; c.strokeStyle = '#e11d48'; c.lineWidth = 1.3;
      fresh.forEach((j) => c.strokeRect(x0 + (j % n) * cs + 0.7, y0 + ((j / n) | 0) * cs + 0.7, cs - 1.4, cs - 1.4));
    }
  }
  function pixThumb(cv, les, frame) {
    const P = pixPrep(les), c = cv.getContext('2d'), W = cv.width, H = cv.height, size = Math.round(H * 0.84), x0 = Math.round((W - size) / 2), y0 = Math.round((H - size) / 2);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#fffdf7'; c.fillRect(0, 0, W, H);
    checker(c, P.n, x0, y0, size);
    drawCells(c, P.frames[frame || 0], P.n, x0, y0, size, (ch) => pcol(les, ch));
  }

  // The pixel paper: an n x n grid of palette letters per frame ('.' = empty), with the same outside interface as makePad.
  // Next to it, the REAL SIZE box shows the art at 1x, 2x and 4x (and plays the frames).
  const PXR = 768;      // canvas pixels across
  function makePixPad(box, opts) {
    const paper = document.createElement('div'); paper.className = 'paper sq';
    const cv = makeCanvas(PXR, PXR); cv.className = 'ink'; paper.appendChild(cv); box.appendChild(paper);
    const prev = document.createElement('div'); prev.className = 'pxprev';
    box.appendChild(prev); box.classList.add('pxbox');
    const c = cv.getContext('2d');
    const undoStack = [];
    const P = {
      kind: 'pix', paper, ink: cv, n: opts.n || 16, frames: opts.frames, cur: 0, trace: false, onion: true, playing: false, fps: opts.fps || 8,
      used: { trace: false, color: false, play: false }, target: null, onChange: opts.onChange || (() => {}),
      strokes() { return this.frames[this.cur]; },
      blank() { return new Array(this.n * this.n).fill('.'); },
      geom() { const cs = Math.floor(PXR / this.n); return { cs, off: Math.floor((PXR - cs * this.n) / 2) }; },
      zooms() { return this.n <= 16 ? [1, 2, 4] : this.n <= 24 ? [1, 2, 3] : [1, 2]; },
      buildPrev() {
        prev.innerHTML = '<b>REAL SIZE</b>' + this.zooms().map((z) => '<div><canvas data-z="' + z + '"></canvas><span>' + z + '×</span></div>').join('');
        this.preview();
      },
      fit() {
        const r = box.getBoundingClientRect();
        // sideways: paper | REAL SIZE in a row; upright (a grid): REAL SIZE under the paper
        const col = getComputedStyle(box).display === 'grid';
        const s = Math.floor(col ? Math.min(r.width, r.height - prev.offsetHeight - 8) : Math.min(r.width - prev.offsetWidth - 8, r.height));
        paper.style.width = s + 'px'; paper.style.height = s + 'px';
      },
      renderFrame(x, k, o) {
        o = o || {};
        const { cs, off } = this.geom(), size = cs * this.n;
        x.clearRect(0, 0, PXR, PXR);
        checker(x, this.n, off, off, size);
        if (o.trace && this.target) { const tg = this.target(); if (tg) { x.globalAlpha = 0.3; drawCells(x, tg.g, this.n, off, off, size, (ch) => pcol(tg.les, ch)); x.globalAlpha = 1; } }
        if (o.onion && k > 0) { x.globalAlpha = 0.28; drawCells(x, this.frames[k - 1], this.n, off, off, size, (ch) => PIXC[ch]); x.globalAlpha = 1; }
        drawCells(x, this.frames[k], this.n, off, off, size, (ch) => PIXC[ch]);
        if (o.lines) {
          pixLines(x, this.n, off, off, size, 'rgba(46,26,71,.3)', Math.max(1.5, cs * 0.05));
          boldLines(x, this.n, off, off, size, 'rgba(46,26,71,.5)', Math.max(3, cs * 0.1));
        }
        if (o.mirror) { x.save(); x.strokeStyle = '#e11d48'; x.lineWidth = 3; x.setLineDash([10, 8]); x.beginPath(); x.moveTo(PXR / 2, off); x.lineTo(PXR / 2, off + size); x.stroke(); x.restore(); }
      },
      redraw() {
        if (this.playing) return;
        this.renderFrame(c, this.cur, { trace: this.trace, onion: this.onion && this.frames.length > 1, lines: tools.pgrid, mirror: tools.mirror });
        this.preview();
      },
      drawUnder() { this.redraw(); },
      preview(k) {
        const f = this.frames[k == null ? this.cur : k]; if (!f) return;
        prev.querySelectorAll('canvas').forEach((pc) => {
          const z = +pc.dataset.z, w = this.n * z;
          if (pc.width !== w) { pc.width = w; pc.height = w; pc.style.width = w + 'px'; pc.style.height = w + 'px'; }
          const x = pc.getContext('2d'); x.clearRect(0, 0, w, w);
          for (let i = 0; i < f.length; i++) { const col = PIXC[f[i]]; if (col) { x.fillStyle = col; x.fillRect((i % this.n) * z, ((i / this.n) | 0) * z, z, z); } }
        });
      },
      snap() { undoStack.push({ k: this.cur, data: this.strokes().slice() }); if (undoStack.length > 60) undoStack.shift(); },
      undo() {
        const u = undoStack.pop(); if (!u) return false;
        if (u.k < this.frames.length && u.data.length === this.n * this.n) { this.frames[u.k] = u.data; this.cur = u.k; }
        this.redraw(); this.onChange(); return true;
      },
      clear() { if (this.empty()) return; this.snap(); this.frames[this.cur] = this.blank(); this.redraw(); this.onChange(); },
      empty() { return this.frameEmpty(this.cur); },
      frameEmpty(k) { return this.frames[k].every((ch) => ch === '.'); },
      // the art alone, crisp, fitted into w x h (see-through unless white)
      image(w, h, white, frame) {
        const out = makeCanvas(w, h), x = out.getContext('2d');
        if (white) { x.fillStyle = '#fffdf7'; x.fillRect(0, 0, w, h); }
        const cs = Math.max(1, Math.floor(Math.min(w, h) * 0.9 / this.n)), size = cs * this.n;
        drawCells(x, this.frames[frame == null ? this.cur : frame], this.n, Math.round((w - size) / 2), Math.round((h - size) / 2), size, (ch) => PIXC[ch]);
        return out;
      },
      thumb(tc, k) {
        const x = tc.getContext('2d'), W = tc.width, H = tc.height, size = H - 6, x0 = Math.round((W - size) / 2);
        x.clearRect(0, 0, W, H); checker(x, this.n, x0, 3, size); drawCells(x, this.frames[k], this.n, x0, 3, size, (ch) => PIXC[ch]);
      },
      frameImage(k) { const t = makeCanvas(PXR, PXR); this.renderFrame(t.getContext('2d'), k, { lines: tools.pgrid }); return t; },
      show(img) { c.clearRect(0, 0, PXR, PXR); c.drawImage(img, 0, 0); },
      setFrame(k) { this.cur = Math.max(0, Math.min(this.frames.length - 1, k)); this.redraw(); },
      // the same art on a bigger or smaller grid, kept in the middle
      resize(n) {
        const o = this.n, d = Math.floor((n - o) / 2);
        this.frames = this.frames.map((f) => {
          const g = new Array(n * n).fill('.');
          for (let y = 0; y < o; y++) for (let x = 0; x < o; x++) { const X = x + d, Y = y + d; if (X >= 0 && Y >= 0 && X < n && Y < n) g[Y * n + X] = f[y * o + x]; }
          return g;
        });
        this.n = n; undoStack.length = 0; this.buildPrev();
      }
    };
    // tap or drag paints pixels (with a line between drag points, so fast drags leave no gaps); FILL floods the area
    // of one colour; PICK takes the colour under your finger; MIRROR paints the same pixel on the other side too
    let down = false, last = null, pid = null;
    function cellOf(e) {
      const r = cv.getBoundingClientRect(), { cs, off } = P.geom();
      const x = Math.floor(((e.clientX - r.left) * PXR / r.width - off) / cs), y = Math.floor(((e.clientY - r.top) * PXR / r.height - off) / cs);
      return x < 0 || y < 0 || x >= P.n || y >= P.n ? null : [x, y];
    }
    function paint(x, y, ch) {
      const f = P.strokes(); f[y * P.n + x] = ch;
      if (tools.mirror) f[y * P.n + (P.n - 1 - x)] = ch;
    }
    function lineTo(a, b, ch) {
      let [x0, y0] = a; const [x1, y1] = b, dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (;;) { paint(x0, y0, ch); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
    }
    function flood(x, y, ch) {
      const f = P.strokes(), n = P.n, from = f[y * n + x]; if (from === ch) return;
      const st = [x, y];
      while (st.length) {
        const yy = st.pop(), xx = st.pop();
        if (xx < 0 || yy < 0 || xx >= n || yy >= n || f[yy * n + xx] !== from) continue;
        f[yy * n + xx] = ch; st.push(xx + 1, yy, xx - 1, yy, xx, yy + 1, xx, yy - 1);
      }
    }
    const curCh = () => (tools.ptool === 'eraser' ? '.' : PX.PIX[tools.pcolor][0]);
    cv.addEventListener('pointerdown', (e) => {
      if (P.playing) { if (opts.onTapWhilePlaying) opts.onTapWhilePlaying(); return; }
      if (down) return;
      const cell = cellOf(e); if (!cell) return;
      e.preventDefault();
      const [x, y] = cell, t = tools.ptool;
      if (t === 'pick') {
        const k = PX.PIX.findIndex((q) => q[0] === P.strokes()[y * P.n + x]);
        if (k >= 0) { tools.pcolor = k; tools.ptool = 'pen'; refreshTools(toolOpts()); toast('PICKED ' + PX.PIX[k][2], 1400); } else toast('That pixel is empty.', 1400);
        return;
      }
      P.snap();
      if (t === 'fill') { flood(x, y, curCh()); if (tools.mirror) flood(P.n - 1 - x, y, curCh()); blip(520, 0.08); P.redraw(); P.onChange(); return; }
      down = true; pid = e.pointerId; last = cell;
      try { cv.setPointerCapture(pid); } catch (er) { /* */ }
      paint(x, y, curCh()); P.redraw(); blip(t === 'eraser' ? 300 : 600 + tools.pcolor * 20, 0.03, 'square', 0.02);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!down || e.pointerId !== pid) return;
      const cell = cellOf(e); if (!cell || (cell[0] === last[0] && cell[1] === last[1])) return;
      lineTo(last, cell, curCh()); last = cell; P.redraw();
    });
    function up(e) { if (!down || e.pointerId !== pid) return; down = false; pid = null; P.onChange(); }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    P.buildPrev();
    requestAnimationFrame(() => { P.fit(); P.redraw(); renderLoupe(); });
    return P;
  }
  // --- the PIXEL ART section: its own lessons, the pixel studio and example art
  function goPixel() {
    const r = ROOM_BY.pixel, ex = PX.examples;
    const next = r.lessons.find((l) => !(starsOf(l.id) & 1));
    show('pixel', '<div class="list-scr" style="--rc:' + r.color + '"><div class="head"><h2>PIXEL ART</h2><span class="sub">' + r.age + ' · ★ ' + roomStars(r) + '</span><button class="chip nav" data-act="title">BACK</button></div>' +
      '<div class="lessons">' +
        '<button class="lcard nav" data-act="pixstudio"><canvas width="240" height="180"></canvas><b>PIXEL STUDIO</b><span class="w">MAKE YOUR OWN + ANIMATE</span></button>' +
        '<button class="lcard nav" data-act="pixex"><canvas width="240" height="180"></canvas><b>EXAMPLE ART</b><span class="w">OPEN ONE AND CHANGE IT</span></button>' +
        r.lessons.map((l, k) => {
          const b = starsOf(l.id);
          return '<button class="lcard nav' + (l === next ? ' next' : '') + '" data-act="lesson" data-id="' + l.id + '"><canvas width="240" height="180"></canvas><span class="num">' + (k + 1) + '</span>' +
            '<span class="st">' + [1, 2, 4].map((m) => (b & m ? '★' : '<i>★</i>')).join('') + '</span><b>' + esc(l.name) + '</b><span class="w">' + esc(l.word) + '</span></button>';
        }).join('') + '</div></div>');
    const cvs = [...screen.querySelectorAll('.lcard canvas')];
    pixThumb(cvs[0], ex[PX.studioPic || 0]); pixThumb(cvs[1], ex[PX.examplesPic || 1]);
    r.lessons.forEach((l, k) => pixThumb(cvs[k + 2], l));
    navFirst();
  }
  // data: something to open instead of what was there; from: its id, if it's from the sketchbook
  function goPixStudio(data, from) {
    const saved = data || load(PIX_KEY);
    let n = 16, frames = null, fps = 8;
    if (saved && saved.n >= 4 && saved.n <= 64 && Array.isArray(saved.frames) && saved.frames.length) {
      n = saved.n; fps = saved.fps || 8;
      frames = saved.frames.map((f) => (typeof f === 'string' ? f.split('') : f.slice())).filter((f) => f.length === n * n);
      if (!frames.length) frames = null;
    }
    show('pixstudio', '<div class="lesson free pxstudio" style="--rc:#10b981">' +
      '<div class="head"><h2>PIXEL STUDIO</h2><button class="chip nav pxsize" data-act="pixnew">▦ ' + n + '×' + n + '</button><button class="chip nav" data-act="pixex">EXAMPLES</button>' +
        '<button class="chip nav" data-act="tobook">★ SAVE</button><button class="chip nav" data-act="paintit">🎨 PAINT IT</button><button class="chip nav" data-act="pixel">BACK</button></div>' +
      '<div class="work"><div class="wrow"><div class="paperbox"></div>' + railHTML() + '</div>' + stripHTML() + '</div>' + panelHTML({ flip: true, pixel: true }) + '</div>');
    pad = makePixPad(screen.querySelector('.paperbox'), { n, frames: frames || [new Array(n * n).fill('.')], fps, onChange: () => { updateThumb(); freeSaveSoon(); }, onTapWhilePlaying: stopPlay });
    lessonState = null;
    renderStrip();
    if (data) { setPlace(from || null); freeSaveSoon(); }
    else if (!saved) toast('Tap a square to color it. Pick a size, or open some EXAMPLES!', 4500);
  }
  function pixSizeSheet() {
    openSheet('<h2>HOW BIG?</h2><p>Small grids are quick and chunky. Big grids fit in more detail.</p><div class="btns pxsizes">' +
      PIX_SIZES.map((z) => '<button class="go ' + (pad && z === pad.n ? 'teal ' : 'blue ') + 'nav" data-act="pixsize" data-v="' + z + '">' + z + ' × ' + z + '</button>').join('') + '</div>' +
      '<p>Your picture stays in the middle. Want a blank page? Tap CLEAR after.</p>' +
      '<div class="btns"><button class="go ghost nav" data-act="closesheet">CANCEL</button></div>');
  }
  function pixSize(z) {
    closeSheet(); if (!pad || pad.kind !== 'pix' || z === pad.n) return;
    stopPlay(); pad.resize(z);
    const el = screen.querySelector('.pxsize'); if (el) el.textContent = '▦ ' + z + '×' + z;
    pad.fit(); pad.redraw(); renderStrip(); freeSaveSoon();
  }
  function pixExamples() {
    openSheet('<h2>EXAMPLE ART</h2><p>Open one in the Pixel Studio, then change it any way you like! ▶ ones move.</p>' +
      '<div class="pxex">' + PX.examples.map((e, k) => '<div class="pxe"><button class="nav" data-act="pixload" data-v="' + k + '"><canvas width="120" height="100"></canvas><b>' + esc(e.name) + (e.frames ? ' ▶' : '') + '</b></button>' +
        '<div class="pxeb"><button class="nav" data-act="exwatch" data-v="' + k + '" title="Watch">▶ WATCH</button><button class="nav" data-act="exgif" data-v="' + k + '" title="Save as GIF">GIF</button></div></div>').join('') + '</div>' +
      '<div class="btns"><button class="go ghost nav" data-act="closesheet">CLOSE</button></div>');
    sheet.querySelectorAll('.pxex canvas').forEach((cv, k) => pixThumb(cv, PX.examples[k]));
  }
  function pixLoad(k) {
    const e = PX.examples[k]; if (!e) return;
    const P = pixPrep(e);
    const data = { n: P.n, fps: e.fps || 8, frames: P.frames.map((g) => g.map((ch) => (ch === '.' ? '.' : palOf(e, ch)))) };
    const go = () => { goPixStudio(data); toast(e.name + (e.frames ? ': press PLAY!' : ''), 2500); };
    const mine = cur.name === 'pixstudio' && pad ? pad.frames.some((f, j) => !pad.frameEmpty(j))
      : ((load(PIX_KEY) || {}).frames || []).some((f) => /[^.]/.test(typeof f === 'string' ? f : f.join('')));
    if (mine) { confirmSheet('SWAP YOUR PIXEL ART FOR ' + e.name + '?', go); return; }
    go();
  }

  // ================================================================ the TOOLS loupe
  // Tools, colours and sizes live in a panel that opens from the round LOUPE beside the paper (like DreamCanvas), so
  // the paper gets all the room. In a lesson the panel opens over the lesson text, never over the paper; tapping the
  // paper tucks it away. HOLD the loupe for a fan of your last colours.
  const INK_TOOLS = [['pencil', '✏️', 'PENCIL'], ['marker', '🖍️', 'MARKER'], ['shade', '🌫️', 'SHADE'], ['blend', '👆', 'BLEND'], ['fill', '🪣', 'FILL'], ['eraser', '🧽', 'ERASER']];
  const PIX_TOOLS = [['pen', '✏️', 'PEN'], ['fill', '🪣', 'FILL'], ['eraser', '🧽', 'ERASER'], ['pick', '💧', 'PICK']];
  const TOOL_ABOUT = {
    pencil: 'Crisp lines for drawing.', marker: 'Thick, bold lines.',
    shade: 'Soft shading. Go over a spot again and it gets darker, so you can go smoothly from light to dark.',
    blend: 'Smudge it with your finger! Rub over shading to make it smooth and soft.',
    fill: 'Tap inside a closed shape to color it in.', eraser: 'Rubs out lines and shading.',
    pen: 'Tap or drag to color the squares.', pick: 'Tap a square on your picture to pick up its color.'
  };
  let lopen = false, fanEl = null, holdT = 0, held = false, holdHi = null, holdSkip = false;
  tools.recentV = []; tools.recentP = []; tools.recentTV = []; tools.recentTP = [];
  function railHTML() {
    return '<div class="rail"><button class="q nav" data-act="undo"><i>↶</i>UNDO</button>' +
      '<div class="lquick"></div><div class="lwrap"><button class="loupe nav" data-act="loupe" aria-label="Tools and colors"><span class="blob"></span><span class="lic"></span><span class="lx">✕</span></button><span class="lcap">TOOLS</span></div></div>';
  }
  function panelHTML(o) { return '<div class="tpanel">' + panelInner(o || {}) + '</div>'; }
  function swatch(a, k, hex, on, title) {
    return '<button class="sw nav' + (on ? ' on' : '') + '" data-act="' + a + '" data-v="' + k + '"' + (title ? ' title="' + title + '"' : '') + ' style="background:' + hex + '"></button>';
  }
  function panelInner(o) {
    const pix = !!o.pixel, T = pix ? PIX_TOOLS : INK_TOOLS, curT = pix ? tools.ptool : tools.tool;
    let h = '<div class="pc1"><div class="phead"><b>TOOLS</b><button class="chip nav" data-act="loupe">DONE ✕</button></div>' +
      '<div class="ptools">' + T.map((t) => '<button class="tbtn nav' + (curT === t[0] ? ' on' : '') + '" data-act="' + (pix ? 'ptool' : 'tool') + '" data-v="' + t[0] + '"><i>' + t[1] + '</i>' + t[2] + '</button>').join('') +
        (pix ? '<button class="tbtn nav' + (tools.mirror ? ' on' : '') + '" data-act="mirror"><i>🦋</i>MIRROR</button>' : '') + '</div>' +
      '<div class="pabout">' + esc(TOOL_ABOUT[curT] || '') + '</div>';
    if (!pix) {
      const szDot = (k) => [0.45, 0.75, 1.15][k];
      h += '<div class="psizes"><span>SIZE</span>' + [0, 1, 2].map((k) => '<button class="szb nav' + (tools.size === k ? ' on' : '') + '" data-act="size" data-v="' + k + '"><b style="width:' + szDot(k) + 'em;height:' + szDot(k) + 'em"></b></button>').join('') + '</div>';
    }
    h += '<div class="ptoggles">' +
      '<button class="tbtn nav" data-act="clear"><i>🗑️</i>CLEAR</button>' +
      (o.trace ? '<button class="tbtn nav' + (pad && pad.trace ? ' on' : '') + '" data-act="trace"><i>👻</i>TRACE</button>' : '') +
      '<button class="tbtn nav' + ((pix ? tools.pgrid : tools.grid) ? ' on' : '') + '" data-act="grid"><i>#</i>GRID</button>' +
      (o.flip ? '<button class="tbtn nav' + (pad && pad.onion ? ' on' : '') + '" data-act="onion"><i>🧅</i>ONION</button>' : '') + '</div></div>';
    h += '<div class="pc2"><b class="plbl">COLORS</b>';
    if (!pix) {
      // a gray ramp for shading, then every colour light / medium / dark (the lit side, the middle, the shadow side)
      h += '<div class="pcols grays">' + COLORS.slice(0, GRAYS).map((c, k) => swatch('color', k, c, tools.color === k)).join('') + '</div>' +
        '<div class="pcols hues">' + [0, 1, 2].map((row) => HUES.map((x, j) => { const k = GRAYS + j * 3 + row; return swatch('color', k, COLORS[k], tools.color === k, x[0]); }).join('')).join('') + '</div>' +
        '<div class="plbl small">LIGHT · MEDIUM · DARK</div>';
    } else {
      h += '<div class="pcols pix">' + PX.PIX.map((q, k) => swatch('pcolor', k, q[1], tools.pcolor === k, q[2])).join('') + '</div>';
    }
    return h + '</div>';
  }
  function curHex() {
    if (pad && pad.kind === 'pix') return tools.ptool === 'eraser' ? '#ffffff' : PX.PIX[tools.pcolor][1];
    return tools.tool === 'eraser' || tools.tool === 'blend' ? '#ffffff' : COLORS[tools.color];
  }
  function renderLoupe() {
    const l = screen.querySelector('.loupe'); if (!l) return;
    const pix = pad && pad.kind === 'pix', t = (pix ? PIX_TOOLS : INK_TOOLS).find((x) => x[0] === (pix ? tools.ptool : tools.tool));
    l.querySelector('.blob').style.background = curHex();
    l.querySelector('.lic').textContent = t ? t[1] : '';
    l.classList.toggle('glow', !save.loupeSeen);
    // the last 2 tools and last 2 colors you used sit right by the loupe, one tap away
    const q = screen.querySelector('.lquick'); if (!q) return;
    const T = pix ? PIX_TOOLS : INK_TOOLS, curT = pix ? tools.ptool : tools.tool, curC = pix ? tools.pcolor : tools.color;
    const rt = (pix ? tools.recentTP : tools.recentTV).filter((x) => x !== curT && T.some((y) => y[0] === x));
    (pix ? ['pen', 'eraser', 'fill'] : ['pencil', 'eraser', 'marker']).forEach((x) => { if (rt.indexOf(x) < 0 && x !== curT) rt.push(x); });
    const rc = (pix ? tools.recentP : tools.recentV).filter((k) => k !== curC);
    (pix ? [0, 3, 5, 14] : [0, 1, GRAYS + 4, GRAYS + 10]).forEach((k) => { if (rc.indexOf(k) < 0 && k !== curC) rc.push(k); });
    q.innerHTML = rt.slice(0, 2).map((x) => { const t = T.find((y) => y[0] === x); return '<button class="qt nav" data-act="' + (pix ? 'ptool' : 'tool') + '" data-v="' + x + '" title="' + t[2] + '">' + t[1] + '</button>'; }).join('') +
      rc.slice(0, 2).map((k) => '<button class="qc nav" data-act="' + (pix ? 'pcolor' : 'color') + '" data-v="' + k + '" style="background:' + (pix ? PX.PIX[k][1] : COLORS[k]) + '"></button>').join('');
  }
  function noteTool(was) {
    const pix = pad && pad.kind === 'pix', r = pix ? tools.recentTP : tools.recentTV;
    const i = r.indexOf(was); if (i >= 0) r.splice(i, 1);
    r.unshift(was); if (r.length > 4) r.length = 4;
  }
  function refreshTools(o) {
    const el = screen.querySelector('.tpanel'); if (el) el.innerHTML = panelInner(o || toolOpts());
    if (el && lopen && document.body.classList.contains('navmode') && (!focusEl || !document.contains(focusEl))) setFocus(el.querySelector('.nav'));
    renderLoupe();
  }
  function placePanel(panel) {
    const host = screen.querySelector('.lesson'); if (!host || !panel) return;
    const hr = host.getBoundingClientRect(), em = parseFloat(stage.style.fontSize) || 12;
    const teach = host.querySelector('.teach'), tall = document.documentElement.classList.contains('tall');
    let r;
    panel.classList.toggle('bottom', !!teach || tall);
    if (teach || tall) {
      // along the bottom, as tall as it needs: in a lesson the example at the top stays in sight; sideways it leaves the
      // rail (UNDO + the loupe) uncovered
      const rail = host.querySelector('.rail'), rr = rail ? rail.getBoundingClientRect() : null;
      const right = !tall && rr ? rr.left - hr.left - 0.5 * em : hr.width - 0.7 * em;
      const hd = host.querySelector('.head').getBoundingClientRect();
      Object.assign(panel.style, { left: 0.7 * em + 'px', width: (right - 0.7 * em) + 'px', top: 'auto', bottom: (tall && rr ? hr.bottom - rr.top + 0.3 * em : 0.7 * em) + 'px', height: 'auto',
        maxHeight: (hr.height - (hd.bottom - hr.top) - 1.2 * em) + 'px' });
      return;
    } else {
      const hd = host.querySelector('.head').getBoundingClientRect(), top = hd.bottom - hr.top + 0.4 * em;
      r = { l: 0.7 * em, t: top, w: 19 * em, h: hr.height - top - 0.7 * em };
    }
    Object.assign(panel.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px', bottom: 'auto', maxHeight: 'none' });
  }
  function setLoupe(on) {
    const panel = screen.querySelector('.tpanel'); if (!panel) { lopen = false; return; }
    lopen = !!on; closeFan();
    if (lopen) placePanel(panel);
    panel.classList.toggle('open', lopen);
    const host = screen.querySelector('.lesson'); if (host) host.classList.toggle('lopen', lopen);
    if (lopen) { if (document.body.classList.contains('navmode')) setFocus(panel.querySelector('.nav')); }
    else if (focusEl && focusEl.closest('.tpanel')) setFocus(document.body.classList.contains('navmode') ? screen.querySelector('.loupe') : null);
  }
  function noteRecent() {
    const pix = pad && pad.kind === 'pix', r = pix ? tools.recentP : tools.recentV, k = pix ? tools.pcolor : tools.color;
    const i = r.indexOf(k); if (i >= 0) r.splice(i, 1);
    r.unshift(k); if (r.length > 7) r.length = 7;
  }
  // hold the loupe: your last colours fan out round it; slide onto one and let go (or tap one)
  function openFan() {
    closeFan();
    const l = screen.querySelector('.loupe'); if (!l || !pad) return;
    const pix = pad.kind === 'pix', list = (pix ? tools.recentP : tools.recentV).filter((k) => k !== (pix ? tools.pcolor : tools.color)).slice(0, 6);
    if (!list.length) { toast('Pick a few colors first. Then HOLD the loupe to get them back fast!', 2800); return; }
    const sr = stage.getBoundingClientRect(), lr = l.getBoundingClientRect(), em = parseFloat(stage.style.fontSize) || 12;
    const cx = lr.left + lr.width / 2 - sr.left, cy = lr.top + lr.height / 2 - sr.top, R = 5.4 * em;
    const tall = document.documentElement.classList.contains('tall');
    const a0 = tall ? 200 : 165, a1 = tall ? 340 : 275;
    fanEl = document.createElement('div'); fanEl.className = 'fan';
    fanEl.innerHTML = list.map((k, j) => {
      const an = (a0 + (a1 - a0) * (list.length > 1 ? j / (list.length - 1) : 0.5)) * Math.PI / 180;
      return '<button class="wh" data-k="' + k + '" style="left:' + (cx + Math.cos(an) * R) + 'px;top:' + (cy + Math.sin(an) * R) + 'px;background:' + (pix ? PX.PIX[k][1] : COLORS[k]) + ';animation-delay:' + j * 25 + 'ms"></button>';
    }).join('');
    stage.appendChild(fanEl);
    blip(880, 0.06);
  }
  function closeFan() { if (fanEl) { fanEl.remove(); fanEl = null; } holdHi = null; }
  function pickRecent(k) { act(pad && pad.kind === 'pix' ? 'pcolor' : 'color', { dataset: { v: String(k) } }); closeFan(); }
  function light(b) { if (holdHi === b) return; if (holdHi) holdHi.classList.remove('hi'); holdHi = b; if (b) b.classList.add('hi'); }
  screen.addEventListener('pointerdown', (e) => {
    const l = e.target.closest && e.target.closest('.loupe'); if (!l || lopen) return;
    held = false; clearTimeout(holdT);
    try { l.setPointerCapture(e.pointerId); } catch (er) { /* */ }
    holdT = setTimeout(() => { held = true; openFan(); }, 320);
  });
  screen.addEventListener('pointermove', (e) => {
    if (!held || !fanEl) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    light(el && el.classList && el.classList.contains('wh') ? el : null);
  });
  function holdEnd(e) {
    clearTimeout(holdT);
    if (!held) return;
    held = false; holdSkip = true; setTimeout(() => { holdSkip = false; }, 400);
    if (holdHi && e.type === 'pointerup') pickRecent(+holdHi.dataset.k);
  }
  screen.addEventListener('pointerup', holdEnd); screen.addEventListener('pointercancel', holdEnd);
  stage.addEventListener('pointerdown', (e) => {
    const t = e.target; if (!t.closest) return;
    if (fanEl) {
      const b = t.closest('.wh'); if (b) pickRecent(+b.dataset.k);
      if (!t.closest('.loupe')) { closeFan(); e.stopPropagation(); return; }
    }
    // with the panel open, a tap on the paper just tucks it away (it doesn't draw)
    if (lopen && !t.closest('.tpanel') && !t.closest('.loupe') && !t.closest('.sheet')) {
      if (t.closest('.paper')) { setLoupe(false); e.stopPropagation(); e.preventDefault(); }
      else if (!t.closest('[data-act]')) setLoupe(false);
    }
  }, true);
  function stripHTML() {
    return '<div class="strip"></div>';
  }
  function renderStrip() {
    const el = screen.querySelector('.strip'); if (!el || !pad) return;
    const want = lessonState && cur.name === 'lesson' && lessonState.les.flip ? lessonState.les.steps[lessonState.i].frame : -1;
    el.innerHTML = '<div class="sbtns"><button class="tbtn nav" data-act="fnew"><i>➕</i>NEW</button>' +
      '<button class="tbtn nav" data-act="fcopy"><i>⧉</i>COPY</button>' +
      '<button class="tbtn nav" data-act="fdel"><i>✖</i>DELETE</button>' +
      '<button class="tbtn nav' + (pad.playing ? ' on' : '') + '" data-act="play"><i>' + (pad.playing ? '⏹' : '▶') + '</i>' + (pad.playing ? 'STOP' : 'PLAY') + '</button>' +
      '<button class="tbtn nav fps" data-act="speed"><i>' + pad.fps + '</i>FPS</button>' +
      '<button class="tbtn nav" data-act="watch"><i>👁️</i>WATCH</button></div><div class="sframes">' +
      pad.frames.map((f, k) => '<button class="frame nav' + (k === pad.cur ? ' on' : '') + (k === want && k !== pad.cur ? ' want' : '') + '" data-act="frame" data-v="' + k + '"><canvas width="96" height="72"></canvas><span>' + (k + 1) + '</span></button>').join('') + '</div>';
    el.querySelectorAll('.frame canvas').forEach((cv, k) => pad.thumb(cv, k));
    const on = el.querySelector('.frame.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function updateThumb() {
    const el = screen.querySelector('.strip .frame.on canvas'); if (!el || !pad) return;
    pad.thumb(el, pad.cur);
  }

  // flipbook playback
  let playT = 0, playK = 0, playCache = null;
  function startPlay() {
    if (!pad || pad.frames.length < 2) { toast('Make at least 2 frames, then PLAY!'); return; }
    pad.playing = true; pad.used.play = true; playT = 0; playK = 0;
    playCache = pad.frames.map((f, k) => pad.frameImage(k));
    pad.drawUnder(); renderStrip();
  }
  function stopPlay() { if (!pad || !pad.playing) return; pad.playing = false; playCache = null; pad.redraw(); renderStrip(); }
  function playTick(dt) {
    if (!pad || !pad.playing || !playCache) return;
    playT += dt;
    const k = Math.floor(playT * pad.fps) % playCache.length;
    if (k === playK && playT > dt) return;
    playK = k;
    pad.show(playCache[k]);
    if (pad.kind === 'pix') pad.preview(k);
  }


  // ================================================================ WATCH: your animation on its own, big, no grid or paper
  // src: { kind: 'pix', n, frames: [n*n letters], fps } or { kind: 'ink', imgs: [canvas], fps }
  let watch = null;
  function padAnim() {
    if (pad.kind === 'pix') return { kind: 'pix', n: pad.n, frames: pad.frames.map((f) => f.slice()), fps: pad.fps };
    return { kind: 'ink', imgs: pad.frames.map((f, k) => pad.image(640, 480, false, k)), fps: pad.fps || 8 };
  }
  function exampleAnim(e) {
    const P = pixPrep(e);
    return { kind: 'pix', n: P.n, frames: P.frames.map((g) => g.map((ch) => (ch === '.' ? '.' : palOf(e, ch)))), fps: e.fps || 8, name: e.name };
  }
  function bookAnim(e) {
    const a = e.anim;
    if (a.kind === 'pix') return { kind: 'pix', n: a.n, frames: a.frames.map((f) => (typeof f === 'string' ? f.split('') : f)), fps: a.fps || 8, name: e.name };
    return { kind: 'ink', imgs: a.imgs.map((u) => { const im = new Image(); im.src = u; return im; }), fps: a.fps || 8, name: e.name };
  }
  // one frame of pixel art as a canvas, 1 canvas pixel per art pixel (shown big with crisp edges)
  function pixFrameCanvas(n, f) {
    const c = makeCanvas(n, n), x = c.getContext('2d');
    for (let i = 0; i < f.length; i++) { const col = PIXC[f[i]]; if (col) { x.fillStyle = col; x.fillRect(i % n, (i / n) | 0, 1, 1); } }
    return c;
  }
  function openWatch(src) {
    closeWatch();
    if (!src || !(src.frames || src.imgs) || !(src.frames || src.imgs).length) return;
    const el = document.createElement('div'); el.className = 'watch';
    el.innerHTML = '<div class="wview"><canvas></canvas></div><div class="wbar"></div>';
    screen.appendChild(el);
    const cv = el.querySelector('canvas');
    const pics = src.kind === 'pix' ? src.frames.map((f) => pixFrameCanvas(src.n, f)) : src.imgs;
    if (src.kind === 'pix') { cv.width = src.n; cv.height = src.n; cv.classList.add('crisp'); } else { cv.width = 640; cv.height = 480; }
    watch = { el, cv, pics, src, fps: src.fps || 8, t: 0, k: -1, bg: 'dark' };
    watchBar(); watchDraw(0);
    navFirst();
  }
  function watchBar() {
    if (!watch) return;
    const w = watch;
    w.el.className = 'watch bg-' + w.bg;
    const many = w.pics.length > 1;
    w.el.querySelector('.wbar').innerHTML =
      '<div class="wseg">' + [['dark', '🌙 DARK'], ['light', '☀️ LIGHT'], ['clear', '▦ SEE-THROUGH']].map((b) => '<button class="chip nav' + (w.bg === b[0] ? ' on' : '') + '" data-act="wbg" data-v="' + b[0] + '">' + b[1] + '</button>').join('') + '</div>' +
      (many ? '<button class="chip nav" data-act="wfps">⏱ ' + w.fps + ' FPS</button>' : '') +
      (w.src.kind === 'pix' ? '<button class="chip nav gifb" data-act="wgif">💾 SAVE GIF</button>' : '') +
      '<button class="chip nav" data-act="wclose">CLOSE ✕</button>';
  }
  function watchDraw(k) {
    const w = watch; if (!w) return;
    const x = w.cv.getContext('2d'), p = w.pics[k % w.pics.length];
    x.clearRect(0, 0, w.cv.width, w.cv.height);
    if (p && (p.width || p.naturalWidth)) x.drawImage(p, 0, 0, w.cv.width, w.cv.height);
    w.k = k;
  }
  function watchTick(dt) {
    const w = watch; if (!w || w.pics.length < 2) { if (w && w.k < 0) watchDraw(0); return; }
    w.t += dt;
    const k = Math.floor(w.t * w.fps) % w.pics.length;
    if (k !== w.k) watchDraw(k);
  }
  function closeWatch() { if (watch) { watch.el.remove(); watch = null; } }

  // ================================================================ GIF: a real animated GIF of pixel art, to keep or share
  function gifBytes(src, bg, fps) {
    const n = src.n, scale = Math.max(1, Math.floor(360 / n)), W = n * scale;
    // colour 0 is the background (or see-through), then the palette
    const bgHex = bg === 'light' ? '#fffdf7' : bg === 'dark' ? '#4a3d6e' : '#000000';
    const pal = [bgHex].concat(PX.PIX.map((q) => q[1]));
    let bits = 1; while ((1 << bits) < pal.length) bits++;
    const size = 1 << bits;
    const idxOf = {}; PX.PIX.forEach((q, i) => { idxOf[q[0]] = i + 1; });
    const out = [];
    const b = (v) => out.push(v & 255), w16 = (v) => { b(v); b(v >> 8); }, str = (t) => { for (let i = 0; i < t.length; i++) b(t.charCodeAt(i)); };
    str('GIF89a'); w16(W); w16(W); b(0x80 | ((bits - 1) << 4) | (bits - 1)); b(0); b(0);
    for (let i = 0; i < size; i++) { const h = pal[i] || '#000000'; b(parseInt(h.slice(1, 3), 16)); b(parseInt(h.slice(3, 5), 16)); b(parseInt(h.slice(5, 7), 16)); }
    if (src.frames.length > 1) { b(0x21); b(0xff); b(11); str('NETSCAPE2.0'); b(3); b(1); w16(0); b(0); }      // loop forever
    const delay = Math.max(2, Math.round(100 / fps));      // in 1/100 s (browsers treat under 2 as slow, so 60 fps plays at 50)
    const minSize = Math.max(2, bits);
    src.frames.forEach((f) => {
      b(0x21); b(0xf9); b(4); b((2 << 2) | (bg === 'clear' ? 1 : 0)); w16(delay); b(0); b(0);
      b(0x2c); w16(0); w16(0); w16(W); w16(W); b(0);
      const px = new Uint8Array(W * W);
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) px[y * W + x] = idxOf[f[((y / scale) | 0) * n + ((x / scale) | 0)]] || 0;
      b(minSize);
      const data = lzw(minSize, px);
      for (let i = 0; i < data.length; i += 255) { const c = data.slice(i, i + 255); b(c.length); c.forEach(b); }
      b(0);
    });
    b(0x3b);
    return new Uint8Array(out);
  }
  // GIF's LZW (the same steps as the well-known omggif encoder)
  function lzw(minSize, idx) {
    const clear = 1 << minSize, eoi = clear + 1, bytes = [];
    let size = minSize + 1, next = eoi + 1, table = new Map(), cur = 0, nb = 0;
    const emit = (code) => { cur |= code << nb; nb += size; while (nb >= 8) { bytes.push(cur & 255); cur >>>= 8; nb -= 8; } };
    emit(clear);
    let code = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = (code << 8) | k, v = table.get(key);
      if (v !== undefined) { code = v; continue; }
      emit(code);
      if (next === 4096) { emit(clear); next = eoi + 1; size = minSize + 1; table = new Map(); }
      else { if (next >= (1 << size)) size++; table.set(key, next++); }
      code = k;
    }
    emit(code); emit(eoi);
    if (nb > 0) bytes.push(cur & 255);
    return bytes;
  }
  function saveGif(src, bg, fps) {
    if (!src || src.kind !== 'pix') { toast('GIFs are for pixel art.'); return; }
    const blob = new Blob([gifBytes(src, bg, fps)], { type: 'image/gif' });
    const name = (src.name || 'pixel-art').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.gif';
    saveFile(blob, name);
  }
  // tablets and phones get the share sheet (Save to Photos / Files); computers download it
  function saveFile(blob, name) {
    if (blob.type === 'image/gif') MickleGallery.keep(blob, name);     // the sketchbook's copy doesn't move
    const file = typeof File === 'function' ? new File([blob], name, { type: blob.type }) : null;
    const touch = matchMedia && matchMedia('(pointer: coarse)').matches;
    if (touch && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(() => {});
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('SAVED ' + name.toUpperCase(), 2000);
  }

  // ================================================================ screens
  const cur = { name: '' };
  let sheet = null, raf = 0, boardAnim = null, titleAnim = null;
  function show(name, html) {
    cur.name = name; hush(); lopen = false; closeFan(); closeWatch();
    stopPlay(); pad = null; boardAnim = null; titleAnim = null;
    screen.innerHTML = html; closeSheet(); focusEl = null;
  }
  function starsOf(id) { return save.stars[id] || 0; }
  function starCount(bits) { return (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1); }
  function roomStars(r) { return r.lessons.reduce((s, l) => s + starCount(starsOf(l.id)), 0); }

  // --- title
  function goTitle() {
    show('title', '<div class="title-scr">' +
      '<div class="title-art"><canvas width="600" height="600"></canvas></div>' +
      '<div class="title-col"><div class="logo">DREAM<br>DRAW</div><div class="tagline">Learn to draw, step by step</div>' +
      '<div class="row2"><button class="go nav" data-act="rooms">LESSONS</button><button class="go teal nav" data-act="pixel">PIXEL ART</button></div>' +
      '<div class="row2"><button class="go blue nav" data-act="free">FREE DRAW</button><button class="go pink nav" data-act="flipfree">FLIPBOOK</button></div>' +
      '<div class="row2"><button class="go purple nav" data-act="book">MY SKETCHBOOK</button><button class="go gold nav" data-act="canvas">DREAMCANVAS</button></div>' +
      '<button class="go blue nav" data-act="seegallery">GALLERY</button>' +
      '</div></div>');
    // the easel on the title draws Shape Zoo pictures step by step, forever
    const cv = screen.querySelector('.title-art canvas');
    const pool = ROOM_BY.zoo.lessons;
    titleAnim = { cv, les: pool[(Math.random() * pool.length) | 0], i: 0, t: 0, hold: 0, pool };
    navFirst();
  }
  function titleTick(dt) {
    const a = titleAnim; if (!a) return;
    const c = a.cv.getContext('2d'), W = 600;
    a.t += dt;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, W);
    // easel
    c.strokeStyle = '#c08a52'; c.lineWidth = 22; c.lineCap = 'round';
    c.beginPath(); c.moveTo(300, 30); c.lineTo(120, 590); c.moveTo(300, 30); c.lineTo(480, 590); c.moveTo(300, 30); c.lineTo(300, 560); c.stroke();
    c.fillStyle = '#fffdf7'; c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 24; c.shadowOffsetY = 8;
    c.fillRect(60, 60, 480, 360); c.shadowColor = 'transparent';
    c.fillStyle = '#c08a52'; c.fillRect(40, 418, 520, 26);
    c.save(); c.translate(60, 60); c.scale(1.2, 1.2);
    const done = drawLessonAnim(c, a.les, a.i, a.t);
    c.restore();
    if (done) {
      a.hold += dt;
      if (a.hold > (a.i === a.les.steps.length - 1 ? 2.6 : 0.5)) {
        a.hold = 0; a.t = 0; a.i++;
        if (a.i >= a.les.steps.length) { let n; do { n = a.pool[(Math.random() * a.pool.length) | 0]; } while (n === a.les && a.pool.length > 1); a.les = n; a.i = 0; }
      }
    }
  }

  // --- rooms
  const ROOM_PIC = { zoo: 'cat', workshop: 'caterpillar', studio: 'bean', motion: 'squash' };
  function goRooms() {
    show('rooms', '<div class="rooms-scr"><div class="head"><h2>PICK A ROOM</h2><button class="chip nav" data-act="title">BACK</button></div>' +
      '<div class="rooms">' + L.rooms.map((r) => '<button class="room nav" data-act="room" data-id="' + r.id + '" style="--rc:' + r.color + '"><canvas width="320" height="240"></canvas>' +
        '<div class="age">' + r.age + '</div><b>' + esc(r.name) + '</b><span>' + esc(r.blurb) + '</span><div class="stars">★ ' + roomStars(r) + ' / ' + (r.lessons.length * 3) + '</div></button>').join('') + '</div>' +
      '<div class="grownups"><b>FOR GROWN-UPS:</b> Shape Zoo builds pictures from a small alphabet of shapes, like the classic kids’ drawing books by Ed Emberley. ' +
      '3D Workshop is a draw-along in the spirit of Mark Kistler, with words like shading, shadow, overlap and size. Thinking Studio breaks things into forms, perspective and light, ' +
      'as in How to Think When You Draw by the Etherington brothers. Motion Lab teaches flipbook animation. Their books are wonderful next steps.</div></div>');
    screen.querySelectorAll('.room canvas').forEach((cv, k) => thumb(cv, LESSON_BY[ROOM_PIC[L.rooms[k].id]]));
    navFirst();
  }

  // --- lessons in a room
  let lastRoom = 'zoo';
  function goRoom(id) {
    if (id === 'pixel') { goPixel(); return; }
    const r = ROOM_BY[id] || ROOM_BY.zoo; lastRoom = r.id;
    const next = r.lessons.find((l) => !(starsOf(l.id) & 1));
    show('list', '<div class="list-scr" style="--rc:' + r.color + '"><div class="head"><h2>' + esc(r.name) + '</h2><span class="sub">' + r.age + ' · ★ ' + roomStars(r) + '</span><button class="chip nav" data-act="rooms">BACK</button></div>' +
      '<div class="lessons">' + r.lessons.map((l, k) => {
        const b = starsOf(l.id);
        return '<button class="lcard nav' + (l === next ? ' next' : '') + '" data-act="lesson" data-id="' + l.id + '"><canvas width="240" height="180"></canvas><span class="num">' + (k + 1) + '</span>' +
          '<span class="st">' + [1, 2, 4].map((m) => (b & m ? '★' : '<i>★</i>')).join('') + '</span><b>' + esc(l.name) + '</b><span class="w">' + esc(l.word) + '</span></button>';
      }).join('') + '</div></div>');
    const cards = [...screen.querySelectorAll('.lcard canvas')];
    let k = 0;
    (function nextThumb() { if (cur.name !== 'list' || k >= cards.length) return; thumb(cards[k], r.lessons[k]); k++; requestAnimationFrame(nextThumb); })();
    navFirst();
    if (next) { const el = screen.querySelector('.lcard.next'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
  }

  // --- a lesson
  let lessonState = null;
  const wip = {};      // drawings in progress this visit, by lesson id
  function goLesson(id, fresh) {
    const les = LESSON_BY[id]; if (!les) return;
    if (les.pixel) pixPrep(les); else lessonItems(les);
    const r = les.room;
    if (fresh || !wip[id]) wip[id] = { frames: [les.pixel ? new Array(pixPrep(les).n * pixPrep(les).n).fill('.') : []], i: 0, used: { trace: false, color: false, play: false } };
    const w = wip[id];
    show('lesson', '<div class="lesson' + (lessonHidden ? ' nolesson' : '') + '" style="--rc:' + r.color + '">' +
      '<div class="head"><h2>' + esc(les.name) + '</h2><span class="sub">' + esc(r.name) + ' · LESSON ' + (les.idx + 1) + '</span>' +
        // the lesson pane folds away for a bigger paper; its step buttons come up here while it's hidden
        '<button class="chip nav minis" data-act="prev">◀</button><button class="chip nav minis" data-act="next">NEXT ▶</button>' +
        '<button class="chip nav fold" data-act="fold">' + (lessonHidden ? '📖 SHOW LESSON' : '📖 HIDE LESSON') + '</button>' +
        '<button class="chip nav' + (save.speak ? ' on' : '') + '" data-act="voice">' + (save.speak ? '🔊 VOICE' : '🔇 VOICE') + '</button>' +
        '<button class="chip nav" data-act="room" data-id="' + r.id + '">LESSONS</button></div>' +
      '<div class="teach glass"><div class="board"><canvas width="800" height="600"></canvas><span class="word">' + esc(les.word) + '</span><button class="replay nav" data-act="replay">↻ SHOW ME AGAIN</button></div>' +
        '<div class="say"></div><div class="dots"></div>' +
        '<div class="stepnav"><button class="go ghost nav" data-act="prev">◀</button><button class="go next nav" data-act="next">NEXT ▶</button></div></div>' +
      '<div class="work"><div class="wrow"><div class="paperbox"></div>' + railHTML() + '</div>' + (les.flip ? stripHTML() : '') + '</div>' + panelHTML({ trace: true, flip: les.flip, pixel: les.pixel }) + '</div>');
    const padOpts = { frames: w.frames, fps: les.fps || 8, onChange: () => { if (les.flip) updateThumb(); }, onTapWhilePlaying: stopPlay };
    if (les.pixel) {
      padOpts.n = pixPrep(les).n;
      pad = makePixPad(screen.querySelector('.paperbox'), padOpts);
      // TRACE shows the lesson's pixels up to this step (animations: the frame you are on), in its palette colours
      pad.target = () => {
        const P = pixPrep(les);
        if (les.frames) return { les, g: P.frames[Math.min(pad.cur, P.frames.length - 1)] };
        const keys = les.steps.slice(0, lessonState.i + 1).map((q) => q.keys).join('');
        return { les, g: P.frames[0].map((ch) => (keys.indexOf(ch) >= 0 ? ch : '.')) };
      };
    } else pad = makePad(screen.querySelector('.paperbox'), padOpts);
    pad.used = w.used;
    lessonState = { les, i: w.i, t: 0, w };
    boardAnim = { cv: screen.querySelector('.board canvas') };
    setStep(w.i, true);
    if (les.flip) renderStrip();
  }
  // does this step ask for shading? (tone, cast shadow, shaded ball or cylinder ops)
  const SHADE_OPS = { T: 1, SH: 1, SPH: 1, CYL: 1 };
  function stepShades(st) { const walk = (d) => Array.isArray(d) && (SHADE_OPS[d[0]] === 1 || d.some(walk)); return !!(st.d && walk(st.d)); }
  function setStep(i, quiet) {
    const s = lessonState, les = s.les;
    s.i = Math.max(0, Math.min(les.steps.length - 1, i)); s.w.i = s.i; s.t = 0;
    const st = les.steps[s.i], last = s.i === les.steps.length - 1;
    screen.querySelector('.say').innerHTML = '<span class="stepn">STEP ' + (s.i + 1) + ' OF ' + les.steps.length + '</span>' + esc(st.say) + (les.pixel && !les.flip && s.i === 0 ? '<span class="tip">Tip: count squares on the board. TRACE shows where they go.</span>' : '') + (st.color && !les.flip ? '<span class="tip">🎨 Tip: open the TOOLS loupe. Every color comes LIGHT, MEDIUM and DARK: FILL a closed shape, then SHADE the shadow side with the darker one.</span>'
      : !les.flip && !les.pixel && stepShades(st) ? '<span class="tip">🌫️ Tip: open the TOOLS loupe and pick SHADE. Go over a spot again to make it darker, then BLEND it smooth, from light to dark.</span>' : '');
    screen.querySelector('.dots').innerHTML = les.steps.map((x, k) => '<i class="' + (k === s.i ? 'on' : k < s.i ? 'done' : '') + '"></i>').join('');
    const nb = screen.querySelector('[data-act="next"]');
    nb.textContent = last ? 'I DID IT! ★' : 'NEXT ▶'; nb.classList.toggle('gold', last);
    screen.querySelector('[data-act="prev"]').classList.toggle('dim', s.i === 0);
    // the trace guide shows the lesson up to this step (flipbooks: the frame you are on)
    if (pad.kind === 'ink') pad.guide = (c) => {
      c.globalAlpha = 1;
      if (les.flip) { const k = Math.min(pad.cur, les.frames.length - 1); drawFlipFrame(c, les, k, { alpha: 0.25, color: '#7c8494' }); }
      else drawLesson(c, les, s.i, { faint: true, alpha: 0.25 });
    };
    if (les.flip && !st.play) {
      const k = st.frame;
      while (pad.frames.length <= k && pad.frames.length < FRAMES_MAX) pad.frames.push(pad.blank());
      stopPlay(); pad.setFrame(k); renderStrip();
    } else pad.drawUnder();
    if (st.play && les.flip) s.playT = 0;
    say(st.say);
  }
  function boardTick(dt) {
    if (!boardAnim || !lessonState) return;
    const s = lessonState, les = s.les, c = boardAnim.cv.getContext('2d');
    s.t += dt;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#fffdf7'; c.fillRect(0, 0, 800, 600);
    c.setTransform(2, 0, 0, 2, 0, 0);
    if (les.pixel) { drawPixBoard(c, les, s.i, s.t); return; }
    if (tools.grid) drawGrid(c, 400, 300);
    const st = les.steps[s.i];
    if (les.flip) {
      if (st.play) {
        const k = Math.floor(s.t * (les.fps || 8)) % les.frames.length;
        drawFlipFrame(c, les, k, {});
        c.fillStyle = 'rgba(46,26,71,.75)'; c.font = '900 16px system-ui, sans-serif'; c.fillText('▶ PLAYING  ' + (k + 1) + '/' + les.frames.length, 10, 290);
      } else {
        drawFlipFrame(c, les, st.frame, { ghosts: true, t: s.t });
        c.fillStyle = 'rgba(124,58,237,.85)'; c.font = '900 16px system-ui, sans-serif'; c.fillText('FRAME ' + (st.frame + 1), 10, 290);
      }
    } else drawLessonAnim(c, les, s.i, s.t);
  }
  function finishLesson() {
    const s = lessonState, les = s.les;
    if (les.flip ? pad.frames.every((f, k) => pad.frameEmpty(k)) : pad.empty()) { toast('Draw it on the paper first!'); return; }
    stopPlay();
    // still pixel lessons: the third star is SPOT ON, 85% of the pixels matching the lesson's picture
    let match = 0;
    if (les.pixel && !les.flip) {
      const tg = pixPrep(les).frames[0], f = pad.frames[0]; let same = 0, tot = 0;
      for (let i = 0; i < tg.length; i++) { const a = tg[i] === '.' ? '.' : palOf(les, tg[i]); if (a === '.' && f[i] === '.') continue; tot++; if (a === f[i]) same++; }
      match = tot ? same / tot : 0;
    }
    const third = les.pixel && !les.flip ? match >= 0.85 : les.flip ? pad.used.play : pad.used.color;
    const got = 1 | (pad.used.trace ? 0 : 2) | (third ? 4 : 0);
    const before = starsOf(les.id);
    save.stars[les.id] = before | got; store();
    fanfare();
    const img = pad.image(480, 360, true, les.flip ? 0 : null).toDataURL('image/png');
    if (les.pixel) pad.preview();
    const next = les.room.lessons[les.idx + 1];
    openSheet('<h2>YOU DID IT!</h2><img src="' + img + '" alt="">' +
      '<div class="bigstars">' +
        '<div class="got"><b>★</b>FINISHED</div>' +
        '<div class="' + (got & 2 ? 'got' : '') + '"><b>★</b>' + (got & 2 ? 'NO TRACING' : 'TRY IT WITHOUT TRACE') + '</div>' +
        '<div class="' + (got & 4 ? 'got' : '') + '"><b>★</b>' + (les.pixel && !les.flip ? (got & 4 ? 'SPOT ON! ' + Math.round(match * 100) + '%' : Math.round(match * 100) + '% THE SAME: GET 85%') : les.flip ? (got & 4 ? 'PLAYED IT' : 'PRESS PLAY') : (got & 4 ? 'ADDED COLOR' : 'ADD SOME COLOR')) + '</div></div>' +
      '<div class="btns">' +
        (les.flip ? '<button class="go teal nav" data-act="watch">' + (les.flip ? '▶ WATCH IT' : '👁️ WATCH') + '</button>' : les.pixel ? '<button class="go teal nav" data-act="watch">👁️ WATCH</button>' : '') +
        (les.pixel ? '<button class="go blue nav" data-act="wgifpad">💾 SAVE GIF</button>' : '') +
        '<button class="go purple nav" data-act="tobook">SAVE TO SKETCHBOOK</button>' + (les.flip && !les.pixel ? '' : '<button class="go gold nav" data-act="paintit">PAINT IT 🎨</button>') +
        (next ? '<button class="go nav" data-act="lesson" data-id="' + next.id + '" data-fresh="1">NEXT LESSON ▶</button>' : '<button class="go nav" data-act="room" data-id="' + les.room.id + '">ALL LESSONS</button>') +
        '<button class="go ghost nav" data-act="closesheet">KEEP DRAWING</button></div>');
    say(les.flip ? 'You made an animation! Great job.' : 'You did it! Great drawing.');
  }

  // --- free draw + free flipbook
  function goFree() {
    const saved = load(FREE_KEY);
    show('free', '<div class="lesson free">' +
      '<div class="head"><h2>FREE DRAW</h2><button class="chip nav" data-act="newfree">NEW PAGE</button><button class="chip nav" data-act="tobook">★ SAVE</button>' +
        '<button class="chip nav" data-act="paintit">🎨 PAINT IT</button><button class="chip nav" data-act="title">BACK</button></div>' +
      '<div class="work"><div class="wrow"><div class="paperbox"></div>' + railHTML() + '</div>' + '</div>' + panelHTML({}) + '</div>');
    pad = makePad(screen.querySelector('.paperbox'), { strokes: Array.isArray(saved) ? saved : [], onChange: () => freeSaveSoon() });
    lessonState = null;
  }
  let freeT = 0, warned = false;
  // the page couldn't be remembered (the last copy that fitted stays): say so once
  function warnFull() {
    if (warned) return;
    warned = true;
    toast('This tablet is out of room, so this page may not be here next time. Delete some old drawings!', 6000);
  }
  function freeSaveSoon() {
    clearTimeout(freeT);
    freeT = setTimeout(() => {
      if (!pad) return;
      if (cur.name === 'free') { if (!put(FREE_KEY, pad.frames[0])) warnFull(); }
      if (cur.name === 'flipfree') { if (!put(FLIP_KEY, { frames: pad.frames, fps: pad.fps })) warnFull(); }
      if (cur.name === 'pixstudio' && !put(PIX_KEY, { n: pad.n, fps: pad.fps, frames: pad.frames.map((f) => f.join('')) })) warnFull();
    }, 800);
  }
  function goFlipFree() {
    const saved = load(FLIP_KEY);
    show('flipfree', '<div class="lesson free">' +
      '<div class="head"><h2>FLIPBOOK</h2><button class="chip nav" data-act="newflip">NEW FLIPBOOK</button><button class="chip nav" data-act="tobook">★ SAVE</button><button class="chip nav" data-act="title">BACK</button></div>' +
      '<div class="work"><div class="wrow"><div class="paperbox"></div>' + railHTML() + '</div>' + stripHTML() + '</div>' + panelHTML({ flip: true }) + '</div>');
    pad = makePad(screen.querySelector('.paperbox'), {
      frames: saved && Array.isArray(saved.frames) && saved.frames.length ? saved.frames : [[]], fps: saved && saved.fps || 8,
      onChange: () => { updateThumb(); freeSaveSoon(); }, onTapWhilePlaying: stopPlay
    });
    lessonState = null;
    renderStrip();
    if (!saved) toast('Draw frame 1, then tap COPY or NEW for the next frame. PLAY makes it move!', 5000);
  }

  // --- sketchbook (the pixel art section's screens are up with the pixel paper)
  const shelf = MickleKeep.open(BOOK_KEY, { picture: (e) => e.img, paper: '#fffdf7',
    info: (e) => ({ name: e.name, moves: e.anim ? (e.anim.frames || e.anim.imgs || []).length : 0 }) });
  // Each paper (free draw, flipbook, pixel studio, one go at a lesson) keeps its place in the book, so
  // saving it again updates it. A blank page starts a new one.
  const places = save.places = save.places || {};
  const place = () => (lessonState ? lessonState.place : places[cur.name]) || null;
  function setPlace(id) { if (lessonState) lessonState.place = id; else { places[cur.name] = id; store(); } }
  // done() runs once it's safely in the book
  function addToBook(name, done) {
    if (!pad || pad.frames.every((f, k) => pad.frameEmpty(k))) { toast('Draw something first!'); return; }
    if (pad.kind === 'pix' && !lessonState) name = pad.frames.length > 1 ? 'PIXEL ANIMATION' : 'PIXEL ART';
    const entry = { at: Date.now(), name: name || 'DRAWING', img: pad.image(640, 480, false, 0).toDataURL('image/png') };
    // animations go in whole: pixel art as its letters (tiny), flipbooks as small pictures, one per frame
    if (pad.kind === 'pix') entry.anim = { kind: 'pix', n: pad.n, fps: pad.fps, frames: pad.frames.map((f) => f.join('')) };
    else if (pad.frames.length > 1) entry.anim = { kind: 'ink', fps: pad.fps || 8, imgs: pad.frames.map((f, k) => pad.image(320, 240, false, k).toDataURL('image/png')) };
    if (place()) entry.id = place();
    const ours = pad;
    if (ours.saving) return;
    ours.saving = true;
    shelf.save(entry).then((r) => {
      ours.saving = false;
      if (!r) { noRoom(entry); return; }
      if (pad === ours) setPlace(r.id);
      blip(880, 0.12); if (done) done();
      const old = r.before;
      if (!old || (old.img === entry.img && JSON.stringify(old.anim) === JSON.stringify(entry.anim)) || pad !== ours) { toast('SAVED IN YOUR SKETCHBOOK!'); return; }
      overSheet('<h2>YOUR DRAWING IS UPDATED!</h2><img src="' + entry.img + '" alt="">' +
        '<div class="btns"><button class="go nav" data-k="no">KEEP DRAWING</button><button class="go purple nav" data-k="old">KEEP THE OLD ONE TOO</button></div>', () => {
        shelf.saveOld(old).then((ok) => toast(ok ? 'Both are in your sketchbook!' : 'This tablet is full, so the old one could not be kept.', 3000));
      });
    });
  }
  // The tablet itself is full. Nothing is deleted to make room: that's for the kid to choose.
  function noRoom(entry) {
    overSheet('<h2>THIS TABLET IS FULL</h2><img src="' + entry.img + '" alt="">' +
      '<p>This one is not in your sketchbook yet. Delete some old drawings there, then save it again.</p>' +
      '<div class="btns"><button class="go nav" data-k="no">OK</button><button class="go blue nav" data-k="device">SAVE TO DEVICE</button></div>', () => saveDrawing(entry));
  }
  // a message over whatever is open; YOU DID IT! comes back afterwards. extra() is its other button
  function overSheet(html, extra) {
    const under = sheet;
    if (under) { under.remove(); sheet = null; }
    openSheet(html);
    sheet.addEventListener('click', (e) => {
      const k = e.target.closest('[data-k]'); if (!k && sheet) return;
      if (k) click();
      if (k && k.dataset.k !== 'no') extra();
      closeSheet();
      if (under) { sheet = under; screen.appendChild(under); navFirst(); }
    });
  }
  function saveDrawing(e) {
    const bin = atob(e.img.split(',')[1]), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    saveFile(new Blob([u8], { type: 'image/png' }), 'dreamdraw-' + e.at + '.png');
  }
  function goBook() {
    show('book', '<div class="gal-scr"><div class="head"><h2>MY SKETCHBOOK</h2><span class="sub"></span><button class="chip nav" data-act="title">BACK</button></div>' +
      '<div class="gal"><div class="empty">Opening...</div></div></div>');
    navFirst();
    const gal = screen.querySelector('.gal');
    shelf.list().then((b) => {
      if (!gal.isConnected) return;
      screen.querySelector('.sub').textContent = b.length || '';
      gal.innerHTML = b.length ? b.map((e) => '<button class="nav" data-act="view" data-v="' + esc(e.id) + '"><img src="' + e.thumb + '" alt="" loading="lazy" decoding="async">' + (e.moves > 1 ? '<span class="anim">▶ ' + e.moves + '</span>' : '') + '</button>').join('') :
        '<div class="empty">Nothing here yet!<br>Finish a lesson, FREE DRAW, a FLIPBOOK or PIXEL ART, then tap SAVE.</div>';
      if (b.length) MickleKeep.select({ gal, item: 'button', idOf: (el) => el.dataset.v, head: screen.querySelector('.head'), host: screen.querySelector('.gal-scr'),
        chip: 'chip nav', ask: askDelete, remove: shelf.remove, done: () => { if (cur.name === 'book') goBook(); } });
      navFirst();
    });
  }
  function askDelete(title, text, keep, gone, yes) {
    openSheet('<h2>' + title + '</h2><p>' + text + '</p><div class="btns"><button class="go nav" data-act="closesheet">' + keep + '</button><button class="go red nav" data-k="yes">' + gone + '</button></div>');
    sheet.querySelector('[data-k]').addEventListener('click', () => { click(); closeSheet(); yes(); });
  }
  let viewing = null;    // the drawing from the sketchbook that's open, with its id
  function viewPic(id) {
    shelf.get(id).then((e) => { if (e && cur.name === 'book' && !sheet) { viewing = { id, e }; viewSheet(e); } });
  }
  function viewSheet(e) {
    const a = e.anim, moving = a && (a.frames || a.imgs || []).length > 1;
    openSheet('<h2>' + esc(e.name) + '</h2><img src="' + e.img + '" alt="">' +
      '<div class="btns">' + (a ? '<button class="go teal nav" data-act="bookwatch">' + (moving ? '▶ WATCH IT' : '👁️ WATCH') + '</button>' : '') +
        (a && a.kind === 'pix' ? '<button class="go blue nav" data-act="bookgif">💾 SAVE GIF</button><button class="go nav" data-act="bookopen">✏️ KEEP DRAWING</button>' : '') +
        '<button class="go gold nav" data-act="paintbook">PAINT IT 🎨</button>' +
      '<button class="go red nav" data-act="delbook">DELETE</button><button class="go ghost nav" data-act="closesheet">CLOSE</button></div>');
    if (moving) {
      const img = sheet.querySelector('img'), list = a.kind === 'pix'
        ? a.frames.map((f) => { const t = makeCanvas(480, 360), x = t.getContext('2d'), cs = Math.floor(324 / a.n), sz = cs * a.n;
            drawCells(x, typeof f === 'string' ? f.split('') : f, a.n, (480 - sz) >> 1, (360 - sz) >> 1, sz, (ch) => PIXC[ch]); return t.toDataURL('image/png'); })
        : a.imgs;
      let j = 0; const tm = setInterval(() => { if (!img.isConnected) { clearInterval(tm); return; } j = (j + 1) % list.length; img.src = list[j]; }, 1000 / (a.fps || 8));
    }
  }

  // --- over to DreamCanvas: the lines go in as ink you can paint over
  function sendToCanvas(src) {
    const c = makeCanvas(960, 640), x = c.getContext('2d');
    // the 4:3 drawing sits in the middle of DreamCanvas's 3:2 picture
    const h = 640, w = h * 4 / 3;
    x.drawImage(src, (960 - w) / 2, 0, w, h);
    if (!put(INK_KEY, { at: Date.now(), img: c.toDataURL('image/png') })) { toast('Could not send it. Try a simpler drawing.'); return; }
    hush();
    location.replace('../dreamcanvas/index.html?ink=1');
  }
  function paintIt() {
    if (!pad || pad.empty()) { toast('Draw something first!'); return; }
    sendToCanvas(pad.image(PW, PH, false));
  }
  function paintBook(e) {
    const im = new Image(); im.onload = () => sendToCanvas(im); im.src = e.img;
  }

  // --- sheets
  function openSheet(inner) {
    closeSheet();
    sheet = document.createElement('div'); sheet.className = 'sheet';
    sheet.innerHTML = '<div class="panel">' + inner + '</div>';
    sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
    screen.appendChild(sheet);
    navFirst();
  }
  function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }
  function confirmSheet(msg, yes) {
    openSheet('<h2>' + esc(msg) + '</h2><div class="btns"><button class="go red nav" data-act="yes">YES</button><button class="go ghost nav" data-act="closesheet">NO</button></div>');
    sheet.querySelector('[data-act="yes"]').addEventListener('click', (e) => { e.stopPropagation(); closeSheet(); yes(); });
  }

  // ---------------------------------------------------------------- buttons
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b || !screen.contains(b)) return;
    act(b.dataset.act, b);
  });
  function flipRefresh() { if (pad) { pad.redraw(); renderStrip(); } }
  function act(a, b) {
    const v = b && b.dataset ? b.dataset.v : undefined, id = b && b.dataset ? b.dataset.id : undefined;
    if (a !== 'yes') click();
    switch (a) {
      case 'title': goTitle(); break;
      case 'seegallery': closeSheet(); MickleGallery.open(); break;
      case 'rooms': goRooms(); break;
      case 'room': goRoom(id); break;
      case 'lesson': goLesson(id, b && b.dataset.fresh === '1'); break;
      case 'free': goFree(); break;
      case 'flipfree': goFlipFree(); break;
      case 'book': goBook(); break;
      case 'canvas': hush(); location.replace('../dreamcanvas/index.html'); break;
      case 'view': viewPic(v); break;
      case 'closesheet': closeSheet(); break;
      case 'tobook': addToBook(lessonState ? lessonState.les.name : cur.name === 'flipfree' ? 'FLIPBOOK' : 'FREE DRAWING', () => { const t = sheet && sheet.querySelector('[data-act="tobook"]'); if (t) { t.textContent = 'SAVED ✓'; t.classList.add('dim'); } }); break;
      case 'paintit': paintIt(); break;
      case 'paintbook': if (viewing) paintBook(viewing.e); break;
      case 'delbook': confirmSheet('DELETE THIS DRAWING?', () => { shelf.remove(viewing.id).then(() => { if (cur.name === 'book') goBook(); }); }); break;
      case 'newfree': if (pad && !pad.empty()) confirmSheet('START A NEW PAGE?', () => { pad.frames[0] = []; pad.redraw(); localStorage.removeItem(FREE_KEY); setPlace(null); }); break;
      case 'newflip': confirmSheet('START A NEW FLIPBOOK?', () => { stopPlay(); pad.frames.length = 0; pad.frames.push([]); pad.cur = 0; localStorage.removeItem(FLIP_KEY); setPlace(null); flipRefresh(); }); break;
      // lesson
      case 'next':
        if (lessonState.i >= lessonState.les.steps.length - 1) finishLesson(); else setStep(lessonState.i + 1);
        break;
      case 'prev': setStep(lessonState.i - 1); break;
      case 'fold': {
        lessonHidden = !lessonHidden;
        const ls = screen.querySelector('.lesson');
        if (ls) ls.classList.toggle('nolesson', lessonHidden);
        const fb = screen.querySelector('.fold'); if (fb) fb.textContent = lessonHidden ? '📖 SHOW LESSON' : '📖 HIDE LESSON';
        fit();
        break;
      }
      case 'replay': lessonState.t = 0; say(lessonState.les.steps[lessonState.i].say); break;
      case 'voice': save.speak = !save.speak; store(); b.textContent = save.speak ? '🔊 VOICE' : '🔇 VOICE'; b.classList.toggle('on', save.speak); if (save.speak && lessonState) say(lessonState.les.steps[lessonState.i].say); else hush(); break;
      // paper tools
      case 'tool': if (v !== tools.tool) noteTool(tools.tool); tools.tool = v; refreshTools(toolOpts()); break;
      case 'size': tools.size = +v; refreshTools(toolOpts()); break;
      case 'color': if (+v !== tools.color) { const r = tools.recentV, i = r.indexOf(tools.color); if (i >= 0) r.splice(i, 1); r.unshift(tools.color); } tools.color = +v; if (tools.tool === 'eraser' || tools.tool === 'blend') tools.tool = 'pencil'; noteRecent(); refreshTools(toolOpts()); break;
      case 'loupe':
        if (holdSkip) break;
        setLoupe(!lopen);
        if (lopen && !save.loupeSeen) { save.loupeSeen = true; store(); renderLoupe(); }
        break;
      case 'undo': if (pad && !pad.undo()) toast('Nothing to undo'); if (pad && screen.querySelector('.strip')) { renderStrip(); afterFlipEdit(); } break;
      case 'clear': if (pad && !pad.empty()) confirmSheet('CLEAR THE PAGE?', () => { pad.clear(); if (pad.frames.every((f, k) => pad.frameEmpty(k))) setPlace(null); if (screen.querySelector('.strip')) { updateThumb(); afterFlipEdit(); } }); break;
      case 'trace': if (pad) { pad.trace = !pad.trace; if (pad.trace) pad.used.trace = true; pad.drawUnder(); refreshTools(toolOpts()); if (pad.trace) toast('TRACE is on: draw over the light lines. Try it without for a bonus star!'); } break;
      case 'grid':
        if (pad && pad.kind === 'pix') { tools.pgrid = !tools.pgrid; save.pgrid = tools.pgrid; } else { tools.grid = !tools.grid; save.grid = tools.grid; }
        store(); if (pad) pad.drawUnder(); refreshTools(toolOpts()); break;
      case 'ptool': if (v !== tools.ptool) noteTool(tools.ptool); tools.ptool = v; refreshTools(toolOpts()); break;
      case 'pcolor': if (+v !== tools.pcolor) { const r = tools.recentP, i = r.indexOf(tools.pcolor); if (i >= 0) r.splice(i, 1); r.unshift(tools.pcolor); } tools.pcolor = +v; if (tools.ptool === 'eraser' || tools.ptool === 'pick') tools.ptool = 'pen'; noteRecent(); refreshTools(toolOpts()); break;
      case 'mirror': tools.mirror = !tools.mirror; if (pad) pad.redraw(); refreshTools(toolOpts()); if (tools.mirror) toast('MIRROR is on: what you draw on one side shows up on the other side too!'); break;
      // the pixel art section
      case 'pixel': goPixel(); break;
      case 'pixstudio': goPixStudio(); break;
      case 'pixnew': pixSizeSheet(); break;
      case 'pixsize': pixSize(+v); break;
      case 'pixex': pixExamples(); break;
      case 'pixload': pixLoad(+v); break;
      case 'onion': if (pad) { pad.onion = !pad.onion; pad.drawUnder(); refreshTools(toolOpts()); } break;
      // flipbook
      case 'frame': stopPlay(); pad.setFrame(+v); renderStrip(); break;
      case 'fnew': stopPlay(); if (pad.frames.length >= FRAMES_MAX) { toast('That is the most frames (' + FRAMES_MAX + ').'); break; } pad.frames.splice(pad.cur + 1, 0, pad.blank()); pad.cur++; flipRefresh(); afterFlipEdit(); break;
      case 'fcopy': {
        stopPlay();
        // an empty frame gets a copy of the frame before it; otherwise a copy goes in after this one
        const blankHere = pad.cur > 0 && pad.frameEmpty(pad.cur);
        const src = blankHere ? pad.frames[pad.cur - 1] : pad.strokes();
        const copy = JSON.parse(JSON.stringify(src));
        if (blankHere) pad.frames[pad.cur] = copy;
        else { if (pad.frames.length >= FRAMES_MAX) { toast('That is the most frames (' + FRAMES_MAX + ').'); break; } pad.frames.splice(pad.cur + 1, 0, copy); pad.cur++; }
        flipRefresh(); afterFlipEdit(); toast('Copied! Now erase and change what moves.');
        break;
      }
      case 'fdel':
        stopPlay();
        if (pad.frames.length <= 1) { pad.frames[0] = pad.blank(); flipRefresh(); afterFlipEdit(); break; }
        confirmSheet('DELETE FRAME ' + (pad.cur + 1) + '?', () => { pad.frames.splice(pad.cur, 1); pad.cur = Math.min(pad.cur, pad.frames.length - 1); flipRefresh(); afterFlipEdit(); });
        break;
      case 'play': if (pad.playing) stopPlay(); else startPlay(); break;
      // frames a second, the numbers animators use: 4 (choppy, easy), 12 (cartoons), 24 (movies), 30 and 60 (video games)
      case 'speed': pad.fps = FPS_LIST.find((f) => f > pad.fps) || FPS_LIST[0]; if (pad.playing) { playT = 0; } renderStrip(); afterFlipEdit(); toast(pad.fps + ' FRAMES A SECOND' + (FPS_SAY[pad.fps] ? ': ' + FPS_SAY[pad.fps] : ''), 1800); break;
      case 'watch': if (pad) { stopPlay(); closeSheet(); openWatch(padAnim()); } break;
      case 'wgifpad': if (pad && pad.kind === 'pix') { const a = padAnim(); a.name = lessonState ? lessonState.les.name : 'pixel-art'; saveGif(a, 'clear', pad.fps); } break;
      case 'wbg': if (watch) { watch.bg = v; watchBar(); } break;
      case 'wfps': if (watch) { watch.fps = FPS_LIST.find((f) => f > watch.fps) || FPS_LIST[0]; watch.t = 0; watchBar(); } break;
      case 'wgif': if (watch) saveGif(watch.src, watch.bg, watch.fps); break;
      case 'wclose': closeWatch(); break;
      case 'exgif': { const e = PX.examples[+v]; if (e) saveGif(exampleAnim(e), 'clear', e.fps || 8); break; }
      case 'exwatch': { const e = PX.examples[+v]; if (e) { closeSheet(); openWatch(exampleAnim(e)); } break; }
      case 'bookwatch': { const e = viewing && viewing.e; if (e && e.anim) { closeSheet(); openWatch(bookAnim(e)); } break; }
      case 'bookgif': { const e = viewing && viewing.e; if (e && e.anim && e.anim.kind === 'pix') saveGif(bookAnim(e), 'clear', e.anim.fps || 8); break; }
      case 'bookopen': { const e = viewing && viewing.e; if (e && e.anim && e.anim.kind === 'pix') { closeSheet(); goPixStudio({ n: e.anim.n, fps: e.anim.fps, frames: e.anim.frames }, viewing.id); } break; }
    }
  }
  function afterFlipEdit() { if (cur.name === 'flipfree' || cur.name === 'pixstudio') freeSaveSoon(); }
  function toolOpts() {
    return { trace: !!lessonState && cur.name === 'lesson', pixel: !!pad && pad.kind === 'pix',
      flip: cur.name === 'flipfree' || cur.name === 'pixstudio' || !!(lessonState && lessonState.les.flip && cur.name === 'lesson') };
  }

  // ---------------------------------------------------------------- keyboard + controller
  let focusEl = null;
  function navEls() { const root = watch ? watch.el : sheet || screen; return [...root.querySelectorAll('.nav')].filter((el) => el.offsetParent !== null); }
  function setFocus(el) { if (focusEl) focusEl.classList.remove('foc'); focusEl = el; if (el) { el.classList.add('foc'); if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
  function navFirst() { if (document.body.classList.contains('navmode')) setFocus(navEls()[0] || null); }
  function navMove(d) {
    document.body.classList.add('navmode');
    const els = navEls(); if (!els.length) return;
    const k = els.indexOf(focusEl);
    setFocus(els[k < 0 ? 0 : (k + d + els.length) % els.length]);
  }
  function pressFocus() { if (focusEl && document.contains(focusEl)) focusEl.click(); }
  function back() {
    if (watch) { closeWatch(); return; }
    if (sheet) { closeSheet(); return; }
    if (fanEl) { closeFan(); return; }
    if (lopen) { setLoupe(false); return; }
    if (pad && pad.playing) { stopPlay(); return; }
    switch (cur.name) {
      case 'rooms': case 'free': case 'flipfree': case 'book': case 'pixel': goTitle(); break;
      case 'pixstudio': goPixel(); break;
      case 'list': goRooms(); break;
      case 'lesson': goRoom(lessonState.les.room.id); break;
      case 'title': if (window.MickleMenu && MickleMenu.backToArcade) MickleMenu.backToArcade(); break;
    }
  }
  document.addEventListener('pointerdown', () => { document.body.classList.remove('navmode'); if (focusEl) { focusEl.classList.remove('foc'); focusEl = null; } }, true);
  document.addEventListener('keydown', (e) => {
    if (window.MickleMenu && MickleMenu.isOpen && MickleMenu.isOpen()) return;
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { e.preventDefault(); act('undo'); return; }
    if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); back(); return; }
    if (cur.name === 'lesson' && !sheet) {
      if (k === 'PageDown' || k === '.') { act('next'); return; }
      if (k === 'PageUp' || k === ',') { act('prev'); return; }
      if (k === 'u' || k === 'U') { act('undo'); return; }
    }
    if ((k === 'c' || k === 'C') && pad && !sheet) { act('loupe'); return; }
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'Tab') { e.preventDefault(); navMove(e.shiftKey ? -1 : 1); return; }
    if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); navMove(-1); return; }
    if (k === 'Enter' || k === ' ') { if (focusEl) { e.preventDefault(); pressFocus(); } }
  });
  function padTick() {
    if (!window.Pad360) return;
    Pad360.poll();
    if (window.MickleMenu && MickleMenu.isOpen && MickleMenu.isOpen()) return;
    const B = Pad360.BTN;
    const dx = Pad360.dxPressed(), dy = Pad360.dyPressed();
    if (dx || dy) navMove(dx || dy);
    if (Pad360.pressed(B.A)) { if (focusEl) pressFocus(); else navMove(1); }
    if (Pad360.pressed(B.B)) back();
    if (cur.name === 'lesson' && !sheet) {
      if (B.RB != null && Pad360.pressed(B.RB)) act('next');
      if (B.LB != null && Pad360.pressed(B.LB)) act('prev');
      if (B.X != null && Pad360.pressed(B.X)) act('undo');
    }
    if (pad && !sheet && B.Y != null && Pad360.pressed(B.Y)) { document.body.classList.add('navmode'); act('loupe');
    }
  }

  // ---------------------------------------------------------------- loop
  let last = performance.now(), pvT = 0, pvK = -1;
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    padTick();
    if (cur.name === 'title') titleTick(dt);
    if (cur.name === 'lesson') boardTick(dt);
    playTick(dt);
    watchTick(dt);
    // the REAL SIZE box plays a pixel animation all the time
    if (pad && pad.kind === 'pix' && !pad.playing && pad.frames.length > 1) { pvT += dt; const k = Math.floor(pvT * pad.fps) % pad.frames.length; if (k !== pvK) { pvK = k; pad.preview(k); } }
    raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { hush(); if (cur.name === 'free' || cur.name === 'flipfree' || cur.name === 'pixstudio') { clearTimeout(freeT); freeSaveSoon(); } } });

  fit();
  goTitle();
  raf = requestAnimationFrame(loop);

  window.DreamDrawDebug = { PX, goPixel, goPixStudio, pixLoad, L, save, act, goLesson, goRoom, goRooms, goTitle, goFree, goFlipFree, goBook, setStep, pad: () => pad, state: () => lessonState, thumb };
})();
