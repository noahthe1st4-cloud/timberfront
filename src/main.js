import * as THREE from 'three';
import { buildWorld, floorAt, collide, rayWorld, grabbable, RACK, spawnPoint, LANES } from './world.js';
import { Ape, Arms, GUNS, TEAMS, makeGun, makeGrenade, makeMag, makeHelmet, makeVest, loadCustomModels } from './models.js';
import { FX, Sound } from './fx.js';
import { Net } from './net.js';
import { low, flatten } from './quality.js';
import { ArmMover } from './arms.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), $ = q => document.querySelector(q), Q = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v, a = -200, b = 200) => Number.isFinite(v) ? clamp(v, a, b) : 0, r3 = v => Math.round(v * 1000) / 1000;
const WIN = 40, ROUND = 480, PER_TEAM = 5;

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1 : 1.5)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92; renderer.shadowMap.enabled = !low; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFoveation(1); $('#view').append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, .02, 500), rig = new THREE.Group(); cam.rotation.order = 'YXZ'; rig.add(cam); scene.add(rig);
addEventListener('resize', () => { if (renderer.xr.isPresenting) return; cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const snd = new Sound(), net = new Net(); let world, fx, custom = {};
// ---------- match state ----------
const players = new Map(); // id -> player record (host is the authority for hp, gear effects and score)
const nades = [], score = [0, 0]; let clock = ROUND, over = 0, playing = false, myId = 'h', worldTime = 0;
const mk = (id, name, team, bot) => ({ id, name, team, bot, p: spawnPoint(team), yaw: team ? Math.PI : 0, pitch: 0, cr: 0, w: 0, hel: 0, ves: 0, hp: 100, dead: 0, air: 0, rel: 0, k: 0, d: 0, tgt: null, shots: 4, safe: 0 });
const me = { vel: V(), yaw: 0, pitch: 0, ammo: [30, 6, 14], spare: [1, 1, 1], nades: 0, cool: 0, rel: 0, ads: 0, bob: 0, kick: 0, sway: V(), hurt: 0, blast: 0, eye: 1.6, step: 0, hold: 0 };
const self = () => players.get(myId);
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
function respawnBot(b) { b.p = spawnPoint(b.team); b.hp = 100; b.dead = 0; b.hel = b.ves = 1; b.w = Math.random() < .25 ? 1 : 0; b.lane = LANES[Math.random() * LANES.length | 0]; b.wp = b.team ? b.lane.length - 1 : 0; b.vy = 0; b.look = 0; b.enemy = null; b.shots = GUNS[b.w].mag; b.cd = 1; b.stuck = 0; b.strafe = 1; b.safe = 2; }
const dropOf = q => q.drop || (q.cr ? .42 : 0), chest = q => q.p.clone().setY(q.p.y + 1.2 - dropOf(q) * .83);
function botThink(b, dt) {
  const G = GUNS[b.w]; b.cd -= dt; b.look -= dt; b.safe -= dt; const eye = b.p.clone().setY(b.p.y + 1.5);
  if (b.look < 0) {
    b.look = .25 + Math.random() * .15; const was = b.enemy; b.enemy = null; let best = 55;
    for (const q of players.values()) { if (q.team === b.team || q.dead) continue; const c = chest(q), d = c.clone().sub(eye), L = d.length(); d.divideScalar(L); if (L > best) continue; const f = -Math.sin(b.yaw) * d.x - Math.cos(b.yaw) * d.z; if (f < .1 && L > 9 && was !== q) continue; if (rayWorld(eye, d, L) < L - .3) continue; best = L; b.enemy = q; }
    if (b.enemy && b.enemy !== was) { b.cd = Math.max(b.cd, .45 + Math.random() * .5); b.settle = 0; } if (Math.random() < .3) b.strafe *= -1;
  }
  let mx = 0, mz = 0, yaw = b.yaw, pitch = 0;
  if (b.enemy && !b.enemy.dead) {
    const d = chest(b.enemy).sub(eye), L = d.length(); yaw = Math.atan2(-d.x, -d.z); pitch = Math.asin(d.y / L); b.settle = Math.min(1, (b.settle || 0) + dt * .5); const adv = L > (b.w ? 9 : 24) ? .7 : L < 6 ? -.6 : 0; mx = (-Math.sin(yaw) * adv + Math.cos(yaw) * b.strafe * .55); mz = (-Math.cos(yaw) * adv - Math.sin(yaw) * b.strafe * .55); b.cr = L > 18 && b.strafe > 0 && b.cd > .1 ? 1 : 0;
    const off = Math.abs(((yaw - b.yaw + 9.4248) % 6.2832) - 3.1416);
    if (b.cd <= 0 && off < .2) {
      if (b.shots <= 0) { b.shots = G.mag; b.cd = G.reload + .5; b.rel = 1; snd.play('reload', { at: b.p, vol: .5 }); }
      else { b.rel = 0; b.shots--; b.burst = (b.burst || 0) + 1; b.cd = G.auto ? (b.burst % 5 ? G.rate * 1.25 : .5 + Math.random() * .6) : G.rate + .3 + Math.random() * .4;
        const o = eye.clone(), dirs = [], err = .062 - .03 * b.settle + (b.enemy.ape?.speed || 0) * .004; for (let i = 0; i < G.pellets; i++) dirs.push(d.clone().normalize().add(V((Math.random() - .5), (Math.random() - .5), (Math.random() - .5)).multiplyScalar((err + (i ? G.spread : 0)) * 2)).normalize());
        fire(b, o, dirs); if (L > 9 && L < 24 && Math.random() < .012) toss(b, eye.clone(), d.clone().normalize().multiplyScalar(L * .62).add(V(0, 5, 0))); }
    }
  } else {
    b.cr = 0; const w = b.lane[clamp(b.wp, 0, b.lane.length - 1)], dx = w[0] + (b.id.charCodeAt(1) % 3 - 1) * .5 - b.p.x, dz = w[1] - b.p.z, L = Math.hypot(dx, dz);
    if (L < 1.7) { b.wp += b.team ? -1 : 1; if (b.wp < 0 || b.wp >= b.lane.length) { b.lane = LANES[Math.random() * LANES.length | 0]; b.wp = clamp(b.wp, 0, b.lane.length - 1); if (Math.random() < .5) b.wp = b.lane.length >> 1; } }
    else { mx = dx / L; mz = dz / L; yaw = Math.atan2(-dx, -dz) + Math.sin(worldTime * .8 + b.p.x) * .15; }
    if (b.shots < G.mag * .4 && b.cd <= 0) { b.shots = G.mag; b.cd = G.reload; }
  }
  if (b.detour > 0) { b.detour -= dt;[mx, mz] = [-mz * b.strafe, mx * b.strafe]; }
  const old = b.p.clone(), sp = b.enemy ? 2.8 : 4.2; b.p.x += mx * sp * dt; b.p.z += mz * sp * dt; collide(b.p); const f = floorAt(b.p.x, b.p.z, b.p.y);
  b.vy -= 18 * dt; b.p.y += b.vy * dt; if (b.p.y <= f || (b.vy <= 0 && b.p.y - f < .3)) { b.p.y = f; b.vy = 0; b.air = 0; } else b.air = 1;
  if (Math.hypot(mx, mz) > .3 && old.distanceTo(b.p) < sp * dt * .35) { b.stuck += dt; if (b.stuck > .35 && !b.air) { b.vy = 6.2; b.detour = .7; if (Math.random() < .4) b.strafe *= -1; b.stuck = 0; b.jam = (b.jam || 0) + 1; if (b.jam > 6) { b.jam = 0; b.wp = clamp(b.wp + (b.team ? 1 : -1), 0, b.lane.length - 1); } } } else { b.stuck = 0; if (Math.random() < .01) b.jam = 0; }
  let dy = ((yaw - b.yaw + 9.4248) % 6.2832) - 3.1416; b.yaw += clamp(dy, -6 * dt, 6 * dt); b.pitch += (pitch - b.pitch) * Math.min(1, dt * 8);
}

// ---------- combat ----------
const seg = (o, d, c, r) => { const m = o.clone().sub(c), b = m.dot(d), q = m.lengthSq() - r * r; if (q > 0 && b > 0) return Infinity; const D = b * b - q; return D < 0 ? Infinity : Math.max(0, -b - Math.sqrt(D)); };
function trace(shooter, o, d) {
  let t = rayWorld(o, d), hit = null, head = false;
  for (const q of players.values()) {
    if (q === shooter || q.dead || q.team === shooter.team) continue; const c = dropOf(q), f = -.06, H = V(q.p.x - Math.sin(q.yaw) * -f, q.p.y + 1.56 - c, q.p.z - Math.cos(q.yaw) * -f);
    const a = seg(o, d, H, .21); if (a < t) { t = a; hit = q; head = true; }
    for (const [y, r] of [[1.2, .3], [.88, .28], [.45, .24]]) { const s = seg(o, d, V(q.p.x, q.p.y + Math.max(.3, y - c), q.p.z), r); if (s < t - .02) { t = s; hit = q; head = false; } }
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
  const a = players.get(m.a), b = players.get(m.b); if (!b) return; const e = document.createElement('div'), s = (q) => { const x = document.createElement('b'); x.textContent = q.name; x.style.color = TEAMS[q.team].css; return x; };
  if (a && a !== b) e.append(s(a)); e.append(` ${m.w === 9 ? 'blew up' : a === b ? 'fell' : 'shot'} `, s(b), m.h ? ' (head)' : ''); $('#feed').prepend(e); setTimeout(() => e.remove(), 6000); while ($('#feed').children.length > 5) $('#feed').lastChild.remove();
  if (m.a === myId && a !== b) { say(`You got ${b.name}`); snd.play('bell', { vol: .35, rate: 1.5 }); }
}
function toss(q, p, v, remote) { const m = makeGrenade(); m.position.copy(p); m.scale.setScalar(1.25); scene.add(m); nades.push({ m, v, t: 2.6, by: q.id }); if (!remote) { const msg = { t: 'n', id: q.id, p: p.toArray().map(r3), v: v.toArray().map(r3) }; net.isHost ? net.all(msg) : net.send(msg); } snd.play('equip', { at: p, vol: .6 }); }
function boom(n) {
  const p = n.m.position.clone().add(V(0, .15, 0)); fx.explode(p); const L = p.distanceTo(camPos()); snd.play('explosion', { at: p, vol: 2.2, ref: 9 }); if (L < 11) me.blast = Math.max(me.blast, 1.25 - L / 11);
  if (net.isHost) { const by = players.get(n.by); for (const q of players.values()) { const c = chest(q), d = c.sub(p), D = d.length(); if (D > 6.5 || rayWorld(p, d.divideScalar(D || 1), D) < D - .35) continue; damage(q, by, 135 * (1 - D / 7), 0, 9); } }
}
function stepNades(dt) { for (let i = nades.length - 1; i >= 0; i--) { const n = nades[i], p = n.m.position; n.t -= dt; n.v.y -= 14 * dt; const L = n.v.length() * dt; if (L > .001) { const d = n.v.clone().normalize(), t = rayWorld(p, d, L + .1); if (t < L + .05) { const f = floorAt(p.x, p.z, p.y + .1); if (p.y - f < .3 || d.y < -.8) { p.y = Math.max(p.y, f + .06); n.v.y = Math.abs(n.v.y) * .32; n.v.x *= .6; n.v.z *= .6; } else { n.v.x *= -.4; n.v.z *= -.4; } if (L > .05) snd.play('wood', { at: p, vol: .4 }); } else p.addScaledVector(n.v, dt); } n.m.rotation.x += dt * 7; if (n.t <= 0) { boom(n); n.m.removeFromParent(); nades.splice(i, 1); } } }

// ---------- rounds ----------
function endRound() { over = 9; const m = { t: 'o', s: score }; net.all(m); showEnd(); }
function showEnd() { const w = score[0] === score[1] ? null : score[0] > score[1] ? 0 : 1; $('#end').textContent = w === null ? 'Draw' : `${TEAMS[w].name} win`; $('#end').style.color = w === null ? '#fff' : TEAMS[w].css; $('#end').hidden = false; snd.play('bell', { vol: .7, rate: .7 }); }
function newRound() { score[0] = score[1] = 0; clock = ROUND; over = 0; for (const q of players.values()) { q.k = q.d = 0; revive(q); } roster(); }
function revive(q) { q.hp = 100; q.dead = 0; q.hel = q.ves = 0; q.safe = 3; if (q.bot) respawnBot(q); else if (q.id === myId) spawnMe(); else { const p = spawnPoint(q.team); q.p.copy(p); q.tgt = null; net.to(q.id, { t: 'r', p: p.toArray() }); } }
function spawnMe(at) { const s = self(); s.p.copy(at || spawnPoint(s.team)); s.hp = 100; s.dead = 0; me.vel.set(0, 0, 0); me.yaw = s.team ? 0 : Math.PI; me.pitch = 0; me.ammo = GUNS.map(g => g.mag); me.spare = [1, 1, 1]; me.nades = 0; me.rel = 0; s.w = 0; s.hel = s.ves = 0; view.magOut = false; if (renderer.xr.isPresenting) { const y = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ').y; rig.rotation.y = me.yaw - y; rig.position.copy(s.p); rig.updateMatrixWorld(true); const c = camPos(); rig.position.x += s.p.x - c.x; rig.position.z += s.p.z - c.z; arm.reset(); } $('#end').hidden = true; hint(renderer.xr.isPresenting ? 'Turn around: grab a helmet and vest off the table with your left grip' : 'Grab your helmet and vest: hold E at the rack'); }

// ---------- network messages ----------
function roster() { if (!net.isHost) return; const l = [...players.values()].map(q => [q.id, q.name, q.team, q.k, q.d, q.bot ? 1 : 0]); net.all({ t: 'R', l }); drawBoard(); }
const pack = q => [q.id, r3(q.p.x), r3(q.p.y), r3(q.p.z), r3(q.yaw), r3(q.pitch), q.w, (q.cr ? 1 : 0) | (q.hel ? 2 : 0) | (q.ves ? 4 : 0) | (q.air ? 8 : 0) | (q.rel ? 16 : 0), Math.ceil(q.hp), r3(q.dead), q.vr || 0];
function readState(q, a) { // everything from the network is range-checked
  q.tgt = { p: V(num(a[1]), num(a[2], -20, 60), num(a[3])), yaw: num(a[4], -1e4, 1e4), pitch: num(a[5], -1.6, 1.6) }; if (!q.seen) { q.seen = 1; q.p.copy(q.tgt.p); } q.w = clamp(a[6] | 0, 0, 2); const f = a[7] | 0; q.cr = f & 1; q.hel = f & 2; q.ves = f & 4; q.air = f & 8; q.rel = f & 16; q.vr = Array.isArray(a[10]) && a[10].length === 11 ? a[10].map(v => num(v, -4, 4)) : 0; q.drop = q.vr ? clamp(q.vr[10], 0, .62) : 0;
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
    else if (m.t === 'R') { const ids = new Set(m.l.map(l => l[0])); for (const id of [...players.keys()]) if (!ids.has(id)) removePlayer(id); for (const [id, name, team, k, d, bot] of m.l) { let q = players.get(id); if (q && q.team !== team) { removePlayer(id); q = null; } q ??= addPlayer(mk(id, clean(name), team ? 1 : 0, bot)); q.k = k; q.d = d; } if (self() && me.at) { spawnMe(me.at); me.at = null; ready?.(); } drawBoard(); }
    else if (m.t === 'S') { score[0] = m.s[0]; score[1] = m.s[1]; clock = m.c; if (over && !m.o) $('#end').hidden = true; over = m.o; for (const a of m.l) { const q = players.get(a[0]); if (!q) continue; if (q.id === myId) { if (a[8] < q.hp && !q.dead) me.hurt = 1; q.hp = a[8]; if (a[9] > 0 && !q.dead) q.dead = a[9]; } else { readState(q, a); q.hp = a[8]; if (q.dead && !a[9]) q.p.copy(q.tgt.p); q.dead = a[9]; } } }
    else if (m.t === 'f') { const q = players.get(m.id); if (q && q.id !== myId) { q.w = clamp(m.w | 0, 0, 2); fire(q, vecs([m.o], 1)[0], vecs(m.d, 8), true); } }
    else if (m.t === 'n') { const q = players.get(m.id), [p, v] = vecs([m.p, m.v], 2); if (q) toss(q, p, v, true); }
    else if (m.t === 'k') onKill(m); else if (m.t === 'r') spawnMe(V(...m.p)); else if (m.t === 'o') { score[0] = m.s[0]; score[1] = m.s[1]; showEnd(); }
  }
};
net.onLeave = id => { const q = players.get(id); if (q) { say(`${q.name} left`); removePlayer(id); balance(); } };
net.onLost = () => { playing = false; document.exitPointerLock?.(); renderer.xr.getSession()?.end(); $('#menu').hidden = false; status('The host left, so the match ended. Pick a mode to play again.'); for (const id of [...players.keys()]) removePlayer(id); };

// ---------- first-person view ----------
const view = { g: new THREE.Group(), guns: [], flashT: 0, magOut: false }; rig.add(view.g);
const ammoC = document.createElement('canvas'); ammoC.width = 128; ammoC.height = 48; const ammoT = new THREE.CanvasTexture(ammoC), ammoP = new THREE.Mesh(new THREE.PlaneGeometry(.075, .028), new THREE.MeshBasicMaterial({ map: ammoT, transparent: true, depthWrite: false, fog: false, toneMapped: false })); view.g.add(ammoP);
const wristC = document.createElement('canvas'); wristC.width = 256; wristC.height = 160; const wristT = new THREE.CanvasTexture(wristC), wrist = new THREE.Mesh(new THREE.PlaneGeometry(.13, .081), new THREE.MeshBasicMaterial({ map: wristT, side: THREE.DoubleSide, fog: false, toneMapped: false })); wrist.visible = false; view.g.add(wrist);
const heldMag = makeMag(), heldNade = makeGrenade(); heldMag.visible = heldNade.visible = false; view.g.add(heldMag, heldNade);
const veil = new THREE.Mesh(new THREE.SphereGeometry(.3, 24, 12), new THREE.MeshBasicMaterial({ color: 0x300404, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false })); veil.renderOrder = 99; veil.visible = false; cam.add(veil);
let ammoKey = '', wristKey = '';
const camPos = () => cam.getWorldPosition(V());
const racks = [];
function buildRacks() { for (const t of [0, 1]) { const s = t ? -1 : 1, z = 64.4 * s; const mkG = (o, x, y, ry) => { o.position.set(x, y, z); o.rotation.y = ry; scene.add(o); return o; }; const h = [-1.5, -1, -.5].map(x => mkG(custom['helmet' + t]?.clone() || flatten(makeHelmet(t)), x, .97, t ? Math.PI : 0)), v = [.4, 1, 1.6].map(x => mkG(custom['vest' + t]?.clone() || flatten(makeVest(t)), x, 1.17, t ? Math.PI : 0)); for (const x of [-1.5, 0, 1.5]) { const g = makeGun(x ? 0 : 1); if (custom.rifle && x) skin(g); flatten(g, [g.flash]); mkG(g, x, 2.05, Math.PI / 2); g.position.z = 65.68 * s; } racks.push({ h, v }); } }

function updateView(dt) {
  const s = self(), G = GUNS[s.w], xr = renderer.xr.isPresenting; view.flashT -= dt; view.guns.forEach((g, i) => { g.visible = i === s.w && !s.dead; g.flash.visible = view.flashT > 0; if (view.flashT > .03) g.flash.rotation.z = Math.random() * 6; });
  const g = view.guns[s.w]; let sl, sr, tl, tr, ql, qr; const cq = cam.quaternion;
  if (xr) {
    const R = hands.right, L = hands.left; g.position.copy(R.pos); g.quaternion.copy(R.quat); if (L.fore && !heldMag.visible) { const f = L.pos.clone().sub(R.pos).normalize(), up = V(0, 1, 0).applyQuaternion(R.quat); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), f, up)); } g.rotateX(me.kick * 2.4); me.kick *= Math.exp(-dt * 11);
    const y = new THREE.Euler().setFromQuaternion(cq, 'YXZ').y, off = (x, yy, z) => V(x, yy, z).applyAxisAngle(V(0, 1, 0), y).add(cam.position); sl = off(-.18, -.24, .07); sr = off(.18, -.24, .07); tr = R.pos.clone(); qr = g.quaternion; tl = L.fore ? G.fore.clone().applyQuaternion(g.quaternion).add(g.position) : L.pos.clone(); ql = L.fore ? g.quaternion : L.quat;
    s.vr = [tl, tr].flatMap(p => { const b = p.clone().applyMatrix4(rig.matrixWorld).sub(s.p).applyAxisAngle(V(0, 1, 0), -s.yaw); return b.toArray().map(r3); }).concat(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rig.rotation.y - s.yaw).multiply(g.quaternion).toArray().map(r3), [r3(s.drop || 0)]);
  } else {
    s.vr = s.drop = 0; me.kick *= Math.exp(-dt * 12); me.sway.multiplyScalar(Math.exp(-dt * 9)); const a = me.ads, b = Math.min(1, Math.hypot(me.vel.x, me.vel.z) / 4) * (1 - a * .85), rl = me.rel > 0 ? Math.sin(Math.min(1, (1 - me.rel / G.reload) * 1.0) * Math.PI) : 0;
    const hip = s.w === 2 ? V(.13, -.17, -.44) : V(.17, -.19, -.47), ads = G.eye.clone().negate(), p = hip.lerp(ads, a); p.x += Math.cos(me.bob) * .012 * b + me.sway.x; p.y += -Math.abs(Math.sin(me.bob)) * .014 * b + me.sway.y - rl * .07; p.z += me.kick * 1.5 + (me.run || 0) * .04;
    const m = new THREE.Quaternion().setFromEuler(new THREE.Euler(me.kick * (a ? .25 : 1.2) + rl * .35 - (me.run || 0) * .25, (me.run || 0) * .7 + me.sway.x * 2, rl * .55)); const toRig = v => v.applyQuaternion(cq).add(cam.position); g.position.copy(toRig(p)); g.quaternion.copy(cq).multiply(m);
    sl = toRig(V(-.2, -.36, .08)); sr = toRig(V(.24, -.36, .08)); tr = g.position.clone(); qr = g.quaternion; tl = G.fore.clone(); ql = g.quaternion; const t = me.rel > 0 ? 1 - me.rel / G.reload : 0;
    if (me.rel > 0) { tl = G.magAt.clone(); tl.y -= t < .5 ? t * .5 : (1 - t) * .5; tl.x -= .03; heldMag.visible = t > .18 && t < .82 && s.w !== 1; g.mag.visible = !heldMag.visible; } else { heldMag.visible = false; g.mag.visible = true; }
    tl.applyQuaternion(g.quaternion).add(g.position); if (heldMag.visible) { heldMag.position.copy(tl); heldMag.quaternion.copy(g.quaternion); }
  }
  view.arms.set(sl, sr, tl, tr, ql, qr); view.g.visible = !s.dead;
  const k = `${me.ammo[s.w]}/${me.spare[s.w]}/${me.rel > 0 || view.magOut}`; if (k !== ammoKey) { ammoKey = k; const x = ammoC.getContext('2d'); x.clearRect(0, 0, 128, 48); x.font = '700 34px ui-monospace,Consolas,monospace'; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = '#000a'; const t = me.rel > 0 ? '···' : view.magOut ? 'NO MAG' : `${me.ammo[s.w]}`; x.strokeText(t, 64, 35, 124); x.fillStyle = me.ammo[s.w] <= G.mag * .2 ? '#ff8a5c' : '#fff'; x.fillText(t, 64, 35, 124); ammoT.needsUpdate = true; $('#ammo').textContent = me.ammo[s.w]; $('#mags').textContent = `${me.spare[s.w]} spare mag${me.spare[s.w] === 1 ? '' : 's'}`; }
  ammoP.position.copy(V(-.062, .1, .01).applyQuaternion(g.quaternion).add(g.position)); ammoP.quaternion.copy(g.quaternion); ammoP.visible = xr && !s.dead;
  wrist.visible = xr; if (xr) { const L = hands.left; wrist.position.copy(V(0, .05, .1).applyQuaternion(L.quat).add(L.pos)); wrist.quaternion.copy(L.quat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.25, 0, 0))); const wk = [Math.ceil(s.hp), score, me.nades, me.spare[s.w], clock | 0, hintText].join(); if (wk !== wristKey) { wristKey = wk; const x = wristC.getContext('2d'); x.fillStyle = '#14110d'; x.fillRect(0, 0, 256, 160); x.fillStyle = '#4b3f30'; x.fillRect(12, 12, 232, 20); x.fillStyle = s.hp > 35 ? '#8bbf6a' : '#e0653d'; x.fillRect(12, 12, 2.32 * s.hp, 20); x.font = '700 24px system-ui'; x.fillStyle = TEAMS[0].css; x.fillText(`Gor ${score[0]}`, 12, 64); x.fillStyle = TEAMS[1].css; x.fillText(`Cap ${score[1]}`, 140, 64); x.fillStyle = '#fff'; x.font = '20px system-ui'; x.fillText(`Mags ${me.spare[s.w]}   Grenades ${me.nades}`, 12, 96); x.font = '16px system-ui'; x.fillText(hintText, 12, 138, 232); wristT.needsUpdate = true; } }
}

