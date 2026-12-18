/* ==========================================================================
   RED ASS — Retro Arcade Sound Engine (Web Audio API)
   Zero external dependencies, pure 16-bit / arcade synth SFX
   ========================================================================== */

(function () {
  class RetroAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.noiseBuffer = null;
    }

    ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const sampleRate = this.ctx.sampleRate;
        const length = sampleRate * 1.5;
        const buffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buffer;
      }
      return this.ctx;
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
    }

    tone(freq, duration, type = 'square', gainVal = 0.12, delay = 0, slideTo = null) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    noise(duration, filterFreq = 1200, filterType = 'bandpass', gainVal = 0.14, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;
      const now = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFreq, now);
      filter.Q.setValueAtTime(1.2, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + duration + 0.02);
    }

    uiClick() {
      this.tone(660, 0.055, 'square', 0.08);
      this.tone(880, 0.055, 'square', 0.06, 0.03);
    }

    whistle() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(2750, now);
      osc.frequency.linearRampToValueAtTime(2950, now + 0.08);
      osc.frequency.linearRampToValueAtTime(2700, now + 0.32);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(34, now);
      lfoGain.gain.setValueAtTime(120, now);

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
      gain.gain.setValueAtTime(0.11, now + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.37);
      lfo.stop(now + 0.37);
    }

    lock(zone) {
      if (zone === 'green') {
        this.tone(587.33, 0.08, 'square', 0.11, 0);
        this.tone(880, 0.14, 'square', 0.12, 0.06);
      } else if (zone === 'yellow') {
        this.tone(440, 0.08, 'square', 0.09, 0);
        this.tone(554.37, 0.09, 'square', 0.09, 0.05);
      } else {
        this.tone(185, 0.14, 'sawtooth', 0.11, 0, 115);
      }
    }

    kick(power = 1) {
      const p = Math.max(0.6, Math.min(1.5, power));
      this.tone(160 * p, 0.13, 'triangle', 0.24, 0, 42);
      this.noise(0.08, 900 * p, 'lowpass', 0.15);
      if (p > 1.15) {
        this.tone(320, 0.09, 'square', 0.08, 0.01, 140);
      }
    }

    header() {
      this.tone(130, 0.11, 'sine', 0.2, 0, 55);
      this.noise(0.06, 500, 'lowpass', 0.12);
    }

    dive() {
      this.noise(0.16, 700, 'bandpass', 0.12);
      this.tone(240, 0.12, 'triangle', 0.08, 0, 120);
    }

    postClang() {
      this.tone(520, 0.28, 'triangle', 0.18, 0, 480);
      this.tone(790, 0.22, 'square', 0.1, 0, 740);
      this.noise(0.09, 2600, 'highpass', 0.12);
    }

    save() {
      this.tone(180, 0.08, 'triangle', 0.18, 0, 90);
      this.noise(0.1, 1800, 'bandpass', 0.14);
      this.tone(523.25, 0.08, 'square', 0.09, 0.08);
      this.tone(659.25, 0.12, 'square', 0.09, 0.15);
    }

    goal() {
      // Crowd roar + retro stadium fanfare
      this.noise(0.95, 950, 'bandpass', 0.18, 0.02);
      this.noise(0.85, 1900, 'bandpass', 0.09, 0.08);
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this.tone(n, 0.16, 'square', 0.1, idx * 0.08);
      });
    }

    miss() {
      // Crowd groan + descending arcade notes
      this.noise(0.45, 420, 'bandpass', 0.12, 0.02);
      this.tone(330, 0.14, 'sawtooth', 0.09, 0.04, 277);
      this.tone(261.63, 0.22, 'sawtooth', 0.09, 0.18, 196);
    }

    swap() {
      this.tone(392, 0.07, 'square', 0.09, 0);
      this.tone(523.25, 0.07, 'square', 0.09, 0.07);
      this.tone(392, 0.07, 'square', 0.09, 0.14);
      this.tone(659.25, 0.14, 'square', 0.1, 0.21);
    }

    lifeLost() {
      this.tone(311.13, 0.12, 'sawtooth', 0.1, 0);
      this.tone(277.18, 0.12, 'sawtooth', 0.1, 0.12);
      this.tone(233.08, 0.24, 'sawtooth', 0.11, 0.24, 165);
    }

    victory() {
      const melody = [
        [523.25, 0.11, 0],
        [659.25, 0.11, 0.11],
        [783.99, 0.11, 0.22],
        [1046.5, 0.22, 0.33],
        [783.99, 0.11, 0.56],
        [1046.5, 0.38, 0.68],
      ];
      melody.forEach(([f, d, t]) => this.tone(f, d, 'square', 0.11, t));
      this.noise(0.9, 1100, 'bandpass', 0.14, 0.3);
    }

    gameOver() {
      const melody = [
        [392.0, 0.16, 0],
        [369.99, 0.16, 0.17],
        [349.23, 0.16, 0.34],
        [311.13, 0.42, 0.51],
      ];
      melody.forEach(([f, d, t]) => this.tone(f, d, 'sawtooth', 0.1, t));
    }

    forfeitIntro() {
      // Dramatic arcade showdown sting ("FINISH HIM / RED ASS TIME!")
      const notes = [
        [220, 0.12, 0],
        [261.63, 0.12, 0.11],
        [329.63, 0.12, 0.22],
        [440, 0.28, 0.33],
      ];
      notes.forEach(([f, d, t]) => this.tone(f, d, 'sawtooth', 0.12, t));
      this.tone(110, 0.45, 'triangle', 0.16, 0.33);
    }

    forfeitSmack(bullseye = true) {
      // Comic slap + bass punch + cartoon boing + crowd eruption!
      this.noise(0.09, 2200, 'highpass', 0.24, 0);
      this.tone(180, 0.14, 'triangle', 0.28, 0, 50);
      if (bullseye) {
        // Springy retro boing
        this.tone(240, 0.16, 'sine', 0.16, 0.08, 620);
        this.tone(620, 0.22, 'sine', 0.14, 0.22, 310);
        // Crowd cheer & arcade fanfare
        this.noise(1.1, 1050, 'bandpass', 0.19, 0.06);
        this.tone(523.25, 0.14, 'square', 0.1, 0.16);
        this.tone(659.25, 0.14, 'square', 0.1, 0.26);
        this.tone(783.99, 0.18, 'square', 0.11, 0.36);
        this.tone(1046.5, 0.32, 'square', 0.12, 0.48);
      } else {
        // Glancing thwack
        this.tone(290, 0.14, 'square', 0.11, 0.06, 180);
        this.noise(0.55, 850, 'bandpass', 0.13, 0.06);
      }
    }
  }

  window.RedAssAudio = new RetroAudio();
})();
