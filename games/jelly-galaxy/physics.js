// Jelly Galaxy physics: real Newtonian gravity (every body pulls every other body, F = G m1 m2 / r^2),
// in kid-sized units: G = 1, distances in "space steps" (about a screen pixel at zoom 1), time in seconds.
// A yellow star of mass 3,000,000 gives a planet 150 steps away a circle orbit of about 6 seconds.
// No DOM here. window.GalaxyPhys.
(function (global) {
  'use strict';
  const G = 1;
  const STEP = 1 / 240;          // fixed physics step (seconds)
  const FAR = 2600;
  const PP = 0.08;               // planet-on-planet pull (see accel)
  const ORB = { planet: 1, moon: 1 };              // past this from the middle, a body has gone off to deep space

  // What can be placed. m = mass, r = drawn / crash radius.
  const KINDS = {
    sun:    { group: 'star',   name: 'YELLOW STAR', m: 3e6,   r: 18, col: '#ffd34d', glow: '#ffb020' },
    red:    { group: 'star',   name: 'RED DWARF',   m: 1.4e6, r: 9, col: '#ff7a4d', glow: '#ff3b1f' },
    blue:   { group: 'star',   name: 'BLUE GIANT',  m: 6e6,   r: 36, col: '#bfe3ff', glow: '#5aa8ff' },
    hole:   { group: 'star',   name: 'BLACK HOLE',  m: 8e6,   r: 9,  col: '#000000', glow: '#b06bff' },
    rocky:  { group: 'planet', name: 'ROCKY PLANET', m: 3e4,  r: 7,  col: '#5fd38a' },
    ocean:  { group: 'planet', name: 'OCEAN PLANET', m: 3.5e4,  r: 8,  col: '#4aa8ff' },
    lava:   { group: 'planet', name: 'LAVA PLANET',  m: 3e4,  r: 7,  col: '#ff6b3d' },
    ice:    { group: 'planet', name: 'ICE PLANET',   m: 2.5e4,  r: 7,  col: '#c7f0ff' },
    giant:  { group: 'planet', name: 'GAS GIANT',    m: 1.5e5,  r: 13, col: '#f0b46a' },
    moon:   { group: 'moon',   name: 'MOON',         m: 800,  r: 3.5, col: '#d8d4e8' },
    rock:   { group: 'small',  name: 'ASTEROID',     m: 60,   r: 2.6, col: '#a08c78' },
    comet:  { group: 'small',  name: 'COMET',        m: 30,   r: 2.2, col: '#dff6ff' },
  };

  let nextId = 1;
  function makeBody(kind, x, y, vx, vy, extra) {
    const k = KINDS[kind];
    const b = {
      id: nextId++, kind, group: k.group, name: k.name, x, y, vx: vx || 0, vy: vy || 0, ax: 0, ay: 0,
      m: k.m, r: k.r, col: k.col, glow: k.glow, trail: [], age: 0,
      craters: [],          // { ang, lat, size, t } -- impacts, read by the Jelly Planet view
      seed: Math.floor(Math.random() * 1e9),
      spin: 0, flash: 0,
      // orbit bookkeeping for "learn" moments and missions
      host: null, angSum: 0, lastAng: null, lastRV: 0, near: Infinity, far: 0, vNear: 0, vFar: 0,
    };
    if (extra) Object.assign(b, extra);
    return b;
  }

  // accelerations for every body from every other body (softened so close passes don't explode)
  function accel(bodies) {
    for (const b of bodies) { b.ax = 0; b.ay = 0; }
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const c = bodies[j];
        const dx = c.x - a.x, dy = c.y - a.y;
        const soft = Math.min(a.r, c.r) * 0.25;   // tiny: bodies crash (touch) long before gravity gets huge
        const d2 = dx * dx + dy * dy + soft * soft;
        let inv = G / (d2 * Math.sqrt(d2));
        // Kid-friendly part: planets and moons tug on each other at PP strength, so a crowded system
        // doesn't fling planets about (real planets are thousands of times lighter than their star) --
        // except a moon and its OWN planet (b.host), which pull at full strength. Stars, asteroids and
        // comets are full Newtonian gravity, and planets stay heavy enough to hold on to moons.
        if (ORB[a.group] && ORB[c.group] && a.host !== c.id && c.host !== a.id) inv *= PP;
        // ...and a star only feels its planets at PP strength too, so a HUGE planet doesn't shake its star
        // and fling the other planets out (a game.js size change). Planets still feel the star fully.
        let ia = inv, ic = inv;            // ia: how a feels c, ic: how c feels a
        if (a.group === 'star' && ORB[c.group]) ia *= PP;
        if (c.group === 'star' && ORB[a.group]) ic *= PP;
        // OUR SOLAR SYSTEM (game.js b.sol): like the real one, the planets don't push each other or the Sun about at
        // all, so each keeps its true orbit for good; only the Moon and Earth pull on each other
        if (a.sol && c.sol) {
          if (ORB[a.group] && ORB[c.group] && a.host !== c.id && c.host !== a.id) { ia = 0; ic = 0; }
          if (a.group === 'star') ia = 0;
          if (c.group === 'star') ic = 0;
        }
        a.ax += dx * ia * c.m; a.ay += dy * ia * c.m;
        c.ax -= dx * ic * a.m; c.ay -= dy * ic * a.m;
      }
    }
  }

  // One leapfrog (kick-drift-kick) step: keeps orbits closed for a long time, unlike plain Euler.
  function step(bodies, dt) {
    for (const b of bodies) { b.vx += b.ax * dt * 0.5; b.vy += b.ay * dt * 0.5; b.x += b.vx * dt; b.y += b.vy * dt; }
    accel(bodies);
    for (const b of bodies) { b.vx += b.ax * dt * 0.5; b.vy += b.ay * dt * 0.5; }
  }

  // Overlapping bodies: returns [{ big, small, vRel, nx, ny }] (pairs), heaviest first in each pair.
  function findCrashes(bodies) {
    const out = [];
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a.dead) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const c = bodies[j];
        if (c.dead) continue;
        if (a.sol && c.sol) continue;      // OUR SOLAR SYSTEM's planets and moons never smash into each other
        const dx = c.x - a.x, dy = c.y - a.y;
        const rr = a.r + c.r;
        if (dx * dx + dy * dy < rr * rr) {
          const big = eater(a, c), small = big === a ? c : a;
          out.push({ big, small, vRel: Math.hypot(a.vx - c.vx, a.vy - c.vy), nx: (small.x - big.x), ny: (small.y - big.y) });
          if (big === a) c.dead = true; else a.dead = true;   // one crash per body per step
        }
      }
    }
    for (const b of bodies) b.dead = false;
    return out;
  }

  // Who swallows whom. A black hole always wins (nothing gets out of one). When two stars crash, the smaller one
  // sinks into the bigger, puffier one (a blue giant is huge and fluffy, a yellow star small and dense), so the bigger
  // star swallows it even if a resize made it a bit lighter. Everything else: the heavier one keeps the other.
  function eater(a, c) {
    const ah = a.kind === 'hole', ch = c.kind === 'hole';
    if (ah !== ch) return ah ? a : c;
    if (!ah && a.group === 'star' && c.group === 'star') return a.r >= c.r ? a : c;
    return a.m >= c.m ? a : c;
  }

  // Merge small into big: momentum is kept (that's why the big one gets a little nudge).
  function merge(big, small) {
    const m = big.m + small.m;
    big.vx = (big.vx * big.m + small.vx * small.m) / m;
    big.vy = (big.vy * big.m + small.vy * small.m) / m;
    big.x = (big.x * big.m + small.x * small.m) / m;
    big.y = (big.y * big.m + small.y * small.m) / m;
    if (big.group !== 'star') big.r = Math.min(big.r * Math.cbrt(m / big.m), 22);
    else if (small.group === 'star') {
      // two stars become one bigger star (their volumes add); a black hole just gets a bit bigger
      big.r = big.kind === 'hole' ? Math.min(24, big.r * Math.cbrt(m / big.m)) : Math.min(70, Math.cbrt(big.r ** 3 + small.r ** 3));
    }
    big.m = m;
  }

  // The body whose pull matters most to b (biggest m / d^2), not counting b and anything lighter.
  function hostOf(b, bodies) {
    let best = null, bestPull = 0;
    for (const c of bodies) {
      if (c === b || c.m <= b.m * 2) continue;
      const d2 = (c.x - b.x) ** 2 + (c.y - b.y) ** 2;
      // a moon close to a planet belongs to the planet, even though the star pulls harder overall
      let pull = c.m / d2;
      if (c.group !== 'star') {
        const hill = hillRadius(c, bodies);
        if (d2 < hill * hill) pull *= 1e3;
      }
      if (pull > bestPull) { bestPull = pull; best = c; }
    }
    return best;
  }

  // How far out a planet can hold on to a moon (the Hill sphere).
  function hillRadius(p, bodies) {
    let star = null, best = 0;
    for (const c of bodies) if (c !== p && c.m > p.m * 3) { const pull = c.m / ((c.x - p.x) ** 2 + (c.y - p.y) ** 2); if (pull > best) { best = pull; star = c; } }
    if (!star) return 400;
    const d = Math.hypot(star.x - p.x, star.y - p.y);
    return d * Math.cbrt(p.m / (3 * star.m));
  }

  // Orbit shape of b around host: e (0 = circle, near 1 = long oval, 1+ = escaping), bound or not.
  function orbitOf(b, host) {
    const mu = G * (host.m + b.m);
    const rx = b.x - host.x, ry = b.y - host.y, vx = b.vx - host.vx, vy = b.vy - host.vy;
    const r = Math.hypot(rx, ry), v2 = vx * vx + vy * vy;
    const energy = v2 / 2 - mu / r;
    const rv = rx * vx + ry * vy;
    const ex = ((v2 - mu / r) * rx - rv * vx) / mu, ey = ((v2 - mu / r) * ry - rv * vy) / mu;
    const e = Math.hypot(ex, ey);
    const a = energy < 0 ? -mu / (2 * energy) : Infinity;
    return { e, a, energy, bound: energy < 0, r, v: Math.sqrt(v2), rv, peri: a * (1 - e), apo: a * (1 + e) };
  }

  // speeds for a body at (x, y) going around host: a circle, and the speed that escapes
  function speeds(host, x, y) {
    const r = Math.max(1, Math.hypot(x - host.x, y - host.y));
    const circle = Math.sqrt(G * host.m / r);
    return { circle, escape: circle * Math.SQRT2, r };
  }
  // the velocity for a circle orbit around host (counter-clockwise on screen = the usual way)
  function circleVel(host, x, y, dir) {
    const s = speeds(host, x, y);
    const nx = (x - host.x) / s.r, ny = (y - host.y) / s.r;
    const d = dir || 1;
    return { vx: host.vx + ny * s.circle * d, vy: host.vy - nx * s.circle * d };
  }

  // Preview where a new body would go: copies everything, runs it forward.
  // Returns { pts: [[x,y],...], end: 'crash'|'escape'|'loop'|null, hit }
  function predict(bodies, cand, seconds, dt) {
    dt = dt || 1 / 60;
    const sim = bodies.map((b) => ({ id: b.id, host: b.host, x: b.x, y: b.y, vx: b.vx, vy: b.vy, m: b.m, r: b.r, ax: 0, ay: 0, group: b.group, ref: b }));
    const hc = hostOf(cand, bodies);
    const me = { id: -1, host: hc ? hc.id : null, x: cand.x, y: cand.y, vx: cand.vx, vy: cand.vy, m: cand.m, r: cand.r, ax: 0, ay: 0, group: cand.group };
    sim.push(me);
    accel(sim);
    const pts = [[me.x, me.y]];
    const n = Math.floor(seconds / dt);
    let ang = 0, last = null, host = null, end = null, hit = null;
    // host for loop counting: whoever pulls hardest at the start
    let best = 0;
    for (const s of sim) if (s !== me && s.m > me.m * 2) { const p = s.m / ((s.x - me.x) ** 2 + (s.y - me.y) ** 2); if (p > best) { best = p; host = s; } }
    for (let i = 0; i < n; i++) {
      // small steps near something heavy keep fast close passes honest
      let sub = 1;
      if (host) { const d = Math.hypot(me.x - host.x, me.y - host.y); if (d < 80) sub = 4; else if (d < 160) sub = 2; }
      for (let k = 0; k < sub; k++) step(sim, dt / sub);
      if (i % 2 === 0) pts.push([me.x, me.y]);
      for (const s of sim) {
        if (s === me) continue;
        const rr = s.r + me.r;
        if ((s.x - me.x) ** 2 + (s.y - me.y) ** 2 < rr * rr) { end = 'crash'; hit = s.ref; break; }
      }
      if (end) break;
      if (Math.hypot(me.x, me.y) > FAR) { end = 'escape'; break; }
      if (host) {
        const a = Math.atan2(me.y - host.y, me.x - host.x);
        if (last !== null) { let d = a - last; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; ang += d; }
        last = a;
        if (Math.abs(ang) > Math.PI * 2.05) { end = 'loop'; break; }
      }
    }
    pts.push([me.x, me.y]);
    return { pts, end, hit };
  }

  global.GalaxyPhys = { G, STEP, FAR, KINDS, makeBody, accel, step, findCrashes, eater, merge, hostOf, hillRadius, orbitOf, speeds, circleVel, predict };
})(window);
