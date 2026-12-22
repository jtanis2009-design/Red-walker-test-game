/* Skinwalker Paradise — synthesized sound. No audio files: everything is
   built from oscillators and noise with the Web Audio API. */
(function (root) {
  'use strict';
  let ctx = null, master = null, droneNodes = null, noiseBuf = null, heart = null;
  let enabled = true;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain();
    master.gain.value = enabled ? 0.9 : 0;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  function now() { return ctx.currentTime; }
  function env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function noise(dur, { type = 'bandpass', freq = 1200, q = 0.7, vol = 0.2, sweepTo = null, attack = 0.01 } = {}) {
    if (!ctx) return;
    const t = now();
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain(); env(g, t, attack, vol, dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.05);
  }
  function tone(freq, dur, { type = 'sine', vol = 0.15, attack = 0.01, slideTo = null, delay = 0 } = {}) {
    if (!ctx) return;
    const t = now() + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain(); env(g, t, attack, vol, dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }

  const SFX = {
    init,
    setEnabled(on) {
      enabled = on;
      if (master) master.gain.setTargetAtTime(on ? 0.9 : 0, now(), 0.05);
    },
    get enabled() { return enabled; },
    drone(on) {
      if (!ctx) return;
      if (on && !droneNodes) {
        const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.05, now(), 1.5);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
        const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
        const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55.7;
        const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = 82.4;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
        const lg = ctx.createGain(); lg.gain.value = 140; lfo.connect(lg); lg.connect(lp.frequency);
        [o1, o2, o3].forEach((o) => o.connect(lp)); lp.connect(g); g.connect(master);
        [o1, o2, o3, lfo].forEach((o) => o.start());
        // TV hum
        const hum = ctx.createOscillator(); hum.type = 'square'; hum.frequency.value = 60;
        const hg = ctx.createGain(); hg.gain.value = 0.006; const hf = ctx.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 2000;
        hum.connect(hf); hf.connect(hg); hg.connect(master); hum.start();
        droneNodes = { g, nodes: [o1, o2, o3, lfo, hum], hg };
      } else if (!on && droneNodes) {
        const d = droneNodes; droneNodes = null;
        d.g.gain.setTargetAtTime(0, now(), 0.4); d.hg.gain.setTargetAtTime(0, now(), 0.2);
        setTimeout(() => d.nodes.forEach((n) => { try { n.stop(); } catch (e) { /* already stopped */ } }), 1500);
      }
    },
    blip() { tone(880, 0.05, { type: 'square', vol: 0.025 }); },
    tick() { noise(0.03, { type: 'highpass', freq: 3000, vol: 0.05 }); },
    you() { tone(440, 0.08, { type: 'triangle', vol: 0.05 }); },
    static(dur = 0.8, vol = 0.25) { noise(dur, { type: 'bandpass', freq: 2500, q: 0.3, vol }); },
    lightsOut() {
      noise(0.5, { type: 'lowpass', freq: 4000, sweepTo: 80, vol: 0.4 });
      tone(110, 1.4, { type: 'sawtooth', vol: 0.12, slideTo: 30 });
    },
    lightsOn() {
      noise(0.25, { type: 'highpass', freq: 1500, vol: 0.2 });
      tone(60, 0.4, { type: 'square', vol: 0.04 });
    },
    sting() {
      [233, 247, 349, 370].forEach((f, i) => tone(f, 2.2, { type: 'sawtooth', vol: 0.05, attack: 0.02, delay: i * 0.01 }));
      noise(1.2, { type: 'bandpass', freq: 600, sweepTo: 3000, vol: 0.18 });
    },
    human() { tone(196, 1.2, { type: 'sine', vol: 0.12 }); tone(147, 1.4, { type: 'sine', vol: 0.08, delay: 0.15 }); },
    scream() {
      tone(900, 0.8, { type: 'sawtooth', vol: 0.06, slideTo: 300 });
      noise(0.9, { type: 'bandpass', freq: 1800, q: 4, vol: 0.18, sweepTo: 500 });
    },
    vote() { tone(330, 0.12, { type: 'triangle', vol: 0.06 }); },
    heartbeat(on) {
      if (!ctx) return;
      if (on && !heart) {
        const beat = () => { tone(55, 0.18, { type: 'sine', vol: 0.4 }); tone(50, 0.2, { type: 'sine', vol: 0.3, delay: 0.22 }); };
        beat(); heart = setInterval(beat, 1050);
      } else if (!on && heart) { clearInterval(heart); heart = null; }
    },
    whoosh() { noise(0.25, { type: 'bandpass', freq: 600, sweepTo: 2400, q: 1.5, vol: 0.12 }); },
    clang() { tone(520, 0.3, { type: 'square', vol: 0.05 }); tone(780, 0.25, { type: 'triangle', vol: 0.04 }); },
    hit() { noise(0.12, { type: 'lowpass', freq: 900, vol: 0.35 }); tone(120, 0.15, { type: 'square', vol: 0.06, slideTo: 60 }); },
    hurt() { noise(0.2, { type: 'bandpass', freq: 400, vol: 0.35 }); tone(200, 0.3, { type: 'sawtooth', vol: 0.06, slideTo: 80 }); },
    curse(on) { if (on) tone(70, 0.5, { type: 'sawtooth', vol: 0.08, slideTo: 140 }); },
  };
  root.SFX = SFX;
})(window);
