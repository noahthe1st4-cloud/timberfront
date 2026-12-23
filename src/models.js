// Original characters, helmets, vests and weapons, all built in code.
// To use your own .glb files instead, see sketchfab/README.md.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { low, flatten, bakeCharacter } from './quality.js';
import { floorAt } from './world.js';

export const TEAMS = [
  { name: 'Gorillas', css: '#7fc3ea', fur: 0x4d5058, fur2: 0xa3a8af, skin: 0x7a6c6d, cloth: 0x5f8ba6, dark: 0x3c5466, bulk: 1.18 },
  { name: 'Capuchins', css: '#ff9a62', fur: 0x5a3b26, fur2: 0xe3cda4, skin: 0xd9a58a, cloth: 0xb87c46, dark: 0x6e4a2f, bulk: .88 },
];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mats = {};
const mat = (c, rough = .9, metal = 0, o = {}) => mats[c + '|' + rough + '|' + metal + JSON.stringify(o)] ??= new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, ...o });
let furTex, camoTex;
function textures() {
  if (furTex) return;
  const mk = (s, f) => { const c = document.createElement('canvas'); c.width = c.height = s; f(c.getContext('2d'), s); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; };
  furTex = mk(256, (g, s) => { g.fillStyle = '#bbb'; g.fillRect(0, 0, s, s); for (let i = 0; i < 5200; i++) { const x = Math.random() * s, y = Math.random() * s, l = 8 + Math.random() * 14, v = 120 + Math.random() * 135 | 0; g.strokeStyle = `rgba(${v},${v},${v},.55)`; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 6, y + l); g.stroke(); } });
  furTex.repeat.set(2, 1.5);
  camoTex = mk(128, (g, s) => { g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, s, s); for (let i = 0; i < 46; i++) { const v = [130, 175, 225][i % 3]; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, 6 + Math.random() * 14, 4 + Math.random() * 7, Math.random() * 3, 0, 7); g.fill(); } });
}
const fur = c => { textures(); return mat(c, 1, 0, {}).map ? mat(c, 1) : Object.assign(mat(c, 1), { map: furTex, bumpMap: furTex, bumpScale: 1.5, userData: { tile: 1 } }); };
const cloth = c => { textures(); return Object.assign(mat(c, .95), { map: camoTex, userData: { tile: 2 } }); };
const add = (p, g, m, x = 0, y = 0, z = 0, s, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (s) o.scale.set(...s); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
const ball = new THREE.SphereGeometry(1, low ? 10 : 22, low ? 7 : 16), box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(1, 1, 1, low ? 7 : 14);
const torus = (r, t, a, b, arc) => new THREE.TorusGeometry(r, t, low ? 4 : a, low ? Math.ceil(b * .55) : b, arc), capsule = (r, l, a, b) => new THREE.CapsuleGeometry(r, l, low ? 1 : a, low ? 5 : b);
const rbox = (w, h, d, r = .02) => { const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; s.absarc(a, b, r, 0, 1.571); s.absarc(-a, b, r, 1.571, 3.142); s.absarc(-a, -b, r, 3.142, 4.712); s.absarc(a, -b, r, 4.712, 6.283); const g = new THREE.ExtrudeGeometry(s, { depth: d - r, bevelEnabled: true, bevelSize: r * .5, bevelThickness: r * .5, bevelSegments: low ? 1 : 2, curveSegments: low ? 1 : 4 }); g.translate(0, 0, -(d - r) / 2); return g; };

// ---------- weapons (barrel points to -z, hand grip at the origin) ----------
export const GUNS = [
  { name: 'Thornback AR', mag: 30, dmg: 23, head: 2.4, rate: .092, spread: 0, ring: .021, pellets: 1, kick: .012, reload: 2.1, auto: true, sound: 'rifle', fore: V(0, .03, -.36), muzzle: V(0, .058, -.80), magAt: V(0, -.03, -.13), reserve: 30 },
  { name: 'Stumpbreaker', mag: 6, dmg: 13, head: 1.6, rate: .72, spread: .035, ring: .035, pellets: 8, kick: .06, reload: 2.4, auto: false, sound: 'shotgun', fore: V(0, .015, -.40), muzzle: V(0, .06, -.82), magAt: V(0, 0, -.13), reserve: 6 },
  { name: 'Acorn 9', mag: 14, dmg: 27, head: 2.2, rate: .15, spread: 0, ring: .016, pellets: 1, kick: .024, reload: 1.4, auto: false, sound: 'pistol', fore: V(-.02, -.05, .01), muzzle: V(0, .062, -.2), magAt: V(0, -.05, .01), reserve: 14 },
];
let flashM; function flashMat() { if (flashM) return flashM; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.translate(64, 64); for (let i = 0; i < 9; i++) { g.rotate(.7 + Math.random() * .3); const l = 34 + Math.random() * 28, a = g.createLinearGradient(0, 0, l, 0); a.addColorStop(0, 'rgba(255,240,190,.95)'); a.addColorStop(1, 'rgba(255,130,30,0)'); g.fillStyle = a; g.beginPath(); g.moveTo(0, -8); g.lineTo(l, 0); g.lineTo(0, 8); g.fill(); } const r = g.createRadialGradient(0, 0, 0, 0, 0, 26); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,190,80,0)'); g.fillStyle = r; g.fillRect(-64, -64, 128, 128); return flashM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }); }
// Reflex sight: the dot is drawn, for each eye, exactly in line with the point the barrel is aimed at. It stays true wherever you hold your head.
export const aimAt = { value: V(0, 0, -20) };
const sightGlass = ring => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { aim: aimAt, ring: { value: ring } },
  vertexShader: 'varying vec3 v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);v=p.xyz;gl_Position=projectionMatrix*p;}',
  fragmentShader: `precision highp float;varying vec3 v;uniform vec3 aim;uniform float ring;void main(){vec3 t=(viewMatrix*vec4(aim,1.)).xyz;float r=length(normalize(v)-normalize(t));
    float d=1.-smoothstep(.0028,.0048,r),o=(1.-smoothstep(.0010,.0026,abs(r-ring)))*.85,g=max(d,o);gl_FragColor=vec4(mix(vec3(.55,.8,.78),vec3(1.,.1,.05),step(.02,g)),max(g,.07));}` });
