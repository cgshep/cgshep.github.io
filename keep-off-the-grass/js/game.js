import * as THREE from 'three';
import { U, MOON, LIB, loadAssets, geometry, mesh, mat } from './gfx.js';
import { buildWorld, rnd } from './world.js';
import { Plants, REACH } from './plants.js';
import { Post } from './post.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';
import { FILES } from './files.js';

const $ = s => document.querySelector(s), { min, max, abs, sin, cos, hypot, PI, exp, random } = Math, clamp = (x, a = 0, b = 1) => min(b, max(a, x)), damp = (a, b, k, dt) => b + (a - b) * exp(-k * dt), ease = t => t * t * (3 - 2 * t);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('kotg.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('kotg.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };

// ---------------------------------------------------------------- words
const INTRO = ['Evenlight was the plant of the year. It flowers at dusk and turns to face your window.', 'Last night the power failed across the county. By midnight they had pulled up and gone looking for light.', 'The lane outside is thick with them. Five fuses will bring the glasshouse lamps back on. Every one of them will go to it. Then you walk out of the gate.'];
const NOTES = ['3 April. Planted five along the wall. All facing the kitchen by morning.', '14 May. Nine inches nearer the house. Blamed the dog.', '2 June. Blackbird in the brambles. Nothing left but the beak.', '11 June. It opens for the torch. It does not open for the moon.', '20 June. Whatever you do, do NOT put the lamps on.'];
const DEATHS = { torch: 'The torch was still on.', grass: 'You were on the grass.', edge: 'You stood too near the edge.' };

// ---------------------------------------------------------------- picture quality
const TIERS = { high: { msaa: 4, px: 1.35e6, grass: .245, near: 6, mid: 16, far: 48, weeds: 1, torch: 1024, moon: 2048, armNear: 11 }, mid: { msaa: 4, px: .95e6, grass: .285, near: 4.6, mid: 13, far: 40, weeds: .8, torch: 768, moon: 2048, armNear: 8 }, low: { msaa: 0, px: .62e6, grass: .36, near: 4, mid: 11, far: 34, weeds: .6, torch: 512, moon: 1024, armNear: 6 } };
function pickTier() {
  const s = store.get('tier', 'auto'); if (TIERS[s]) return s; const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), m = navigator.deviceMemory || 8, c = navigator.hardwareConcurrency || 6;
  if (ios) return max(screen.width, screen.height) >= 840 ? 'high' : 'mid'; if (/Android/.test(ua)) return m <= 3 || c <= 4 ? 'low' : m >= 8 && c >= 8 ? 'high' : 'mid'; return m <= 2 ? 'low' : 'high';
}
const tier = new URLSearchParams(location.search).get('q') || pickTier(), Q = { ...TIERS[tier] || TIERS.mid };

const G = { phase: 'load', live: false, player: { x: .35, z: 20.2, y: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, moving: false, surf: 'stone', bob: 0, step: 0 }, torch: true, fires: [], level: 0, hp: 4, lamps: 0, finale: 0, got: [], stock: 2, grace: 0, hidden: false, time: 0, cuts: 0, hurt: 0, shake: 0, swing: 0, fade: 1, fadeTo: 0, work: 0, seen: {}, heal: 0, retry: 0, kills: {} };
const snd = new Sound(); snd.on = store.get('sound', true);
let renderer, scene, cam, post, W, A, P, plants, fx, spot, flood, moon, hook, torchM, lampMesh, fuses = [], pickups = [], flight = null, glint, valley;

// ---------------------------------------------------------------- input: two thumbs, or keyboard and mouse
const inp = { mx: 0, mz: 0, run: false, lx: 0, ly: 0, keys: new Set(), stick: null, look: null, sens: store.get('sens', 1) };
function bindInput() {
  const el = $('#pad'), st = $('#stick'), nub = $('#stick i');
  el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* fine */ } snd.start(); if (G.phase === 'intro') return skipIntro(); if (!G.live) return; if (e.pointerType !== 'mouse' && e.clientX < innerWidth * .46 && !inp.stick) { inp.stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; st.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; st.classList.add('on'); nub.style.transform = ''; } else if (!inp.look) inp.look = { id: e.pointerId, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', t: performance.now(), d: 0 }; if (e.pointerType === 'mouse' && e.button === 0 && document.pointerLockElement) act('cut'); });
  el.addEventListener('pointermove', e => { if (inp.stick?.id === e.pointerId) { let dx = e.clientX - inp.stick.x, dy = e.clientY - inp.stick.y; const l = hypot(dx, dy), R = 56; if (l > R * 1.35) { inp.stick.x += dx * (1 - R * 1.35 / l); inp.stick.y += dy * (1 - R * 1.35 / l); st.style.transform = `translate(${inp.stick.x}px,${inp.stick.y}px)`; dx = e.clientX - inp.stick.x; dy = e.clientY - inp.stick.y; } const k = min(1, hypot(dx, dy) / R), m = hypot(dx, dy) || 1, v = k < .14 ? 0 : (k - .14) / .86; inp.mx = dx / m * v; inp.mz = dy / m * v; inp.run = l > R * 1.02; nub.style.transform = `translate(${dx / m * k * R}px,${dy / m * k * R}px)`; st.classList.toggle('run', inp.run); } else if (inp.look?.id === e.pointerId && !document.pointerLockElement) { const s = (inp.look.mouse ? .0032 : .0056) * inp.sens; inp.lx += (e.clientX - inp.look.x) * s; inp.ly += (e.clientY - inp.look.y) * s; inp.look.d += hypot(e.clientX - inp.look.x, e.clientY - inp.look.y); inp.look.x = e.clientX; inp.look.y = e.clientY; } });
  const end = e => { if (inp.stick?.id === e.pointerId) { inp.stick = null; inp.mx = inp.mz = 0; inp.run = false; st.classList.remove('on', 'run'); } if (inp.look?.id === e.pointerId) { const q = inp.look; inp.look = null; if (q.mouse && q.d < 6 && performance.now() - q.t < 250 && G.live) { try { const r = el.requestPointerLock?.(); r?.catch?.(() => act('cut')); } catch { act('cut'); } } } };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('mousemove', e => { if (document.pointerLockElement && G.live) { inp.lx += e.movementX * .0022 * inp.sens; inp.ly += e.movementY * .0022 * inp.sens; } });
  for (const [id, a] of [['#bCut', 'cut'], ['#bTorch', 'torch'], ['#bLamp', 'lamp']]) $(id).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); snd.start(); act(a); });
  addEventListener('keydown', e => { if (e.repeat) return; inp.keys.add(e.code); document.body.classList.add('keys'); if (G.phase === 'intro' && /Space|Enter|Escape/.test(e.code)) return skipIntro(); if (!G.live) return; if (e.code === 'KeyF') act('torch'); if (e.code === 'Space' || e.code === 'KeyE') { e.preventDefault(); act('cut'); } if (e.code === 'KeyQ') act('lamp'); if (e.code === 'Escape' || e.code === 'KeyP') pause(true); });
  addEventListener('keyup', e => inp.keys.delete(e.code)); addEventListener('blur', () => inp.keys.clear());
  for (const t of ['touchmove', 'gesturestart', 'dblclick']) document.addEventListener(t, e => { if (!e.target.closest?.('.scrolls')) e.preventDefault(); }, { passive: false });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.live) pause(true); });
}
const KEY = (...c) => c.some(k => inp.keys.has(k)) ? 1 : 0, buzz = p => { try { navigator.vibrate?.(p); } catch { /* unsupported */ } };

