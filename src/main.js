import * as THREE from 'three';
import { buildWorld, floorAt, rayWorld, dist, normalAt, RACK, RACK_Z, BASE, spawnPoint, ROUTES, routePoint, LOBBY } from './world.js';
import { Ape, Arms, GUNS, TEAMS, aimAt, makeGun, makeGrenade, makeMag, makeHelmet, makeVest, loadCustomModels } from './models.js';
import { FX, Sound } from './fx.js';
import { Net } from './net.js';
import { low, flatten } from './quality.js';
import { ArmMover, HEAD } from './arms.js';
import { BotBody } from './bots.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), $ = q => document.querySelector(q), Q = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v, a = -200, b = 200) => Number.isFinite(v) ? clamp(v, a, b) : 0, r3 = v => Math.round(v * 1000) / 1000;
const WIN = 40, ROUND = 480, PER_TEAM = 5;

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1 : 1.5)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92; renderer.shadowMap.enabled = !low; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFoveation(1); $('#view').append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .02, 500), rig = new THREE.Group(); cam.rotation.order = 'YXZ'; rig.add(cam); scene.add(rig);
addEventListener('resize', () => { if (renderer.xr.isPresenting) return; cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const snd = new Sound(), net = new Net(); let world, fx, custom = {};
// ---------- match state ----------
const players = new Map(); // id -> player record (host is the authority for hp, gear effects and score)
const nades = [], score = [0, 0]; let clock = ROUND, over = 0, playing = false, myId = 'h', worldTime = 0;
// p is .62 below the eyes: ground level when an ape rests on the ground
const mk = (id, name, team, bot) => ({ id, name, team, bot, p: spawnPoint(team), yaw: team ? Math.PI : 0, pitch: 0, w: 0, hel: 0, ves: 0, hp: 100, dead: 0, k: 0, d: 0, tgt: null, vr: 0, safe: 0 });
const me = { ammo: [30, 6, 14], spare: [1, 1, 1], nades: 0, cool: 0, kick: 0, hurt: 0, blast: 0 };
let lobby = null, choosing = false, live = false, joining = Promise.resolve(); // lobby: you, while you are still picking a side
const self = () => lobby || players.get(myId);
const teamCount = (t, human) => [...players.values()].filter(q => q.team === t && (!human || !q.bot)).length;

function addPlayer(q) { players.set(q.id, q); q.ape = new Ape(q.team, q.name); scene.add(q.ape.root); applyCustom(q.ape); q.ape.bake(); if (q.id === myId) { q.ape.root.visible = false; } return q; }
function removePlayer(id) { const q = players.get(id); if (q) { q.ape.dispose(); players.delete(id); } }
function applyCustom(a) { const h = custom['helmet' + a.team], v = custom['vest' + a.team]; if (h) { a.helmet.clear(); a.helmet.add(h.clone()); } if (v) { a.vest.clear(); a.vest.add(v.clone()); } if (custom.rifle) { skin(a.guns[0]); } }
function skin(g) { for (const c of g.children) if (c !== g.flash) c.visible = false; const m = custom.rifle.clone(); g.add(m); }

// ---------- host: bots ----------
const BOT = ['Bramble', 'Knuckles', 'Mossy', 'Chestnut', 'Tango', 'Fig', 'Burl', 'Pinecone', 'Rusty', 'Twig', 'Acorn', 'Boulder', 'Sprout', 'Hickory']; let botN = 0;
function balance() {
  for (const t of [0, 1]) {
    const bots = [...players.values()].filter(q => q.team === t && q.bot); let n = teamCount(t);
    while (n > PER_TEAM && bots.length) { removePlayer(bots.pop().id); n--; }
    while (n < PER_TEAM) { const b = addPlayer(mk('b' + botN, BOT[botN++ % BOT.length], t, true)); respawnBot(b); n++; }
  } roster();
}
const chest = q => q.p.clone().setY(q.p.y + .28), eyes = q => q.p.clone().setY(q.p.y + HEAD), wrap = a => ((a % 6.2832) + 9.4248) % 6.2832 - 3.1416;
function respawnBot(b) { b.p = spawnPoint(b.team); b.hp = 100; b.dead = 0; b.hel = b.ves = 1; b.w = Math.random() < .25 ? 1 : 0; b.route = Math.random() * ROUTES.length | 0; b.wp = 0; b.look = 0; b.enemy = null; b.shots = GUNS[b.w].mag; b.cd = 1; b.strafe = 1; b.safe = 2; b.mark = 0; b.detour = 0; b.fails = 0; (b.body ??= new BotBody()).place(b.p); b.from = b.p.clone(); }
/** Pick a new point on the ground that this bot can see and head for it. */
function reroute(b) {
  const o = eyes(b); let best = null, least = Infinity;
  ROUTES.forEach((r, k) => r.forEach((_, i) => { const w = routePoint(k, i, b.team); if (w.y || w.climb || i < 1) return; const d = V(w.x - o.x, floorAt(w.x, w.z, 3) + HEAD - o.y, w.z - o.z), L = d.length(), cost = L * (.7 + Math.random() * .6); if (L < 3 || L > 45 || cost >= least || rayWorld(o, d.divideScalar(L), L) < L - 1) return; least = cost; best = [k, i]; }));
  if (best) [b.route, b.wp] = best; else b.wp = Math.max(0, b.wp - 1);
}
function botThink(b, dt) {
  const G = GUNS[b.w], eye = eyes(b); b.cd -= dt; b.look -= dt; b.safe -= dt;
  if (b.look < 0) {
    b.look = .25 + Math.random() * .15; const was = b.enemy; b.enemy = null; let best = 50;
    for (const q of players.values()) { if (q.team === b.team || q.dead) continue; const d = chest(q).sub(eye), L = d.length(); d.divideScalar(L); if (L > best) continue; const f = -Math.sin(b.yaw) * d.x - Math.cos(b.yaw) * d.z; if (f < .1 && L > 9 && was !== q) continue; if (rayWorld(eye, d, L) < L - .3) continue; best = L; b.enemy = q; }
    if (b.enemy && b.enemy !== was) { b.cd = Math.max(b.cd, .5 + Math.random() * .5); b.settle = 0; } if (Math.random() < .3) b.strafe *= -1;
  }
  let dir = null, opt = {}, yaw = b.yaw, pitch = 0; const w = routePoint(b.route, b.wp, b.team), climbing = w.climb && Math.hypot(w.x - b.p.x, w.z - b.p.z) < 1.8 && !b.detour;
  const fight = b.enemy && !b.enemy.dead && !climbing;
  if (fight) { // fire with one hand, keep hopping about on the other
    const d = chest(b.enemy).sub(eye), L = d.length(); yaw = Math.atan2(-d.x, -d.z); pitch = Math.asin(d.y / L); b.settle = Math.min(1, (b.settle || 0) + dt * .5); const adv = L > (b.w ? 8 : 20) ? .8 : L < 5 ? -.7 : .1;
    dir = V(-Math.sin(yaw) * adv + Math.cos(yaw) * b.strafe * .6, 0, -Math.cos(yaw) * adv - Math.sin(yaw) * b.strafe * .6).normalize(); opt = { aiming: true, pace: .85 }; if (Math.random() < dt * .35) b.body.hop();
    if (b.cd <= 0 && Math.abs(wrap(yaw - b.yaw)) < .2) {
      if (b.shots <= 0) { b.shots = G.mag; b.cd = G.reload + .5; snd.play('reload', { at: b.p, vol: .5 }); }
      else { b.shots--; b.burst = (b.burst || 0) + 1; b.cd = G.auto ? (b.burst % 5 ? G.rate * 1.25 : .5 + Math.random() * .6) : G.rate + .3 + Math.random() * .4;
        const dirs = [], err = .058 - .03 * b.settle + (b.enemy.ape?.speed || 0) * .003; for (let i = 0; i < G.pellets; i++) dirs.push(d.clone().normalize().add(V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar((err + (i ? G.spread : 0)) * 2)).normalize());
        fire(b, eye.clone(), dirs); if (L > 9 && L < 24 && Math.random() < .012) toss(b, eye.clone(), d.clone().normalize().multiplyScalar(L * .62).add(V(0, 5, 0))); }
    }
  } else {
    if (b.shots < G.mag * .4 && b.cd <= 0) { b.shots = G.mag; b.cd = G.reload; }
    dir = V(w.x - b.p.x, 0, w.z - b.p.z); const L = dir.length(); dir.normalize(); if (climbing) { dir.set(0, 0, b.team ? 1 : -1); opt.climb = true; }
    if (climbing ? b.p.y > w.climb - .25 && floorAt(b.p.x, b.p.z, b.p.y + .3) > w.climb - .4 : L < (w.y ? .9 : 1.3)) { b.wp++; b.fails = 0; if (b.wp >= ROUTES[b.route].length) { b.wp = 1; reroute(b); if (b.wp >= ROUTES[b.route].length - 1) b.wp = ROUTES[b.route].length >> 1; } }
    if (w.y && b.p.y < w.y - 1.2) reroute(b); // fell off a bridge or platform
    yaw = Math.atan2(-dir.x, -dir.z); if (L > 7 && !w.y && Math.random() < dt * .22) b.body.hop();
  }
  if (b.detour > 0) { b.detour = Math.max(0, b.detour - dt); if (dir) dir.set(-dir.z * b.strafe, 0, dir.x * b.strafe); opt.climb = false; }
  if ((b.mark += dt) > 1.6) { if (!fight && b.from.distanceTo(b.p) < .7) { b.body.arms.drop(); b.strafe *= -1; b.detour = .7; b.body.wait = 0; b.body.hop(); if (++b.fails > 2) { b.fails = 0; reroute(b); } } b.mark = 0; b.from.copy(b.p); }
  b.yaw += clamp(wrap(yaw - b.yaw), -7 * dt, 7 * dt); b.pitch += (pitch - b.pitch) * Math.min(1, dt * 8);
  const A = b.body.move(dt, dir, opt), H = b.body.head; b.p.set(H.x, H.y - HEAD, H.z);
  const up = V(0, 1, 0), local = v => v.clone().sub(b.p).applyAxisAngle(up, -b.yaw), hold = fight || opt.climb ? null : local(A.hands[1].pos), gun = fight ? V(.15, .4, -.32) : hold || local(A.hands[1].pos), tilt = fight ? b.pitch : .25;
  b.rhS = (b.rhS || gun).lerp(gun, Math.min(1, dt * 24)); const lh = local(A.hands[0].pos); b.tilt = (b.tilt || 0) + (tilt - (b.tilt || 0)) * Math.min(1, dt * 10); b.vr = [...lh.toArray(), ...b.rhS.toArray(), Math.sin(b.tilt / 2), 0, 0, Math.cos(b.tilt / 2)].map(v => Math.round(v * 100) / 100);
}

// ---------- combat ----------
const seg = (o, d, c, r) => { const m = o.clone().sub(c), b = m.dot(d), q = m.lengthSq() - r * r; if (q > 0 && b > 0) return Infinity; const D = b * b - q; return D < 0 ? Infinity : Math.max(0, -b - Math.sqrt(D)); };
function trace(shooter, o, d) {
  let t = rayWorld(o, d), hit = null, head = false;
  for (const q of players.values()) {
    if (q === shooter || q.dead || q.team === shooter.team) continue; const a = seg(o, d, V(q.p.x + Math.sin(q.yaw) * .04, q.p.y + .63, q.p.z + Math.cos(q.yaw) * .04), .2); if (a < t) { t = a; hit = q; head = true; }
    for (const [y, r] of [[.34, .25], [.17, .2]]) { const s = seg(o, d, V(q.p.x, q.p.y + y, q.p.z), r); if (s < t - .02) { t = s; hit = q; head = false; } }
  } return { p: o.clone().addScaledVector(d, t), hit, head };
}
function muzzleOf(q) { if (q.id === myId) { const w = view.guns[q.w]; return w.localToWorld(GUNS[q.w].muzzle.clone()); } const w = q.ape.guns[q.w]; q.ape.root.updateMatrixWorld(true); return w.localToWorld(GUNS[q.w].muzzle.clone()); }
/** Draw and play a shot. Hits only count when the shooter (or the host, for bots) runs this. */
function fire(q, o, dirs, remote = false) {
  const G = GUNS[q.w], mz = muzzleOf(q), hits = [];
  for (const d of dirs) { const h = trace(q, o, d); fx.tracer(mz, h.p); if (h.hit) { fx.thud(h.p); hits.push([h.hit.id, h.head ? 1 : 0]); if (h.hit.id === myId) snd.play('hit', { vol: .8 }); } else { fx.impact(h.p, d); if (Math.random() < .4) snd.play('wood', { at: h.p, vol: .35, ref: 2 }); } }
  fx.muzzle(mz, dirs[0]); if (q.id === myId) { view.flashT = .045; snd.play(G.sound, { vol: .75 }); } else { q.ape.flash(); const far = mz.distanceTo(camPos()) > 34; snd.play(far ? 'distant' : G.sound, { at: mz, vol: far ? 1.4 : 1, ref: 6 }); }
  if (G.sound !== 'shotgun') fx.casing(mz.clone().addScaledVector(dirs[0], -.55), V(-dirs[0].z, 0, dirs[0].x));
  if (!remote) { const m = { t: 'f', id: q.id, w: q.w, o: o.toArray().map(r3), d: dirs.map(d => d.toArray().map(r3)) }; if (net.isHost) { net.all(m); for (const [id, h] of hits) damage(players.get(id), q, G.dmg * (h ? G.head : 1), h, q.w); } else net.send({ ...m, hits }); if (q.id === myId && hits.length) mark(hits.some(h => h[1])); }
}
function damage(v, by, amt, head, w) {
  if (!net.isHost || !v || v.dead || over || v.safe > 0 || (by && by.team === v.team && by !== v)) return; amt *= head ? (v.hel ? .55 : 1) : (v.ves ? .68 : 1); if (by?.bot && !v.bot) amt *= .6; v.hp -= amt; v.lastHit = worldTime;
  if (v.id === myId) me.hurt = 1;
  if (v.hp <= 0) { v.hp = 0; v.dead = 4; v.d++; if (by && by !== v) { by.k++; score[by.team]++; } const m = { t: 'k', a: by?.id, b: v.id, w, h: head ? 1 : 0 }; net.all(m); onKill(m); roster(); if (Math.max(...score) >= WIN) endRound(); }
}
function onKill(m) {
  const a = players.get(m.a), b = players.get(m.b); if (!b) return; const how = m.w === 9 ? 'blew up' : a === b ? 'fell' : 'shot';
  feed.unshift(`${a && a !== b ? a.name + ' ' : ''}${how} ${b.name}${m.h ? ' (head)' : ''}`); feed.length = Math.min(feed.length, 5);
  if (m.a === myId && a !== b) { say(`You got ${b.name}`); snd.play('bell', { vol: .35, rate: 1.5 }); }
}
function toss(q, p, v, remote) { const m = makeGrenade(); m.position.copy(p); m.scale.setScalar(1.25); scene.add(m); nades.push({ m, v, t: 2.6, by: q.id }); if (!remote) { const msg = { t: 'n', id: q.id, p: p.toArray().map(r3), v: v.toArray().map(r3) }; net.isHost ? net.all(msg) : net.send(msg); } snd.play('equip', { at: p, vol: .6 }); }
function boom(n) {
  const p = n.m.position.clone().add(V(0, .15, 0)); fx.explode(p); const L = p.distanceTo(camPos()); snd.play('explosion', { at: p, vol: 2.2, ref: 9 }); if (L < 11) me.blast = Math.max(me.blast, 1.25 - L / 11);
  if (net.isHost) { const by = players.get(n.by); for (const q of players.values()) { const c = chest(q), d = c.sub(p), D = d.length(); if (D > 6.5 || rayWorld(p, d.divideScalar(D || 1), D) < D - .35) continue; damage(q, by, 135 * (1 - D / 7), 0, 9); } }
}
function stepNades(dt) {
  for (let i = nades.length - 1; i >= 0; i--) {
    const n = nades[i], p = n.m.position; n.t -= dt; n.v.y -= 12 * dt; const L = n.v.length() * dt, d = n.v.clone().normalize(), t = rayWorld(p, d, L + .08); p.addScaledVector(d, Math.min(L, Math.max(0, t - .06)));
    if (dist(p) < .08) { const u = normalAt(p), k = n.v.dot(u); if (k < 0) { if (k < -1.2) snd.play('wood', { at: p, vol: .4 }); n.v.addScaledVector(u, -1.4 * k).multiplyScalar(.72); } }
    n.m.rotation.x += dt * Math.min(9, n.v.length() * 2); if (n.t <= 0) { boom(n); n.m.removeFromParent(); nades.splice(i, 1); }
  }
}

// ---------- rounds ----------
function endRound() { over = 9; const m = { t: 'o', s: score }; net.all(m); showEnd(); }
let endText = ''; function showEnd() { endText = score[0] === score[1] ? 'Draw' : `${TEAMS[score[0] > score[1] ? 0 : 1].name} win`; snd.play('bell', { vol: .7, rate: .7 }); }
function newRound() { score[0] = score[1] = 0; clock = ROUND; over = 0; for (const q of players.values()) { q.k = q.d = 0; revive(q); } roster(); }
function revive(q) { q.hp = 100; q.dead = 0; q.hel = q.ves = 0; q.safe = 3; if (q.bot) respawnBot(q); else if (q.id === myId) spawnMe(); else { const p = spawnPoint(q.team); q.p.copy(p); q.tgt = null; net.to(q.id, { t: 'r', p: p.toArray() }); } }
/** Put your head above this spot, facing the way you should. */
function spawnMe(at) {
  const s = self(); s.p.copy(at || spawnPoint(s.team)); s.hp = 100; s.dead = 0; me.ammo = GUNS.map(g => g.mag); me.spare = [1, 1, 1]; me.nades = 0; s.w = 0; s.hel = s.ves = 0; view.magOut = false; endText = '';
  const face = lobby || s.team ? 0 : Math.PI, y = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ').y; rig.rotation.y = face - y; rig.position.set(0, 0, 0); rig.updateMatrixWorld(true); const c = camPos(); rig.position.set(s.p.x - c.x, s.p.y + HEAD - c.y, s.p.z - c.z); rig.updateMatrixWorld(true); arm.reset(); hint('Grab a helmet and vest off the table with your left grip');
}

// ---------- network messages ----------
function roster() { if (!net.isHost) return; const l = [...players.values()].map(q => [q.id, q.name, q.team, q.k, q.d, q.bot ? 1 : 0]); net.all({ t: 'R', l }); drawBoard(); }
const pack = q => [q.id, r3(q.p.x), r3(q.p.y), r3(q.p.z), r3(q.yaw), r3(q.pitch), q.w, (q.hel ? 2 : 0) | (q.ves ? 4 : 0), Math.ceil(q.hp), r3(q.dead), q.vr || 0];
function readState(q, a) { // everything from the network is range-checked
  q.tgt = { p: V(num(a[1]), num(a[2], -20, 60), num(a[3])), yaw: num(a[4], -1e4, 1e4), pitch: num(a[5], -1.6, 1.6) }; if (!q.seen) { q.seen = 1; q.p.copy(q.tgt.p); } q.w = clamp(a[6] | 0, 0, 2); const f = a[7] | 0; q.hel = f & 2; q.ves = f & 4; q.vr = Array.isArray(a[10]) && a[10].length === 10 ? a[10].map(v => num(v, -4, 4)) : 0;
}
const clean = s => String(s ?? '').replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 14) || 'Ape', vecs = (l, n) => Array.isArray(l) ? l.slice(0, n).map(d => V(num(d?.[0]), num(d?.[1]), num(d?.[2]))) : [];
net.onMsg = (from, m) => {
  if (net.isHost) {
    if (m.t === 'hi') { if (players.has(from)) return; const a = teamCount(0, true), b = teamCount(1, true), want = m.team === 0 || m.team === 1 ? m.team : -1, t = want >= 0 && Math.abs((want ? b + 1 - a : a + 1 - b)) <= 2 ? want : a <= b ? 0 : 1; const q = addPlayer(mk(from, clean(m.name), t, false)); q.safe = 4; q.budget = 0; net.to(from, { t: 'w', id: from, team: t, p: q.p.toArray() }); balance(); say(`${q.name} joined`); return; }
    const q = players.get(from); if (!q) return;
    if (m.t === 's' && !q.dead) readState(q, m.a);
    else if (m.t === 'f' && !q.dead) { const w = clamp(m.w | 0, 0, 2), now = worldTime; if (now < (q.nextShot || 0) - .12) return; q.nextShot = Math.max(now, q.nextShot || 0) + GUNS[w].rate * .85; q.w = w; const [o] = vecs([m.o], 1), d = vecs(m.d, GUNS[w].pellets).map(v => v.normalize()); if (!d.length || o.distanceTo(q.p) > 6) return; fire(q, o, d, true); net.all({ t: 'f', id: from, w, o: o.toArray(), d: d.map(v => v.toArray()) }, from); for (const h of (Array.isArray(m.hits) ? m.hits : []).slice(0, GUNS[w].pellets)) { const v = players.get(h?.[0]); if (!v) continue; const to = chest(v), L = to.distanceTo(o); if (to.sub(o).normalize().dot(d[0]) < (L > 4 ? .93 : .3)) continue; damage(v, q, GUNS[w].dmg * (h[1] ? GUNS[w].head : 1), h[1] ? 1 : 0, w); } }
    else if (m.t === 'n' && !q.dead && worldTime > (q.nextNade || 0)) { q.nextNade = worldTime + .5; const [p, v] = vecs([m.p, m.v], 2); if (!v || p.distanceTo(q.p) > 5) return; v.clampLength(0, 26); toss(q, p, v, true); net.all({ t: 'n', id: from, p: p.toArray(), v: v.toArray() }, from); }
  } else {
    if (m.t === 'w') { myId = m.id; me.team = m.team; me.at = V(...m.p); }
    else if (m.t === 'R') { const ids = new Set(m.l.map(l => l[0])); for (const id of [...players.keys()]) if (!ids.has(id)) removePlayer(id); for (const [id, name, team, k, d, bot] of m.l) { let q = players.get(id); if (q && q.team !== team) { removePlayer(id); q = null; } q ??= addPlayer(mk(id, clean(name), team ? 1 : 0, bot)); q.k = k; q.d = d; } if (players.get(myId) && me.at) { lobby = null; spawnMe(me.at); me.at = null; ready?.(); } drawBoard(); }
    else if (m.t === 'S') { score[0] = m.s[0]; score[1] = m.s[1]; clock = m.c; over = m.o; for (const a of m.l) { const q = players.get(a[0]); if (!q) continue; if (q.id === myId) { if (a[8] < q.hp && !q.dead) me.hurt = 1; q.hp = a[8]; if (a[9] > 0 && !q.dead) q.dead = a[9]; } else { readState(q, a); q.hp = a[8]; if (q.dead && !a[9]) q.p.copy(q.tgt.p); q.dead = a[9]; } } }
    else if (m.t === 'f') { const q = players.get(m.id); if (q && q.id !== myId) { q.w = clamp(m.w | 0, 0, 2); fire(q, vecs([m.o], 1)[0], vecs(m.d, 8), true); } }
    else if (m.t === 'n') { const q = players.get(m.id), [p, v] = vecs([m.p, m.v], 2); if (q) toss(q, p, v, true); }
    else if (m.t === 'k') onKill(m); else if (m.t === 'r') spawnMe(V(...m.p)); else if (m.t === 'o') { score[0] = m.s[0]; score[1] = m.s[1]; showEnd(); }
  }
};
net.onLeave = id => { const q = players.get(id); if (q) { say(`${q.name} left`); removePlayer(id); balance(); } };
net.onLost = () => { const open = net.code.startsWith('OPEN'); connect(open ? 'quick' : 'solo', '', open ? 'The host left. Pick a side for a new match' : 'The host left. Pick a side to play with bots'); };
net.onJoin = id => { roster(); };

// ---------- your view ----------
const view = { g: new THREE.Group(), guns: [], flashT: 0, magOut: false }; rig.add(view.g);
const ammoC = document.createElement('canvas'); ammoC.width = 128; ammoC.height = 48; const ammoT = new THREE.CanvasTexture(ammoC), ammoP = new THREE.Mesh(new THREE.PlaneGeometry(.075, .028), new THREE.MeshBasicMaterial({ map: ammoT, transparent: true, depthWrite: false, fog: false, toneMapped: false })); view.g.add(ammoP);
const wristC = document.createElement('canvas'); wristC.width = 256; wristC.height = 160; const wristT = new THREE.CanvasTexture(wristC), wrist = new THREE.Mesh(new THREE.PlaneGeometry(.13, .081), new THREE.MeshBasicMaterial({ map: wristT, side: THREE.DoubleSide, fog: false, toneMapped: false })); wrist.visible = false; view.g.add(wrist);
const heldMag = makeMag(), heldNade = makeGrenade(); heldMag.visible = heldNade.visible = false; view.g.add(heldMag, heldNade);
const veil = new THREE.Mesh(new THREE.SphereGeometry(.3, 24, 12), new THREE.MeshBasicMaterial({ color: 0x300404, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false })); veil.renderOrder = 99; veil.visible = false; cam.add(veil);
// messages float a little below your gaze; the score board opens in front of you
const panel = (w, h, pw, ph, y, z) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); m.position.set(0, y, z); m.renderOrder = 100; m.visible = false; cam.add(m); return { c, t, m, g: c.getContext('2d'), key: '' }; };
const toast = panel(1024, 300, 1.15, .337, -.33, -1.3), board = panel(1024, 720, 1.15, .81, .08, -1.5); const feed = [];
let ammoKey = '', wristKey = '';
const camPos = () => cam.getWorldPosition(V());
const racks = [];
function buildRacks() { for (const t of [0, 1]) { const s = t ? -1 : 1, z = RACK_Z * s, mkG = (o, x, y, ry) => { o.position.set(x, y, z); o.rotation.y = ry; scene.add(o); return o; }; const h = [-1.5, -1, -.5].map(x => mkG(custom['helmet' + t]?.clone() || flatten(makeHelmet(t)), x, .49, t ? Math.PI : 0)), v = [.4, 1, 1.6].map(x => mkG(custom['vest' + t]?.clone() || flatten(makeVest(t)), x, .68, t ? Math.PI : 0)); for (const x of [-1.5, 0, 1.5]) { const g = makeGun(x ? 0 : 1); if (custom.rifle && x) skin(g); flatten(g, [g.flash]); mkG(g, x, 1.2, Math.PI / 2); g.position.z = (BASE + 10.82) * s; } racks.push({ h, v }); } }
/** The line a bullet will take right now: from the barrel, straight ahead. */
function barrel() { const g = view.guns[self().w]; g.updateWorldMatrix(true, false); return { o: g.localToWorld(GUNS[self().w].muzzle.clone().setZ(-.1)), d: V(0, 0, -1).transformDirection(g.matrixWorld) }; }

