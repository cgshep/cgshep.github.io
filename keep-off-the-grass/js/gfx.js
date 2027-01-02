// Shared lighting model. Every surface in the garden is lit by the same few GLSL functions:
// moon (static shadow map), torch and glasshouse lamps (live shadow maps), three open flames, and the plants' own glow.
import * as THREE from 'three';

export const NG = 12;                       // how many lanterns can light their surroundings at once
const v3 = (x, y, z) => ({ value: new THREE.Vector3(x, y, z) });
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
export const MOON = new THREE.Vector3(-.383, .502, -.776).normalize();

export const U = {
  uTime: { value: 0 }, uMoonC: v3(.74, .94, 1.36), uAmbS: v3(.021, .032, .056), uAmbG: v3(.009, .011, .012),
  uFogC: v3(.0075, .0125, .0225), uFogM: v3(.016, .022, .034), uFogD: { value: .011 },
  uSkyH: v3(.0115, .0195, .0375), uSkyZ: v3(.0021, .0040, .0105), uMoonG: v3(.040, .052, .078),
  tMoonS: { value: white }, uMoonM: { value: new THREE.Matrix4() },
  tTorchS: { value: white }, uTorchM: { value: new THREE.Matrix4() }, uTorchP: v3(0, 0, 0), uTorchC: v3(0, 0, 0),
  tFloodS: { value: white }, uFloodM: { value: new THREE.Matrix4() }, uFloodP: v3(0, 2, -18), uFloodC: v3(0, 0, 0),
  tBeam: { value: white }, tNoise: { value: white },
  uL: { value: [0, 1, 2].map(() => new THREE.Vector4(0, -50, 0, 6)) }, uLC: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
  uG: { value: Array.from({ length: NG }, () => new THREE.Vector4(0, -50, 0, 0)) }, uGR: { value: new Array(NG).fill(0) }, uGN: { value: 0 },
  uPush: { value: Array.from({ length: NG + 1 }, () => new THREE.Vector4(0, 0, 1, 0)) },
  uWind: { value: 1 }, uGlass: { value: 0 },
};

export const LIB = /* glsl */`
#define PI 3.14159265
#define NG ${NG}
const vec3 MD = vec3(${MOON.toArray().map(x => x.toFixed(5)).join(',')});
uniform float uTime, uFogD; uniform vec3 uMoonC, uAmbS, uAmbG, uFogC, uFogM, uSkyH, uSkyZ, uMoonG;
uniform sampler2D tMoonS, tTorchS, tFloodS, tBeam, tNoise; uniform mat4 uMoonM, uTorchM, uFloodM;
uniform vec3 uTorchP, uTorchC, uFloodP, uFloodC; uniform vec4 uL[3]; uniform vec3 uLC[3];
uniform vec4 uG[NG]; uniform float uGR[NG]; uniform int uGN;
#include <packing>
float sat(float x){ return clamp(x, 0., 1.); }
float lum(vec3 c){ return dot(c, vec3(.3, .59, .11)); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// sky radiance without disc, stars or cloud: also used for reflections and haze
vec3 skyGrad(vec3 d){
  float h = sat(d.y), m = max(dot(d, MD), 0.), m2 = m * m, m8 = m2 * m2; m8 *= m8;
  return mix(uSkyH, uSkyZ, sqrt(h)) + uMoonG * (.22 * m2 * m2 + .55 * m8 * m8 * m8 + 1.3 * pow(m, 190.)) * smoothstep(-.12, .05, d.y);
}
vec3 fogCol(vec3 d){ float m = max(dot(d, MD), 0.); m *= m; return uFogC + uFogM * (m * m * .55 + pow(m, 9.) * .9); }
float fogT(vec3 ro, vec3 rd, float t){ float b = .30 * rd.y; return exp(-uFogD * exp(-.30 * ro.y) * (abs(b) < 1e-3 ? t : (1. - exp(-b * t)) / b)); }
vec3 glowCol(float r){ return mix(vec3(1., .46, .12), vec3(1., .13, .035), r); }
float cmpS(sampler2D s, vec2 uv, float z){ return step(z, unpackRGBAToDepth(texture2D(s, uv))); }
vec3 glows(vec3 p, vec3 n, float wrap){           // light shed by the lanterns themselves
  vec3 o = vec3(0.);
  for (int i = 0; i < NG; i++){ if (i >= uGN) break; vec3 l = uG[i].xyz - p; float d2 = dot(l, l); if (d2 > 42.) continue;
    float w = 1. - d2 / 42.; o += glowCol(uGR[i]) * uG[i].w * w * w / (d2 + .05) * (max(dot(n, l) * inversesqrt(d2 + 1e-4), 0.) * (1. - wrap) + wrap); }
  return o;
}
`;

