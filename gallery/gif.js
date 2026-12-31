// Moving GIFs (DreamDraw saves them) for the GALLERY and its 3D rooms. A GIF is played onto a canvas, so
// it can be stopped and started like a movie, and so the 3D rooms can put it on a wall.
(function () {
  'use strict';
  const SPEEDS = [4, 6, 8, 10, 12, 24, 30, 60];      // DreamDraw's own list
  const known = new Map();       // address -> does it move?

  // DreamImation's animations (anims.js) go the same way: their address is anim: and the animation's id
  const ANIM = /^anim:/;
  const is = (item) => !item.movie && (!!item.anim || item.type === 'image/gif' || /\.gif$/i.test(item.name || ''));
  const bytes = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });

  // more than one frame? Hops from block to block without unpacking any picture
  function many(buffer) {
    const b = new Uint8Array(buffer), table = (flags) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
    let at = 13 + table(b[10]), frames = 0;
    const skip = () => { while (at < b.length && b[at]) at += b[at] + 1; at++; };
    while (at < b.length) {
      if (b[at] === 0x21) { at += 2; skip(); }
      else if (b[at] === 0x2c) { if (++frames > 1) return true; at += 10 + table(b[at + 9]) + 1; skip(); }
      else break;
    }
    return false;
  }
  function moves(url) {
    if (ANIM.test(url)) return Promise.resolve(true);
    if (!known.has(url)) known.set(url, bytes(url).then(many).catch(() => { known.delete(url); return false; }));
    return known.get(url);
  }

  // Resolves with a player that is already going, or null when this WebView can't take a GIF apart.
  // changed() runs after each new frame, and when it stops or starts.
  async function open(url, changed) {
    if (ANIM.test(url)) return drawn(await MickleAnims.open(url.slice(5)), changed);
    if (!window.ImageDecoder) return null;
    const dec = new ImageDecoder({ data: await bytes(url), type: 'image/gif' });
    await dec.tracks.ready;
    await dec.completed;                                              // before this it may not know every frame
    const count = dec.tracks.selectedTrack.frameCount;
    const canvas = document.createElement('canvas'), x = canvas.getContext('2d');
    let next = 0, due = 0, timer = 0, run = 0, chosen = 0;
    const me = { canvas, playing: false, fps: 0 };                    // fps: frames a second, as DreamDraw would call it
    async function step(mine) {
      let image;
      try { image = (await dec.decode({ frameIndex: next })).image; } catch (e) { if (mine === run) me.pause(); return; }
      if (mine !== run) { image.close(); return; }
      if (!canvas.width || canvas.width !== image.displayWidth || canvas.height !== image.displayHeight) { canvas.width = image.displayWidth; canvas.height = image.displayHeight; }
      else x.clearRect(0, 0, canvas.width, canvas.height);
      x.drawImage(image, 0, 0);
      const own = (image.duration || 0) / 1000 > 10 ? image.duration / 1000 : 100;      // browsers slow down GIFs that give no real time too
      image.close();
      // a GIF counts in hundredths of a second, so 6 a second comes out as 5.9
      if (!me.fps) me.fps = SPEEDS.find((f) => Math.max(2, Math.round(100 / f)) === Math.round(own / 10)) || Math.max(1, Math.round(1000 / own));
      next = (next + 1) % count;
      const now = performance.now();
      due = Math.max(now, due + (chosen ? 1000 / chosen : own));
      timer = setTimeout(step, due - now, mine);
      changed();
    }
    me.play = () => { if (me.playing) return; me.playing = true; due = performance.now(); changed(); return step(++run); };
    me.pause = () => { if (!me.playing) return; me.playing = false; run++; clearTimeout(timer); changed(); };
    // the next speed up, then round to the slowest again. The file keeps its own speed
    me.speed = () => { chosen = me.fps = SPEEDS.find((f) => f > me.fps) || SPEEDS[0]; if (me.playing) { me.pause(); me.play(); } changed(); };
    me.close = () => { me.playing = false; run++; clearTimeout(timer); dec.close(); };
    await me.play();                                                  // the first frame is on the canvas now
    return me;
  }

  // the same player for one that's drawn frame by frame
  function drawn(a, changed) {
    if (!a) return null;
    let next = 0, due = 0, timer = 0;
    const me = { canvas: a.canvas, playing: false, fps: a.fps };
    function step() {
      a.draw(next);
      next = (next + 1) % a.count;
      const now = performance.now();
      due = Math.max(now, due + 1000 / me.fps);
      if (a.count > 1) timer = setTimeout(step, due - now);
      changed();
    }
    me.play = () => { if (me.playing) return; me.playing = true; due = performance.now(); step(); };
    me.pause = () => { if (!me.playing) return; me.playing = false; clearTimeout(timer); changed(); };
    me.speed = () => { me.fps = SPEEDS.find((f) => f > me.fps) || SPEEDS[0]; if (me.playing) { me.pause(); me.play(); } changed(); };
    me.close = () => { me.playing = false; clearTimeout(timer); };
    me.play();
    return me;
  }

  window.MickleGif = { is, moves, open };
})();