// ---------- shooting, reloading, gear ----------
function shoot() {
  const s = self(), G = GUNS[s.w]; if (me.cool > 0 || me.rel > 0 || s.dead || over) return; if (me.ammo[s.w] <= 0 || view.magOut) { snd.play('click', { vol: .6 }); me.cool = .3; if (!renderer.xr.isPresenting) reload(); return; }
  me.ammo[s.w]--; me.cool = G.rate; s.safe = 0; const xr = renderer.xr.isPresenting, g = view.guns[s.w]; let o, base;
  if (xr) { g.updateWorldMatrix(true, false); o = g.localToWorld(G.muzzle.clone().setZ(-.1)); base = V(0, 0, -1).transformDirection(g.matrixWorld); hands.right.pulse(.7, 45); } else { o = camPos(); base = cam.getWorldDirection(V()); }
  const sp = xr ? G.ads : G.spread + (G.ads - G.spread) * me.ads + Math.hypot(me.vel.x, me.vel.z) * .002 * (1 - me.ads * .6), dirs = []; for (let i = 0; i < G.pellets; i++) { const r = Math.sqrt(Math.random()) * sp, a = Math.random() * 6.283, x = V(0, 1, 0).cross(base).normalize(), y = base.clone().cross(x); dirs.push(base.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r).normalize()); }
  fire(s, o, dirs); me.kick += G.kick * 1.5; if (!xr) { me.pitch += G.kick * (1 - me.ads * .35) * .75; me.yaw += (Math.random() - .5) * G.kick * .55; }
}
function reload() { const s = self(); if (me.rel > 0 || me.ammo[s.w] >= GUNS[s.w].mag || s.dead) return; if (me.spare[s.w] <= 0) { hint('Out of ammo. Refill at your base rack, or switch weapon'); return; } me.rel = GUNS[s.w].reload; snd.play('reload', { vol: .8, rate: 1.56 / me.rel * .8 }); }
function finishReload() { const w = self().w; me.spare[w]--; me.ammo[w] = GUNS[w].mag; }
function swap(w) { const s = self(); if (w === s.w || s.dead) return; s.w = w; me.rel = 0; view.magOut = false; me.cool = .35; snd.play('equip', { vol: .5 }); }
const nearRack = () => { const s = self(), r = RACK[s.team]; return Math.hypot(s.p.x - r.x, s.p.z - r.z) < 3.2; };
function wear(what) { const s = self(); if (what === 'h') { s.hel = 1; hint('Helmet on: headshots hurt less'); } else { s.ves = 1; me.spare = [5, 4, 3]; me.nades = 3; hint('Vest on: armour, full mags and 3 grenades'); } snd.play('equip', { vol: .9 }); }
function throwNade(p, v) { if (me.nades <= 0 || self().dead) return; me.nades--; toss(self(), p, v); }