export const LIT = /* glsl */`
float pcf(sampler2D s, vec3 q, float px){
  if (q.x < .002 || q.y < .002 || q.x > .998 || q.y > .998 || q.z > 1.) return 1.;
  float a = ign(gl_FragCoord.xy) * 6.2832; vec2 r = vec2(cos(a), sin(a)) * px, t = vec2(-r.y, r.x);
  return .25 * (cmpS(s, q.xy + r, q.z) + cmpS(s, q.xy - r * .55, q.z) + cmpS(s, q.xy + t * .8, q.z) + cmpS(s, q.xy - t * .35, q.z));
}
float moonSh(vec3 p, vec3 n){ vec4 q = uMoonM * vec4(p + n * .035, 1.); return pcf(tMoonS, q.xyz - vec3(0., 0., .0005), .0011); }
vec3 brdf(vec3 n, vec3 V, vec3 l, vec3 dif, vec3 f0, float a2, float r, float tr){
  float nl = dot(n, l); vec3 o = dif / PI * (max(nl, 0.) + tr * max(-nl, 0.));
  if (nl > 0.){ vec3 h = normalize(l + V); float nh = max(dot(n, h), 0.), lh = max(dot(l, h), .1), q = (nh * a2 - nh) * nh + 1.;
    o += min(a2 / (PI * q * q), 90.) * .25 / (lh * lh * (r + .5)) * nl * f0; }
  return o;
}
vec3 spotE(vec3 p, vec3 n, mat4 M, sampler2D S, vec3 P, vec3 C, float bias, float px){  // irradiance arriving from a shadowed spot, unattenuated by angle to n
  vec4 q = M * vec4(p + n * .012, 1.); if (q.w <= 0.) return vec3(0.); q.xyz /= q.w;
  if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return vec3(0.);
  vec3 l = P - p; float d2 = dot(l, l); float s = pcf(S, vec3(q.xy, q.z - bias), px);
  return C * s * texture2D(tBeam, q.xy).rgb / (d2 + 2.);   // softened close up, as an eye would adapt
}
vec3 lit(vec3 p, vec3 n, vec3 alb, float rough, float metal, float ao, float tr){
  vec3 V = normalize(cameraPosition - p); float nv = max(dot(n, V), .03); rough = clamp(rough, .07, 1.);
  vec3 f0 = mix(vec3(.04), alb, metal), dif = alb * (1. - metal); float a = rough * rough, a2 = max(a * a, .0009);
  vec3 c = dif * mix(uAmbG, uAmbS, n.y * .5 + .5) * ao * 3.14159 / PI;
  vec3 R = reflect(-V, n), F = f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.);
  c += F * skyGrad(normalize(mix(R, n, a * .6))) * mix(1., .35, rough) * ao * smoothstep(-.35, .25, R.y);
  float ms = moonSh(p, n); if (ms > 0.) c += uMoonC * ms * brdf(n, V, MD, dif, f0, max(a2, .0035), rough, tr);
#ifndef INHAND
  if (uTorchC.x > 0.){ vec3 e = spotE(p, n, uTorchM, tTorchS, uTorchP, uTorchC, .00035, .0016); if (e.x > 0.) c += e * brdf(n, V, normalize(uTorchP - p), dif, f0, a2, rough, tr); }
#endif
  if (uFloodC.x > 0.){ vec3 e = spotE(p, n, uFloodM, tFloodS, uFloodP, uFloodC, .0009, .0016); if (e.x > 0.) c += e * brdf(n, V, normalize(uFloodP - p), dif, f0, a2, rough, tr); }
  for (int i = 0; i < 3; i++){ vec3 l = uL[i].xyz - p; float d2 = dot(l, l), r2 = uL[i].w * uL[i].w; if (d2 < r2){ float w = 1. - d2 / r2; c += uLC[i] * w * w / (d2 + .12) * brdf(n, V, normalize(l), dif, f0, max(a2, .01), rough, tr); } }
  return c + (dif + f0 * .25) * glows(p, n, tr * .5) * mix(.5, 1., ao) / PI;
}
vec3 haze(vec3 c, vec3 p){ vec3 d = p - cameraPosition; float t = length(d); d /= t; float T = fogT(cameraPosition, d, t); return c * T + fogCol(d) * (1. - T); }
vec3 nmap(vec3 N, vec3 P, vec2 uv, vec2 m, float s){
  vec3 q0 = dFdx(P), q1 = dFdy(P); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 a = cross(q1, N), b = cross(N, q0), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20)); m = (m * 2. - 1.) * s; return normalize(T * k * m.x + B * k * m.y + N * sqrt(max(1. - dot(m, m), .08)));
}
`;

