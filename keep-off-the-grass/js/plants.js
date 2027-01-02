// Evenlight. A climber bred to face the window. The lantern is the lure; the canes do the work.
// Each plant: one arched stem with a papery lantern, six bramble canes, a clod of torn turf. All of it is instanced and bent on the GPU.
import * as THREE from 'three';
import { U, LIB, LIT, NG, geometry } from './gfx.js';
import { rnd } from './world.js';

const MAX = 24, ARMS = 6, hyp = Math.hypot, { sin, cos, min, max, abs, PI, exp, atan2 } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t), damp = (a, b, k, dt) => b + (a - b) * exp(-k * dt), turn = (a, b) => atan2(sin(b - a), cos(b - a));
export const REACH = 1.72;

const SPINE = /* glsl */`
attribute vec2 tk; attribute vec4 iA, iB, iC; // base xyz + azimuth | length, angle0, curl, hook | girth, phase, sideways, state (0 live .. 1 withered, 2+ burning)
float ang(float u){ return iB.y + iB.z * u + iB.w * u * u * u + .10 * sin(u * 6. - uTime * 1.9 + iC.y) * u * (1. - .8 * min(iC.w, 1.)) + .24 * sin(u * 11. + iC.y * 3.) * (1. - u * .6); }
float lat(float u){ return iC.z * u * u + .22 * sin(u * 8. + iC.y * 5.) + .20 * sin(u * 5. + uTime * 1.3 + iC.y * 1.7) * u; }
vec3 dirOf(float a, float l){ return vec3(sin(a) * cos(l), cos(a), sin(a) * sin(l)); }
void spine(float t, out vec3 P, out vec3 T, out vec3 N, out vec3 B){
  vec3 p = vec3(0.); float dt = t / 9.; for (int i = 0; i < 9; i++){ float u = (float(i) + .5) * dt; p += dirOf(ang(u), lat(u)); } p *= dt * iB.x;
  float a = ang(t), l = lat(t); T = dirOf(a, l); N = vec3(cos(a) * cos(l), -sin(a), cos(a) * sin(l)); B = cross(T, N);
  float c = cos(iA.w), s = sin(iA.w); mat3 R = mat3(c, 0., s, 0., 1., 0., -s, 0., c); P = R * p; T = R * T; N = R * N; B = R * B; }
vec3 bend(vec3 q, float t, out vec3 T, out vec3 N, out vec3 B){ vec3 P; spine(t, P, T, N, B); P += (N * q.x + B * q.y + T * q.z) * iC.x; P += iA.xyz; P.y = max(P.y, iA.y + .012 + abs(q.x + q.y) * .25); return P; }
`;
const stemAngle = (B, C, u, t) => B[1] + B[2] * u + B[3] * u * u * u + .10 * sin(u * 6 - t * 1.9 + C[1]) * u * (1 - .8 * min(C[3], 1)) + .24 * sin(u * 11 + C[1] * 3) * (1 - u * .6), stemLat = (C, u, t) => C[2] * u * u + .22 * sin(u * 8 + C[1] * 5) + .20 * sin(u * 5 + t * 1.3 + C[1] * 1.7) * u;
function tip(A, B, C, t, out) { let x = 0, y = 0, z = 0; for (let i = 0; i < 9; i++) { const u = (i + .5) / 9, a = stemAngle(B, C, u, t), l = stemLat(C, u, t); x += sin(a) * cos(l); y += cos(a); z += sin(a) * sin(l); } const k = B[0] / 9, c = cos(A[3]), s = sin(A[3]); return out.set(A[0] + (x * c - z * s) * k, A[1] + y * k, A[2] + (x * s + z * c) * k); }