// ---------- desktop controls ----------
const headset = /OculusBrowser|Quest/i.test(navigator.userAgent), grabMouse = () => { try { renderer.domElement.requestPointerLock?.()?.catch?.(() => $('#paused').hidden = !playing); } catch { $('#paused').hidden = !playing; } };
const keys = {}, mouse = [0, 0, 0]; const locked = () => document.pointerLockElement === renderer.domElement;
addEventListener('keydown', e => { if (!playing || e.target.tagName === 'INPUT') return; if (e.code === 'Tab') { e.preventDefault(); $('#board').hidden = false; } if (e.repeat) return; keys[e.code] = 1; if (e.code === 'KeyR') reload(); if (/^Digit[123]$/.test(e.code)) swap(+e.code[5] - 1); if (e.code === 'KeyG') { const d = cam.getWorldDirection(V()); throwNade(camPos().addScaledVector(d, .4), d.multiplyScalar(15).add(V(0, 3.5, 0))); } });
addEventListener('keyup', e => { keys[e.code] = 0; if (e.code === 'Tab') $('#board').hidden = true; }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; mouse.fill(0); });
renderer.domElement.addEventListener('mousedown', e => { if (!playing) return; if (!locked()) { grabMouse(); return; } mouse[e.button] = 1; if (e.button === 0) shoot(); }); addEventListener('mouseup', e => mouse[e.button] = 0); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (!locked()) return; const k = .0021 * (1 - me.ads * .45); me.yaw -= e.movementX * k; me.pitch = clamp(me.pitch - e.movementY * k, -1.5, 1.5); me.sway.x = clamp(me.sway.x - e.movementX * .00006, -.03, .03); me.sway.y = clamp(me.sway.y + e.movementY * .00006, -.03, .03); });
addEventListener('wheel', e => { if (locked()) swap((self().w + (e.deltaY > 0 ? 1 : 2)) % 3); });
document.addEventListener('pointerlockchange', () => $('#paused').hidden = locked() || !playing || renderer.xr.isPresenting);