const VERT = /* glsl */`
attribute vec4 col; varying vec3 vW, vN; varying vec2 vUv; varying vec4 vC;
`;
/** Material from two snippets: `vert` may move `w` (world position) and `n`; `frag` fills alb, N, ro, me, ao, tr, em, al. */
export function mat({ name, vert = '', vpre = '', frag, fpre = '', uniforms = {}, defines = {}, ...rest }) {
  const m = new THREE.ShaderMaterial({
    name, defines, uniforms: { ...U, ...uniforms },
    vertexShader: LIB + VERT + vpre + `void main(){ vec3 pos = position, nor = normal; vUv = uv;
#ifdef VCOL
vC = col;
#else
vC = vec4(1., 0., 0., 1.);
#endif
${vert.includes('//PRE') ? vert.split('//PRE')[1].split('//POST')[0] : ''}
#ifdef USE_INSTANCING
mat4 M = modelMatrix * instanceMatrix;
#else
mat4 M = modelMatrix;
#endif
vec4 w = M * vec4(pos, 1.); vec3 n = mat3(M) * nor;
${vert.includes('//PRE') ? vert.split('//POST')[1] || '' : vert}
vW = w.xyz; vN = n; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: LIB + LIT + `varying vec3 vW, vN; varying vec2 vUv; varying vec4 vC;` + fpre + `void main(){ vec3 alb = vec3(.5), em = vec3(0.), N = normalize(vN); float ro = .8, me = 0., ao = vC.r, tr = 0., al = 1.;
#ifdef DOUBLE_SIDED
if (!gl_FrontFacing) N = -N;
#endif
${frag}
vec3 c = lit(vW, N, alb, ro, me, ao, tr) + em; gl_FragColor = vec4(haze(c, vW), al); }`,
    ...rest,
  });
  return m;
}

// ---------------------------------------------------------------- loading
const BITMAP = /Chrome\//.test(navigator.userAgent) && !/iPhone|iPad|iPod/.test(navigator.userAgent); // WebKit ignores the flip option
export async function loadAssets(list, onProgress) {
  const total = list.reduce((s, f) => s + f[1], 0); let got = 0; const out = {};
  await Promise.all(list.map(async ([file, size, kind]) => {
    const r = await fetch('assets/' + file); if (!r.ok) throw new Error(file + ' ' + r.status);
    let buf; if (r.body?.getReader) { const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; got += value.length; onProgress(Math.min(1, got / total)); } buf = new Blob(parts, { type: r.headers.get('content-type') || '' }); } else { buf = await r.blob(); got += size; onProgress(Math.min(1, got / total)); }
    const key = file.replace(/\.\w+$/, '');
    if (kind === 'json') out[key] = JSON.parse(await buf.text());
    else { // texture: decoded off the main thread where the browser allows it
      let im; const typed = new Blob([buf], { type: 'image/webp' });
      try { if (!BITMAP) throw 0; im = await createImageBitmap(typed, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
      catch { im = new Image(); im.src = URL.createObjectURL(typed); await im.decode(); }
      const t = new THREE.Texture(im); t.flipY = im instanceof HTMLImageElement; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = kind === 'c' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; out[key] = t;
    }
  }));
  const s = atob(out.garden.data), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); out.garden.buffer = b.buffer; out.garden.data = null; return out;
}

export function geometry(A, name) {
  const e = A.garden.meshes[name], b = A.garden.buffer, g = new THREE.BufferGeometry(), n = e.n, at = (a, s, norm) => new THREE.BufferAttribute(a, s, norm);
  g.setAttribute('position', e.p[0] === 'f32' ? at(new Float32Array(b, e.p[1], n * 3), 3) : at(new Int16Array(b, e.p[1], n * 4), 4, true));
  g.setAttribute('normal', at(new Int8Array(b, e.nrm, n * 4), 4, true));
  g.setAttribute('uv', e.uv[0] === 'u16' ? at(new Uint16Array(b, e.uv[1], n * 2), 2, true) : at(new Float32Array(b, e.uv[1], n * 2), 2));
  if (e.col !== undefined) g.setAttribute('col', at(new Uint8Array(b, e.col, n * 4), 4, true));
  for (const k in e.ex || {}) g.setAttribute(k, at(new Float32Array(b, e.ex[k][0], n * e.ex[k][1]), e.ex[k][1]));
  g.setIndex(at(e.i[0] === 'u16' ? new Uint16Array(b, e.i[1], e.t * 3) : new Uint32Array(b, e.i[1], e.t * 3), 1));
  const s = e.s || 1, c = e.c || [0, 0, 0], lo = e.lo.map((v, i) => (v - c[i]) / s), hi = e.hi.map((v, i) => (v - c[i]) / s);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); g.userData = e; return g;
}
export function mesh(A, name, material, { cast = true, moving = false } = {}) {
  const g = geometry(A, name), m = new THREE.Mesh(g, material), e = g.userData; m.name = name;
  if (e.s) { m.scale.setScalar(e.s); m.position.set(...e.c); }
  m.castShadow = cast; if (!moving) { m.updateMatrix(); m.matrixAutoUpdate = false; }
  return m;
}
