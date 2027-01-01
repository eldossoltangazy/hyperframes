// Everything is synthesised, no samples.
export class Audio {
  constructor() {
    this.on = localStorage.getItem("snd") !== "0";
  }
  init() {
    if (this.c) return this.c.resume();
    const c = (this.c = new (window.AudioContext || window.webkitAudioContext)()),
      g = (v, to) => {
        const n = c.createGain();
        n.gain.value = v;
        n.connect(to);
        return n;
      };
    const comp = c.createDynamicsCompressor();
    comp.connect(c.destination);
    this.m = g(this.on ? 0.5 : 0, comp);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate),
      d = nb.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b = (b + 0.05 * w) / 1.05;
      d[i] = w * 0.5 + b * 4;
    }
    this.nb = nb;
    const noise = (type, f, q) => {
      const s = c.createBufferSource();
      s.buffer = nb;
      s.loop = true;
      const fl = c.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      s.connect(fl);
      s.start(Math.random());
      const v = g(0, this.m);
      fl.connect(v);
      return { fl, v };
    };
    this.ef = c.createBiquadFilter();
    this.ef.type = "lowpass";
    this.ef.frequency.value = 500;
    this.ev = g(0, this.m);
    const sh = c.createWaveShaper();
    sh.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.4));
    sh.connect(this.ef);
    this.ef.connect(this.ev);
    this.osc = [
      [1, "sawtooth", 0.35],
      [0.5, "square", 0.25],
      [1.005, "sawtooth", 0.25],
      [2.01, "triangle", 0.15],
    ].map(([k, t, v]) => {
      const o = c.createOscillator();
      o.type = t;
      o.connect(g(v, sh));
      o.start();
      o.k = k;
      return o;
    });
    this.wind = noise("bandpass", 600, 0.5);
    this.skid = noise("bandpass", 1500, 3.5);
    this.rain = noise("highpass", 2600, 0.4);
    this.rot = noise("lowpass", 260, 1);
    this.road = noise("lowpass", 240, 0.5);
    this.si = c.createOscillator();
    this.si.type = "triangle";
    this.siv = g(0, this.m);
    this.si.connect(this.siv);
    this.si.start();
    this.t = 0;
  }
  set(on) {
    this.on = on;
    localStorage.setItem("snd", on ? "1" : "0");
    if (this.c) this.m.gain.value = on ? 0.5 : 0;
  }
  tick(dt, { key, v, gas, slip, rain, siren, road }) {
    if (!this.c) return;
    this.t += dt;
    const now = this.c.currentTime,
      s = (p, x) => p.setTargetAtTime(x, now, 0.05),
      av = Math.abs(v),
      car = key !== "heli" && key !== "horse";
    const gears = key === "moto" ? [0, 12, 22, 34, 48, 200] : [0, 9, 17, 27, 39, 300];
    let g = 0;
    while (av > gears[g + 1]) g++;
    const r = Math.min(1, (av - gears[g]) / (Math.min(gears[g + 1], gears[g] + 22) - gears[g])),
      rpm = (g ? 0.42 : 0.18) + r * (g ? 0.5 : 0.75),
      base = key === "moto" ? 105 : key === "sport" ? 82 : key === "suv" || key === "bus" ? 48 : 60;
    this.f = (this.f || 50) + (base * (0.55 + rpm * 1.9) - (this.f || 50)) * Math.min(1, dt * 9);
    for (const o of this.osc) s(o.frequency, this.f * o.k);
    s(this.ef.frequency, 260 + rpm * 900 + (gas > 0 ? 900 : 0));
    s(this.ev.gain, car ? 0.09 + (gas > 0 ? 0.13 : 0.02) + rpm * 0.05 : 0);
    s(this.wind.v.gain, Math.min(0.28, av * av * 0.00016));
    s(this.wind.fl.frequency, 400 + av * 14);
    s(this.skid.v.gain, car && road ? Math.min(0.32, Math.max(0, slip - 2.2) * 0.07) : 0);
    s(this.rain.v.gain, rain * 0.1);
    s(this.road.v.gain, car ? Math.min(0.3, av * (road ? 0.006 : 0.016)) : 0);
    s(this.rot.v.gain, key === "heli" ? 0.5 + 0.45 * Math.sin(this.t * 75) : 0);
    s(this.siv.gain, siren > 0 ? siren * 0.13 : 0);
    this.si.frequency.value = 760 + 330 * Math.sin(this.t * 5.5);
    if (key === "horse" && av > 0.6) {
      this.hp = (this.hp || 0) + dt * (1.1 + av * 0.11) * 4;
      if (this.hp > 1) {
        this.hp = 0;
        this.thud(0.2, 0.05, 900);
      }
    }
  }
  thud(v, d = 0.25, f = 500) {
    if (!this.c) return;
    const c = this.c,
      s = c.createBufferSource(),
      g = c.createGain(),
      l = c.createBiquadFilter();
    s.buffer = this.nb;
    l.type = "lowpass";
    l.frequency.value = f;
    g.gain.setValueAtTime(Math.min(1, v), c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + d);
    s.connect(l);
    l.connect(g);
    g.connect(this.m);
    s.start(0, Math.random(), d + 0.05);
  }
  horn(v = 0.22, d = 0.45, p = 1) {
    if (!this.c) return;
    for (const f of [415, 520]) this.beep(f * p, d, v, "sawtooth");
  }
  beep(f, d, v = 0.2, type = "sine", at = 0) {
    if (!this.c) return;
    const c = this.c,
      o = c.createOscillator(),
      g = c.createGain(),
      T = c.currentTime + at;
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, T);
    g.gain.linearRampToValueAtTime(v * 0.5, T + 0.015);
    g.gain.setValueAtTime(v * 0.5, T + d * 0.8);
    g.gain.linearRampToValueAtTime(0, T + d);
    o.connect(g);
    g.connect(this.m);
    o.start(T);
    o.stop(T + d + 0.02);
  }
  ok() {
    [523, 659, 784].forEach((f, i) => this.beep(f, 0.18, 0.3, "triangle", i * 0.09));
  }
}
