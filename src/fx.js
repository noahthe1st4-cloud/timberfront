// Sound, smoke, tracers, sparks and casings.
import * as THREE from 'three';
import { floorAt } from './world.js';
import { low } from './quality.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Sound {
  names = ['rifle', 'shotgun', 'pistol', 'distant', 'reload', 'explosion', 'wind', 'step1', 'step2', 'stepw', 'hit', 'click', 'equip', 'bell', 'wood']; buf = {};
  async start() {
    if (this.ctx) return this.ctx.resume();
    const c = this.ctx = new AudioContext(); this.out = c.createDynamicsCompressor(); this.gain = c.createGain(); this.gain.gain.value = .75; this.out.connect(this.gain).connect(c.destination);
    await Promise.all(this.names.map(async n => { try { this.buf[n] = await c.decodeAudioData(await (await fetch(new URL(`../assets/sfx/${n}.mp3`, import.meta.url))).arrayBuffer()); } catch (e) { console.warn('sound', n, e); } }));
    if (this.buf.wind) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buf.wind; s.loop = true; g.gain.value = .22; s.connect(g).connect(this.gain); s.start(); }
  }
  play(n, { at, vol = 1, rate = 1, ref = 4 } = {}) {
    const c = this.ctx, b = this.buf[n]; if (!b) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate * (.96 + Math.random() * .08); g.gain.value = vol; s.connect(g);
    if (at) { const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; g.connect(p).connect(this.out); } else g.connect(this.out);
    s.start();
  }
  listen(cam) { if (!this.ctx) return; const l = this.ctx.listener, p = cam.getWorldPosition(V()), f = cam.getWorldDirection(V()); if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upY.value = 1; } }
}