function updateView(dt) {
  const s = self(), G = GUNS[s.w]; view.flashT -= dt; view.guns.forEach((g, i) => { g.visible = i === s.w && !s.dead && !lobby; g.flash.visible = view.flashT > 0; if (view.flashT > .03) g.flash.rotation.z = Math.random() * 6; });
  const g = view.guns[s.w], cq = cam.quaternion, R = hands.right, L = hands.left; g.position.copy(R.pos); g.quaternion.copy(R.quat); if (L.fore && !heldMag.visible) { const f = L.pos.clone().sub(R.pos).normalize(), up = V(0, 1, 0).applyQuaternion(R.quat); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), f, up)); } g.rotateX(me.kick * 2.4); me.kick *= Math.exp(-dt * 11);
  if (!lobby && !s.dead) { const { o, d } = barrel(); aimAt.value.copy(trace(s, o, d).p); } // the sight shows exactly where that line ends
  // hands stay on the surface they are holding, even if your real ones go further
  const seen = (h, i) => arm.hands[i].at ? rig.worldToLocal(arm.hands[i].at.clone()) : h.pos.clone();
  const y = new THREE.Euler().setFromQuaternion(cq, 'YXZ').y, off = (x, yy, z) => V(x, yy, z).applyAxisAngle(V(0, 1, 0), y).add(cam.position), sl = off(-.2, -.2, .09), sr = off(.2, -.2, .09), tr = lobby ? seen(R, 1) : R.pos.clone(), tl = L.fore ? G.fore.clone().applyQuaternion(g.quaternion).add(g.position) : seen(L, 0), ql = L.fore ? g.quaternion : L.quat;
  s.vr = [tl, tr].flatMap(p => p.clone().applyMatrix4(rig.matrixWorld).sub(s.p).applyAxisAngle(V(0, 1, 0), -s.yaw).toArray().map(r3)).concat(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rig.rotation.y - s.yaw).multiply(g.quaternion).toArray().map(r3));
  view.arms.set(sl, sr, tl, tr, ql, g.quaternion); view.g.visible = !s.dead;
  const k = `${me.ammo[s.w]}/${view.magOut}`; if (k !== ammoKey) { ammoKey = k; const x = ammoC.getContext('2d'); x.clearRect(0, 0, 128, 48); x.font = '700 34px ui-monospace,Consolas,monospace'; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = '#000a'; const t = view.magOut ? 'NO MAG' : `${me.ammo[s.w]}`; x.strokeText(t, 64, 35, 124); x.fillStyle = me.ammo[s.w] <= G.mag * .2 ? '#ff8a5c' : '#fff'; x.fillText(t, 64, 35, 124); ammoT.needsUpdate = true; }
  ammoP.position.copy(V(-.062, .1, .01).applyQuaternion(g.quaternion).add(g.position)); ammoP.quaternion.copy(g.quaternion); ammoP.visible = wrist.visible = !s.dead && !lobby;
  if (!lobby) { wrist.position.copy(V(0, .05, .1).applyQuaternion(ql).add(tl)); wrist.quaternion.copy(ql).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.25, 0, 0))); const wk = [Math.ceil(s.hp), score, me.nades, me.spare[s.w], clock | 0].join(); if (wk !== wristKey) { wristKey = wk; const x = wristC.getContext('2d'), c = Math.max(0, clock | 0); x.fillStyle = '#14110d'; x.fillRect(0, 0, 256, 160); x.fillStyle = '#4b3f30'; x.fillRect(12, 12, 232, 20); x.fillStyle = s.hp > 35 ? '#8bbf6a' : '#e0653d'; x.fillRect(12, 12, 2.32 * s.hp, 20); x.font = '700 24px system-ui'; x.fillStyle = TEAMS[0].css; x.fillText(`Gor ${score[0]}`, 12, 66); x.fillStyle = TEAMS[1].css; x.fillText(`Cap ${score[1]}`, 140, 66); x.fillStyle = '#fff'; x.font = '20px system-ui'; x.fillText(`Mags ${me.spare[s.w]}   Grenades ${me.nades}`, 12, 100); x.fillText(`Time ${c / 60 | 0}:${String(c % 60).padStart(2, '0')}`, 12, 136); wristT.needsUpdate = true; } }
}

