// The battlefield: a giant fallen hollow log between two trench lines.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { material, mergeStatic } from './quality.js';

export const BOUND = { x: 44, z: 72 };
const LOG = { cy: 3, ri: 6, ro: 6.9, half: 24 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

let seed = 7;
export const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const n2 = (x, z) => Math.sin(x * .21 + 1.3) * Math.cos(z * .17) + .5 * Math.sin(x * .47 + z * .39);

// ---------- terrain ----------
// Distance outside a trench rectangle; 0 means inside it.
const TRENCH = [[-32, 32, 32, 34.6], [-32, 32, -34.6, -32], [-23, -20.6, 14, 33], [20.6, 23, -33, -14], [15, 17.4, 33, 46], [-17.4, -15, -46, -33]];
function trench(x, z) {
  let m = 9;
  for (const [a, b, c, d] of TRENCH) m = Math.min(m, Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - d)));
  return 1 - smooth(0, 1.1, m);
}
export function height(x, z) {
  const flat = Math.max(1 - smooth(8, 13, Math.abs(x)) * 1, 1 - smooth(0, 6, Math.abs(Math.abs(z) - 60) - 7)); // log and bases sit level
  const inLog = Math.abs(z) < 32 ? 1 - smooth(8, 13, Math.abs(x)) : 0;
  const inBase = Math.abs(x) < 16 ? 1 - smooth(0, 6, Math.abs(Math.abs(z) - 60) - 7) : 0;
  const k = 1 - Math.max(inLog, inBase, 0 * flat);
  const edge = smooth(BOUND.x - 2, BOUND.x + 26, Math.abs(x)) + smooth(BOUND.z - 1, BOUND.z + 26, Math.abs(z));
  return n2(x, z) * .55 * k - trench(x, z) * 1.45 + edge * 13;
}

// ---------- log ----------
const DOORS = [{ side: 1, z: -12 }, { side: -1, z: 12 }];
function logHole(x, y, z) {
  if (Math.abs(z) > LOG.half - .7 - .6 * Math.sin(Math.atan2(y - LOG.cy, x) * 7)) return true; // splintered ends
  for (const d of DOORS) if (x * d.side > 0 && y < 5) {
    if (Math.abs(z - d.z) < 2.7 * Math.sqrt(Math.max(0, 1 - (y / 5) ** 2)) + .12 * Math.sin(y * 9)) return true;
  }
  if (y > 6.5) for (const [hx, hz, r] of [[.5, 0, 2.3], [-1.5, -17, 1.5], [1.5, 17, 1.5]])
    if (Math.hypot(x - hx, z - hz) < r + .2 * Math.sin(Math.atan2(x - hx, z - hz) * 6)) return true;
  return false;
}
const inLogWood = (x, y, z) => {
  if (Math.abs(z) > LOG.half) return false;
  const r = Math.hypot(x, y - LOG.cy);
  return r > LOG.ri && r < LOG.ro && !logHole(x, y, z);
};

// ---------- colliders ----------
const boxes = [], cyls = [], plats = [];
const addBox = (x0, x1, y0, y1, z0, z1, o = {}) => boxes.push({ x0, x1, y0, y1, z0, z1, ...o });
// platform with a (possibly sloped) top
const addPlat = (x0, x1, z0, z1, h, th = .2) => plats.push({ x0, x1, z0, z1, h, th });