// ---------- VR controls ----------
class Hand { constructor() { this.pos = V(); this.quat = new THREE.Quaternion(); this.btn = []; this.was = []; this.ax = [0, 0]; this.vel = V(); this.last = V(); } on(i) { return this.btn[i] && !this.was[i]; } off(i) { return !this.btn[i] && this.was[i]; } pulse(a, ms) { this.src?.gamepad?.hapticActuators?.[0]?.pulse?.(a, ms); } }
const hands = { left: new Hand(), right: new Hand() }, arm = new ArmMover(); let armMode = localStorage.tfMove !== 'sticks'; let turned = false;
function pollVR(dt) {
  const sess = renderer.xr.getSession(); for (let i = 0; i < 2; i++) { const src = sess.inputSources[i]; if (!src?.gamepad || !hands[src.handedness]) continue; const h = hands[src.handedness], fr = renderer.xr.getFrame(), ref = renderer.xr.getReferenceSpace(), gp = src.gripSpace && fr?.getPose(src.gripSpace, ref), rp = fr?.getPose(src.targetRaySpace, ref); h.src = src; if (gp) h.pos.copy(gp.transform.position); if (rp) h.quat.copy(rp.transform.orientation); h.vel.lerp(h.pos.clone().sub(h.last).divideScalar(Math.max(dt, .004)), .5); h.last.copy(h.pos); h.was = h.btn; h.btn = src.gamepad.buttons.map(b => b.pressed || b.value > .55); const a = src.gamepad.axes; h.ax = a.length > 2 ? [a[2], a[3]] : [a[0] || 0, a[1] || 0]; }
}
const wpos = h => h.pos.clone().applyMatrix4(rig.matrixWorld);
function handsVR(dt) { // buttons: 0 trigger, 1 grip, 4 A/X, 5 B/Y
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
$('#vr').onclick = async () => { try { const ses = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] }); await renderer.xr.setSession(ses); rig.rotation.y = me.yaw; veil.visible = true; cam.rotation.set(0, 0, 0); try { if (ses.supportedFrameRates?.includes(72)) await ses.updateTargetFrameRate(72); } catch {} $('#paused').hidden = true; arm.reset(); hint(armMode ? 'Push off the ground with your hands to run. Press on walls to climb' : 'Left stick move, right stick turn. Grip walls to climb'); ses.addEventListener('end', () => { rig.rotation.y = 0; veil.visible = false; $('#paused').hidden = !playing; }); } catch (e) { status('VR could not start: ' + e.message); $('#vrerr').textContent = 'VR could not start: ' + e.message; } };
navigator.xr?.isSessionSupported?.('immersive-vr').then(ok => { if (ok) $('#vr').hidden = false; }).catch(() => {});

