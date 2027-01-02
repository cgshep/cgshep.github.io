// The garden: sky, ground, brick, glasshouse, planting and the long grass.
import * as THREE from 'three';
import { U, LIB, LIT, NG, MOON, mat, mesh, geometry } from './gfx.js';

export const rnd = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hyp = Math.hypot, abs = Math.abs, max = Math.max, min = Math.min;
const sstep = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

export function plan(L) { // distance queries on the garden plan
  const sd = (s, x, z) => { if (s[0] === 'disc') return hyp(x - s[1], z - s[2]) - s[3]; const a = abs(x - s[1]) - s[3], b = abs(z - s[2]) - s[4]; return hyp(max(a, 0), max(b, 0)) + min(max(a, b), 0); };
  const stone = (x, z) => { let d = 1e9; for (const s of L.stone) d = min(d, sd(s, x, z)); return d; };
  const block = (x, z) => { let d = 1e9; for (const s of L.block) d = min(d, sd(s, x, z)); return d; };
  const edge = (x, z) => min(L.HX - abs(x), L.HZ - abs(z));
  // gentle swell in the lawns, dead flat on stone
  const height = (x, z) => { const k = sstep(.1, 1.6, stone(x, z)) * sstep(.2, 1.5, edge(x, z)); return k * (.055 * Math.sin(x * .71 + 1.3) * Math.cos(z * .63) + .03 * Math.sin(x * 1.7 + z * 1.1)); };
  const grad = (f, x, z) => { const e = .05, gx = f(x + e, z) - f(x - e, z), gz = f(x, z + e) - f(x, z - e), l = hyp(gx, gz) || 1; return [gx / l, gz / l]; };
  return { sd, stone, block, edge, height, grad, L };
}