// ---------- shooting and gear ----------
function shoot() {
  const s = self(), G = GUNS[s.w]; if (lobby || me.cool > 0 || s.dead || over) return; if (me.ammo[s.w] <= 0 || view.magOut) { snd.play('click', { vol: .6 }); me.cool = .3; hint(view.magOut ? 'Grip at your chest to take a fresh mag' : 'Empty. Press A to drop the mag'); return; }
  me.ammo[s.w]--; me.cool = G.rate; s.safe = 0; const { o, d } = barrel(), x = V(0, 1, 0).cross(d).normalize(), y = d.clone().cross(x), dirs = []; hands.right.pulse(.7, 45);
  for (let i = 0; i < G.pellets; i++) { const r = Math.sqrt(i / G.pellets) * G.spread, a = i * 2.4 + Math.random() * .6; dirs.push(d.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r).normalize()); }
  fire(s, o, dirs); me.kick += G.kick * 1.5;
}
function finishReload() { const w = self().w; me.spare[w]--; me.ammo[w] = GUNS[w].mag; }
function swap(w) { const s = self(); if (lobby || w === s.w || s.dead) return; s.w = w; view.magOut = false; me.cool = .35; snd.play('equip', { vol: .5 }); }
function wear(what) { const s = self(); if (what === 'h') { s.hel = 1; hint('Helmet on: headshots hurt less'); } else { s.ves = 1; me.spare = [5, 4, 3]; me.nades = 3; hint('Vest on: armour, full mags and 3 grenades'); } snd.play('equip', { vol: .9 }); }
function throwNade(p, v) { if (lobby || me.nades <= 0 || self().dead) return; me.nades--; toss(self(), p, v); }

