// How computer players move: they have the same arm physics as you, so they push off the ground, climb hand over hand and jump.
import * as THREE from 'three';
import { floorAt, rayWorld } from './world.js';
import { ArmMover, HEAD } from './arms.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

export class BotBody {
  constructor() { this.arms = new ArmMover(); this.head = V(); this.t = Math.random(); this.jump = 0; this.wait = 0; }
  place(p) { this.head.set(p.x, p.y + HEAD, p.z); this.arms.reset(); this.jump = 0; }
  hop() { if (this.jump <= 0 && this.wait <= 0 && this.arms.grounded) { this.jump = .3; this.wait = .9; } }
  /** dir: flat direction to travel (or null). climb: there is a wall that way. aiming: the right hand is busy with the gun. */
  move(dt, dir, { climb = false, aiming = false, pace = 1 } = {}) {
    const H = this.head, off = [null, null]; this.t += dt * pace * (climb ? 1.25 : aiming ? 2.3 : 2.5); this.jump -= dt; this.wait -= dt;
    const wall = climb && dir ? rayWorld(H, dir, 1.2) : 9, over = climb && wall > 1.1, base = floorAt(H.x, H.z, H.y - .3), side = dir ? V(-dir.z, 0, dir.x) : V(1, 0, 0);
    for (let i = 0; i < (aiming ? 1 : 2); i++) {
      const s = (i ? 1 : -1), c = (this.t + i * .5) % 1, o = off[i] = V();
      if (this.jump > 0) { const k = 1 - this.jump / .3; o.set(0, k < .4 ? -.45 : k < .75 ? -.45 - (k - .4) / .35 * .75 : -.6, 0).addScaledVector(side, s * .24); if (dir) o.addScaledVector(dir, k < .4 ? .15 : .15 - k * .45); }
      else if (!dir) o.set(0, -HEAD - .02, 0).addScaledVector(side, s * .27).addScaledVector(UP, .02 * Math.sin(this.t * 3));
      else if (climb && !over) { const p = c < .56, k = p ? c / .56 : (c - .56) / .44, f = Math.min(wall + .14, .95); o.copy(dir).multiplyScalar(p ? f - .24 * k : f - .24 + .24 * k - .3 * Math.sin(k * Math.PI)).addScaledVector(side, s * .17); o.y = p ? .42 - .8 * k : -.38 + .8 * k; }
      else {
        const p = c < .46, k = p ? c / .46 : (c - .46) / .54, along = p ? .46 - .88 * k : -.42 + .88 * k; o.copy(dir).multiplyScalar(along).addScaledVector(side, s * .24);
        const g = floorAt(H.x + o.x, H.z + o.z, H.y - .15); o.y = Math.max(-1.2, Math.min(-.2, (over ? g - H.y : g - base - HEAD) - (over ? .22 : .12) + (p ? 0 : .16 + Math.sin(k * Math.PI) * .28)));
      }
    }
    this.arms.step(H, off.map(o => o && o.add(H)), dt); return this.arms;
  }
}
