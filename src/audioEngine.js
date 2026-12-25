/**
 * Layered Procedural Web Audio Impact & Scrapyard Foley Engine.
 * Synthesizes bone-rattling sub-bass weight, transient steel cracks,
 * modal metallic resonance that dynamically tightens & pitches up as
 * hollow scrap crushes flat against the steel anvil, sheet-metal crumple
 * crackles, scattered debris clinks, swing whoosh, and conveyor rumble.
 */

const MODAL_PROFILES = {
  hollowDrum: {
    baseFreq: 138,
    ratios: [1.0, 1.58, 2.13, 2.74, 3.62, 4.91, 6.45],
    amps: [1.0, 0.72, 0.56, 0.42, 0.32, 0.22, 0.14],
    decay: 0.46,
    crunchCount: 4,
  },
  sheetBox: {
    baseFreq: 192,
    ratios: [1.0, 1.43, 2.27, 3.11, 4.18, 5.55, 7.2],
    amps: [0.85, 0.78, 0.62, 0.48, 0.35, 0.24, 0.16],
    decay: 0.34,
    crunchCount: 5,
  },
  appliance: {
    baseFreq: 168,
    ratios: [1.0, 1.66, 2.38, 3.41, 4.72, 6.18],
    amps: [0.8, 0.68, 0.54, 0.44, 0.3, 0.2],
    decay: 0.3,
    crunchCount: 6,
  },
  heavySteel: {
    baseFreq: 245,
    ratios: [1.0, 1.92, 2.81, 4.07, 5.63, 7.42, 9.15],
    amps: [0.75, 0.9, 0.72, 0.55, 0.42, 0.3, 0.18],
    decay: 0.58,
    crunchCount: 3,
  },
  plasticHollow: {
    baseFreq: 112,
    ratios: [1.0, 1.48, 2.05, 2.86, 3.9],
    amps: [1.0, 0.62, 0.44, 0.28, 0.15],
    decay: 0.22,
    crunchCount: 6,
  },
  woodCrate: {
    baseFreq: 126,
    ratios: [1.0, 1.72, 2.48, 3.35, 4.6],
    amps: [0.95, 0.68, 0.48, 0.3, 0.16],
    decay: 0.19,
    crunchCount: 7,
  },
};