const SIGHT = [[.163, -.13, .05, .07], [.135, -.1, .056, .062], [.119, -.03, .04, .042]]; // centre height, distance, width, height
function addSight(g, i, M, own) {
  const [y, z, w, h] = SIGHT[i], b = y - h / 2; add(g, box, M, 0, b - .006, z, [w + .008, .012, .05]); for (const s of [1, -1]) add(g, box, M, s * (w / 2 + .002), y, z, [.005, h, .022]); add(g, box, M, 0, y + h / 2, z, [w + .009, .005, .022]);
  if (own) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), sightGlass(GUNS[i].ring)); q.position.set(0, y, z); q.renderOrder = 5; g.add(q); }
}
export function makeGun(i, own = false) {
  const g = new THREE.Group(), M = mat(0x23262a, .48, .55), P = mat(0x34383a, .8), W = mat(0x6e4a2c, .7), T = mat(0x86795c, .85);
  g.mag = new THREE.Group(); g.add(g.mag);
  if (i === 0) {
    add(g, rbox(.052, .085, .30, .012), M, 0, .055, -.09); add(g, rbox(.046, .05, .13, .01), P, 0, .0, -.11);
    add(g, rbox(.058, .066, .30, .02), T, 0, .058, -.39); for (let k = 0; k < 5; k++) for (const s of [1, -1]) add(g, box, M, s * .03, .06, -.29 - k * .05, [.006, .018, .03]);
    add(g, cyl, M, 0, .058, -.62, [.011, .26, .011], 1.571); add(g, cyl, M, 0, .058, -.76, [.018, .075, .018], 1.571); add(g, box, M, 0, .095, -.52, [.008, .045, .02]);
    add(g, box, M, 0, .101, -.2, [.024, .012, .46]); for (let k = 0; k < 14; k++) add(g, box, P, 0, .108, .01 - k * .032, [.026, .006, .014]);
    add(g, rbox(.036, .115, .05, .014), P, 0, -.045, .02, null, -.32); add(g, box, M, 0, -.022, -.045, [.01, .006, .07]); add(g, box, M, 0, -.008, -.03, [.008, .03, .008], .2);
    add(g, cyl, M, 0, .055, .13, [.016, .16, .016], 1.571); add(g, rbox(.03, .038, .16, .012), P, 0, .052, .23); add(g, rbox(.026, .026, .13, .01), P, 0, -.008, .25, null, .28); add(g, rbox(.036, .12, .024, .01), M, 0, .018, .315);
    for (let k = 0; k < 4; k++) add(g.mag, rbox(.028, .055, .062, .008), P, 0, -.045 - k * .043, -.13 - k * k * .0045, null, .1 * k);
  } else if (i === 1) {
    add(g, rbox(.05, .078, .25, .014), M, 0, .045, -.08); add(g, cyl, M, 0, .066, -.51, [.015, .62, .015], 1.571); add(g, cyl, M, 0, .03, -.45, [.014, .5, .014], 1.571);
    g.pump = add(g, rbox(.052, .05, .17, .02), W, 0, .026, -.42); add(g, rbox(.04, .07, .13, .018), W, 0, .0, .08, null, -.3); add(g, rbox(.044, .11, .24, .02), W, 0, -.03, .24, null, -.1); add(g, rbox(.046, .125, .02, .008), P, 0, -.045, .365, null, -.1);
    add(g, box, M, 0, .094, -.79, [.005, .016, .008]); for (const s of [1, -1]) add(g, box, M, s * .012, .095, -.03, [.008, .014, .01]);
    for (let k = 0; k < 4; k++) add(g, cyl, mat(0xa03324, .6), .034, .05, -.13 + k * .032, [.01, .052, .01]);
  } else {
    add(g, rbox(.032, .038, .2, .007), M, 0, .064, -.1); add(g, rbox(.03, .026, .16, .006), P, 0, .034, -.09); add(g, rbox(.032, .11, .046, .012), P, 0, -.025, .005, null, -.22);
    add(g, cyl, M, 0, .064, -.198, [.008, .02, .008], 1.571); add(g, box, M, 0, .089, -.18, [.004, .012, .006]); for (const s of [1, -1]) add(g, box, M, s * .009, .089, -.01, [.007, .012, .008]); add(g, box, M, 0, .0, -.075, [.007, .005, .05]);
    add(g.mag, rbox(.024, .1, .034, .006), M, 0, -.045, .008, null, -.22);
  }
  addSight(g, i, M, own);
  g.flash = new THREE.Group(); g.flash.position.copy(GUNS[i].muzzle); g.add(g.flash);
  const fm = flashMat(), star = new THREE.PlaneGeometry(.34, .34); for (const r of [[0, 0, 0], [0, 1.571, 0], [1.571, 0, 0]]) { const c = new THREE.Mesh(star, fm); c.rotation.set(...r); if (r[0] || r[1]) c.position.z = -.09; g.flash.add(c); } g.flash.visible = false; return g;
}
export function makeGrenade() { const g = new THREE.Group(), m = mat(0x4b5a34, .7, .1); add(g, ball, m, 0, 0, 0, [.042, .052, .042]); for (let i = 0; i < 3; i++) add(g, torus(.041, .004, 5, 16), m, 0, (i - 1) * .022, 0, null, 1.571); add(g, cyl, mat(0x2a2a2a, .5, .5), 0, .057, 0, [.014, .022, .014]); add(g, box, mat(0x8f8f86, .5, .6), .022, .04, 0, [.006, .06, .014], 0, 0, .3); return g; }
export function makeMag() { const g = new THREE.Group(); for (let k = 0; k < 4; k++) add(g, rbox(.028, .055, .062, .008), mat(0x34383a, .8), 0, .06 - k * .043, -k * k * .0045, null, .1 * k); return g; }

