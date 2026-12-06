// Jelly Galaxy's 3D space view (three.js). The physics stays in one flat orbital plane (every orbit
// lies in a plane): physics (x, y) is three's (x, 0, y), with y up. The camera can tilt and turn around it.
// Planets and moons are meshes built from their own jelly world (jelly.js height map: the same craters,
// hills and seas you see up close), lit by the stars. Labels, the aim arrow, the path preview and sparks
// are drawn by game.js on the 2D canvas above, using project() / pick().
// window.Space3D.
(function (global) {
  'use strict';
  const T = global.THREE;
  const FOV = 45, TANH = Math.tan(FOV * Math.PI / 360);
  let W = 480, H = 270;
  let renderer = null, scene, camera, ambient, ok = false, canvas = null, isTouch = false;
  const objs = new Map();      // body id -> { group, mesh, ver, trail, light, ... }
  const lights = [];           // point lights handed out to the first few stars
  const ray = T ? new T.Raycaster() : null;
  const tmp = T ? new T.Vector3() : null, fwd = T ? new T.Vector3() : null;

  function glowTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new T.CanvasTexture(c); return t;
  }
  let GLOW = null, SPHERE_HI = null, SPHERE_LO = null;

  function init(cv, opts) {
    if (!T) return false;
    canvas = cv; isTouch = !!(opts && opts.touch);
    try { renderer = new T.WebGLRenderer({ canvas: cv, antialias: !isTouch, alpha: true, powerPreference: 'low-power' }); } catch (e) { return false; }
    renderer.setClearColor(0x000000, 0);
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(FOV, W / H, 1, 30000);
    ambient = new T.AmbientLight(0x8a7ac0, 0.55); scene.add(ambient);
    for (let i = 0; i < 4; i++) { const l = new T.PointLight(0xffffff, 0, 0, 0); l.visible = false; scene.add(l); lights.push(l); }
    // far-away stars
    const n = 900, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u), R = 9000;
      pos[i * 3] = s * Math.cos(a) * R; pos[i * 3 + 1] = u * R; pos[i * 3 + 2] = s * Math.sin(a) * R;
    }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(pos, 3));
    scene.add(new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: isTouch ? 1.6 : 1.4, sizeAttenuation: false, transparent: true, opacity: 0.8 })));
    GLOW = glowTexture();
    SPHERE_HI = new T.SphereGeometry(1, 48, 32); SPHERE_LO = new T.SphereGeometry(1, 20, 14);
    ok = true;
    resize();
    return true;
  }
  // ---- GRAVITY WELLS: a stretchy grid "sheet" that dips under everything heavy (the rubber-sheet picture) ----
  // Depth comes from the gravity potential (m / distance) of stars, planets and moons, squashed so a star makes a deep
  // funnel and a planet still makes a dimple you can see. Lines are additive, so they fade to nothing at the edges.
  const WN = 64;                 // grid cells per side
  let wells = null, wellH = null;
  function makeWells() {
    const segs = (WN + 1) * WN * 2, pos = new Float32Array(segs * 2 * 3), colA = new Float32Array(segs * 2 * 3);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(colA, 3));
    wells = new T.LineSegments(g, new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    wells.frustumCulled = false; wells.renderOrder = -1;
    wellH = new Float32Array((WN + 1) * (WN + 1));
    scene.add(wells);
  }
  function wellDepth(bodies, x, y) {
    let ps = 0, pp = 0;
    for (const b of bodies) {
      if (b.group === 'small') continue;
      const dx = x - b.x, dy = y - b.y, soft = b.r * 1.6;
      const phi = b.m / Math.sqrt(dx * dx + dy * dy + soft * soft);
      if (b.group === 'star') ps += phi; else pp += phi;
    }
    return -170 * ps / (ps + 4e4) - 75 * pp / (pp + 4000);
  }
  function updateWells(bodies, o) {
    if (!wells) makeWells();
    wells.visible = true;
    // the sheet covers the view around the camera target; size in steps of two so it doesn't swim as you zoom
    const span = Math.pow(2, Math.ceil(Math.log2(Math.max(160, Math.max(W, H) / o.zoom * 1.7)))), cell = span / WN;
    const x0 = Math.round(o.x / cell) * cell - span / 2, y0 = Math.round(o.y / cell) * cell - span / 2;
    for (let j = 0; j <= WN; j++) for (let i = 0; i <= WN; i++) wellH[j * (WN + 1) + i] = wellDepth(bodies, x0 + i * cell, y0 + j * cell);
    const P = wells.geometry.attributes.position.array, C = wells.geometry.attributes.color.array;
    let k = 0;
    const put = (i, j) => {
      const h = wellH[j * (WN + 1) + i];
      P[k] = x0 + i * cell; P[k + 1] = h; P[k + 2] = y0 + j * cell;
      // fade out toward the edges; deeper = brighter and bluer-purple
      const ex = Math.min(i, WN - i, j, WN - j) / (WN * 0.22), fade = Math.min(1, ex) * 0.27, d = Math.min(1, -h / 120);
      C[k] = (0.25 + 0.55 * d) * fade; C[k + 1] = (0.75 - 0.35 * d) * fade; C[k + 2] = 1.0 * fade;
      k += 3;
    };
    for (let j = 0; j <= WN; j++) for (let i = 0; i < WN; i++) { put(i, j); put(i + 1, j); }
    for (let i = 0; i <= WN; i++) for (let j = 0; j < WN; j++) { put(i, j); put(i, j + 1); }
    wells.geometry.attributes.position.needsUpdate = true; wells.geometry.attributes.color.needsUpdate = true;
  }

  // the frame is 480 x 270 sideways or 270 x 480 upright; the SHORT side always spans the 45 degree view
  function setSize(w, h) {
    W = w; H = h;
    if (camera) { camera.aspect = W / H; camera.fov = Math.atan(TANH * H / Math.min(W, H)) * 360 / Math.PI; camera.updateProjectionMatrix(); }
    resize();
  }
  function resize() {
    if (!ok) return;
    const cw = canvas.clientWidth || W, ch = canvas.clientHeight || H;
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, isTouch ? 1.25 : 1.75));
    renderer.setSize(cw, ch, false);
  }

  // camera: looks at (cam.x, 0, cam.y); zoom = screen pixels (of the 480 x 270 or 270 x 480 frame) per space step at the target
  function updateCamera(cam) {
    if (!ok) return;
    const dist = (Math.min(W, H) / 2) / (TANH * cam.zoom);
    const p = Math.min(1.55, Math.max(0.12, cam.pitch));
    const cx = Math.cos(p) * Math.sin(cam.yaw), cy = Math.sin(p), cz = Math.cos(p) * Math.cos(cam.yaw);
    camera.position.set(cam.x + cx * dist + (cam.sx || 0), cy * dist, cam.y + cz * dist + (cam.sy || 0));
    camera.lookAt(cam.x + (cam.sx || 0), 0, cam.y + (cam.sy || 0));
    camera.near = Math.max(0.5, dist * 0.01); camera.far = Math.max(30000, dist * 30);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    camera.getWorldDirection(fwd);
  }
  // space point (x, y in the plane, z = height above it) -> { x, y, k } on the 480 x 270 frame; k = pixels per step there
  function project(x, y, z) {
    tmp.set(x, z || 0, y);
    const depth = (tmp.x - camera.position.x) * fwd.x + (tmp.y - camera.position.y) * fwd.y + (tmp.z - camera.position.z) * fwd.z;
    tmp.project(camera);
    return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H, k: depth > 0.01 ? (Math.min(W, H) / 2) / (TANH * depth) : 0, behind: depth <= 0.01 };
  }
  // frame point -> where it meets the orbital plane, { x, y } (null if the ray looks away from it)
  function pick(sx, sy) {
    ray.setFromCamera({ x: sx / W * 2 - 1, y: -(sy / H * 2 - 1) }, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (Math.abs(d.y) < 1e-4 || (o.y > 0) === (d.y > 0)) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, y: o.z + d.z * t };
  }

  // ---------- bodies ----------
  function col(h) { return new T.Color(h); }
  function makeObj(b) {
    const o = { group: new T.Group(), ver: -1, kind: b.kind };
    if (b.group === 'star') {
      if (b.kind === 'hole') {
        o.mesh = new T.Mesh(SPHERE_LO, new T.MeshBasicMaterial({ color: 0x000000 }));
        const disk = new T.Mesh(new T.RingGeometry(1.5, 3.4, 64), new T.MeshBasicMaterial({ color: 0xffa860, side: T.DoubleSide, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false }));
        disk.rotation.x = -Math.PI / 2 + 0.25; o.disk = disk; o.group.add(disk);
      } else {
        o.mesh = new T.Mesh(SPHERE_HI, new T.MeshBasicMaterial({ color: col(b.col) }));   // smooth even when a star is HUGE
      }
      const sp = new T.Sprite(new T.SpriteMaterial({ map: GLOW, color: col(b.glow), blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
      sp.scale.setScalar(b.kind === 'hole' ? 9 : 7); o.glow = sp; o.group.add(sp);
      o.group.add(o.mesh);
    } else if (b.group === 'planet' || b.group === 'moon') {
      const g = SPHERE_HI.clone();
      g.setAttribute('color', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
      o.base = g.attributes.position.array.slice();
      o.mesh = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true }));
      o.group.add(o.mesh);
    } else if (b.kind === 'rock') {
      const g = new T.IcosahedronGeometry(1, 0); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const s = 0.75 + Math.random() * 0.45; p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); }
      g.computeVertexNormals();
      o.mesh = new T.Mesh(g, new T.MeshLambertMaterial({ color: col(b.col), flatShading: true }));
      o.spinAxis = new T.Vector3(Math.random(), Math.random(), Math.random()).normalize();
      o.group.add(o.mesh);
    } else {   // comet: bright head (the tail is drawn in 2D)
      o.mesh = new T.Mesh(SPHERE_LO, new T.MeshBasicMaterial({ color: 0xffffff }));
      const sp = new T.Sprite(new T.SpriteMaterial({ map: GLOW, color: 0x9fdcff, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
      sp.scale.setScalar(5); o.group.add(sp); o.group.add(o.mesh);
    }
    // its trail: a line that fades out toward the old end (additive, so dark = see-through)
    const tn = 160, tg = new T.BufferGeometry();
    tg.setAttribute('position', new T.BufferAttribute(new Float32Array(tn * 3), 3));
    tg.setAttribute('color', new T.BufferAttribute(new Float32Array(tn * 3), 3));
    tg.setDrawRange(0, 0);
    o.trail = new T.Line(tg, new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    o.trail.frustumCulled = false;
    o.trailCol = col(b.kind === 'hole' ? '#b06bff' : b.col);
    scene.add(o.trail);
    scene.add(o.group);
    return o;
  }

  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // shape + colour a planet mesh from its jelly world (same colours as the jelly shader)
  function buildPlanet(o, b) {
    const w = b.world, L = w.look, JW = global.JellyWorld;
    const c0 = col(L.c0), c1 = col(L.c1), c2 = col(L.c2), cw = col(L.w || '#3070ff');
    const gc = L.wl > -1 ? cw : c1;
    // glowing planets shine a little on their night side too
    o.mesh.material.emissive.copy(L.glow ? gc : c0).multiplyScalar(L.glow ? 0.22 : 0);
    // rings: gas giants have one unless painted off; any planet can be given one
    const wantRing = b.paint && b.paint.ring != null ? b.paint.ring : b.kind === 'giant';
    if (wantRing && !o.ring) {
      const ring = new T.Mesh(new T.RingGeometry(1.45, 2.3, 64), new T.MeshLambertMaterial({ color: 0xf2d6a8, side: T.DoubleSide, transparent: true, opacity: 0.7 }));
      ring.rotation.x = -Math.PI / 2 + 0.35; o.ring = ring; o.group.add(ring);
    }
    if (o.ring) { o.ring.visible = !!wantRing; o.ring.material.color.copy(c2).lerp(c1, 0.35); }
    const g = o.mesh.geometry, pos = g.attributes.position.array, cl = g.attributes.color.array, base = o.base;
    const tc = new T.Color();
    for (let i = 0; i < pos.length; i += 3) {
      const x = base[i], y = base[i + 1], z = base[i + 2];
      let h = JW.heightAt(w, x, y, z);
      const water = L.wl > -1 && h < L.wl;
      const r = L.gas ? 1 : 1 + (water ? L.wl : h) * 1.15;   // gas giants stay round: the map only bends their bands
      pos[i] = x * r; pos[i + 1] = y * r; pos[i + 2] = z * r;
      if (water) tc.copy(cw);
      else if (L.bands) {
        const band = Math.sin(y * 15 + h * 60 + Math.sin(x * 3 + z * 2) * 1.2) * 0.5 + 0.5;
        tc.copy(c0).lerp(c1, band).lerp(c2, sstep(0.7, 1, Math.sin(y * 7 + 1.3) * 0.5 + 0.5) * 0.7);
      } else {
        const k = sstep(-0.09, 0.13, h);
        tc.copy(c0).lerp(c1, sstep(0, 0.5, k)).lerp(c2, sstep(0.6, 1, k));
        if (L.spots) tc.lerp(c2, sstep(0.2, 0.35, Math.sin(x * 13 + 1) * Math.sin(y * 13) * Math.sin(z * 13 + 2)));
        if (L.glowL) tc.lerp(gc, (1 - k) * 0.45);
      }
      if (water && L.glow) tc.lerp(gc, 0.3);
      // dark crater floors (same lookup as heightAt but for scorch: nearest texel is plenty here)
      const u = Math.atan2(z, x) / (Math.PI * 2) + 0.5, v = Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI;
      const ti = Math.min(127, Math.floor(v * 128)) * 256 + Math.min(255, Math.floor(u * 256));
      const sc = w.sc[ti] || 0, glow = w.gl[ti] || 0;
      const d = 1 - sc * 0.55;
      cl[i] = Math.min(1, tc.r * d + glow * 0.9); cl[i + 1] = Math.min(1, tc.g * d + glow * 0.35); cl[i + 2] = tc.b * d;
    }
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    g.computeVertexNormals();
    o.ver = w.ver || 0;
  }

  function sync(bodies, dt, opts) {
    if (!ok) return;
    const seen = new Set();
    let li = 0;
    for (const b of bodies) {
      seen.add(b.id);
      let o = objs.get(b.id);
      if (!o) { o = makeObj(b); objs.set(b.id, o); }
      o.group.position.set(b.x, 0, b.y);
      o.group.scale.setScalar(b.r);
      if (b.group === 'planet' || b.group === 'moon') {
        if (!b.world) global.JellyWorld.buildWorld(b);
        if (o.ver !== (b.world.ver || 0)) buildPlanet(o, b);
        o.mesh.rotation.y = b.spinA || 0;
      } else if (b.group === 'star') {
        const pulse = 1 + Math.sin(performance.now() / 500 + b.id) * 0.04 + (b.flash || 0) * 0.4;
        o.glow.scale.setScalar((b.kind === 'hole' ? 9 : 7) * pulse);
        if (o.disk) o.disk.rotation.z += dt * 0.8;
        if (b.kind !== 'hole' && li < lights.length) {
          const l = lights[li++]; l.visible = true; l.position.set(b.x, 0, b.y); l.color.set(b.col);
          l.intensity = (b.kind === 'red' ? 2.0 : b.kind === 'blue' ? 3.2 : 2.6);
        }
      } else if (o.spinAxis) o.mesh.rotateOnAxis(o.spinAxis, dt * 2);
      // trail
      const tr = b.trail, n = Math.min(tr.length, 160);
      if (opts.trails && n > 1 && b.group !== 'star') {
        const P = o.trail.geometry.attributes.position.array, C = o.trail.geometry.attributes.color.array, s0 = tr.length - n;
        for (let i = 0; i < n; i++) {
          P[i * 3] = tr[s0 + i][0]; P[i * 3 + 1] = 0; P[i * 3 + 2] = tr[s0 + i][1];
          const f = (i / n) * (b.group === 'small' ? 0.45 : 0.7);
          C[i * 3] = o.trailCol.r * f; C[i * 3 + 1] = o.trailCol.g * f; C[i * 3 + 2] = o.trailCol.b * f;
        }
        o.trail.geometry.attributes.position.needsUpdate = true; o.trail.geometry.attributes.color.needsUpdate = true;
        o.trail.geometry.setDrawRange(0, n); o.trail.visible = true;
      } else o.trail.visible = false;
    }
    for (; li < lights.length; li++) { lights[li].visible = false; lights[li].intensity = 0; }
    if (opts.wells) updateWells(bodies, opts.wells); else if (wells) wells.visible = false;
    for (const [id, o] of objs) if (!seen.has(id)) {
      scene.remove(o.group); scene.remove(o.trail);
      o.trail.geometry.dispose();
      if (o.mesh.geometry !== SPHERE_LO && o.mesh.geometry !== SPHERE_HI) o.mesh.geometry.dispose();
      objs.delete(id);
    }
  }
  function render() { if (ok) renderer.render(scene, camera); }

  global.Space3D = { init, setSize, resize, updateCamera, project, pick, sync, render, get ok() { return ok; } };
})(window);
