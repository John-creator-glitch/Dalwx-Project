// Procedural 3D garments (no model files to download): every piece is real geometry built from the garment's
// flat pattern outline. The outline is smoothed, extruded with a rounded bevel (the "puffed fabric" look), given
// soft wrinkles, then dressed with the details that make each garment recognisable (hood, pocket, waistband...).
// Imported only by the lazy 3D chunk. Colour comes from the product, so the model follows what staff set in /admin/products.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stitchColor } from './rig';

export type GarmentKind = 'hoodie' | 'tee' | 'jeans';
export type Garment = { group: THREE.Group; height: number; dispose: () => void };
type P = [number, number];

/** Chaikin corner cutting on a closed polygon: turns a rough pattern outline into a soft cloth silhouette. */
export function chaikin(pts: P[], rounds = 2): P[] {
  let p = pts;
  for (let r = 0; r < rounds; r++) {
    const out: P[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    p = out;
  }
  return p;
}
/** Points along a quadratic curve (used for necklines and curved seams). Excludes the start point. */
export function curve(a: P, c: P, b: P, steps = 8): P[] {
  const out: P[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return out;
}

function fabricTexture(kind: 'denim' | 'knit' | 'fleece'): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  if (kind === 'denim') { // diagonal twill
    g.strokeStyle = '#b4b4b4'; g.lineWidth = 3;
    for (let i = -128; i < 256; i += 8) { g.beginPath(); g.moveTo(i, 128); g.lineTo(i + 128, 0); g.stroke(); }
    g.strokeStyle = '#5c5c5c'; g.lineWidth = 1;
    for (let i = -128; i < 256; i += 8) { g.beginPath(); g.moveTo(i + 4, 128); g.lineTo(i + 132, 0); g.stroke(); }
  } else if (kind === 'knit') { // jersey: tiny columns of "v" stitches
    g.strokeStyle = '#a8a8a8'; g.lineWidth = 2;
    for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 4, y + 7); g.lineTo(x + 8, y); g.stroke(); }
  } else { // fleece: soft speckle
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) { const v = 100 + Math.floor(rnd() * 90); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(rnd() * 128, rnd() * 128, 2, 2); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 7);
  return t;
}

type Ctx = { mats: THREE.Material[]; geos: THREE.BufferGeometry[]; texs: THREE.Texture[] };
const track = <T extends THREE.BufferGeometry>(ctx: Ctx, g: T) => (ctx.geos.push(g), g);

function cloth(ctx: Ctx, color: string, tex: THREE.Texture, opts: { rough?: number; sheen?: number; bump?: number } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: opts.rough ?? 0.9, metalness: 0, bumpMap: tex, bumpScale: opts.bump ?? 0.9,
    sheen: opts.sheen ?? 0.7, sheenRoughness: 0.55, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35),
  });
  ctx.mats.push(m); return m;
}

/** Outline -> soft, puffed, lightly wrinkled solid with smooth normals and planar UVs. */
export function softSolid(outline: P[], opts: { depth: number; bevel: number; wrinkle?: number; rounds?: number }): THREE.BufferGeometry {
  const { depth, bevel, wrinkle = 0.04, rounds = 2 } = opts;
  const shape = new THREE.Shape(chaikin(outline, rounds).map(([x, y]) => new THREE.Vector2(x, y)));
  let g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 6, curveSegments: 1, steps: 1 });
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4); // shared vertices -> smooth shading instead of faceted extrusion walls
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const side = z > depth / 2 ? 1 : -1;
    const w = (Math.sin(x * 2.3 + y * 1.1) + Math.sin(y * 4.1 - x * 1.7) * 0.7) * 0.5 * wrinkle;
    pos.setZ(i, z + side * w);
    uv[i * 2] = x; uv[i * 2 + 1] = y;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.translate(0, 0, -depth / 2);
  return g;
}

