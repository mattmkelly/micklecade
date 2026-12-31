// Everything the Gallery shows, for the flat page and the 3D rooms: the pictures the games keep for
// themselves in shared/keep.js and, in the MickleCade app, the files saved on the tablet. A website can't look
// through those, so there only the games' own art shows. (window.MickleNative is there only in the app, which
// also serves the files, under /_saved/.) A picture that is in both places shows once.
//   MickleArt.list()   -> promise of items, newest first: { key, name, type, time, movie, clay, home, real, what, called }
//                         home: the game that keeps it, if one does. real: what it is there ('painting', 'sculpture'...),
//                         so deleting it deletes that too. what: the word for it on the Gallery page. clay: a picture of a DreamClay sculpture
//                         called: the name a kid gave their monster, if they did
//   MickleArt.small(i) -> address of a small copy
//   MickleArt.full(i)  -> promise of the address of the whole thing. DreamDraw's drawings are see-through, so
//                         they come on paper; full(i, true) leaves the paper out, for PAINT ON IT
//   MickleArt.file(i)  -> address of a movie's or GIF's file
//   MickleArt.paint(address) -> opens a copy of that picture in DreamCanvas
//   MickleArt.remove(i)-> promise: true once it's gone, from the tablet and from the game
(function () {
  'use strict';
  const native = window.MickleNative;
  // The same settings the games open their galleries with: whoever comes first moves the oldest art over
  const firstPic = (b) => ((b.pages || []).find((p) => p.img) || {}).img || '';
  const GAMES = [
    { home: 'DREAMCANVAS', real: 'painting', key: 'dreamCanvas.gallery', file: /^dreamcanvas-/i, pic: (e) => e.img },
    { home: 'DREAMDRAW', real: 'drawing', key: 'dreamDraw.book', file: /^dreamdraw-(\d+)/i, pic: (e) => e.img, paper: '#fffdf7',
      info: (e) => ({ name: e.name, moves: e.anim ? (e.anim.frames || e.anim.imgs || []).length : 0 }) },
    { home: 'DOODLEPHONE', real: 'book', key: 'doodlePhone.books', pic: firstPic,
      info: (b) => ({ title: b.pages[0] && b.pages[0].type === 'words' ? b.pages[0].text : b.starter + "'s book", starter: b.starter, n: b.pages.length }) },
    { home: 'DREAMCLAY', real: 'sculpture', key: 'dreamClay.gallery', file: /^dreamclay-/i, pic: (e) => e.img, info: (e) => ({ mode: e.mode, title: e.name || '' }), clay: true },
    // photos these two take, kept only for the Gallery. The file's name has the photo's time in it
    { home: 'DREAMSCAPE', real: 'photo', only: true, key: 'dreamscape.photos', file: /^dreamscape-(\d{13})\./i, pic: (e) => e.img },
    { home: 'COZY COVE', real: 'photo', only: true, key: 'cozyCove.photos', file: /^cozy-cove-(\d{13})\./i, pic: (e) => e.img, info: (e) => ({ title: e.title }) },
    { home: 'DREAMLENS', real: 'photo', only: true, key: 'dreamLens.photos', file: /^dreamlens-(\d{13})\.jpg/i, pic: (e) => e.img }
  ];
  GAMES.forEach((g) => { g.shelf = MickleKeep.open(g.key, { picture: g.pic, info: g.info, paper: g.paper }); });

  // Movies, GIFs and pictures the website's games gave the Gallery a copy of when they were saved to the device
  // (MickleGallery.keep in shared/gallery.js). Each item's url is the file itself
  const FILES = { shelf: MickleKeep.open('saved.files', { picture: (e) => e.img }) };
  const urls = new Map();
  async function copies() {
    const cards = await FILES.shelf.list();
    const l = await Promise.all(cards.map(async (c) => {
      const e = await FILES.shelf.get(c.id);
      if (!e || !(e.file instanceof Blob)) return null;
      if (!urls.has(c.id)) urls.set(c.id, URL.createObjectURL(e.file));
      return { key: 'saved.files/' + c.id, id: c.id, game: FILES, home: e.home, clay: false, name: e.name, type: e.type, time: +c.at || 0,
        movie: /^video\//.test(e.type), thumb: c.thumb, url: urls.get(c.id) };
    }));
    return l.filter(Boolean);
  }

  // DreamImation's animations (anims.js), as it keeps them for itself. gif.js plays them
  const ANIMS = { real: 'animation', shelf: { remove: (id) => MickleAnims.remove(id) } };
  const anims = async () => (await MickleAnims.list()).map((m) => ({ key: 'dreamImation/' + m.id, id: m.id, game: ANIMS, home: 'DREAMIMATION', clay: false,
    name: m.name || 'ANIMATION', type: '', time: +m.date || 0, movie: false, anim: true, moves: true, thumb: m.thumb, url: 'anim:' + m.id }));
  const firstFrame = (i) => MickleAnims.open(i.id).then((a) => { a.draw(0); return a.canvas.toDataURL('image/png'); }).catch(() => i.thumb);

  const link = (size, i) => '/_saved/' + size + '/' + i.key + '?t=' + i.time;
  const small = (i) => i.thumb || (i.twin ? i.twin.thumb : link('small', i));
  const file = (i) => i.url || link('full', i);
  const whole = (i) => (i.anim ? firstFrame(i) : i.url ? Promise.resolve(i.url) : i.thumb ? i.game.shelf.get(i.id).then((e) => (e && i.game.pic(e)) || i.thumb) : Promise.resolve(link('full', i)));
  function full(i, bare) {
    const g = i.game || GAMES.find((g) => g.file && g.file.test(i.name || ''));
    return bare || i.movie || !g || !g.paper ? whole(i) : whole(i).then((u) => new Promise((done) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
        const x = c.getContext('2d'); x.fillStyle = g.paper; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0);
        done(c.toDataURL('image/png'));
      };
      im.onerror = () => done(u);
      im.src = u;
    }));
  }

  // ---- the same picture in both places?
  // A picture saved to the tablet is a bigger copy of what the game kept. Make the file into what the game
  // would have kept, then compare the two, in little squares and dot by dot: the same painting comes out
  // almost the same, and even one tiny dab more doesn't (measured: 37 at most against 55 at least, dot by dot). An earlier version of a painting stays its own picture.
  const W = 120, H = 80, ROUGH = 12, SOON = 600000;
  const SAME = { squares: 16, dots: 46 }, FILMED = { squares: 45, dots: 256 };     // the most that may differ
  const open = (src) => new Promise((done) => { const im = new Image(); im.onload = () => done(im); im.onerror = () => done(null); im.src = src; });
  function draw(im, w, h, read) {                   // read: for looking at the dots; without, just as the games do it
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', read ? { willReadFrequently: true } : undefined); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h);
    return c;
  }
  const squares = (im, w, h) => draw(im, w, h, true).getContext('2d').getImageData(0, 0, w, h).data;
  const memo = (fn) => { const got = new Map(); return (i) => { if (!got.has(i.key)) got.set(i.key, fn(i)); return got.get(i.key); }; };
  function apart(a, b) {                            // how different: on average, and in the worst square
    let sum = 0, worst = 0;
    for (let k = 0; k < a.length; k++) { const d = Math.abs(a[k] - b[k]); sum += d; if (d > worst) worst = d; }
    return { mean: sum / (a.length * 0.75), worst };
  }
  function comparer() {
    const glance = memo(async (i) => { const im = await open(small(i)); return im && { shape: im.naturalWidth / im.naturalHeight, d: squares(im, 48, 32) }; });
    const mine = memo(async (k) => { const im = await open(await whole(k)); return im && { im, w: im.naturalWidth, h: im.naturalHeight, d: squares(im, W, H) }; });
    const big = memo((f) => open(link('full', f)));
    return async (f, k, limit) => {
      const a = await glance(f), b = await glance(k);
      if (!a || !b || Math.abs(a.shape / b.shape - 1) > 0.03 || apart(a.d, b.d).mean > ROUGH) return false;
      const m = await mine(k); let im = await big(f);
      if (!m || !im) return false;
      if (im.naturalWidth !== m.w || im.naturalHeight !== m.h) im = await open(draw(im, m.w, m.h).toDataURL('image/jpeg', 0.84));
      if (!im || apart(squares(im, W, H), m.d).worst > limit.squares) return false;
      return limit.dots > 255 || apart(squares(im, m.w, m.h), squares(m.im, m.w, m.h)).worst <= limit.dots;
    };
  }
  // What was worked out before: file -> the game's copy it matched, or how many copies it was checked against and the newest
  const KNOWN = 'myArt.twins';
  async function twins(files, kept) {
    let old = {};
    try { old = JSON.parse(localStorage.getItem(KNOWN)) || {}; localStorage.removeItem('myArt.same'); } catch (e) { /* none yet */ }
    const now = {}, same = comparer(), id = (k) => k.key + '@' + k.time;
    const pair = (f, k) => {
      now[f.key] = id(k); f.twin = k;
      if (k.first) { k.first.also.push(f); f.extra = true; } else { k.first = f; f.also = []; }      // saved to the tablet twice: still one picture
    };
    for (const f of files) {
      const g = GAMES.find((g) => g.file && g.file.test(f.name || ''));
      if (!g || f.movie) continue;
      const mine = kept.filter((k) => k.game === g), at = g.file.exec(f.name)[1], was = old[f.key];
      const k = mine.find((k) => id(k) === was) || (at && mine.find((k) => String(k.time) === at));
      if (k) { pair(f, k); continue; }
      if (at) continue;
      const checked = was && was.n ? was : { n: 0, t: 0 }, before = mine.filter((k) => k.time <= checked.t);
      const look = before.length > checked.n ? mine : mine.filter((k) => k.time > checked.t);
      // DreamClay films the sculpture again, bigger, for the file, so that one needs some slack.
      // The game keeps a picture just before it saves the file, so the last one kept by then is the likeliest
      const last = mine.filter((k) => k.time < f.time + 1000).sort((a, b) => b.time - a.time)[0];
      let hit = null;
      if (last && look.includes(last) && f.time - last.time < SOON && await same(f, last, g.clay ? FILMED : SAME)) hit = last;
      for (let n = 0; !hit && n < look.length; n++) if (await same(f, look[n], SAME)) hit = look[n];
      if (hit) pair(f, hit);
      else if (mine.length) now[f.key] = { n: mine.length, t: Math.max(...mine.map((k) => k.time)) };
    }
    try { localStorage.setItem(KNOWN, JSON.stringify(now)); } catch (e) { /* work it out again next time */ }
    return kept.filter((k) => !k.first);
  }

  async function list() {
    let files = [];
    if (native) try { files = JSON.parse(native.savedList()); } catch (e) { /* nothing saved */ }
    const shelves = await Promise.all(GAMES.map((g) => g.shelf.list().catch(() => []).then((l) => l.filter((c) => c.thumb).map((c) => ({
      key: g.key + '/' + c.id, id: c.id, game: g, home: g.home, clay: !!g.clay, name: c.title || g.home, type: 'image/jpeg',
      time: +c.at || 0, movie: false, thumb: c.thumb })))));
    // DreamLens keeps its films here in the app too. One that was also saved to the tablet shows once
    const films = await copies().catch(() => []);
    films.forEach((k) => { const f = files.find((f) => f.name === k.name); if (f) { f.twin = k; k.first = f; f.also = []; } });
    const kept = (await twins(files, [].concat(...shelves))).concat(films.filter((k) => !k.first), await anims().catch(() => []));
    files.forEach((f) => { if (f.twin) { f.home = f.twin.home; f.clay = f.twin.clay; } });
    files.concat(kept).forEach((i) => { 
      const g = i.game || (i.twin && i.twin.game), by = g || GAMES.find((g) => g.file && g.file.test(i.name || ''));
      i.real = g && g.real && !g.only ? g.real : '';
      i.what = i.real || (by && !i.movie ? (by.clay ? 'sculpture photo' : by.real) || '' : '');       // a painting is a painting, also an earlier version that's only on the tablet
    });
    files.concat(kept).forEach((i) => { const k = i.twin || i; i.called = k.game && k.clay && k.name !== k.home ? k.name : ''; });
    return files.filter((f) => !f.extra).concat(kept).sort((a, b) => b.time - a.time);
  }
  async function remove(i) {
    if (i.thumb) return i.game.shelf.remove(i.id);
    for (const f of [i].concat(i.also || [])) if (!native.savedDelete(f.key)) return false;
    return i.twin ? i.twin.game.shelf.remove(i.twin.id) : true;
  }

  // DreamCanvas takes this page's place, so going back comes back here. The page on top hands it over
  // (shared/gallery.js); without one the picture waits in sessionStorage, which only this tab can see.
  function paint(url) {
    let top = null;
    try { top = window.top.MickleGallery; } catch (e) { /* someone else's page is on top */ }
    if (top) { top.paint(window, url); return; }
    try { sessionStorage.setItem('dreamCanvas.handed', url); } catch (e) { /* too big: DreamCanvas says it won't open */ }
    location.replace('../games/dreamcanvas/index.html?picture=handed');
  }

  window.MickleArt = { list, small, full, file, remove, paint };
})();
