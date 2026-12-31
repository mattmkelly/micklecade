// DreamLens's films. While filming, every picture is squeezed on its own (a "key frame", the way a flipbook has
// whole pages), so afterwards the film can be put together again in any order and at any speed without squeezing
// anything twice: slow motion, fast, backwards and ping pong are ready in a moment, with nothing lost.
//
//   DreamMovie.ready()                 -> promise: what this device can do, { codec } or null (then: DreamMovie.simple)
//   var r = DreamMovie.film(w, h, { sound })     r.frame(canvas, seconds)   r.stop() -> promise of a film
//   DreamMovie.make(film, { speed, way, voice }) -> promise of the movie (a Blob: MP4, or WebM)
//       way: 'on', 'back', 'pingpong'    voice: 'normal', 'squeaky', 'giant', 'robot', 'echo', 'off'
//   film: { frames: [{ t, key, data }], length, config, sound, rate, whole }   whole: every picture is a key frame
(function () {
  'use strict';
  var BASE = new URL('../../shared/mediabunny/', document.currentScript.src).href, HERE = new URL('.', document.currentScript.src).href;
  var CODECS = [['avc', 'avc1.640028'], ['avc', 'avc1.4d0028'], ['avc', 'avc1.42e028'], ['vp8', 'vp8'], ['vp9', 'vp09.00.40.08']];
  var WHOLE = 20;                  // seconds of film where every picture is a key frame. After that, one a second
  var lib = null, can = null;

  function bunny() { return lib || (lib = import(BASE + 'mediabunny.min.js')); }
  function config(codec, w, h, soft) {
    var c = { codec: codec, width: w, height: h, bitrate: Math.round(w * h * 11), framerate: 30, latencyMode: 'realtime' };
    if (/^avc/.test(codec)) c.avc = { format: 'avc' };
    if (soft) c.hardwareAcceleration = 'prefer-software';
    return c;
  }
  // Really films six pictures: some tablets say yes and then don't, or put the key frames where they like
  function trial(codec, w, h, soft) {
    var c = config(codec, w, h, soft);
    return VideoEncoder.isConfigSupported(c).then(function (s) {
      if (!s.supported) return false;
      return new Promise(function (done) {
        var got = [], conf = false, enc = new VideoEncoder({ output: function (ch, m) { got.push(ch.type); if (m && m.decoderConfig) conf = true; }, error: function () { done(false); } });
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var x = cv.getContext('2d');
        enc.configure(c);
        for (var i = 0; i < 6; i++) {
          x.fillStyle = 'hsl(' + i * 60 + ',80%,50%)'; x.fillRect(i * 90, 0, w / 2, h);
          var f = new VideoFrame(cv, { timestamp: i * 33333 });
          enc.encode(f, { keyFrame: true }); f.close();
        }
        var late = setTimeout(function () { done(false); }, 4000);
        enc.flush().then(function () { clearTimeout(late); enc.close(); done(conf && got.length === 6 && got.every(function (k) { return k === 'key'; })); }, function () { clearTimeout(late); done(false); });
      });
    }).catch(function () { return false; });
  }
  function ready() {
    if (can) return can;
    if (!window.VideoEncoder || !window.VideoFrame) return (can = Promise.resolve(null));
    var list = [];
    CODECS.forEach(function (c) { list.push([c[0], c[1], false]); });
    CODECS.forEach(function (c) { list.push([c[0], c[1], true]); });
    can = bunny().then(function () {
      return list.reduce(function (p, c) {
        return p.then(function (hit) { return hit || trial(c[1], 1280, 720, c[2]).then(function (ok) { return ok ? { kind: c[0], codec: c[1], soft: c[2] } : null; }); });
      }, Promise.resolve(null));
    }).catch(function () { return null; });
    return can;
  }

  // ---- filming
  function film(w, h, how, best) {
    var frames = [], conf = null, dead = null, n = 0, lastKey = -9, whole = true;
    var enc = new VideoEncoder({
      output: function (ch, m) {
        if (m && m.decoderConfig && !conf) conf = m.decoderConfig;
        var d = new Uint8Array(ch.byteLength); ch.copyTo(d);
        if (ch.type !== 'key') whole = false;
        frames.push({ t: ch.timestamp / 1e6, key: ch.type === 'key', data: d });
      },
      error: function (e) { dead = e; }
    });
    enc.configure(config(best.codec, w, h, best.soft));
    return {
      get busy() { return enc.encodeQueueSize > 4; },
      get failed() { return dead; },
      get count() { return n; },
      frame: function (canvas, t) {
        if (dead || enc.state !== 'configured') return;
        var key = t < WHOLE || t - lastKey >= 1, f = new VideoFrame(canvas, { timestamp: Math.round(t * 1e6) });
        if (key) lastKey = t;
        enc.encode(f, { keyFrame: key }); f.close(); n++;
      },
      stop: function (length) {
        return (dead ? Promise.resolve() : enc.flush().catch(function () {})).then(function () {
          if (enc.state !== 'closed') enc.close();
          if (!frames.length || !conf) throw dead || new Error('nothing filmed');
          var t0 = frames[0].t;
          frames.forEach(function (f) { f.t -= t0; });
          return { kind: best.kind, w: w, h: h, frames: frames, whole: whole, config: conf, sound: null, rate: 0,
            length: Math.max(length - t0, frames[frames.length - 1].t + 1 / 30) };
        });
      }
    };
  }

  // ---- sound: one channel, kept as plain numbers
  function mic(ctx, stream) {
    var parts = [], src = ctx.createMediaStreamSource(stream), node = null, on = true;
    var take = function (a) { if (on) { var q = new Int16Array(a.length); for (var i = 0; i < a.length; i++) q[i] = Math.max(-1, Math.min(1, a[i])) * 32767; parts.push(q); } };
    var old = function () { node = ctx.createScriptProcessor(4096, 1, 1); node.onaudioprocess = function (e) { take(e.inputBuffer.getChannelData(0)); }; };
    var quiet = ctx.createGain(); quiet.gain.value = 0; quiet.connect(ctx.destination);
    var set = ctx.audioWorklet ? ctx.audioWorklet.addModule(HERE + 'mic.js').then(function () {
      node = new AudioWorkletNode(ctx, 'dream-mic'); node.port.onmessage = function (e) { take(e.data); };
    }).catch(old) : Promise.resolve(old());
    set.then(function () { if (on) { src.connect(node); node.connect(quiet); } });
    return {
      set: set,
      clear: function () { parts = []; },
      stop: function () {
        on = false;
        try { src.disconnect(); node.disconnect(); quiet.disconnect(); } catch (e) { /* never started */ }
        var n = 0; parts.forEach(function (p) { n += p.length; });
        var all = new Float32Array(n), at = 0;
        parts.forEach(function (p) { for (var i = 0; i < p.length; i++) all[at + i] = p[i] / 32768; at += p.length; });
        parts = [];
        return n ? { data: all, rate: ctx.sampleRate } : null;
      }
    };
  }
  // higher or lower without being quicker or slower: short pieces, each played at the new speed, laid over each other
  function pitch(a, ratio, rate) {
    var G = Math.round(rate * 0.05) & ~1, hop = G / 2, out = new Float32Array(a.length);
    for (var p = 0; p < a.length; p += hop) for (var i = 0; i < G && p + i < a.length; i++) {
      var s = p + i * ratio, k = Math.floor(s);
      if (k + 1 < a.length) out[p + i] += (a[k] + (a[k + 1] - a[k]) * (s - k)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / G));
    }
    return out;
  }
  function voiced(a, rate, voice) {
    var i, o;
    if (voice === 'squeaky') return pitch(a, 1.75, rate);
    if (voice === 'giant') return pitch(a, 0.62, rate);
    if (voice === 'robot') {
      o = new Float32Array(a.length); var d = Math.round(rate * 0.0095);
      for (i = 0; i < a.length; i++) o[i] = a[i] * (0.35 + 0.65 * Math.sign(Math.sin(2 * Math.PI * 62 * i / rate))) * 0.9 + (i > d ? o[i - d] * 0.55 : 0);
      return o;
    }
    if (voice === 'echo') { o = a.slice(); var e = Math.round(rate * 0.24); for (i = e; i < o.length; i++) o[i] += o[i - e] * 0.5; return o; }
    return a;
  }
  function stretched(a, speed) {
    var n = Math.floor(a.length / speed), o = new Float32Array(n);
    for (var i = 0; i < n; i++) { var s = i * speed, k = Math.floor(s); o[i] = a[k] + ((a[k + 1] || 0) - a[k]) * (s - k); }
    return o;
  }

  // ---- putting it together
  // -> [[frame, start, how long]...] and the whole length
  function order(film, speed, way) {
    var F = film.frames.filter(function (f) { return way === 'on' || f.key; }), L = film.length, on = [], out = [], i;
    F.forEach(function (f, i) { on.push([f, f.t, (i + 1 < F.length ? F[i + 1].t : L) - f.t]); });
    if (film.whole && speed > 1) {              // more than 30 pictures a second would only make the tablet work
      var last = -9;
      on = on.filter(function (o) { if (o[1] / speed - last < 1 / 31) return false; last = o[1] / speed; return true; });
      for (i = 0; i < on.length; i++) on[i][2] = (i + 1 < on.length ? on[i + 1][1] : L) - on[i][1];
    }
    var back = on.slice().reverse(), at = 0;
    var put = function (list) { list.forEach(function (o) { out.push([o[0], at, o[2] / speed]); at += o[2] / speed; }); };
    if (way === 'on') put(on);
    else if (way === 'back') put(back);
    else {
      // there and back, a few times over, so it's worth watching on its own. The ends show once
      var times = L / speed > 5 ? 1 : L / speed > 2.5 ? 2 : 3, mid = back.slice(1, -1);
      for (i = 0; i < times; i++) { put(on); put(i === times - 1 ? back.slice(1) : mid); }
    }
    return { list: out, length: at };
  }
  function soundFor(film, speed, way, voice, length) {
    if (!film.sound || voice === 'off') return null;
    var r = film.sound.rate, a = stretched(voiced(film.sound.data, r, voice), speed), n = Math.floor(length * r), o = new Float32Array(n), i;
    if (!a.length) return null;
    if (way === 'on') o.set(a.subarray(0, n));
    else {
      var want = Math.floor(film.length / speed * r), s = new Float32Array(want), P = 2 * want;
      s.set(a.subarray(0, want));
      for (i = 0; i < n; i++) { var k = way === 'back' ? want - 1 - i : (k = i % P, k < want ? k : P - 1 - k); o[i] = s[k] || 0; }
    }
    return { data: o, rate: r };
  }
  function make(film, how) {
    var speed = how.speed || 1, way = how.way || 'on', plan = order(film, speed, way);
    return bunny().then(function (B) {
      var snd = soundFor(film, speed, way, how.voice || 'normal', plan.length), mp4 = film.kind === 'avc';
      var codec = !snd ? Promise.resolve(null) : !mp4 ? B.canEncodeAudio('opus').then(function (ok) { return ok ? 'opus' : null; })
        : B.canEncodeAudio('aac').then(function (ok) {
          return ok || import(BASE + 'aac-encoder.min.js').then(function (A) { A.registerAacEncoder(); });
        }).then(function () { return 'aac'; }).catch(function () { return null; });
      return codec.then(function (ac) {
        var target = new B.BufferTarget();
        var out = new B.Output({ format: mp4 ? new B.Mp4OutputFormat({ fastStart: 'in-memory' }) : new B.WebMOutputFormat(), target: target });
        var vs = new B.EncodedVideoPacketSource(film.kind), as = ac && new B.AudioBufferSource({ codec: ac, bitrate: 96000 });
        out.addVideoTrack(vs);
        if (as) out.addAudioTrack(as);
        return out.start().then(function () {
          var go = plan.list.reduce(function (p, o, i) {
            return p.then(function () { return vs.add(new B.EncodedPacket(o[0].data, o[0].key ? 'key' : 'delta', o[1], o[2]), i ? undefined : { decoderConfig: film.config }); });
          }, Promise.resolve()).then(function () { vs.close(); });
          if (!as) return go;
          var b = new AudioBuffer({ length: snd.data.length, sampleRate: snd.rate, numberOfChannels: 1 });
          b.copyToChannel(snd.data, 0);
          return Promise.all([go, as.add(b).then(function () { as.close(); })]);
        }).then(function () { return out.finalize(); }).then(function () { return new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' }); });
      });
    });
  }

  // ---- browsers that can't do any of that: an ordinary recording, no tricks with time
  function simple(canvas, stream) {
    if (!window.MediaRecorder || !canvas.captureStream) return null;
    var types = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].filter(function (t) { return MediaRecorder.isTypeSupported(t); });
    var tracks = canvas.captureStream(30).getVideoTracks().concat(stream ? stream.getAudioTracks() : []), bits = [], r;
    try { r = new MediaRecorder(new MediaStream(tracks), { mimeType: types[0], videoBitsPerSecond: 6000000 }); } catch (e) { return null; }
    r.ondataavailable = function (e) { if (e.data && e.data.size) bits.push(e.data); };
    r.start(500);
    return { stop: function () { return new Promise(function (ok, fail) { r.onstop = function () { if (bits.length) ok(new Blob(bits, { type: (r.mimeType || types[0]).split(';')[0] })); else fail(new Error('nothing filmed')); }; try { r.stop(); } catch (e) { fail(e); } }); } };
  }

  window.DreamMovie = { ready: ready, film: film, mic: mic, make: make, order: order, simple: simple, WHOLE: WHOLE };
})();