// ---------- wearable gear ----------
export function makeHelmet(team) {
  const T = TEAMS[team], g = new THREE.Group(), C = cloth(T.cloth), D = mat(T.dark, .8);
  const dome = new THREE.SphereGeometry(1, low ? 14 : 26, low ? 7 : 14, 0, 6.2832, 0, 1.62); C.side = THREE.DoubleSide;
  add(g, dome, C, 0, .0, .01, [.2, .185, .225]);
  if (team === 0) { // wide brim, brow ridge, goggles
    add(g, torus(.2, .016, 8, 30), D, 0, -.005, .01, [1.02, 1.14, 1], 1.571); add(g, rbox(.07, .03, .36, .012), D, 0, .178, .01, null, 0);
    for (const s of [1, -1]) add(g, new THREE.CylinderGeometry(.042, .046, .035, 18), mat(0x1d2022, .4), s * .052, .088, -.2, null, 1.2); for (const s of [1, -1]) add(g, new THREE.CylinderGeometry(.036, .036, .037, 18), mat(0xd28a2c, .15, .3), s * .052, .09, -.204, null, 1.2);
    add(g, torus(.207, .012, 6, 30), mat(0x1d2022, .8), 0, .07, .01, [.98, 1.1, 1], 1.571);
  } else { // close-fitting cap helmet with ear guards, rail lamp and a sprig of pine
    for (const s of [1, -1]) { add(g, ball, D, s * .192, -.055, .02, [.03, .062, .058]); add(g, box, mat(0x25231f, .6), s * .196, .055, -.02, [.012, .022, .16]); }
    add(g, cyl, mat(0x25231f, .5), .208, .062, -.1, [.015, .07, .015], 1.571); add(g, rbox(.055, .05, .03, .01), D, 0, .1, -.2, null, .45);
    for (let i = 0; i < 9; i++) add(g, new THREE.ConeGeometry(.009, .13, 4), mat(0x55753a), -.13 - i * .004, .16, .04 + i * .012, null, (i - 4) * .22, 0, .5 + (i % 3) * .2);
  }
  add(g, torus(.19, .007, 5, 22, 3.14), D, 0, -.02, -.01, [.95, 1.12, 1], 0, 0, 3.1416);
  return g;
}
export function makeVest(team) {
  const T = TEAMS[team], g = new THREE.Group(), C = cloth(T.cloth), D = mat(T.dark, .9), P = mat(0x34383a, .8), b = T.bulk;
  add(g, rbox(.40 * b, .40, .1, .05), C, 0, 0, -.17 * b); add(g, rbox(.40 * b, .44, .1, .05), C, 0, .01, .17 * b);
  for (const s of [1, -1]) { add(g, rbox(.075, .05, .34 * b, .02), D, s * .135 * b, .225, 0); add(g, rbox(.06, .17, .30 * b, .02), D, s * .215 * b, -.07, 0); }
  g.mags = []; for (let i = 0; i < 3; i++) { const x = (i - 1) * .115 * b; add(g, rbox(.092 * b, .135, .055, .012), D, x, -.09, -.17 * b - .07); add(g, box, mat(0xc7b98f, .8), x, -.045, -.17 * b - .1, [.03, .012, .003]); g.mags.push(add(g, rbox(.03, .07, .05, .006), P, x, -.005, -.17 * b - .066)); }
  g.nades = [1, -1].map(s => { const n = makeGrenade(); n.position.set(s * .1 * b, .1, -.17 * b - .085); g.add(n); return n; });
  add(g, rbox(.28 * b, .28, .13, .05), D, 0, .01, .17 * b + .1); add(g, rbox(.2 * b, .1, .05, .02), C, 0, -.05, .17 * b + .175); add(g, cyl, C, 0, .185, .17 * b + .1, [.05, .3 * b, .05], 0, 0, 1.571); // pack + bedroll
  add(g, rbox(.05, .13, .035, .01), mat(0x23262a, .6), -.19 * b, .12, -.17 * b - .05); add(g, cyl, mat(0x23262a, .6), -.2 * b, .25, -.17 * b - .05, [.004, .16, .004]); // radio
  return g;
}