// ---------- VR controls ----------
class Hand { constructor() { this.pos = V(); this.quat = new THREE.Quaternion(); this.btn = []; this.was = []; this.ax = [0, 0]; this.vel = V(); this.last = V(); } on(i) { return this.btn[i] && !this.was[i]; } off(i) { return !this.btn[i] && this.was[i]; } pulse(a, ms) { this.src?.gamepad?.hapticActuators?.[0]?.pulse?.(a, ms); } }
const hands = { left: new Hand(), right: new Hand() }, arm = new ArmMover(); let armMode = localStorage.tfMove !== 'sticks', turned = false;
function pollVR(dt) {
  const sess = renderer.xr.getSession(); for (let i = 0; i < 2; i++) { const src = sess.inputSources[i]; if (!src?.gamepad || !hands[src.handedness]) continue; const h = hands[src.handedness], fr = renderer.xr.getFrame(), ref = renderer.xr.getReferenceSpace(), gp = src.gripSpace && fr?.getPose(src.gripSpace, ref), rp = fr?.getPose(src.targetRaySpace, ref); h.src = src; if (gp) h.pos.copy(gp.transform.position); if (rp) h.quat.copy(rp.transform.orientation); h.vel.lerp(h.pos.clone().sub(h.last).divideScalar(Math.max(dt, .004)), .5); h.last.copy(h.pos); h.was = h.btn; h.btn = src.gamepad.buttons.map(b => b.pressed || b.value > .55); const a = src.gamepad.axes; h.ax = a.length > 2 ? [a[2], a[3]] : [a[0] || 0, a[1] || 0]; }
}
const wpos = h => h.pos.clone().applyMatrix4(rig.matrixWorld);
function handsVR(dt) { // buttons: 0 trigger, 1 grip, 4 A/X, 5 B/Y
  if (lobby) return;
  const s = self(), L = hands.left, R = hands.right, G = GUNS[s.w], g = view.guns[s.w]; if (R.btn[0] && !s.dead && (G.auto || R.on(0))) shoot();
  if (R.on(5)) swap((s.w + 1) % 3); if (R.on(4) && !view.magOut) { view.magOut = true; me.ammo[s.w] = 0; snd.play('click', { vol: .8 }); hint('Grip at your chest to take a fresh mag'); }
  const chestP = cam.position.clone().add(V(0, -.38, 0)), hp = L.pos;
  if (L.on(1) && !s.dead) {
    const rk = racks[s.team], w = wpos(L), near = l => l.find(o => o.position.distanceTo(w) < .3); let o;
    if (view.magOut && hp.distanceTo(chestP) < .33) { if (me.spare[s.w] > 0) { heldMag.visible = true; L.pulse(.4, 40); } else hint('No mags left. Refill at your base rack'); }
    else if ((o = near(rk.h)) || (o = near(rk.v))) { L.gear = { o, home: o.position.clone(), rot: o.quaternion.clone(), kind: rk.h.includes(o) ? 'h' : 'v' }; hint(L.gear.kind === 'h' ? 'Lift it onto your head and let go' : 'Hold it to your chest and let go'); }
    else if (!view.magOut && hp.distanceTo(G.fore.clone().applyQuaternion(R.quat).add(R.pos)) < .24) L.fore = true;
  }
  if (L.gear) { const o = L.gear.o; o.position.copy(wpos(L)); o.quaternion.copy(rig.quaternion).multiply(L.quat); if (L.off(1)) { const t = L.gear.kind === 'h' ? cam.position : chestP; if (hp.distanceTo(t) < .34) { wear(L.gear.kind); L.pulse(.8, 90); } o.position.copy(L.gear.home); o.quaternion.copy(L.gear.rot); L.gear = null; } }
  if (heldMag.visible) { heldMag.position.copy(hp); heldMag.quaternion.copy(L.quat); if (hp.distanceTo(G.magAt.clone().applyQuaternion(R.quat).add(R.pos)) < .13) { heldMag.visible = false; view.magOut = false; finishReload(); snd.play('reload', { vol: .8, rate: 1.3 }); L.pulse(.8, 70); R.pulse(.6, 60); } else if (L.off(1)) heldMag.visible = false; }
  if (L.off(1)) L.fore = false; g.mag.visible = !view.magOut;
  if (L.on(4) && me.nades > 0 && !s.dead) heldNade.visible = true; if (heldNade.visible) { heldNade.position.copy(hp); if (L.off(4)) { heldNade.visible = false; throwNade(wpos(L), L.vel.clone().applyQuaternion(rig.quaternion).multiplyScalar(2.1)); } }
}

