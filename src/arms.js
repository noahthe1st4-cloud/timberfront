// Move with your hands (VR): push off the ground to run, push harder to jump, press on walls and trees to climb.
// Written for this game. The idea follows Another Axiom's open-source GorillaLocomotion (MIT), see CREDITS.md.
import * as THREE from 'three';
import { floorAt, collide, grabbable, rayWorld, logPush } from './world.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export const HEAD_CLEAR = .68;                    // how low your head can sink: low enough for your hands to reach the ground
const PALM = .05, HOLD = .07, REACH = 1.4, GRAVITY = 9.8, BOOST = 1.15, MAX_SPEED = 7.5, MIN_PUSH = .4;

export class ArmMover {
  constructor() { this.reset(); }
  reset() { this.vel = V(); this.trail = []; this.hands = [{ at: null, last: null }, { at: null, last: null }]; this.touching = false; this.grounded = false; }
  /** head: world head position. targets: where each real hand is now. Returns how far the body moves. */
  step(head, targets, dt, onTouch) {
    const start = head.clone(), move = V(); let n = 0;
    this.hands.forEach((h, i) => {
      const t = targets[i]; if (!t) { h.at = h.last = null; return; }
      const to = t.clone().sub(head).clampLength(0, REACH).add(head);
      if (h.at) { // already planted: stay planted while the real hand is still pressed into the surface
        if (!grabbable(to, HOLD) && !this.sweep(h.at, to)) h.at = null;
      } else if (h.last) { const hit = this.sweep(h.last, to); if (hit) { h.at = hit; onTouch?.(i, hit, h.last.distanceTo(to) / dt); } }
      if (h.at && h.at.distanceTo(to) > 1) h.at = null; // snagged too far away
      if (h.at) { move.add(h.at).sub(to); n++; } h.last = h.at ? h.at.clone() : to;
    });
    this.touching = n > 0;
    if (n) move.divideScalar(n).clampLength(0, .5); else { this.vel.y -= GRAVITY * dt; if (this.grounded) { const k = Math.exp(-dt * 5); this.vel.x *= k; this.vel.z *= k; } move.copy(this.vel).multiplyScalar(dt); }
    this.shift(head, move); const done = head.clone().sub(start);
    this.trail.push([done.x / dt, done.y / dt, done.z / dt]); if (this.trail.length > 7) this.trail.shift();
    if (n) { const a = V(); for (const s of this.trail) a.add(V(...s)); a.divideScalar(this.trail.length); a.length() > MIN_PUSH ? this.vel.copy(a).multiplyScalar(BOOST).clampLength(0, MAX_SPEED) : this.vel.set(0, 0, 0); }
    else { if (Math.abs(done.x) < Math.abs(move.x) * .3) this.vel.x = 0; if (Math.abs(done.z) < Math.abs(move.z) * .3) this.vel.z = 0; if (this.grounded && this.vel.y < 0 || this.bumped && this.vel.y > 0) this.vel.y = 0; }
    // the hands ride along with the body
    for (const h of this.hands) if (h.last && !h.at) h.last.add(done);
    return done;
  }
  /** Walk a hand along its path; returns the last free spot before it meets something solid. */
  sweep(a, b) {
    const L = a.distanceTo(b), steps = Math.max(1, Math.ceil(L / .02)), p = V(); if (grabbable(a, PALM - .012)) return grabbable(b, PALM) ? a.clone() : null;
    for (let i = 1; i <= steps; i++) { p.lerpVectors(a, b, i / steps); if (grabbable(p, PALM)) return V().lerpVectors(a, b, (i - 1) / steps); } return null;
  }
  shift(head, move) {
    this.bumped = false; const parts = Math.max(1, Math.ceil(move.length() / .12)), d = move.clone().divideScalar(parts), b = V();
    for (let i = 0; i < parts; i++) {
      if (d.y > 0 && rayWorld(head, UP, 1) < d.y + .2) { d.y = 0; this.bumped = true; }
      const was = head.clone(); head.add(d); logPush(head, was, .2);
      b.set(head.x, head.y - HEAD_CLEAR - .22, head.z); collide(b, .2, HEAD_CLEAR + .2); head.x = b.x; head.z = b.z;
    }
    const f = floorAt(head.x, head.z, head.y - HEAD_CLEAR - .25) + HEAD_CLEAR; this.grounded = head.y <= f + .015; if (head.y < f) head.y = f;
  }
}