// ---------- limbs ----------
const UP = V(0, 1, 0), a_ = V(), b_ = V(), c_ = V();
function bone(g, m, r0, r1, len) { const o = new THREE.Mesh(new THREE.CapsuleGeometry(1, 1, low ? 3 : 5, low ? 9 : 14), m), p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = (y + 1.5) / 3, r = r0 + (r1 - r0) * t; p.setXYZ(i, p.getX(i) * r, (y > 0 ? .5 * len + (y - .5) * r : -.5 * len + (y + .5) * r), p.getZ(i) * r); } o.geometry.computeVertexNormals(); o.castShadow = true; g.add(o); return o; }
const span = (o, a, b) => { o.position.copy(a).add(b).multiplyScalar(.5); o.quaternion.setFromUnitVectors(UP, a_.copy(b).sub(a).normalize()); };
class Limb {
  constructor(g, m1, m2, l1, l2, r) { this.l1 = l1; this.l2 = l2; this.a = bone(g, m1, r[0], r[1], l1); this.b = bone(g, m2, r[1], r[2], l2); this.end = V(); this.elbow = V(); }
  solve(root, target, pole) {
    const d = b_.copy(target).sub(root), L = Math.max(d.length(), .02), k = Math.max(1, L / ((this.l1 + this.l2) * .995)), l1 = this.l1 * k, l2 = this.l2 * k, n = d.normalize(), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); this.a.scale.y = this.b.scale.y = k;
    c_.copy(pole).addScaledVector(n, -pole.dot(n)).normalize(); this.elbow.copy(root).addScaledVector(n, x).addScaledVector(c_, h); this.end.copy(root).addScaledVector(n, L); span(this.a, root, this.elbow); span(this.b, this.elbow, this.end);
  }
}
function makeHand(team) { const T = TEAMS[team], g = new THREE.Group(), m = mat(T.skin, .85), k = team ? .85 : 1.12; add(g, ball, m, 0, 0, 0, [.036 * k, .042 * k, .048 * k]); for (let i = 0; i < 4; i++) add(g, capsule(.0105 * k, .034 * k, 4, 8), m, .024 * k, (-.026 + i * .0175) * k, -.032 * k, null, 1.3, .7); add(g, capsule(.012 * k, .035 * k, 4, 8), m, -.026 * k, .026 * k, -.018 * k, null, 1.1, -.3); add(g, torus(.038 * k, .018 * k, 7, 14), fur(T.fur), 0, 0, .046 * k); return g; }
/** Two arms and hands; used for other players and for your own first-person view. */
export class Arms {
  constructor(g, team, len = .31) { const T = TEAMS[team], b = team ? .82 : 1.15, m = fur(T.fur); this.L = new Limb(g, m, m, len, len, [.07 * b, .056 * b, .042 * b]); this.R = new Limb(g, m, m, len, len, [.07 * b, .056 * b, .042 * b]); this.hl = makeHand(team); this.hr = makeHand(team); this.hl.scale.x = -1; g.add(this.hl, this.hr); }
  set(sl, sr, tl, tr, ql, qr) { this.L.solve(sl, tl, V(-.7, -1, .25)); this.R.solve(sr, tr, V(.7, -1, .25)); this.hl.position.copy(this.L.end); this.hr.position.copy(this.R.end); this.hl.quaternion.copy(ql); this.hr.quaternion.copy(qr); }
}