export function floorAt(x, z, feet) {
  let best = height(x, z); const lim = feet + .55;
  for (const p of plats) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) { const h = p.h(x, z); if (h <= lim && h > best) best = h; }
  for (const b of boxes) if (!b.soft && x > b.x0 - .1 && x < b.x1 + .1 && z > b.z0 - .1 && z < b.z1 + .1 && b.y1 <= lim && b.y1 > best) best = b.y1;
  if (Math.abs(x) < 5.4 && Math.abs(z) < LOG.half) {
    const h = LOG.cy + Math.sqrt(LOG.ro ** 2 - x * x); if (h <= lim + .3 && h > best && !logHole(x, h, z)) best = h;
  }
  return best;
}
export function collide(p, r = .34, tall = 1.7) {
  for (let it = 0; it < 2; it++) {
    for (const b of boxes) {
      if (p.y + .5 >= b.y1 || p.y + tall <= b.y0) continue;
      const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
      let dx = p.x - cx, dz = p.z - cz; const d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-5) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
      else {
        const e = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z], i = e.indexOf(Math.min(...e));
        if (i === 0) p.x = b.x0 - r; else if (i === 1) p.x = b.x1 + r; else if (i === 2) p.z = b.z0 - r; else p.z = b.z1 + r;
      }
    }
    for (const c of cyls) {
      if (p.y > c.y1) continue;
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-5) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
    }
  }
  p.x = Math.max(-BOUND.x, Math.min(BOUND.x, p.x)); p.z = Math.max(-BOUND.z, Math.min(BOUND.z, p.z));
  return p;
}
/** Keep a head from passing through the curved wood of the log. */
export function logPush(p, was, r) {
  if (Math.abs(p.z) > LOG.half) return; const d = Math.hypot(p.x, p.y - LOG.cy); if (d < LOG.ri - r || d > LOG.ro + r || d < .01 || logHole(p.x, p.y, p.z)) return;
  const to = Math.hypot(was.x, was.y - LOG.cy) > (LOG.ri + LOG.ro) / 2 ? LOG.ro + r : LOG.ri - r; p.x *= to / d; p.y = LOG.cy + (p.y - LOG.cy) * to / d;
}
/** Is this point in or touching something you could hold on to? Used for VR climbing. */
export function grabbable(p, m = .14) {
  if (p.y < height(p.x, p.z) + m) return true;
  for (const b of boxes) if (!b.soft && p.x > b.x0 - m && p.x < b.x1 + m && p.y > b.y0 - m && p.y < b.y1 + m && p.z > b.z0 - m && p.z < b.z1 + m) return true;
  for (const c of cyls) if (p.y < c.y1 && Math.hypot(p.x - c.x, p.z - c.z) < c.r + m) return true;
  for (const q of plats) if (p.x > q.x0 - m && p.x < q.x1 + m && p.z > q.z0 - m && p.z < q.z1 + m && Math.abs(p.y - q.h(p.x, p.z) + q.th / 2) < q.th / 2 + m) return true;
  if (Math.abs(p.z) < LOG.half) { const r = Math.hypot(p.x, p.y - LOG.cy); if (r > LOG.ri - m && r < LOG.ro + m && !logHole(p.x, p.y, p.z)) return true; }
  return false;
}
/** First thing a bullet hits in the world: distance t (max if nothing). */
export function rayWorld(o, d, max = 130) {
  let t = max;
  for (const b of boxes) {
    if (b.soft) continue;
    let a = 0, z = t, ok = true;
    for (const [oo, dd, lo, hi] of [[o.x, d.x, b.x0, b.x1], [o.y, d.y, b.y0, b.y1], [o.z, d.z, b.z0, b.z1]]) {
      if (Math.abs(dd) < 1e-7) { if (oo < lo || oo > hi) { ok = false; break; } continue; }
      let p = (lo - oo) / dd, q = (hi - oo) / dd; if (p > q) [p, q] = [q, p];
      a = Math.max(a, p); z = Math.min(z, q); if (a > z) { ok = false; break; }
    }
    if (ok && a < t) t = a;
  }
  for (const c of cyls) {
    const ox = o.x - c.x, oz = o.z - c.z, A = d.x * d.x + d.z * d.z, B = ox * d.x + oz * d.z, C = ox * ox + oz * oz - c.r * c.r, D = B * B - A * C;
    if (D < 0 || A < 1e-8) continue;
    const q = (-B - Math.sqrt(D)) / A; if (q > 0 && q < t && o.y + d.y * q < c.y1) t = q;
  }
  const solid = s => {
    const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s;
    if (y < 14 && y < height(x, z)) return true;
    if (Math.abs(x) < 7 && y < 10 && inLogWood(x, y, z)) return true;
    for (const p of plats) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) { const h = p.h(x, z); if (y < h && y > h - p.th - .05) return true; }
    return false;
  };
  for (let s = .2; s < t; s += .22) if (solid(s)) { let a = s - .22, b = s; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; solid(m) ? b = m : a = m; } return a; }
  return t;
}

// ---------- gameplay places ----------
export const RACK = [V(0, 0, 63.4), V(0, 0, -63.4)];
export const spawnPoint = team => { const s = team ? -1 : 1; return V((Math.random() - .5) * 9, .1, s * (57.5 + Math.random() * 3)); };
// Routes from team 0's base (+z) to team 1's base; team 1 walks them backwards.
export const LANES = [
  [[0, 50], [0, 38], [0, 28], [0, 18], [1, 6], [-1, -6], [0, -18], [0, -28], [0, -38], [0, -50]],
  [[-10, 50], [-22, 40], [-22, 30], [-22, 20], [-14, 12], [-3, 12], [0, 0], [4, -12], [14, -12], [22, -20], [20, -40], [8, -50]],
  [[12, 50], [28, 42], [32, 28], [30, 10], [32, -8], [28, -24], [26, -42], [10, -50]],
  [[-12, 50], [-28, 42], [-32, 26], [-30, 8], [-32, -10], [-28, -28], [-24, -42], [-10, -50]],
  [[8, 48], [11, 28], [8.1, 23.5], [8.1, 14], [8.1, 5], [3.4, 4], [-3.2, 3], [-3.4, -4], [-8.1, -5], [-8.1, -14], [-8.1, -23.5], [-11, -30], [-8, -50]],
];