// ---------- your movement ----------
function moveArms(s, dt) {
  const head = camPos(), from = head.clone(); if (dt < .001) return;
  const busy = h => h.gear || !h.src; // carrying a helmet or vest: that hand doesn't push
  arm.step(head, [hands.left, hands.right].map(h => busy(h) ? null : wpos(h)), dt, (i, at, speed) => { const h = i ? hands.right : hands.left; h.pulse(clamp(speed * .12, .08, .5), 25); if (speed > 1) snd.play(grabWood(at) ? 'stepw' : Math.random() < .5 ? 'step1' : 'step2', { at, vol: clamp(speed * .16, .2, .7), ref: 2 }); });
  rig.position.add(head.clone().sub(from)); rig.updateMatrixWorld(true);
  const f = floorAt(head.x, head.z, head.y - .9); s.p.set(head.x, Math.max(f, head.y - 1.53), head.z); s.drop = clamp(1.53 - (head.y - s.p.y), 0, .62); s.cr = s.drop > .3 ? 1 : 0; s.air = s.p.y > f + .2 ? 1 : 0; me.vel.copy(arm.vel); handsVR(dt);
}
const grabWood = p => p.y > floorAt(p.x, p.z, -9) + .12;
function moveMe(dt) {
  const s = self(), xr = renderer.xr.isPresenting; me.cool -= dt; if (me.rel > 0) { me.rel -= dt; if (me.rel <= 0) finishReload(); }
  let ix = 0, iz = 0, jump = false, run = false;
  if (xr) { pollVR(dt); const L = hands.left, R = hands.right; if (Math.hypot(...L.ax) > .15) { ix = L.ax[0]; iz = L.ax[1]; } run = L.btn[3]; jump = R.btn[3] || R.ax[1] < -.8; if (Math.abs(R.ax[0]) > .7) { if (!turned) { turned = true; const c = camPos(); rig.rotation.y -= Math.sign(R.ax[0]) * Math.PI / 6; rig.updateMatrixWorld(true); const n = camPos(); rig.position.x += c.x - n.x; rig.position.z += c.z - n.z; for (const h of arm.hands) h.at = h.last = null; } } else if (Math.abs(R.ax[0]) < .4) turned = false; }
  else { ix = (keys.KeyD || 0) - (keys.KeyA || 0); iz = (keys.KeyS || 0) - (keys.KeyW || 0); jump = keys.Space; run = keys.ShiftLeft && iz < 0 && !mouse[2] && !mouse[0] && me.rel <= 0; }
  rig.updateMatrixWorld(true); const yaw = xr ? Math.atan2(...(d => [-d.x, -d.z])(cam.getWorldDirection(V()))) : me.yaw; s.yaw = yaw; s.pitch = xr ? Math.asin(clamp(cam.getWorldDirection(V()).y, -1, 1)) : me.pitch;
  if (s.dead) { s.dead = net.isHost ? s.dead : Math.max(.01, s.dead - dt); if (!xr) { cam.rotation.z += (.9 - cam.rotation.z) * dt * 3; me.eye += (.35 - me.eye) * dt * 4; cam.position.set(0, me.eye, 0); } if (!xr || !armMode) rig.position.y = s.p.y; return; }
  if (xr && armMode) { moveArms(s, dt); return; }
  s.cr = xr ? (cam.position.y < 1.1 ? 1 : 0) : keys.ControlLeft || keys.KeyC ? 1 : 0; const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; } const sp = (s.cr ? 2.1 : run ? 6.1 : 4.1) * (1 - me.ads * .45), wx = (ix * Math.cos(yaw) + iz * Math.sin(yaw)) * sp, wz = (iz * Math.cos(yaw) - ix * Math.sin(yaw)) * sp;
  const k = Math.min(1, dt * (s.air ? 2.5 : 12)); me.vel.x += (wx - me.vel.x) * k; me.vel.z += (wz - me.vel.z) * k; me.run = (me.run || 0) + ((run && l && !s.air ? 1 : 0) - (me.run || 0)) * Math.min(1, dt * 9);
  let climb = false; const start = s.p.clone();
  if (xr) { // walk around your room, and climb by gripping any surface
    const h = camPos(); s.p.x = h.x; s.p.z = h.z; collide(s.p);
    for (const H of [hands.left, hands.right]) { if (H.on(1) && !H.fore && !H.gear && !heldMag.visible && grabbable(wpos(H))) { H.climb = wpos(H); H.pulse(.3, 30); } if (!H.btn[1]) { if (H.climb) me.vel.add(H.vel.clone().applyQuaternion(rig.quaternion).multiplyScalar(-1).clampLength(0, 6)); H.climb = null; } if (H.climb) { const d = H.climb.clone().sub(wpos(H)).clampLength(0, .4); s.p.add(d); me.vel.set(0, 0, 0); climb = true; } }
  }
  if (!climb) { s.p.x += me.vel.x * dt; s.p.z += me.vel.z * dt; } collide(s.p, .34, s.cr ? 1.2 : 1.7); const f = floorAt(s.p.x, s.p.z, s.p.y);
  if (climb) { s.p.y = Math.max(s.p.y, f); s.air = 1; } else { if (jump && !s.air) { me.vel.y = 6.4; s.air = 1; } me.vel.y -= 18 * dt; s.p.y += me.vel.y * dt; if (s.p.y <= f || (!s.air && s.p.y - f < .42)) { if (s.air && me.vel.y < -5) snd.play('step1', { vol: .8 }); s.p.y = f; me.vel.y = 0; s.air = 0; } else s.air = 1; }
  if (xr) { const h = camPos(); rig.position.x += s.p.x - h.x; rig.position.z += s.p.z - h.z; rig.position.y = s.p.y; rig.updateMatrixWorld(true); handsVR(dt); }
  else { rig.position.copy(s.p); me.eye += ((s.cr ? 1.12 : 1.58) - me.eye) * Math.min(1, dt * 11); const mv = Math.hypot(me.vel.x, me.vel.z); me.bob += dt * (4 + mv * 1.5) * (s.air ? .2 : 1); cam.position.set(0, me.eye + Math.sin(me.bob * 2) * .012 * Math.min(1, mv / 4), 0); cam.rotation.set(me.pitch, me.yaw, me.blast > 0 ? (Math.random() - .5) * .05 * me.blast : 0); me.ads += ((mouse[2] && me.rel <= 0 ? 1 : 0) - me.ads) * Math.min(1, dt * 13); const fv = 78 - me.ads * 24 + me.run * 5; if (Math.abs(fv - cam.fov) > .05) { cam.fov = fv; cam.updateProjectionMatrix(); } if (mouse[0] && GUNS[s.w].auto) shoot();
    if (nearRack() && !(s.hel && s.ves && me.spare[0] >= 5 && me.nades >= 3)) { if (keys.KeyE) { me.hold += dt; if (me.hold > .45) { me.hold = 0; wear(s.hel ? 'v' : 'h'); } } else { me.hold = 0; if (hintT < .5) hint(s.hel ? (s.ves ? 'Hold E to refill mags and grenades' : 'Hold E to put on your vest') : 'Hold E to put on your helmet'); } } }
  me.step += Math.hypot(s.p.x - start.x, s.p.z - start.z); if (me.step > 2.1 && !s.air) { me.step = 0; snd.play(Math.abs(s.p.x) < 9.2 && (s.p.y > 1.5) ? 'stepw' : Math.random() < .5 ? 'step1' : 'step2', { vol: .35 }); }
}