function makeHead(team) {
  const T = TEAMS[team], g = new THREE.Group(), F = fur(T.fur), F2 = fur(T.fur2), S = mat(T.skin, .78), K = mat(0x17110f, .5), eyeW = mat(team ? 0x3a1f10 : 0x5a2e12, .12), pup = mat(0x050404, .08), glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
  if (team === 0) { // heavy brow, tall crest, broad flat nose
    add(g, ball, F, 0, .02, .03, [.175, .19, .195]); add(g, ball, F, 0, .165, .07, [.075, .1, .15]); add(g, ball, S, 0, .0, -.085, [.13, .115, .1]); add(g, ball, S, 0, -.082, -.13, [.112, .075, .096]);
    for (const s of [1, -1]) { add(g, ball, S, s * .06, .062, -.158, [.07, .027, .04], 0, 0, s * .16); add(g, ball, S, s * .034, -.034, -.212, [.034, .026, .024]); add(g, ball, K, s * .033, -.037, -.23, [.013, .011, .01]); add(g, ball, S, s * .178, .0, .03, [.02, .04, .032]); add(g, ball, F, s * .125, -.05, -.02, [.066, .1, .1]); }
    add(g, torus(.13, .0045, 5, 18, .84), K, 0, .022, -.197, [.95, 1, 1], .1, 0, 4.29);
  } else { // round pale face, dark widow's-peak cap, cheek ruffs
    add(g, ball, F, 0, .035, .035, [.158, .165, .175]); add(g, ball, F2, 0, -.01, -.03, [.152, .142, .135]); add(g, ball, S, 0, .0, -.098, [.098, .09, .07]); add(g, ball, S, 0, -.052, -.135, [.062, .047, .055]);
    add(g, new THREE.ConeGeometry(.058, .11, 12), F, 0, .088, -.142, [1, 1, .45], 2.72);
    for (const s of [1, -1]) { add(g, ball, F2, s * .118, -.035, -.045, [.05, .085, .06], 0, 0, s * .2); add(g, ball, F2, s * .05, .058, -.146, [.044, .016, .025], 0, 0, s * .25); add(g, ball, S, s * .16, .02, .02, [.018, .042, .034]); add(g, ball, K, s * .014, -.034, -.189, [.007, .006, .005]); }
    add(g, torus(.05, .0035, 5, 16, 1.7), K, 0, -.022, -.181, null, .25, 0, 3.86);
  }
  const ex = team ? .046 : .053, ey = team ? .02 : .026, ez = team ? -.152 : -.168, r = team ? .021 : .019;
  g.lids = []; for (const s of [1, -1]) { add(g, ball, K, s * ex, ey, ez + .006, [r * 1.35, r * 1.2, r * .8]); add(g, ball, eyeW, s * ex, ey, ez, [r, r, r * .85]); add(g, ball, pup, s * ex, ey, ez - r * .5, [r * .55, r * .55, r * .5]); add(g, ball, glint, s * ex + .006, ey + .007, ez - r * .88, [.0034, .0034, .002]); g.lids.push(add(g, ball, S, s * ex, ey + r * .3, ez - .002, [r * 1.25, r * .01, r * 1.1])); }
  return g;
}

