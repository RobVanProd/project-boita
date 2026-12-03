import {
  Box3, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3,
} from 'three';
import { renderGroup, uniform } from 'three/tsl';
import { createRenderer } from '../../src/renderer/renderer';
import { awaitTextures, materialTexture, textureFailures } from '../../src/materials/textures';
import { buildDuneVines, duneVinePigment } from '../../src/vegetation/dune-vines';
import { makeGrass } from '../../src/vegetation/species';
import { scatterGrass } from '../../src/vegetation/grass';
import { ThinLeafMaterial } from '../../src/vegetation/material';
import { coastalWindPosition } from '../../src/vegetation/wind';
import { bankGround } from '../../src/world/bank-ground';
import { layout } from '../../src/world/layout';
import { buildCoastalTerrain } from '../../src/world/terrain-grid';

const errors: string[] = [];
const context = await createRenderer(document.querySelector<HTMLCanvasElement>('#asset')!, false, errors);
const { renderer } = context;
renderer.setSize(1280, 720);
renderer.toneMappingExposure = 1;
const scene = new Scene();
scene.background = new Color('#b1c3ca');
scene.add(new HemisphereLight('#c9dce9', '#c5b398', 1.15));
const sunlight = new DirectionalLight('#fff1db', 2.6);
sunlight.position.set(-6, 11, 8);
scene.add(sunlight);
const camera = new PerspectiveCamera(44, 1280 / 720, .09, 150);
camera.position.set(9.5, 2.34, 38.55);
camera.lookAt(13, 1.03, 41.1);
const tiles = buildCoastalTerrain(layout);
const ground = bankGround(tiles, {left:-180, right:52, near:-192, far:192});
const bed = new MeshStandardMaterial({map:materialTexture('coast_sand_rocks_02','diff'),
  normalMap:materialTexture('coast_sand_rocks_02','nor_gl'), roughnessMap:materialTexture('coast_sand_rocks_02','rough'), roughness:1});
for (const map of [bed.map, bed.normalMap, bed.roughnessMap]) map!.repeat.setScalar(1 / 1.3);
const region = new Box3(new Vector3(0, -10, 25), new Vector3(24, 8, 58));
for (const tile of tiles) if (region.intersectsBox(tile.boundingBox!)) scene.add(new Mesh(tile, bed));

const vines = buildDuneVines(layout, ground);
const clock = uniform(42).setGroup(renderGroup), oldClock = uniform(42).setGroup(renderGroup);
const wind = uniform(.65).setGroup(renderGroup);
const position = coastalWindPosition(clock, wind, oldClock, wind, true);
const foliage = new ThinLeafMaterial({color:'#fff',roughness:.66,metalness:0,side:DoubleSide,
  vertexColors:true,ior:1.46,specularIntensity:.4,map:duneVinePigment()}, .00053, 'sea-grape');
foliage.positionNode = position;
const plantGroup = new Group();
for (const {centre, geometry} of vines.strips) if (centre >= 16 && centre <= 80) {
  const leaves = new InstancedMesh(geometry, foliage, 1);
  leaves.position.z = centre;
  plantGroup.add(leaves);
}
const grassMaterial = new ThinLeafMaterial({color:'#fff',roughness:.95,metalness:0,side:DoubleSide,
  vertexColors:true,ior:1.46,specularIntensity:.65}, .00016, 'grass');
grassMaterial.positionNode = position;
const grassPlacements = scatterGrass(layout,'dune').filter(({x,z}) => x > 2 && x < 22 && z > 27 && z < 57 && !vines.shadesClump(x,z));
const grass = new InstancedMesh(makeGrass(194,true), grassMaterial, grassPlacements.length);
const matrix = new Matrix4();
grassPlacements.forEach(({x,z,angle,scale},i) => grass.setMatrixAt(i,matrix.makeRotationY(angle).scale(new Vector3(scale,scale,scale)).setPosition(x,ground(x,z),z)));
grass.instanceMatrix.needsUpdate = true;
scene.add(plantGroup, grass);
await awaitTextures();
const render = async (time: number) => {
  oldClock.value = clock.value;
  clock.value = time;
  renderer.render(scene, camera);
  await context.waitForSubmission();
  if (errors.length || textureFailures().length) throw new Error(JSON.stringify({errors, assets:textureFailures()}));
};
await context.validateStartup(() => render(42));
Object.assign(window, {__duneVineAsset:{render, adapter:context.adapter, backend:context.backend, grassClumps:grassPlacements.length}});