// ---------- HUD ----------
let hintText = '', hintT = 0, markT = 0; const hint = t => { hintText = t; hintT = 5; $('#hint').textContent = t; }, status = t => $('#status').textContent = t; let sayT = 0; const say = t => { $('#say').textContent = t; sayT = 2.2; }; const mark = h => { markT = .16; $('#mark').className = h ? 'head' : ''; snd.play('hit', { vol: .4, rate: h ? 1.7 : 1.3 }); };
function drawBoard() { for (const t of [0, 1]) { const b = $('#t' + t); b.replaceChildren(); for (const q of [...players.values()].filter(q => q.team === t).sort((a, b) => b.k - a.k)) { const r = document.createElement('tr'); for (const x of [q.name + (q.bot ? ' (bot)' : q.id === myId ? ' (you)' : ''), q.k, q.d]) { const c = document.createElement('td'); c.textContent = x; r.append(c); } b.append(r); } } }
function hud(dt) {
  const s = self(); hintT -= dt; sayT -= dt; markT -= dt; $('#hint').style.opacity = hintT > 0 ? 1 : 0; $('#say').style.opacity = sayT > 0 ? 1 : 0; $('#mark').style.opacity = markT > 0 ? 1 : 0; $('#cross').style.opacity = me.ads > .5 || s.dead || me.run > .5 ? 0 : 1; if (hintT <= 0) hintText = '';
  $('#hp i').style.width = s.hp + '%'; $('#hp').classList.toggle('low', s.hp <= 35); $('#hpn').textContent = Math.ceil(s.hp); $('#s0').textContent = score[0]; $('#s1').textContent = score[1]; const c = Math.max(0, clock | 0); $('#clock').textContent = `${c / 60 | 0}:${String(c % 60).padStart(2, '0')}`; $('#gun').textContent = GUNS[s.w].name; $('#nade').textContent = `${me.nades} grenades`; $('#dead').hidden = !s.dead || over > 0; if (s.dead) $('#dead').textContent = `Down. Back in ${Math.ceil(s.dead)}`;
  me.hurt = Math.max(0, me.hurt - dt * 1.6); me.blast = Math.max(0, me.blast - dt * .75); const xr = renderer.xr.isPresenting; $('#blood').style.opacity = Math.max(me.hurt * .7, s.dead ? .9 : 0, s.hp < 35 ? .45 : 0); const wash = Math.max(me.blast, s.dead ? 1 : 0), fl = wash > .03 && !xr ? `grayscale(${clamp(wash * 1.5, 0, 1).toFixed(2)}) contrast(${(1 + wash * .9).toFixed(2)})` : ''; if (renderer.domElement.style.filter !== fl) renderer.domElement.style.filter = fl; if (xr) veil.material.opacity = clamp(me.hurt * .3 + (s.dead ? .6 : 0), 0, .7);
}

