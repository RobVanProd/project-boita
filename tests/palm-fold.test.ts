import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Color, Vector3 } from 'three';
import { PlantGeometry } from '../src/vegetation/geometry';
import { makePalm } from '../src/vegetation/species';
import { validateGeometry } from '../src/tools/validation';

function surfaceArea(geometry: BufferGeometry): number {
  const positions = geometry.getAttribute('position'), index = geometry.index!;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let area = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(positions, index.getX(i));
    b.fromBufferAttribute(positions, index.getX(i + 1));
    c.fromBufferAttribute(positions, index.getX(i + 2));
    area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return area;
}

// Merge coincident positions before examining topology: a normal seam must not
// become a crack in the actual sheet, regardless of its vertex indexing.
function boundary(geometry: BufferGeometry): string[] {
  const positions = geometry.getAttribute('position'), index = geometry.index!;
  const point = (i: number) => [positions.getX(i), positions.getY(i), positions.getZ(i)].join(',');
  const edges = new Map<string, number>();
  for (let i = 0; i < index.count; i += 3) {
    const triangle = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    for (let k = 0; k < 3; k++) {
      const key = [point(triangle[k]), point(triangle[(k + 1) % 3])].sort().join('|');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  assert.ok([...edges.values()].every(count => count <= 2), 'leaf sheet cannot have overlapping faces');
  return [...edges].filter(([, count]) => count === 1).map(([edge]) => edge).sort();
}

test('optional pinna fold preserves the leaf boundary and creates a closed, modest-area crease', () => {
  for (const roll of [0, -.2, .3]) {
    const plain = new PlantGeometry(2), folded = new PlantGeometry(2);
    const base = new Vector3(0, .4, 0), tip = new Vector3(.15, .1, 1);
    plain.pinna(base, tip, .03, new Color('#607a3c'), roll);
    folded.pinna(base, tip, .03, new Color('#607a3c'), roll, Math.PI / 9);
    const flatGeometry = plain.build(), foldGeometry = folded.build();
    try {
      assert.deepEqual(validateGeometry(foldGeometry), []);
      assert.deepEqual(boundary(foldGeometry), boundary(flatGeometry), 'crease must not broaden or shorten the boundary');
      const ratio = surfaceArea(foldGeometry) / surfaceArea(flatGeometry);
      assert.ok(ratio > 1.03 && ratio < 1.10, `a twenty-degree crease cannot greatly inflate leaf area (${ratio})`);
      const positions = foldGeometry.getAttribute('position'), normals = foldGeometry.getAttribute('normal');
      const coincident = new Map<string, Vector3[]>();
      for (let i = 0; i < positions.count; i++) {
        const key = [positions.getX(i), positions.getY(i), positions.getZ(i)].join(',');
        const list = coincident.get(key) ?? [];
        list.push(new Vector3().fromBufferAttribute(normals, i)); coincident.set(key, list);
      }
      const creases = [...coincident.values()].filter(list => list.length === 2);
      assert.ok(creases.length >= 2, 'the central ridge needs separate face normals');
      for (const [left, right] of creases) {
        const angle = left.angleTo(right) * 180 / Math.PI;
        assert.ok(angle > 36 && angle < 44, `twenty-degree faces should meet at about forty degrees (${angle})`);
      }
    } finally { flatGeometry.dispose(); foldGeometry.dispose(); }
  }
});

test('experimental palm fold retains the trunk, crown placement and physically narrow pinnae', () => {
  for (const [seed, short] of [[500, false], [501, false], [502, true]] as const) {
    const baseline = makePalm(seed, short);
    const folded = makePalm(seed, short, { pinnaFoldRadians: Math.PI / 9 });
    try {
      assert.equal(folded.height, baseline.height);
      assert.deepEqual(folded.bark.getAttribute('position').array, baseline.bark.getAttribute('position').array);
      assert.deepEqual(boundary(folded.leaves), boundary(baseline.leaves));
      assert.deepEqual(validateGeometry(folded.leaves), []);
      const areaRatio = surfaceArea(folded.leaves) / surfaceArea(baseline.leaves);
      assert.ok(areaRatio > 1.03 && areaRatio < 1.10);
      const bend = folded.leaves.getAttribute('bend');
      assert.ok([...bend.array].every(value => Number.isFinite(value) && value >= 0 && value <= 1));
    } finally {
      for (const variant of [baseline, folded]) { variant.bark.dispose(); variant.leaves.dispose(); }
    }
  }
});
