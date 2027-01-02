// Every sound is synthesised here; there are no recordings.
const { random: rand, max, min, PI, exp, sin } = Math;
export class Sound {
  constructor() { this.on = true; this.ctx = null; this.pos = { x: 0, z: 0, yaw: 0 }; this.tense = 0; }
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; let c; try { c = this.ctx = new AC({ latencyHint: 'interactive' }); } catch { return; }
    const g = this.master = c.createGain(); g.gain.value = this.on ? .9 : 0; const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; g.connect(comp).connect(c.destination);
    const len = c.sampleRate * 2, mk = f => { const b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); f(d); return b; }; this.white = mk(d => { for (let i = 0; i < len; i++) d[i] = rand() * 2 - 1; }); this.brown = mk(d => { let v = 0; for (let i = 0; i < len; i++) { v = (v + .02 * (rand() * 2 - 1)) / 1.02; d[i] = v * 3.2; } const n = 4000; for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * k + d[len - n + i] * (1 - k); } });
    const ir = c.createBuffer(2, c.sampleRate * 1.7, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) { const t = i / c.sampleRate; d[i] = (rand() * 2 - 1) * exp(-t * 4.6) * (t < .012 ? 0 : 1); } } this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .35; this.rev.connect(rg).connect(g);
    // wind
    const w = this.loop(this.brown, 1), wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 340; wf.Q.value = .5; this.wind = c.createGain(); this.wind.gain.value = .30; w.connect(wf).connect(this.wind).connect(g); const lf = c.createOscillator(), lg = c.createGain(); lf.frequency.value = .07; lg.gain.value = 160; lf.connect(lg).connect(wf.frequency); lf.start();
    const w2 = this.loop(this.white, .7), w3 = c.createBiquadFilter(); w3.type = 'bandpass'; w3.frequency.value = 2600; w3.Q.value = .6; this.leaves = c.createGain(); this.leaves.gain.value = .006; w2.connect(w3).connect(this.leaves).connect(g);
    // drone: two low strings beating against each other, opened up by danger
    this.dr = c.createGain(); this.dr.gain.value = .0; this.df = c.createBiquadFilter(); this.df.type = 'lowpass'; this.df.frequency.value = 130; this.df.Q.value = 2; for (const f of [41.2, 41.5, 61.9, 87.6]) { const o = c.createOscillator(), q = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; q.gain.value = f > 80 ? .10 : .22; o.connect(q).connect(this.df); o.start(); } this.df.connect(this.dr).connect(g); this.dr.connect(this.rev);
    // hum of the glasshouse lamps
    this.hum = c.createGain(); this.hum.gain.value = 0; for (const [f, a] of [[100, .5], [200, .22], [300, .12], [50, .3]]) { const o = c.createOscillator(), q = c.createGain(); o.frequency.value = f; o.type = f === 100 ? 'sawtooth' : 'sine'; q.gain.value = a; o.connect(q).connect(this.hum); o.start(); } const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 420; this.hp = this.pan(0, -18); this.hum.connect(hf).connect(this.hp).connect(g);
    // burrowing rustles and fire follow their sources
    this.rus = [0, 1, 2].map(() => { const s = this.loop(this.white, .6 + rand() * .5), f = c.createBiquadFilter(), a = c.createGain(), p = this.pan(0, 0); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = .8; a.gain.value = 0; s.connect(f).connect(a).connect(p).connect(g); return { a, p, f }; });
    { const s = this.loop(this.brown, 1.6), f = c.createBiquadFilter(), a = c.createGain(), p = this.pan(0, 0); f.type = 'highpass'; f.frequency.value = 260; a.gain.value = 0; s.connect(f).connect(a).connect(p).connect(g); this.fire = { a, p }; } this.nextCricket = 0; this.nextOwl = c.currentTime + 9; this.beat = 0;
  }
  loop(b, rate) { const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.start(0, rand() * 1.5); return s; }
  pan(x, z) { const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.6; p.rolloffFactor = 1.15; this.place(p, x, .5, z); return p; }
  place(p, x, y, z) { if (p.positionX) { const t = this.ctx.currentTime; p.positionX.setTargetAtTime(x, t, .03); p.positionY.setTargetAtTime(y, t, .03); p.positionZ.setTargetAtTime(z, t, .03); } else p.setPosition(x, y, z); }
  mute(m) { this.on = !m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : .9, this.ctx.currentTime, .05); }
  out(at, wet = .25) { const c = this.ctx, g = c.createGain(); if (at) { const p = this.pan(at.x, at.z); g.gain.value = 2.3; g.connect(p).connect(this.master); if (wet) { const r = c.createGain(); r.gain.value = wet; p.connect(r).connect(this.rev); } } else { g.connect(this.master); if (wet) { const r = c.createGain(); r.gain.value = wet; g.connect(r).connect(this.rev); } } return g; }
  // building blocks: enveloped noise and enveloped tone
  nz(o, { t = 0, d = .2, a = .005, g = .3, f = 1000, f2 = f, q = 1, type = 'bandpass', src = 'white', rate = 1 }) { const c = this.ctx, T = c.currentTime + t, s = c.createBufferSource(), b = c.createBiquadFilter(), e = c.createGain(); s.buffer = this[src]; s.loop = true; s.playbackRate.value = rate; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, T); b.frequency.exponentialRampToValueAtTime(max(30, f2), T + d); e.gain.setValueAtTime(0, T); e.gain.linearRampToValueAtTime(g, T + a); e.gain.exponentialRampToValueAtTime(.0008, T + d); s.connect(b).connect(e).connect(o); s.start(T, rand()); s.stop(T + d + .05); }
  tn(o, { t = 0, d = .2, a = .004, g = .2, f = 220, f2 = f, type = 'sine' }) { const c = this.ctx, T = c.currentTime + t, s = c.createOscillator(), e = c.createGain(); s.type = type; s.frequency.setValueAtTime(f, T); s.frequency.exponentialRampToValueAtTime(max(18, f2), T + d); e.gain.setValueAtTime(0, T); e.gain.linearRampToValueAtTime(g, T + a); e.gain.exponentialRampToValueAtTime(.0006, T + d); s.connect(e).connect(o); s.start(T); s.stop(T + d + .05); }
  play(n, at, k = 1) {
    if (!this.ctx || !this.on) return; const o = this.out(at, { step: 0, torch: 0 }[n] ?? .3), N = a => this.nz(o, a), S = a => this.tn(o, a), r = rand();
    switch (n) {
      case 'grass': N({ d: .16 + r * .06, g: .10 * k, f: 1500 + r * 900, f2: 700, q: .7, a: .03 }); N({ d: .09, g: .05 * k, f: 4200, q: .8, t: .02 }); break;
      case 'stone': N({ d: .05, g: .16 * k, f: 1900 + r * 500, f2: 800, q: 1.4 }); S({ d: .07, g: .10 * k, f: 120 + r * 20, f2: 65 }); N({ d: .07, g: .035 * k, f: 5200, q: .7, t: .012 }); break;
      case 'rise': N({ d: .9, a: .08, g: .55, f: 500, f2: 1700, q: .6 }); N({ d: .5, g: .7, f: 180, f2: 90, q: .6, src: 'brown' }); S({ d: .45, g: .35, f: 75, f2: 38 }); for (let i = 0; i < 9; i++) N({ t: .05 + i * .07 * (1 + rand() * .5), d: .04, g: .26, f: 1400 + rand() * 2400, q: 3 }); break;
      case 'sink': N({ d: .7, a: .05, g: .28, f: 1500, f2: 400, q: .7 }); break;
      case 'hiss': N({ d: .95, a: .55, g: .42, f: 2600, f2: 6200, q: .9 }); for (let i = 0; i < 6; i++) S({ t: i * .11 + rand() * .05, d: .10, g: .05, f: 260 + i * 40, f2: 190 + i * 55, type: 'sawtooth' }); S({ d: .9, a: .6, g: .12, f: 58, f2: 92, type: 'triangle' }); break;
      case 'lash': N({ d: .22, a: .05, g: .6, f: 900, f2: 3600, q: 1.2 }); N({ t: .12, d: .12, g: .4, f: 3000, f2: 700, q: .8 }); break;
      case 'hit': S({ d: .28, g: .6, f: 130, f2: 42 }); N({ d: .16, g: .45, f: 700, f2: 200, q: .7 }); for (let i = 0; i < 4; i++) N({ t: i * .03, d: .05, g: .22, f: 2500 + rand() * 1500, q: 2 }); S({ t: .02, d: .5, g: .10, f: 196, f2: 185, type: 'sawtooth' }); break;
      case 'swing': N({ d: .20, a: .07, g: .55, f: 700, f2: 2600, q: 1.1 }); break;
      case 'cut': S({ d: .5, g: .09, f: 3900, f2: 3820 }); S({ d: .34, g: .07, f: 6130, f2: 6050 }); N({ d: .09, g: .7, f: 1500, f2: 500, q: .8 }); for (let i = 0; i < 7; i++) N({ t: .02 + i * .025, d: .035, g: .34, f: 900 + rand() * 2600, q: 3 }); S({ t: .05, d: .8, a: .05, g: .15, f: 410, f2: 120, type: 'sawtooth' }); break;
      case 'drop': S({ d: .14, g: .22, f: 160, f2: 70 }); N({ d: .12, g: .18, f: 1200, f2: 500 }); break;
      case 'burn': N({ d: 1.6, a: .2, g: .5, f: 1800, f2: 5200, q: .8 }); S({ d: 1.5, a: .1, g: .10, f: 620, f2: 190, type: 'sawtooth' }); S({ d: 1.5, a: .1, g: .08, f: 655, f2: 205, type: 'sawtooth' }); break;
      case 'throw': N({ d: .28, a: .1, g: .5, f: 500, f2: 1400, q: 1 }); break;
      case 'smash': for (let i = 0; i < 13; i++) S({ t: rand() * .28, d: .10 + rand() * .2, g: .08, f: 2600 + rand() * 5200 }); N({ d: .25, g: .6, f: 5200, f2: 2600, q: .6 }); N({ t: .05, d: .9, a: .08, g: .7, f: 190, f2: 480, q: .5, src: 'brown' }); break;
      case 'fuse': for (const [t, f] of [[0, 2450], [.07, 3120], [.16, 2780]]) { S({ t, d: .22, g: .12, f }); S({ t, d: .12, g: .06, f: f * 2.71 }); } S({ t: .2, d: 1.6, a: .02, g: .05, f: 523 }); S({ t: .32, d: 1.6, a: .02, g: .045, f: 622 }); break;
      case 'lamp': S({ d: .3, g: .09, f: 1480 }); S({ d: .22, g: .05, f: 3900 }); N({ d: .1, g: .08, f: 3000 }); break;
      case 'work': N({ d: .05, g: .08, f: 2600 + r * 900, q: 4 }); S({ d: .05, g: .03, f: 1400 + r * 300 }); break;
      case 'torch': N({ d: .018, g: .32, f: 3400, q: 2 }); N({ t: .035, d: .02, g: .2, f: 2200, q: 2 }); break;
      case 'clunk': S({ d: .2, g: .5, f: 105, f2: 48 }); N({ d: .07, g: .45, f: 1700, f2: 600 }); S({ d: .3, g: .06, f: 820 }); break;
      case 'power': S({ d: 1.8, a: .5, g: .25, f: 42, f2: 100, type: 'sawtooth' }); N({ t: .1, d: .1, g: .5, f: 4200 }); N({ t: .34, d: .08, g: .45, f: 5200 }); N({ t: .52, d: .16, g: .5, f: 4600 }); S({ t: .6, d: 3.2, a: .4, g: .10, f: 196 }); S({ t: .6, d: 3.2, a: .5, g: .08, f: 294 }); break;
      case 'pane': for (let i = 0; i < 8; i++) S({ t: rand() * .22, d: .2, g: .07, f: 2200 + rand() * 4600 }); N({ d: .2, g: .35, f: 4800, f2: 2400, q: .7 }); break;
      case 'blow': N({ d: .7, g: .8, f: 3800, f2: 300, q: .6 }); S({ d: .9, g: .5, f: 90, f2: 28 }); break;
      case 'gate': for (let i = 0; i < 16; i++) S({ t: i * .085, d: .12, g: .055, f: 320 + 190 * sin(i * .8) + rand() * 60, f2: 300 + 210 * sin(i * .8 + .6), type: 'sawtooth' }); N({ t: 1.4, d: .2, g: .4, f: 500, f2: 200 }); break;
      case 'dead': S({ d: 3.4, a: .03, g: .5, f: 62, f2: 29, type: 'sawtooth' }); N({ d: 1.4, a: .1, g: .4, f: 2200, f2: 260, q: .6 }); break;
      case 'page': N({ d: .14, a: .04, g: .10, f: 3200, f2: 5200, q: .8 }); break;
      case 'owl': for (const [t, d, g] of [[0, .55, .05], [1.15, .16, .03], [1.42, .9, .05]]) S({ t, d, a: d * .3, g, f: 590, f2: 560 }); break;
    }
  }
  update(dt, G, plants) {
    const c = this.ctx; if (!c || !this.on) return; const t = c.currentTime, l = c.listener, p = G.player, fx = -sin(p.yaw), fz = -Math.cos(p.yaw); if (l.positionX) { l.positionX.value = p.x; l.positionY.value = 1.6; l.positionZ.value = p.z; l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz; l.upY.value = 1; l.upX.value = 0; l.upZ.value = 0; } else { l.setPosition(p.x, 1.6, p.z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
    const near = plants.list.filter(q => !q.dead && q.st === 'under').sort((a, b) => a.d - b.d); this.rus.forEach((r, i) => { const q = near[i], v = q ? Math.hypot(q.vx, q.vz) : 0; r.a.gain.setTargetAtTime(q && G.live ? min(.75, v * .26) * (.55 + .45 * sin(t * 13 + i * 2)) : 0, t, .06); if (q) { this.place(r.p, q.x, .2, q.z); r.f.frequency.setTargetAtTime(1500 + v * 420, t, .1); } });
    const f = G.fires.find(f => f.hot); this.fire.a.gain.setTargetAtTime(f ? .55 * f.k * (.7 + .3 * rand()) : 0, t, .05); if (f) this.place(this.fire.p, f.x, .4, f.z);
    let d = 0; for (const q of plants.list) if (!q.dead && q.aim) d = max(d, min(1, 1.25 - q.d / 12) * (q.st === 'under' ? .7 : 1)); if (G.finale) d = max(d, .75); this.tense += (d - this.tense) * (1 - exp(-dt * 1.4)); this.dr.gain.setTargetAtTime(G.live ? .035 + .17 * this.tense : .03, t, .2); this.df.frequency.setTargetAtTime(110 + 420 * this.tense * this.tense, t, .25); this.leaves.gain.setTargetAtTime(.005 + .006 * (1 + sin(t * .31)), t, .5); this.hum.gain.setTargetAtTime(G.lamps ? .16 * G.lamps : 0, t, .08);
    if (t > this.nextCricket) { const s = this.tense < .5 ? 1 : 0; if (s) { const o = this.out({ x: p.x + (rand() - .5) * 26, z: p.z + (rand() - .5) * 26 }, .1); o.gain.value = 1; const f0 = 3900 + rand() * 700; for (let i = 0; i < 3; i++) this.tn(o, { t: i * .045, d: .035, g: .07, f: f0, f2: f0 * 1.02 }); } this.nextCricket = t + .25 + rand() * 1.1; }
    if (t > this.nextOwl) { if (G.live && this.tense < .3) this.play('owl', { x: p.x + 20 * (rand() - .5), z: p.z - 24 }); this.nextOwl = t + 24 + rand() * 30; }
    const need = G.live && (G.hp <= 1 || this.tense > .82); if (need && t > this.beat) { const o = this.out(null, 0); this.tn(o, { d: .16, g: .5, f: 62, f2: 40 }); this.tn(o, { t: .17, d: .15, g: .34, f: 56, f2: 38 }); this.beat = t + (G.hp <= 1 ? .72 : .95); }
  }
}