// ---------- your movement ----------
function moveMe(dt) {
  const s = self(); me.cool -= dt; pollVR(dt); const L = hands.left, R = hands.right;
  if (Math.abs(R.ax[0]) > .7) { if (!turned) { turned = true; const c = camPos(); rig.rotation.y -= Math.sign(R.ax[0]) * Math.PI / 6; rig.updateMatrixWorld(true); const n = camPos(); rig.position.x += c.x - n.x; rig.position.z += c.z - n.z; arm.drop(); } } else if (Math.abs(R.ax[0]) < .4) turned = false;
  rig.updateMatrixWorld(true); const f = cam.getWorldDirection(V()); s.yaw = Math.atan2(-f.x, -f.z); s.pitch = Math.asin(clamp(f.y, -1, 1)); if (s.dead) { if (!net.isHost) s.dead = Math.max(.01, s.dead - dt); arm.reset(); return; } if (dt < .001) return;
  if (!armMode) { // thumbstick option: glide with the left stick, jump with right stick up. Your hands still climb.
    const l = Math.hypot(...L.ax); if (l > .15 && !arm.touching) { const c = Math.cos(s.yaw), n = Math.sin(s.yaw), k = Math.min(1, dt * (arm.grounded ? 12 : 3)), x = L.ax[0] * 4.4, z = L.ax[1] * 4.4; arm.vel.x += (x * c + z * n - arm.vel.x) * k; arm.vel.z += (z * c - x * n - arm.vel.z) * k; } if ((R.btn[3] || R.ax[1] < -.8) && arm.grounded) arm.vel.y = 5;
  }
  const head = camPos(), from = head.clone(), busy = h => h.gear || !h.src; // a hand carrying a helmet or vest doesn't push
  arm.step(head, [L, R].map(h => busy(h) ? null : wpos(h)), dt, (i, at, speed) => { if (i === 0 && L.fore) return; const h = i ? R : L; h.pulse(clamp(speed * .12, .08, .5), 25); if (speed > 1) snd.play(at.y > floorAt(at.x, at.z, -9) + .12 ? 'stepw' : Math.random() < .5 ? 'step1' : 'step2', { at, vol: clamp(speed * .16, .2, .7), ref: 2 }); });
  rig.position.add(head.clone().sub(from)); rig.updateMatrixWorld(true); s.p.set(head.x, head.y - HEAD, head.z); handsVR(dt);
}

