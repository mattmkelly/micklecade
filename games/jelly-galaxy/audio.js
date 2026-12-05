// Jelly Galaxy sound: everything made with WebAudio (no files). Built like Cozy Cove's music --
// slow pad chords through a long soft reverb -- but spacier: Lydian chords (the "wonder" sound of
// space films), a low humming drone, a warm filter that slowly opens and closes, glassy bell notes
// drifting up and down, and a faint shimmer like distant stars. Effects go through a compressor.
// window.GalaxyAudio: unlock() on the first tap, tick() every frame, sfx(name, opts), toggleMusic().
(function (global) {
  'use strict';
  let ac = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null, padFilter = null;
  let musicOn = true;
  try { musicOn = localStorage.getItem('jellyGalaxy.music') !== 'off'; } catch (e) { /* storage can be off */ }
  const listeners = [];

  function unlock() {
    if (!ac) {
      try { ac = new (global.AudioContext || global.webkitAudioContext)(); } catch (e) { ac = null; return; }
      master = ac.createGain(); master.gain.value = 0.85; master.connect(ac.destination);
      // a long, soft reverb (space is big)
      const len = Math.floor(ac.sampleRate * 4.2), imp = ac.createBuffer(2, len, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = imp.getChannelData(ch);
        for (let n = 0; n < len; n++) d[n] = (Math.random() * 2 - 1) * Math.pow(1 - n / len, 3.2);
      }
      const verb = ac.createConvolver(), wet = ac.createGain();
      verb.buffer = imp; wet.gain.value = 0.6;
      verb.connect(wet); wet.connect(master);
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -22; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
      comp.connect(master); comp.connect(verb);
      sfxBus = ac.createGain(); sfxBus.connect(comp);
      musicBus = ac.createGain(); musicBus.gain.value = musicOn ? 1 : 0;
      musicBus.connect(master); musicBus.connect(verb);
      // pads go through a warm low-pass that breathes open and shut very slowly
      padFilter = ac.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 900; padFilter.Q.value = 0.7;
      const lfo = ac.createOscillator(), lfoG = ac.createGain();
      lfo.frequency.value = 0.035; lfoG.gain.value = 500; lfo.connect(lfoG); lfoG.connect(padFilter.frequency); lfo.start();
      padFilter.connect(musicBus);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const nd = noiseBuf.getChannelData(0);
      for (let n = 0; n < nd.length; n++) nd[n] = Math.random() * 2 - 1;
      startDrone(); startShimmer();
      chordT = noteT = ac.currentTime + 0.4;
    }
    if (ac.state === 'suspended') ac.resume();
  }

  function voice(bus, f, t, attack, hold, release, type, vol, slide) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + attack + hold + release * 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + attack + hold);
    g.gain.setTargetAtTime(0.0001, t + attack + hold, release / 4);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + attack + hold + release * 1.6);
  }
  // a glassy bell: a sine plus a quiet, quickly fading partial a bit over two octaves up
  function bell(bus, f, t, vol) {
    voice(bus, f, t, 0.01, 0.05, 3.2, 'sine', vol);
    voice(bus, f * 2.76, t, 0.005, 0.02, 0.9, 'sine', vol * 0.25);
    voice(bus, f * 1.0015, t + 0.02, 0.02, 0.05, 2.6, 'triangle', vol * 0.25);
  }
  function startDrone() {
    // two low sines a hair apart: a slow, soft beating hum
    [[55, 0.05], [55.4, 0.04], [82.4, 0.018]].forEach(([f, v]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.value = v;
      o.connect(g); g.connect(musicBus); o.start();
    });
  }
  function startShimmer() {
    // very quiet high noise, gently swelling: far-off starlight
    const src = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), depth = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    flt.type = 'bandpass'; flt.frequency.value = 5200; flt.Q.value = 2.5;
    g.gain.value = 0.006; lfo.frequency.value = 0.06; depth.gain.value = 0.005;
    lfo.connect(depth); depth.connect(g.gain);
    src.connect(flt); flt.connect(g); g.connect(musicBus);
    src.start(); lfo.start();
  }

  // ---- music: slow Lydian / suspended chords and drifting bells ----
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const CHORDS = [
    [45, 52, 59, 63, 66],   // A with a raised 4th: the floaty "space" chord
    [43, 50, 57, 62, 66],   // G add 9
    [41, 48, 55, 59, 64],   // F maj7 #11
    [40, 47, 54, 59, 61],   // E sus
  ];
  const SCALE = [69, 71, 73, 75, 76, 78, 80, 81, 83, 85, 88];   // A Lydian, up high
  let chordT = 0, noteT = 0, chordN = 0, melN = 4, arp = 0;
  function tick() {
    if (!ac || ac.state !== 'running') return;
    const now = ac.currentTime;
    if (chordT < now - 1) chordT = noteT = now + 0.2;          // the tab was asleep: start again from here
    while (chordT < now + 1) {
      const ch = CHORDS[chordN++ % CHORDS.length];
      for (let k = 0; k < ch.length; k++) {
        const f = mtof(ch[k]), v = k === 0 ? 0.045 : 0.022;
        voice(padFilter, f, chordT + k * 0.4, 4, 4.5, 6, k === 0 ? 'sine' : 'triangle', v);
        voice(padFilter, f * 1.004, chordT + k * 0.4, 4.5, 4, 6, 'sine', v * 0.7);
        voice(padFilter, f * 0.996, chordT + k * 0.4 + 0.3, 4.5, 4, 6, 'sawtooth', v * 0.12);
      }
      chordT += 12;
    }
    while (noteT < now + 0.5) {
      // now and then a slow little run of bells, otherwise a lone note or quiet
      if (arp > 0) {
        arp--; melN = Math.max(0, Math.min(SCALE.length - 1, melN + (Math.random() < 0.7 ? 1 : -1)));
        bell(musicBus, mtof(SCALE[melN]), noteT, 0.03);
      } else if (Math.random() < 0.22) {
        melN = Math.max(0, Math.min(SCALE.length - 1, melN + Math.floor(Math.random() * 5) - 2));
        bell(musicBus, mtof(SCALE[melN]), noteT + Math.random() * 0.05, 0.035);
        if (Math.random() < 0.12) { arp = 3; melN = Math.max(0, melN - 3); }
      }
      noteT += arp > 0 ? 0.42 : 0.9;
    }
  }

  // ---- sound effects ----
  const lastSfx = {};
  function ready(key, gap) { const now = performance.now(); if (now - (lastSfx[key] || 0) < gap) return false; lastSfx[key] = now; return true; }
  function tone(f, dur, type, vol, delay, slide) { voice(sfxBus, f, ac.currentTime + (delay || 0), 0.01, dur * 0.3, dur, type, vol, slide); }
  function noise(t, dur, freq, vol, sweep) {
    const src = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuf; flt.type = 'lowpass'; flt.frequency.setValueAtTime(freq, t);
    if (sweep) flt.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(sfxBus); src.start(t); src.stop(t + dur + 0.05);
  }
  const SFX = {
    tap: () => tone(880, 0.12, 'sine', 0.05),
    tool: () => { tone(660, 0.1, 'sine', 0.05); tone(990, 0.14, 'sine', 0.04, 0.05); },
    place: () => { tone(392, 0.3, 'sine', 0.08, 0, 523); tone(784, 0.4, 'sine', 0.04, 0.08); },
    star: () => { tone(196, 1.2, 'sine', 0.1, 0, 294); tone(392, 1.4, 'triangle', 0.04, 0.1); noise(ac.currentTime, 0.8, 2000, 0.05, 200); },
    fling: () => { noise(ac.currentTime, 0.35, 900, 0.07, 4000); tone(300, 0.3, 'sine', 0.05, 0, 700); },
    boom: (o) => { const s = Math.min(1, (o && o.size) || 0.5); noise(ac.currentTime, 0.6 + s, 1400, 0.16 + s * 0.12, 60); tone(90, 0.8, 'sine', 0.14 + s * 0.1, 0, 40); },
    gulp: () => { tone(220, 0.5, 'sine', 0.1, 0, 70); noise(ac.currentTime, 0.5, 600, 0.05, 80); },
    escape: () => { tone(523, 0.6, 'sine', 0.06, 0, 1568); tone(784, 0.6, 'sine', 0.04, 0.1, 2093); },
    lap: () => { [76, 81, 85].forEach((m, k) => bell(sfxBus, mtof(m), ac.currentTime + k * 0.12, 0.05)); },
    learn: () => { [69, 73, 76, 81].forEach((m, k) => bell(sfxBus, mtof(m), ac.currentTime + k * 0.1, 0.05)); },
    win: () => { [69, 73, 76, 81, 85, 88].forEach((m, k) => bell(sfxBus, mtof(m), ac.currentTime + k * 0.11, 0.06)); },
    squish: () => tone(160 + Math.random() * 60, 0.18, 'sine', 0.05, 0, 320),
    dig: () => noise(ac.currentTime, 0.12, 700, 0.05, 300),
    boing: () => tone(260, 0.35, 'sine', 0.08, 0, 520),
    poof: () => noise(ac.currentTime, 0.4, 3000, 0.08, 300),
    zoom: () => { tone(330, 0.6, 'sine', 0.05, 0, 990); noise(ac.currentTime, 0.6, 400, 0.03, 3000); },
  };
  const GAPS = { squish: 90, dig: 90, boom: 60, tap: 50 };
  function sfx(name, opts) { if (!ac || ac.state !== 'running' || !SFX[name]) return; if (!ready(name, GAPS[name] || 40)) return; SFX[name](opts); }

  function toggleMusic(on) {
    musicOn = on == null ? !musicOn : !!on;
    try { localStorage.setItem('jellyGalaxy.music', musicOn ? 'on' : 'off'); } catch (e) { /* storage can be off */ }
    if (ac) musicBus.gain.setTargetAtTime(musicOn ? 1 : 0, ac.currentTime, 0.4);
    listeners.forEach((f) => f(musicOn));
  }
  global.GalaxyAudio = { unlock, tick, sfx, toggleMusic, get musicOn() { return musicOn; }, onChange: (f) => listeners.push(f) };
})(window);
