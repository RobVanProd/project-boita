import assert from 'node:assert/strict';
import test from 'node:test';
import { DataUtils, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { layout } from '../src/world/layout';
import { buildTerrainTiles } from '../src/world/terrain-grid';
import { buildShoreBed } from '../src/water/shore-bed';

test('the foreshore field follows the actual graded sand above and below the contact', () => {
  const tiles = buildTerrainTiles(layout, 520, 660, 400, 400, -8, 0);
  const survey = buildShoreBed(layout, tiles);
  const material = new MeshBasicMaterial();
  const meshes = tiles.map(geometry => new Mesh(geometry,material));
  const ray = new Raycaster(), down = new Vector3(0,-1,0);
  try {
    for (const z of [-250, -93.5, -31, -27.5, 0, 70.5, 181, 257]) {
      const contact = survey.contact(z);
      assert.ok(Math.abs(survey.bed(contact,z)) < .001);
      assert.ok(survey.bed(contact-.025,z) > 0 && survey.bed(contact+.025,z) < 0);
      for (const offset of [-3.25, -.5, 0, 1.25, 4]) {
        // Test at texture sample centres. The independent ray hits the submitted triangle.
        const x = Math.round((layout.shoreX(z)+offset)/survey.spacing)*survey.spacing;
        ray.set(new Vector3(x,5,z),down);
        const hit = ray.intersectObjects(meshes,false)[0];
        assert.ok(hit);
        const ix = Math.round((x-survey.minX)/survey.spacing);
        const iz = Math.round((z-survey.minZ)/survey.spacing);
        const gpu = DataUtils.fromHalfFloat(survey.texture.image.data![iz*survey.width+ix]);
        assert.ok(Math.abs(gpu-hit.point.y)<.001, 'R16F should retain the terrain elevation to within 1 mm');
      }
    }
    assert.ok(survey.bed(layout.shoreX(-31)-.43,-31)<-.05, 'formerly exposed shallow bed');
    assert.ok(survey.bed(layout.shoreX(-27.5)-.43,-27.5)>.04, 'emergent shoulder beside the rock');
  } finally {
    survey.texture.dispose();
    material.dispose();
    for (const geometry of tiles) geometry.dispose();
  }
});