// ---------- messages ----------
let hintText = '', hintT = 0, sayText = '', sayT = 0; const hint = t => { hintText = t; hintT = 6; }, say = t => { sayText = t; sayT = 2.6; }, status = t => $('#status').textContent = t, mark = h => { hands.right.pulse(.9, 30); snd.play('hit', { vol: .4, rate: h ? 1.7 : 1.3 }); };
function draw(q, key, paint) { q.m.visible = !!key; if (!key || q.key === key) return; q.key = key; q.g.clearRect(0, 0, q.c.width, q.c.height); paint(q.g); q.t.needsUpdate = true; }
function drawBoard() { board.key = ''; }
function hud(dt) {
  const s = self(); hintT -= dt; sayT -= dt; const lines = [s.dead && !over ? `Down. Back in ${Math.ceil(s.dead)}` : '', sayT > 0 ? sayText : '', hintT > 0 ? hintText : ''].filter(Boolean);
  draw(toast, lines.join('|'), g => { g.textAlign = 'center'; g.lineJoin = 'round'; lines.forEach((t, i) => { const y = 70 + i * 74; g.font = '700 46px "Trebuchet MS",sans-serif'; g.lineWidth = 12; g.strokeStyle = 'rgba(10,8,5,.85)'; g.strokeText(t, 512, y, 1000); g.fillStyle = '#f4ead6'; g.fillText(t, 512, y, 1000); }); });
  const show = !lobby && (hands.left.btn[5] || s.dead || over > 0), rows = [0, 1].map(t => [...players.values()].filter(q => q.team === t).sort((a, b) => b.k - a.k));
  draw(board, show ? [endText, over > 0, score, feed[0], rows.flat().map(q => q.id + q.k + ',' + q.d)].join() : '', g => {
    g.fillStyle = 'rgba(20,16,11,.88)'; g.fillRect(0, 0, 1024, 720); g.textAlign = 'center'; g.fillStyle = '#f4ead6'; g.font = '900 60px "Arial Black",Impact,sans-serif'; g.fillText(over > 0 ? endText : `${score[0]}  –  ${score[1]}`, 512, 82);
    rows.forEach((l, t) => { const x = t ? 542 : 50; g.textAlign = 'left'; g.fillStyle = TEAMS[t].css; g.font = '700 38px "Trebuchet MS",sans-serif'; g.fillText(TEAMS[t].name, x, 150); g.font = '26px "Trebuchet MS",sans-serif'; g.fillStyle = '#c9b99c'; g.fillText('Kills', x + 270, 150); g.fillText('Deaths', x + 350, 150); g.font = '32px "Trebuchet MS",sans-serif'; l.slice(0, 8).forEach((q, i) => { const y = 200 + i * 45; g.fillStyle = q.id === myId ? '#ffd68a' : '#f4ead6'; g.fillText(q.name + (q.bot ? ' (bot)' : ''), x, y, 255); g.fillText(q.k, x + 285, y); g.fillText(q.d, x + 370, y); }); });
    g.fillStyle = '#c9b99c'; g.font = '26px "Trebuchet MS",sans-serif'; feed.slice(0, 3).forEach((t, i) => g.fillText(t, 50, 610 + i * 36));
  });
  me.hurt = Math.max(0, me.hurt - dt * 1.6); me.blast = Math.max(0, me.blast - dt * .75); veil.material.opacity = clamp(me.hurt * .3 + (s.dead ? .5 : 0), 0, .7);
}