// ---------- main loop ----------
let sendT = 0, last = performance.now();
function step(dt) {
  worldTime += dt; if (!playing || !self()) return; moveMe(dt);
  if (net.isHost) { for (const q of players.values()) { if (q.dead) { q.dead = Math.max(0, q.dead - dt); if (!q.dead && !over) revive(q); else if (!q.dead) q.dead = .1; } else { if (q.bot && !over) botThink(q, dt); else q.safe -= dt; if (q.hp < 100 && worldTime - (q.lastHit || 0) > 6) q.hp = Math.min(100, q.hp + 14 * dt); } } if (over) { over -= dt; if (over <= 0) newRound(); } else { clock -= dt; if (clock <= 0) endRound(); } }
  stepNades(dt); sendT += dt; if (sendT > .06) { sendT = 0; if (net.isHost) { if (net.conns.size) net.all({ t: 'S', s: score, c: r3(clock), o: Math.max(0, r3(over)), l: [...players.values()].map(pack) }); } else if (!self().dead) net.send({ t: 's', a: pack(self()) }); }
  for (const q of players.values()) if (q.tgt && q.id !== myId) { const k = Math.min(1, dt * 14); q.p.distanceTo(q.tgt.p) > 5 ? q.p.copy(q.tgt.p) : q.p.lerp(q.tgt.p, k); q.yaw += (((q.tgt.yaw - q.yaw) % 6.2832 + 9.4248) % 6.2832 - 3.1416) * k; q.pitch += (q.tgt.pitch - q.pitch) * k; }
}
function frame() {
  const now = performance.now(), dt = Math.min(.05, (now - last) / 1000); last = now; if (!world) return; step(dt);
  if (playing && self()) { updateView(dt); hud(dt); } else { const t = now * .00006; rig.position.set(0, 0, 0); cam.position.set(Math.sin(t + .7) * 25, 7.5, Math.cos(t + .7) * 36); cam.lookAt(0, 4.5, 0); view.g.visible = false; }
  const c = camPos(); for (const q of players.values()) { if (q.id === myId) continue; const a = q.ape; if (q.vr) { q.lh = V(...q.vr.slice(0, 3)); q.rh = V(...q.vr.slice(3, 6)); q.rq = new THREE.Quaternion(...q.vr.slice(6, 10)).normalize(); } else q.lh = q.rh = null; a.hideName = q.team !== self()?.team && q.p.distanceTo(c) > 14; a.update(q, dt); }
  world.followSun(c); fx.update(dt); snd.listen(cam); renderer.render(scene, cam);
}
// Browsers pause drawing in hidden tabs; keep the match running for everyone else if the host looks away.
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' }))); ticker.onmessage = () => { const now = performance.now(); if (net.online && world && now - last > 200) { let d = Math.min(.5, (now - last) / 1000); last = now; while (d > 0) { step(Math.min(.05, d)); d -= .05; } } };