const Q0 = new THREE.Quaternion(), HEAD_Y = .6;
/** A legless ape that gets around on its arms. Its root sits .62 below the eyes, which is ground level when it rests. */
export class Ape {
  constructor(team, name) {
    this.team = team; const T = TEAMS[team], b = T.bulk, g = this.root = new THREE.Group(), F = fur(T.fur), F2 = fur(T.fur2), S = mat(T.skin, .8), D = cloth(T.dark); this.body = new THREE.Group(); g.add(this.body);
    const t = this.torso = new THREE.Group(); t.position.set(0, HEAD_Y, .06); this.body.add(t);
    if (!team) { // a barrel chest, silver back and heavy shoulders
      add(t, ball, F, 0, -.27, .02, [.265, .19, .19]); add(t, ball, F2, 0, -.23, .09, [.225, .185, .15]); add(t, ball, F, 0, -.42, .02, [.2, .16, .165]); add(t, ball, F, 0, -.13, .05, [.17, .12, .14]);
      for (const s of [1, -1]) { add(t, ball, S, s * .085, -.25, -.125, [.1, .08, .065], 0, 0, s * .15); add(t, ball, F, s * .235, -.17, .02, [.115, .1, .11]); } for (let i = 0; i < 3; i++) add(t, ball, S, 0, -.35 - i * .055, -.135 + i * .012, [.09 - i * .012, .026, .03]);
    } else { // a slim, pear-shaped body with a pale front and a long curling tail
      add(t, ball, F, 0, -.25, .02, [.17, .17, .135]); add(t, ball, F, 0, -.41, .025, [.175, .16, .155]); add(t, ball, F2, 0, -.3, -.045, [.125, .19, .105]); add(t, ball, F2, 0, -.13, .01, [.12, .08, .11]);
      for (const s of [1, -1]) add(t, ball, F2, s * .165, -.17, .02, [.075, .07, .075]);
      const pts = []; for (let i = 0; i < 26; i++) { const u = i / 25; if (u < .5) pts.push(V(0, -.46 + Math.sin(u * 3) * .1, .13 + u * .75)); else { const a = (u - .5) * 13, r = .15 * (1.15 - u); pts.push(V(0, -.36 + .16 - Math.cos(a) * r * 1.6, .5 + Math.sin(a) * r * 1.6)); } } this.tail = add(t, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), low ? 22 : 48, .024, low ? 5 : 8), F);
    }
    add(t, torus(.13 * b + .02, .03, 6, 20), D, 0, -.12, .01, [1.05, 1, 1.1], 1.45); add(t, new THREE.ConeGeometry(.085, .17, 4), D, 0, -.2, -.155 * b - .02, [1, 1, .35], 3.3); // team neckerchief
    this.vest = makeVest(team); this.vest.position.set(0, -.3, .02); this.vest.scale.set(1.04, .76, 1.02); t.add(this.vest);
    this.head = new THREE.Group(); this.head.add(makeHead(team)); this.head.lids = this.head.children[0].lids; this.head.position.set(0, HEAD_Y, .06); this.body.add(this.head);
    this.helmet = makeHelmet(team); this.helmet.position.set(0, team ? .078 : .098, .02); if (!team) this.helmet.scale.setScalar(1.03); this.head.add(this.helmet);
    this.arms = new Arms(this.body, team, .42); this.guns = GUNS.map((_, i) => { const w = makeGun(i); w.visible = false; this.body.add(w); return w; });
    this.name = this.label(name, T.css); this.name.position.y = 1.12; g.add(this.name); this.phase = Math.random() * 6; this.lastPos = V(); this.vel = V(); this.dead = 0; this.flashT = 0; this.blink = 1;
    if (low) { const s = this.blob = new THREE.Mesh(new THREE.CircleGeometry(.36, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: .32, depthWrite: false })); s.rotation.x = -1.571; g.add(s); }
  }
  /** Quest: draw the whole ape at once. Call after any custom gear is fitted. */
  bake() { const a = this.arms; bakeCharacter(this.root, [this.body, this.torso, this.head, this.helmet, this.vest, a.L.a, a.L.b, a.R.a, a.R.b, a.hl, a.hr, ...(this.tail ? [this.tail] : []), ...this.head.lids, ...this.guns.flatMap(w => [w, w.mag])]); }
  label(txt, css) { const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d'); x.font = '600 30px system-ui,sans-serif'; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,.65)'; x.strokeText(txt, 128, 34); x.fillStyle = css; x.fillText(txt, 128, 34); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.scale.set(1.1, .207, 1); return s; }
  /** s: {p, yaw, pitch, w, hel, ves, dead} and, relative to p and yaw: lh, rh (hands) and rq (gun) */
  update(s, dt) {
    const g = this.root, v = a_.copy(s.p).sub(this.lastPos).divideScalar(Math.max(dt, .001)).clampLength(0, 9); this.vel.lerp(v, Math.min(1, dt * 7)); this.speed = this.vel.length(); this.lastPos.copy(s.p); this.phase += dt * (1.5 + this.speed);
    g.position.copy(s.p); g.rotation.y = s.yaw; this.dead = s.dead ? Math.min(1, this.dead + dt * 2.6) : 0; this.body.rotation.x = this.dead * this.dead * 1.5; this.body.position.y = this.dead * .14; this.name.visible = !s.dead && !this.hideName;
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), fwd = -this.vel.x * n - this.vel.z * c, side = this.vel.x * c - this.vel.z * n; this.torso.rotation.set(Math.max(-.7, Math.min(.5, -fwd * .07)), 0, Math.max(-.4, Math.min(.4, -side * .05))); // the body swings below the head
    if (this.tail) this.tail.rotation.set(Math.sin(this.phase * .5) * .08, Math.sin(this.phase * .4) * .25, 0);
    this.head.rotation.x = s.pitch * .85; this.helmet.visible = !!s.hel; this.vest.visible = !!s.ves; this.blink -= dt; if (this.blink < 0) this.blink = 2 + Math.random() * 3; const shut = s.dead || this.blink < .12; for (const l of this.head.lids) l.scale.y = shut ? .024 : .001;
    this.guns.forEach((w, i) => w.visible = i === s.w); const w = this.guns[s.w], G = GUNS[s.w]; this.flashT -= dt; w.flash.visible = this.flashT > 0;
    if (s.rh) { w.position.copy(s.rh); w.quaternion.copy(s.rq); } else { w.position.set(.13, .34, -.3); w.rotation.set(s.pitch, .03, 0); }
    const fore = G.fore.clone().applyQuaternion(w.quaternion).add(w.position), tl = s.lh || fore, k = .22 * TEAMS[this.team].bulk; this.arms.set(V(-k, HEAD_Y - .18, .07), V(k, HEAD_Y - .18, .07), tl, w.position, tl.distanceTo(fore) < .12 ? w.quaternion : Q0, w.quaternion);
    if (this.blob) { const f = floorAt(s.p.x, s.p.z, s.p.y + .2) - s.p.y; this.blob.position.y = f + .03; this.blob.visible = f > -4; }
  }
  flash() { this.flashT = .045; }
  dispose() { this.root.removeFromParent(); this.name.material.map.dispose(); this.name.material.dispose(); }
}

/** Swap in your own GLB files listed in sketchfab/models.json. Missing files are simply skipped. */
export async function loadCustomModels() {
  const base = new URL('../sketchfab/', import.meta.url).href, L = new GLTFLoader(); let cfg; try { cfg = await (await fetch(base + 'models.json')).json(); } catch { return {}; }
  const out = {};
  for (const k of ['rifle', 'helmet0', 'helmet1', 'vest0', 'vest1']) { const c = cfg[k]; if (!c?.file) continue; try { const g = (await L.loadAsync(base + c.file)).scene, h = new THREE.Group(); const b = new THREE.Box3().setFromObject(g), s = b.getSize(V()); const f = c.size / Math.max(s.x, s.y, s.z), m = b.getCenter(V()); g.position.sub(m); h.add(g); h.scale.setScalar(f); h.rotation.set(...(c.rotation || [0, 0, 0]).map(d => d * Math.PI / 180)); h.position.set(...(c.position || [0, 0, 0])); const o = new THREE.Group(); o.add(h); o.traverse(q => { if (q.isMesh) { q.castShadow = true; q.userData.custom = true; } }); out[k] = o; } catch (e) { console.warn('Custom model skipped:', k, e.message); } }
  return out;
}
