import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, MeshStandardMaterial, Triangle, Vector3 } from 'three';
import { createSkipper } from '../src/water/skipper';
import { helmWheel } from '../src/water/helm-wheel';
import grip from '../src/world/driver-grip.json';

test('the seated operator braces both feet and grips the launch helm with every digit through a head turn', () => {
  const { group, head } = createSkipper();
  const wheel = helmWheel(new MeshStandardMaterial());
  const wheelPositions = wheel.geometry.getAttribute('position'),
    wheelIndices = wheel.geometry.index!;
  const triangles: Triangle[] = [];
  for (let i = 0; i < wheelIndices.count; i += 3) {
    const vertex = (j: number) => new Vector3().fromBufferAttribute(wheelPositions, wheelIndices.getX(j));
    triangles.push(new Triangle(vertex(i), vertex(i + 1), vertex(i + 2)));
  }
  const arms = group.getObjectByName('Skipper forearms and hands on the helm') as Mesh;
  const positions = arms.geometry.getAttribute('position');
  // One pad per digit from the MakeHuman source topology. The hand starts on the
  // other side of the noncircular helm section, so the closest vertex can differ.
  const digits = [
    [1987, 206, 452, 712, 785],
    [1989, 250, 452, 712, 809],
  ];
  for (const yaw of [-0.28, 0.43]) {
    head.rotation.set(0.045, yaw, -0.085);
    group.updateMatrixWorld(true);
    for (const [hand, indices] of digits.entries())
      for (const i of indices) {
        const vertex = new Vector3().fromBufferAttribute(positions, grip.blend.length * hand + i);
        wheel.worldToLocal(arms.localToWorld(vertex));
        const closest = new Vector3();
        const distance = Math.min(
          ...triangles.map((tri) => tri.closestPointToPoint(vertex, closest).distanceTo(vertex)),
        );
        assert.ok(distance < 0.0015, 'Expected padded finger contact, measured ' + distance + ' metres');
      }
  }
  const body = group.getObjectByName('Twill, woven flotation cover and webbing') as Mesh;
  let seat = Infinity;
  const cloth = body.geometry.getAttribute('position');
  for (let i = 0; i < cloth.count; i++) {
    if (cloth.getZ(i) < -0.815 && cloth.getZ(i) > -1.05 && Math.abs(cloth.getX(i) - 0.09) < 0.17)
      seat = Math.min(seat, cloth.getY(i));
  }
  assert.ok(seat >= 0.978 && seat <= 0.981, 'Expected thighs to rest on the .98 m seat');
  const soles = (group.getObjectByName('Work shoe rubber') as Mesh).geometry.getAttribute('position');
  for (const side of [-1, 1]) {
    let floor = Infinity;
    for (let i = 0; i < soles.count; i++)
      if ((soles.getX(i) - 0.09) * side > 0.03) floor = Math.min(floor, soles.getY(i));
    assert.ok(Math.abs(floor - 0.36) < 0.008, 'Expected a braced shoe on the .36 m cockpit floor');
  }
});
