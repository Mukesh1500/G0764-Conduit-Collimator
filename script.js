(() => {
  "use strict";

  const CANVAS_W = 1160;
  const CANVAS_H = 640;
  const BORDER = 24;
  const STORAGE_KEY = "g0764_conduit_collimator_progress_v1";

  // =========================================================================
  // Audio Engine (Procedural Web Audio SFX with On/Off Toggle)
  // =========================================================================
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.lastTick = 0;
    }

    ensure() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
    }

    tone(freq, endFreq, type, dur, vol) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    beamActivate(on) {
      if (on) this.tone(260, 620, "triangle", 0.16, 0.11);
      else this.tone(420, 180, "sine", 0.12, 0.08);
    }

    alignmentSuccess() {
      this.tone(523.25, 659.25, "triangle", 0.14, 0.12);
      setTimeout(() => this.tone(783.99, 1046.5, "triangle", 0.2, 0.12), 80);
    }

    alignmentTick(p) {
      const now = performance.now();
      if (now - this.lastTick < 160) return;
      this.lastTick = now;
      this.tone(400 + p * 420, 440 + p * 420, "sine", 0.06, 0.04);
    }

    electricalSurge() {
      this.tone(140, 95, "sawtooth", 0.14, 0.05);
    }

    tokenCollect() {
      this.tone(660, 990, "sine", 0.14, 0.11);
    }

    damage() {
      this.tone(180, 55, "sawtooth", 0.28, 0.16);
      this.tone(860, 140, "square", 0.16, 0.08);
    }

    levelComplete() {
      [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
        setTimeout(() => this.tone(n, n, "triangle", 0.24, 0.13), i * 95);
      });
    }

    victoryFanfare() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((n, i) => {
        setTimeout(() => this.tone(n, n, "triangle", 0.3, 0.14), i * 100);
      });
    }

    gameOver() {
      this.tone(290, 100, "sawtooth", 0.36, 0.14);
      setTimeout(() => this.tone(190, 65, "sawtooth", 0.44, 0.14), 150);
    }
  }


})();
