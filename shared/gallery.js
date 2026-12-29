// The way from an art game to the GALLERY and back. The Gallery opens over the game, which waits
// underneath just as it was, so nothing unsaved is lost.
//
// In a game: plain <script src="../../shared/gallery.js"></script> before the other scripts. The ☰ menu
// (menu.js) then gets a GALLERY tile by itself.
//   MickleGallery.open()     opens the Gallery (or, when this game was itself opened from it, goes back there)
//   MickleGallery.isOpen()   true while it covers this game
//   window gets a 'micklegallery' event first: stop what's playing, or preventDefault() to stay (a movie
//   being recorded can't wait). While the Gallery is open the game's drawing loop and sound stand still.
// The launcher loads this too: when the game runs inside it, the Gallery opens in the launcher's page, so
// there is only ever one. The MickleCade app's save card (app-bridge.js) opens it there as well.
(function (global) {
  'use strict';
  var BASE = new URL('..', document.currentScript.src).href;

  // ---- in the game: standing still
  var still = false, waiting = new Map(), count = 0, sounds = [], paused = [];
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
        constructor(o) { super(o); sounds.push(this); }
      };
    }
  }
  function hold() {
    if (!global.dispatchEvent(new CustomEvent('micklegallery', { cancelable: true }))) return false;
    if (global.MickleMenu) global.MickleMenu.close();
    still = true;
    paused = sounds.filter(function (a) { return a.state === 'running'; });
    paused.forEach(function (a) { a.suspend().catch(function () {}); });
    return true;
  }
  function release() {
    if (!still) return;
    still = false;
    paused.forEach(function (a) { if (a.state !== 'closed') a.resume().catch(function () {}); });
    var go = Array.from(waiting.values());
    waiting.clear();
    go.forEach(function (fn) { global.requestAnimationFrame(fn); });
  }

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
    open: function () { host().show(); }, isOpen: function () { return still; },
    show: show, paint: paint, hold: hold, release: release,
  };
})(window);