// ---------- menu ----------
let team = -1, ready = null; for (const b of document.querySelectorAll('[data-team]')) b.onclick = () => { team = +b.dataset.team; document.querySelectorAll('[data-team]').forEach(x => x.setAttribute('aria-pressed', x === b)); };
const nameI = $('#name'); nameI.value = localStorage.tfName || ''; const lock = b => document.querySelectorAll('#menu button,#menu input').forEach(x => x.disabled = b);
async function begin(how) {
  const name = clean(nameI.value || 'Ape' + (Math.random() * 90 + 10 | 0)); localStorage.tfName = name; lock(true); status('Connecting…'); snd.start();
  try {
    if (how === 'quick') await net.quick(status); else if (how === 'host') await net.host(Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.random() * 31 | 0]).join('')); else if (how === 'join') { const c = $('#code').value.trim().toUpperCase(); if (!/^[A-Z0-9]{4,6}$/.test(c)) throw Error('Enter the 5-letter code your friend sent you.'); await net.join(c); }
    score[0] = score[1] = 0; clock = ROUND; over = 0; const t = team < 0 ? Math.random() * 2 | 0 : team;
    if (net.isHost) { myId = 'h'; addPlayer(mk('h', name, t, false)).safe = 4; setupView(t); spawnMe(); balance(); } else { await new Promise((ok, no) => { ready = ok; net.send({ t: 'hi', name, team }); setTimeout(() => no(Error('The host did not answer. Try again.')), 12000); }); setupView(self().team); }
    playing = true; $('#menu').hidden = true; $('#hud').hidden = false; $('#room').textContent = net.online ? (net.code.startsWith('OPEN') ? 'Public match' : `Room ${net.code}`) : 'Practice'; $('#share').hidden = !net.online; status(''); if (!Q.has('test') && !headset) grabMouse(); $('#paused').hidden = locked() || Q.has('test');
  } catch (e) { net.peer?.destroy(); net.online = false; net.up = null; for (const id of [...players.keys()]) removePlayer(id); status(e.type === 'peer-unavailable' ? 'No room with that code. Check it with your friend.' : e.message === 'full' ? 'That room is full.' : e.message === 'timeout' ? 'Could not connect. Check your internet and try again.' : e.message || 'Could not connect.'); }
  lock(false);
}
function setupView(t) { view.arms?.L.a.parent && [view.arms.L.a, view.arms.L.b, view.arms.R.a, view.arms.R.b, view.arms.hl, view.arms.hr].forEach(o => o.removeFromParent()); view.guns.forEach(g => g.removeFromParent()); view.arms = new Arms(view.g, t, .47); flatten(view.arms.hl); flatten(view.arms.hr); view.guns = GUNS.map((_, i) => { const g = makeGun(i); g.flash.scale.setScalar(.55); if (i === 0 && custom.rifle) skin(g); flatten(g, [g.mag, g.flash]); flatten(g.mag); view.g.add(g); return g; }); }
const mv = $('#move'); mv.value = armMode ? 'arms' : 'sticks'; mv.onchange = () => { armMode = mv.value === 'arms'; localStorage.tfMove = mv.value; };
addEventListener('pointerdown', () => { if (snd.ctx?.state === 'suspended') snd.ctx.resume(); });
$('#quick').onclick = () => begin('quick'); $('#host').onclick = () => begin('host'); $('#join').onclick = () => begin('join'); $('#solo').onclick = () => begin('solo'); $('#code').onkeydown = e => { if (e.key === 'Enter') begin('join'); }; $('#resume').onclick = grabMouse; if (headset) $('#resume').hidden = true; $('#share').onclick = async () => { const u = new URL(location.href.split('?')[0]); u.searchParams.set('room', net.code); u.searchParams.set('play', '1'); try { await navigator.clipboard.writeText(u.href); $('#share').textContent = 'Link copied'; } catch { $('#share').textContent = u.href; } setTimeout(() => $('#share').textContent = 'Copy invite link', 2500); };
if (Q.get('room')) { $('#code').value = Q.get('room').slice(0, 6).toUpperCase(); }

lock(true); status('Loading the battlefield…');
try { custom = await loadCustomModels(); world = await buildWorld(scene, low); fx = new FX(scene, world.canvasTex); buildRacks(); status(Q.get('room') ? 'Your friend’s room code is filled in. Press Join.' : ''); lock(false); if (Q.has('play')) begin(Q.get('room') ? 'join' : 'quick'); } catch (e) { console.error(e); status('Loading failed: ' + e.message); }
renderer.setAnimationLoop(frame);
if (Q.has('test') && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.TF = { arm, THREE, scene, cam, rig, renderer, players, me, self, net, keys, mouse, view, shoot, reload, swap, wear, throwNade, fire, damage, score, floorAt, collide, rayWorld, LANES, begin, fx, boom, hands, step, state: () => ({ playing, myId, clock, over, nades: nades.length }), set: o => { if ('clock' in o) clock = o.clock; } };