export class Plants {
  constructor(A, scene, P, Q, hooks) {
    this.P = P; this.h = hooks; this.list = []; this.R = rnd(1234); this.t = 0; this.lure = null; this.scene = scene; this.crowd = []; this.Q = Q; this.calm = 0;
    const inst = (name, cap, mat, depth) => { const src = geometry(A, name), g = new THREE.InstancedBufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index); const at = ['iA', 'iB', 'iC'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.castShadow = true; m.customDepthMaterial = depth; m.name = name; m.matrixAutoUpdate = false; scene.add(m); return { g, at, m, cap, n: 0 }; };
    const uni = { ...U, map: { value: A.plant }, pack: { value: A.plant_n } };
    const cane = new THREE.ShaderMaterial({ name: 'cane', uniforms: uni, side: THREE.DoubleSide, alphaToCoverage: Q.msaa > 0,
      vertexShader: LIB + SPINE + `varying vec3 vW, vN; varying vec2 vUv, vK; varying float vS; void main(){ vec3 T, N, B; vec3 w = bend(position, tk.x, T, N, B); vN = N * normal.x + B * normal.y + T * normal.z; vW = w; vUv = uv; vK = tk; vS = iC.w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: LIB + LIT + `uniform sampler2D map, pack; varying vec3 vW, vN; varying vec2 vUv, vK; varying float vS;
void main(){ vec4 t = texture2D(map, vUv); float al = 1.; bool leaf = vK.y > .5 && vK.y < 1.5; if (leaf){ al = (t.a - .42) / max(fwidth(t.a), 1e-4) + .5; if (al < .35) discard; }
  vec3 N = normalize(vN); if (!gl_FrontFacing && leaf) N = -N; vec3 k = texture2D(pack, vUv).rgb; if (vK.y < 1.5) N = nmap(N, vW, vUv, k.xy, leaf ? .8 : 1.5); vec3 alb = t.rgb; float tr = leaf ? .8 : .05, ro = leaf ? .62 : .32;
  if (!leaf) alb = mix(alb * mix(vec3(1.25, 1.0, .75), vec3(.75, 1., .70), smoothstep(.05, .7, vK.x)), vec3(.16, .030, .040), .25 + .35 * smoothstep(.55, 1., vK.x)); if (vK.y > 1.5) alb = mix(vec3(.17, .030, .030), vec3(.62, .46, .26), smoothstep(2.35, 2.95, vK.y));
  float w = min(vS, 1.); alb = mix(alb, vec3(lum(alb)) * vec3(.62, .46, .30), w * .85); ro = mix(ro, .85, w); vec3 em = vec3(0.);
  if (vS > 1.5){ float q = texture2D(tNoise, vUv * vec2(2.3, 3.7) + vec2(0., uTime * .05)).g, b = vS - 2.; alb *= mix(1., .06, smoothstep(0., .4, b)); em = vec3(1., .22, .03) * 9. * smoothstep(.50, .66, q) * smoothstep(0., .15, b) * smoothstep(1., .55, b) * (.6 + .4 * sin(uTime * 23. + vW.y * 9.)); }
  gl_FragColor = vec4(haze(lit(vW, N, alb, ro, 0., mix(.45, 1., smoothstep(.0, .5, vW.y)), tr) + em, vW), sat(al)); }` });
    const cd = new THREE.ShaderMaterial({ uniforms: uni, side: THREE.DoubleSide, vertexShader: LIB + SPINE + `varying vec2 vUv, vZ; varying float vL; void main(){ vec3 T, N, B; vec3 w = bend(position, tk.x, T, N, B); vUv = uv; vL = tk.y; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); vZ = gl_Position.zw; }`, fragmentShader: `#include <packing>
uniform sampler2D map; varying vec2 vUv, vZ; varying float vL; void main(){ if (vL > .5 && vL < 1.5 && texture2D(map, vUv).a < .5) discard; gl_FragColor = packDepthToRGBA(.5 * vZ.x / vZ.y + .5); }` });
    this.arm = inst('arm', MAX * ARMS, cane, cd); this.armLo = inst('arm_lo', MAX * ARMS * 2 + 60, cane, cd); this.stem = inst('stem', MAX + 40, cane, cd);

    // lantern: iA = position + yaw, iB = lean x, lean z, scale, open | iC = glow, anger, state, seed
    const PETAL = `attribute vec3 hk; attribute vec4 iA, iB, iC; varying vec3 vW, vN; varying vec2 vUv; varying vec3 vK; varying vec4 vI;
vec3 rot(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1. - c); }
vec3 husk(out vec3 n){ vec3 p = position; n = normal; float o = iB.w; if (hk.z < .5 && o > 0.){ vec3 d = vec3(sin(hk.y), 0., cos(hk.y)), ax = vec3(-d.z, 0., d.x), h = d * .115 - vec3(0., .105, 0.); float s = smoothstep(.28, 1., hk.x), a = o * 1.55 * s * (.85 + .25 * sin(hk.y * 3. + iC.w * 9.)); p = h + rot(p - h, ax, a); p += d * o * .035 * s; n = rot(n, ax, a); }
  if (hk.z > .5){ p.xz *= 1. + .35 * o; p.y -= .03 * o * step(1.1, hk.z); } float fl = 1. + .012 * sin(uTime * 3.1 + iC.w * 40. + hk.y * 2.); p.xz *= fl; float c = cos(iA.w), s = sin(iA.w); mat3 R = mat3(c, 0., s, 0., 1., 0., -s, 0., c); p = R * p; n = R * n; vec3 up = normalize(vec3(iB.x, 1., iB.y)), ax = normalize(vec3(up.z, 1e-5, -up.x)); float a = acos(clamp(up.y, -1., 1.)); p = rot(p, ax, a); n = rot(n, ax, a); return p * iB.z + iA.xyz; }`;
    const hu = { ...U, map: { value: A.husk }, pack: { value: A.husk_n } };
    const husk = new THREE.ShaderMaterial({ name: 'husk', uniforms: hu, side: THREE.DoubleSide, alphaToCoverage: Q.msaa > 0, vertexShader: LIB + PETAL + `void main(){ vec3 n, w = husk(n); vW = w; vN = n; vUv = uv; vK = hk; vI = iC; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: LIB + LIT + `uniform sampler2D map, pack; varying vec3 vW, vN; varying vec2 vUv; varying vec3 vK; varying vec4 vI;
void main(){ vec3 V = normalize(cameraPosition - vW), N = normalize(vN); float g = vI.x * (1. + .10 * sin(uTime * 2.3 + vI.w * 31.) + .05 * sin(uTime * 17. + vI.w * 11.)); vec3 gc = glowCol(vI.y); float al = 1.; vec3 c;
  if (vK.z > .5){ float tip = smoothstep(1.3, 2., vK.z); vec3 hot = mix(gc, vec3(1., .74, .38), .35 * (1. - vI.y)); c = hot * g * mix(4.6, 10., tip) * (.35 + .65 * pow(max(dot(N, V), 0.), .7)) + lit(vW, N, vec3(.22, .07, .03), .25, 0., 1., .3); }
  else { vec4 t = texture2D(map, vUv); al = (t.a - .5) / max(fwidth(t.a), 1e-4) + .5; if (al < .35) discard; vec3 k = texture2D(pack, vUv).rgb; vec3 Nf = gl_FrontFacing ? N : -N; vec3 M = nmap(Nf, vW, vUv, k.xy, 1.2); float dead = clamp(vI.z, 0., 1.); vec3 alb = t.rgb * mix(1., .45, dead);
    float th = pow(max(abs(dot(N, V)), .0), 1.4); c = lit(vW, M, alb, .52, 0., 1., .75); c += gc * g * k.b * k.b * (.12 + .82 * th) * mix(vec3(1.), t.rgb * 1.9, .55) * (gl_FrontFacing ? 1. : 1.55); }
  if (vI.z > 1.5){ float b = vI.z - 2.; c *= mix(1., .05, smoothstep(0., .35, b)); c += vec3(1., .25, .04) * 8. * smoothstep(.5, .7, texture2D(tNoise, vUv * 3. + uTime * .07).g) * smoothstep(0., .1, b) * smoothstep(1., .5, b); }
  gl_FragColor = vec4(haze(c, vW), sat(al)); }` });
    const hd = new THREE.ShaderMaterial({ uniforms: hu, side: THREE.DoubleSide, vertexShader: LIB + PETAL + `varying vec2 vZ; void main(){ vec3 n, w = husk(n); vUv = uv; vK = hk; vW = w; vN = n; vI = iC; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); vZ = gl_Position.zw; }`, fragmentShader: `#include <packing>
uniform sampler2D map; varying vec2 vUv, vZ; varying vec3 vK; void main(){ if (vK.z < .5 && texture2D(map, vUv).a < .5) discard; gl_FragColor = packDepthToRGBA(.5 * vZ.x / vZ.y + .5); }` });
    this.husk = inst('husk', MAX + 60, husk, hd);
    const clod = new THREE.ShaderMaterial({ name: 'clod', uniforms: { ...U, map: { value: A.soil_c }, pack: { value: A.soil_n } }, vertexShader: LIB + `attribute vec4 col, iA, iB, iC; varying vec3 vW, vN; varying vec2 vUv; varying float vO; void main(){ float c = cos(iA.w), s = sin(iA.w); vec3 p = position * vec3(iB.x, iB.y, iB.x); p.xz = vec2(p.x * c + p.z * s, -p.x * s + p.z * c); vec3 n = normal; n.xz = vec2(n.x * c + n.z * s, -n.x * s + n.z * c); vW = p + iA.xyz; vN = n; vUv = uv + iA.w; vO = col.r; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      fragmentShader: LIB + LIT + `uniform sampler2D map, pack; varying vec3 vW, vN; varying vec2 vUv; varying float vO; void main(){ vec3 a = texture2D(map, vUv * .8).rgb * .7, k = texture2D(pack, vUv * .8).rgb; gl_FragColor = vec4(haze(lit(vW, nmap(normalize(vN), vW, vUv, k.xy, 1.8), a, .72, 0., vO, 0.), vW), 1.); }` });
    this.clod = inst('clod', MAX + 8, clod, null); this.clod.m.castShadow = false; this.v = new THREE.Vector3(); this.fr = new THREE.Frustum(); this.M4 = new THREE.Matrix4(); this.sp = new THREE.Sphere();
  }

  quad(x, z) { return (x < 0 ? 0 : 1) + (z < 0 ? 0 : 2); }
  free(x, z, m = .3) { const P = this.P; return P.stone(x, z) > m && P.block(x, z) > .45 && P.edge(x, z) > .45; }
  spot(q, far) { const P = this.P, R = this.R; for (let i = 0; i < 60; i++) { const x = (q & 1 ? 1 : -1) * (2 + R() * 17.4), z = (q & 2 ? 1 : -1) * (1.8 + R() * 19.6); if (this.free(x, z, .6) && (!far || hyp(x - far.x, z - far.z) > far.r)) return [x, z]; } return [(q & 1 ? 1 : -1) * 17, (q & 2 ? 1 : -1) * 10]; }
  add(q, x, z, o = {}) {
    if (this.list.length >= MAX) return null; const R = this.R, seed = R(); const p = { q, x, z, st: 'under', t: 0, yaw: R() * 6.28, vx: 0, vz: 0, seed, g: 0, glow: 0, red: 0, open: 0, cool: 0, lost: 0, aim: null, know: 0, far: 0, hang: { x: 0, z: 0, vx: 0, vz: 0 }, size: .92 + R() * .22, head: null, dead: 0, wob: R() * 9, wx: x, wz: z, wt: 0,
      arms: Array.from({ length: ARMS }, (_, i) => ({ az: i / ARMS * 2 * PI + (R() - .5) * .6, az0: i / ARMS * 2 * PI + (R() - .5) * .6, L: 1.25 + R() * .45, l: 1, a: .9, b: 1.2, c: .2, s: (R() - .5) * 1.1, ph: R() * 6.28, k: 4 + R() * 3 })), stem: { l: 2.45 + R() * .3, a: -.1, b: .25, c: 2.5, s: (R() - .5) * .5 }, ...o }; this.list.push(p); return p;
  }
  /** Keep `n` plants hunting in quarter q; newcomers arrive over the wall. */
  stock(q, n, player) { let c = 0; for (const p of this.list) if (p.q === q && !p.dead && p.st !== 'sleep' && !p.path) c++; while (c < n && this.list.length < MAX) { let [x, z] = this.spot(q, player && { x: player.x, z: player.z, r: 11 }); this.add(q, x, z); c++; } }
  /** Sleepers: dark, folded into the grass, dangerous only to the touch. Torchlight makes their lanterns shine. */
  bed(q, n, player) { for (let c = this.list.filter(p => p.q === q && p.st === 'sleep').length; c < n && this.list.length < MAX - 3; c++) for (let k = 0; k < 20; k++) { const [x, z] = this.spot(q, { x: player.x, z: player.z, r: 5.5 }), d = this.P.stone(x, z); if (d > 4.5 && this.R() < .6) continue; if (this.list.some(p => p.st === 'sleep' && hyp(p.x - x, p.z - z) < 2.7)) continue; this.add(q, x, z, { st: 'sleep', g: 1, shine: 0 }); break; } }
  alive(q) { return this.list.reduce((s, p) => s + (!p.dead && p.st !== 'sleep' && !p.path && (q === undefined || p.q === q)), 0); }

  set(p, st) { p.st = st; p.t = 0; }
  // what a plant wants: fire first, then the torch, then footsteps close by
  sense(p, G, dt) {
    const pl = G.player; let best = null, w = 0; if (this.lure) { best = this.lure; w = 3; const d = hyp(pl.x - p.x, pl.z - p.z); if (G.torch && d < 9) { best = pl; w = 4; } }
    for (const f of G.fires) { const d = hyp(f.x - p.x, f.z - p.z); if (d < 24) { const s = 5 - d * .05; if (s > w) { w = s; best = f; } } }
    const d = hyp(pl.x - p.x, pl.z - p.z), lit = G.torch && d < 27, near = (d < (pl.moving ? 3.4 : 2.0) && pl.surf === 'grass') || (p.g > .6 && d < 1.95); if (!G.hidden && (lit || near)) { const s = lit ? 3.5 - d * .03 : 3; if (s > w) { w = s; best = pl; } }
    if (p.path && d < 5) best = pl; if (best) { const lead = best === pl ? min(.7, d * .16) : 0; p.aim = { x: best.x + (pl.vx || 0) * lead, z: best.z + (pl.vz || 0) * lead, who: best }; p.know = 1; p.lost = 0; } else if (p.aim) { p.lost += dt; p.aim.who = null; if (p.lost > 4.5 || hyp(p.aim.x - p.x, p.aim.z - p.z) < .8) { p.aim = null; } } p.know = damp(p.know, p.aim ? 1 : 0, 2, dt);
  }
  step(p, dt, G) { // burrowing: steer over the lawn, slide along stone
    const P = this.P, pl0 = G.player; let tx, tz, sp; if (p.aim) { tx = p.aim.x; tz = p.aim.z; sp = (p.aim.who === pl0 ? (G.torch ? 3.05 : 2.3) : p.aim.who ? 3.1 : 1.6) + G.level * .2 + (this.lure ? .8 : 0); } else { p.wt -= dt; if (p.wt <= 0 || hyp(p.wx - p.x, p.wz - p.z) < .6) { [p.wx, p.wz] = this.spot(p.q); p.wt = 6 + this.R() * 6; } tx = p.wx; tz = p.wz; sp = .55; }
    let dx = tx - p.x, dz = tz - p.z; const d = hyp(dx, dz) || 1; p.far = d; dx /= d; dz /= d; const a = sin(this.t * 1.7 + p.seed * 20) * .35; [dx, dz] = [dx * cos(a) - dz * sin(a), dx * sin(a) + dz * cos(a)]; if (p.aim && d < .5) sp *= d;
    for (const o of this.list) if (o !== p && !o.dead) { const ex = p.x - o.x, ez = p.z - o.z, e = hyp(ex, ez); if (e < 1.5 && e > .01) { const k = (1.5 - e) * 1.5; dx += ex / e * k; dz += ez / e * k; } }
    p.vx = damp(p.vx, dx * sp, 4, dt); p.vz = damp(p.vz, dz * sp, 4, dt);
    for (const [f, m] of [[P.stone, .32], [P.block, .5], [P.edge, .5]]) { const s = f(p.x, p.z); if (s < m + .25) { const [gx, gz] = P.grad(f, p.x, p.z), v = p.vx * gx + p.vz * gz; if (v < 0) { p.vx -= gx * v; p.vz -= gz * v; } if (s < m) { p.x += gx * (m - s) * min(1, dt * 9); p.z += gz * (m - s) * min(1, dt * 9); } } }
    p.x += p.vx * dt; p.z += p.vz * dt; if (abs(p.x) < 1.7) p.x = (p.q & 1 ? 1 : -1) * 1.9;
  }
  update(dt, G) {
    this.t += dt; const pl = G.player, t = this.t, list = this.list; this.held = null;
    for (let i = list.length - 1; i >= 0; i--) { const p = list[i]; p.t += dt; p.cool = max(0, p.cool - dt); const dP = hyp(pl.x - p.x, pl.z - p.z); p.d = dP;
      if (!p.dead && p.st !== 'sleep' && !p.demo) this.sense(p, G, dt); let grow = 0, glow = .30, red = 0, open = 0, pose = 'rest'; const toP = atan2(pl.z - p.z, pl.x - p.x), aimA = p.aim ? atan2(p.aim.z - p.z, p.aim.x - p.x) : toP;
      for (const f of G.fires) if (!p.dead && f.hot && hyp(f.x - p.x, f.z - p.z) < 1.55) { if (p.st === 'under') this.set(p, 'rise'); this.kill(p, 'burn'); this.h.sound('burn', p); }
      switch (p.st) {
        case 'sleep': { grow = 1; pose = 'sleep'; const fx = -sin(pl.yaw), fz = -cos(pl.yaw), c = dP > .1 ? ((p.x - pl.x) * fx + (p.z - pl.z) * fz) / dP : 1, lit = G.torch && dP < 13 && c > .86 ? 1 - dP / 15 : 0; p.shine = damp(p.shine || 0, lit, lit > (p.shine || 0) ? 7 : 3, dt); glow = p.shine * .62; if (dP < (pl.surf === 'grass' ? 1.2 : .9) && !G.grace && !G.hidden) { p.quick = 1; this.set(p, 'rise'); p.yaw = toP; p.aim = { x: pl.x, z: pl.z, who: pl }; this.h.rise(p); } } break;
        case 'under': if (!p.path) this.step(p, dt, G); else if (dP < 7.5 && !G.hidden) { this.set(p, 'rise'); p.yaw = toP; this.h.rise(p, true); } grow = 0; glow = p.aim ? .55 : .26; { const near = !p.path && p.aim?.who === pl && dP < (pl.surf === 'grass' ? 1.5 : REACH - .12) && dP > .45, other = p.aim && p.aim.who && p.aim.who !== pl && (p.far < 1.2 || (this.lure && (p.far < 5 || hyp(p.vx, p.vz) < .7) && p.t > 1.4 + p.seed * 2.5)) && !p.path; if ((near && !G.grace && this.busy(pl) < 3) || other) { this.set(p, 'rise'); p.yaw = aimA; p.cool = .25; this.h.rise(p); } } break;
        case 'rise': grow = p.quick ? 1 : ease(clamp(p.t / .62)); glow = .9; if (p.t > (p.quick ? .22 : .62)) { this.set(p, p.quick && dP < REACH ? 'rear' : 'up'); if (p.st === 'rear') this.h.sound('hiss', p); p.cool = min(p.cool, .1); } break;
        case 'up': if (p.demo) { p.cool = 2; p.aim = { x: pl.x, z: pl.z, who: null }; if (p.t > 4.6) { p.demo = 0; p.aim = null; this.set(p, 'sink'); this.h.sound('sink', p); } } grow = 1; glow = .85; pose = 'up'; p.yaw += turn(p.yaw, aimA) * min(1, dt * 2.2); if (p.aim?.who === pl && dP < REACH && p.cool <= 0 && !G.grace) { this.set(p, 'rear'); this.h.sound('hiss', p); } else if (!p.path && ((p.aim?.who === pl && dP > REACH + .55) || (p.aim && p.aim.who !== pl && p.far > 1.9 && !this.lure) || !p.aim) && p.t > 1.1 && !p.demo) { this.set(p, 'sink'); this.h.sound('sink', p); } if (p.aim) p.far = hyp(p.aim.x - p.x, p.aim.z - p.z); break;
        case 'rear': grow = 1; pose = 'rear'; glow = 1.5; red = 1; open = ease(clamp(p.t / .5)); p.yaw += turn(p.yaw, toP) * min(1, dt * 5); if (p.t > (p.quick ? .55 : .74) - G.level * .03) { p.quick = 0; this.set(p, 'strike'); this.h.sound('lash', p); } break;
        case 'strike': grow = 1; pose = 'strike'; glow = 1.8; red = 1; open = 1; if (p.t > .17 && !p.hit) { p.hit = 1; if (dP < REACH + .12 && abs(turn(p.yaw, toP)) < .95 && !G.grace) { this.set(p, 'hold'); p.tick = 0; this.h.hit(p, true); } } if (p.st === 'strike' && p.t > .55) { this.set(p, 'up'); p.hit = 0; p.cool = .75; } break;
        case 'hold': grow = 1; pose = 'hold'; glow = 1.7; red = 1; open = .8; this.held = p; p.hit = 0; p.tick += dt; if (p.tick > 1.15) { p.tick = 0; this.h.hit(p, false); } if (dP > REACH + .6 || G.grace) { this.set(p, 'up'); p.cool = 1.2; } break;
        case 'sink': grow = 1 - ease(clamp(p.t / .7)); glow = .5; if (p.t > .7) this.set(p, 'under'); break;
        case 'cut': grow = 1 - .9 * ease(clamp((p.t - .9) / 1.6)); pose = 'thrash'; glow = 0; if (p.t > 7) { list.splice(i, 1); continue; } break;
        case 'burn': grow = 1 - .75 * ease(clamp((p.t - 2.2) / 1.6)); pose = 'thrash'; glow = 1.2 * clamp(1 - p.t / 2.4); red = 1; open = 1; if (p.t > 4.4) { list.splice(i, 1); continue; } break;
      }
      p.g = (p.st === 'rise' && !p.quick) || p.st === 'sink' || p.dead ? grow : damp(p.g, grow, 12, dt); p.glow = damp(p.glow, glow, 5, dt); p.red = damp(p.red, red, 7, dt); p.open = damp(p.open, open, 9, dt); this.pose(p, pose, dt, toP);
    }
    for (const c of this.crowd) { c.glow = damp(c.glow, this.lure || c.gone ? 0 : c.max, .8, dt); }
  }
  busy(pl) { let n = 0; for (const p of this.list) if (!p.dead && !/under|sink|sleep/.test(p.st) && p.d < 2.6) n++; return n; }
  /** brambles underfoot */
  tangled(pl) { for (const p of this.list) if (!p.dead && p.g > .4 && hyp(p.x - pl.x, p.z - pl.z) < 1.45) return true; return false; }
  pose(p, k, dt, toP) { const t = this.t; for (let i = 0; i < ARMS; i++) { const r = p.arms[i]; let az = p.yaw * 0 + r.az0, l = r.L, a = .62, b = 1.5, c = -.35, s = r.s, sp = r.k * .8; const face = turn(az, p.yaw), front = cos(face);
      if (k === 'sleep') { a = 1.22 + .05 * sin(t * .5 + r.ph); b = .42; c = -.05; l *= .92; sp = 3; }
      if (k === 'up') { a = .55 + .15 * sin(t * .9 + r.ph); b = 1.35; c = -.25; az += face * .12; l *= 1.02; }
      if (k === 'rear') { a = .16 + .2 * (1 - front); b = .55; c = -1.25; az += face * .45; l *= 1.1; sp = 7; s = 0; }
      if (k === 'strike') { az += face * .82; a = .78; b = 1.05 + .25 * sin(r.ph); c = .05; l *= 1.38; sp = 22; s = 0; }
      if (k === 'hold') { az += face * .7; a = .70 + .1 * sin(t * 6 + r.ph); b = .9; c = 1.7 + .4 * sin(t * 4 + r.ph * 2); l *= 1.22; s = sin(r.ph) * 1.6; sp = 10; }
      if (k === 'thrash') { const q = exp(-p.t * 1.1); a = mix(1.42, .5 + .8 * sin(t * 13 + r.ph), q); b = mix(.25, 1.2 * sin(t * 9 + r.ph * 3), q); c = mix(.1, .8 * cos(t * 11 + r.ph), q); s = r.s + sin(t * 10 + r.ph) * q; sp = 14; }
      r.az += turn(r.az, az) * min(1, dt * sp); r.l = damp(r.l, l, sp, dt); r.a = damp(r.a, a, sp, dt); r.b = damp(r.b, b, sp, dt); r.c = damp(r.c, c, sp, dt); r.s2 = damp(r.s2 ?? s, s, sp, dt); }
    const m = p.stem; let L = m.l, a = -.16, b = .30, c = 2.45, sp = 4; if (k === 'sleep') { a = .42; b = .85; c = 1.5; L *= .60; sp = 4; } if (k === 'rear') { a = -.34; b = .1; c = 2.9; L *= 1.06; } if (k === 'strike') { a = .30; b = .55; c = 1.9; sp = 14; } if (k === 'hold') { a = .12 + .1 * sin(t * 5); b = .5; c = 2.3; sp = 8; } if (k === 'thrash') { const q = exp(-p.t * .9); a = mix(.9, .5 * sin(t * 11), q); b = mix(.5, 1.1 * sin(t * 8), q); c = .3; L *= p.st === 'burn' ? 1 : .46; sp = p.t < .05 ? 999 : 10; }
    m.a1 = damp(m.a1 ?? a, a, sp, dt); m.b1 = damp(m.b1 ?? b, b, sp, dt); m.c1 = damp(m.c1 ?? c, c, sp, dt); m.l1 = p.st === 'cut' ? L : damp(m.l1 ?? L, L, sp, dt); }

  cut(pl, fx, fz) { let best = null, bs = 1e9; for (const p of this.list) { if (p.dead || p.g < .35) continue; const dx = p.x - pl.x, dz = p.z - pl.z, d = hyp(dx, dz); if (p.st === 'hold') { best = p; break; } if (d > 2.5) continue; const c = (dx * fx + dz * fz) / (d || 1); if (c < .45 && d > .8) continue; const s = d - c * .6; if (s < bs) { bs = s; best = p; } } if (!best) return null; this.kill(best, 'cut'); return best; }
  kill(p, how) { if (p.dead) return; p.dead = 1; p.st = how; p.t = 0; if (how === 'cut') { const q = this.head(p); const s = this.h.slash(); p.head = { x: q.x, y: q.y, z: q.z, vx: s[0] * 1.6 + (this.R() - .5), vy: 2.1, vz: s[1] * 1.6 + (this.R() - .5), yaw: this.R() * 6, lx: 0, lz: 0, wx: (this.R() - .5) * 9, wz: (this.R() - .5) * 9, rest: 0 }; } }
  head(p) { const m = p.stem, g = max(.02, p.g), y = this.P.height(p.x, p.z) - .05; return tip([p.x, y, p.z, p.yaw], [(m.l1 ?? m.l) * g * p.size, m.a1 ?? -.1, m.b1 ?? .3, (m.c1 ?? 2.4) + (1 - g) * 5], [g, p.seed * 6.28, m.s, 0], U.uTime.value, this.v).clone(); }

  put(I, A, B, C) { if (I.n >= I.cap) return; const k = 4 * I.n++; I.at[0].array.set(A, k); I.at[1].array.set(B, k); I.at[2].array.set(C, k); }
  /** Write instances, lights and grass pushers for this frame. */
  draw(cam, dt, pushers) {
    const sets = [this.arm, this.armLo, this.stem, this.husk, this.clod], t = U.uTime.value, c = cam.position, glows = []; for (const s of sets) s.n = 0; this.fr.setFromProjectionMatrix(this.M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const near = this.Q.armNear;
    for (const p of this.list) { const y = this.P.height(p.x, p.z), d = hyp(p.x - c.x, p.z - c.z), g = p.g; if (p.st === 'under' || g < .15) { const sp = hyp(p.vx, p.vz); pushers.push([p.x, p.z, .78, min(1, .35 + sp * .4), d]); }
      if (p.st === 'under') { const f = .8 + .2 * sin(t * 5 + p.seed * 30); glows.push([p.x, y + .20, p.z, p.glow * 1.5 * f, p.red, d]); if (g < .02) continue; }
      const st = p.st === 'cut' ? clamp(p.t / 1.6) : p.st === 'burn' ? 2 + clamp(p.t / 3.4) : 0, S = p.size; this.sp.center.set(p.x, .9, p.z); this.sp.radius = 2.4; const vis = this.fr.intersectsSphere(this.sp) || d < 6; if (!p.dead) pushers.push([p.x, p.z, p.st === 'sleep' ? .5 : 1.15 * g, p.st === 'sleep' ? .55 : .9, d]);
      const head = p.head, tp = head ? null : this.head(p); if (tp) { const h = p.hang; const ax = (tp.x - (h.px ?? tp.x)) / max(dt, .008), az = (tp.z - (h.pz ?? tp.z)) / max(dt, .008); h.px = tp.x; h.pz = tp.z; h.vx += (-h.x * 34 - h.vx * 2.4 - clamp(ax, -6, 6) * 3.2) * dt; h.vz += (-h.z * 34 - h.vz * 2.4 - clamp(az, -6, 6) * 3.2) * dt; h.x = clamp(h.x + h.vx * dt, -.9, .9); h.z = clamp(h.z + h.vz * dt, -.9, .9); if (p.st !== 'under' && p.glow > .02) glows.push([tp.x, tp.y - .22 * S, tp.z, p.glow * (.55 + .5 * g), p.red, d]); }
      if (head) { if (!head.rest) { head.vy -= 9.8 * dt; head.x += head.vx * dt; head.y += head.vy * dt; head.z += head.vz * dt; head.lx += head.wx * dt; head.lz += head.wz * dt; const fl = this.P.height(head.x, head.z) + .13; if (head.y < fl) { head.y = fl; head.vy *= -.32; head.vx *= .55; head.vz *= .55; head.wx *= .5; head.wz *= .5; if (abs(head.vy) < .35) head.rest = 1; } } const gl = .75 * exp(-p.t * 1.5); if (gl > .02) glows.push([head.x, head.y, head.z, gl, .6, d]); }
      if (!vis) continue; const lo = d > near; for (let i = 0; i < ARMS; i++) { const r = p.arms[i], gg = clamp(g * 1.25 - i * .04), e = .10; if (gg <= .02) continue; this.put(lo ? this.armLo : this.arm, [p.x + cos(r.az) * e, y - .03, p.z + sin(r.az) * e, r.az], [r.l * gg * S, r.a * (.4 + .6 * gg), r.b, r.c + (1 - gg) * 3.4], [min(1, .35 + gg) * S * 1.12, r.ph, r.s2 ?? 0, st]); }
      const m = p.stem; if (g > .03) this.put(this.stem, [p.x, y - .05, p.z, p.yaw], [(m.l1 ?? m.l) * g * S, m.a1 ?? -.1, m.b1 ?? .3, (m.c1 ?? 2.4) + (p.dead ? 0 : (1 - g) * 5)], [min(1, .4 + g) * S, p.seed * 6.28, m.s, st]);
      const gs = p.dead ? clamp(1 - (p.t - 5.4) / 1.4) : 1; if (head) this.put(this.husk, [head.x, head.y + .1, head.z, head.yaw], [clamp(head.lx, -3, 3), clamp(head.lz, -3, 3), 1.22 * S * max(.001, gs), .25], [.9 * exp(-p.t * 1.5), .6, clamp(p.t / 2), p.seed]); else if (g > .1) this.put(this.husk, [tp.x, tp.y + .01, tp.z, p.yaw + p.seed * 6], [p.hang.x, p.hang.z, 1.22 * S * clamp(g * 1.3) * max(.001, gs), p.open], [p.glow, p.red, p.st === 'burn' ? st : p.st === 'sleep' ? .75 : 0, p.seed]);
      if (g > .05) this.put(this.clod, [p.x, y - .03, p.z, p.seed * 9], [S * (.5 + .5 * clamp(g * 2)), clamp(g * 2) * 1.05, 0, 0], [0, 0, 0, 0]); }
    for (const q of this.crowd) { if (q.glow < .01) continue; this.sp.center.set(q.x, 1.2, q.z); this.sp.radius = 1.8; if (!this.fr.intersectsSphere(this.sp)) continue; const d = hyp(q.x - c.x, q.z - c.z), sw = sin(t * .8 + q.s * 9), A = [q.x, 0, q.z, q.yaw + sw * .1], B = [q.h, -.14, .3, 2.4], C = [1, q.s * 6.28, .3, 0]; this.put(this.stem, A, B, C); for (let i = 0; i < 4; i++) this.put(this.armLo, [q.x, 0, q.z, i * 1.57 + q.s * 5], [1.4, .55, 1.4, -.2], [1.1, q.s * 9 + i, .3, 0]); const h = tip(A, B, C, t, this.v); this.put(this.husk, [h.x, h.y, h.z, q.s * 6], [sw * .08, .05 * sin(t * 1.1 + q.s * 20), 1.25, 0], [q.glow, .15, 0, q.s]); glows.push([h.x, h.y - .2, h.z, q.glow * .8, .1, d]); }
    for (const s of sets) { s.g.instanceCount = s.n; for (const a of s.at) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * 4); a.needsUpdate = true; } s.m.visible = s.n > 0; }
    glows.sort((a, b) => a[5] - b[5]); const n = min(NG, glows.length); for (let i = 0; i < n; i++) { const q = glows[i]; U.uG.value[i].set(q[0], q[1], q[2], q[3]); U.uGR.value[i] = q[4]; } U.uGN.value = n; this.glows = glows;
  }
  /** lanterns crowding the lane outside the gate */
  gather(n) { const R = this.R; for (let i = 0; i < n; i++) this.crowd.push({ x: (R() - .5) * 9 * (i < 6 ? .55 : 1.5), z: this.P.L.HZ + 1.7 + R() * 5, h: 2.2 + R() * .7, yaw: -PI / 2 + (R() - .5), s: R(), glow: 0, max: .55 + R() * .4 }); }
  clear() { this.list.length = 0; this.lure = null; this.held = null; for (const c of this.crowd) c.gone = 0; }
}