const PACK = `vec3 k = texture2D(pack, vUv).rgb; `;
export function buildWorld(A, scene, Q) {
  const L = A.layout, P = plan(L), T = k => ({ value: A[k] }), W = { P }; U.tNoise.value = A.noise; U.tBeam.value = A.beam; A.beam.wrapS = A.beam.wrapT = THREE.ClampToEdgeWrapping;
  const add = (m, o) => { scene.add(m); Object.assign(m, o); return m; };
  const depthMat = (map, cut) => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: cut, side: THREE.DoubleSide });
  const samp = 'uniform sampler2D map, pack;\n';

  // ---- sky
  const sky = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({
    name: 'sky', uniforms: { ...U }, depthWrite: false, depthFunc: THREE.LessEqualDepth,
    vertexShader: `varying vec3 vD; void main(){ vec4 q = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vD = transpose(mat3(viewMatrix)) * (q.xyz / q.w); gl_Position = vec4(position.xy, 1., 1.); }`,
    fragmentShader: LIB + `varying vec3 vD;
void main(){ vec3 d = normalize(vD); vec3 c = skyGrad(d); float m = dot(d, MD);
  vec3 q = d * 150., i = floor(q), f = fract(q) - .5; float s = h21(i.xy + i.z * 17.3); c += step(.9875, s) * vec3(.85, .92, 1.) * smoothstep(.30, .0, length(f)) * (.06 + .5 * fract(s * 913.7)) * smoothstep(.02, .35, d.y) * (1. - .9 * smoothstep(.55, 1., m));
  float ang = acos(clamp(m, -1., 1.)); vec3 u = normalize(cross(vec3(0., 1., 0.), MD)), w = cross(MD, u); vec2 mp = vec2(dot(d, u), dot(d, w)) / .0195;
  float disc = smoothstep(1., .93, length(mp)) * step(0., m); float mare = texture2D(tNoise, mp * .16 + vec2(.31, .62)).r * .7 + texture2D(tNoise, mp * .4).b * .3;
  c = mix(c, vec3(1.25, 1.22, 1.12) * mix(.34, 1.1, smoothstep(.30, .62, mare)) * (1. - .25 * dot(mp, mp)), disc);
  if (d.y > 0.){ vec2 p = d.xz / (d.y + .16); float t = uTime * .0011; vec2 wp = texture2D(tNoise, p * .021 + t).rg - .5;
    float n = texture2D(tNoise, p * .043 + wp * .10 + vec2(t * 1.5, t)).r * .58 + texture2D(tNoise, p * .12 - wp * .16 + vec2(t * 3., 0.)).g * .30 + texture2D(tNoise, p * .37 + vec2(t * 6., t)).b * .15;
    float a = smoothstep(.49, .74, n) * smoothstep(.0, .22, d.y); float lit = pow(max(m, 0.), 9.) * 1.1 + pow(max(m, 0.), 90.) * 2.4;
    vec3 cc = uSkyH * .62 + uMoonG * (.10 + lit * mix(1., .30, smoothstep(.55, .85, n))); c = mix(c, cc, a * .90); }
  gl_FragColor = vec4(mix(fogCol(d), c, smoothstep(-.02, .16, d.y)), 1.); }` }));
  sky.frustumCulled = false; sky.renderOrder = 5; add(sky);

  // ---- ground
  const seg = 110, gg = new THREE.PlaneGeometry(130, 130, seg, seg); gg.rotateX(-Math.PI / 2); { const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { // bunch the grid inside the walls
    const f = v => { const a = abs(v) / 65; return Math.sign(v) * (a < .72 ? a / .72 * 24 : 24 + (a - .72) / .28 * 60); }; const x = f(p.getX(i)), z = f(p.getZ(i)); p.setXYZ(i, x, P.edge(x, z) > 0 ? P.height(x, z) : 0, z); } gg.computeVertexNormals(); }
  const gmat = mat({
    name: 'ground', uniforms: { gMap: T('ground'), sC: T('stone_c'), sN: T('stone_n'), tC: T('turf_c'), tN: T('turf_n'), dC: T('soil_c'), dN: T('soil_n') },
    fpre: 'uniform sampler2D gMap, sC, sN, tC, tN, dC, dN;',
    frag: `vec2 gu = (vW.xz + 24.) / 48.; gu.y = 1. - gu.y; vec3 g = texture2D(gMap, clamp(gu, .002, .998)).rgb; if (abs(vW.x) > 24. || abs(vW.z) > 24.) g = vec3(0., .7, 1.);
vec2 p = vec2(vW.x, -vW.z); vec3 nz = texture2D(tNoise, p * .043).rgb; vec3 s = texture2D(sC, p / 1.8).rgb, sk = texture2D(sN, p / 1.8).rgb; float sl = lum(s);
vec3 t = texture2D(tC, p / 1.7).rgb, tk = texture2D(tN, p / 1.7).rgb, d = texture2D(dC, p / 1.35 + .3).rgb, dk = texture2D(dN, p / 1.35 + .3).rgb;
float gap = smoothstep(.075, .028, sl); float st = smoothstep(.42, .62, g.r + (sl - .07) * 1.5 * (1. - abs(g.r * 2. - 1.)));
float so = smoothstep(.35, .65, g.g + (lum(d) - .05) * 1.2); vec3 e = mix(t, d, so), ek = mix(tk, dk, so);
float moss = gap * smoothstep(.40, .62, nz.g) * .85; s = mix(s * mix(.82, 1.12, nz.r), vec3(.030, .046, .014) * (.5 + 6. * sl), moss);
float wet = smoothstep(.44, .66, nz.r * .62 + nz.b * .38 + gap * .10) * st; float pool = smoothstep(.72, .95, wet + gap * .22);
alb = mix(e, s, st); vec3 kk = mix(ek, sk, st); alb *= mix(1., .48, wet); ro = mix(kk.b, mix(.34, .10, pool), wet);
vec2 mm = (kk.xy * 2. - 1.) * mix(1.25, .9, st) * (1. - .8 * pool); N = normalize(N + vec3(mm.x, 0., -mm.y)); ao = g.b * mix(1., mix(.45, 1., smoothstep(.02, .10, sl)), st);
#ifdef WAKE
#endif` });
  W.ground = add(new THREE.Mesh(gg, gmat), { name: 'ground', receiveShadow: true }); W.ground.frustumCulled = false; W.ground.matrixAutoUpdate = false;

  // ---- masonry and joinery
  const tex = (name, c, n, o = {}) => mat({ name, defines: { VCOL: 1, ...(o.defines || {}) }, uniforms: { map: T(c), pack: T(n) }, fpre: samp, frag: PACK + `alb = texture2D(map, vUv).rgb; N = nmap(N, vW, vUv, k.xy, ${o.ns || '1.0'}); ro = k.b; ` + (o.frag || ''), ...(o.p || {}) });
  const brick = tex('brick', 'brick_c', 'brick_n', { ns: '1.25', frag: `vec2 q = vec2(vW.x + vW.z, vW.y); vec3 z = texture2D(tNoise, q * .037).rgb, y = texture2D(tNoise, q * .19 + .4).rgb;
alb *= mix(.55, 1.22, z.r) * mix(vec3(1.), vec3(.84, .88, .95), smoothstep(.45, .7, z.g)); float damp = vC.g * smoothstep(.15, .75, y.r + vC.g * .35); alb = mix(alb, vec3(.040, .060, .020) * (.45 + 7. * lum(alb)), damp * .80); ro = mix(ro, .42, damp * .6);` });
  const stone = tex('mossy', 'mossy_c', 'mossy_n', { frag: `float u = smoothstep(.35, .95, N.y) * smoothstep(.38, .62, texture2D(tNoise, vW.xz * .21 + vW.y * .1).g); alb = mix(mix(vec3(lum(alb)), alb, .5) * .85, vec3(.040, .060, .022), u * .55); ro = mix(ro, .9, u);` });
  const timber = tex('timber', 'plank_c', 'plank_n', { frag: `alb *= .62 * mix(.7, 1.15, texture2D(tNoise, vW.xy * .09 + vW.z * .07).r);` });
  const slate = tex('slate', 'slate_c', 'slate_n', { frag: `ro *= .62; alb *= .55;` });
  for (const [n, m] of [['walls', brick], ['stone', stone], ['timber', timber], ['slate', slate]]) add(mesh(A, n, m));
  const white = mat({ name: 'white', defines: { VCOL: 1 }, frag: `float z = texture2D(tNoise, vec2(vW.x + vW.z * .7, vW.y) * .31).g, y = texture2D(tNoise, vec2(vW.x - vW.z, vW.y * 2.) * 1.3).b; alb = vec3(.56, .57, .51) * mix(.62, 1.05, z); float r = smoothstep(.60, .74, y * .7 + z * .35); alb = mix(alb, vec3(.14, .062, .030), r * .85); alb = mix(alb, vec3(.07, .09, .045), smoothstep(.9, .2, vW.y) * .45); ro = mix(.42, .85, r);` });
  add(mesh(A, 'gh_frame', white));
  add(mesh(A, 'sign', mat({ name: 'sign', uniforms: { map: T('sign_c'), pack: T('sign_n') }, fpre: samp, frag: PACK + `alb = texture2D(map, vUv).rgb; N = nmap(N, vW, vUv, k.xy, 1.3); ro = k.b; me = .12;` })));

  // ---- scanned props, one atlas
  const propMat = d => mat({ name: 'props', defines: { VCOL: 1, ...d }, uniforms: { map: T('props_c'), pack: T('props_n') }, fpre: samp, frag: PACK + `alb = texture2D(map, vUv).rgb; N = nmap(N, vW, vUv, k.xy, 1.); ro = k.b; me = vC.g; tr = vC.b * .8; ao = 1.;` }); W.props = propMat(); W.inHand = propMat({ INHAND: 1 });
  for (const z of ['mid', 'sw', 'se', 'ne', 'nw', 'gh']) add(mesh(A, 'props_' + z, W.props));
  W.gateL = add(new THREE.Group()); W.gateR = add(new THREE.Group()); W.gateL.position.set(-1.55, 0, L.HZ + .2); W.gateR.position.set(1.55, 0, L.HZ + .2);
  for (const [g, n] of [[W.gateL, 'gate_l'], [W.gateR, 'gate_r']]) { const q = new THREE.Group(), m = mesh(A, n, W.props, { moving: true }); q.scale.set(1.04, 1.05, 1.04); q.position.x = -g.position.x; q.add(m); g.add(q); }
  add(mesh(A, 'topiary', tex('box', 'box', 'box_n', { ns: '1.1', frag: `alb *= mix(.55, 1.1, texture2D(tNoise, vUv * .7).r); tr = .35; ro = .55;` })));

  // ---- glass
  const glass = new THREE.ShaderMaterial({ name: 'glass', uniforms: { ...U, map: T('glass') }, transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 col; varying vec3 vW, vN; varying vec2 vUv; varying vec4 vC; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normal; vUv = uv; vC = col; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: LIB + LIT + `uniform sampler2D map; uniform float uGlass; varying vec3 vW, vN; varying vec2 vUv; varying vec4 vC;
void main(){ vec4 t = texture2D(map, vUv * vec2(1., .9) + vec2(vC.g, 0.)); vec3 V = normalize(cameraPosition - vW), N = normalize(vN); if (dot(N, V) < 0.) N = -N; float f = .04 + .96 * pow(1. - max(dot(N, V), 0.), 5.); f *= .9;
  float a = sat(t.a * .62 + .05); vec3 c = lit(vW, N, t.rgb, .6, 0., 1., .9) * a + skyGrad(reflect(-V, N)) * f; c += vec3(1., .83, .55) * uGlass * (.10 + 1.1 * t.a) * (.75 + .5 * vC.r);
  float al = sat(a + f); vec3 d = vW - cameraPosition; float l = length(d); d /= l; float T = fogT(cameraPosition, d, l); gl_FragColor = vec4(c * T + fogCol(d) * (1. - T) * al, al); }` });
  W.glass = add(mesh(A, 'gh_glass', glass, { cast: false })); W.glass.renderOrder = 12;
  W.floodGlass = []; const lampMat = new THREE.ShaderMaterial({ name: 'bulb', uniforms: U, side: THREE.DoubleSide, vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `uniform float uGlass; void main(){ gl_FragColor = vec4(mix(vec3(.02, .024, .03), vec3(26., 21., 14.), uGlass), 1.); }` });
  for (const p of L.props) if (p.m === 'flood') { const g = new THREE.Group(), m = mesh(A, 'flood_glass', lampMat, { cast: false, moving: true }); g.position.set(...p.p); g.rotation.y = p.r; g.scale.setScalar(p.s); g.add(m); add(g); }

  // ---- pond
  const water = new THREE.ShaderMaterial({ name: 'water', uniforms: U, vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: LIB + LIT + `varying vec3 vW; float hh(vec2 p){ return texture2D(tNoise, p * .11 + uTime * .006).g + .6 * texture2D(tNoise, p * .31 - uTime * .011).b; }
void main(){ vec2 p = vW.xz; float e = .05, h0 = hh(p); vec3 N = normalize(vec3((h0 - hh(p + vec2(e, 0.))) * .55, 1., (h0 - hh(p + vec2(0., e))) * .55)), V = normalize(cameraPosition - vW), R = reflect(-V, N); R.y = abs(R.y);
  float f = .02 + .98 * pow(1. - max(dot(N, V), 0.), 5.); float scum = smoothstep(.60, .70, texture2D(tNoise, p * .16 + .2).r * .6 + texture2D(tNoise, p * .9).b * .4);
  float r = length(p); vec2 q = p + R.xz / max(R.y, .05) * .7; float occ = smoothstep(.20, .42, length(p + normalize(R.xz + 1e-4) * clamp(-dot(p, normalize(R.xz + 1e-4)), 0., 2.)));
  vec3 c = lit(vW, N, vec3(.006, .010, .008), .08, 0., smoothstep(1.85, 1.3, r) * .5 + .5, 0.) * .5 + skyGrad(R) * f * mix(.15, 1., occ) * 1.3; c = mix(c, lit(vW, vec3(0., 1., 0.), vec3(.050, .085, .018), .8, 0., 1., .2), scum * .85); gl_FragColor = vec4(haze(c, vW), 1.); }` });
  add(mesh(A, 'water', water, { cast: false }));

  // ---- leaves: alpha-tested cards with translucency
  const leafy = (name, map, pack, body, o = {}) => { const m = mat({ name, defines: { VCOL: 1, ...(o.defines || {}) }, uniforms: { map: T(map), ...(pack ? { pack: T(pack) } : {}) }, side: THREE.DoubleSide, alphaToCoverage: Q.msaa > 0, vpre: o.vpre || '', vert: o.vert || '', fpre: samp,
    frag: `vec4 t = texture2D(map, vUv); t.a *= smoothstep(.10, .42, abs(dot(normalize(cross(dFdx(vW), dFdy(vW))), normalize(cameraPosition - vW)))); al = (t.a - .42) / max(fwidth(t.a), 1e-4) + .5; if (al < .35) discard; al = sat(al); alb = t.rgb; ro = .58; tr = .75; ` + body }); return m; };
  const sway = `float gs = texture2D(tNoise, w.xz * .021 + uTime * vec2(.017, .011)).r; vec3 sw = vec3(sin(uTime * 1.3 + w.x * .9 + w.y) , .25 * sin(uTime * 2.1 + w.z * 1.7), cos(uTime * 1.1 + w.z * .8)) * (.25 + gs); `;
  const ivy = add(mesh(A, 'ivy', leafy('ivy', 'ivy', 'ivy_n', `vec3 k = texture2D(pack, vUv).rgb; N = nmap(N, vW, vUv, k.xy, .9); alb *= mix(.55, 1.15, texture2D(tNoise, (vW.xy + vW.z) * .11).r); ao = vC.r; ro = .42;`, { vert: sway + `w.xyz += n * sw.x * .012;` })));
  ivy.customDepthMaterial = depthMat(A.ivy, .5);
  const bark = (n, t) => mat({ name: n, uniforms: { map: T(t) }, fpre: samp, frag: `alb = texture2D(map, vUv).rgb; float h = lum(alb); vec2 b = vec2(dFdx(h), dFdy(h)) * 9.; N = normalize(N - (b.x * normalize(dFdx(vW)) + b.y * normalize(dFdy(vW))) * .8); ro = .8; alb = mix(alb, vec3(.05, .07, .025), smoothstep(.45, .7, texture2D(tNoise, vW.xy * .4).g) * smoothstep(2.4, .2, vW.y) * .7);` });
  add(mesh(A, 'tree_trunk', bark('trunk', 'bark_t'))); add(mesh(A, 'tree_branch', bark('branch', 'bark_b')));
  const tl = add(mesh(A, 'tree_leaf', leafy('leaf', 'leaf', null, `ao = vC.r; alb *= mix(.7, 1.15, vC.b); tr = .9;`, { vert: sway + `w.xyz += sw * .05 * vC.g;` }))); tl.customDepthMaterial = depthMat(A.leaf, .45);

  // ---- weeds and border plants, merged per chunk
  const R = rnd(41), chunks = new Map(), kinds = ['f_nettle_a', 'f_dock_a', 'f_dock_b', 'f_dandy', 'f_dandy_b', 'f_fern_a', 'f_fern_b', 'f_balm_a', 'f_balm_b'], G = Object.fromEntries(kinds.map(k => [k, geometry(A, k)]));
  const weed = (k, x, z, s = 1) => { if (P.block(x, z) < .1 || P.edge(x, z) < .1) return; const key = Math.floor((x + 20) / 10) + ',' + Math.floor((z + 22) / 11); (chunks.get(key) || chunks.set(key, []).get(key)).push([k, x, z, s * (.75 + R() * .5), R() * 6.283, R()]); };
  const border = (n, f) => { for (let i = 0; i < n; i++) { const a = (i + R()) / n, [x, z] = f(a), c = Math.sin(x * .9 + z * 1.3) + Math.sin(x * .37 - z * .6) * 1.2; if (abs(x) < 2.2 && abs(z) > 20) continue; const r = R(); weed(c > .55 ? (r < .8 ? 'f_nettle_a' : 'f_dock_a') : c > -.5 ? (r < .45 ? 'f_fern_b' : r < .6 ? 'f_fern_a' : 'f_balm_a') : (r < .4 ? 'f_balm_b' : r < .6 ? 'f_dock_b' : r < .85 ? 'f_nettle_a' : 'f_fern_b'), x, z); } };
  const D = Q.weeds, ho = () => .28 + R() * .95;
  border(84 * D | 0, a => [-19.9 + 39.8 * a, L.HZ - ho()]); border(70 * D | 0, a => [-19.9 + 39.8 * a, -L.HZ + ho()]); border(88 * D | 0, a => [L.HX - ho(), -21.5 + 43 * a]); border(88 * D | 0, a => [-L.HX + ho(), -21.5 + 43 * a]);
  for (let i = 0; i < 150 * D; i++) { const x = (R() - .5) * 38, z = (R() - .5) * 42, d = P.stone(x, z); if (d > .05 && d < .55) weed(R() < .5 ? 'f_dock_b' : R() < .6 ? 'f_dandy' : 'f_dandy_b', x, z, .95); }
  for (let i = 0; i < 9; i++) { const a = R() * 6.28; weed(R() < .6 ? 'f_fern_a' : 'f_nettle_a', 11.5 + Math.cos(a) * .95, 11.2 + Math.sin(a) * .95, .8); }
  for (const [x, z] of [[10.85, -8.62], [11.2, -8.55], [12.0, -8.66], [12.35, -8.6]]) weed('f_dock_b', x, z, 1); // (kept off the boxes by the block test)
  const wm = leafy('weeds', 'weeds', null, `ao = vC.r; alb *= mix(.75, 1.1, vC.b); ro = .5; tr = .85;`, { vert: sway + `w.xyz += sw * .07 * vC.g; w.y -= abs(sw.x) * .01 * vC.g;` }), wd = depthMat(A.weeds, .5);
  for (const list of chunks.values()) {
    let nv = 0, ni = 0; for (const q of list) { nv += G[q[0]].userData.n; ni += G[q[0]].userData.t * 3; }
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2), col = new Uint8Array(nv * 4), idx = new Uint32Array(ni); let v = 0, i = 0;
    for (const [k, x, z, s, a, tint] of list) { const g = G[k], n = g.userData.n, p = g.attributes.position.array, q = g.attributes.normal.array, c = Math.cos(a), t = Math.sin(a), y = P.height(x, z) - .01, ii = g.index.array, cc = g.attributes.col.array; uv.set(g.attributes.uv.array, v * 2);
      for (let j = 0; j < ii.length; j++) idx[i++] = ii[j] + v;
      for (let j = 0; j < n; j++) { const X = p[3 * j] * s, Z = p[3 * j + 2] * s, o = (v + j); pos[3 * o] = x + X * c + Z * t; pos[3 * o + 1] = y + p[3 * j + 1] * s; pos[3 * o + 2] = z - X * t + Z * c; nor[4 * o] = q[4 * j] * c + q[4 * j + 2] * t; nor[4 * o + 1] = q[4 * j + 1]; nor[4 * o + 2] = -q[4 * j] * t + q[4 * j + 2] * c; col[4 * o] = cc[4 * j]; col[4 * o + 1] = cc[4 * j + 1]; col[4 * o + 2] = tint * 255; col[4 * o + 3] = 255; } v += n; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true)); g.setAttribute('col', new THREE.BufferAttribute(col, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
    const m = add(new THREE.Mesh(g, wm)); m.castShadow = true; m.customDepthMaterial = wd; m.matrixAutoUpdate = false; m.name = 'weeds';
  }

  // ---- labels staked beside the fuses
  const lg = []; W.labelMat = tex('label', 'label', 'plank_n', { defines: {}, frag: `ro = .7; alb *= .8;` });
  // ---- trees beyond the wall: path-traced cards
  { const pos = [], uv = [], ix = [], Rt = rnd(5); const card = (x, z, h, cell) => { const d = hyp(x, z), rx = z / d, rz = -x / d, w = h * 1.103 / 2, fl = Rt() < .5 ? -1 : 1, b = pos.length / 3, y = -.085 * h, u = (cell % 3) / 3, v = cell < 3 ? .5 : 0, e = .004;
      pos.push(x - rx * w, y, z - rz * w, x + rx * w, y, z + rz * w, x + rx * w, y + h, z + rz * w, x - rx * w, y + h, z - rz * w); const a = u + e, c = u + 1 / 3 - e, [l, r] = fl > 0 ? [a, c] : [c, a]; uv.push(l, v, r, v, r, v + .453, l, v + .453); ix.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2); };
    for (const [x, z, h] of [[-15, -36, 14], [-3.5, -41, 12], [9, -34, 15], [19, -39, 13], [28, -31, 14], [-27, -31, 15], [-9, -50, 15], [3, -52, 14]]) card(x, z, h, Rt() * 2 | 0);
    for (const [x, z, h] of [[31, -16, 13], [34, -3, 15], [29, 8, 12], [36, 17, 15], [-31, -17, 14], [-35, -5, 13], [-30, 9, 14], [-36, 19, 15]]) card(x, z, h, 2 + (Rt() * 2 | 0));
    for (const [x, z, h] of [[-17, 37, 14], [-8.5, 42, 12], [6.5, 41, 13], [16, 35, 14], [27, 32, 14], [-28, 32, 13]]) card(x, z, h, 4 + (Rt() * 2 | 0));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); A.trees.wrapS = A.trees.wrapT = THREE.ClampToEdgeWrapping;
    const m = add(new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'trees', uniforms: { ...U, map: T('trees') }, alphaToCoverage: Q.msaa > 0, vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`, fragmentShader: LIB + `uniform sampler2D map; varying vec2 vUv; varying vec3 vW; void main(){ vec4 t = texture2D(map, vUv); float a = (t.a - .38) / max(fwidth(t.a), 1e-4) + .5; if (a < .3) discard; vec3 d = vW - cameraPosition; float l = length(d); d /= l; float T = fogT(cameraPosition, d, l * .62); gl_FragColor = vec4(t.rgb * .16 * T + fogCol(d) * (1. - T), sat(a)); }` }))); m.frustumCulled = false; }
  // the hedge across the lane, seen through the gate
  { const g = new THREE.BoxGeometry(70, 2.6, 1.4, 1, 1, 1); g.translate(0, 1.3, L.HZ + 9); const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / .55, p.getY(i) / .55); add(new THREE.Mesh(g, tex('hedge', 'box', 'box_n', { defines: {}, frag: `ao = smoothstep(-.2, 1.6, vW.y); tr = .3;` }))); }
  W.meadow = new Meadow(A, P, scene, Q);
  return W;
}

// -------------------------------------------------------------------------------------------------- long grass
class Meadow {
  constructor(A, P, scene, Q) {
    const R = rnd(97), step = Q.grass, tile = 2.5, tiles = new Map(), L = P.L; let n = 0;
    for (let z = -L.HZ + .5; z < L.HZ - .4; z += step) for (let x = -L.HX + .5; x < L.HX - .4; x += step) {
      const X = x + (R() - .5) * step * 1.3, Z = z + (R() - .5) * step * 1.3, sd = P.stone(X, Z) + (Math.sin(X * 3.1 + Z) + Math.sin(Z * 2.7 - X * 1.3)) * .05, ed = P.edge(X, Z); if (sd < .02 || P.block(X, Z) < .05 || hyp(X - 2.32, Z - 18.35) < .74) continue;   // (kept clear in front of the sign) if (ed < 1.15 && R() > ed * .42) continue;
      const patch = .5 + .5 * Math.sin(X * .55 + 1.7 * Math.sin(Z * .31)) * Math.cos(Z * .47 + Math.sin(X * .23)), k = (.56 + .44 * sstep(.05, 1.1, sd)) * (.72 + .5 * patch) * (.85 + R() * .32); const key = Math.floor((X + 20) / tile) + 64 * Math.floor((Z + 22) / tile);
      (tiles.get(key) || tiles.set(key, []).get(key)).push(X, P.height(X, Z) - .015, Z, R() * 6.283, k, .9 + R() * .4, patch * .75 + R() * .25, R()); n++;
    }
    this.tiles = [...tiles.values()].map(a => { const d = new Float32Array(a); let cx = 0, cz = 0; const c = d.length / 8; for (let i = 0; i < c; i++) { cx += d[8 * i]; cz += d[8 * i + 2]; } return { d, c, x: cx / c, z: cz / c }; }); this.count = n; this.Q = Q;
    const mt = this.mat = new THREE.ShaderMaterial({ name: 'grass', uniforms: { ...U, map: { value: A.meadow } }, side: THREE.DoubleSide, alphaToCoverage: Q.msaa > 0,
      vertexShader: LIB + `attribute vec4 col, iA, iB; uniform vec4 uPush[${NG + 1}]; uniform float uWind; varying vec2 vUv; varying vec3 vL, vW, vN, vTint; varying vec4 vF;
void main(){ float c = cos(iA.w), s = sin(iA.w); vec3 p = position * vec3(iB.y, iB.x, iB.y); p.xz = vec2(p.x * c + p.z * s, -p.x * s + p.z * c); vec3 n = normal; n.xz = vec2(n.x * c + n.z * s, -n.x * s + n.z * c); vec3 w = p + iA.xyz; float b = col.g * iB.x;
  float g = texture2D(tNoise, iA.xz * .019 + uTime * vec2(.021, .013)).r, g2 = texture2D(tNoise, iA.xz * .071 + uTime * vec2(.05, .02)).g; float a = (smoothstep(.35, .75, g) * .30 + .03 + (g2 - .5) * .12) * uWind; vec2 wd = vec2(.83, .55); w.xz += wd * a * b + vec2(sin(uTime * 2.7 + iB.w * 6.3 + w.x), cos(uTime * 2.3 + iB.w * 9.)) * .018 * b; w.y -= a * a * b * .6;
  for (int i = 0; i < ${NG + 1}; i++){ vec4 q = uPush[i]; if (q.w <= 0.) continue; vec2 d = w.xz - q.xy; float l = length(d); if (l > q.z) continue; float f = 1. - l / q.z; f = f * f * (3. - 2. * f) * q.w; vec2 u = d / (l + .05); float sh = i > 0 ? sin(uTime * 31. + iB.w * 40.) * .10 : 0.; w.xz += (u * (.42 + sh) + vec2(-u.y, u.x) * sh) * f * b; w.y -= f * b * .34; n.xz += u * f * .7; }
  n = normalize(n); vW = w; vN = n; vUv = uv; vec4 q = uMoonM * vec4(w + vec3(0., .05, 0.), 1.); float ms = (step(q.z - .0009, unpackRGBAToDepth(texture2D(tMoonS, q.xy + vec2(.0009, .0004)))) + step(q.z - .0009, unpackRGBAToDepth(texture2D(tMoonS, q.xy - vec2(.0008, .0007))))) * .5; if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) ms = 1.;
  float ao = col.r * mix(.75, 1., iB.z); vec3 V = normalize(cameraPosition - w); float back = pow(max(dot(-V, MD), 0.), 3.);
  vL = mix(uAmbG, uAmbS, .5 + .5 * n.y) * ao * 1.15 + uMoonC * ms * ao * (.10 + .30 * max(dot(n, MD), 0.) + .62 * back * col.g) / PI * 1.7 + glows(w, n, .75) * mix(.55, 1.25, ao) / PI * 1.3;
  for (int i = 0; i < 3; i++){ vec3 l = uL[i].xyz - w; float d2 = dot(l, l), r2 = uL[i].w * uL[i].w; if (d2 < r2){ float k = 1. - d2 / r2; vL += uLC[i] * k * k / (d2 + .15) * (.35 + .65 * max(dot(n, normalize(l)), 0.)) * ao / PI; } }
  vTint = mix(vec3(.80, .92, .62), vec3(1.16, 1.02, .66), iB.z * .55 + iB.w * .45) * (.72 + .45 * iB.w); vec3 d = w - cameraPosition; float t = length(d); d /= t; float T = fogT(cameraPosition, d, t); vF = vec4(fogCol(d) * (1. - T), T); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: LIB + LIT + `uniform sampler2D map; varying vec2 vUv; varying vec3 vL, vW, vN, vTint; varying vec4 vF;
void main(){ vec4 t = texture2D(map, vUv); float al = 1.; if (vUv.x > .5){ al = (t.a - .40) / max(fwidth(t.a), 1e-4) + .5; if (al < .35) discard; } vec3 alb = t.rgb * vTint; vec3 c = alb * vL; vec3 N = normalize(vN);
  if (uTorchC.x > 0.){ vec3 e = spotE(vW, N, uTorchM, tTorchS, uTorchP, uTorchC, .0004, .0016); vec3 l = normalize(uTorchP - vW); c += alb * e * (.30 + .62 * abs(dot(N, l))) * smoothstep(.0, .5, vW.y + .12) / PI; }
  if (uFloodC.x > 0.){ vec3 e = spotE(vW, N, uFloodM, tFloodS, uFloodP, uFloodC, .0009, .0016); vec3 l = normalize(uFloodP - vW); c += alb * e * (.42 + .5 * abs(dot(N, l))) * smoothstep(.0, .5, vW.y + .05) / PI; }
  gl_FragColor = vec4(c * vF.a + vF.rgb, sat(al)); }` });
    this.lods = ['tuft_a', 'tuft_b', 'tuft_m', 'tuft_f'].map((k, i) => { const src = geometry(A, k), cap = [1500, 1500, 5200, 9000][i], g = new THREE.InstancedBufferGeometry(); for (const a of ['position', 'normal', 'uv', 'col']) g.setAttribute(a, src.attributes[a]); g.setIndex(src.index); const iA = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), iB = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); iA.setUsage(THREE.DynamicDrawUsage); iB.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', iA); g.setAttribute('iB', iB); g.instanceCount = 0; const m = new THREE.Mesh(g, mt); m.frustumCulled = false; m.name = 'grass' + i; m.matrixAutoUpdate = false; scene.add(m); return { g, iA, iB, cap, n: 0, m }; });
    this.last = new THREE.Vector4(1e9); this.fr = new THREE.Frustum(); this.M = new THREE.Matrix4(); this.sp = new THREE.Sphere(new THREE.Vector3(), 2.2);
  }
  update(cam, force) {
    const p = cam.position, e = cam.matrixWorld.elements, yaw = Math.atan2(e[8], e[10]); let dy = yaw - this.last.w; dy = Math.abs(Math.atan2(Math.sin(dy), Math.cos(dy))); if (!force && dy < .05 && hyp(p.x - this.last.x, p.z - this.last.z) < .35 && abs(p.y - this.last.y) < .5) return; this.last.set(p.x, p.y, p.z, yaw);
    this.fr.setFromProjectionMatrix(this.M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const l of this.lods) l.n = 0; const { near, mid, far } = this.Q, [a, b, m, f] = this.lods;
    for (const t of this.tiles) { const d = hyp(t.x - p.x, t.z - p.z); if (d > far) continue; this.sp.center.set(t.x, .4, t.z); this.sp.radius = 2.9; if (!this.fr.intersectsSphere(this.sp)) continue; const D = t.d;
      const all = d > near + 2 && d < mid - 2 ? m : d > mid + 2 ? f : null; for (let i = 0; i < t.c; i++) { const o = 8 * i; let l = all; if (!l) { const q = hyp(D[o] - p.x, D[o + 2] - p.z); l = q < near ? (D[o + 7] < .5 ? a : b) : q < mid ? m : f; } if (l === f && (i & 1)) continue; if (l.n >= l.cap) continue; const k = 4 * l.n++, x = l.iA.array, y = l.iB.array; x[k] = D[o]; x[k + 1] = D[o + 1]; x[k + 2] = D[o + 2]; x[k + 3] = D[o + 3]; y[k] = D[o + 4]; y[k + 1] = D[o + 5]; y[k + 2] = D[o + 6]; y[k + 3] = D[o + 7]; } }
    for (const l of this.lods) { l.g.instanceCount = l.n; for (const q of [l.iA, l.iB]) { q.clearUpdateRanges(); q.addUpdateRange(0, l.n * 4); q.needsUpdate = true; } }
  }
}
