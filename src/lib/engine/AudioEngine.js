export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.droneOsc = null;
    this.droneSub = null;
    this.droneGain = null;
    this.whisperGain = null;
    this.whisperFilter = null;
    this.initialized = false;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.65;
    this.master.connect(this.ctx.destination);

    // Continuous low 60Hz-ish fluorescent/bass drone for shadowed corners
    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.0;

    const droneFilter = this.ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 165;

    this.droneOsc = this.ctx.createOscillator();
    this.droneOsc.type = 'sawtooth';
    this.droneOsc.frequency.value = 58;

    this.droneSub = this.ctx.createOscillator();
    this.droneSub.type = 'triangle';
    this.droneSub.frequency.value = 116;

    this.droneOsc.connect(droneFilter);
    this.droneSub.connect(droneFilter);
    droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.master);

    this.droneOsc.start();
    this.droneSub.start();

    // Multivoice formant-filtered noise bed for whispers
    const bufferSize = this.ctx.sampleRate * 3;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      // Modulated breathy noise bursts
      const env = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.0017) * Math.cos(i * 0.0041));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const whisperSrc = this.ctx.createBufferSource();
    whisperSrc.buffer = noiseBuffer;
    whisperSrc.loop = true;

    this.whisperFilter = this.ctx.createBiquadFilter();
    this.whisperFilter.type = 'bandpass';
    this.whisperFilter.frequency.value = 1450;
    this.whisperFilter.Q.value = 3.2;

    const whisperHarmonic = this.ctx.createBiquadFilter();
    whisperHarmonic.type = 'bandpass';
    whisperHarmonic.frequency.value = 2350;
    whisperHarmonic.Q.value = 4.0;

    this.whisperGain = this.ctx.createGain();
    this.whisperGain.gain.value = 0.0;

    whisperSrc.connect(this.whisperFilter);
    whisperSrc.connect(whisperHarmonic);
    this.whisperFilter.connect(this.whisperGain);
    this.whisperHarmonic.connect(this.whisperGain);
    this.whisperGain.connect(this.master);
    whisperSrc.start();

    this.initialized = true;
  }

  // Squelching damp-carpet footstep
  playSquelchStep(intensity = 1.0) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;

    const len = Math.floor(this.ctx.sampleRate * 0.14);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const wetEnvelope = Math.sin(t * Math.PI) * Math.exp(-t * 3.2);
      const bubble = Math.sin(t * 95 * Math.sin(t * 18)) * 0.45;
      ch[i] = ((Math.random() * 2 - 1) * 0.65 + bubble) * wetEnvelope;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520 + Math.random() * 240, now);
    filter.frequency.exponentialRampToValueAtTime(190, now + 0.13);
    filter.Q.value = 4.5;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26 * intensity, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
  }

  setShadowDrone(level) {
    if (!this.ctx || !this.droneGain) return;
    const clamped = Math.max(0, Math.min(1, level));
    const now = this.ctx.currentTime;
    this.droneGain.gain.setTargetAtTime(clamped * 0.34, now, 0.08);
    if (this.droneOsc) {
      this.droneOsc.frequency.setTargetAtTime(52 + clamped * 28, now, 0.08);
    }
    if (this.droneSub) {
      this.droneSub.frequency.setTargetAtTime(104 + clamped * 56, now, 0.08);
    }
  }

  setWhisperLevel(level, intense = false) {
    if (!this.ctx || !this.whisperGain || !this.whisperFilter) return;
    const clamped = Math.max(0, Math.min(1, level));
    const now = this.ctx.currentTime;
    const targetGain = intense ? clamped * 0.42 : clamped * 0.085;
    this.whisperGain.gain.setTargetAtTime(targetGain, now, 0.12);
    this.whisperFilter.frequency.setTargetAtTime(intense ? 1850 : 1200, now, 0.15);
  }

  playClick(freq = 600) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + 0.045);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playChime() {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((note, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t0 = now + idx * 0.09;
      osc.frequency.setValueAtTime(note, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.12, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + 0.48);
    });
  }

  playFaintThud() {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.52);
  }
}