// ---------- main loop ----------
let sendT = 0, last = performance.now();
function step(dt) {
  worldTime += dt; if (!playing || !self()) return; if (renderer.xr.isPresenting) moveMe(dt); if (lobby && !choosing && lobby.p.z < LOBBY.door) choose(lobby.p.x < 0 ? 0 : 1);
  if (net.isHost && live) { for (const q of players.values()) { if (q.dead) { q.dead = Math.max(0, q.dead - dt); if (!q.dead && !over) revive(q); else if (!q.dead) q.dead = .1; } else { if (q.bot && !over) botThink(q, dt); else q.safe -= dt; if (q.hp < 100 && worldTime - (q.lastHit || 0) > 6) q.hp = Math.min(100, q.hp + 14 * dt); } } if (over) { over -= dt; if (over <= 0) newRound(); } else { clock -= dt; if (clock <= 0) endRound(); } }
  stepNades(dt); sendT += dt; if (sendT > .06) { sendT = 0; if (net.isHost) { if (net.conns.size) net.all({ t: 'S', s: score, c: r3(clock), o: Math.max(0, r3(over)), l: [...players.values()].map(pack) }); } else if (!lobby && !self().dead) net.send({ t: 's', a: pack(self()) }); }
  for (const q of players.values()) if (q.tgt && q.id !== myId) { const k = Math.min(1, dt * 14); q.p.distanceTo(q.tgt.p) > 5 ? q.p.copy(q.tgt.p) : q.p.lerp(q.tgt.p, k); q.yaw += (((q.tgt.yaw - q.yaw) % 6.2832 + 9.4248) % 6.2832 - 3.1416) * k; q.pitch += (q.tgt.pitch - q.pitch) * k; }
}
function frame() {
  const now = performance.now(), dt = Math.min(.05, (now - last) / 1000); last = now; if (!world) return; step(dt);
  if (playing && self()) { updateView(dt); hud(dt); } else if (!renderer.xr.isPresenting) { const t = now * .00005; rig.position.set(0, 0, 0); rig.rotation.y = 0; cam.position.set(Math.sin(t) * 13, 7.4, Math.cos(t) * 19); cam.lookAt(0, 4.2, 0); view.g.visible = false; }
  const c = camPos(), k = Math.min(1, dt * 18); for (const q of players.values()) {
    if (q.id === myId) continue; const a = q.ape; if (q.vr) { const l = V(...q.vr.slice(0, 3)), r = V(...q.vr.slice(3, 6)), w = new THREE.Quaternion(...q.vr.slice(6, 10)).normalize(); if (q.lh) { q.lh.lerp(l, k); q.rh.lerp(r, k); q.rq.slerp(w, k); } else { q.lh = l; q.rh = r; q.rq = w; } } a.hideName = q.team !== self()?.team && q.p.distanceTo(c) > 14; a.update(q, dt);
  }
  if (lobby) lobbyRoom(dt); world.followSun(c); fx.update(dt); snd.listen(cam); renderer.render(scene, cam);
}
// Browsers pause drawing in hidden tabs; keep the match running for everyone else if the host looks away.
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' }))); ticker.onmessage = () => { const now = performance.now(); if (net.online && world && now - last > 200) { let d = Math.min(.5, (now - last) / 1000); last = now; while (d > 0) { step(Math.min(.05, d)); d -= .05; } } };

