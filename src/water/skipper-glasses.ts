import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, MeshStandardMaterial, Vector3 } from 'three';
import { batchStatic, rod } from '../world/geometry';
import { fabricMesh } from '../world/work-shirt';

/** Curved open-water glasses fitted across the scanned brow and ears in head coordinates. */
export function skipperGlasses() {
  const parts = new Group();
  const frame = new MeshStandardMaterial({ color: '#363930', roughness: 0.46 });
  const glass = new MeshStandardMaterial({
    color: '#393a31',
    roughness: 0.18,
    metalness: 0.06,
    side: DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  frame.name = 'Skipper acetate frame';
  glass.name = 'Skipper smoke lenses';
  for (const side of [-1, 1]) {
    const outline = [
      [-0.029, 0.009],
      [-0.023, 0.014],
      [-0.002, 0.016],
      [0.017, 0.014],
      [0.028, 0.008],
      [0.029, -0.001],
      [0.02, -0.012],
      [0.005, -0.015],
      [-0.013, -0.015],
      [-0.024, -0.01],
      [-0.03, -0.001],
    ];
    function point(x: number, y: number) {
      const r = 0.038 + x;
      return new Vector3(side * r, 0.003 + y, 0.105 - 7.9 * r * r + 0.17 * y + side * 0.0015);
    }
    const ring = outline.map(([x, y]) => point(x, y));
    const vertices = [...point(0, 0).toArray()],
      triangles: number[] = [];
    for (let j = 1; j <= 4; j++)
      for (const [x, y] of outline) vertices.push(...point((j * x) / 4, (j * y) / 4).toArray());
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      triangles.push(0, 1 + i, 1 + next);
      for (let j = 1; j < 4; j++) {
        const a = 1 + (j - 1) * n + i,
          b = 1 + (j - 1) * n + next;
        triangles.push(a, a + n, b, b, a + n, b + n);
      }
      rod(parts, ring[i], ring[next], i < 5 ? 0.0019 : 0.0013, frame, i < 5 ? 0.0019 : 0.0013, 8);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geo.setIndex(triangles);
    geo.computeVertexNormals();
    fabricMesh(parts, geo, glass);
    const temple = [
      point(0.028, 0.008),
      new Vector3(side * 0.069, 0.012, 0.046),
      new Vector3(side * 0.074, 0.015, 0.004),
      new Vector3(side * 0.075, 0.009, -0.017),
      new Vector3(side * 0.071, 0, -0.032),
    ];
    for (let i = 0; i < temple.length - 1; i++) rod(parts, temple[i], temple[i + 1], 0.0025, frame, 0.002, 8);
  }
  rod(parts, new Vector3(-0.01, 0.012, 0.103), new Vector3(0.01, 0.012, 0.103), 0.0021, frame);
  return batchStatic(parts);
}
