// HDR pipeline: scene -> ground mist and light shafts at quarter size -> bloom -> film response.
import * as THREE from 'three';
import { U, LIB, NG } from './gfx.js';

const FS = `varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
export class Post {
  constructor(renderer, Q) {
    this.r = renderer; this.Q = Q; this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); this.tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); this.tri.frustumCulled = false; this.scene.add(this.tri);
    const q = (name, uniforms, fragmentShader) => new THREE.ShaderMaterial({ name, uniforms, vertexShader: FS, fragmentShader, depthTest: false, depthWrite: false });
    const t = () => ({ value: null }); this.px = { value: new THREE.Vector2() };
    this.vol = q('mist', { ...U, tDepth: t(), uIP: { value: new THREE.Matrix4() }, uCW: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uMist: { value: .055 } }, LIB + `varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uIP, uCW; uniform vec3 uEye; uniform float uMist;
vec3 beam(vec3 p, mat4 M, sampler2D S, vec3 P, vec3 C, float b){ vec4 q = M * vec4(p, 1.); if (q.w <= 0.) return vec3(0.); q.xyz /= q.w; if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1. || q.z > 1.) return vec3(0.); vec3 l = P - p; return C * texture2D(tBeam, q.xy).rgb * cmpS(S, q.xy, q.z - b) / (dot(l, l) + .6); }
void main(){ float z = texture2D(tDepth, vUv).r; vec4 h = uIP * vec4(vec3(vUv, z) * 2. - 1., 1.); vec3 v = h.xyz / h.w; float D = length(v), tm = min(D, 32.); vec3 rd = mat3(uCW) * (v / D), S = vec3(0.); float T = 1., j = ign(gl_FragCoord.xy), m = max(dot(rd, MD), 0.);
  vec3 mc = uMoonC * (.014 + .085 * pow(m, 6.)), last = vec3(0.); float pt = 0.;
  for (int i = 0; i < 12; i++){ float f = (float(i) + j) / 12., t = tm * f * (.35 + .65 * f), dt = t - pt; pt = t; vec3 p = uEye + rd * t; if (p.y > 9.) break;
    float n = texture2D(tNoise, p.xz * .037 + uTime * vec2(.0045, .0021)).r * .62 + texture2D(tNoise, p.xz * .11 - uTime * vec2(.007, .003)).g * .38, y = max(p.y, 0.);
    float d = uMist * (smoothstep(.34, .72, n) * exp(-y * 1.7) * 2.1 + .16 * exp(-y * .4)); vec4 q = uMoonM * vec4(p, 1.); vec3 L = uAmbS * .8 + mc * cmpS(tMoonS, q.xy, q.z - .001);
    if (uTorchC.x > 0.) L += beam(p, uTorchM, tTorchS, uTorchP, uTorchC, .0004) * .050 * smoothstep(.3, 3., t); if (uFloodC.x > 0.) L += beam(p, uFloodM, tFloodS, uFloodP, uFloodC, .001) * .075;
    S += T * d * dt * L; T *= exp(-d * dt); }
  for (int i = 0; i < NG; i++){ if (i >= uGN) break; vec3 c = uG[i].xyz - uEye; float b = dot(c, rd), d = sqrt(max(dot(c, c) - b * b, .0012)); S += glowCol(uGR[i]) * uG[i].w * (atan((tm - b) / d) + atan(b / d)) / d * .0042 * exp(-d * .75 - length(c) * .035); }
  for (int i = 0; i < 3; i++){ if (uLC[i].x <= 0.) continue; vec3 c = uL[i].xyz - uEye; float b = dot(c, rd), d = sqrt(max(dot(c, c) - b * b, .01)); S += uLC[i] * (atan((tm - b) / d) + atan(b / d)) / d * .0016 * exp(-d * .35 - length(c) * .03); }
  gl_FragColor = vec4(S, T); }`);
    this.box = q('box', { t: t(), px: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec4 c = vec4(0.); for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) c += texture2D(t, vUv + (vec2(float(x), float(y)) * 2. - 1.) * px); gl_FragColor = c * .25; }`);
    this.pre = q('pre', { t: t(), v: t(), px: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D t, v; uniform vec2 px; vec3 s(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(60.)); return c; }
void main(){ vec3 a = s(vec2(-1., -1.)), b = s(vec2(1., -1.)), c = s(vec2(-1., 1.)), d = s(vec2(1., 1.)); vec4 w = 1. / (1. + vec4(a.r + a.g, b.r + b.g, c.r + c.g, d.r + d.g)); vec4 m = texture2D(v, vUv); gl_FragColor = vec4((a * w.x + b * w.y + c * w.z + d * w.w) / dot(w, vec4(1.)) * m.a + m.rgb, 1.); }`);
    this.down = q('down', { t: t(), px: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv).rgb * 4.; c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv - vec2(px.x, -px.y)).rgb; gl_FragColor = vec4(c / 8., 1.); }`);
    this.up = q('up', { t: t(), b: t(), px: { value: new THREE.Vector2() }, k: { value: .7 } }, `varying vec2 vUv; uniform sampler2D t, b; uniform vec2 px; uniform float k; void main(){ vec3 c = vec3(0.); c += texture2D(t, vUv + vec2(-px.x * 2., 0.)).rgb + texture2D(t, vUv + vec2(px.x * 2., 0.)).rgb + texture2D(t, vUv + vec2(0., px.y * 2.)).rgb + texture2D(t, vUv + vec2(0., -px.y * 2.)).rgb; c += 2. * (texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv - vec2(px.x, -px.y)).rgb); gl_FragColor = vec4(texture2D(b, vUv).rgb + c / 12. * k, 1.); }`);
    this.out = q('film', { t: t(), v: t(), b: t(), uTime: U.uTime, res: { value: new THREE.Vector2() }, uExp: { value: 3.6 }, uHurt: { value: 0 }, uFade: { value: 0 }, uPulse: { value: 0 } }, `varying vec2 vUv; uniform sampler2D t, v, b; uniform vec2 res; uniform float uTime, uExp, uHurt, uFade, uPulse;
vec3 agx(vec3 c){ const mat3 m = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104);
  c = clamp((log2(max(m * c, 1e-10)) + 12.47393) / 16.5, 0., 1.); vec3 x = c * c, y = x * x; c = 15.5 * y * x - 40.14 * y * c + 31.96 * y - 6.868 * x * c + .4298 * x + .1191 * c - .00232;
  float l = dot(c, vec3(.2126, .7152, .0722)); c = l + (pow(max(c, 0.), vec3(1.16)) * 1.08 - l) * 1.22;
  const mat3 i = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116); return clamp(i * c, 0., 1.); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){ vec2 d = vUv - .5; float r2 = dot(d, d) * 4. * mix(1., 1.35, uHurt); vec2 o = d * r2 * (.0016 + .006 * uHurt); vec3 c = vec3(texture2D(t, vUv + o).r, texture2D(t, vUv).g, texture2D(t, vUv - o).b); vec4 m = texture2D(v, vUv); c = min(c, vec3(80.)) * m.a + m.rgb; c += texture2D(b, vUv).rgb * .088;
  c *= uExp; c *= mix(1., .36, smoothstep(.25, 1.9, r2)); c = mix(c, vec3(dot(c, vec3(.3, .59, .11))) * vec3(1.08, .96, .92), uHurt * .6); c = agx(c);
  float l = dot(c, vec3(.3, .59, .11)); c = mix(c, c * vec3(.94, 1.0, 1.06), smoothstep(.5, .0, l)); c = mix(c, vec3(.16, .006, .004), uHurt * smoothstep(.45, 2.1, r2 * (1. + .18 * uPulse)) * .80);
  c += (hash(gl_FragCoord.xy + fract(uTime * 7.13) * 511.) - .5) * mix(.050, .020, smoothstep(.0, .5, l)); gl_FragColor = vec4(c * (1. - uFade), 1.); }`);
  }
  size(w, h) {
    const x = this.r.extensions, H = x.has('EXT_color_buffer_half_float') || x.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType, rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: H, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o });
    for (const t of [this.rt, this.v1, this.v2, ...(this.b || []), ...(this.u || [])]) t?.dispose(); this.w = w; this.h = h;
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.rt = rt(w, h, { depthBuffer: true, samples: this.Q.msaa, depthTexture }); this.v1 = rt(w / 4, h / 4); this.v2 = rt(w / 4, h / 4); this.b = []; this.u = [];
    for (let i = 0, a = w / 2, b = h / 2; i < 6 && Math.min(a, b) > 6; i++, a /= 2, b /= 2) { this.b.push(rt(a, b)); this.u.push(rt(a, b)); }
  }
  pass(m, target) { this.tri.material = m; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera) {
    const r = this.r, { vol, box, pre, down, up, out } = this; r.setRenderTarget(this.rt); r.render(scene, camera);
    const sm = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    vol.uniforms.tDepth.value = this.rt.depthTexture; vol.uniforms.uIP.value.copy(camera.projectionMatrixInverse); vol.uniforms.uCW.value.copy(camera.matrixWorld); vol.uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld); this.pass(vol, this.v1);
    box.uniforms.t.value = this.v1.texture; box.uniforms.px.value.set(1 / this.v1.width, 1 / this.v1.height); this.pass(box, this.v2);
    pre.uniforms.t.value = this.rt.texture; pre.uniforms.v.value = this.v2.texture; pre.uniforms.px.value.set(1 / this.w, 1 / this.h); this.pass(pre, this.b[0]);
    for (let i = 1; i < this.b.length; i++) { const s = this.b[i - 1]; down.uniforms.t.value = s.texture; down.uniforms.px.value.set(1 / s.width, 1 / s.height); this.pass(down, this.b[i]); }
    let cur = this.b.at(-1); for (let i = this.b.length - 2; i >= 0; i--) { up.uniforms.t.value = cur.texture; up.uniforms.b.value = this.b[i].texture; up.uniforms.px.value.set(.5 / cur.width, .5 / cur.height); up.uniforms.k.value = i === 0 ? 1. : .85; this.pass(up, this.u[i]); cur = this.u[i]; }
    out.uniforms.t.value = this.rt.texture; out.uniforms.v.value = this.v2.texture; out.uniforms.b.value = cur.texture; this.pass(out, null); r.shadowMap.autoUpdate = sm;
  }
}