// ---------- choosing a side ----------
let ready = null, pending = { how: 'quick', code: '' }, dolls = [], signs = [], signT = 0, token = 0; const PICK = 'Go through a doorway to pick your side';
/** Put you in the room where you choose a side. */
function enterLobby(msg) { lobby = mk('', clean(nameI.value), 0, false); myId = ''; choosing = false; playing = true; setupView(0); spawnMe(LOBBY.start.clone()); hint(msg || (armMode ? 'Push off the floor with your hands. ' : '') + PICK); hintT = 9; }
/** Leave whatever is running. */
function leave() { token++; net.close(); live = false; for (const id of [...players.keys()]) removePlayer(id); for (const n of nades.splice(0)) n.m.removeFromParent(); feed.length = 0; score[0] = score[1] = 0; clock = ROUND; over = 0; lobby = null; playing = false; }
/** Show the room, and set up the next match behind it. */
function connect(how, code, msg) {
  leave(); const mine = token; enterLobby(msg);
  return joining = (async () => {
    try { if (how === 'quick') await net.quick(() => {}); else if (how === 'room') { await net.room(code); say(net.isHost ? `Room ${code} is open. Friends can join now` : `Joined room ${code}`); } }
    catch (e) { if (mine !== token) return; net.close(); hint(e.message === 'full' ? 'That room is full. Pick a side to play with bots' : 'Could not get online. Pick a side to play with bots'); hintT = 10; }
    if (mine !== token) return; if (net.isHost) { live = true; balance(); }
  })();
}
/** Join the match on side t. */
async function choose(t) {
  if (!lobby || choosing) return; choosing = true; const mine = token; say(`Joining the ${TEAMS[t].name.toLowerCase()}…`); sayT = 20; snd.play('equip', { vol: .7 }); await joining; if (mine !== token || !lobby) return; const name = clean(nameI.value);
  if (net.isHost) { lobby = null; myId = 'h'; addPlayer(mk('h', name, t, false)).safe = 4; setupView(t); spawnMe(); balance(); }
  else { const ok = await new Promise(done => { ready = () => done(true); net.send({ t: 'hi', name, team: t }); setTimeout(() => done(false), 9000); }); ready = null; if (mine !== token) return; if (!ok) { connect('quick', '', 'That match did not answer. Pick a side to try again'); return; } setupView(self().team); }
  choosing = false; say(self().team === t ? `You are with the ${TEAMS[t].name.toLowerCase()}` : `That side was full. You are with the ${TEAMS[self().team].name.toLowerCase()}`);
}
function buildLobbySigns() {
  const sign = (w, h, x, y, z, res = 256) => { const c = document.createElement('canvas'); c.width = w * res; c.height = h * res; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false })); m.position.set(x, LOBBY.y + y, z); scene.add(m); return { c, g: c.getContext('2d'), tex }; };
  const b = sign(3, 2.5, 0, 1.75, -4.97), g = b.g; g.scale(256, 256); g.fillStyle = '#1d1610'; g.fillRect(0, 0, 3, 2.5); g.strokeStyle = '#6b543a'; g.lineWidth = .05; g.strokeRect(.06, .06, 2.88, 2.38); g.textAlign = 'center'; g.fillStyle = '#f4ead6'; g.font = '900 .36px "Arial Black",Impact,sans-serif'; g.fillText('Timberfront', 1.5, .52); g.font = '700 .19px "Trebuchet MS",sans-serif'; g.fillStyle = '#e8a23c'; g.fillText('Pick your side', 1.5, .9);
  g.fillStyle = '#d9caaf'; g.font = '.145px "Trebuchet MS",sans-serif'; ['Go through a doorway to join.', 'Push off the floor to move.', 'Hold walls and trees to climb.', 'First team to 40 wins.'].forEach((t, i) => g.fillText(t, 1.5, 1.3 + i * .27, 2.7)); b.tex.needsUpdate = true;
  signs = [0, 1].map(t => sign(2.6, .8, t ? 3.2 : -3.2, 3.1, -4.97));
  dolls = [0, 1].map(t => { const a = new Ape(t, ''); a.hideName = true; applyCustom(a); a.bake(); scene.add(a.root); return a; });
}
function lobbyRoom(dt) {
  signT -= dt; if (signT < 0) { signT = .5; signs.forEach((s, t) => { const n = teamCount(t, true), k = 'n' + n; if (s.k === k) return; s.k = k; const g = s.g; g.clearRect(0, 0, 999, 999); g.textAlign = 'center'; g.fillStyle = TEAMS[t].css; g.font = '900 88px "Arial Black",Impact,sans-serif'; g.fillText(TEAMS[t].name, 333, 98, 640); g.fillStyle = '#f4ead6'; g.font = '44px "Trebuchet MS",sans-serif'; g.fillText(n === 1 ? '1 player' : n ? `${n} players` : 'No players yet', 333, 168); s.tex.needsUpdate = true; }); }
  dolls.forEach((a, t) => { const p = LOBBY.dolls[t]; a.update({ p, yaw: Math.PI, pitch: Math.sin(worldTime * .9 + t * 2) * .05, w: t ? 1 : 0, hel: 1, ves: 1 }, dt); });
}
function setupView(t) { view.arms?.L.a.parent && [view.arms.L.a, view.arms.L.b, view.arms.R.a, view.arms.R.b, view.arms.hl, view.arms.hr].forEach(o => o.removeFromParent()); view.guns.forEach(g => g.removeFromParent()); view.arms = new Arms(view.g, t, .47); flatten(view.arms.hl); flatten(view.arms.hr); view.guns = GUNS.map((_, i) => { const g = makeGun(i, true); g.flash.scale.setScalar(.55); if (i === 0 && custom.rifle) skin(g); flatten(g, [g.mag, g.flash]); flatten(g.mag); view.g.add(g); return g; }); }

// ---------- the page: one button into VR ----------
const nameI = $('#name'); nameI.value = localStorage.tfName ||= 'Ape' + (Math.random() * 90 + 10 | 0); nameI.onchange = () => localStorage.tfName = nameI.value = clean(nameI.value);
const mv = $('#move'); mv.value = armMode ? 'arms' : 'sticks'; mv.onchange = () => { armMode = mv.value === 'arms'; localStorage.tfMove = mv.value; };
function plan(how, code = '') { pending = { how, code }; $('#mode').textContent = how === 'room' ? `You will join private room ${code}` : how === 'solo' ? 'You will practice against bots' : 'You will join a public match'; $('#share').hidden = how !== 'room'; for (const [id, h] of [['#quick', 'quick'], ['#solo', 'solo']]) $(id).setAttribute('aria-pressed', how === h); }
$('#quick').onclick = () => plan('quick'); $('#solo').onclick = () => plan('solo'); $('#host').onclick = () => plan('room', Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.random() * 31 | 0]).join(''));
$('#join').onclick = () => { const c = $('#code').value.trim().toUpperCase(); if (/^[A-Z0-9]{4,6}$/.test(c) && !/^OPEN/.test(c)) { plan('room', c); status(''); } else status('Enter the 5-letter code your friend sent you.'); }; $('#code').onkeydown = e => { if (e.key === 'Enter') $('#join').click(); };
$('#share').onclick = async () => { const u = new URL(location.href.split('?')[0]); u.searchParams.set('room', pending.code); try { await navigator.clipboard.writeText(u.href); $('#share').textContent = 'Link copied'; } catch { $('#share').textContent = u.href; } setTimeout(() => $('#share').textContent = 'Copy invite link', 2500); };
$('#vr').onclick = async () => {
  snd.start(); status(''); try {
    const ses = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] }); await renderer.xr.setSession(ses); veil.visible = true; $('#menu').hidden = true; try { if (ses.supportedFrameRates?.includes(72)) await ses.updateTargetFrameRate(72); } catch {}
    ses.addEventListener('end', () => { leave(); veil.visible = toast.m.visible = board.m.visible = false; $('#menu').hidden = false; }); rig.position.set(0, 0, 0); cam.position.set(0, -9, 0); for (let i = 0; i < 60 && cam.position.y < -8; i++) await new Promise(r => setTimeout(r, 25)); connect(pending.how, pending.code);
  } catch (e) { status('VR could not start: ' + e.message); }
};

try {
  custom = await loadCustomModels(); world = await buildWorld(scene, low); fx = new FX(scene, world.canvasTex); buildRacks(); buildLobbySigns(); setupView(0);
  const room = (Q.get('room') || '').toUpperCase(); plan(Q.has('solo') ? 'solo' : /^[A-Z0-9]{4,6}$/.test(room) && !/^OPEN/.test(room) ? 'room' : 'quick', room); $('#load').hidden = true; $('#menu').hidden = false;
  const ok = await navigator.xr?.isSessionSupported?.('immersive-vr').catch(() => false); $('#vr').hidden = !ok; $('#novr').hidden = !!ok;
} catch (e) { console.error(e); $('#load p').textContent = 'Loading failed. Refresh the page to try again.'; }
renderer.setAnimationLoop(frame);
if (Q.has('test') && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.TF = { arm, THREE, scene, cam, rig, renderer, players, me, self, net, view, shoot, swap, wear, throwNade, fire, trace, barrel, aimAt, damage, score, floorAt, rayWorld, ROUTES, connect, choose, lobby: () => lobby, fx, boom, hands, racks, step, texts: () => ({ hintText, sayText, endText }), state: () => ({ playing, live, myId, clock, over, nades: nades.length }), set: o => { if ('clock' in o) clock = o.clock; } };
