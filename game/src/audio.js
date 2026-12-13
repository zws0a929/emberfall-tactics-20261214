// WebAudio bleeps, synthesised on the fly — no audio files, no network.
// The context is only created after the first user gesture, and M mutes.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  // Call from any click/key handler; safe to call repeatedly.
  unlock() {
    if (this.ctx || typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, dur = 0.12, type = 'sine', gain = 0.08, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur = 0.15, gain = 0.06, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    src.connect(filter).connect(amp).connect(this.ctx.destination);
    src.start(t0);
  }

  select() { this.tone(660, 0.07, 'triangle', 0.05); }
  cursor() { this.tone(440, 0.04, 'triangle', 0.025); }
  cancel() { this.tone(300, 0.08, 'triangle', 0.04, 220); }
  moveStep() { this.noise(0.05, 0.02); }
  confirm() { this.tone(523, 0.09, 'triangle', 0.06); this.tone(784, 0.12, 'triangle', 0.06, null, 0.07); }
  swing() { this.noise(0.12, 0.05); this.tone(900, 0.1, 'sawtooth', 0.02, 300); }
  hit() { this.noise(0.18, 0.1); this.tone(140, 0.18, 'square', 0.06, 70); }
  crit() { this.hit(); this.tone(1180, 0.22, 'square', 0.05, 1560, 0.03); }
  miss() { this.tone(700, 0.14, 'sine', 0.04, 1100); }
  heal() { this.tone(587, 0.16, 'sine', 0.06); this.tone(880, 0.22, 'sine', 0.06, null, 0.1); }
  death() { this.tone(220, 0.4, 'triangle', 0.08, 55); this.noise(0.3, 0.05); }
  phase() { this.tone(392, 0.14, 'triangle', 0.07); this.tone(392, 0.14, 'triangle', 0.07, null, 0.16); }
  horn() { this.tone(196, 0.35, 'sawtooth', 0.05); this.tone(294, 0.4, 'sawtooth', 0.05, null, 0.12); }
  victory() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.08, null, i * 0.14));
    this.tone(1319, 0.5, 'triangle', 0.07, null, 0.58);
  }
  defeat() {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.32, 'triangle', 0.08, null, i * 0.18));
  }
}