// ---------- building it ----------
const canvasTex = (w, h, draw, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
function needleTexture() {
  return canvasTex(256, 256, (g) => {
    g.lineCap = 'round';
    const twig = (x, y, a, len, dep) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      g.strokeStyle = '#3b2b1c'; g.lineWidth = dep * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
      for (let i = 0; i < len * 1.5; i++) {
        const t = rnd(), px = x + (ex - x) * t, py = y + (ey - y) * t, s = rnd() < .5 ? 1 : -1, na = a + s * (.5 + rnd() * .5), nl = 9 + rnd() * 11;
        g.strokeStyle = `hsl(${88 + rnd() * 34},${22 + rnd() * 22}%,${15 + rnd() * 20}%)`; g.lineWidth = 1.7;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl); g.stroke();
      }
      if (dep > 1) for (let i = 1; i < 7; i++) { const t = i / 7, l = len * .48 * (1.1 - t); twig(x + (ex - x) * t, y + (ey - y) * t, a + .75, l, dep - 1); twig(x + (ex - x) * t, y + (ey - y) * t, a - .75, l, dep - 1); }
    };
    twig(128, 250, -Math.PI / 2, 226, 3);
  });
}
function branchGeometry(h, bare) {
  const pos = [], uv = [], nor = [], idx = []; const m = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = V(0, 0, 0);
  const layers = bare ? 9 : 15;
  for (let l = 0; l < layers; l++) {
    const t = l / layers, y = h * (bare ? .42 : .24) + t * h * (bare ? .56 : .77), len = (1 - t) * h * .27 + .7, n = l > layers - 3 ? 4 : bare ? 4 : 6;
    for (let i = 0; i < n; i++) {
      const L = len * (.75 + rnd() * .5);
      e.set(-.32 + t * .75 + (rnd() - .5) * .25, i / n * 6.283 + l * 1.1 + rnd() * .5, (rnd() - .5) * .7); m.makeRotationFromEuler(e);
      const b = pos.length / 3, w = L * .5;
      for (const [x, yy, z, u, q] of [[-w, 0, 0, 0, 0], [w, 0, 0, 1, 0], [w, -.1 * L, -L, 1, 1], [-w, -.1 * L, -L, 0, 1]]) {
        v.set(x, yy, z).applyMatrix4(m); pos.push(v.x, v.y + y, v.z); uv.push(u, q);
        v.set(v.x * .5, .8, v.z * .5).normalize(); nor.push(v.x, v.y, v.z);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
/** The hollow log mesh: inner and outer skins, joined wherever there is a hole. */
function logGeometry(which) {
  const NA = 96, NZ = 132, pos = [], uv = [], idx = [], keep = [];
  const wob = (a, z) => .16 * Math.sin(a * 5 + z * .3) + .1 * Math.sin(a * 13 - z * .8) + .07 * Math.sin(z * 2.1 + a * 3);
  const pt = (i, j, r) => { const a = i / NA * 6.28318, z = -LOG.half + j / NZ * 2 * LOG.half, R = r + (r > LOG.ri ? wob(a, z) : wob(a, z) * .7 - .1); return [Math.sin(a) * R, LOG.cy + Math.cos(a) * R, z]; };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NA; i++) { const [x, y, z] = pt(i + .5, j + .5, 6.45); keep[j * NA + i] = !logHole(x, y, z); }
  const K = (i, j) => j >= 0 && j < NZ && keep[j * NA + (i + NA) % NA];
  const quad = (a, b, c, d, ua) => { const n = pos.length / 3; pos.push(...a, ...b, ...c, ...d); uv.push(...ua); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  if (which !== 'rim') { // shared vertices so shading is smooth
    const r = which === 'in' ? LOG.ri : LOG.ro;
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NA; i++) { pos.push(...pt(i, j, r)); uv.push(i / NA * 10, j / NZ * 11); }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NA; i++) if (K(i, j)) {
      const a = j * (NA + 1) + i, b = a + 1, c = b + NA + 1, d = a + NA + 1;
      which === 'in' ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c);
    }
  } else for (let j = 0; j < NZ; j++) for (let i = 0; i < NA; i++) if (K(i, j)) {
    const e = (i0, j0, i1, j1) => quad(pt(i0, j0, LOG.ri), pt(i1, j1, LOG.ri), pt(i1, j1, LOG.ro), pt(i0, j0, LOG.ro), [0, 0, .3, 0, .3, .5, 0, .5]);
    if (!K(i - 1, j)) e(i, j, i, j + 1); if (!K(i + 1, j)) e(i + 1, j + 1, i + 1, j);
    if (!K(i, j - 1)) e(i + 1, j, i, j); if (!K(i, j + 1)) e(i, j + 1, i + 1, j + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export async function buildWorld(scene, low, onProgress = () => {}) {
  const TL = new THREE.TextureLoader(), A = new URL('../assets/', import.meta.url).href;
  const tex = async (id, rx, ry, color, o = {}) => {
    const [map, normalMap] = await Promise.all([TL.loadAsync(`${A}tex/${id}_diff.jpg`), low ? null : TL.loadAsync(`${A}tex/${id}_nor.jpg`)]);
    for (const t of [map, normalMap]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; }
    map.colorSpace = THREE.SRGBColorSpace; onProgress();
    return material({ map, normalMap, color, roughness: .95, ...o });
  };
  const [ground, barkOut, barkIn, plank, sack, rock] = await Promise.all([
    tex('forest_leaves_02', 44, 44, 0xffffff, { vertexColors: true }), tex('pine_bark', 1, 1, 0xd8b48c), tex('bark_brown_02', .7, .5, 0xffb070, { side: THREE.DoubleSide }),
    tex('weathered_planks', 1, 1, 0xc9b193), tex('hessian_230', 1, 1, 0xc7b48a), tex('mossy_rock', 2, 2, 0xffffff)]);
  plank.color.setRGB(1.55, 1.42, 1.25); sack.color.setRGB(2.5, 2.25, 1.75);
  if (low) barkIn.color.setRGB(.62, .33, .17);
  const shadow = (m, c = true, r = true) => { m.castShadow = c; m.receiveShadow = r; scene.add(m); return m; };

  // sky + light
  scene.fog = new THREE.FogExp2(0xc9b497, .0125);
  const sun = V(-38, 46, 30);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { s: { value: sun.clone().normalize() } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 s;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(vec3(.60,.46,.32),vec3(.20,.31,.42),pow(y,.55));
      vec2 q=v.xz/(y+.12)*1.6;float f=n(q)*.5+n(q*2.1)*.3+n(q*4.3)*.2;c=mix(c,vec3(.72,.60,.47),smoothstep(.45,.8,f)*smoothstep(.02,.3,y)*.75);
      float k=max(dot(v,s),0.);c+=vec3(1.,.72,.4)*(pow(k,6.)*.22+pow(k,300.)*2.);gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xdbe2ec, 0x7a6147, 1.75));
  const dl = new THREE.DirectionalLight(0xffd6a0, 3.4); dl.position.copy(sun); scene.add(dl, dl.target);
  if (!low) { dl.castShadow = true; dl.shadow.mapSize.set(2048, 2048); const s = dl.shadow.camera; s.left = s.bottom = -34; s.right = s.top = 34; s.far = 170; dl.shadow.bias = -.0006; dl.shadow.normalBias = .05; }

  // ground
  const gg = new THREE.PlaneGeometry(200, 240, low ? 160 : 260, low ? 190 : 320); gg.rotateX(-Math.PI / 2);
  const gp = gg.attributes.position, col = new Float32Array(gp.count * 3);
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i), t = trench(x, z); gp.setY(i, height(x, z));
    const c = (.92 + .2 * n2(x * 2, z * 2)) * (1 - t * .5) * (low && Math.abs(x) < 6 && Math.abs(z) < 23 ? .55 : 1); col[i * 3] = c * 1.05; col[i * 3 + 1] = c * (1 - t * .12); col[i * 3 + 2] = c * (.9 - t * .2);
  }
  gg.setAttribute('color', new THREE.BufferAttribute(col, 3)); gg.computeVertexNormals(); shadow(new THREE.Mesh(gg, ground), false);

  // the log
  for (const [w, m] of [['out', barkOut], ['in', barkIn], ['rim', barkIn]]) shadow(new THREE.Mesh(logGeometry(w), m));
  for (const s of [1, -1]) { // walls you bump into; bullets use the real curved shape
    const d = DOORS.find(q => q.side === s).z, a = s > 0 ? 5.3 : -6.8, b = s > 0 ? 6.8 : -5.3;
    addBox(a, b, -1, 6.5, -23.4, d - 2.1, { soft: 1 }); addBox(a, b, -1, 6.5, d + 2.1, 23.4, { soft: 1 });
  }

  // wooden boxes: one geometry per plank so the grain keeps its scale
  const plankBox = (x0, x1, y0, y1, z0, z1, solid = true) => {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) u.setXY(f * 4 + i, u.getX(f * 4 + i) * dims[f][0] * .5, u.getY(f * 4 + i) * dims[f][1] * .5);
    const m = shadow(new THREE.Mesh(g, plank)); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); if (solid) addBox(x0, x1, y0, y1, z0, z1); return m;
  };
  // ramps + bridge onto the top, and a gallery inside; mirrored for fairness
  for (const s of [1, -1]) {
    const X = (a, b) => s > 0 ? [a, b] : [-b, -a], [rx0, rx1] = X(7.15, 9.1);
    const rise = (x, z) => Math.min(9.05, Math.max(0, (23 - z * s) / 16 * 9.05));
    const [rz0, rz1] = s > 0 ? [7, 23] : [-23, -7]; addPlat(rx0, rx1, rz0, rz1, rise, .16);
    const L = Math.hypot(16, 9.05), n = 30;
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, b = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.95 + rnd() * .15, .08, L / n * .92), plank)); b.position.set((rx0 + rx1) / 2, t * 9.05 - .04, s * (23 - t * 16)); b.rotation.x = s * Math.atan2(9.05, 16); }
    const [bx0, bx1] = X(2.6, 9.1), [bz0, bz1] = s > 0 ? [3.2, 7.02] : [-7.02, -3.2];
    addPlat(bx0, bx1, bz0, bz1, () => 9.62, .16); for (let i = 0; i < 8; i++) plankBox(bx0, bx1, 9.5, 9.62, Math.min(bz0, bz1) + i * .477, Math.min(bz0, bz1) + i * .477 + .44, false);
    addPlat(rx0, rx1, s > 0 ? 6.9 : -8, s > 0 ? 8 : -6.9, () => 9.3, .1);
    for (const z of [4, 9, 14]) for (const x of [7.3, 8.95]) { const h = z < 7 ? 9.5 : rise(0, z * s); plankBox(...X(x - .09, x + .09), -.5, h - .1, z * s - .09, z * s + .09, false); cyls.push({ x: x * s, z: z * s, r: .1, y1: h - .3 }); }
    plankBox(...X(8.95, 9.08), 10.4, 10.55, bz0, bz1, false); for (const z of [bz0 + .1, (bz0 + bz1) / 2, bz1 - .1]) plankBox(...X(8.95, 9.08), 9.6, 10.45, z - .06, z + .06, false);
    // inner gallery opposite the door
    const [gx0, gx1] = X(-5.6, -3.2), gz = s > 0 ? [-20, -8] : [8, 20];
    addPlat(gx0, gx1, gz[0], gz[1], () => 3.4, .16); for (let i = 0; i < 24; i++) plankBox(gx0, gx1, 3.3, 3.4, gz[0] + i * .5, gz[0] + i * .5 + .46, false);
    const gr = s > 0 ? [-8, -2] : [2, 8]; addPlat(gx0, gx1, gr[0], gr[1], (x, z) => 3.4 * (1 - (s > 0 ? z + 8 : 8 - z) / 6), .14);
    for (let i = 0; i < 13; i++) { const t = (i + .5) / 13, b = shadow(new THREE.Mesh(new THREE.BoxGeometry(2.35, .08, .48), plank)); b.position.set((gx0 + gx1) / 2, 3.4 * (1 - t) - .04, s > 0 ? -8 + t * 6 : 8 - t * 6); b.rotation.x = (s > 0 ? 1 : -1) * Math.atan2(3.4, 6); }
    for (const z of [gz[0] + .2, (gz[0] + gz[1]) / 2, gz[1] - .2]) { plankBox(...X(-3.35, -3.2), -.3, 4.3, z - .08, z + .08, false); cyls.push({ x: -3.27 * s, z, r: .1, y1: 4.3 }); }
    plankBox(...X(-3.33, -3.24), 4.2, 4.32, gz[0], gz[1], false);
  }

  // team bunkers with the gear rack
  const teamCol = [0x3f6f8f, 0xb8562e];
  for (const s of [1, -1]) {
    const Z = (a, b) => s > 0 ? [a, b] : [-b, -a];
    plankBox(-7, 7, 0, 3.5, ...Z(66, 66.3)); plankBox(-7.3, -7, 0, 3.5, ...Z(55, 66.3)); plankBox(7, 7.3, 0, 3.5, ...Z(55, 66.3));
    plankBox(-7, -3, 0, 1.15, ...Z(54.7, 55)); plankBox(3, 7, 0, 1.15, ...Z(54.7, 55)); addPlat(-7.8, 7.8, ...Z(54.2, 66.8), () => 3.72, .25);
    plankBox(-7.8, 7.8, 3.5, 3.72, ...Z(54.2, 66.8), false); for (const x of [-7.1, -3, 3, 7.1]) plankBox(x - .14, x + .14, 0, 3.5, ...Z(54.7, 55));
    plankBox(-2.6, 2.6, .82, .92, ...Z(63.9, 64.9)); for (const x of [-2.4, 2.4]) plankBox(x - .08, x + .08, 0, .85, ...Z(64, 64.8), false); plankBox(-2.6, 2.6, 1.5, 2.6, ...Z(65.75, 65.95), false);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7, 12, 6), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, map: canvasTex(256, 168, (g, w, h) => {
      g.fillStyle = '#' + teamCol[s > 0 ? 0 : 1].toString(16).padStart(6, '0'); g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#efe3c6'; g.lineWidth = 13; g.lineCap = 'round';
      if (s > 0) { g.fillRect(78, 56, 100, 62); for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(91 + i * 25, 54, 12, 0, 7); g.fill(); } g.fillRect(98, 116, 60, 24); } // knuckles
      else { g.beginPath(); for (let a = 0; a < 13; a += .2) { const r = 6 + a * 4.2; g.lineTo(128 + Math.cos(a) * r, 84 + Math.sin(a) * r); } g.stroke(); } // curled tail
    }) })); const fp = flag.geometry.attributes.position; for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * 3.4) * .09);
    flag.position.set(9.9, 5.6, s * 55); shadow(flag); plankBox(8.5, 8.62, 0, 6.6, ...Z(54.94, 55.06), false);
  }

  // sandbags
  const bags = [], wall = (x0, x1, z, rows, alongZ) => {
    for (let r = 0; r < rows; r++) for (let x = x0 + (r % 2) * .3; x < x1 - .2; x += .62) { const px = alongZ ? z : x + .3, pz = alongZ ? x + .3 : z; bags.push([px + (rnd() - .5) * .06, height(px, pz) + .13 + r * .225, pz + (rnd() - .5) * .06, (alongZ ? 1.57 : 0) + (rnd() - .5) * .16]); }
    for (let x = x0; x < x1; x += 1.24) { const e = Math.min(x1, x + 1.24), c = alongZ ? height(z, (x + e) / 2) : height((x + e) / 2, z), top = c + rows * .225 + .02; alongZ ? addBox(z - .2, z + .2, c - .5, top, x, e) : addBox(x, e, c - .5, top, z - .2, z + .2); }
  };
  for (const s of [1, -1]) {
    for (const [a, b] of [[-30, -25.6], [-18, -11], [-7, -3], [3, 7], [11, 18], [25.6, 30]]) { const q = s > 0 ? [a, b] : [-b, -a]; wall(q[0], q[1], s * 30.6, 3); }
    for (const [a, b, z, r] of [[-13, -9, 46, 5], [6, 10, 45, 5], [27, 31, 14, 5], [-36, -32, 16, 5], [36, 40, 3, 5], [-29, -26, 1, 5], [-2.4, .6, 21, 4], [-1, 2, 8, 4]]) { const q = s > 0 ? [a, b] : [-b, -a]; wall(q[0], q[1], s * z, r); }
    wall(s > 0 ? 12 : -22, s > 0 ? 16 : -18, s * 13, 5, true);
  }
  const bagG = new THREE.SphereGeometry(1, low ? 8 : 12, low ? 5 : 8), bp = bagG.attributes.position;
  for (let i = 0; i < bp.count; i++) { const f = (v, e) => Math.sign(v) * Math.abs(v) ** e; bp.setXYZ(i, f(bp.getX(i), .55) * .32, f(bp.getY(i), .7) * .135, f(bp.getZ(i), .6) * .19); } bagG.computeVertexNormals();
  const O = new THREE.Object3D(), inst = (g, m, list, set, cast = true) => { const I = new THREE.InstancedMesh(g, m, list.length); list.forEach((e, i) => { O.position.set(0, 0, 0); O.rotation.set(0, 0, 0); O.scale.setScalar(1); set(e, i, I); O.updateMatrix(); I.setMatrixAt(i, O.matrix); }); I.computeBoundingSphere(); return shadow(I, cast); };
  inst(bagG, sack, bags, (b, i, I) => { O.position.set(b[0], b[1], b[2]); O.rotation.y = b[3]; I.setColorAt(i, new THREE.Color().setHSL(.1, .2, .5 + rnd() * .22)); });

  // rocks
  const rocks = []; for (let i = 0; i < 26; i++) { const x = (rnd() * 2 - 1) * 42, z = (rnd() * 2 - 1) * 50; if (Math.abs(x) < 13 || trench(x, z) > 0 || Math.abs(Math.abs(x) - 31) < 3) continue; rocks.push([x, z, .7 + rnd() * 1.1]); }
  const rg = new THREE.IcosahedronGeometry(1, low ? 3 : 4), rp = rg.attributes.position; for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), k = 1 + .16 * Math.sin(x * 4 + y * 2) + .12 * Math.cos(z * 5 - x * 3) + .05 * Math.sin(y * 13 + z * 9); rp.setXYZ(i, x * k, y * k * .8, z * k); } rg.computeVertexNormals();
  inst(rg, rock, rocks, r => { const y = height(r[0], r[1]); O.position.set(r[0], y + r[2] * .25, r[1]); O.rotation.y = rnd() * 6; O.scale.setScalar(r[2]); cyls.push({ x: r[0], z: r[1], r: r[2] * .95, y1: y + r[2] * 1.02 }); });

  // forest
  const trees = [[], []];
  for (let i = 0; i < 2600 && trees[0].length + trees[1].length < (low ? 150 : 250); i++) {
    const x = (rnd() * 2 - 1) * 74, z = (rnd() * 2 - 1) * 96, out = Math.abs(x) > BOUND.x || Math.abs(z) > BOUND.z;
    if (!out && (Math.abs(x) < 13 || rnd() > .16 || trench(x, z) > 0 || Math.abs(Math.abs(x) - 31) < 2.6 || Math.abs(Math.abs(z) - 42) < 4)) continue;
    if (trees.flat().some(t => Math.hypot(t[0] - x, t[1] - z) < (out ? 3.6 : 5))) continue;
    trees[rnd() < .3 ? 1 : 0].push([x, z, .75 + rnd() * .75, rnd() * 6.28]);
  }
  const needles = material({ map: needleTexture(), alphaTest: .42, side: THREE.DoubleSide, roughness: 1 });
  const lit = m => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); }; return m; }; lit(needles); // leaves are lit the same from both sides
  const trunkM = barkOut.clone(); trunkM.color.set(0xa08a74); trunkM.map = barkOut.map.clone(); trunkM.map.repeat.set(1.5, 7); if (trunkM.normalMap) { trunkM.normalMap = barkOut.normalMap.clone(); trunkM.normalMap.repeat.set(1.5, 7); }
  trees.forEach((list, k) => {
    const h = k ? 13 : 14.5, tg = new THREE.CylinderGeometry(.05, .36, h, 9, 8), p = tg.attributes.position; tg.translate(0, h / 2, 0);
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 1.6) { const f = 1 + (1.6 - y) * .4; p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); } } tg.computeVertexNormals();
    const set = t => { O.position.set(t[0], height(t[0], t[1]) - .25, t[1]); O.rotation.y = t[3]; O.scale.setScalar(t[2]); };
    inst(tg, trunkM, list, t => { set(t); if (Math.abs(t[0]) < 50 && Math.abs(t[1]) < 78) cyls.push({ x: t[0], z: t[1], r: .36 * t[2], y1: 30 }); }); inst(branchGeometry(h, k), needles, list, set);
  });
  const fernG = new THREE.BufferGeometry(); { const P = [], U = [], N = [], I = []; for (let i = 0; i < 6; i++) { const a = i * 1.047, c = Math.cos(a), s = Math.sin(a), b = i * 4; for (const [w, r, y, u, v] of [[-.22, .04, 0, 0, 0], [.22, .04, 0, 1, 0], [.22, .62, .42, 1, 1], [-.22, .62, .42, 0, 1]]) { P.push(c * r - s * w, y, s * r + c * w); U.push(u, v); N.push(0, 1, 0); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); } fernG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fernG.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); fernG.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); fernG.setIndex(I); }
  const ferns = []; for (let i = 0; i < (low ? 250 : 900); i++) { const x = (rnd() * 2 - 1) * 50, z = (rnd() * 2 - 1) * 78; if (Math.abs(x) < 10 && (Math.abs(z) < 26 || Math.abs(z) > 52) || trench(x, z) > .01) continue; ferns.push([x, z, .6 + rnd() * 1.1]); }
  const fernM = needles.clone(); lit(fernM); fernM.color.setRGB(1.5, 1.7, 1.0); inst(fernG, fernM, ferns, f => { O.position.set(f[0], height(f[0], f[1]) - .03, f[1]); O.rotation.y = rnd() * 6; O.scale.setScalar(f[2]); }, false);

  // lanterns inside the log and bunkers
  const lampM = new THREE.MeshBasicMaterial({ color: 0xffd08a }), wireM = new THREE.MeshStandardMaterial({ color: 0x2a2622 });
  for (const [x, y, z, on] of [[0, 6.2, -12, 1], [0, 6.2, 12, 1], [0, 2.9, 62, 1], [0, 2.9, -62, 1]]) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(.11, 12, 8), lampM); b.position.set(x, y, z); scene.add(b);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, 3), wireM); w.position.set(x, y + 1.6, z); if (Math.abs(z) < 30) scene.add(w);
    if (on && !low) { const p = new THREE.PointLight(Math.abs(z) > 30 ? 0xffd2a0 : 0xffa04a, Math.abs(z) > 30 ? 42 : 55, 22, 1.6); p.position.set(x, y - .2, z); scene.add(p); }
  }
  let near = null; const lamps = [[0, 6, -12], [0, 6, 12], [0, 2.7, 62], [0, 2.7, -62]].map(l => V(...l)); if (low) { near = new THREE.PointLight(0xffb468, 50, 22, 1.7); scene.add(near); } // one lamp light, always the closest
  // light shafts through the holes in the roof
  const shaftM = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, map: canvasTex(64, 128, (g, w, h) => { const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, 'rgba(255,255,255,.34)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = a; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-in'; const b = g.createLinearGradient(0, 0, w, 0); b.addColorStop(0, 'transparent'); b.addColorStop(.5, '#fff'); b.addColorStop(1, 'transparent'); g.fillStyle = b; g.fillRect(0, 0, w, h); }) });
  for (const [x, z, r] of [[.5, 0, 2.1], [-1.5, -17, 1.3], [1.5, 17, 1.3]]) for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, 10.5), shaftM); m.position.set(x + 2.6, 5, z - 2); m.quaternion.setFromUnitVectors(V(0, 1, 0), sun.clone().normalize()); m.rotateY(i * 1.047); scene.add(m); }

  // scanned props
  const G = new GLTFLoader(), props = [
    ['old_military_crate', 1.5, [[-5.4, 0, 57, .2], [5.6, 0, 58, 1.4], [3.9, 0, 15, .4], [-3.8, 0, 1.6, 1.2], [-20, 0, 44, .6], [24, 0, 38, 0], [35, 0, 22, .9], [-14, 0, 24, .3]]],
    ['ammo_box', 1.5, [[2.1, .92, 64.4, .3], [-2.2, .92, 64.5, 1.2], [5.4, 0, 60.5, .4], [-4.2, 0, 14, .5]]],
    ['barrel_03', 1, [[6.2, 0, 63, 0], [-6.2, 0, 64, 1], [-6.3, 0, 63.1, 2], [12, 0, 18, 1], [-24, 0, 24, 0], [38, 0, 30, 0]]]];
  await Promise.all(props.map(async ([id, sc, at]) => {
    const { scene: src } = await G.loadAsync(`${A}models/${id}/${low ? 'low.glb' : id + '.gltf'}`); src.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (low) o.material = new THREE.MeshLambertMaterial({ map: o.material.map }); } });
    const b = new THREE.Box3().setFromObject(src), sz = b.getSize(V(0, 0, 0)).multiplyScalar(sc), ce = b.getCenter(V(0, 0, 0)).multiplyScalar(sc);
    for (const s of [1, -1]) for (const [x, y, z, r] of at) {
      const m = src.clone(), py = y || height(x * s, z * s); m.scale.setScalar(sc); m.rotation.y = r; m.position.set(x * s, py - b.min.y * sc, z * s); scene.add(m);
      if (!y) { const q = Math.max(Math.abs(Math.cos(r)) * sz.x + Math.abs(Math.sin(r)) * sz.z, .3) / 2, w = Math.max(Math.abs(Math.sin(r)) * sz.x + Math.abs(Math.cos(r)) * sz.z, .3) / 2, cx = x * s + ce.x * Math.cos(r) + ce.z * Math.sin(r), cz = z * s - ce.x * Math.sin(r) + ce.z * Math.cos(r); addBox(cx - q, cx + q, py - .2, py + sz.y, cz - w, cz + w); }
    } onProgress();
  }));
  mergeStatic(scene);
  return { followSun(p) { if (near) near.position.copy(lamps.reduce((a, b) => a.distanceToSquared(p) < b.distanceToSquared(p) ? a : b)); dl.target.position.set(Math.round(p.x), 0, Math.round(p.z)); dl.position.copy(dl.target.position).add(sun); sky.position.set(p.x, 0, p.z); }, canvasTex };
}
