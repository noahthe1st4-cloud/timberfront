// Quest 3 / 3S and phones get a lighter version of the same game: fewer draws, simpler lighting, no live shadows.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/utils/BufferGeometryUtils.js';
export const low = new URLSearchParams(location.search).has('low') || /OculusBrowser|Quest|Android|iPhone|iPad/i.test(navigator.userAgent);
export const material = o => { if (!low) return new THREE.MeshStandardMaterial(o); const { roughness, metalness, normalMap, bumpMap, bumpScale, ...r } = o; return new THREE.MeshLambertMaterial(r); };

/** Join still scenery that shares a material into one draw. */
export function mergeStatic(scene) {
  scene.updateMatrixWorld(true); const by = new Map(), sig = g => Object.entries(g.attributes).map(([k, a]) => k + a.itemSize + a.array.constructor.name + a.normalized).sort().join() + !!g.index;
  scene.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.material.transparent || o.material.isShaderMaterial || Array.isArray(o.material)) return; if (Object.values(o.geometry.attributes).some(a => a.isInterleavedBufferAttribute)) return; const k = o.material.uuid + sig(o.geometry) + o.castShadow; by.has(k) ? by.get(k).push(o) : by.set(k, [o]); });
  for (const l of by.values()) { if (l.length < 2) continue; const g = mergeGeometries(l.map(o => o.geometry.clone().applyMatrix4(o.matrixWorld))); if (!g) continue; const m = new THREE.Mesh(g, l[0].material); m.castShadow = l[0].castShadow; m.receiveShadow = l[0].receiveShadow; for (const o of l) o.removeFromParent(); scene.add(m); }
}

// One shared material for every character part: colour comes from the vertices, texture from a small atlas.
let atlasMat;
function atlas() {
  if (atlasMat) return atlasMat; const c = document.createElement('canvas'); c.width = 768; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 768, 256);
  g.save(); g.beginPath(); g.rect(256, 0, 256, 256); g.clip(); g.fillStyle = '#c4c4c4'; g.fillRect(256, 0, 256, 256); for (let i = 0; i < 9000; i++) { const x = 256 + Math.random() * 256, y = Math.random() * 256, v = 135 + Math.random() * 120 | 0; g.strokeStyle = `rgba(${v},${v},${v},.6)`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 4, y + 5 + Math.random() * 7); g.stroke(); } g.restore();
  g.save(); g.beginPath(); g.rect(512, 0, 256, 256); g.clip(); g.fillStyle = '#c8c8c8'; g.fillRect(512, 0, 256, 256); for (let i = 0; i < 90; i++) { const v = [135, 180, 228][i % 3]; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(512 + Math.random() * 256, Math.random() * 256, 8 + Math.random() * 20, 5 + Math.random() * 10, Math.random() * 3, 0, 7); g.fill(); } g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; return atlasMat = new THREE.MeshLambertMaterial({ map: t, vertexColors: true, side: THREE.DoubleSide });
}
function prepared(mesh, matrix, bone) {
  let g = mesh.geometry.clone(); if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n; } g.applyMatrix4(matrix); if (matrix.determinant() < 0) { for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k], s = a.itemSize; for (let i = 0; i < a.count; i += 3) for (let j = 0; j < s; j++) { const x = a.array[(i + 1) * s + j]; a.array[(i + 1) * s + j] = a.array[(i + 2) * s + j]; a.array[(i + 2) * s + j] = x; } } }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  const n = g.attributes.position.count, col = new Float32Array(n * 3), c = mesh.material.color, uv = g.attributes.uv, tile = mesh.material.userData.tile || 0, ex = mesh.geometry.type === 'ExtrudeGeometry', f = v => .02 + .96 * Math.min(1, Math.max(0, ex ? .5 + v * 1.5 : v));
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; uv.setXY(i, (tile + f(uv.getX(i))) / 3, f(uv.getY(i))); } g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (bone >= 0) { const si = new Uint8Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = bone; sw[i * 4] = 1; } g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); } return g;
}
const usable = o => o.isMesh && o.visible && !o.material.transparent && !o.material.isMeshBasicMaterial && !o.userData.custom;
/** Collapse a rigid group (helmet, gun...) into one mesh. Parts listed in keep stay separate. */
export function flatten(group, keep = []) {
  if (!low) return group; const list = [], rel = new THREE.Matrix4(), walk = (o, m) => { for (const c of [...o.children]) { if (keep.includes(c)) continue; c.updateMatrix(); const w = m.clone().multiply(c.matrix); if (usable(c)) list.push([c, w]); walk(c, w); } }; walk(group, rel); if (!list.length) return group;
  const g = mergeGeometries(list.map(([o, m]) => prepared(o, m, -1))); for (const [o] of list) o.removeFromParent(); group.add(new THREE.Mesh(g, atlas())); return group;
}
class PartSkeleton extends THREE.Skeleton { // hidden parts collapse to nothing instead of costing a draw
  update() { super.update(); const a = this.boneMatrices; this.bones.forEach((b, i) => { for (let o = b; o && o !== this.top; o = o.parent) if (!o.visible) { a.fill(0, i * 16, i * 16 + 16); break; } }); }
}
/** Turn a whole character into one skinned mesh whose "bones" are the moving parts. */
export function bakeCharacter(root, parts) {
  if (!low) return; root.updateMatrixWorld(true); const geos = [], gone = [];
  root.traverse(o => { if (!o.isMesh || (!usable(o) && !(parts.includes(o)))) return; let p = o; while (p && !parts.includes(p)) p = p.parent; if (!p) return; for (let q = o; q !== p; q = q.parent) if (!q.visible) return; const m = new THREE.Matrix4(); for (let q = o; q !== p; q = q.parent) { q.updateMatrix(); m.premultiply(q.matrix); } geos.push(prepared(o, m, parts.indexOf(p))); gone.push(o); });
  for (const o of gone) if (parts.includes(o)) o.layers.mask = 0; else o.removeFromParent();
  const mesh = new THREE.SkinnedMesh(mergeGeometries(geos), atlas()), sk = new PartSkeleton(parts, parts.map(() => new THREE.Matrix4())); sk.top = root; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .5, 0), 1.9); root.add(mesh); root.updateMatrixWorld(true); mesh.bind(sk, mesh.matrixWorld); return mesh;
}
