// The imperative three.js scene behind the 3D showroom. React never touches three objects directly:
// it calls setProducts(), setActive() and dispose(). Imported only by the lazy 3D chunk.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildGarment, type Garment } from './garments';
import { shotAt, SPACING } from './rig';
import { colorOf, garmentKind, type LiveProduct as Product } from '@/lib/types';

export type ShowroomOptions = {
  reduced: boolean;            // prefers-reduced-motion: no idle motion, no parallax, camera snaps instead of gliding
  progress: () => number;      // scroll progress 0..1, read every frame
  onLost: () => void;          // WebGL context lost: the page switches to its non-3D layout
};
export type Showroom = { setProducts: (list: Product[]) => void; setActive: (on: boolean) => void; dispose: () => void };

type Entry = { key: string; root: THREE.Group; spin: THREE.Group; garment: Garment; baseY: number; phase: number };

const BG = '#0a1022';

function shadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,.55)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function createShowroom(canvas: HTMLCanvasElement, opts: ShowroomOptions): Showroom {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 14, 42);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 90);

  // image based light from a built-in procedural "room" (no HDR file to download)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;

  const key = new THREE.DirectionalLight('#fff1e0', 2.2); key.position.set(4, 7, 8); scene.add(key);
  const rim = new THREE.DirectionalLight('#6f8cff', 1.6); rim.position.set(-6, 3, -5); scene.add(rim);
  scene.add(new THREE.HemisphereLight('#9db4ff', '#10172e', 0.5));

  // shared pedestal pieces (one geometry/material reused by every product)
  const shared = {
    discGeo: new THREE.CylinderGeometry(2.1, 2.25, 0.22, 64),
    discMat: new THREE.MeshStandardMaterial({ color: '#151d3a', roughness: 0.35, metalness: 0.45 }),
    ringGeo: new THREE.TorusGeometry(2.1, 0.022, 8, 96),
    ringMat: new THREE.MeshBasicMaterial({ color: '#e8702a' }),
    shadowGeo: new THREE.PlaneGeometry(5.2, 5.2),
    shadowTex: shadowTexture(),
    shadowMat: null as unknown as THREE.MeshBasicMaterial,
  };
  shared.shadowMat = new THREE.MeshBasicMaterial({ map: shared.shadowTex, transparent: true, depthWrite: false });

  // drifting dust: gives the dolly camera something to parallax against
  const dustGeo = new THREE.BufferGeometry();
  const N = 520; const arr = new Float32Array(N * 3);
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) { arr[i * 3] = -14 + rnd() * (28 + SPACING * 10); arr[i * 3 + 1] = -3.5 + rnd() * 9; arr[i * 3 + 2] = -16 + rnd() * 20; }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const dustMat = new THREE.PointsMaterial({ color: '#8fa4e6', size: 0.045, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true });
  const dust = new THREE.Points(dustGeo, dustMat); dust.frustumCulled = false; scene.add(dust);

  const track = new THREE.Group(); scene.add(track);
  const entries = new Map<string, Entry>();
  let order: string[] = [];

  const entryKey = (p: Product) => `${garmentKind(p.category) ?? 'tee'}|${colorOf(p)}`;
  function buildEntry(p: Product, idx: number): Entry {
    const garment = buildGarment(garmentKind(p.category) ?? 'tee', colorOf(p));
    const root = new THREE.Group(); const spin = new THREE.Group();
    const disc = new THREE.Mesh(shared.discGeo, shared.discMat); disc.position.y = -2.35;
    const ring = new THREE.Mesh(shared.ringGeo, shared.ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = -2.23;
    const shadow = new THREE.Mesh(shared.shadowGeo, shared.shadowMat); shadow.rotation.x = -Math.PI / 2; shadow.position.y = -2.2;
    spin.add(garment.group); garment.group.position.y = 0;
    root.add(disc, ring, shadow, spin);
    track.add(root);
    return { key: entryKey(p), root, spin, garment, baseY: 0, phase: idx * 1.7 };
  }
  function drop(e: Entry) { track.remove(e.root); e.garment.dispose(); }

  let progressNow = opts.progress();
  let pointerX = 0, pointerY = 0, px = 0, py = 0;
  let width = 1, height = 1;
  let dirty = true, active = false, raf = 0, last = 0, disposed = false;

  function setProducts(list: Product[]) {
    const ids = new Set(list.map((p) => p.id));
    for (const [id, e] of entries) if (!ids.has(id)) { drop(e); entries.delete(id); }
    list.forEach((p, i) => {
      let e = entries.get(p.id);
      if (e && e.key !== entryKey(p)) { drop(e); entries.delete(p.id); e = undefined; } // category or colour changed: rebuild the model
      if (!e) { e = buildEntry(p, i); entries.set(p.id, e); }
      e.root.position.x = i * SPACING;
    });
    order = list.map((p) => p.id);
    dirty = true;
  }

  function resize() {
    const parent = canvas.parentElement;
    width = Math.max(1, parent?.clientWidth ?? canvas.clientWidth); height = Math.max(1, parent?.clientHeight ?? canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = camera.aspect < 1 ? 34 + (1 - camera.aspect) * 26 : 34; // portrait phones: widen so the garment still fits
    camera.updateProjectionMatrix();
    dirty = true;
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (canvas.parentElement) ro?.observe(canvas.parentElement);
  resize();

  const onMove = (e: PointerEvent) => { pointerX = (e.clientX / window.innerWidth) * 2 - 1; pointerY = (e.clientY / window.innerHeight) * 2 - 1; };
  if (!opts.reduced) window.addEventListener('pointermove', onMove, { passive: true });
  const onLost = (e: Event) => { e.preventDefault(); opts.onLost(); };
  canvas.addEventListener('webglcontextlost', onLost);

  function frame(now: number) {
    raf = 0;
    if (!active || disposed) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const target = opts.progress();
    const moving = Math.abs(target - progressNow) > 1e-4;
    progressNow = opts.reduced ? target : progressNow + (target - progressNow) * (1 - Math.exp(-dt * 5)); // glide
    if (!opts.reduced) { px += (pointerX - px) * (1 - Math.exp(-dt * 3)); py += (pointerY - py) * (1 - Math.exp(-dt * 3)); }

    if (!opts.reduced || dirty || moving) {
      const t = now / 1000;
      const shot = shotAt(progressNow, Math.max(1, order.length));
      camera.position.set(shot.px + px * 0.7, shot.py - py * 0.3, shot.pz);
      camera.lookAt(shot.lx, shot.ly, shot.lz);
      if (!opts.reduced) {
        let i = 0;
        for (const id of order) {
          const e = entries.get(id); if (!e) continue;
          const near = Math.max(0, 1 - Math.abs(i * SPACING - shot.px) / SPACING); // the garment in front turns toward the camera
          e.spin.rotation.y = Math.sin(t * 0.45 + e.phase) * 0.35 + (1 - near) * 0.9 * (i * SPACING < shot.px ? -1 : 1);
          e.spin.position.y = Math.sin(t * 0.9 + e.phase) * 0.07;
          i++;
        }
        dust.position.x = -shot.px * 0.12; // slow counter-drift = depth cue
      } else {
        for (const e of entries.values()) { e.spin.rotation.y = 0.18; e.spin.position.y = 0; }
      }
      renderer.render(scene, camera);
      dirty = false;
    }
    raf = requestAnimationFrame(frame);
  }

  return {
    setProducts,
    setActive(on: boolean) {
      if (on === active) return;
      active = on; last = 0;
      if (on && !raf && !disposed) { dirty = true; raf = requestAnimationFrame(frame); }
      if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    dispose() {
      disposed = true; active = false;
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('webglcontextlost', onLost);
      for (const e of entries.values()) drop(e);
      entries.clear();
      shared.discGeo.dispose(); shared.discMat.dispose(); shared.ringGeo.dispose(); shared.ringMat.dispose();
      shared.shadowGeo.dispose(); shared.shadowTex.dispose(); shared.shadowMat.dispose();
      dustGeo.dispose(); dustMat.dispose();
      envTex.dispose(); pmrem.dispose();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch { /* already gone */ }
    },
  };
}
