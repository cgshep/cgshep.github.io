// Loose matter: soil, embers, motes, broken glass, and open flame.
import * as THREE from 'three';
import { U, LIB, LIT } from './gfx.js';
const N = 520, { random: rand, sin, cos, min, max, hypot, exp, PI } = Math;
export const KIND = { soil: 0, mote: 1, ember: 2, smoke: 3, scrap: 4, glass: 5, moth: 6 };

export class FX {
  constructor(scene, P) {
    this.P = P; this.i = 0; this.p = Array.from({ length: N }, () => ({ life: 0 })); const g = this.g = new THREE.BufferGeometry(); this.a = new Float32Array(N * 4); this.b = new Float32Array(N * 4);
    for (const [k, a] of [['position', this.a], ['inf', this.b]]) { const t = new THREE.BufferAttribute(a, 4); t.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, t); } this.scale = { value: 600 };
    const m = this.m = new THREE.Points(g, new THREE.ShaderMaterial({ name: 'bits', uniforms: { ...U, uS: this.scale }, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 inf; uniform float uS; varying vec4 vI; varying vec3 vW; void main(){ vI = inf; vW = position.xyz; vec4 v = viewMatrix * vec4(position.xyz, 1.); gl_Position = projectionMatrix * v; gl_PointSize = clamp(inf.x * uS / max(-v.z, .1), 0., 260.); if (inf.y <= 0.) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: LIB + LIT + `varying vec4 vI; varying vec3 vW; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2., k = vI.z, a = vI.y; vec3 N = normalize(cameraPosition - vW); vec4 o;
  if (k < .5 || (k > 3.5 && k < 4.5)){ float n = texture2D(tNoise, q * .22 + vI.w).r; float e = smoothstep(1., .72, r + (n - .5) * 1.3) * min(a * 3., 1.); vec3 c = k < .5 ? vec3(.055, .038, .024) : vec3(.10, .11, .045); o = vec4(lit(vW, normalize(N + vec3(q.x, -q.y, 0.) * 2.), c * (.6 + n), .9, 0., 1., .2) * e, e); }
  else if (k < 1.5) o = vec4(vec3(1., .62, .25) * exp(-r * r * 7.) * a * .55, 0.);
  else if (k < 2.5) o = vec4(vec3(1., .30, .05) * exp(-r * r * 5.) * a * a * 14., 0.);
  else if (k < 3.5){ float n = texture2D(tNoise, q * .35 + vI.w + uTime * .01).r; float e = smoothstep(1., .1, r) * smoothstep(.25, .7, n) * a * .30; o = vec4(lit(vW, N, vec3(.30), 1., 0., 1., 1.) * e * 1.4, e); }
  else if (k < 5.5){ float s = pow(max(0., sin(vI.w * 40. + uTime * 19.)), 12.); float e = step(abs(q.x + q.y * .4) + abs(q.y) * .6, .28) * min(a * 4., 1.); o = vec4(lit(vW, normalize(N + vec3(sin(vI.w * 20. + uTime * 9.), cos(uTime * 11.), 0.)), vec3(.2, .24, .24), .1, 0., 1., .5) * e + vec3(.9, .95, 1.) * s * e * .5, e * .35); }
  else { float f = .35 + .65 * abs(sin(uTime * 38. + vI.w * 20.)); float e = smoothstep(.5, .3, abs(q.y)) * smoothstep(.5 * f, .4 * f, abs(q.x)) * a; o = vec4(lit(vW, N, vec3(.5, .46, .38), .9, 0., 1., 1.) * e, e); }
  gl_FragColor = o; }` })); m.frustumCulled = false; m.renderOrder = 20; scene.add(m);
    // flame sheets
    const fg = new THREE.InstancedBufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); fg.setIndex([0, 1, 2, 0, 2, 3]); this.fa = new THREE.InstancedBufferAttribute(new Float32Array(40 * 4), 4); this.fb = new THREE.InstancedBufferAttribute(new Float32Array(40 * 4), 4); this.fa.setUsage(THREE.DynamicDrawUsage); this.fb.setUsage(THREE.DynamicDrawUsage); fg.setAttribute('iA', this.fa); fg.setAttribute('iB', this.fb); fg.instanceCount = 0; this.fg = fg;
    const f = new THREE.Mesh(fg, new THREE.ShaderMaterial({ name: 'flame', uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 iA, iB; varying vec2 vUv; varying vec4 vB; void main(){ vUv = vec2(position.x + .5, position.y); vB = iB; vec3 f = iA.xyz - cameraPosition; f.y = 0.; f = normalize(f); vec3 r = vec3(-f.z, 0., f.x); gl_Position = projectionMatrix * viewMatrix * vec4(iA.xyz + r * position.x * iA.w + vec3(0., 1., 0.) * position.y * iB.x, 1.); }`,
      fragmentShader: LIB + `varying vec2 vUv; varying vec4 vB; void main(){ vec2 p = vUv; float s = vB.y; float n = texture2D(tNoise, vec2(p.x * .32 + s, p.y * .30 - uTime * .55)).r * .6 + texture2D(tNoise, vec2(p.x * .8 - s, p.y * .6 - uTime * 1.15)).g * .4; float x = (p.x - .5 + (n - .5) * .55 * p.y) * 2.; float w = mix(.72, .05, pow(p.y, .75)); float d = smoothstep(w, w * .15, abs(x)) * smoothstep(1., .35, p.y + (n - .5) * .95) * smoothstep(0., .07, p.y); d *= vB.z;
  vec3 c = mix(vec3(1., .16, .02), vec3(1., .62, .20), smoothstep(.25, .8, d)) * d * 11. + vec3(1., .85, .5) * smoothstep(.7, 1., d) * 8.; c += vec3(.05, .12, .5) * smoothstep(.2, .0, p.y) * d * 2.; gl_FragColor = vec4(c, d * .35); }` })); f.frustumCulled = false; f.renderOrder = 19; scene.add(f);
    for (let i = 0; i < 46; i++) this.mote(true);
  }
  emit(k, x, y, z, vx, vy, vz, size, life, o = {}) { const p = this.p[this.i = (this.i + 1) % N]; if (p.k === KIND.mote && p.life > 0 && k !== KIND.mote) { p.life = 0; } Object.assign(p, { k, x, y, z, vx, vy, vz, size, life, max: life, seed: rand(), g: 9.8, drag: .6, grow: 0, home: null }, o); return p; }
  mote() { const x = (rand() - .5) * 38, z = (rand() - .5) * 42; this.emit(KIND.mote, x, .4 + rand() * 1.6, z, 0, 0, 0, .05, 8 + rand() * 14, { g: 0, home: 1 }); }
  burst(x, z, n = 26) { const y = this.P.height(x, z); for (let i = 0; i < n; i++) { const a = rand() * 6.28, s = .5 + rand() * 1.9; this.emit(rand() < .75 ? 0 : 4, x + cos(a) * .2, y + .05, z + sin(a) * .2, cos(a) * s, 1.6 + rand() * 2.8, sin(a) * s, .03 + rand() * .07, 1.1 + rand() * .6); } for (let i = 0; i < 5; i++) this.emit(3, x + (rand() - .5) * .4, y + .15, z + (rand() - .5) * .4, (rand() - .5) * .5, .35 + rand() * .3, (rand() - .5) * .5, .5, 1.5, { g: 0, drag: 1.5, grow: .6 }); }
  sever(x, y, z, d) { for (let i = 0; i < 22; i++) this.emit(rand() < .6 ? 4 : 1, x, y, z, d[0] * 2 + (rand() - .5) * 2.4, rand() * 2.2, d[1] * 2 + (rand() - .5) * 2.4, .02 + rand() * .05, .8 + rand() * .9, { g: 5, drag: 1.4 }); }
  smash(x, y, z) { for (let i = 0; i < 24; i++) { const a = rand() * 6.28, s = rand() * 3; this.emit(5, x, y + .05, z, cos(a) * s, 1 + rand() * 2.5, sin(a) * s, .02 + rand() * .03, 1 + rand()); } for (let i = 0; i < 30; i++) this.ember(x, y, z, 2.4); }
  ember(x, y, z, s = .6) { this.emit(2, x + (rand() - .5) * .6, y + rand() * .4, z + (rand() - .5) * .6, (rand() - .5) * s, .8 + rand() * 1.7, (rand() - .5) * s, .012 + rand() * .014, .8 + rand() * 1.5, { g: -.5, drag: .9 }); }
  update(dt, fires, cam) {
    const t = U.uTime.value, { a, b } = this; let n = 0;
    for (let i = 0; i < N; i++) { const p = this.p[i]; if (!(p.life > 0)) { b[4 * i + 1] = 0; continue; } p.life -= dt; if (p.life <= 0) { b[4 * i + 1] = 0; if (p.home) this.mote(); continue; }
      if (p.home) { p.vx = sin(t * .7 + p.seed * 40) * .16; p.vz = cos(t * .6 + p.seed * 31) * .16; p.vy = sin(t * .9 + p.seed * 17) * .07; } else { const k = exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.g * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt; const fl = p.k === 0 || p.k > 3.5 ? .01 : -1; if (fl > 0 && p.y < fl) { p.y = fl; p.vy *= -.25; p.vx *= .5; p.vz *= .5; }
      a[4 * i] = p.x; a[4 * i + 1] = p.y; a[4 * i + 2] = p.z; const u = p.life / p.max; b[4 * i] = p.size; b[4 * i + 1] = p.home ? max(.0001, sin(u * PI) * (.25 + .75 * max(0, sin(t * 1.3 + p.seed * 50)))) : p.k === 3 ? sin(min(1, u) * PI) : max(.001, u); b[4 * i + 2] = p.k; b[4 * i + 3] = p.seed; }
    this.g.attributes.position.needsUpdate = this.g.attributes.inf.needsUpdate = true; const A = this.fa.array, B = this.fb.array;
    for (const f of fires) { if (!f.hot) continue; const k = f.k; if (rand() < dt * 16 * k) this.ember(f.x, f.y, f.z); if (rand() < dt * 3 * k) this.emit(3, f.x, f.y + .9, f.z, (rand() - .5) * .3, .9, (rand() - .5) * .3, .35, 2.4, { g: 0, drag: .3, grow: .7 }); for (let j = 0; j < 8 && n < 40; j++, n++) { const r = j ? .42 * (1 + (j % 3) * .2) : 0, an = j * 2.4; A.set([f.x + cos(an) * r, f.y - .02, f.z + sin(an) * r, (j ? .55 : .95) * (.6 + .4 * k)], n * 4); B.set([(j ? .55 + .2 * sin(j * 5 + t * 3) : 1.35) * k, j * .37 + f.s, min(1, k * 1.2), 0], n * 4); } }
    this.fg.instanceCount = n; this.fa.needsUpdate = this.fb.needsUpdate = true;
  }
}
