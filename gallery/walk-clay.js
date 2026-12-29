// Turns a sculpture saved in DreamClay into a mesh, for the 3D gallery (walk.html).
// DreamClay keeps a sculpture as a list of soft shapes that melt together and draws them with a
// very heavy shader, one sculpture to a screen. A room full of them has to be ordinary triangles.
// The shapes' maths is DreamClay's own (games/dreamclay/clay.js); this only samples it on a grid.
//
// Runs as a Worker: post { id, scene, cells } and get back { id, cells, mesh } (mesh null if there
// is nothing to show). Or load it as a script after clay.js and call ClayMesh.build(scene, cells).
(function () {
  'use strict';
  const inWorker = typeof document === 'undefined';
  if (inWorker) { self.window = self; importScripts('../games/dreamclay/clay.js'); }
  const E = window.DreamClayEngine, V = E.V, Q = E.Q;

  // ---- the saved groups -> the shapes to draw (what buildList in dreamclay/game.js does for a still picture)
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  function shapesOf(scene) {
    const body = scene.groups.find((g) => g.kind === 'body'), sf = scene.sf || {};
    const F = body ? { o: body.pivot, q: body.bq || Q.id() } : { o: sf.pivot || [0, 0, 0], q: sf.bq || Q.id() };
    const local = (p) => Q.rot(Q.conj(F.q), V.sub(p, F.o));
    const out = [];
    scene.groups.forEach((g) => {
      if (g.kind === 'ghost') return;
      const base = rgb(g.follow && body ? body.color : g.color);
      const colour = (c) => c === 'main' ? base : c === 'dark' ? base.map((v) => v * 0.68) : c ? rgb(c) : base;
      const twice = g.mirror && Math.abs(local(g.pivot)[0]) > 0.05;
      for (let side = 0; side < (twice ? 2 : 1); side++) {
        g.shapes.forEach((s) => {
          let p = s.p, q = s.q;
          if (side) {
            const l = local(p), t = Q.mul(Q.conj(F.q), q);
            p = V.add(F.o, Q.rot(F.q, [-l[0], l[1], l[2]]));
            q = Q.norm(Q.mul(F.q, [t[0], -t[1], -t[2], t[3]]));
          }
          out.push({ t: s.t, p, q, s: s.s, k: s.k, col: colour(s.c), carve: s.carve, round: s.round });
        });
      }
    });
    return out;
  }

  // the colour at a point: shapes blend their colours just as they blend their clay
  function colourAt(sc, p, out) {
    let d = 1e5, r = 1, g = 1, b = 1;
    for (let i = 0; i < sc.n; i++) {
      const s = sc.shapes[i], lb = V.len(V.sub(p, s.p)) - s.br, k = s.k, o = i * 20 + 12;
      if (!s.carve) { if (lb > d + k) continue; } else if (lb > k - d) continue;
      const di = E.shapeDist(sc, i, p);
      const h = Math.max(0, Math.min(1, s.carve ? 0.5 - 0.5 * (d + di) / k : 0.5 + 0.5 * (di - d) / k));
      const mine = s.carve ? h : 1 - h;
      d = s.carve ? d + (-di - d) * h + k * h * (1 - h) : di + (d - di) * h - k * h * (1 - h);
      r += (sc.data[o] - r) * mine; g += (sc.data[o + 1] - g) * mine; b += (sc.data[o + 2] - b) * mine;
    }
    out[0] = r; out[1] = g; out[2] = b;
  }

  // cells: how many grid steps along the longest side. More is finer and slower.
  function build(scene, cells) {
    const sc = E.compile(shapesOf(scene));
    if (sc.empty) return null;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    sc.shapes.forEach((s) => {
      if (s.carve) return;
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], s.p[a] - s.br - s.k * 0.3); hi[a] = Math.max(hi[a], s.p[a] + s.br + s.k * 0.3); }
    });
    const step = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / cells;
    const B = 4;                                                            // cells are looked at in blocks of 4 x 4 x 4
    const n = [0, 1, 2].map((a) => Math.ceil(((hi[a] - lo[a]) / step + 2) / B) * B);
    const o = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2 - n[a] * step / 2);
    const sx = n[0] + 1, sxy = sx * (n[1] + 1);
    const field = new Float32Array(sxy * (n[2] + 1)).fill(NaN);
    const at = (x, y, z) => {
      const i = x + y * sx + z * sxy;
      let d = field[i];
      if (d !== d) d = field[i] = E.dist(sc, [o[0] + x * step, o[1] + y * step, o[2] + z * step]);
      return d;
    };

    // one vertex in every cell the surface passes through, in the middle of its crossings
    const vert = new Int32Array(field.length).fill(-1), P = [], cellsHit = [];
    const reach = B * step * 0.87 * 1.7;                                     // half a block's diagonal, and some to spare
    const c8 = new Float32Array(8);
    for (let bz = 0; bz < n[2]; bz += B) for (let by = 0; by < n[1]; by += B) for (let bx = 0; bx < n[0]; bx += B) {
      if (Math.abs(at(bx + B / 2, by + B / 2, bz + B / 2)) > reach) continue;
      for (let z = bz; z < bz + B; z++) for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) {
        let inside = 0;
        for (let i = 0; i < 8; i++) { c8[i] = at(x + (i & 1), y + (i >> 1 & 1), z + (i >> 2)); if (c8[i] < 0) inside++; }
        if (!inside || inside === 8) continue;
        let px = 0, py = 0, pz = 0, m = 0;
        for (let i = 0; i < 8; i++) for (let bit = 1; bit < 8; bit <<= 1) {
          if (i & bit) continue;
          const a = c8[i], b = c8[i | bit];
          if (a < 0 === b < 0) continue;
          const t = a / (a - b);
          px += (i & 1) + (bit === 1 ? t : 0); py += (i >> 1 & 1) + (bit === 2 ? t : 0); pz += (i >> 2) + (bit === 4 ? t : 0); m++;
        }
        vert[x + y * sx + z * sxy] = P.length / 3;
        cellsHit.push(x, y, z);
        P.push(o[0] + (x + px / m) * step, o[1] + (y + py / m) * step, o[2] + (z + pz / m) * step);
      }
    }
    const count = P.length / 3;
    if (!count) return null;

    // settle a vertex onto the real surface, and find which way it faces, its colour and how tucked away it is
    const nor = [], col = [], c = [0, 0, 0], e = 0.3 * step;
    const K = [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]];
    function settle(i) {
      const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      let g = [0, 0, 0], sum = 0;
      for (const k of K) {
        const d = E.dist(sc, [p[0] + k[0] * e, p[1] + k[1] * e, p[2] + k[2] * e]);
        g[0] += k[0] * d; g[1] += k[1] * d; g[2] += k[2] * d; sum += d;
      }
      g = V.norm(g);
      const move = Math.max(-0.5, Math.min(0.5, sum / 4 / step)) * step;
      for (let a = 0; a < 3; a++) { p[a] -= g[a] * move; P[i * 3 + a] = p[a]; nor[i * 4 + a] = Math.round(g[a] * 127); }
      const near = E.dist(sc, V.add(p, V.mul(g, 0.1))), far = E.dist(sc, V.add(p, V.mul(g, 0.3)));
      colourAt(sc, p, c);
      for (let a = 0; a < 3; a++) col[i * 4 + a] = Math.round(255 * Math.pow(Math.min(1, c[a]), 1 / 2.2));
      col[i * 4 + 3] = Math.round(255 * Math.max(0.25, Math.min(1, 1 - 2.2 * (0.1 - near) - 1.1 * (0.3 - far))));
      nor[i * 4 + 3] = 0;
    }
    for (let i = 0; i < count; i++) settle(i);

    // join the four cells round every grid edge the surface crosses
    let I = [];
    const up = [1, sx, sxy];
    for (let i = 0; i < count; i++) {
      const x = [cellsHit[i * 3], cellsHit[i * 3 + 1], cellsHit[i * 3 + 2]], here = x[0] + x[1] * sx + x[2] * sxy;
      for (let a = 0; a < 3; a++) {
        const b = (a + 1) % 3, d = (a + 2) % 3;
        if (!x[b] || !x[d]) continue;
        const s0 = field[here] < 0, s1 = field[here + up[a]] < 0;
        if (s0 === s1) continue;
        const v1 = vert[here - up[b]], v2 = vert[here - up[b] - up[d]], v3 = vert[here - up[d]];
        if (v1 < 0 || v2 < 0 || v3 < 0) continue;
        if (s0) I.push(i, v1, v2, i, v2, v3); else I.push(i, v2, v1, i, v3, v2);
      }
    }

    // Where two colours meet (the edge of a pupil) cut the triangles smaller, so the edge is crisp
    // without making the whole sculpture finer. Every cut is shared by both sides, so no gaps open.
    for (let pass = 0; pass < 3; pass++) {
      const cuts = new Map(), next = [];
      const cut = (a, b) => {
        const x = a * 4, y = b * 4;
        if (Math.abs(col[x] - col[y]) + Math.abs(col[x + 1] - col[y + 1]) + Math.abs(col[x + 2] - col[y + 2]) < 70) return -1;
        const key = a < b ? a * 4194304 + b : b * 4194304 + a;
        let m = cuts.get(key);
        if (m === undefined) {
          m = P.length / 3;
          for (let k = 0; k < 3; k++) P.push((P[a * 3 + k] + P[b * 3 + k]) / 2);
          settle(m); cuts.set(key, m);
        }
        return m;
      };
      for (let i = 0; i < I.length; i += 3) {
        let a = I[i], b = I[i + 1], d = I[i + 2], ab = cut(a, b), bd = cut(b, d), da = cut(d, a);
        const cutsHere = (ab >= 0) + (bd >= 0) + (da >= 0);
        if (!cutsHere) { next.push(a, b, d); continue; }
        if (cutsHere === 3) { next.push(a, ab, da, ab, b, bd, da, bd, d, ab, bd, da); continue; }
        // turn it until ab is cut and, if two are, da is the one that isn't
        while (ab < 0 || (cutsHere === 2 && da >= 0)) { [a, b, d] = [b, d, a]; [ab, bd, da] = [bd, da, ab]; }
        if (cutsHere === 1) next.push(a, ab, d, ab, b, d); else next.push(ab, b, bd, a, ab, bd, a, bd, d);
      }
      I = next;
      if (!cuts.size) break;
    }

    // where it stands: feet on the floor, in the middle
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < min[a]) min[a] = P[i]; if (P[i] > max[a]) max[a] = P[i]; }
    let wide = 0;
    const mx = (min[0] + max[0]) / 2, mz = (min[2] + max[2]) / 2;
    for (let i = 0; i < P.length; i += 3) wide = Math.max(wide, Math.hypot(P[i] - mx, P[i + 2] - mz));
    return { pos: new Float32Array(P), nor: new Int8Array(nor), col: new Uint8Array(col), idx: new Uint32Array(I), foot: [mx, min[1], mz], tall: max[1] - min[1], wide };
  }

  if (!inWorker) { window.ClayMesh = { build }; return; }
  self.onmessage = (m) => {
    const { id, scene, cells } = m.data;
    let mesh = null;
    try { mesh = build(scene, cells); } catch (e) { /* not a sculpture we can read */ }
    self.postMessage({ id, cells, mesh }, mesh ? [mesh.pos.buffer, mesh.nor.buffer, mesh.col.buffer, mesh.idx.buffer] : []);
  };
})();
