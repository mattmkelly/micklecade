// The way from an art game to the GALLERY and back. The Gallery opens over the game, which waits
// underneath just as it was, so nothing unsaved is lost.
//
// In a game: plain <script src="../../shared/gallery.js"></script> before the other scripts. The ☰ menu
// (menu.js) then gets a GALLERY tile by itself.
//   MickleGallery.open()     opens the Gallery (or, when this game was itself opened from it, goes back there)
//   MickleGallery.isOpen()   true while it covers this game
//   MickleGallery.keep(blob, name)  a movie, GIF or picture that goes to the device: puts a copy in the Gallery too,
//                            because a website can't look through the device's files. -> promise: true once it's there.
//                            In the MickleCade app the Gallery finds the file itself, so nothing is copied.
//   window gets a 'micklegallery' event first: stop what's playing, or preventDefault() to stay (a movie
//   being recorded can't wait). While the Gallery is open the game's drawing loop, sound, reading
//   aloud and CSS animations stand still. Timers (setInterval) don't: one that draws has to check isOpen().
// The launcher loads this too: when the game runs inside it, the Gallery opens in the launcher's page, so
// there is only ever one. The MickleCade app's save card (app-bridge.js) opens it there as well.
(function (global) {
  'use strict';
  var BASE = new URL('..', document.currentScript.src).href;

  // ---- in the game: standing still
  var still = false, waiting = new Map(), count = 0, sounds = [];
  if (!/\/launcher\//.test(global.location.pathname)) {
    var ask = global.requestAnimationFrame.bind(global), drop = global.cancelAnimationFrame.bind(global);
    global.requestAnimationFrame = function (fn) {
      if (!still) return ask(fn);
      waiting.set(--count, fn);
      return count;
    };
    global.cancelAnimationFrame = function (id) { if (!waiting.delete(id)) drop(id); };
    if (global.AudioContext) {
      global.AudioContext = class AudioContext extends global.AudioContext {
        // .on: the game wants it to sound. While the Gallery is open it stays silent whatever the game asks,
        // even one that was only just starting, and release() gives the game what it asked for
        constructor(o) { super(o); this.on = true; sounds.push(this); if (still) super.suspend().catch(function () {}); }
        resume() { this.on = true; return still ? Promise.resolve() : super.resume(); }
        suspend() { this.on = false; return super.suspend(); }
        hush() { if (this.state !== 'closed') super.suspend().catch(function () {}); }
      };
    }
  }
  var stop = null;      // a style that pauses the page's own animations
  function hold() {
    if (!global.dispatchEvent(new CustomEvent('micklegallery', { cancelable: true }))) return false;
    if (global.MickleMenu) global.MickleMenu.close();
    if (global.MickleVoice) global.MickleVoice.cancel();
    still = true;
    sounds.forEach(function (a) { a.hush(); });
    if (!stop) {
      stop = document.createElement('style');
      stop.textContent = '*,*::before,*::after{animation-play-state:paused!important}';
    }
    document.head.appendChild(stop);
    return true;
  }
  function release() {
    if (!still) return;
    still = false;
    stop.remove();
    sounds.forEach(function (a) { if (a.on && a.state !== 'closed') a.resume().catch(function () {}); });
    var go = Array.from(waiting.values());
    waiting.clear();
    go.forEach(function (fn) { global.requestAnimationFrame(fn); });
  }

  // ---- in the game: a copy of a saved file for the Gallery (art.js reads the same shelf)
  var kept = new WeakMap();
  function script() {
    return global.MickleKeep ? Promise.resolve() : new Promise(function (ok, fail) {
      var s = document.createElement('script');
      s.src = BASE + 'shared/keep.js?v=2'; s.onload = ok; s.onerror = fail;
      document.head.appendChild(s);
    });
  }
  // a small still: of a movie, a moment after it starts
  function posterOf(blob) {
    return new Promise(function (done) {
      var movie = /^video\//.test(blob.type), url = URL.createObjectURL(blob), el = document.createElement(movie ? 'video' : 'img');
      var end = function (pic) { clearTimeout(late); el.removeAttribute('src'); URL.revokeObjectURL(url); done(pic); };
      var late = setTimeout(function () { end(''); }, 8000);
      var draw = function () {
        try {
          var w = el.videoWidth || el.naturalWidth, h = el.videoHeight || el.naturalHeight, k = Math.min(1, 640 / w), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
          var x = c.getContext('2d');
          x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(el, 0, 0, c.width, c.height);
          end(c.toDataURL('image/jpeg', 0.85));
        } catch (e) { end(''); }
      };
      el.onerror = function () { end(''); };
      if (movie) {
        el.muted = true; el.playsInline = true; el.preload = 'auto';
        el.onseeked = draw;
        el.onloadeddata = function () { el.currentTime = isFinite(el.duration) ? Math.min(0.5, el.duration / 2) : 0.5; };
      } else el.onload = draw;
      el.src = url;
    });
  }
  function keep(blob, name) {
    if (global.MickleNative) return Promise.resolve(false);
    if (!kept.has(blob)) {
      var type = blob.type.split(';')[0], home = (/\/games\/([^/]+)\//.exec(global.location.pathname) || [])[1] || '';
      kept.set(blob, Promise.all([script(), posterOf(blob)]).then(function (r) {
        return MickleKeep.open('saved.files', { picture: function (e) { return e.img; } })
          .save({ at: Date.now(), name: name, home: home.replace(/-/g, ' ').toUpperCase(), type: type, file: blob, img: r[1] || BLANK });
      }).then(Boolean, function () { return false; }).then(function (ok) { if (!ok) kept.delete(blob); return ok; }));
    }
    return kept.get(blob);
  }
  var BLANK = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#2a1f55"/></svg>');

  // ---- in the page on top: the Gallery over the game
  var frame = null, step = 0, after = null, focusBack = null, under = null, handed = '';
  function gameFrame() { return document.querySelector('.game-frame'); }
  function show() {
    if (frame) { global.history.back(); return; }     // DreamCanvas is open in the Gallery's place: go back to it
    var game = gameFrame();
    under = null;
    try { under = game ? game.contentWindow.MickleGallery : self; } catch (e) { /* not one of ours */ }
    if (under && !under.hold()) { under = null; return; }
    focusBack = document.activeElement;
    frame = document.createElement('iframe');
    frame.title = 'Gallery';
    // (the launcher hides the rest of its page while a game is open, hence the visibility; and on tablets
    // it keeps games off the very bottom edge)
    frame.style.cssText = 'visibility:visible!important;position:fixed;left:0;top:0;width:100%;height:'
      + (game && game.classList.contains('edge') ? 'calc(100% - 28px)' : '100%') + ';border:0;z-index:2147482000;background:#120b28';
    frame.allow = 'fullscreen; gamepad; autoplay';
    frame.addEventListener('load', function () { if (frame) frame.focus(); });
    frame.src = BASE + 'gallery/index.html?over=game';
    document.body.appendChild(frame);
    global.history.pushState({ mcArt: 1 }, '');
    step = global.history.length;
  }
  // PAINT ON IT: the Gallery page (win) wants a picture opened in DreamCanvas. When DreamCanvas is the
  // game underneath, it gets the picture itself, so a painting in progress is never open twice.
  // Otherwise DreamCanvas takes the Gallery's place, and the game underneath stays as it was.
  function paint(win, url) {
    if (/^data:/.test(url)) {         // an address made here still works once that page has gone
      if (handed) URL.revokeObjectURL(handed);
      var comma = url.indexOf(','), bin = atob(url.slice(comma + 1)), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      url = handed = URL.createObjectURL(new Blob([bytes], { type: url.slice(5, comma).split(';')[0] }));
    }
    var game = gameFrame(), below = game ? game.contentWindow : global;
    if (frame && /\/games\/dreamcanvas\//.test(below.location.pathname)) {
      after = function () { below.postMessage({ mc: 'picture', url: url }, global.location.origin); };
      // the Gallery may be several steps deep. A new step drops any left ahead, so the length says how many
      global.history.pushState({ mcArt: 1 }, '');
      global.history.go(step - global.history.length - 1);
      return;
    }
    win.location.replace(BASE + 'games/dreamcanvas/index.html?picture=' + encodeURIComponent(url));
  }
  // The launcher closes the game on any popstate. This listener is added first, so it can keep the one
  // that only closes the Gallery to itself.
  global.addEventListener('popstate', function (e) {
    if (!frame) return;
    e.stopImmediatePropagation();
    frame.remove();
    frame = null;
    if (under) under.release();
    under = null;
    if (focusBack && focusBack.focus) focusBack.focus();
    var then = after; after = null;
    if (then) then();
  });
  global.addEventListener('message', function (e) {
    if (frame && e.source === frame.contentWindow && e.data && e.data.mc === 'back') global.history.back();
  });

  // The page that shows the Gallery: the one on top, or this one when that isn't ours
  function host() {
    try { if (global.top.MickleGallery) return global.top.MickleGallery; } catch (e) { /* someone else's page is on top */ }
    return self;
  }
  var self = global.MickleGallery = {
    open: function () { host().show(); }, isOpen: function () { return still; }, keep: keep,
    show: show, paint: paint, hold: hold, release: release,
  };
})(window);
