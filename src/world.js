// The battlefield: an original low-poly forest made for climbing, with a lodge for each team and tree platforms joined by bridges.
// Everything solid is a simple shape with a known distance to it, so hands, bodies and bullets all agree on where surfaces are.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { material, mergeStatic } from './quality.js';

export const BOUND = { x: 38, z: 53 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
let seed = 11;
export const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------- ground ----------
export function height(x, z) {
  const ax = Math.abs(x), az = Math.abs(z), k = (ax < 20 ? smooth(33, 38, az) * (1 - smooth(9, 20, ax)) : 0); // level ground at the lodges
  const s = z < 0 ? -1 : 1, X = x * s, Z = az; // the same hills for both teams
  const hills = Math.sin(X * .19 + 1.3) * Math.cos(Z * .16) * .55 + .28 * Math.sin(X * .41 + Z * .33);
  return hills * (1 - k) * smooth(0, 5, Z + 2) + (smooth(BOUND.x - 1, BOUND.x + 17, ax) + smooth(BOUND.z - 1, BOUND.z + 17, az)) * 12;
}

// ---------- solid shapes ----------
const CELL = 4, REACH = 1.2, NONE = [], grid = new Map(), key = (x, z) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
function put(s, x0, x1, z0, z1) { for (let i = Math.floor((x0 - REACH) / CELL); i <= Math.floor((x1 + REACH) / CELL); i++) for (let j = Math.floor((z0 - REACH) / CELL); j <= Math.floor((z1 + REACH) / CELL); j++) { const k = (i + 512) * 1024 + j + 512; grid.has(k) ? grid.get(k).push(s) : grid.set(k, [s]); } }
/** A rounded beam from a to b whose thickness can change along it: trunks, branches, logs, rocks. */
function addBeam(a, b, ra, rb = ra) { const d = b.clone().sub(a), r = Math.max(ra, rb); put({ a, d, l: d.lengthSq() || 1, ra, rb }, Math.min(a.x, b.x) - r, Math.max(a.x, b.x) + r, Math.min(a.z, b.z) - r, Math.max(a.z, b.z) + r); }
function addBlock(c, h, q) { const m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q || new THREE.Quaternion())), e = m.elements, w = i => Math.abs(e[i]) * h.x + Math.abs(e[i + 3]) * h.y + Math.abs(e[i + 6]) * h.z; put({ c, h, e: q ? e : null }, c.x - w(0), c.x + w(0), c.z - w(2), c.z + w(2)); }
const addBox = (x0, x1, y0, y1, z0, z1) => addBlock(V((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), V((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2));
/** How far a point is from the nearest surface (negative inside). Never reports more than REACH. */
export function distAt(x, y, z) {
  let d = y > 30 ? REACH : Math.min(REACH, (y - height(x, z)) * .82);
  for (const s of grid.get(key(x, z)) || NONE) {
    let t;
    if (s.c) {
      let X = x - s.c.x, Y = y - s.c.y, Z = z - s.c.z; const e = s.e; if (e) { const u = X, v = Y, w = Z; X = e[0] * u + e[1] * v + e[2] * w; Y = e[3] * u + e[4] * v + e[5] * w; Z = e[6] * u + e[7] * v + e[8] * w; }
      X = Math.abs(X) - s.h.x; Y = Math.abs(Y) - s.h.y; Z = Math.abs(Z) - s.h.z; t = Math.min(Math.max(X, Y, Z), 0); X = Math.max(X, 0); Y = Math.max(Y, 0); Z = Math.max(Z, 0); t += Math.sqrt(X * X + Y * Y + Z * Z);
    } else { const X = x - s.a.x, Y = y - s.a.y, Z = z - s.a.z, k = clamp((X * s.d.x + Y * s.d.y + Z * s.d.z) / s.l, 0, 1), u = X - s.d.x * k, v = Y - s.d.y * k, w = Z - s.d.z * k; t = Math.sqrt(u * u + v * v + w * w) - s.ra - (s.rb - s.ra) * k; }
    if (t < d) d = t;
  } return d;
}
export const dist = p => distAt(p.x, p.y, p.z);
export function normalAt(p, out = V(0, 0, 0)) { const e = .006, { x, y, z } = p, a = distAt(x + e, y - e, z - e), b = distAt(x - e, y - e, z + e), c = distAt(x - e, y + e, z - e), d = distAt(x + e, y + e, z + e); out.set(a - b - c + d, -a - b + c + d, -a + b - c + d); return out.lengthSq() < 1e-12 ? out.set(0, 1, 0) : out.normalize(); }
/** First thing hit in the world along a ray: distance (max if nothing). */
export function rayWorld(o, d, max = 130) { let t = 0; for (let i = 0; i < 600 && t < max; i++) { const k = distAt(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t); if (k < .006) return Math.max(0, t + Math.min(0, k)); t += Math.max(k, .01); } return Math.min(t, max); }
/** Height of whatever you would land on below this point. */
export function floorAt(x, z, y) { let a = y + .3; const g = height(x, z); for (let i = 0; i < 200 && a > g; i++) { const k = distAt(x, a, z); if (k < .008) return a - k; a -= Math.max(k, .01); } return g; }

// ---------- gameplay places ----------
// The room you load into: go through a doorway to pick a side. It floats far above the forest.
export const LOBBY = { y: 120, start: V(0, 120, 2.9), door: -5.3, dolls: [V(-3.2, 120, -7.1), V(3.2, 120, -7.1)] };
export const BASE = 39, RACK_Z = 48.4;
export const RACK = [V(0, 0, RACK_Z), V(0, 0, -RACK_Z)];
export const spawnPoint = team => { const s = team ? -1 : 1; return V((Math.random() - .5) * 8, .1, s * (42 + Math.random() * 3)); };
// Tree platforms: x, z, height of the top, half size, trunk thickness. The second half mirrors the first.
const TOWERS = [[0, 0, 5, 4, 1.25], [17, 14, 4, 2.6, .62], [-17, 14, 6.2, 2.6, .62], [-17, -14, 4, 2.6, .62], [17, -14, 6.2, 2.6, .62]];
const SPANS = [[V(3.7, 5, 3.1), V(14.7, 4, 12.2)], [V(-3.7, 5, 3.1), V(-14.7, 6.2, 12.2)], [V(-3.7, 5, -3.1), V(-14.7, 4, -12.2)], [V(3.7, 5, -3.1), V(14.7, 6.2, -12.2)]];
// Bot routes for team 0 (+z to -z). Team 1 uses them turned around. Third value: a height to climb to there.
export const ROUTES = [
  [[0, 36], [2, 28], [-2, 20], [5.6, 9], [6.5, 1], [5.6, -9], [-2, -18], [1, -27], [0, -37]],
  [[-8, 36], [-22, 29], [-26, 18], [-27, 3], [-25, -12], [-17, -25], [-6, -36]],
  [[8, 36], [22, 29], [27, 18], [26, 3], [25, -12], [17, -25], [6, -36]],
  [[3, 36], [12, 27], [17, 18.5], [17, 17.2, 4], [18.6, 13.4, 0, 4], [14.7, 12.2, 0, 4], [3.6, 3, 0, 5], [2.9, 0, 0, 5], [3.6, -3, 0, 5], [14.7, -12.2, 0, 6.2], [18.8, -15, 0, 6.2], [18, -21], [6, -36]],
  [[0, 36], [-1, 22], [0, 6.4], [0, 4.75, 5], [-2.8, 1.8, 0, 5], [-3.6, -3, 0, 5], [-14.7, -12.2, 0, 4], [-18.6, -15, 0, 4], [-18, -21], [-6, -36]],
];
export const routePoint = (r, i, team) => { const w = ROUTES[r][i], s = team ? -1 : 1; return { x: w[0] * s, z: w[1] * s, climb: w[2] || 0, y: w[3] || 0 }; };
const nearRoute = (x, z) => { let m = 99; for (const r of ROUTES) for (let i = 1; i < r.length; i++) for (const s of [1, -1]) { const [ax, az] = r[i - 1], [bx, bz] = r[i], dx = bx - ax, dz = bz - az, k = clamp(((x * s - ax) * dx + (z * s - az) * dz) / (dx * dx + dz * dz), 0, 1); m = Math.min(m, Math.hypot(x * s - ax - dx * k, z * s - az - dz * k)); } return m; };

// ---------- building it ----------
const canvasTex = (w, h, draw, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
function buildLobby(plankBox, scene, low) {
  const y = LOBBY.y, H = y + 3.6, wall = (a, b, c, d, e = y, f = H) => plankBox(a, b, e, f, c, d);
  wall(-6.2, 6.2, -9, 5.4, y - .2, y); wall(-6.2, 6.2, -9, 5.4, H, H + .15);
  wall(-6.2, -6, -5, 5.2); wall(6, 6.2, -5, 5.2); wall(-6.2, 6.2, 5.2, 5.4);
  wall(-6.2, -4.6, -5.2, -5); wall(-1.8, 1.8, -5.2, -5); wall(4.6, 6.2, -5.2, -5); // front wall with two doorways
  for (const s of [1, -1]) {
    const X = (a, b) => s > 0 ? [a, b] : [-b, -a]; wall(...X(1.8, 4.6), -5.2, -5, y + 2.6); wall(...X(1.7, 1.8), -8.6, -5.2); wall(...X(4.6, 4.7), -8.6, -5.2); wall(...X(1.7, 4.7), -8.8, -8.6);
    const glow = new THREE.MeshBasicMaterial({ color: s > 0 ? 0xff9a62 : 0x7fc3ea });
    for (const [w, h, px, py] of [[.07, 2.6, 1.84, 1.3], [.07, 2.6, 4.56, 1.3], [2.8, .07, 3.2, 2.57]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, .26), glow); m.position.set(px * s, y + py, -5.1); scene.add(m); }
    if (!low) { const p = new THREE.PointLight(s > 0 ? 0xffa970 : 0x8fcdf0, 16, 7, 1.6); p.position.set(3.2 * s, y + 3, -6.2); scene.add(p); }
  }
  for (const z of [-3, 0, 3]) plankBox(-6, 6, H - .22, H, z - .1, z + .1, false); // roof beams
  for (const s of [1, -1]) plankBox(s > 0 ? 5.3 : -5.9, s > 0 ? 5.9 : -5.3, y + .42, y + .5, -2.5, 3.5, false); // benches
}

export async function buildWorld(scene, low) {
  const TL = new THREE.TextureLoader(), A = new URL('../assets/', import.meta.url).href;
  const tex = async (id, rx, ry, o = {}) => {
    const [map, normalMap] = await Promise.all([TL.loadAsync(`${A}tex/${id}_diff.jpg`), low ? null : TL.loadAsync(`${A}tex/${id}_nor.jpg`)]);
    for (const t of [map, normalMap]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; }
    map.colorSpace = THREE.SRGBColorSpace; return material({ map, normalMap, roughness: .95, ...o });
  };
  const [ground, bark, plank, rock] = await Promise.all([tex('forest_leaves_02', 44, 44, { vertexColors: true }), tex('pine_bark', 1, 1), tex('weathered_planks', 1, 1), tex('mossy_rock', 1.5, 1.5)]);
  plank.color.setRGB(1.6, 1.42, 1.18); bark.color.setRGB(1.35, 1.12, .92); rock.color.setRGB(1.15, 1.2, 1.15);
  const shadow = (m, c = true, r = true) => { m.castShadow = c; m.receiveShadow = r; scene.add(m); return m; };

  // sky and light
  scene.fog = new THREE.FogExp2(0xbfd0c4, .0115); const sun = V(-34, 50, 24);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { s: { value: sun.clone().normalize() } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 s;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(vec3(.52,.63,.56),vec3(.16,.38,.62),pow(y,.5));
      vec2 q=v.xz/(y+.15)*1.3;float f=n(q)*.6+n(q*2.3)*.4;c=mix(c,vec3(.93,.92,.86),smoothstep(.52,.72,f)*smoothstep(.04,.3,y)*.8);
      float k=max(dot(v,s),0.);c+=vec3(1.,.85,.6)*(pow(k,8.)*.15+pow(k,400.)*2.);gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
  scene.add(sky); scene.add(new THREE.HemisphereLight(0xe4f1f5, 0x6d6a45, 2.1));
  const dl = new THREE.DirectionalLight(0xffe2b4, 3); dl.position.copy(sun); scene.add(dl, dl.target);
  if (!low) { dl.castShadow = true; dl.shadow.mapSize.set(2048, 2048); const s = dl.shadow.camera; s.left = s.bottom = -34; s.right = s.top = 34; s.far = 170; dl.shadow.bias = -.0006; dl.shadow.normalBias = .05; }

  // wood that is cut into planks: one geometry each so the grain keeps its size
  const board = (c, h, q) => {
    const w = h.x * 2, t = h.y * 2, d = h.z * 2, g = new THREE.BoxGeometry(w, t, d), u = g.attributes.uv, dims = [[d, t], [d, t], [w, d], [w, d], [w, t], [w, t]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) u.setXY(f * 4 + i, u.getX(f * 4 + i) * dims[f][0] * .5, u.getY(f * 4 + i) * dims[f][1] * .5);
    const m = shadow(new THREE.Mesh(g, plank)); m.position.copy(c); if (q) m.quaternion.copy(q); return m;
  };
  const plankBox = (x0, x1, y0, y1, z0, z1, solid = true) => { if (solid) addBox(x0, x1, y0, y1, z0, z1); return board(V((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), V((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)); };
  const beamMesh = (a, b, ra, rb, m = bark, sides = 9) => {
    const L = a.distanceTo(b), g = new THREE.CylinderGeometry(rb * 1.02, ra * 1.02, L, sides, Math.max(1, Math.round(L / 3))), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * Math.max(1, Math.round(ra * 4)), u.getY(i) * L * .45);
    const o = shadow(new THREE.Mesh(g, m)); o.position.copy(a).add(b).multiplyScalar(.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); return o;
  };
  const beam = (a, b, ra, rb = ra, m, sides) => { addBeam(a, b, ra, rb); return beamMesh(a, b, ra, rb, m, sides); };

  // trees: thick trunks and branches you can hold, leaves you can pass through
  const leaves = [], AUTUMN = [0x5f8a3c, 0x78a043, 0x4c7a3a, 0xa9a33c, 0xd08a32, 0x6f9a48];
  const tuft = (x, y, z, r) => { const c = new THREE.Color(AUTUMN[rnd() * AUTUMN.length | 0]); c.offsetHSL((rnd() - .5) * .02, 0, (rnd() - .5) * .07); leaves.push([x, y, z, r, rnd() * 6, c]); };
  const crown = (x, y, z, r) => { tuft(x, y, z, r); for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd(); tuft(x + Math.cos(a) * r * .75, y - r * (.15 + rnd() * .3), z + Math.sin(a) * r * .75, r * (.6 + rnd() * .25)); } };
  const tree = (x, z, r, h, branches, solid = true) => {
    const g = height(x, z), mk = solid ? beam : beamMesh, a = V(x, g - .4, z), lean = solid ? 0 : (rnd() - .5) * .8, b = V(x + lean, g + h, z + lean); mk(a, b, r, r * .55, bark, solid ? 10 : 6);
    if (solid) for (let i = 0; i < 5; i++) { const t = i * 1.257 + rnd() * .5; beam(V(x + Math.cos(t) * r * .5, g + r * 1.1, z + Math.sin(t) * r * .5), V(x + Math.cos(t) * r * 2, g - .12, z + Math.sin(t) * r * 2), r * .42, r * .2, bark, 6); }
    crown(b.x, b.y + .4, b.z, 2.3 + rnd() * .9);
    for (let i = 0; i < branches; i++) { const t = i * 2.4 + rnd() * .8, y = g + 2.4 + i * (h - 5) / Math.max(1, branches), L = 1.9 + rnd() * 1.5, k = 1 - (y - g) / h * .45, e = V(x + Math.cos(t) * L, y + .5 + rnd() * .5, z + Math.sin(t) * L); beam(V(x, y, z), e, .24 * k + .04, .12, bark, 7); tuft(e.x, Math.max(e.y + .45, g + 4.2), e.z, .75 + rnd() * .5); }
  };

  // platforms around the big trees, each with a wall of planks to climb
  for (const [x, z, h, w, r] of TOWERS) {
    const s = z < 0 ? -1 : 1, sides = x || z ? [s] : [1, -1]; addBox(x - w, x + w, h - .2, h, z - w, z + w); const n = Math.round(w * 2 / .5);
    for (let i = 0; i < n; i++) board(V(x - w + (i + .5) * w * 2 / n, h - .06, z), V(w / n * .94, .06, w)); for (const k of [-.6, .6]) board(V(x, h - .16, z + k * w), V(w * .98, .05, .1));
    for (const k of sides) { const f = z + k * (w - .1); addBox(x - 1.3, x + 1.3, -.6, h, f - .1, f + .1); for (let i = 0; i < 6; i++) board(V(x - 1.3 + (i + .5) * .4333, (h - .6) / 2 - rnd() * .05, f), V(.2, (h + .55) / 2, .09)); for (let y = .7; y < h - .3; y += .9) plankBox(x - 1.25, x + 1.25, y - .06, y + .06, f - .12, f + .12, false); }
    for (const a of [-1, 1]) for (const b of [-1, 1]) beam(V(x + a * (w - .2), -1, z + b * (w - .2)), V(x + a * (w - .2), h + .75, z + b * (w - .2)), .13, .11, bark, 7);
    for (const a of [-1, 1]) if (!(x && Math.sign(x) !== a && w < 4)) { plankBox(x + a * (w - .06) - .05, x + a * (w - .06) + .05, h + .42, h + .56, z - w + (w > 3 ? 2.6 : .2), z + w - (w > 3 ? 2.6 : .2)); }
    tree(x, z, r, h + (w > 3 ? 13 : 8), 0); for (let i = 0; i < 4; i++) { const t = i * 1.57 + .8, y = h + 2.3 + i * .9, e = V(x + Math.cos(t) * (w > 3 ? 4 : 2.6), y + .6, z + Math.sin(t) * (w > 3 ? 4 : 2.6)); beam(V(x, y, z), e, .24, .12, bark, 7); tuft(e.x, e.y + .7, e.z, 1.1); }
  }
  for (const [a, b] of SPANS) { // plank bridges with rope rails
    const d = b.clone().sub(a), L = d.length(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(V(0, 0, 0), d, V(0, 1, 0))), at = (x, y, t) => V(x, y, 0).applyQuaternion(q).add(a).addScaledVector(d, t);
    addBlock(at(0, -.08, .5), V(.95, .08, L / 2 + .2), q); const n = Math.round(L / .42); for (let i = 0; i < n; i++) board(at(0, -.06, (i + .5) / n), V(.95 - rnd() * .06, .05, L / n * .45), q);
    for (const s of [-1, 1]) { beam(at(s * .98, .5, 0), at(s * .98, .5, 1), .045, .045, plank, 6); for (const t of [.02, .34, .66, .98]) beam(at(s * .96, -.1, t), at(s * .96, .55, t), .055, .055, bark, 6); }
  }

  // the rest of the forest is mirrored so neither side has an advantage
  const spots = [], free = (x, z, r, route) => nearRoute(x, z) > route && !spots.some(s => Math.hypot(s[0] - x, s[1] - z) < s[2] + r) && !TOWERS.some(t => Math.abs(t[0] - x) < t[3] + r + .6 && Math.abs(t[1] - z) < t[3] + r + .6) && !(Math.abs(x) < 11 && Math.abs(z) > 34);
  const both = (x, z, r, f) => { spots.push([x, z, r], [-x, -z, r]); f(x, z, 1); f(-x, -z, -1); };
  for (let i = 0, n = 0; i < 900 && n < 17; i++) { const x = (rnd() * 2 - 1) * 35, z = rnd() * 49; if (!free(x, z, 2.6, 2) || Math.hypot(x, z) < 6) continue; n++; const r = .42 + rnd() * .24, h = 11 + rnd() * 4, b = 3 + (rnd() * 3 | 0); both(x, z, 2.6, (a, c) => tree(a, c, r, h, b)); }
  const rg = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0, n = 0; i < 500 && n < 12; i++) { const x = (rnd() * 2 - 1) * 34, z = rnd() * 40, r = .5 + rnd() * .7; if (!free(x, z, r + .5, r + .9)) continue; n++; const t = rnd() * 6; both(x, z, r + .5, (a, c, s) => { const y = height(a, c) + r * .25; addBeam(V(a, y, c), V(a, y, c), r * .95); const m = shadow(new THREE.Mesh(rg, rock)); m.position.set(a, y, c); m.scale.setScalar(r); m.rotation.set(t, t * s, 0); }); }
  for (const [x, z, a, L, r] of [[-9, 14, .5, 5, .5], [10, 22, 2.2, 5.5, .55], [-14, 24, 1.2, 4, .42], [30, 9, 1.4, 5, .5], [-31, 24, .3, 4.5, .45], [-8, 5, 1.9, 3.4, .42]]) both(x, z, 2.6, (X, Z, s) => { const d = V(Math.cos(a) * s * L / 2, 0, Math.sin(a) * s * L / 2), y = r * .7, p = V(X - d.x, height(X - d.x, Z - d.z) + y, Z - d.z), q = V(X + d.x, height(X + d.x, Z + d.z) + y, Z + d.z); beam(p, q, r, r * .82, bark, 10); });
  for (const [x, z] of [[4, 31], [-12, 32], [21, 23], [-20, 6]]) both(x, z, 1.4, (X, Z) => { const g = height(X, Z); beam(V(X, g - .6, Z), V(X, g + .35, Z), .62, .5, bark, 10); }); // stumps
  for (const [x, z, w] of [[-4.5, 26, 2.2], [7.5, 15, 2.4], [-22, 22, 2.2], [23, 9, 2.2], [-9, 9, 2]]) both(x, z, 1.3, (X, Z) => { const g = height(X, Z); plankBox(X - w / 2, X + w / 2, g - .4, g + .85, Z - .09, Z + .09); for (const k of [-1, 1]) plankBox(X + k * w * .4 - .07, X + k * w * .4 + .07, g - .4, g + 1, Z - .16, Z + .16); }); // low cover
  for (let i = 0, n = 0; i < 3000 && n < (low ? 95 : 150); i++) { const x = (rnd() * 2 - 1) * 72, z = (rnd() * 2 - 1) * 88; if (Math.abs(x) < BOUND.x + 2 && Math.abs(z) < BOUND.z + 2 || spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 4)) continue; n++; spots.push([x, z, 1]); tree(x, z, .4 + rnd() * .3, 9 + rnd() * 6, 0, false); }

  // ground, darker under the trees
  const gg = new THREE.PlaneGeometry(176, 208, low ? 130 : 220, low ? 154 : 260); gg.rotateX(-Math.PI / 2); const gp = gg.attributes.position, col = new Float32Array(gp.count * 3), trunks = spots.concat(TOWERS.map(t => [t[0], t[1], 2]));
  for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), z = gp.getZ(i); gp.setY(i, height(x, z)); let k = 1; for (const s of trunks) { const d = (s[0] - x) ** 2 + (s[1] - z) ** 2; if (d < 9) k = Math.min(k, .55 + d * .05); } const v = k * (1.02 + .06 * Math.sin(x * .7 + z * .4) * Math.cos(z * .6 - x * .2)), p = clamp(1 - nearRoute(x, z) / 1.8, 0, 1) * .5; col[i * 3] = v * (.82 + p * .55); col[i * 3 + 1] = v * (1.12 - p * .1); col[i * 3 + 2] = v * (.62 + p * .2); }
  gg.setAttribute('color', new THREE.BufferAttribute(col, 3)); gg.computeVertexNormals(); shadow(new THREE.Mesh(gg, ground), false);

  buildLobby(plankBox, scene, low);
  // a lodge for each team, sized for apes, with the gear table at the back
  const teamCol = [0x3f6f8f, 0xb8562e];
  for (const s of [1, -1]) {
    const Z = (a, b) => s > 0 ? [a, b] : [-b, -a], F = BASE, B = BASE + 11;
    plankBox(-7, 7, -.3, 3, ...Z(B, B + .25)); plankBox(-7.25, -7, -.3, 3, ...Z(F, B + .25)); plankBox(7, 7.25, -.3, 3, ...Z(F, B + .25)); plankBox(-7, -3.2, -.3, .75, ...Z(F, F + .2)); plankBox(3.2, 7, -.3, .75, ...Z(F, F + .2));
    addBox(-7.7, 7.7, 3, 3.2, ...Z(F - .7, B + .7)); for (let i = 0; i < 22; i++) plankBox(-7.7 + i * .7, -7.7 + i * .7 + .67, 3, 3.2, ...Z(F - .7, B + .7), false); for (const x of [-7.1, -3.2, 3.2, 7.1]) beam(V(x, -.4, s * F), V(x, 3, s * F), .15, .15, bark, 8);
    plankBox(-2.4, 2.4, .36, .44, ...Z(RACK_Z - .4, RACK_Z + .4)); for (const x of [-2.2, 2.2]) plankBox(x - .07, x + .07, 0, .36, ...Z(RACK_Z - .3, RACK_Z + .3), false); plankBox(-2.4, 2.4, .85, 1.6, ...Z(B - .12, B), false);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7, 12, 6), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, map: canvasTex(256, 168, (g, w, h) => {
      g.fillStyle = '#' + teamCol[s > 0 ? 0 : 1].toString(16).padStart(6, '0'); g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#efe3c6'; g.lineWidth = 13; g.lineCap = 'round';
      if (s > 0) { g.fillRect(78, 56, 100, 62); for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(91 + i * 25, 54, 12, 0, 7); g.fill(); } g.fillRect(98, 116, 60, 24); } // knuckles
      else { g.beginPath(); for (let a = 0; a < 13; a += .2) { const r = 6 + a * 4.2; g.lineTo(128 + Math.cos(a) * r, 84 + Math.sin(a) * r); } g.stroke(); } // curled tail
    }) })); const fp = flag.geometry.attributes.position; for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * 3.4) * .09);
    flag.position.set(1.35, 4.9, s * F); shadow(flag); beam(V(0, 3.1, s * F), V(0, 5.9, s * F), .06, .05, bark, 6);
  }

  // leaves and grass, each drawn in one go
  const O = new THREE.Object3D(), inst = (g, m, list, set, cast = true) => { const I = new THREE.InstancedMesh(g, m, list.length); list.forEach((e, i) => { O.position.set(0, 0, 0); O.rotation.set(0, 0, 0); O.scale.setScalar(1); set(e, i, I); O.updateMatrix(); I.setMatrixAt(i, O.matrix); }); I.computeBoundingSphere(); return shadow(I, cast); };
  const lg = new THREE.IcosahedronGeometry(1, 1), lp = lg.attributes.position; for (let i = 0; i < lp.count; i++) { const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i), k = 1 + .13 * Math.sin(x * 5 + y * 3) + .1 * Math.cos(z * 6 - y * 2); lp.setXYZ(i, x * k, y * k * .78, z * k); } lg.computeVertexNormals();
  inst(lg, material({ color: 0xffffff, roughness: 1, flatShading: true }), leaves, (l, i, I) => { O.position.set(l[0], l[1], l[2]); O.rotation.y = l[4]; O.scale.setScalar(l[3]); I.setColorAt(i, l[5]); });
  const blade = new THREE.BufferGeometry(), P = [], N = []; for (let i = 0; i < 5; i++) { const a = i * 1.257, c = Math.cos(a), s = Math.sin(a), r = .05 + i % 2 * .05; P.push(c * r - s * .035, 0, s * r + c * .035, c * r + s * .035, 0, s * r - c * .035, c * (r + .12), .22 + i % 3 * .06, s * (r + .12)); N.push(0, 1, 0, 0, 1, 0, 0, 1, 0); } blade.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); blade.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  const grass = []; for (let i = 0; i < 9000 && grass.length < (low ? 1100 : 2600); i++) { const x = (rnd() * 2 - 1) * 42, z = (rnd() * 2 - 1) * 56; if (nearRoute(x, z) < .9 + rnd() || Math.abs(x) < 7.5 && Math.abs(z) > BASE - 1 && Math.abs(z) < BASE + 12) continue; grass.push([x, z, .7 + rnd() * .9]); }
  inst(blade, material({ color: 0xffffff, side: THREE.DoubleSide, roughness: 1 }), grass, (f, i, I) => { O.position.set(f[0], height(f[0], f[1]) - .02, f[1]); O.rotation.y = rnd() * 6; O.scale.setScalar(f[2]); I.setColorAt(i, new THREE.Color().setHSL(.2 + rnd() * .09, .42, .3 + rnd() * .14)); }, false);

  // lamps
  const lampM = new THREE.MeshBasicMaterial({ color: 0xffd08a }), LAMPS = [[0, 2.75, 45], [0, 2.75, -45], [0, LOBBY.y + 3.2, -.5]];
  for (const [x, y, z] of LAMPS) { const b = new THREE.Mesh(new THREE.SphereGeometry(.11, 12, 8), lampM); b.position.set(x, y, z); scene.add(b); if (!low) { const p = new THREE.PointLight(0xffd2a0, 30, 20, 1.6); p.position.set(x, y - .2, z); scene.add(p); } }
  let near = null; const lamps = LAMPS.map(l => V(l[0], l[1] - .2, l[2])); if (low) { near = new THREE.PointLight(0xffc98a, 34, 18, 1.7); scene.add(near); } // one lamp light, always the closest

  // scanned props
  const G = new GLTFLoader(), props = [
    ['old_military_crate', 1.1, [[-5.6, 0, 41.5, .2], [5.7, 0, 43, 1.4], [6.8, 0, 6, .4], [-24.5, 0, 10, .6], [13, 0, 30, 0], [30, 0, 20, .9]]],
    ['ammo_box', 1.3, [[2.05, .44, RACK_Z, .3], [-2.1, .44, RACK_Z + .1, 1.2], [5.6, 0, 46.5, .4]]],
    ['barrel_03', .8, [[6.3, 0, 48.6, 0], [-6.3, 0, 48.4, 1], [-6.2, 0, 47.6, 2], [9.5, 0, 9, 1], [-21, 0, 26, 0]]]];
  await Promise.all(props.map(async ([id, sc, at]) => {
    const { scene: src } = await G.loadAsync(`${A}models/${id}/${low ? 'low.glb' : id + '.gltf'}`); src.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (low) o.material = new THREE.MeshLambertMaterial({ map: o.material.map }); } });
    const b = new THREE.Box3().setFromObject(src), sz = b.getSize(V(0, 0, 0)).multiplyScalar(sc), ce = b.getCenter(V(0, 0, 0)).multiplyScalar(sc);
    for (const s of [1, -1]) for (const [x, y, z, r] of at) {
      const m = src.clone(), py = y || height(x * s, z * s), q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), r); m.scale.setScalar(sc); m.quaternion.copy(q); m.position.set(x * s, py - b.min.y * sc, z * s); scene.add(m);
      if (!y) addBlock(V(ce.x, 0, ce.z).applyQuaternion(q).add(V(x * s, py + sz.y / 2, z * s)), sz.clone().multiplyScalar(.5), q);
    }
  }));
  mergeStatic(scene); const day = dl.intensity;
  return { canvasTex, followSun(p) {
    if (!low) dl.intensity = p.y > LOBBY.y - 2 ? 0 : day; if (near) near.position.copy(lamps.reduce((a, b) => a.distanceToSquared(p) < b.distanceToSquared(p) ? a : b));
    dl.target.position.set(Math.round(p.x), 0, Math.round(p.z)); dl.position.copy(dl.target.position).add(sun); sky.position.set(p.x, 0, p.z);
  } };
}
