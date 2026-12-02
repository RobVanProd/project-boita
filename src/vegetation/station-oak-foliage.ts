import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { seededRandom } from '../core/random';

const originals = new WeakMap<BufferGeometry, BufferGeometry>();
export const stationSprigGuides = (geometry: BufferGeometry) => originals.get(geometry) ?? geometry;

/** Two folded, divergent shoots share each woody terminal. Each atlas tile
 * contains photographed blades 21–39 pixels long in a 512-pixel spray. */
export function stationFoliage(guides: BufferGeometry, height: number, woodland = false) {
  const rng = seededRandom(801671),
    source = guides.attributes.position,
    color = guides.attributes.color;
  const count = source.count / 5,
    positions: number[] = [],
    colors: number[] = [],
    uvs: number[] = [],
    bends: number[] = [],
    indices: number[] = [];
  const columns = woodland ? 2 : 3;
  for (let i = 0; i < count; i++) {
    const get = (j: number) => new Vector3().fromBufferAttribute(source, 4 * i + j);
    const right = get(1).sub(get(0)),
      along = get(3).sub(get(0));
    const root = new Vector3().fromBufferAttribute(source, 4 * count + i);
    const heightScale = along.length(),
      width = right.length();
    along.normalize();
    right.normalize();
    const shade = Math.min(1.12, 0.55 + color.getY(4 * i) * 3);
    for (let wing = 0; wing < 2; wing++) {
      const dir = along.clone(),
        lateral = right.clone();
      if (wing) {
        lateral.applyAxisAngle(dir, (0.92 + 0.46 * rng()) * (i % 2 === 0 ? 1 : -1));
        dir.addScaledVector(right, (rng() > 0.5 ? 1 : -1) * (0.3 + 0.38 * rng())).normalize();
        lateral.addScaledVector(dir, -lateral.dot(dir)).normalize();
      }
      const face = lateral.clone().cross(dir).normalize();
      const span = (wing ? 0.78 : 1) * width,
        lift = (wing ? 0.82 : 1) * heightScale;
      const tile = (i + wing + Math.floor(rng() * 3)) % 4,
        first = positions.length / 3;
      for (let y = 0; y < 3; y++)
        for (let x = 0; x < columns; x++) {
          const u = x / (columns - 1),
            v = y * 0.5;
          const p = root
            .clone()
            .addScaledVector(lateral, (u - 0.5) * span)
            .addScaledVector(dir, (v - 7 / 512) * lift)
            .addScaledVector(face, (0.09 * Math.sin(Math.PI * v) - 0.08 * Math.abs(2 * u - 1) * v) * lift);
          positions.push(...p.toArray());
          colors.push(shade, shade, shade);
          bends.push(Math.max(0, Math.min(1, p.y / height)));
          uvs.push(((tile % 2) + u) / 2, (1 - Math.floor(tile / 2) + v) / 2);
        }
      for (let y = 0; y < 2; y++)
        for (let x = 0; x < columns - 1; x++) {
          const a = first + y * columns + x;
          indices.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns);
        }
    }
  }
  const geom = new BufferGeometry();
  geom.setIndex(indices);
  for (const [k, d, s] of [
    ['position', positions, 3],
    ['color', colors, 3],
    ['uv', uvs, 2],
    ['bend', bends, 1],
  ] as const)
    geom.setAttribute(k, new Float32BufferAttribute(d, s));
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  geom.userData.stationSprigs = !woodland;
  originals.set(geom, guides);
  geom.addEventListener('dispose', () => guides.dispose());
  return geom;
}
