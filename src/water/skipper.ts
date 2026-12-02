import {
  BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Seated launch operator. Measurements and axes are in the boat's local frame. */
export function createSkipper() {
  const group = new Group(); group.name = 'Launch skipper'; group.userData.assetId = 'biota-launch-skipper';
  type Point = [number, number, number];
  const parts: BufferGeometry[] = [];
  const skin = '#aa7857', shirt = '#8ea7a4', vest = '#b7703e', straps = '#414540', canvas = '#5c655e', sole = '#403d33';
  const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: .87 });
  function add(geometry: BufferGeometry, tint: string) {
    const tone = new Color(tint);
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) tone.toArray(colors, i);
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    parts.push(geometry);
  }
  function shape(center: Point, radii: Point, tint: string, lean = 0) {
    const geometry = new SphereGeometry(1, 16, 12);
    geometry.scale(...radii).rotateX(lean).translate(...center); add(geometry, tint);
  }
  function limb(start: Point, end: Point, upper: number, lower: number, tint: string) {
    const a = new Vector3(...start), b = new Vector3(...end), d = b.clone().sub(a);
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize());
    const geometry = new CylinderGeometry(lower, upper, d.length(), 12);
    geometry.applyMatrix4(new Matrix4().compose(a.lerp(b, .5), q, new Vector3(1, 1, 1)));
    add(geometry, tint);
  }
  function assemble(name: string) {
    const mesh = new Mesh(mergeGeometries(parts), cloth); mesh.name = name;
    parts.forEach(g => g.dispose()); parts.length = 0;
    mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh;
  }
  // Seat top .98m, sole .36m, wheel centre at (.16, 1.31, -.35).
  shape([.09, 1.045, -.925], [.174, .083, .14], canvas);
  shape([.09, 1.306, -.88], [.203, .284, .139], shirt, .13);
  shape([.09, 1.324, -.872], [.209, .231, .151], vest, .13);
  shape([.09, 1.253, -.886], [.211, .026, .154], straps, .13);
  for (const side of [-1, 1]) {
    const hip: Point = [.09 + side * .098, 1.055, -.915];
    const knee: Point = [.09 + side * .145, .93, -.53];
    const ankle: Point = [.09 + side * .173, .445, -.625];
    limb(hip, knee, .095, .083, canvas);
    shape(knee, [.083, .08, .078], canvas);
    limb(knee, ankle, .074, .044, canvas);
    shape([ankle[0], .416, -.572], [.068, .061, .125], sole);
    const shoulder: Point = [.09 + side * .158, 1.495, -.855];
    const elbow: Point = [.09 + side * .23, 1.275, -.672];
    const wrist: Point = [.16 + side * .12, 1.367, -.38];
    limb(shoulder, elbow, .072, .055, shirt);
    shape(shoulder, [.068, .067, .069], shirt);
    limb(elbow, wrist, .048, .029, skin);
    shape(elbow, [.048, .05, .048], skin);
    shape(wrist, [.034, .046, .039], skin);
  }
  limb([.09, 1.50, -.838], [.09, 1.635, -.815], .058, .05, skin);
  assemble('Fitted workwear, flotation vest and boots');
  // The cap and features turn together about the neck.
  shape([0, .113, .003], [.09, .125, .099], skin);
  shape([0, .113, .093], [.023, .028, .025], skin);
  shape([0, .182, -.002], [.095, .068, .101], '#455345');
  shape([0, .161, .085], [.094, .009, .076], '#455345', .055);
  for (const side of [-1, 1]) {
    shape([side * .087, .107, -.005], [.014, .025, .017], skin);
    shape([side * .039, .137, .089], [.033, .015, .012], '#45483d');
  }
  const head = assemble('Skipper in a canvas cap');
  head.position.set(.09, 1.605, -.814);
  return {group, head};
}
