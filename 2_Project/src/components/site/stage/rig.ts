// Camera rig for the 3D showroom. Pure maths, no three.js import, so it is unit tested in plain Node
// (server-free): see e2e/rig.test.mjs. `progress` is the scroll position through the showroom, 0..1.
export const SPACING = 6.2;   // distance between two garments on the track
export const BASE_Z = 9.6;    // resting camera distance from the garment
export const PULL = 3.6;      // how far the camera pulls back between two garments (the "dolly")
export const REST_Y = 0.55;

export type Shot = { px: number; py: number; pz: number; lx: number; ly: number; lz: number; index: number; t: number };

export const clamp01 = (n: number) => (n > 0 ? (n < 1 ? n : 1) : 0); // NaN and -0 become 0
export const smooth = (t: number) => { const c = clamp01(t); return c * c * (3 - 2 * c); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where the camera is and what it looks at, for scroll `progress` over `count` garments. */
export function shotAt(progress: number, count: number): Shot {
  const n = Math.max(1, Math.floor(count));
  const f = clamp01(progress) * (n - 1);
  const i = Math.min(Math.floor(f), Math.max(0, n - 2));
  const raw = n === 1 ? 0 : f - i;
  const t = smooth(raw);
  const x = n === 1 ? 0 : lerp(i * SPACING, (i + 1) * SPACING, t);
  const arc = Math.sin(Math.PI * t); // 0 at each garment, 1 half-way between
  return {
    px: x + (n === 1 ? 0 : (t - 0.5) * 0.6 * arc), py: REST_Y + 0.35 * arc, pz: BASE_Z + PULL * arc,
    lx: x, ly: 0.05, lz: 0,
    index: n === 1 ? 0 : Math.min(n - 1, Math.round(f)), t,
  };
}

/** Scroll progress (0..1) of a tall section: 0 when its top reaches the viewport top, 1 when its bottom reaches the viewport bottom. */
export function sectionProgress(rectTop: number, rectHeight: number, viewportHeight: number): number {
  const travel = rectHeight - viewportHeight;
  return travel <= 0 ? 0 : clamp01(-rectTop / travel);
}

/** Progress that centres garment `index` (used by the Previous / Next buttons). */
export const progressForIndex = (index: number, count: number) => (count <= 1 ? 0 : clamp01(index / (count - 1)));

/** Colour for the contrast stitching: brand orange, unless the garment itself is orange-ish. */
export function stitchColor(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#e8702a';
  const n = parseInt(m[1], 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max === min) return '#e8702a';
  const d = max - min;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const orangey = h >= 8 && h <= 50 && max > 110 && d / max > 0.35;
  return orangey ? '#ffffff' : '#e8702a';
}