export class ScrapyardAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.saturationCurve = null;
    this.muted = false;
    this.ambientGain = null;
    this.conveyorGain = null;
    this.chargeOsc = null;
    this.chargeGain = null;
    this.unlocked = false;
    this._silentAudioEl = null;
  }

  _primeMobileAudioChannel() {
    // 1. iOS 17+ Safari AudioSession API: allows sound even when iPhone physical mute switch is ON!
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch {
      // ignore unsupported browsers
    }

    // 2. Tiny inline silent WAV played via <audio> unlocks the iOS media playback channel
    //    (fixes the classic iPhone Safari silent-WebAudio bug even on older iOS versions!)
    try {
      if (!this._silentAudioEl) {
        const el = document.createElement('audio');
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        el.loop = true;
        el.volume = 0.01;
        // Spec-compliant 8kHz 8-bit mono PCM silent WAV (0x80 = zero DC offset)
        el.src = 'data:audio/wav;base64,UklGRmQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YUAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';
        this._silentAudioEl = el;
      }
      if (this._silentAudioEl.paused) {
        const p = this._silentAudioEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  unlock() {
    this._primeMobileAudioChannel();

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master bus with punchy limiter/compressor so stacked heavy impacts hit hard without clipping
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -9;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.002;
      this.compressor.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1.0;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this._createSharedBuffers();
      this._startAmbientWorkshop();
      this._setupConveyorLoop();
    }

    if (this.ctx) {
      if (this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
      // Synchronously trigger a 1-sample silent buffer inside the touch/click gesture to wake iOS WebKit audio hardware
      if (!this.unlocked) {
        try {
          const empty = this.ctx.createBuffer(1, 1, 22050);
          const src = this.ctx.createBufferSource();
          src.buffer = empty;
          src.connect(this.ctx.destination);
          src.start(0);
        } catch {
          // ignore
        }
      }
    }
    this.unlocked = true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1.0, this.ctx.currentTime, 0.03);
    }
    if (this._silentAudioEl) {
      if (muted) this._silentAudioEl.pause();
      else this._silentAudioEl.play().catch(() => {});
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _createSharedBuffers() {
    // 2 seconds of white noise for cracks, air whoosh, crumple, and conveyor rumble
    const len = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Warm asymmetric iron saturation curve
    const samples = 512;
    this.saturationCurve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      this.saturationCurve[i] = Math.tanh(x * 3.4);
    }
  }

  _startAmbientWorkshop() {
    const ctx = this.ctx;
    // Low subtle scrapyard ventilation hum
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 140;

    const hum = ctx.createOscillator();
    hum.type = 'triangle';
    hum.frequency.value = 54;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.018;

    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0.055;

    src.connect(filter);
    filter.connect(this.ambientGain);
    hum.connect(humGain);
    humGain.connect(this.ambientGain);
    this.ambientGain.connect(this.compressor);

    src.start();
    hum.start();
  }

  _setupConveyorLoop() {
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 110;
    bp.Q.value = 1.6;

    const motor = ctx.createOscillator();
    motor.type = 'sawtooth';
    motor.frequency.value = 64;
    const motorLp = ctx.createBiquadFilter();
    motorLp.type = 'lowpass';
    motorLp.frequency.value = 160;
    const motorGain = ctx.createGain();
    motorGain.gain.value = 0.14;

    this.conveyorGain = ctx.createGain();
    this.conveyorGain.gain.value = 0.0001;

    noise.connect(bp);
    bp.connect(this.conveyorGain);
    motor.connect(motorLp);
    motorLp.connect(motorGain);
    motorGain.connect(this.conveyorGain);
    this.conveyorGain.connect(this.compressor);

    noise.start();
    motor.start();
  }

  setConveyorActive(active) {
    if (!this.ctx || !this.conveyorGain) return;
    const now = this.ctx.currentTime;
    this.conveyorGain.gain.setTargetAtTime(active ? 0.22 : 0.0001, now, active ? 0.06 : 0.12);
  }

  updateChargeTension(chargeLevel) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (chargeLevel > 0.05) {
      if (!this.chargeOsc) {
        this.chargeOsc = this.ctx.createOscillator();
        this.chargeOsc.type = 'triangle';
        this.chargeGain = this.ctx.createGain();
        this.chargeGain.gain.value = 0.0001;
        this.chargeOsc.connect(this.chargeGain);
        this.chargeGain.connect(this.compressor);
        this.chargeOsc.start();
      }
      this.chargeOsc.frequency.setTargetAtTime(62 + chargeLevel * 58, now, 0.03);
      this.chargeGain.gain.setTargetAtTime(chargeLevel * 0.075, now, 0.04);
    } else if (this.chargeGain) {
      this.chargeGain.gain.setTargetAtTime(0.0001, now, 0.03);
    }
  }

  playSwingWhoosh(power = 1.0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.8;
    const startF = 180 + power * 60;
    const peakF = 440 + power * 240;
    bp.frequency.setValueAtTime(startF, now);
    bp.frequency.exponentialRampToValueAtTime(peakF, now + 0.065);
    bp.frequency.exponentialRampToValueAtTime(140, now + 0.15);

    const gain = ctx.createGain();
    const vol = Math.min(0.45, 0.18 + power * 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.compressor);

    src.start(now, Math.random() * 1.2, 0.18);
  }

  playImpact({ power = 1.0, soundProfile = 'hollowDrum', crushRatio = 0, isFinal = false, hasGlass = false, hitAnvilOnly = false } = {}) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const p = Math.min(2.3, Math.max(0.75, power));
    const intensity = Math.min(1.35, 0.72 + (p - 1.0) * 0.45 + (isFinal ? 0.25 : 0));

    // 1. SUB-BASS PHYSICAL CHEST THUMP (gives real 12lb sledgehammer weight!)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    const subStart = hitAnvilOnly ? 145 : 108 + crushRatio * 24;
    const subEnd = hitAnvilOnly ? 48 : 34 + crushRatio * 10;
    subOsc.frequency.setValueAtTime(subStart, now);
    subOsc.frequency.exponentialRampToValueAtTime(subEnd, now + 0.13);

    const subShaper = ctx.createWaveShaper();
    subShaper.curve = this.saturationCurve;
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.88 * intensity, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (isFinal ? 0.26 : 0.18));

    subOsc.connect(subShaper);
    subShaper.connect(subGain);
    subGain.connect(this.compressor);
    subOsc.start(now);
    subOsc.stop(now + 0.28);

    // 2. RAZOR-SHARP STEEL-ON-STEEL TRANSIENT CRACK (first 18ms)
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = this.noiseBuffer;
    const crackHp = ctx.createBiquadFilter();
    crackHp.type = 'bandpass';
    crackHp.frequency.value = hitAnvilOnly ? 2900 : 1850 + crushRatio * 1200 + Math.random() * 450;
    crackHp.Q.value = 0.9;

    const crackShaper = ctx.createWaveShaper();
    crackShaper.curve = this.saturationCurve;

    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.95 * intensity, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    crackSrc.connect(crackHp);
    crackHp.connect(crackShaper);
    crackShaper.connect(crackGain);
    crackGain.connect(this.compressor);
    crackSrc.start(now, Math.random() * 1.4, 0.04);

    // 3. MODAL METALLIC RESONANCE (pitches higher & gets denser as air cavity crushes flat!)
    const prof = hitAnvilOnly ? MODAL_PROFILES.heavySteel : (MODAL_PROFILES[soundProfile] || MODAL_PROFILES.hollowDrum);
    // As crushRatio increases 0 -> 1, hollow cavity collapses: pitch rises ~1.48x and decay tightens,
    // while hard steel-anvil contact overtone grows stronger!
    const pitchShift = (0.93 + Math.random() * 0.14) * (1.0 + crushRatio * 0.46);
    const decayScale = (1.0 - crushRatio * 0.42) * (isFinal ? 1.25 : 1.0);

    for (let i = 0; i < prof.ratios.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      const freq = prof.baseFreq * prof.ratios[i] * pitchShift;
      if (freq > 9500) continue;

      // Slight downward pitch bend on impact mimics metal yielding/denting!
      osc.frequency.setValueAtTime(freq * (1.0 + 0.035 * intensity), now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.045);

      const g = ctx.createGain();
      const modeDecay = Math.max(0.06, prof.decay * decayScale / (1 + i * 0.36));
      const amp = prof.amps[i] * 0.155 * intensity;
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + modeDecay);

      osc.connect(g);
      g.connect(this.compressor);
      osc.start(now);
      osc.stop(now + modeDecay + 0.02);
    }

    // 4. ANVIL STEEL RING (grows louder as scrap flattens closer to the solid steel table, or on final hit!)
    const anvilFactor = hitAnvilOnly ? 1.0 : (isFinal ? 0.95 : 0.18 + crushRatio * 0.62);
    const anvilFreqs = [612, 1345, 2290, 3580];
    for (let i = 0; i < anvilFreqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = anvilFreqs[i] * (0.985 + Math.random() * 0.03);
      const g = ctx.createGain();
      const dec = (isFinal || hitAnvilOnly ? 0.55 : 0.28) / (1 + i * 0.45);
      g.gain.setValueAtTime(0.11 * anvilFactor * intensity / (1 + i * 0.35), now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + dec);
      osc.connect(g);
      g.connect(this.compressor);
      osc.start(now);
      osc.stop(now + dec + 0.02);
    }

    if (hitAnvilOnly) return;

    // 5. SHEET-METAL BUCKLING & CRUMPLE CRACKLES (staggered 14ms-105ms post-impact!)
    const crunches = prof.crunchCount + (isFinal ? 3 : 0);
    for (let c = 0; c < crunches; c++) {
      const tOffset = 0.012 + c * 0.017 + Math.random() * 0.018;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900 + Math.random() * 2400;
      bp.Q.value = 3.2 + Math.random() * 3.0;

      const g = ctx.createGain();
      const vol = (0.28 - c * 0.03) * intensity;
      g.gain.setValueAtTime(0.0001, now + tOffset);
      g.gain.linearRampToValueAtTime(Math.max(0.05, vol), now + tOffset + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0008, now + tOffset + 0.045 + Math.random() * 0.03);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.compressor);
      src.start(now + tOffset, Math.random() * 1.4, 0.09);
    }

    // 6. OPTIONAL APPLIANCE GLASS/PLASTIC CRUNCH (TV / microwave / boombox on early hits)
    if (hasGlass && crushRatio < 0.65) {
      for (let k = 0; k < 4; k++) {
        const dt = 0.008 + Math.random() * 0.055;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 3200 + Math.random() * 3400;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.065 * intensity, now + dt);
        g.gain.exponentialRampToValueAtTime(0.0005, now + dt + 0.038);
        osc.connect(g);
        g.connect(this.compressor);
        osc.start(now + dt);
        osc.stop(now + dt + 0.045);
      }
    }

    // 7. DELAYED BOUNCING RUST CHUNKS / BOLTS CLATTERING ON STEEL TABLE
    const clinks = Math.min(6, Math.round(2 + p * 1.8));
    for (let k = 0; k < clinks; k++) {
      const dt = 0.14 + Math.random() * 0.32;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 2200 + Math.random() * 3600;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.032 * intensity, now + dt);
      g.gain.exponentialRampToValueAtTime(0.0004, now + dt + 0.025 + Math.random() * 0.025);
      osc.connect(g);
      g.connect(this.compressor);
      osc.start(now + dt);
      osc.stop(now + dt + 0.06);
    }
  }

  playFinishBell() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.08;

    // Raw mechanical workshop relay CLACK + heavy steel stamp latch (grounded scrapyard foley)
    const clack = ctx.createBufferSource();
    clack.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1350;
    bp.Q.value = 2.4;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.32, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    clack.connect(bp);
    bp.connect(cg);
    cg.connect(this.compressor);
    clack.start(now, Math.random() * 1.2, 0.04);

    // Low mechanical steel latch thump right behind the clack
    const latch = ctx.createOscillator();
    latch.type = 'triangle';
    latch.frequency.setValueAtTime(165, now);
    latch.frequency.exponentialRampToValueAtTime(58, now + 0.075);
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0.24, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    latch.connect(lg);
    lg.connect(this.compressor);
    latch.start(now);
    latch.stop(now + 0.09);
  }

  playPneumaticHiss() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    src.connect(hp);
    hp.connect(g);
    g.connect(this.compressor);
    src.start(now, Math.random() * 1.1, 0.36);
  }

  playScrapLand(soundProfile = 'hollowDrum') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const prof = MODAL_PROFILES[soundProfile] || MODAL_PROFILES.hollowDrum;

    // Heavy metallic thud as fresh scrap settles on the anvil
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.16);

    // Subtle hollow rattle
    for (let i = 0; i < 3; i++) {
      const m = ctx.createOscillator();
      m.type = 'sine';
      m.frequency.value = prof.baseFreq * prof.ratios[i] * 0.96;
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(0.045, now);
      mg.gain.exponentialRampToValueAtTime(0.0005, now + 0.16);
      m.connect(mg);
      mg.connect(this.compressor);
      m.start(now);
      m.stop(now + 0.18);
    }
  }

  playHopperClatter() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const dt = i * 0.08 + Math.random() * 0.04;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 180 + Math.random() * 480;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11 / (1 + i * 0.5), now + dt);
      g.gain.exponentialRampToValueAtTime(0.0005, now + dt + 0.14);
      osc.connect(g);
      g.connect(this.compressor);
      osc.start(now + dt);
      osc.stop(now + dt + 0.16);
    }
  }

  playMissileExplosion() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Blinding shockwave crack
    const crack = ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.saturationCurve;
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(1.3, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    crack.connect(shaper);
    shaper.connect(crackGain);
    crackGain.connect(this.compressor);
    crack.start(now, 0, 0.26);

    // 2. Massive seismic sub-bass concussion boom
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.85);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(1.25, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    sub.connect(shaper);
    sub.connect(subGain);
    subGain.connect(this.compressor);
    sub.start(now);
    sub.stop(now + 1.2);

    // 3. Long fiery roar & collapsing scrapyard rumble
    const roar = ctx.createBufferSource();
    roar.buffer = this.noiseBuffer;
    roar.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(920, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 1.9);
    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.95, now);
    roarGain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
    roar.connect(lp);
    lp.connect(roarGain);
    roarGain.connect(this.compressor);
    roar.start(now);
    roar.stop(now + 2.15);

    // 4. Realistic post-blast tinnitus ear-ringing (can be stopped on restart)
    this.stopTinnitus();
    const ring = ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.value = 3750;
    const ringGain = ctx.createGain();
    ringGain.gain.setValueAtTime(0.0001, now + 0.12);
    ringGain.gain.linearRampToValueAtTime(0.065, now + 0.28);
    ringGain.gain.exponentialRampToValueAtTime(0.0005, now + 3.8);
    ring.connect(ringGain);
    ringGain.connect(this.compressor);
    ring.start(now + 0.12);
    ring.stop(now + 3.9);
    this._tinnitusOsc = ring;
    this._tinnitusGain = ringGain;
  }

  stopTinnitus() {
    if (this._tinnitusGain && this.ctx) {
      try {
        this._tinnitusGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this._tinnitusGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
      } catch {
        // ignore
      }
    }
    this._tinnitusOsc = null;
    this._tinnitusGain = null;
  }
}