export class FX {
  constructor(scene, canvasTex) {
    this.scene = scene; this.live = []; this.tr = []; this.shells = [];
    const puff = canvasTex(128, 128, (g) => { for (let i = 0; i < 46; i++) { const a = Math.random() * 6.28, r = Math.random() * 34, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, q = 10 + Math.random() * 18, l = 190 + Math.random() * 65 | 0, k = g.createRadialGradient(x, y, 0, x, y, q); k.addColorStop(0, `rgba(${l},${l},${l},.3)`); k.addColorStop(1, `rgba(${l},${l},${l},0)`); g.fillStyle = k; g.fillRect(0, 0, 128, 128); } });
    this.pool = Array.from({ length: 150 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false })); s.visible = false; scene.add(s); return s; });
    const tg = new THREE.CylinderGeometry(.011, .004, 1, 5); tg.rotateX(Math.PI / 2); const tm = new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.tracers = Array.from({ length: 36 }, () => { const m = new THREE.Mesh(tg, tm); m.visible = false; m.frustumCulled = false; scene.add(m); return m; });
    const sg = new THREE.CylinderGeometry(.0045, .005, .03, 7), sm = new THREE.MeshStandardMaterial({ color: 0xc79a45, metalness: .8, roughness: .35 }); this.cas = Array.from({ length: 30 }, () => { const m = new THREE.Mesh(sg, sm); m.visible = false; scene.add(m); return m; });
    this.light = new THREE.PointLight(0xffb45a, 0, 16, 1.6); scene.add(this.light); this.boom = low ? { position: V(), intensity: 0 } : new THREE.PointLight(0xff8a3a, 0, 40, 1.5); if (!low) scene.add(this.boom); this.i = this.ti = this.ci = 0;
  }
  puff(p, v, size, grow, life, color, op = .8, add = false, drag = 1.6, g = 0) {
    const s = this.pool[this.i++ % this.pool.length], m = s.material; s.visible = true; s.position.copy(p); s.scale.setScalar(size); m.color.set(color); m.opacity = op; m.rotation = Math.random() * 6; m.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.live = this.live.filter(l => l.s !== s); this.live.push({ s, v: v.clone(), size, grow, life, t: 0, op, drag, g, spin: (Math.random() - .5) * .7 });
  }
  muzzle(p, d) { this.light.position.copy(p); this.light.intensity = 26; for (let i = 0; i < 2; i++) this.puff(p, d.clone().multiplyScalar(1.6 + i).add(V((Math.random() - .5) * .3, .25, (Math.random() - .5) * .3)), .06, .75, .5, 0xcfc5b5, .22); }
  tracer(a, b) { const L = a.distanceTo(b); if (L < 3) return; const m = this.tracers[this.ti++ % this.tracers.length], d = b.clone().sub(a).divideScalar(L); m.visible = true; m.lookAt(d.clone().add(m.position)); this.tr = this.tr.filter(t => t.m !== m); this.tr.push({ m, a: a.clone(), d, L, x: 1 }); }
  impact(p, d) { for (let i = 0; i < 3; i++) this.puff(p, d.clone().multiplyScalar(-1.5).add(V((Math.random() - .5) * 1.5, .7 + Math.random(), (Math.random() - .5) * 1.5)), .09, .9, .6 + Math.random() * .3, 0x9c8567, .55); this.puff(p, V(), .16, .2, .07, 0xffc46a, 1, true); }
  thud(p) { for (let i = 0; i < 4; i++) this.puff(p, V((Math.random() - .5) * 1.4, .5 + Math.random() * .5, (Math.random() - .5) * 1.4), .1, .7, .45, 0xe6dcc6, .6); } // fluff, not blood
  casing(p, r) { const m = this.cas[this.ci++ % this.cas.length]; m.visible = true; m.position.copy(p); this.shells = this.shells.filter(s => s.m !== m); this.shells.push({ m, v: r.clone().multiplyScalar(1.5 + Math.random()).add(V(0, 1.5 + Math.random() * .6, 0)), t: 0, f: floorAt(p.x, p.z, p.y) + .01 }); }
  explode(p) {
    this.boom.position.copy(p).add(V(0, 1, 0)); this.boom.intensity = 500; const R = k => V((Math.random() - .5) * k, Math.random() * k * .55, (Math.random() - .5) * k);
    for (let i = 0; i < (low ? 5 : 9); i++) this.puff(p.clone().add(R(.6)), R(9), 1.5, 9, .26 + Math.random() * .2, i % 2 ? 0xffa23c : 0xffe2a0, 1, true, 4);
    for (let i = 0; i < (low ? 9 : 22); i++) this.puff(p.clone().add(R(1)), R(13).add(V(0, 1.5, 0)), 1.8 + Math.random() * 1.6, 2.6, 2.6 + Math.random() * 2.2, [0xd9d2c6, 0x9d9488, 0x5e564c][i % 3], .8, false, 2.2);
    for (let i = 0; i < 12; i++) this.puff(p, R(17).add(V(0, 5, 0)), .13, .05, .9 + Math.random() * .5, 0x4a3a28, 1, false, .5, 14);
  }
  update(dt) {
    this.light.intensity *= Math.exp(-dt * 34); this.boom.intensity *= Math.exp(-dt * 7);
    this.live = this.live.filter(l => { l.t += dt; if (l.t >= l.life) { l.s.visible = false; return false; } l.v.multiplyScalar(Math.exp(-dt * l.drag)); l.v.y -= l.g * dt; l.s.position.addScaledVector(l.v, dt); l.size += l.grow * dt / (1 + l.t * 2); l.s.scale.setScalar(l.size); l.s.material.rotation += l.spin * dt; const k = l.t / l.life; l.s.material.opacity = l.op * (1 - k * k); return true; });
    this.tr = this.tr.filter(t => { t.x += dt * 210; const len = Math.min(5, t.L - 1); if (t.x > t.L) { t.m.visible = false; return false; } const e = Math.min(t.L, t.x + len); t.m.scale.z = Math.max(.1, e - t.x); t.m.position.copy(t.a).addScaledVector(t.d, (t.x + e) / 2); t.m.lookAt(t.b_ ??= t.a.clone().addScaledVector(t.d, t.L + 5)); return true; });
    this.shells = this.shells.filter(s => { s.t += dt; if (s.t > 5) { s.m.visible = false; return false; } if (s.m.position.y > s.f || s.v.y > 0) { s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += 14 * dt; s.m.rotation.z += 9 * dt; } else { s.m.position.y = s.f; s.m.rotation.x = 1.57; if (s.v.y < -1.2) s.v.set(s.v.x * .4, -s.v.y * .3, s.v.z * .4); } return true; });
  }
}