/** Dashed contrast stitching along a 3D path, as one InstancedMesh. */
function stitches(ctx: Ctx, group: THREE.Group, pts: THREE.Vector3[], color: string) {
  const path = new THREE.CatmullRomCurve3(pts);
  const count = Math.max(6, Math.round(path.getLength() / 0.115));
  const geo = track(ctx, new THREE.BoxGeometry(0.07, 0.026, 0.026));
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 }); ctx.mats.push(mat);
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D(); const axis = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    dummy.position.copy(path.getPointAt(t));
    dummy.quaternion.setFromUnitVectors(axis, path.getTangentAt(t).normalize());
    dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false; // instances sit far from the geometry's own origin
  group.add(mesh);
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mesh = (ctx: Ctx, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => { ctx.geos.push(geo); const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
const tube = (ctx: Ctx, pts: THREE.Vector3[], r: number, mat: THREE.Material) => mesh(ctx, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, r, 8, false), mat);
const darker = (hex: string, k = 0.78) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

function tee(ctx: Ctx, group: THREE.Group, hex: string) {
  const tex = fabricTexture('knit'); ctx.texs.push(tex);
  const mat = cloth(ctx, hex, tex, { bump: 0.5, sheen: 0.5 });
  const neck = curve([0.55, 1.5], [0, 0.72], [-0.55, 1.5], 8);
  const outline: P[] = [[-0.55, 1.5], [-1.25, 1.38], [-2.25, 0.5], [-1.95, 0.02], [-1.32, 0.38], [-1.32, -1.6], [1.32, -1.6], [1.32, 0.38], [1.95, 0.02], [2.25, 0.5], [1.25, 1.38], [0.55, 1.5], ...neck.slice(0, -1)];
  const body = mesh(ctx, softSolid(outline, { depth: 0.42, bevel: 0.26, wrinkle: 0.04 }), mat);
  group.add(body);
  const zf = 0.42 / 2 + 0.26 + 0.02;
  const ribMat = cloth(ctx, darker(hex, 0.9), tex, { bump: 0.3 });
  group.add(tube(ctx, [v3(-0.58, 1.5, zf - 0.1), v3(-0.3, 0.9, zf - 0.04), v3(0, 0.76, zf), v3(0.3, 0.9, zf - 0.04), v3(0.58, 1.5, zf - 0.1)], 0.075, ribMat)); // collar
  const sc = stitchColor(hex);
  stitches(ctx, group, [v3(-1.2, -1.42, zf + 0.02), v3(0, -1.44, zf + 0.04), v3(1.2, -1.42, zf + 0.02)], sc); // hem
  stitches(ctx, group, [v3(-2.15, 0.2, zf - 0.12), v3(-1.7, 0.16, zf - 0.08)], sc);
  stitches(ctx, group, [v3(2.15, 0.2, zf - 0.12), v3(1.7, 0.16, zf - 0.08)], sc);
}

function hoodie(ctx: Ctx, group: THREE.Group, hex: string) {
  const tex = fabricTexture('fleece'); ctx.texs.push(tex);
  const mat = cloth(ctx, hex, tex, { rough: 1, sheen: 0.9, bump: 0.7 });
  const outline: P[] = [[-0.62, 1.5], [-1.3, 1.36], [-2.05, 0.2], [-2.4, -1.55], [-1.85, -1.62], [-1.5, -0.2], [-1.4, -0.45], [-1.4, -1.75], [1.4, -1.75], [1.4, -0.45], [1.5, -0.2], [1.85, -1.62], [2.4, -1.55], [2.05, 0.2], [1.3, 1.36], [0.62, 1.5], [0, 1.3]];
  const depth = 0.5, bevel = 0.3;
  group.add(mesh(ctx, softSolid(outline, { depth, bevel, wrinkle: 0.05 }), mat));
  const zf = depth / 2 + bevel;
  // hood: a squashed sphere cap behind the neck, with a thick rim around the face opening
  const hood = mesh(ctx, new THREE.SphereGeometry(1.0, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.68), mat, 0, 1.52, -0.28);
  hood.scale.set(1.12, 1.0, 0.85); hood.rotation.x = -0.35; group.add(hood);
  const rim = mesh(ctx, new THREE.TorusGeometry(0.72, 0.15, 14, 40, Math.PI * 1.15), mat, 0, 1.3, zf - 0.22);
  rim.rotation.set(0.15, 0, -Math.PI * 0.075); rim.scale.set(1, 1.1, 0.8); group.add(rim); // top arc of the ring = the face opening
  // kangaroo pocket
  const pocket = mesh(ctx, softSolid([[-0.98, -0.5], [0.98, -0.5], [1.22, -1.28], [-1.22, -1.28]], { depth: 0.06, bevel: 0.07, wrinkle: 0.015, rounds: 2 }), cloth(ctx, darker(hex, 0.9), tex, { rough: 1, sheen: 0.8 }), 0, 0, zf + 0.09);
  group.add(pocket);
  // drawstrings
  const cord = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.7 }); ctx.mats.push(cord);
  for (const sx of [-1, 1]) {
    group.add(tube(ctx, [v3(sx * 0.2, 1.02, zf + 0.12), v3(sx * 0.24, 0.62, zf + 0.12), v3(sx * 0.2, 0.18, zf + 0.12)], 0.03, cord));
    group.add(mesh(ctx, new THREE.CylinderGeometry(0.045, 0.045, 0.14, 10), cord, sx * 0.2, 0.12, zf + 0.12));
  }
  // ribbed hem and cuffs
  const rib = cloth(ctx, darker(hex, 0.86), tex, { rough: 1, sheen: 0.6, bump: 0.3 });
  group.add(mesh(ctx, softSolid([[-1.46, -1.62], [1.46, -1.62], [1.46, -1.9], [-1.46, -1.9]], { depth: 0.46, bevel: 0.28, wrinkle: 0.02, rounds: 1 }), rib));
  const sc = stitchColor(hex);
  stitches(ctx, group, [v3(-0.9, -0.55, zf + 0.17), v3(0.9, -0.55, zf + 0.17)], sc);
  stitches(ctx, group, [v3(-1.1, -1.2, zf + 0.17), v3(-0.95, -0.56, zf + 0.17)], sc);
  stitches(ctx, group, [v3(1.1, -1.2, zf + 0.17), v3(0.95, -0.56, zf + 0.17)], sc);
}