// ---------------------------------------------------------------- HUD
let hintT = 0, hintQ = [];
function hint(key, text, hold = 4.2) { if (key && G.seen[key]) return; if (key) G.seen[key] = 1; hintQ.push([text, hold]); }
function hud() {
  $('#pips').innerHTML = [0, 1, 2, 3, 4].map(i => `<i class="${i < G.got.length ? 'on' : ''}"></i>`).join(''); $('#bLamp b').textContent = G.stock; $('#bLamp').classList.toggle('none', !G.stock); $('#bTorch').classList.toggle('on', G.torch); $('#bTorch').setAttribute('aria-pressed', G.torch);
  $('#goal').textContent = G.finale ? (G.finale < 36 ? 'Torch off. Get to the gate.' : 'They have turned round. Get to the gate.') : G.got.length < 5 ? `Fuses: ${G.got.length} of 5` : 'Fit the fuses in the glasshouse';
}
function card(text) { const n = $('#note'); n.querySelector('p').textContent = text; n.classList.remove('on'); void n.offsetWidth; n.classList.add('on'); clearTimeout(card.t); card.t = setTimeout(() => n.classList.remove('on'), 5600); }

// ---------------------------------------------------------------- actions
function act(a) {
  if (!G.live) return; const p = G.player;
  if (a === 'torch') { G.torch = !G.torch; snd.play('torch', null); hud(); buzz(8); if (!G.torch) hint('dark', 'They lose you in the dark, unless you tread close.'); }
  if (a === 'cut' && G.swing <= 0) { G.swing = .46; G.struck = false; snd.play('swing', null); }
  if (a === 'lamp' && !flight) { if (!G.stock) { hint('', 'No lamps left.', 2); return; } G.stock--; hud(); snd.play('throw', null); const d = new THREE.Vector3(); cam.getWorldDirection(d); const f = hypot(d.x, d.z) || 1, k = clamp(1 + d.y * 1.1, .45, 1.35); flight = { x: p.x + d.x * .4, y: 1.45, z: p.z + d.z * .4, vx: d.x / f * 6.6 * k, vz: d.z / f * 6.6 * k, vy: 3.3, r: 0 }; lampMesh.visible = true; }
}
const hooks = {
  sound: (n, p) => snd.play(n, p), slash: () => [-sin(G.player.yaw), -cos(G.player.yaw)],
  rise(p, slab) { snd.play('rise', p); if (slab) { snd.play('clunk', p); G.shake = max(G.shake, .7); hint('slab', 'The paving is lifting. Cut through.', 3); } fx.burst(p.x, p.z, slab ? 44 : 26); if (p.d < 5) { G.shake = max(G.shake, .35); buzz(25); if (!p.demo) hint('cut', document.body.classList.contains('keys') ? 'Cut it. Space or click.' : 'Cut it before the canes close.'); } },
  hit(p, first) { G.hp--; G.heal = 0; G.hurt = 1; G.shake = 1; snd.play('hit', p); buzz(first ? [60, 40, 90] : 70); if (first) hint('held', 'It has you. Cut yourself free.'); if (G.hp <= 0) die(); },
};
function strike() { // the moment the blade arrives
  const p = G.player, q = plants.cut(p, -sin(p.yaw), -cos(p.yaw)); if (!q) return; G.cuts++; G.kills[q.q] = G.time; const h = q.head; fx.sever(h.x, h.y, h.z, [-sin(p.yaw), -cos(p.yaw)]); snd.play('cut', q); setTimeout(() => snd.play('drop', q), 620); buzz([12, 20, 30]); G.shake = max(G.shake, .25); G.grace = max(G.grace, .7);
}

