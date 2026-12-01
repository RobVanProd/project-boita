import {
  CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4,
  Quaternion, RepeatWrapping, SRGBColorSpace, Vector3,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, float, Fn, positionLocal, positionPrevious, sin, uniform, vec3 } from 'three/tsl';
import type { AssetRecord, EnvironmentState, WorldLayout, WorldSystem } from '../core/types';
import { seededRandom } from '../core/random';
import { makeBroadleaf, makeGrass, makePalm } from './species';
import type { PlantVariant } from './species';
import { ThinLeafMaterial } from './material';
import { createLeafClusterTexture, LEAF_ALPHA_THRESHOLD } from './textures';
import { GRASS_CELL_SIZE, partitionGrassCells, scatterGrass } from './grass';
import { createDetailedTreeBatches, detailedTreePlacements } from './detailed-trees';
import { treeAssetStatus } from './licensed-tree';
import { staticInstancePreviousPosition } from '../renderer/instance-motion';

interface Placement { x: number; z: number; angle: number; scale: number }

export function createVegetation(layout: WorldLayout): WorldSystem {
  const group = new Group(); group.name = 'Coastal vegetation';
  const random = seededRandom(layout.seed + 347);
  const clock = uniform(0), wind = uniform(1), previousClock = uniform(0), previousWind = uniform(1);
  const weight = attribute('bend', 'float');
  function windPosition(grass = false) {
    return Fn(() => {
      // r181.2's generated POSITION sub-build runs before instanceMatrix even
      // though setupPosition() lists instancing first. Wind is prototype-local:
      // its direction/scale follows each plant's fixed instance transform.
      const base = positionLocal.toVar();
      const phase = base.x.mul(.048).add(base.z.mul(.029));
      const displacement = (timeNode: typeof clock, windNode: typeof wind) => {
        const primary = sin(timeNode.mul(.72).add(phase)).mul(weight.mul(weight)).mul(windNode).mul(.22);
        const flutter = sin(timeNode.mul(2.13).add(base.x.mul(1.3)).add(base.z.mul(.7))).mul(weight).mul(windNode).mul(.025);
        return grass ? vec3(primary.mul(.32).add(flutter), 0, primary.mul(.18))
          : vec3(primary.add(flutter), 0, primary.mul(.37).add(flutter.mul(.5)));
      };
      // Apply the same fixed instance transform to the previous deformation.
      // Without it, stationary plants report large false motion and TRAA pulls
      // unrelated sky/ground history into their leaves.
      positionPrevious.assign(staticInstancePreviousPosition(base.add(displacement(previousClock, previousWind))));
      return base.add(displacement(clock, wind));
    })();
  }

  const barkMaterial = new MeshStandardNodeMaterial({ color: '#ffffff', roughness: .94, vertexColors: true });
  barkMaterial.positionNode = windPosition();
  const leafParameters = { color: '#ffffff', roughness: .84, metalness: 0, side: DoubleSide, vertexColors: true, ior: 1.46, specularIntensity: .65 };
  const leafMaterial = new ThinLeafMaterial(leafParameters, .00023);
  leafMaterial.positionNode = windPosition();
  const palmMaterial = new ThinLeafMaterial(leafParameters, .00028); palmMaterial.positionNode = windPosition();
  const grapeMaterial = new ThinLeafMaterial(leafParameters, .00042); grapeMaterial.positionNode = windPosition();
  const grassMaterial = new ThinLeafMaterial({ ...leafParameters, roughness: .95 }, .00016);
  grassMaterial.positionNode = windPosition(true);
  const oakTexture = createLeafClusterTexture(51017), grapeTexture = createLeafClusterTexture(51018, true);
  for (const [material, texture] of [[leafMaterial, oakTexture], [grapeMaterial, grapeTexture]] as const) {
    if (texture) { material.map = texture; material.alphaTest = LEAF_ALPHA_THRESHOLD; material.alphaToCoverage = true; }
  }
  // Low-amplitude vein/bark texture. All generated in linear workflow from original code.
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#bbb7a7'; ctx.fillRect(0, 0, 128, 512);
    const textureRandom = seededRandom(3471);
    for (let i = 0; i < 2400; i++) {
      const n = 90 + textureRandom() * 100;
      ctx.fillStyle = `rgba(${n},${n},${n},${.04 + textureRandom() * .17})`;
      ctx.fillRect(textureRandom() * 128, textureRandom() * 512, .4 + textureRandom() * 3, 1 + textureRandom() * 20);
    }
    for (let y = 0; y < 512; y += 38) {
      ctx.strokeStyle = 'rgba(52,47,35,.22)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(35, y + 7, 80, y - 6, 128, y + 1); ctx.stroke();
    }
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping; texture.anisotropy = 8;
    barkMaterial.map = texture;
  }

  const meshes: InstancedMesh[] = [];
  let treeCount = 0, shrubCount = 0, grassCount = 0, grassCellCount = 0;
  const matrix = new Matrix4(), quaternion = new Quaternion(), up = new Vector3(0, 1, 0);
  function install(name: string, variant: PlantVariant, placements: Placement[], shrubs = false) {
    if (!placements.length) return;
    const bark = new InstancedMesh(variant.bark, barkMaterial, placements.length);
    const foliageMaterial = name.toLowerCase().includes('palm') ? palmMaterial : name === 'Sea grape' ? grapeMaterial : leafMaterial;
    const leaves = new InstancedMesh(variant.leaves, foliageMaterial, placements.length);
    bark.name = `${name}: wood`; leaves.name = `${name}: leaves`;
    for (const mesh of [bark, leaves]) {
      mesh.castShadow = true; mesh.receiveShadow = true;
      placements.forEach((p, i) => {
        quaternion.setFromAxisAngle(up, p.angle);
        matrix.compose(new Vector3(p.x, layout.heightAt(p.x, p.z) - .025, p.z), quaternion, new Vector3(p.scale, p.scale, p.scale));
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere(); mesh.computeBoundingBox();
      mesh.boundingSphere!.radius += .6; mesh.boundingBox!.expandByScalar(.6);
      group.add(mesh); meshes.push(mesh);
    }
    if (shrubs) shrubCount += placements.length; else treeCount += placements.length;
  }
  const detailedPlacements = detailedTreePlacements(layout);
  const permitted = (x: number, z: number) => !layout.isReserved(x, z)
    && !(Math.abs(z - 75) < 6 && x > layout.roadX(z) - 5 && x < layout.shoreX(z) + 2)
    && !detailedPlacements.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 36);
  const palmPlacements: Placement[][] = [[], [], []];
  for (let i = 0; i < 58; i++) {
    const z = -192 + i / 57 * 395 + (random() - .5) * 6;
    const x = i % 3 === 0 ? layout.roadX(z) - 12 - random() * 6 : layout.shoreX(z) - 11 - random() * 7;
    if (permitted(x, z)) palmPlacements[i % 3].push({x, z, angle: random() * Math.PI * 2, scale: .89 + random() * .2});
  }
  // Offset clusters inland prevent road planting from reading as a strict repeated row.
  for (let i = 0; i < 17; i++) {
    const x = -75 - random() * 95, z = -190 + random() * 390;
    if (permitted(x, z)) palmPlacements[i % 3].push({x, z, angle: random() * Math.PI * 2, scale: .9 + random() * .18});
  }
  palmPlacements.forEach((p, i) => install(i === 2 ? 'Short coastal palm' : 'Coconut palm', makePalm(500 + i, i === 2), p));

  const oakPlacements: Placement[][] = [[], [], []];
  const used: Vector3[] = [];
  const groves = [-205, -128, -53, 28, 108, 188].flatMap(z => [-73, -127, -190].map(x => ({x, z})));
  for (let attempt = 0; attempt < 6000 && used.length < 310; attempt++) {
    const grove = groves[Math.floor(random() * groves.length)];
    const a = random() * Math.PI * 2, r = Math.sqrt(random());
    const x = grove.x + Math.cos(a) * r * 37, z = grove.z + Math.sin(a) * r * 49;
    if (!permitted(x, z) || used.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 42)) continue;
    used.push(new Vector3(x, 0, z));
    oakPlacements[used.length % 3].push({x, z, angle: random() * Math.PI * 2, scale: .86 + random() * .31});
  }
  oakPlacements.forEach((p, i) => install('Coastal live oak', makeBroadleaf(800 + i, 'oak', i === 2), p));
  const grapePlacements: Placement[][] = [[], []];
  for (let i = 0; i < 68; i++) {
    const z = -215 + random() * 430, x = layout.shoreX(z) - 9 - random() * 14;
    if (permitted(x, z)) grapePlacements[i % 2].push({x, z, angle: random() * Math.PI * 2, scale: .68 + random() * .38});
  }
  grapePlacements.forEach((p, i) => install('Sea grape', makeBroadleaf(900 + i, 'grape', true), p, true));
  const scrubPlacements: Placement[] = [];
  for (let i = 0; i < 270; i++) {
    const root = used[Math.floor(random() * used.length)];
    const angle = random() * Math.PI * 2, radius = 3 + random() * 5;
    const z = root.z + Math.sin(angle) * radius, x = root.x + Math.cos(angle) * radius;
    if (permitted(x, z)) scrubPlacements.push({x, z, angle: random() * Math.PI * 2, scale: .6 + random() * .5});
  }
  install('Wax myrtle scrub', makeBroadleaf(999, 'scrub'), scrubPlacements, true);

  const groundNormal = new Vector3(), root = new Vector3(), scale = new Vector3(), yaw = new Quaternion();
  for (const [species, layer] of (['meadow', 'dune'] as const).entries()) {
    const geometry = makeGrass(193 + species, layer === 'dune');
    const placements = scatterGrass(layout, layer);
    for (const cell of partitionGrassCells(placements)) {
      const mesh = new InstancedMesh(geometry, grassMaterial, cell.placements.length);
      mesh.name = `${layer === 'meadow' ? 'Meadow' : 'Dune'} grass cell ${cell.x},${cell.z}`;
      mesh.userData.grassCell = { x: cell.x, z: cell.z, size: GRASS_CELL_SIZE, layer };
      mesh.castShadow = false; mesh.receiveShadow = true;
      cell.placements.forEach((p, i) => {
        groundNormal.set(layout.heightAt(p.x - .2, p.z) - layout.heightAt(p.x + .2, p.z), .4,
          layout.heightAt(p.x, p.z - .2) - layout.heightAt(p.x, p.z + .2)).normalize();
        quaternion.setFromUnitVectors(up, groundNormal).multiply(yaw.setFromAxisAngle(up, p.angle));
        root.set(p.x, layout.heightAt(p.x, p.z), p.z); scale.setScalar(p.scale);
        matrix.compose(root, quaternion, scale); mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere(); mesh.computeBoundingBox();
      // Conservative allowance for the shared wind at the UI's maximum wind=2.
      mesh.boundingSphere!.radius += .22; mesh.boundingBox!.expandByScalar(.22);
      group.add(mesh); meshes.push(mesh); grassCellCount++;
    }
    grassCount += placements.length;
  }

  const detailedTrees = createDetailedTreeBatches(layout, detailedPlacements, windPosition());
  for (const mesh of detailedTrees.meshes) { group.add(mesh); meshes.push(mesh); }
  const detailedCount = detailedTrees.asset?.count ?? 0; treeCount += detailedCount;
  const assets: AssetRecord[] = [
    {id: 'biota-palm-mesh-v1', kind: 'vegetation', source: 'Original procedural mesh: src/vegetation/species.ts', license: 'Project-owned original', version: '1', seed: 500, count: palmPlacements.flat().length},
    {id: 'biota-live-oak-v1', kind: 'vegetation', source: 'Original procedural mesh: src/vegetation/species.ts', license: 'Project-owned original', version: '1', seed: 800, count: oakPlacements.flat().length},
    {id: 'biota-shrub-biome-v1', kind: 'vegetation', source: 'Original procedural mesh: src/vegetation/species.ts', license: 'Project-owned original', version: '1', seed: 900, count: shrubCount},
    {id: 'biota-grass-v1', kind: 'vegetation', source: 'Original procedural geometry: src/vegetation/species.ts', license: 'Project-owned original', version: '1', seed: 193, count: grassCount},
    ...(detailedTrees.asset ? [detailedTrees.asset] : []),
  ];
  group.userData.licensedTree = treeAssetStatus();
  group.userData.statistics = {trees: treeCount, licensedTrees: detailedCount, shrubs: shrubCount, grassClumps: grassCount, grassCells: grassCellCount, grassCellSize: GRASS_CELL_SIZE,
    triangles: meshes.reduce((n, m) => n + (m.geometry.index?.count ?? 0) / 3 * m.count, 0)};
  return {
    group, assets,
    update(environment: EnvironmentState) {
      previousClock.value = clock.value; previousWind.value = wind.value;
      clock.value = environment.time; wind.value = environment.wind;
    },
    dispose() { for (const geometry of new Set(meshes.map(m => m.geometry))) geometry.dispose(); meshes.forEach(m => m.dispose()); barkMaterial.map?.dispose(); oakTexture?.dispose(); grapeTexture?.dispose(); detailedTrees.textures.forEach(t => t.dispose()); detailedTrees.materials.forEach(m => m.dispose()); barkMaterial.dispose(); leafMaterial.dispose(); palmMaterial.dispose(); grapeMaterial.dispose(); grassMaterial.dispose(); },
  };
}
