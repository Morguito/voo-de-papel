// Voo de Papel — sons sintetizados na hora, sem arquivos de áudio.
// Vento: ruído filtrado. Sinos: senoides suaves. Amasso: ruído com um baque.

const NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

export class SoundScape {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.windGain = null;
    this.windFilter = null;
    this.panner = null;
    this.noiseBuffer = null;
    this.enabled = true;
    this.active = false;
    this._level = 0;
    this._lastUpdate = 0;
    this._unlockPromise = null;
  }

  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        try { await this.ctx.resume(); } catch (_) { /* sem problema */ }
      }
      return;
    }
    if (this._unlockPromise) return this._unlockPromise;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    this._unlockPromise = (async () => {
      try {
        const ctx = new AC();
        this.ctx = ctx;

        this.master = ctx.createGain();
        this.master.gain.value = this.enabled ? 0.9 : 0.0001;
        this.master.connect(ctx.destination);

        // Um colchão de ruído suave, filtrado, que faz o ar parecer vivo.
        const len = Math.floor(ctx.sampleRate * 3.2);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          // ruído levemente "marrom": menos chiado, mais ar
          last = (last + 0.035 * white) / 1.035;
          data[i] = last * 4.2 + white * 0.16;
        }
        this.noiseBuffer = buf;

        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const band = ctx.createBiquadFilter();
        band.type = "bandpass";
        band.frequency.value = 420;
        band.Q.value = 0.5;
        this.windFilter = band;

        const air = ctx.createBiquadFilter();
        air.type = "lowpass";
        air.frequency.value = 1500;
        band.connect(air);

        this.windGain = ctx.createGain();
        this.windGain.gain.value = 0;
        air.connect(this.windGain);

        if (typeof ctx.createStereoPanner === "function") {
          this.panner = ctx.createStereoPanner();
          this.windGain.connect(this.panner);
          this.panner.connect(this.master);
        } else {
          this.windGain.connect(this.master);
        }
        src.start(0);

        if (ctx.state === "suspended") {
          try { await ctx.resume(); } catch (_) { /* gesto necessário */ }
        }
      } catch (err) {
        // Som é um extra; o teste tem de funcionar sem ele.
        this.ctx = null;
      }
    })();
    return this._unlockPromise;
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    try {
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.enabled ? 0.9 : 0.0001, t, 0.06);
    } catch (_) { /* ignore */ }
    if (this.enabled && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }

  setActive(on) {
    this.active = !!on;
    if (!this.ctx || !this.windGain) return;
    if (!on) {
      const t = this.ctx.currentTime;
      try {
        this.windGain.gain.cancelScheduledValues(t);
        this.windGain.gain.setTargetAtTime(0, t, 0.12);
        if (this.panner) this.panner.pan.setTargetAtTime(0, t, 0.2);
      } catch (_) { /* ignore */ }
    }
    this._lastUpdate = 0;
  }

  // Chamado a cada quadro; interno, só mexe no áudio ~8 vezes por segundo.
  update(now, intensity, roll, maxRoll) {
    if (!this.ctx || !this.enabled || !this.active || !this.windGain) return;
    if (now - this._lastUpdate < 0.12) return;
    this._lastUpdate = now;
    const t = this.ctx.currentTime;
    const target = 0.028 + 0.03 * Math.min(1, Math.max(0, intensity));
    try {
      this.windGain.gain.setTargetAtTime(target, t, 0.22);
      if (this.windFilter) this.windFilter.frequency.setTargetAtTime(400 + intensity * 220, t, 0.3);
      if (this.panner) this.panner.pan.setTargetAtTime(Math.max(-0.4, Math.min(0.4, roll / maxRoll * 0.36)), t, 0.25);
    } catch (_) { /* ignore */ }
  }

  chime(index) {
    if (!this.ctx || !this.enabled || !this.master) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.005;
    const f = NOTES[index % NOTES.length];
    const partials = [
      [1, 0.032, 1.5],
      [2.002, 0.011, 0.95],
      [3.01, 0.0045, 0.6],
    ];
    for (const [mult, amp, decay] of partials) {
      try {
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.value = f * mult;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(amp, now + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
        o.connect(g);
        g.connect(this.master);
        o.start(now);
        o.stop(now + decay + 0.05);
      } catch (_) { /* ignore */ }
    }
  }

  crumple() {
    if (!this.ctx || !this.enabled || !this.master || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.005;
    try {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 2.4;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(1900, now);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.42);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.095, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.025, now + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      src.start(now, 0.2, 0.6);
      src.stop(now + 0.55);

      const thud = ctx.createOscillator();
      thud.type = "sine";
      thud.frequency.setValueAtTime(110, now);
      thud.frequency.exponentialRampToValueAtTime(58, now + 0.18);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.0001, now);
      tg.gain.exponentialRampToValueAtTime(0.075, now + 0.015);
      tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      thud.connect(tg);
      tg.connect(this.master);
      thud.start(now);
      thud.stop(now + 0.3);
    } catch (_) { /* ignore */ }
  }

  leaf() {
    // Um sopro curtinho quando o voo começa.
    if (!this.ctx || !this.enabled || !this.master || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.01;
    try {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 1.7;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 0.6;
      bp.frequency.setValueAtTime(650, now);
      bp.frequency.exponentialRampToValueAtTime(1500, now + 0.35);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.045, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      src.start(now, 0.5, 0.7);
      src.stop(now + 0.65);
    } catch (_) { /* ignore */ }
  }
}