// ---------------------------------------------------------------- scene flow
function director(dt) {
  G.dirT = (G.dirT ?? 0) - dt; if (G.dirT > 0) return; G.dirT = 1.4; const n = G.got.length; G.level = n;
  for (let q = 0; q < 4; q++) {
    const done = G.got.some(i => fuses[i].q === q), want = G.finale ? (Q.armNear < 7 ? 3 : 4) : n === 0 ? 1 : done ? 1 + (n > 2 ? 1 : 0) : 2 + (n > 2 ? 1 : 0) + (n > 3 ? 1 : 0);
    if (!G.finale && n && !done) plants.bed(q, n > 2 ? 3 : 2, G.player);
    if (G.time - (G.kills[q] ?? -99) < (G.finale ? 5 : 11)) continue; if (plants.alive(q) < want) plants.stock(q, plants.alive(q) + 1, G.player);
  }
}
function reset(full) {
  if (full) { Object.assign(G, { got: [], stock: 2, time: 0, cuts: 0, seen: {}, retry: 0 }); for (const f of fuses) { f.m.visible = true; f.done = 0; } for (const l of pickups) { l.got = false; l.m.visible = true; } } else G.stock = max(G.stock, 1);
  Object.assign(G, { hp: 4, torch: true, finale: 0, lamps: 0, hurt: 0, grace: 1.5, work: 0, fires: [], level: G.got.length, kills: {}, heal: 0, dirT: 0, tilt: 0, sink: 0 }); Object.assign(G.player, { x: .25, z: 20.1, yaw: .04, pitch: -.03, vx: 0, vz: 0 }); flight = null; lampMesh.visible = false; U.uGlass.value = 0; U.uFloodC.value.set(0, 0, 0); plants.clear(); for (let q = 0; q < 4; q++) plants.stock(q, G.got.length ? 2 : 1, G.player); for (const c of plants.crowd) c.glow = c.max; W.gateL.rotation.y = W.gateR.rotation.y = 0; hintQ = []; hud();
}
function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id); document.body.classList.toggle('playing', G.live); }
function begin() { snd.start(); G.phase = 'intro'; G.introI = -1; G.introT = 0; reset(true); G.cam0 = cam.position.clone(); G.q0 = cam.quaternion.clone(); show('intro'); nextLine(); }
function nextLine() { G.introI++; G.introT = 0; const l = $('#intro p'); if (G.introI >= INTRO.length) return play(); l.classList.remove('on'); setTimeout(() => { l.textContent = INTRO[G.introI]; l.classList.add('on'); }, G.introI ? 420 : 60); }
function skipIntro() { if (G.introT > .5) nextLine(); }
function play() { G.phase = 'play'; G.live = true; show(''); hud(); hint('move', document.body.classList.contains('keys') || !matchMedia('(pointer:coarse)').matches ? 'W A S D to walk, mouse to look, Shift to run.' : 'Left thumb walks. Push further to run. Right thumb looks.', 5); hint('pond', 'The first fuse is on the edge of the pond.', 4); hint('stone', 'They travel under the grass. Stone stops them.', 5); }
function pause(on) { if (on && !G.live) return; if (on) { G.live = false; G.phase = 'pause'; inp.stick = inp.look = null; inp.mx = inp.mz = 0; $('#stick').classList.remove('on'); document.exitPointerLock?.(); show('menu'); } else { G.live = true; G.phase = 'play'; snd.start(); show(''); } }
function die() { G.live = false; G.phase = 'dead'; G.deadT = 0; snd.play('dead', null); buzz([200, 80, 300]); document.exitPointerLock?.(); inp.stick = inp.look = null; inp.mx = inp.mz = 0; $('#stick').classList.remove('on'); const p = G.player; $('#dead h2').textContent = G.torch ? DEATHS.torch : p.surf === 'grass' ? DEATHS.grass : DEATHS.edge; $('#dead p').textContent = G.got.length ? `You keep the ${G.got.length === 1 ? 'fuse' : G.got.length + ' fuses'} you found.` : 'Nobody came to look.'; G.fadeTo = .82; setTimeout(() => show('dead'), 1500); document.body.classList.remove('playing'); }
function again() { snd.start(); G.retry++; reset(false); G.phase = 'play'; G.live = true; G.fade = 1; G.fadeTo = 0; show(''); }
function lightsOn() { G.finale = .001; snd.play('power', { x: 0, z: -19 }); hud(); plants.lure = { x: 0, z: -14.6 }; for (const p of [...plants.list]) if (p.st === 'sleep') plants.list.splice(plants.list.indexOf(p), 1); for (const [x, z] of [[.35, -8.4], [-.4, 8.3], [.45, 16.9]]) plants.add(z > 0 ? 1 : 3, x, z, { path: 1, size: 1.1 }); for (const c of plants.crowd) c.gone = 1; hint('final', 'The lamps are up. Torch off. Go.', 4); }
function finish() { G.live = false; G.phase = 'end'; G.endT = 0; G.torch = false; document.exitPointerLock?.(); inp.stick = inp.look = null; $('#stick').classList.remove('on'); show(''); document.body.classList.remove('playing'); snd.play('gate', { x: 0, z: 22 }); const b = store.get('best', null); if (!b || G.time < b) store.set('best', G.time); store.set('run', null); G.cam0 = cam.position.clone(); G.q0 = cam.quaternion.clone(); valley.visible = true; }
const clock = t => `${t / 60 | 0}:${String(t % 60 | 0).padStart(2, '0')}`;

// ---------------------------------------------------------------- the player
function collide(p, r) {
  for (let k = 0; k < 2; k++) for (const s of W.P.L.block) { const d = P.sd(s, p.x, p.z); if (d < r) { const [gx, gz] = P.grad((x, z) => P.sd(s, x, z), p.x, p.z); p.x += gx * (r - d); p.z += gz * (r - d); } }
  const L = P.L, gate = abs(p.x) < 1.25; p.x = clamp(p.x, -L.HX + .8, L.HX - .8); p.z = clamp(p.z, -L.HZ + .8, L.HZ - (gate ? .25 : .8));
}
function movePlayer(dt) {
  const p = G.player; p.yaw -= inp.lx; p.pitch = clamp(p.pitch - inp.ly, -1.25, 1.2); inp.lx = inp.ly = 0; const tr = KEY('ArrowLeft') - KEY('ArrowRight'); p.yaw += tr * 2.1 * dt;
  let mx = inp.mx + KEY('KeyD') - KEY('KeyA'), mz = inp.mz + KEY('KeyS', 'ArrowDown') - KEY('KeyW', 'ArrowUp'); const l = hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; } const run = inp.run || KEY('ShiftLeft', 'ShiftRight'), sd = P.stone(p.x, p.z); p.surf = sd < .06 ? 'stone' : 'grass'; const held = plants.held; let sp = p.surf === 'grass' ? (run ? 3.05 : 2.1) : run ? 4.3 : 2.65; if (held) sp *= .16; else if (plants.tangled(p)) sp *= .62;
  const s = sin(p.yaw), c = cos(p.yaw), tx = (mx * c + mz * s) * sp, tz = (-mx * s + mz * c) * sp; p.vx = damp(p.vx, tx, 9, dt); p.vz = damp(p.vz, tz, 9, dt); if (held) { p.vx += (held.x - p.x) * dt * 2.2; p.vz += (held.z - p.z) * dt * 2.2; }
  p.x += p.vx * dt; p.z += p.vz * dt; collide(p, .34); const v = hypot(p.vx, p.vz); p.moving = v > .5; p.v = v; p.bob += v * dt * 2.35; p.step += v * dt; if (p.step > (run ? 1.05 : .82)) { p.step = 0; snd.play(p.surf === 'grass' ? 'grass' : 'stone', null, run ? 1.3 : .8); }
  p.y = damp(p.y, P.height(p.x, p.z), 14, dt);
}
function useThings(dt) {
  const p = G.player; let job = null; for (const f of fuses) if (!f.done && hypot(f.x - p.x, f.z - p.z) < 1.75) job = { k: f, t: f.i ? 2.3 : 1.4, s: 'Working the fuse loose' };
  if (!job && G.got.length === 5 && !G.finale && hypot(p.x, p.z + 20.84) < 1.9) job = { k: 'box', t: 2.6, s: 'Fitting the fuses' }; if (!job && G.finale > 2 && p.z > 20.1 && abs(p.x) < 1.6) job = { k: 'gate', t: 1.1, s: 'Lifting the latch' }; if (!job && !G.finale && p.z > 21.2 && abs(p.x) < 1.5 && G.time > 12) hint('lane', 'The lane is full of them. Not yet.');
  for (const l of pickups) if (!l.got && hypot(l.x - p.x, l.z - p.z) < 1.3) { l.got = true; l.m.visible = false; G.stock++; snd.play('lamp', null); hud(); hint('lamp', 'A paraffin lamp. Throw it: they go to the brightest thing, and they burn.', 5); }
  if (job && !plants.held) { if (G.job !== job.k) { G.job = job.k; G.work = 0; } const w = G.work; G.work += dt / job.t; if ((w * 6 | 0) !== (G.work * 6 | 0)) snd.play(job.k === 'box' ? 'clunk' : 'work', null); if (G.work >= 1) { G.work = 0; G.job = null; done(job.k); } } else G.work = max(0, G.work - dt * 2);
  const w = $('#work'); w.classList.toggle('on', G.work > 0); if (G.work > 0) { w.style.setProperty('--p', G.work); if (job) w.querySelector('span').textContent = job.s; }
}
function done(k) {
  const save = () => store.set('run', { got: G.got, stock: G.stock, time: G.time, cuts: G.cuts, retry: G.retry, seen: G.seen }); if (k === 'box') return lightsOn(); if (k === 'gate') return finish(); k.done = 1; k.m.visible = false; G.got.push(k.i); G.hp = min(4, G.hp + 1); snd.play('fuse', null); snd.play('page', null); buzz(30); card(NOTES[G.got.length - 1]); hud(); save();
  if (G.got.length === 1) { // first sight of one: it comes up beyond the paving, where you happen to be looking
    const p = G.player, fx = -sin(p.yaw), fz = -cos(p.yaw); let best = null, s = -9; for (let x = -8; x <= 8; x += .5) for (let z = -8; z <= 8; z += .5) { const e = P.stone(x, z), d = hypot(x - p.x, z - p.z); if (e < .4 || e > 1.4 || d < 3 || P.block(x, z) < .5) continue; const k = -1.7 * Math.acos(clamp(((x - p.x) * fx + (z - p.z) * fz) / d, -1, 1)) - abs(d - 4.5) * .06; if (k > s) { s = k; best = [x, z]; } }
    const d = plants.add(plants.quad(...best), best[0], best[1], { demo: 1 }); if (d) { d.d = hypot(d.x - p.x, d.z - p.z); plants.set(d, 'rise'); d.yaw = Math.atan2(p.z - d.z, p.x - d.x); hooks.rise(d); G.shake = .5; }
    hint('light', 'Your torch draws them. Torch off and they lose you.', 5); hint('sleep', 'But some are asleep in the grass, and only the torch shows you those.', 5.5); } if (G.got.length === 5) hint('box', 'That is all five. The fuse box is in the glasshouse.', 5);
}

