/**
 * Procedural Web Audio API sound engine for LAUNDRY RUSH: LOST PHONE.
 * Zero external audio file dependencies; unlocks cleanly on first user gesture.
 */

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.lastRustleAt = 0;
    this.lastBounceAt = 0;
    this.blowerNodes = null;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.65;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this._createNoiseBuffer(1.5);
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.65, this.ctx.currentTime, 0.03);
    }
    if (this.muted) {
      this.stopHairdryer();
    }
  }

  _createNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.12 * white) / 1.12;
      data[i] = white * 0.65 + last * 0.35;
    }
    return buffer;
  }

  playFabricRustle(intensity = 0.7) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    if (now - this.lastRustleAt < 0.045) return;
    this.lastRustleAt = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.85 + Math.random() * 0.45;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(900 + Math.random() * 900, now);
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    const peak = Math.min(0.32, 0.1 + intensity * 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16 + Math.random() * 0.08);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    const offset = Math.random() * 0.8;
    src.start(now, offset, 0.25);
  }

  playBounce(weight = 0.5) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastBounceAt < 0.06) return;
    this.lastBounceAt = now;

    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    const baseFreq = 110 - weight * 35 + Math.random() * 25;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playCoin() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes = [1046.5, 1318.5, 1567.98];
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + idx * 0.045);
      gain.gain.linearRampToValueAtTime(0.16, now + idx * 0.045 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.22);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.24);
    });
  }

  playSorterTick() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.07);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /**
   * Plays expanding sonar ping + muffled phone vibration buzz panned to phone's 3D X coordinate.
   * @param {number} coverageRatio 0 (fully uncovered) to 1 (deeply buried)
   * @param {number} panX -1 (left) to +1 (right)
   */
  playSonarAndVibration(coverageRatio = 0.7, panX = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const pan = Math.max(-1, Math.min(1, panX));
    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(pan, now);
      panner.connect(this.master);
    }
    const out = panner || this.master;

    // 1. Clean sonar ping
    const ping = this.ctx.createOscillator();
    ping.type = "sine";
    ping.frequency.setValueAtTime(980, now);
    ping.frequency.exponentialRampToValueAtTime(520, now + 0.42);
    const pingGain = this.ctx.createGain();
    pingGain.gain.setValueAtTime(0.001, now);
    pingGain.gain.linearRampToValueAtTime(0.18, now + 0.02);
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    ping.connect(pingGain);
    pingGain.connect(out);
    ping.start(now);
    ping.stop(now + 0.46);

    // 2. Muffled double-buzz vibration from phone's 3D coordinates
    const buzzFilter = this.ctx.createBiquadFilter();
    buzzFilter.type = "lowpass";
    // More buried -> lower cutoff frequency (muffled under fabric)
    buzzFilter.frequency.setValueAtTime(880 - coverageRatio * 560, now);
    buzzFilter.connect(out);

    const pulseStarts = [0.16, 0.44];
    pulseStarts.forEach((offset) => {
      const t0 = now + offset;
      const v1 = this.ctx.createOscillator();
      const v2 = this.ctx.createOscillator();
      v1.type = "sawtooth";
      v2.type = "triangle";
      v1.frequency.setValueAtTime(138, t0);
      v2.frequency.setValueAtTime(207, t0);

      const vGain = this.ctx.createGain();
      const amp = 0.14 + (1 - coverageRatio) * 0.12;
      vGain.gain.setValueAtTime(0.001, t0);
      vGain.gain.linearRampToValueAtTime(amp, t0 + 0.02);
      vGain.gain.setValueAtTime(amp, t0 + 0.16);
      vGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.21);

      v1.connect(vGain);
      v2.connect(vGain);
      vGain.connect(buzzFilter);
      v1.start(t0);
      v2.start(t0);
      v1.stop(t0 + 0.22);
      v2.stop(t0 + 0.22);
    });
  }

  startHairdryer() {
    if (this.muted || this.blowerNodes) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(620, now);
    filter.Q.value = 0.85;

    const hum = this.ctx.createOscillator();
    hum.type = "triangle";
    hum.frequency.setValueAtTime(165, now);

    const humGain = this.ctx.createGain();
    humGain.gain.setValueAtTime(0.05, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.12);

    src.connect(filter);
    filter.connect(gain);
    hum.connect(humGain);
    humGain.connect(gain);
    gain.connect(this.master);

    src.start(now);
    hum.start(now);
    this.blowerNodes = { src, hum, gain };
  }

  stopHairdryer() {
    if (!this.blowerNodes || !this.ctx) return;
    const { src, hum, gain } = this.blowerNodes;
    this.blowerNodes = null;
    const now = this.ctx.currentTime;
    try {
      gain.gain.setTargetAtTime(0.0001, now, 0.05);
      src.stop(now + 0.16);
      hum.stop(now + 0.16);
    } catch {
      // Ignore already-stopped nodes
    }
  }

  playVictoryFanfare() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    chord.forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.75);
    });
  }
}