function jeans(ctx: Ctx, group: THREE.Group, hex: string) {
  const tex = fabricTexture('denim'); ctx.texs.push(tex);
  const mat = cloth(ctx, hex, tex, { rough: 0.92, sheen: 0.25, bump: 1.1 });
  const outline: P[] = [[-1.12, 1.7], [1.12, 1.7], [1.26, 0.55], [1.08, -1.9], [0.17, -1.9], [0.05, -0.12], [-0.05, -0.12], [-0.17, -1.9], [-1.08, -1.9], [-1.26, 0.55]];
  const depth = 0.34, bevel = 0.2;
  group.add(mesh(ctx, softSolid(outline, { depth, bevel, wrinkle: 0.035, rounds: 2 }), mat));
  const zf = depth / 2 + bevel;
  const band = cloth(ctx, darker(hex, 0.82), tex, { rough: 0.9, sheen: 0.2, bump: 0.8 });
  group.add(mesh(ctx, softSolid([[-1.15, 1.72], [1.15, 1.72], [1.15, 1.42], [-1.15, 1.42]], { depth: depth + 0.04, bevel: bevel + 0.01, wrinkle: 0.01, rounds: 1 }), band));
  const sc = stitchColor(hex);
  stitches(ctx, group, [v3(0, 1.4, zf + 0.03), v3(0.02, 0.7, zf + 0.04), v3(0.14, 0.15, zf + 0.04), v3(0.04, -0.1, zf + 0.03)], sc); // fly
  for (const sx of [-1, 1]) {
    stitches(ctx, group, [v3(sx * 1.05, 1.4, zf + 0.04), v3(sx * 0.82, 0.98, zf + 0.05), v3(sx * 0.46, 0.72, zf + 0.05)], sc); // front pocket
    stitches(ctx, group, [v3(sx * 1.0, -1.74, zf - 0.02), v3(sx * 0.6, -1.76, zf - 0.02)], sc); // hem
  }
  stitches(ctx, group, [v3(-0.6, 1.58, zf + 0.04), v3(0.6, 1.58, zf + 0.04)], sc);
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a45c', metalness: 0.85, roughness: 0.35 }); ctx.mats.push(brass);
  const button = mesh(ctx, new THREE.CylinderGeometry(0.09, 0.09, 0.05, 20), brass, 0, 1.4, zf + 0.06);
  button.rotation.x = Math.PI / 2; group.add(button);
  for (const sx of [-1, 1]) {
    const r = mesh(ctx, new THREE.SphereGeometry(0.035, 10, 8), brass, sx * 0.48, 0.72, zf + 0.06); group.add(r);
  }
  for (const x of [-0.95, -0.5, 0.5, 0.95]) group.add(mesh(ctx, new THREE.BoxGeometry(0.1, 0.34, 0.05), band, x, 1.62, zf + 0.04)); // belt loops
}

export const TARGET_HEIGHT = 3.7;

/** Builds one garment, centred on its origin, TARGET_HEIGHT units tall. `dispose()` frees every GPU resource it created. */
export function buildGarment(kind: GarmentKind, hex: string): Garment {
  const ctx: Ctx = { mats: [], geos: [], texs: [] };
  const group = new THREE.Group();
  const safeHex = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#2b3f7a';
  if (kind === 'tee') tee(ctx, group, safeHex); else if (kind === 'jeans') jeans(ctx, group, safeHex); else hoodie(ctx, group, safeHex);
  const box = new THREE.Box3().setFromObject(group);
  const height = box.max.y - box.min.y;
  group.position.y = -(box.max.y + box.min.y) / 2; // centre vertically
  const holder = new THREE.Group(); holder.add(group);
  const scale = TARGET_HEIGHT / (height || TARGET_HEIGHT); // every garment is shown at the same height
  holder.scale.setScalar(scale);
  return {
    group: holder, height: TARGET_HEIGHT,
    dispose() { ctx.geos.forEach((g) => g.dispose()); ctx.mats.forEach((m) => m.dispose()); ctx.texs.forEach((t) => t.dispose()); },
  };
}