// ---------------------------------------------------------------- per-frame
const v = new THREE.Vector3(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(0, 0, 0, 'YXZ'), aim = new THREE.Vector3(0, 0, -1), tq = new THREE.Quaternion();
function update(dt) {
  U.uTime.value += dt; const t = U.uTime.value, p = G.player; G.fade = damp(G.fade, G.fadeTo, 2.2, dt); G.hurt = damp(G.hurt, G.hp <= 1 && G.phase === 'play' ? .45 : 0, 1.6, dt); G.shake = damp(G.shake, 0, 5, dt); G.grace = max(0, G.grace - dt);
  if (G.live) {
    G.time += dt; movePlayer(dt); useThings(dt); director(dt); if (G.hp < 4 && (G.heal += dt) > 13) { G.heal = 0; G.hp++; }
    if (G.swing > 0) { G.swing -= dt; if (!G.struck && G.swing < .33) { G.struck = true; strike(); } }
    if (!G.seen.near) for (const q of plants.list) if (q.st === 'under' && q.d < 7 && p.surf === 'stone') { hint('near', 'That light in the grass is one of them.', 4); break; }
    if (G.finale) { const o = G.finale; G.finale += dt; const f = G.finale, on = f < 2 ? (sin(f * 41) * sin(f * 17) > .1 ? .8 : .08) * clamp(f / .8) : f < 27 ? 1 - .05 * sin(f * 60) : f < 36 ? (sin(f * 37) * sin(f * 13) > -.35 ? .95 : .25) : 0; G.lamps = damp(G.lamps, on, 30, dt); if ((o / 7 | 0) !== (f / 7 | 0) && f < 36) { snd.play('pane', { x: (random() - .5) * 11, z: -16 }); const gx = (random() - .5) * 11; for (let i = 0; i < 16; i++) fx.emit(5, gx + random(), 2.2 + random(), -15.4, (random() - .5) * 1.5, .5, 1 + random() * 2, .03 + random() * .05, 1.6); } if (o < 36 && f >= 36) { snd.play('blow', { x: 0, z: -18 }); G.lamps = 0; hud(); plants.lure = null; hud(); hint('blown', 'The lamps have gone. Run.', 3); } }
  }
  for (const f of G.fires) { f.t += dt; f.k = clamp(f.t / .5) * clamp((11.5 - f.t) / 2.5); if (f.t > 11.5) f.hot = false; if (f.hot && G.live && hypot(f.x - p.x, f.z - p.z) < .6 && !G.grace) { G.grace = 1; hooks.hit({ x: f.x, z: f.z }, false); } } G.fires = G.fires.filter(f => f.hot);
  if (flight) { const f = flight; f.vy -= 9.8 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.r += dt * 9; lampMesh.position.set(f.x, f.y, f.z); lampMesh.rotation.set(f.r, f.r * .4, 0); if (P.block(f.x, f.z) < .05 || P.edge(f.x, f.z) < .15) { f.vx *= -.2; f.vz *= -.2; f.x += f.vx * dt * 3; f.z += f.vz * dt * 3; } if (f.y < P.height(f.x, f.z) + .08) { const y = P.height(f.x, f.z); G.fires.push({ x: f.x, y, z: f.z, t: 0, k: 0, hot: true, s: random() * 9 }); fx.smash(f.x, y, f.z); snd.play('smash', f); flight = null; lampMesh.visible = false; G.shake = max(G.shake, .2); hint('fire', 'They go to the fire. Move while they do.', 4); } }
  for (let i = 0; i < 3; i++) { const f = G.fires[i]; if (f) { const k = f.k * (1 + .16 * sin(t * 13 + f.s) + .12 * sin(t * 29 + f.s * 3)); U.uL.value[i].set(f.x + .05 * sin(t * 11), f.y + .55 + .06 * sin(t * 17), f.z + .05 * cos(t * 9), 15); U.uLC.value[i].set(15 * k, 6.4 * k, 1.7 * k); } else if (flight && i === G.fires.length) { U.uL.value[i].set(flight.x, flight.y + .1, flight.z, 9); U.uLC.value[i].set(2.6, 1.3, .45); } else U.uLC.value[i].set(0, 0, 0); }
  G.hidden = G.phase !== 'play'; if (G.phase !== 'pause') plants.update(dt, { ...G, player: p, torch: G.torch && G.phase === 'play' });
  camera(dt, t); lights(dt, t);
  const push = [[p.x, p.z, .62, G.phase === 'play' ? .85 : 0, -1]]; plants.draw(cam, dt, push); push.sort((a, b) => a[4] - b[4]); U.uPush.value.forEach((u, i) => { const s = push[i]; s ? u.set(s[0], s[1], s[2], s[3]) : u.set(0, 0, 1, 0); });
  W.meadow.update(cam, G.phase === 'end' || G.phase === 'intro'); fx.update(dt, G.fires, cam); snd.update(dt, G, plants); things(dt, t); overlay(dt);
}
function camera(dt, t) {
  const p = G.player, port = cam.aspect < 1, sh = G.shake * calm;
  if (G.phase === 'title' || G.phase === 'load') { const s = sin(t * .23) * .03, y = sin(t * .31) * .012; if (port) { cam.position.set(2.50 + s, 1.03 + y, 18.80); cam.lookAt(1.97 + s, 1.075, 17.5); } else { cam.position.set(2.42 + s, 1.02 + y, 18.52); cam.lookAt(2.16 + s, 1.02, 17.5); } return; }
  if (G.phase === 'end') { const T = G.endT += dt, k = ease(clamp(T / 7)), m = ease(clamp((T - 1.5) / 6.5)); W.gateL.rotation.y = -1.5 * ease(clamp(T / 1.8)); W.gateR.rotation.y = 1.5 * ease(clamp(T / 1.8)); v.set(G.cam0.x * (1 - k), G.cam0.y + 7.4 * m, G.cam0.z + (40 - G.cam0.z) * k); cam.position.copy(v); e3.set(-.06 - .05 * m, PI + sin(T * .1) * .05, 0); cam.quaternion.copy(G.q0).slerp(q4.setFromEuler(e3), ease(clamp(T / 2.6))); if (T > 7 && !G.ended) { G.ended = 1; $('#end dl').innerHTML = ''; for (const [a, b] of [['Time', clock(G.time)], ['Best', clock(store.get('best', G.time))], ['Cut down', G.cuts], ['Caught', G.retry]]) { const d = document.createElement('div'); d.innerHTML = '<dt></dt><dd></dd>'; d.children[0].textContent = a; d.children[1].textContent = b; $('#end dl').append(d); } show('end'); } return; }
  const r = p.v > 3.2 ? 1.5 : 1, b = clamp((p.v || 0) / 2.6) * calm, bx = cos(p.bob) * .022 * b * r, by = -abs(sin(p.bob)) * .045 * b * r; let y = p.y + 1.62 + by, roll = sin(p.bob) * .004 * b; if (G.phase === 'dead') { G.deadT += dt; const k = ease(clamp(G.deadT / 1.1)); y -= 1.25 * k; roll += .9 * k; } if (plants.held) roll += sin(t * 9) * .02;
  e3.set(p.pitch + sh * (sin(t * 47) * .016 + sin(t * 31) * .012), p.yaw + sh * sin(t * 53) * .016, roll + sh * sin(t * 41) * .014); q4.setFromEuler(e3); v.set(p.x + cos(p.yaw) * bx, y, p.z - sin(p.yaw) * bx);
  if (G.phase === 'intro') { G.introT += dt; if (G.introT > [6.2, 6.8, 9.5][G.introI]) nextLine(); const k = ease(clamp((U.uTime.value - (G.i0 ??= U.uTime.value)) / 9)); cam.position.copy(G.cam0).lerp(v, k); cam.quaternion.copy(G.q0).slerp(q4, k); } else { G.i0 = undefined; cam.position.copy(v); cam.quaternion.copy(q4); }
}
function lights(dt, t) {
  cam.updateMatrixWorld(); const on = G.torch && (G.phase === 'play' || G.phase === 'pause' || G.phase === 'dead' || G.phase === 'intro' || G.phase === 'title'), p = G.player; G.tk = damp(G.tk ?? 0, on ? 1 : 0, 26, dt); const title = G.phase === 'title' || G.phase === 'load';
  tq.slerp(cam.quaternion, title ? 1 : 1 - exp(-13 * dt)); aim.set(0, title ? 0 : -.05, -1).applyQuaternion(tq); v.set(title ? -.16 : -.17, title ? .1 : -.22, title ? 0 : -.35).applyQuaternion(cam.quaternion).add(cam.position); spot.position.copy(v); spot.target.position.copy(v).add(aim); spot.target.updateMatrixWorld(); spot.updateMatrixWorld(); U.uTorchP.value.copy(v);
  let far = 4; if (G.phase === 'play') for (far = .3; far < 4; far += .3) { const x = p.x - sin(p.yaw) * far, z = p.z - cos(p.yaw) * far; if (P.block(x, z) < .05 || P.edge(x, z) < .1) break; } G.iris = damp(G.iris ?? 1, clamp(far / 3.2, .34, 1), 5, dt); // the eye closes down near a wall
  const k = (title ? 24 : 66 * G.iris) * G.tk * (1 - .03 * sin(t * 31) * sin(t * 7.3)) * (G.phase === 'dead' ? max(0, 1 - G.deadT * .5) * (sin(t * 40) > -.2 ? 1 : .3) : 1); U.uTorchC.value.set(k, k * .83, k * .60); if (k < .05) U.uTorchC.value.set(0, 0, 0); spot.castShadow = k > .05;
  const f = G.phase === 'end' ? (G.finale < 36 ? 1 : 0) * (1 - clamp(G.endT / 9) * .4) : G.lamps; U.uGlass.value = f; U.uFloodC.value.set(620 * f, 480 * f, 300 * f); if (f < .01) U.uFloodC.value.set(0, 0, 0); flood.castShadow = f > .01;
}
function things(dt, t) {
  glint.n.forEach((g, i) => { glint.w[i] = g.on() ? .35 + .65 * max(0, sin(t * 2.1 + i * 1.3)) ** 6 : 0; }); glint.g.attributes.w.needsUpdate = true;
  const hw = Math.tan(cam.fov * PI / 360) * cam.aspect, show = G.phase === 'play' || G.phase === 'pause' || G.phase === 'intro' && G.introI >= 2, p = G.player, b = clamp((p.v || 0) / 2.6); hook.visible = torchM.visible = G.phase === 'play' || G.phase === 'pause'; if (!hook.visible) { G.up = 1; return; } G.up = damp(G.up ?? 1, 0, 6, dt); const s = clamp(1 - G.swing / .46) * (G.swing > 0 ? 1 : 0), k = G.swing > 0 ? (s < .28 ? -ease(s / .28) * .35 : s < .5 ? -.35 + 1.35 * ease((s - .28) / .22) : 1 - ease((s - .5) / .5)) : 0, bx = cos(p.bob) * .010 * b, by = abs(sin(p.bob)) * .012 * b, lag = clamp(-inp.lx * 2, -.04, .04);
  hook.position.set(min(.34, hw * .50) + bx - .17 * max(0, k) + lag, -.375 + by - .28 * G.up + .10 * k + .03 * max(0, -k), -.62 - .10 * max(0, k)); hook.rotation.set(-.55 - .85 * max(0, k) + .5 * max(0, -k), .35 + .5 * k, .20 + 1.05 * max(0, k) - .35 * max(0, -k));
  torchM.position.set(-min(.29, hw * .50) + bx * .7 + lag, -.265 + by - .28 * G.up - (G.torch ? 0 : .035), -.47); torchM.rotation.set(.10 - (G.torch ? 0 : .3), PI - .12, 0);
}
function overlay(dt) {
  if (hintT > 0) { hintT -= dt; if (hintT <= 0) $('#hint').classList.remove('on'); } else if (hintQ.length && G.live && (hintT -= dt) < -.35) { const [s, h] = hintQ.shift(); $('#hint').textContent = s; $('#hint').classList.add('on'); hintT = h; }
  if (!G.live) return; const p = G.player; let to = null, best = 1e9; if (G.finale) to = { x: 0, z: 22 }; else if (G.got.length === 5) to = { x: 0, z: -20.4 }; else if (!G.got.length) to = fuses[0]; else for (const f of fuses) if (!f.done) { const d = hypot(f.x - p.x, f.z - p.z); if (d < best) { best = d; to = f; } }
  let wa = 0, wd = 4.2; for (const q of plants.list) if (!q.dead && (/rear|strike/.test(q.st) || (q.st === 'rise' && !q.path)) || (q.st === 'under' && q.aim?.who === p && q.d < 2.6)) if (q.d < wd) { const k = Math.atan2(q.x - p.x, -(q.z - p.z)) + p.yaw, n = Math.atan2(sin(k), cos(k)); if (abs(n) > .55) { wa = n; wd = q.d; } } $('#warn').classList.toggle('on', wd < 4.2); if (wd < 4.2) $('#warn').style.setProperty('--w', wa + 'rad');
  const dx = to.x - p.x, dz = to.z - p.z, d = hypot(dx, dz), a = Math.atan2(dx, -dz) + p.yaw; $('#way').style.setProperty('--a', a + 'rad'); $('#way b').textContent = (d < 1.8 ? 'here' : Math.round(d) + ' m'); $('#bCut').classList.toggle('now', !!plants.held || plants.list.some(q => !q.dead && (q.st === 'rear' || q.st === 'strike') && q.d < 2.4)); post.out.uniforms.uPulse.value = sin(U.uTime.value * 6); document.body.classList.toggle('weak', G.hp <= 1); $('#hp').style.setProperty('--hp', G.hp);
}

// ---------------------------------------------------------------- set-up
let scale = 1; const calm = matchMedia('(prefers-reduced-motion:reduce)').matches ? .15 : 1;
function resize() { const w = innerWidth, h = innerHeight; if (!w || !h) return; let k = min(devicePixelRatio || 1, 2.2); k = min(k, Math.sqrt(Q.px / (w * h))) * scale; renderer.setPixelRatio(1); const W_ = max(64, Math.round(w * k / 2) * 2), H_ = max(64, Math.round(h * k / 2) * 2); renderer.setSize(W_, H_, false); post.size(W_, H_); cam.aspect = w / h; cam.fov = cam.aspect < 1 ? 70 : cam.aspect < 1.5 ? 62 : 56; cam.updateProjectionMatrix(); fx.scale.value = H_ / (2 * Math.tan(cam.fov * PI / 360)); glint.s.value = H_; if (W) W.meadow.last.set(1e9, 0, 0, 0); }
function makeThings() {
  const L = A.layout; lampMesh = new THREE.Group(); const lm = mesh(A, 'lamp', W.props, { moving: true }); lampMesh.add(lm); lampMesh.scale.setScalar(1.15); lampMesh.visible = false; scene.add(lampMesh);
  const fm = mat({ name: 'fuse', defines: { VCOL: 1 }, frag: `alb = vC.rgb * vC.rgb; me = vC.a; ro = mix(.22, .34, me); alb *= mix(.7, 1.05, texture2D(tNoise, vUv * .6 + vW.xy).g);` }), fg = geometry(A, 'fuse'), pos = []; glint = { n: [] };
  const lab = new THREE.PlaneGeometry(.135, .085); lab.translate(0, .15, 0); const st = new THREE.BoxGeometry(.012, .17, .006); st.translate(0, .06, -.006);
  L.fuses.forEach((f, i) => { const m = new THREE.Mesh(fg, fm), g = new THREE.Group(); m.scale.setScalar(fg.userData.s * 1.45); m.castShadow = true; g.add(m); g.position.set(f.p[0], f.p[1] + .036, f.p[2]); m.rotation.set(0, f.yaw * PI / 180, PI / 2); scene.add(g); const o = { i, x: f.p[0], z: f.p[2], m: g.children[0], q: i ? plants.quad(f.p[0], f.p[2]) : -1, done: 0 }; fuses.push(o); glint.n.push({ on: () => !o.done && G.phase === 'play' }); pos.push(f.p[0], f.p[1] + .05, f.p[2]); const l = new THREE.Mesh(lab, W.labelMat), q = new THREE.Mesh(st, W.labelMat); const yaw = Math.atan2(0 - f.p[0], 6 - f.p[2]); l.material.side = THREE.DoubleSide; for (const k of [l, q]) { k.position.set(f.p[0] + cos(yaw) * .17, f.p[1] - .01, f.p[2] - sin(yaw) * .17); k.rotation.set(-.12, yaw, .05); scene.add(k); } });
  L.lamps.forEach((l, i) => { const m = new THREE.Group(); m.add(mesh(A, 'lamp', W.props, { moving: true })); m.position.set(l[0], l[1] + (l[1] ? 0 : P.height(l[0], l[2])), l[2]); m.rotation.y = i * 2; m.scale.setScalar(1.15); scene.add(m); const o = { x: l[0], z: l[2], m, got: false }; pickups.push(o); glint.n.push({ on: () => !o.got && G.phase === 'play' }); pos.push(l[0], l[1] + .2, l[2]); });
  const ng = pos.length / 3; glint.s = { value: 800 }; glint.w = new Float32Array(ng); glint.g = new THREE.BufferGeometry(); glint.g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); glint.g.setAttribute('w', new THREE.BufferAttribute(glint.w, 1));
  const gp = new THREE.Points(glint.g, new THREE.ShaderMaterial({ name: 'glint', uniforms: { s: glint.s }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `uniform float s; varying float a; attribute float w; void main(){ vec4 v = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v; gl_Position.z -= .002 * gl_Position.w; a = w * smoothstep(34., 20., -v.z) * smoothstep(.6, 1.6, -v.z); gl_PointSize = s * .05 * (.55 + 2.2 / max(-v.z, 1.)); }`,
    fragmentShader: `varying float a; void main(){ vec2 p = abs(gl_PointCoord - .5) * 2.; float r = length(p); float c = exp(-r * r * 26.) * 1.4 + .30 * exp(-p.x * p.x * 900.) * exp(-p.y * 5.) + .30 * exp(-p.y * p.y * 900.) * exp(-p.x * 5.) + .05 * exp(-r * 5.); gl_FragColor = vec4(vec3(1., .88, .66) * c * a * smoothstep(1., .7, r), 1.); }` })); gp.frustumCulled = false; gp.renderOrder = 21; scene.add(gp);
  // what is in your hands
  const steel = mat({ name: 'steel', defines: { VCOL: 1, INHAND: 1 }, frag: `float n = texture2D(tNoise, vUv * 1.7).r, s = texture2D(tNoise, vUv * vec2(9., .7)).b; if (vC.a > .5){ alb = mix(vec3(.20, .105, .045), vec3(.34, .19, .085), n) * mix(.6, 1.1, s); ro = .55; } else { float r = smoothstep(.48, .68, n * .7 + s * .3); alb = mix(vec3(.30, .28, .25), vec3(.15, .072, .035), r); me = mix(.45, .05, r); ro = mix(.46, .85, r) + s * .12; N = normalize(N + (s - .5) * .12); }` }); hook = new THREE.Group(); hook.add(mesh(A, 'hook', steel, { moving: true, cast: false })); hook.scale.setScalar(.86); torchM = new THREE.Group(); torchM.add(mesh(A, 'torch', W.inHand, { moving: true, cast: false })); cam.add(hook, torchM); scene.add(cam);
  // the valley beyond, only seen at the end
  valley = new THREE.Group(); valley.visible = false; scene.add(valley); const hgt = (x, z) => -16 + 9 * sin(x * .006 + 1) * cos(z * .005) + 70 * clamp((z - 420) / 900) ** 1.5 + 5 * sin(x * .021 + z * .013) - 14 * exp(-((x * .004 + sin(z * .004)) ** 2) * 3), g = new THREE.PlaneGeometry(2400, 1500, 70, 60); g.rotateX(-PI / 2); g.translate(0, 0, 790); { const q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), z = q.getZ(i); q.setY(i, hgt(x, z) - 9 * clamp(1 - (z - 40) / 60) * 0); } g.computeVertexNormals(); }
  valley.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: `varying vec3 vW, vN; void main(){ vW = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`, fragmentShader: LIB + `varying vec3 vW, vN; void main(){ vec2 c = vW.xz * .012; vec2 f = fract(c + .2 * sin(c.yx * 2.3)) - .5; float hedge = smoothstep(.06, .0, min(abs(f.x), abs(f.y))), n = texture2D(tNoise, vW.xz * .0021).r, k = h21(floor(c + .2 * sin(c.yx * 2.3))); vec3 a = mix(vec3(.030, .042, .020), vec3(.060, .060, .032), k) * (.5 + n); a *= mix(1., .28, max(hedge, smoothstep(.6, .7, n))); vec3 col = a * (uAmbS * 2. + uMoonC * max(dot(normalize(vN), MD), 0.) * .32); float d = length(vW - cameraPosition); gl_FragColor = vec4(mix(skyGrad(vec3(0., .02, 1.)) * .55, col, exp(-d * .0016)), 1.); }` })));
  const R = rnd(8), pp = [], ps = []; for (let i = 0; i < 90; i++) { const cx = (R() - .5) * 1500, cz = 215 + R() * R() * 1000, n = 3 + R() * 26; for (let j = 0; j < n; j++) { const x = cx + (R() - .5) * 90, z = cz + (R() - .5) * 60; pp.push(x, hgt(x, z) + 2.2, z); ps.push(R()); } } const vg = new THREE.BufferGeometry(); vg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); vg.setAttribute('s', new THREE.Float32BufferAttribute(ps, 1)); const vp = new THREE.Points(vg, new THREE.ShaderMaterial({ uniforms: { ...U, h: glint.s }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute float s; uniform float h, uTime; varying float a; void main(){ vec3 p = position + vec3(sin(uTime * .11 + s * 60.), 0., cos(uTime * .09 + s * 41.)) * 5.; vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; a = (.6 + .4 * sin(uTime * (1. + s) + s * 50.)) * exp(v.z * .0011); gl_PointSize = max(h * .0042, h * 2.2 / -v.z); }`, fragmentShader: `varying float a; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .46, .12) * exp(-r * r * 5.) * a * 2.6, 1.); }` })); vp.frustumCulled = false; valley.add(vp);
}
async function boot() {
  const bar = $('#load i'), fail = m => { $('#load').classList.add('bad'); $('#load p').textContent = m; };
  try { const c = $('#c'); renderer = new THREE.WebGLRenderer({ canvas: c, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false }); } catch { return fail('This game needs WebGL 2, and this browser will not give it one.'); }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap; renderer.info.autoReset = false; renderer.setClearColor(0x000000, 1); $('#c').addEventListener('webglcontextlost', e => { e.preventDefault(); fail('The graphics were interrupted. Reload to carry on.'); $('#load').classList.add('on'); });
  try { A = await loadAssets(FILES, k => { bar.style.transform = `scaleX(${k})`; }); } catch (e) { console.error(e); return fail('Part of the garden did not load. Check the connection and reload.'); }
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(60, 1, .06, 1600); cam.rotation.order = 'YXZ'; post = new Post(renderer, Q); W = buildWorld(A, scene, Q); P = W.P; plants = new Plants(A, scene, P, Q, hooks); plants.gather(Q.armNear < 7 ? 9 : 14); fx = new FX(scene, P); makeThings();
  moon = new THREE.DirectionalLight(); moon.position.copy(MOON).multiplyScalar(48); moon.castShadow = true; Object.assign(moon.shadow.camera, { left: -27, right: 27, top: 24, bottom: -24, near: 2, far: 96 }); moon.shadow.mapSize.set(Q.moon, Q.moon); moon.shadow.autoUpdate = false; moon.shadow.needsUpdate = true; scene.add(moon, moon.target);
  spot = new THREE.SpotLight(); spot.angle = .50; spot.distance = 17; spot.castShadow = true; spot.shadow.camera.near = .22; spot.shadow.mapSize.set(Q.torch, Q.torch); scene.add(spot, spot.target); flood = new THREE.SpotLight(); flood.position.set(0, 2.7, -19.7); flood.target.position.set(0, .9, 6); flood.angle = 1.02; flood.distance = 62; flood.shadow.camera.near = .5; flood.shadow.mapSize.set(1024, 1024); flood.castShadow = true; scene.add(flood, flood.target); U.uFloodP.value.copy(flood.position);
  resize(); addEventListener('resize', () => { clearTimeout(resize.t); resize.t = setTimeout(resize, 60); }); bindInput(); bindMenus(); reset(true); G.phase = 'title'; camera(0, 0); cam.updateMatrixWorld(); lights(.1, 0); scene.updateMatrixWorld(true); W.meadow.update(cam, true); plants.draw(cam, .016, []);
  // render once so the shadow maps exist, then point the shaders at them
  const dark = []; scene.traverse(o => { if (!o.visible) { dark.push(o); o.visible = true; } }); spot.castShadow = flood.castShadow = true; renderer.setRenderTarget(post.rt); renderer.render(scene, cam); for (const o of dark) o.visible = false; // everything compiles now, not mid-chase
  if (renderer.getContext().getError() && Q.msaa) { Q.msaa = 0; resize(); } // a few drivers cannot resolve multisampled depth
  for (const [l, t, m] of [[moon, 'tMoonS', 'uMoonM'], [spot, 'tTorchS', 'uTorchM'], [flood, 'tFloodS', 'uFloodM']]) { U[t].value = l.shadow.map.texture; U[m].value = l.shadow.matrix; l.shadow.map.texture.generateMipmaps = false; }
  scene.traverse(o => { if (o.name === 'weeds' || o.name === 'ivy') o.castShadow = false; }); // they stay in the moon's map, which is never redrawn
  const hot = window.claude?.hot; hot?.snapshot?.(() => ({ got: G.got, stock: G.stock, time: G.time, cuts: G.cuts, retry: G.retry, seen: G.seen })); const resume = d => { if (d?.got?.length) { G.saved = d; $('#bResume').hidden = false; } }; hot?.ready ? hot.ready(resume) : resume(hot?.data); const sv = store.get('run', null); if (!G.saved && sv?.got?.length && sv.got.length <= 5) resume(sv);
  $('#load').classList.remove('on'); show('title'); G.fadeTo = 0; requestAnimationFrame(frame);
}
function bindMenus() {
  $('#bStart').onclick = begin; $('#bResume').onclick = () => { snd.start(); reset(true); const d = G.saved; Object.assign(G, { stock: max(1, d.stock | 0), time: +d.time || 0, cuts: d.cuts | 0, retry: d.retry | 0, seen: d.seen || {} }); for (const i of d.got) if (fuses[i] && !fuses[i].done) { fuses[i].done = 1; fuses[i].m.visible = false; G.got.push(i); } hud(); G.phase = 'play'; G.live = true; G.fade = 1; show(''); }; $('#bMenu').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); pause(true); }); $('#bBack').onclick = () => pause(false); $('#bAgain').onclick = again; $('#bEnd').onclick = () => { G.ended = 0; valley.visible = false; G.phase = 'title'; G.torch = true; G.finale = 0; G.lamps = 0; store.set('run', null); reset(true); G.phase = 'title'; G.live = false; show('title'); $('#bResume').hidden = true; G.fade = 1; }; $('#bQuit').onclick = () => { reset(true); G.phase = 'title'; G.live = false; G.fade = 1; show('title'); };
  const sb = $('#bSound'), paint = () => { sb.setAttribute('aria-pressed', snd.on); sb.textContent = snd.on ? 'Sound on' : 'Sound off'; }; paint(); sb.onclick = () => { snd.start(); snd.mute(snd.on); store.set('sound', snd.on); paint(); }; const s = $('#sens'); s.value = inp.sens; s.oninput = () => { inp.sens = +s.value; store.set('sens', inp.sens); }; const pb = [...document.querySelectorAll('#pic button')], mark = () => pb.forEach(b => b.setAttribute('aria-pressed', store.get('tier', 'auto') === b.dataset.q)); mark(); for (const b of pb) b.onclick = () => { store.set('tier', b.dataset.q); mark(); const { msaa, px, near, mid, far } = TIERS[pickTier()]; Object.assign(Q, { msaa, px, near, mid, far }); scale = 1; settle = 0; resize(); }; const br = $('#bright'); br.value = store.get('bright', 1); const expo = post.out.uniforms.uExp, e0 = expo.value, set = () => { expo.value = e0 * br.value; }; set(); br.oninput = () => { store.set('bright', +br.value); set(); }; 
}
let last = 0, acc = [], settle = 0;
function frame(now) {
  requestAnimationFrame(frame); if (globalThis.garden.hold) return; const raw = (now - last) / 1000; last = now; const dt = clamp(raw, .001, .05); renderer.info.reset(); if (G.phase === 'pause') { if ((frame.n = (frame.n | 0) + 1) % 4) return; } update(G.phase === 'pause' ? 0 : dt); const o = post.out.uniforms; o.uHurt.value = clamp(G.hurt); o.uFade.value = clamp(G.fade); post.render(scene, cam);
  if (raw < .2 && G.phase !== 'pause') acc.push(raw); if (acc.length >= 50) { const m = acc.sort((a, b) => a - b)[25]; acc = []; if (settle++ > 0) { const old = scale; if (m > 1 / 34 && scale > .52) scale = max(.52, scale * .86); else if (m < 1 / 56 && scale < 1 && (frame.up = (frame.up | 0) + 1) < 4) scale = min(1, scale * 1.07); if (scale !== old) resize(); } } G.fps = raw;
}
globalThis.garden = { G, U, inp, act, snd, step: (dt, n = 1) => { for (let i = 0; i < n; i++) update(dt); }, get plants() { return plants; }, get world() { return W; }, get cam() { return cam; }, get renderer() { return renderer; }, get post() { return post; }, fuses, pickups, begin, play, skipIntro, lightsOn, finish, reset, draw: () => post.render(scene, cam) };
boot();
