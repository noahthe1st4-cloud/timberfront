// Move with your hands: push off the ground to run, push harder to jump, hold walls, trees and branches to climb.
// Written for this game. The idea follows Another Axiom's open-source GorillaLocomotion (MIT), see CREDITS.md.
import * as THREE from 'three';
import { BOUND, LOBBY, distAt, dist, normalAt } from './world.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const HEAD = .62;                          // your head is this far above the ground when you rest on it
const PALM = .05, REACH = 1.4, TICK = 1 / 100;    // physics always runs in small equal steps, so it feels the same at any frame rate
const GRAVITY = 9.8, BOOST = 1.1, MAX_SPEED = 7.8, MAX_UP = 5.6, MIN_PUSH = .4, SINK = .22, STICKY = .2;
const BODY = [[0, .17], [-.38, .22]];             // head and chest: height below the eyes, radius

export class ArmMover {
  constructor() { this.reset(); }
  reset() { this.vel = V(); this.trail = []; this.hands = [0, 1].map(() => ({ at: null, n: V(), steep: false, last: null, off: null, pos: V(), up: 0 })); this.touching = this.grounded = false; this.left = 0; }
  /** Let go and forget where the hands were (after turning or teleporting). */
  drop() { for (const h of this.hands) h.at = h.last = h.off = null; }
  /** head: world head position, moved in place. targets: where each real hand is now (null: not used). */
  step(head, targets, dt, onTouch) {
    const n = clamp(Math.round(dt / TICK), 1, 12), h = dt / n, to = targets.map(t => t && t.clone().sub(head).clampLength(0, REACH)), from = this.hands.map((q, i) => q.off && to[i] ? q.off.clone() : to[i]);
    this.hands.forEach((q, i) => { q.up += ((to[i] ? (to[i].y - from[i].y) / dt : 0) - q.up) * Math.min(1, dt * 45); }); // is this hand reaching up for its next hold?
    for (let k = 1; k <= n; k++) this.tick(head, to.map((t, i) => t && from[i].clone().lerp(t, k / n)), h, onTouch);
    this.hands.forEach((q, i) => { q.off = to[i]; if (to[i]) q.pos.copy(q.at || q.off.clone().add(head)); });
  }
  tick(head, offs, dt, onTouch) {
    const start = head.clone(), move = V(); let n = 0;
    this.hands.forEach((h, i) => {
      if (!offs[i]) { h.at = h.last = null; return; } const to = offs[i].clone().add(head);
      const rising = h.up > .5;
      if (h.at) { if (h.steep && rising || dist(to) > PALM + (h.steep ? STICKY : .03) && !this.between(h.at, to) || h.at.distanceTo(to) > 1) h.at = null; }
      else if (h.last) { const hit = this.sweep(h.last, to); if (hit) { normalAt(hit, h.n); h.steep = h.n.y < .6; if (!h.steep || !rising) { h.at = hit; onTouch?.(i, hit, h.last.distanceTo(to) / dt); } } }
      if (h.at) { // on a wall or trunk your hand can press in or drift out a little without shoving you off it
        const d = h.at.clone().sub(to); if (h.steep) { const c = d.dot(h.n), k = c > 0 ? Math.max(0, c - SINK) : Math.min(0, c + .04); d.addScaledVector(h.n, k - c); } move.add(d); n++;
      } h.last = to;
    });
    if (n) { move.divideScalar(n); if (this.vel.y > 1.2 && move.y / dt < this.vel.y * .5 && this.hands.every(h => !h.at || !h.steep)) { for (const h of this.hands) h.at = null; n = 0; } } // hands can push off the ground but not hold you down: this is the jump
    this.touching = n > 0;
    if (n) move.clampLength(0, .12); else { this.vel.y -= GRAVITY * dt; move.copy(this.vel).multiplyScalar(dt); }
    head.add(move); this.solid(head, n ? null : this.vel);
    if (this.grounded && !n) { const k = Math.exp(-dt * 5); this.vel.x *= k; this.vel.z *= k; }
    this.trail.push([head.x - start.x, head.y - start.y, head.z - start.z, dt]); let t = 0; for (const s of this.trail) t += s[3]; while (t > .08 && this.trail.length > 1) t -= this.trail.shift()[3];
    if (n) { const a = V(); for (const s of this.trail) a.add(V(s[0], s[1], s[2])); a.divideScalar(t); a.length() > MIN_PUSH ? this.vel.copy(a).multiplyScalar(BOOST).clampLength(0, MAX_SPEED) : this.vel.set(0, 0, 0); this.vel.y = Math.min(this.vel.y, MAX_UP); }
  }
  /** Follow a hand along its path. Returns where it rests on the first surface it meets. */
  sweep(a, b) {
    const d = b.clone().sub(a), L = d.length(), da = dist(a); if (L < 1e-6) return null; d.divideScalar(L);
    if (da < PALM) { const n = normalAt(a); if (d.dot(n) < 0 || dist(b) < PALM) { const p = a.clone(); for (let i = 0; i < 4; i++) { const k = PALM - dist(p); if (Math.abs(k) < .004) break; p.addScaledVector(i ? normalAt(p, n) : n, k); } return p; } }
    let clear = da >= PALM; // a hand lifting out of a surface is leaving it, not touching it
    for (let s = Math.max(da - PALM, .02); s <= L; ) { const k = distAt(a.x + d.x * s, a.y + d.y * s, a.z + d.z * s); if (k >= PALM) clear = true; else if (clear) return a.clone().addScaledVector(d, Math.max(0, s - (PALM - k))); s += Math.max(k - PALM, .008); } return null;
  }
  /** Is there something solid between a planted hand and where the real hand is now? */
  between(a, b) { const d = b.clone().sub(a), L = d.length(); d.divideScalar(L || 1); for (let s = .02; s <= L; ) { const k = distAt(a.x + d.x * s, a.y + d.y * s, a.z + d.z * s); if (k < -.004) return true; s += Math.max(k, .01); } return false; }
  /** Keep the head and chest out of solid things, and stop moving into them. */
  solid(head, vel) {
    const c = V(), n = V(); this.grounded = false;
    for (let k = 0; k < 3; k++) for (const [y, r] of BODY) { c.set(head.x, head.y + y, head.z); const d = dist(c); if (d >= r) continue; normalAt(c, n); if (n.y > .6) { this.grounded = true; head.y += (r - d) / n.y; if (vel && vel.y < 0) vel.y = 0; continue; } head.addScaledVector(n, r - d); if (vel) { const v = vel.dot(n); if (v < 0) vel.addScaledVector(n, -v); } }
    if (head.y < LOBBY.y - 5) { head.x = clamp(head.x, -BOUND.x, BOUND.x); head.z = clamp(head.z, -BOUND.z, BOUND.z); }
  }
}
