// Plain-Node tests for the showroom camera maths. Run: node --test e2e/rig.test.mjs
// (needs Node >= 22.18 which strips TypeScript types, or run through `npx tsx --test e2e/rig.test.mjs`)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shotAt, sectionProgress, progressForIndex, stitchColor, SPACING, BASE_Z } from '../src/components/site/stage/rig.ts';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ~ ${b}`);

test('camera sits in front of each garment at its own progress', () => {
  for (const n of [2, 3, 5]) for (let i = 0; i < n; i++) {
    const s = shotAt(progressForIndex(i, n), n);
    assert.equal(s.index, i); near(s.px, i * SPACING, 1e-6); near(s.lx, i * SPACING, 1e-6); near(s.pz, BASE_Z, 1e-6);
  }
});
test('dolly: camera pulls back between two garments and is continuous', () => {
  const mid = shotAt(0.25, 3); assert.ok(mid.pz > BASE_Z + 3);
  let prev = shotAt(0, 3);
  for (let k = 1; k <= 400; k++) { const s = shotAt(k / 400, 3); assert.ok(Math.abs(s.px - prev.px) < 0.2 && Math.abs(s.pz - prev.pz) < 0.2, `jump at ${k}`); prev = s; }
});
test('active index switches at the half-way point', () => {
  assert.equal(shotAt(0.24, 3).index, 0); assert.equal(shotAt(0.26, 3).index, 1); assert.equal(shotAt(1, 3).index, 2);
});
test('empty, single and out-of-range inputs never produce NaN', () => {
  for (const [p, n] of [[0, 0], [0.5, 1], [-3, 4], [9, 4], [Number.NaN, 3]]) {
    const s = shotAt(p, n); for (const v of Object.values(s)) assert.ok(Number.isFinite(v), `${p},${n}`);
  }
});
test('sectionProgress maps scroll position to 0..1', () => {
  assert.equal(sectionProgress(100, 3000, 800), 0); assert.equal(sectionProgress(0, 3000, 800), 0);
  near(sectionProgress(-1100, 3000, 800), 0.5); assert.equal(sectionProgress(-5000, 3000, 800), 1); assert.equal(sectionProgress(0, 600, 800), 0);
});
test('stitch colour avoids orange-on-orange', () => {
  assert.equal(stitchColor('#2b3f7a'), '#e8702a'); assert.equal(stitchColor('#e8702a'), '#ffffff'); assert.equal(stitchColor('nope'), '#e8702a'); assert.equal(stitchColor('#ffffff'), '#e8702a');
});
