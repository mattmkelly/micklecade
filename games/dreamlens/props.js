// DreamLens's frames and stickers, drawn in code (no image files).
//   DreamProps.FRAMES    [{ id, name, draw(x, w, h) }]
//   DreamProps.STICKERS  [{ id, name, draw(x) or char }]   draw() fills a box 100 wide, centred on 0,0
//   DreamProps.sticker(x, id, cx, cy, size, turn)
(function () {
  'use strict';
  function rnd(seed) { var s = seed * 7919 + 13; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
  function star(x, cx, cy, r, turn, inner) {
    x.beginPath();
    for (var i = 0; i < 10; i++) { var q = i % 2 ? r * (inner || 0.45) : r, a = turn + i * Math.PI / 5; x.lineTo(cx + Math.sin(a) * q, cy - Math.cos(a) * q); }
    x.closePath();
  }
  function heart(x, cx, cy, s) {
    x.beginPath(); x.moveTo(cx, cy + s * 0.9);
    x.bezierCurveTo(cx - s * 1.5, cy - s * 0.1, cx - s * 0.8, cy - s * 1.1, cx, cy - s * 0.35);
    x.bezierCurveTo(cx + s * 0.8, cy - s * 1.1, cx + s * 1.5, cy - s * 0.1, cx, cy + s * 0.9);
    x.closePath();
  }
  // walk round the edge of the picture: each(cx, cy, n)
  function around(w, h, gap, inset, each) {
    var W = w - inset * 2, H = h - inset * 2, nx = Math.max(2, Math.round(W / gap)), ny = Math.max(2, Math.round(H / gap)), n = 0, i;
    for (i = 0; i < nx; i++) each(inset + W * i / nx, inset, n++);
    for (i = 0; i < ny; i++) each(w - inset, inset + H * i / ny, n++);
    for (i = 0; i < nx; i++) each(w - inset - W * i / nx, h - inset, n++);
    for (i = 0; i < ny; i++) each(inset, h - inset - H * i / ny, n++);
  }
  function border(x, w, h, t, r) {       // a filled border t thick with a rounded window in it
    x.beginPath(); x.rect(0, 0, w, h);
    var L = t, T = t, R = w - t, B = h - t;
    x.moveTo(L + r, T); x.arcTo(L, T, L, B, r); x.arcTo(L, B, R, B, r); x.arcTo(R, B, R, T, r); x.arcTo(R, T, L, T, r); x.closePath();
    x.fill('evenodd');
  }
  function fade(x, w, h, colors) { var g = x.createLinearGradient(0, 0, w, h); colors.forEach(function (c, i) { g.addColorStop(i / (colors.length - 1), c); }); return g; }
  function shine(x, s) { x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = s * 0.02; x.shadowOffsetY = s * 0.006; }

  var FRAMES = [
    { id: 'none', name: 'NONE', draw: function () {} },
    { id: 'photo', name: 'PHOTO', draw: function (x, w, h) {
      var s = Math.min(w, h), t = s * 0.05, b = s * 0.17;
      x.fillStyle = '#fbf8f0'; x.beginPath(); x.rect(0, 0, w, h); x.rect(w - t, t, -(w - 2 * t), h - t - b); x.fill('evenodd');
      x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = s * 0.004; x.strokeRect(t, t, w - 2 * t, h - t - b);
    } },
    { id: 'stars', name: 'STARS', draw: function (x, w, h) {
      var s = Math.min(w, h), r = rnd(3), c = ['#ffe14f', '#ff7ad9', '#4ff0ff', '#ffffff', '#a98bff'];
      shine(x, s);
      around(w, h, s * 0.105, s * 0.045, function (cx, cy, n) { x.fillStyle = c[n % 5]; star(x, cx + (r() - 0.5) * s * 0.03, cy + (r() - 0.5) * s * 0.03, s * (0.045 + r() * 0.04), r() * 2); x.fill(); });
    } },
    { id: 'hearts', name: 'HEARTS', draw: function (x, w, h) {
      var s = Math.min(w, h), r = rnd(5), c = ['#ff4f7b', '#ff8ab5', '#ffffff', '#e0337a'];
      shine(x, s);
      around(w, h, s * 0.11, s * 0.045, function (cx, cy, n) { x.save(); x.translate(cx, cy); x.rotate((r() - 0.5) * 0.9); x.fillStyle = c[n % 4]; heart(x, 0, 0, s * (0.036 + r() * 0.026)); x.fill(); x.restore(); });
    } },
    { id: 'film', name: 'FILM', draw: function (x, w, h) {
      var b = h * 0.105, n = Math.round(w / (b * 0.75)), i;
      x.fillStyle = '#0d0b12'; x.fillRect(0, 0, w, b); x.fillRect(0, h - b, w, b);
      x.globalCompositeOperation = 'destination-out';
      for (i = 0; i < n; i++) [b * 0.25, h - b * 0.75].forEach(function (y) { x.beginPath(); x.roundRect((i + 0.25) * w / n, y, w / n * 0.5, b * 0.5, b * 0.1); x.fill(); });
      x.globalCompositeOperation = 'source-over';
      x.fillStyle = 'rgba(255,236,200,.85)';
      for (i = 0; i < n; i++) [b * 0.25, h - b * 0.75].forEach(function (y) { x.beginPath(); x.roundRect((i + 0.25) * w / n, y, w / n * 0.5, b * 0.5, b * 0.1); x.fill(); });
    } },
    { id: 'rainbow', name: 'RAINBOW', draw: function (x, w, h) {
      var s = Math.min(w, h), c = ['#ff4f5e', '#ff9a3c', '#ffe14f', '#4fdc7a', '#3fb6ff', '#9a6bff'], q = s * 0.014;
      c.forEach(function (k, i) { x.strokeStyle = k; x.lineWidth = q + 1; x.beginPath(); x.roundRect(q * (i + 0.5), q * (i + 0.5), w - q * (2 * i + 1), h - q * (2 * i + 1), Math.max(0, s * 0.02 * i)); x.stroke(); });
    } },
    { id: 'jungle', name: 'JUNGLE', draw: function (x, w, h) {
      var s = Math.min(w, h), r = rnd(11), g = ['#1f7a3a', '#2f9a48', '#49b85a', '#176030', '#6fcf5f'];
      shine(x, s);
      for (var pass = 0; pass < 2; pass++) around(w, h, s * 0.10, -s * 0.01, function (cx, cy) {
        var a = Math.atan2(h / 2 - cy, w / 2 - cx) + (r() - 0.5) * 1.3, L = s * (0.13 + r() * 0.09) * (pass ? 0.8 : 1);
        x.save(); x.translate(cx, cy); x.rotate(a); x.fillStyle = g[Math.floor(r() * 5)];
        x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(L * 0.45, -L * 0.36, L, 0); x.quadraticCurveTo(L * 0.45, L * 0.36, 0, 0); x.fill();
        x.shadowColor = 'transparent'; x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = s * 0.004; x.beginPath(); x.moveTo(0, 0); x.lineTo(L * 0.85, 0); x.stroke(); x.restore();
      });
      [[0.06, 0.1], [0.94, 0.88], [0.93, 0.12]].forEach(function (p, i) {
        for (var k = 0; k < 6; k++) { x.fillStyle = ['#ff7ad9', '#ffb03c', '#ff5f6d'][i]; x.beginPath(); x.ellipse(p[0] * w + Math.cos(k * 1.047) * s * 0.03, p[1] * h + Math.sin(k * 1.047) * s * 0.03, s * 0.026, s * 0.019, k * 1.047, 0, 7); x.fill(); }
        x.fillStyle = '#ffe14f'; x.beginPath(); x.arc(p[0] * w, p[1] * h, s * 0.016, 0, 7); x.fill();
      });
    } },
    { id: 'space', name: 'SPACE', draw: function (x, w, h) {
      var s = Math.min(w, h), r = rnd(8), t = s * 0.085;
      x.fillStyle = fade(x, w, h, ['#1a1050', '#4a1f86', '#141040', '#2a4aa0']); border(x, w, h, t, s * 0.09);
      x.save(); x.beginPath(); x.rect(0, 0, w, h); x.roundRect(t, t, w - 2 * t, h - 2 * t, s * 0.09); x.clip('evenodd');
      for (var i = 0; i < 170; i++) { x.fillStyle = r() < 0.2 ? '#ffe9a0' : '#fff'; x.globalAlpha = 0.4 + r() * 0.6; x.beginPath(); x.arc(r() * w, r() * h, s * 0.004 * (0.4 + r()), 0, 7); x.fill(); }
      x.restore(); shine(x, s);
      x.fillStyle = '#ffb35a'; x.beginPath(); x.arc(w * 0.075, h * 0.12, s * 0.065, 0, 7); x.fill();
      x.strokeStyle = '#ffe6b0'; x.lineWidth = s * 0.013; x.beginPath(); x.ellipse(w * 0.075, h * 0.12, s * 0.105, s * 0.028, -0.35, 0, 7); x.stroke();
      x.fillStyle = '#6fd0ff'; x.beginPath(); x.arc(w * 0.935, h * 0.88, s * 0.055, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,255,255,.4)'; [[-0.02, -0.015, 0.012], [0.018, 0.012, 0.016], [-0.012, 0.026, 0.008]].forEach(function (c) { x.beginPath(); x.arc(w * 0.935 + s * c[0], h * 0.88 + s * c[1], s * c[2], 0, 7); x.fill(); });
    } },
    { id: 'party', name: 'PARTY', draw: function (x, w, h) {
      var s = Math.min(w, h), r = rnd(21), c = ['#ff4f7b', '#ffe14f', '#4ff0ff', '#7dff8a', '#a98bff', '#ff9a3c'], n = Math.round(w / (s * 0.12)), i, px = function (u) { return u * w; }, py = function (u) { return s * 0.012 + Math.sin(u * Math.PI * 3 % Math.PI) * s * 0.045; };
      shine(x, s);
      x.strokeStyle = '#fff'; x.lineWidth = s * 0.006; x.beginPath(); for (i = 0; i <= 90; i++) x.lineTo(px(i / 90), py(i / 90)); x.stroke();
      for (i = 0; i < n; i++) { var u = (i + 0.5) / n, k = w / n * 0.42; x.fillStyle = c[i % 6]; x.beginPath(); x.moveTo(px(u) - k, py(u)); x.lineTo(px(u) + k, py(u)); x.lineTo(px(u), py(u) + k * 2.1); x.closePath(); x.fill(); }
      for (i = 0; i < 90; i++) {
        var side = r(), cx = side < 0.5 ? (r() * r() * 0.16) * w : w - r() * r() * 0.16 * w, cy = h * (0.18 + r() * 0.82);
        if (i > 55) { cx = r() * w; cy = h - r() * r() * h * 0.12; }
        x.save(); x.translate(cx, cy); x.rotate(r() * 6); x.fillStyle = c[Math.floor(r() * 6)]; x.fillRect(-s * 0.011, -s * 0.006, s * 0.022, s * 0.012); x.restore();
      }
    } },
    { id: 'gold', name: 'FANCY', draw: function (x, w, h) {
      var s = Math.min(w, h), t = s * 0.075;
      x.fillStyle = fade(x, w, h, ['#fff0b0', '#d99a2b', '#ffe08a', '#a86a14', '#ffe9a0']); border(x, w, h, t, 0);
      x.strokeStyle = 'rgba(110,60,5,.55)'; x.lineWidth = s * 0.006; [0.2, 0.72, 1].forEach(function (k) { x.strokeRect(t * k, t * k, w - 2 * t * k, h - 2 * t * k); });
      x.fillStyle = 'rgba(110,60,5,.4)'; around(w, h, s * 0.045, t * 0.46, function (cx, cy) { x.beginPath(); x.arc(cx, cy, s * 0.008, 0, 7); x.fill(); });
      [[0, 0, 1, 1], [w, 0, -1, 1], [0, h, 1, -1], [w, h, -1, -1]].forEach(function (k) {
        x.save(); x.translate(k[0], k[1]); x.scale(k[2], k[3]); shine(x, s); x.fillStyle = '#ffdc78'; x.beginPath(); x.arc(t * 0.8, t * 0.8, t * 0.72, 0, 7); x.fill();
        x.shadowColor = 'transparent'; x.strokeStyle = '#a86a14'; x.beginPath(); for (var a = 0; a < 11; a += 0.2) x.lineTo(t * 0.8 + Math.cos(a) * a * t * 0.05, t * 0.8 + Math.sin(a) * a * t * 0.05); x.stroke(); x.restore();
      });
    } }
  ];

  function both(x, fn) { fn(x); x.save(); x.scale(-1, 1); fn(x); x.restore(); }
  function ear(color, inside) { return function (x) { both(x, function (x) {
    x.fillStyle = color; x.beginPath(); x.ellipse(-24, -4, 14, 44, -0.18, 0, 7); x.fill();
    x.fillStyle = inside; x.beginPath(); x.ellipse(-24, 2, 7, 32, -0.18, 0, 7); x.fill();
  }); }; }
  var STICKERS = [
    { id: 'bunny', name: 'Bunny ears', draw: ear('#fff', '#ffb3cf') },
    { id: 'cat', name: 'Cat ears', draw: function (x) { both(x, function (x) {
      x.lineJoin = 'round'; x.fillStyle = x.strokeStyle = '#3b3346'; x.lineWidth = 6; x.beginPath(); x.moveTo(-46, 28); x.lineTo(-42, -28); x.lineTo(-8, 6); x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#ff9ec4'; x.beginPath(); x.moveTo(-39, 16); x.lineTo(-37, -12); x.lineTo(-19, 6); x.closePath(); x.fill(); }); } },
    { id: 'whiskers', name: 'Whiskers', draw: function (x) {
      both(x, function (x) { x.strokeStyle = '#fff'; x.lineWidth = 3.4; x.lineCap = 'round'; [-9, 2, 13].forEach(function (y, i) { x.beginPath(); x.moveTo(-15, y * 0.5); x.quadraticCurveTo(-32, y - 3, -48, y + (i - 1) * 7); x.stroke(); }); });
      x.fillStyle = '#ff7ea8'; x.beginPath(); x.moveTo(-10, -8); x.quadraticCurveTo(0, -13, 10, -8); x.quadraticCurveTo(6, 4, 0, 6); x.quadraticCurveTo(-6, 4, -10, -8); x.fill(); } },
    { id: 'nose', name: 'Clown nose', draw: function (x) { var g = x.createRadialGradient(-12, -14, 3, 0, 0, 38); g.addColorStop(0, '#ff9c9c'); g.addColorStop(0.45, '#f23030'); g.addColorStop(1, '#a80f18'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 36, 0, 7); x.fill(); } },
    { id: 'shades', name: 'Cool glasses', draw: function (x) {
      both(x, function (x) { x.fillStyle = '#15121f'; x.beginPath(); x.moveTo(-49, -14); x.lineTo(-3, -14); x.quadraticCurveTo(-3, 17, -25, 17); x.quadraticCurveTo(-46, 17, -49, -14); x.fill();
        x.fillStyle = 'rgba(120,200,255,.55)'; x.beginPath(); x.moveTo(-40, -8); x.lineTo(-27, -8); x.lineTo(-34, 7); x.closePath(); x.fill(); });
      x.fillStyle = '#15121f'; x.fillRect(-6, -14, 12, 7); } },
    { id: 'hearts', name: 'Heart glasses', draw: function (x) {
      both(x, function (x) { x.fillStyle = 'rgba(255,60,130,.78)'; x.strokeStyle = '#ff2f7d'; x.lineWidth = 4; heart(x, -25, -1, 18); x.fill(); x.stroke(); });
      x.fillStyle = '#ff2f7d'; x.fillRect(-7, -9, 14, 5); } },
    { id: 'stache', name: 'Moustache', draw: function (x) { both(x, function (x) { x.fillStyle = '#4a2a16'; x.beginPath(); x.moveTo(0, -8); x.bezierCurveTo(-12, -20, -26, -8, -34, -1); x.bezierCurveTo(-40, 4, -47, 1, -49, -7); x.bezierCurveTo(-52, 14, -30, 20, -14, 13); x.quadraticCurveTo(-4, 9, 0, 3); x.fill(); }); } },
    { id: 'patch', name: 'Pirate patch', draw: function (x) { x.strokeStyle = '#17131f'; x.lineWidth = 4; x.beginPath(); x.moveTo(-50, -25); x.lineTo(50, 8); x.stroke(); x.fillStyle = '#17131f'; x.beginPath(); x.ellipse(-8, 2, 23, 21, 0.2, 0, 7); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 2; x.setLineDash([4, 4]); x.beginPath(); x.ellipse(-8, 2, 18, 16, 0.2, 0, 7); x.stroke(); x.setLineDash([]); } },
    { id: 'beard', name: 'Beard', draw: function (x) { var g = x.createLinearGradient(0, -40, 0, 48); g.addColorStop(0, '#fff'); g.addColorStop(1, '#d9e2f2'); x.fillStyle = g; x.beginPath(); x.moveTo(-46, -40); x.bezierCurveTo(-48, 10, -30, 48, 0, 48); x.bezierCurveTo(30, 48, 48, 10, 46, -40); x.bezierCurveTo(38, -16, 26, -14, 0, -16); x.bezierCurveTo(-26, -14, -38, -16, -46, -40); x.fill();
      x.fillStyle = '#b3475a'; x.beginPath(); x.ellipse(0, -4, 11, 5, 0, 0, 7); x.fill(); } },
    { id: 'horn', name: 'Unicorn horn', draw: function (x) { var g = x.createLinearGradient(-14, 40, 14, -46); ['#ff8fd0', '#ffe27a', '#8ff0ff', '#c79bff'].forEach(function (c, i) { g.addColorStop(i / 3, c); }); x.fillStyle = g; x.beginPath(); x.moveTo(-15, 42); x.lineTo(0, -48); x.lineTo(15, 42); x.quadraticCurveTo(0, 50, -15, 42); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 3; [30, 12, -6, -22].forEach(function (y) { var q = 15 * (y + 48) / 90; x.beginPath(); x.moveTo(-q, y + 5); x.quadraticCurveTo(0, y + 6, q, y - 6); x.stroke(); }); } }
  ].concat(['👑', '🎩', '🤠', '🧢', '🎀', '🦄', '🦖', '🐱', '🐶', '🐸', '🦋', '👻', '🤖', '👽', '🔥', '💥', '⭐', '❤️', '🌈', '⚡', '🍕', '🍩', '🎈', '🚀', '💬', '😂', '😎', '🤪', '👀', '💋'].map(function (c) { return { id: c, name: c, char: c }; }));

  function sticker(x, id, cx, cy, size, turn) {
    var s = null;
    for (var i = 0; i < STICKERS.length; i++) if (STICKERS[i].id === id) s = STICKERS[i];
    if (!s) return;
    x.save(); x.translate(cx, cy); x.rotate(turn || 0);
    x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = size * 0.05; x.shadowOffsetY = size * 0.02;
    if (s.char) {
      x.font = Math.round(size * 0.8) + 'px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
      var m = x.measureText(s.char);
      x.fillText(s.char, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    } else { x.scale(size / 100, size / 100); s.draw(x); }
    x.restore();
  }
  window.DreamProps = { FRAMES: FRAMES, STICKERS: STICKERS, sticker: sticker };
})();
