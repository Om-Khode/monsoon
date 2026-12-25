// All sound is made live: wind, rain, thunder, a drone and notes from Raga Megh, the raga of rain.
const SA = 130.81; // C3
const MEGH = [0, 2, 5, 7, 10, 12, 14, 17, 19]; // Sa Re Ma Pa ni

export class Sound {
  constructor() {
    this.on = true;
    this.ctx = null;
    this.nextPluck = 0;
    this.nextNote = 0;
    this.string = 0;
    this.step = 4;
  }

  start() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 0.8 : 0;
    const squash = ctx.createDynamicsCompressor();
    this.master.connect(squash).connect(ctx.destination);

    const seconds = 4;
    const noise = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = noise;

    const tail = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const t = tail.getChannelData(c);
      for (let i = 0; i < t.length; i++) t[i] = (Math.random() * 2 - 1) * (1 - i / t.length) ** 2.6;
    }
    this.room = ctx.createConvolver();
    this.room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.34;
    this.room.connect(wet).connect(this.master);

    this.wind = this.hiss('lowpass', 320, 0.7);
    this.rainLow = this.hiss('bandpass', 900, 0.5);
    this.rainHigh = this.hiss('highpass', 3800, 0.4);
    this.sea = this.hiss('lowpass', 520, 0.3);
  }

  hiss(type, freq, q) {
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.master);
    src.start(0, Math.random() * 3);
    return { f, g };
  }

  setOn(on) {
    this.on = on;
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.1);
  }

  pause(paused) {
    if (!this.ctx) return;
    if (paused) this.ctx.suspend();
    else this.ctx.resume();
  }

  pluck(semitone, at, level) {
    const { ctx } = this;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(level, at + 0.03);
    out.gain.exponentialRampToValueAtTime(0.0001, at + 4.2);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.1;
    f.frequency.setValueAtTime(1900, at);
    f.frequency.exponentialRampToValueAtTime(420, at + 2.8);
    for (const detune of [-4, 3]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = SA * 2 ** (semitone / 12);
      o.detune.value = detune;
      o.connect(f);
      o.start(at);
      o.stop(at + 4.3);
    }
    f.connect(out);
    out.connect(this.master);
    out.connect(this.room);
  }

  // A soft flute.
  note(semitone, at, length, level) {
    const { ctx } = this;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(level, at + 0.22);
    out.gain.setValueAtTime(level * 0.85, at + length * 0.6);
    out.gain.linearRampToValueAtTime(0, at + length);
    const hz = SA * 4 * 2 ** (semitone / 12);
    const vib = ctx.createOscillator();
    const depth = ctx.createGain();
    vib.frequency.value = 4.8;
    depth.gain.value = hz * 0.006;
    vib.connect(depth);
    for (const [type, mult, amp] of [['sine', 1, 1], ['triangle', 2, 0.16]]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(hz * mult * 0.97, at);
      o.frequency.exponentialRampToValueAtTime(hz * mult, at + 0.16);
      depth.connect(o.frequency);
      g.gain.value = amp;
      o.connect(g).connect(out);
      o.start(at);
      o.stop(at + length + 0.05);
    }
    vib.start(at);
    vib.stop(at + length + 0.05);
    out.connect(this.room);
    out.connect(this.master);
  }

  // Temple bell: a village is in trouble.
  bell(level = 0.12) {
    if (!this.ctx) return;
    const { ctx } = this;
    for (let hit = 0; hit < 3; hit++) {
      const at = ctx.currentTime + hit * 0.42;
      for (const [mult, amp, len] of [[1, 1, 2.2], [2.01, 0.6, 1.6], [2.98, 0.35, 1.1], [4.2, 0.2, 0.6]]) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = 523 * mult;
        g.gain.setValueAtTime(level * amp, at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        o.connect(g);
        g.connect(this.master);
        g.connect(this.room);
        o.start(at);
        o.stop(at + len);
      }
    }
  }

  rumble(length = 2.4, level = 0.5) {
    if (!this.ctx) return;
    const { ctx } = this;
    const at = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.5;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(420, at);
    f.frequency.linearRampToValueAtTime(90, at + length);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, at + length);
    src.connect(f).connect(g).connect(this.master);
    src.start(at);
    src.stop(at + length);
  }

  thunder(delay = 0.05) {
    if (!this.ctx) return;
    const { ctx } = this;
    const at = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.35 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, at);
    f.frequency.exponentialRampToValueAtTime(70, at + 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.75, at + 0.05);
    g.gain.exponentialRampToValueAtTime(0.25, at + 0.5);
    g.gain.linearRampToValueAtTime(0.4, at + 0.85);
    g.gain.exponentialRampToValueAtTime(0.001, at + 4);
    src.connect(f).connect(g).connect(this.master);
    src.start(at, Math.random() * 2);
    src.stop(at + 4.1);
  }

  // The year is over: rain, wind and water die away. They would otherwise go on for ever at their last level.
  hush() {
    if (!this.ctx) return;
    for (const h of [this.wind, this.rainLow, this.rainHigh, this.sea]) h.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
  }

  // A few last notes for the evening of the fifth year. They end by themselves.
  evening() {
    if (!this.ctx) return;
    let at = this.ctx.currentTime + 2.5;
    for (const [step, length] of [[4, 1.6], [3, 1.2], [4, 2.2], [2, 1.4], [1, 1.4], [2, 2.4], [0, 3.6]]) {
      this.note(MEGH[step] - 12, at, length, 0.06);
      at += length * 0.92;
    }
  }

  update({ rain, speed, green, drinking, gust = 0, hills = 0 }) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const set = (h, v) => h.g.gain.setTargetAtTime(v, now, 0.25);
    set(this.wind, 0.05 + speed * 0.10 + gust * 0.34);
    this.wind.f.frequency.setTargetAtTime(230 + speed * 420 + gust * 500, now, 0.4);
    set(this.rainLow, rain * 0.13 + hills * 0.07);
    set(this.rainHigh, rain * 0.075);
    set(this.sea, drinking * 0.16);
    if (now > this.nextPluck) {
      const pattern = [-5, 0, 0, -12];
      this.pluck(pattern[this.string], now + 0.05, 0.05 + 0.05 * green);
      this.string = (this.string + 1) % 4;
      this.nextPluck = now + (this.string === 0 ? 1.9 : 1.15);
    }
    if (now > this.nextNote && green > 0.02) {
      this.step = Math.max(0, Math.min(MEGH.length - 1, this.step + Math.round((Math.random() - 0.5) * 4)));
      const length = 1.1 + Math.random() * 1.6;
      this.note(MEGH[this.step] - 12, now + 0.05, length, 0.035 + 0.045 * green);
      this.nextNote = now + length * (0.8 + Math.random() * (2.6 - 1.8 * green));
    }
  }
}
