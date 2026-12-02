import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { roadsideDonors } from '../src/atmosphere/reflection-donors';

test('probe retains the same transformed, coloured placements when vegetation cells are regrouped', () => {
  const shape = new BoxGeometry(2, 2, 2), material = new MeshBasicMaterial();
  function survey(partitions: number[][]) {
    const root = new Group();
    root.position.x = 10;
    for (const xs of partitions) {
      const mesh = new InstancedMesh(shape, material, xs.length);
      mesh.name = 'live oak';
      xs.forEach((x, i) => {
        mesh.setMatrixAt(i, new Matrix4().makeScale(2, 1, 1).setPosition(x, 0, 0));
        mesh.setColorAt(i, new Color(x / 100, .5, .25));
      });
      root.add(mesh);
    }
    return roadsideDonors([root], new Vector3(10, 0, 0), 10);
  }
  const [a] = survey([[80, 13], [0, 0]]);
  const [b] = survey([[0], [13, 0, 80]]);
  assert(a instanceof InstancedMesh && b instanceof InstancedMesh);
  assert.equal(a.count, 3); // includes the scaled geometry crossing the boundary and both zero placements.
  assert.deepEqual(a.instanceMatrix.array, b.instanceMatrix.array);
  assert.deepEqual(a.instanceColor!.array, b.instanceColor!.array);
  assert.deepEqual(Array.from(a.instanceMatrix.array).filter((_, i) => i % 16 === 12), [10,10,23]);
  assert.equal(a.instanceColor!.getX(2), Math.fround(.13));
});

test('probe respects geometry bounds for single meshes and skips grass cells and transparent scenery', () => {
  const root = new Group(), shape = new BoxGeometry(), material = new MeshBasicMaterial();
  const near = new Mesh(shape, material), far = near.clone(), grass = near.clone();
  far.position.x = 20;
  grass.userData.grassCell = true;
  root.add(near, far, grass, new Mesh(shape, new MeshBasicMaterial({transparent:true})));
  assert.deepEqual(roadsideDonors([root], new Vector3(), 2), [near]);
});
