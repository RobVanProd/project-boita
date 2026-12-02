import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, Color, Vector3, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Node } from 'three/webgpu';
import { seededRandom, smoothstep } from '../core/random';
import type { WorldLayout } from '../core/types';
import { footpathDistance, footpathX, PATH_START_Z, PATH_END_Z } from '../world/footpath';
import { PlantGeometry } from './geometry';
import { coverageMap } from './detailed-trees';
import { grassCanGrow, type GrassPlacement } from './grass';
import { loadPlantGLTF, type PlantAssetOptions } from './load-plant-gltf';
import { ThinLeafMaterial } from './material';

const directory = '/assets/vegetation/grass_medium_02/';
const cutoff = .32;
interface PreparedVerge {
  parts: BufferGeometry[];
  sourceMaterial: MeshStandardMaterial;
  atlas: Texture;
}
let prepared: PreparedVerge | undefined;
let preparing: Promise<{state: 'ready' | 'failed'; error?: string}> | undefined;

export function prepareVergeAsset(options: PlantAssetOptions = {}) {
  if (preparing) return preparing;
  preparing = (async (): Promise<{state: 'ready' | 'failed'; error?: string}> => {
    try {
      const basePath = options.basePath ?? directory;
      const source = options.gltf ?? await fetch(basePath + 'verge-tufts.gltf').then(response => {
        if (!response.ok) throw Error('Verge grass HTTP ' + response.status);
        return response.text();
      });
      if (typeof source !== 'string' || !source.length) throw Error('Empty verge grass model.');
      const model = await loadPlantGLTF(source, basePath, options, 'Grass Medium 02');
      const parts: BufferGeometry[] = [];
      let sourceMaterial: MeshStandardMaterial | undefined;
      for (const suffix of ['a','b','c','d','e']) {
        const object = model.scene.getObjectByName('grass_medium_02_' + suffix);
        if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) throw Error('Missing original grass tuft ' + suffix);
        sourceMaterial = object.material;
        const geometry = object.geometry;
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        geometry.translate(-(box.max.x + box.min.x) / 2, -box.min.y, -(box.max.z + box.min.z) / 2);
        const position = geometry.getAttribute('position'), height = box.max.y - box.min.y;
        const bend = new Float32Array(position.count);
        for (let i = 0; i < bend.length; i++) bend[i] = Math.max(0, Math.min(1, position.getY(i) / height));
        geometry.setAttribute('bend', new Float32BufferAttribute(bend, 1));
        parts.push(geometry);
      }
      if (!sourceMaterial?.map || sourceMaterial.alphaTest !== cutoff || !sourceMaterial.normalMap || !sourceMaterial.roughnessMap) {
        throw Error('Verge grass maps or blade cutout are missing.');
      }
      prepared = {parts, sourceMaterial, atlas: coverageMap(sourceMaterial.map, cutoff)};
      return {state:'ready'};
    } catch (error) {
      return {state:'failed', error: error instanceof Error ? error.message : String(error)};
    }
  })();
  return preparing;
}

/** Scatter several actual plants per sod clump while keeping near draws instanced. */
export function createVergePatches(layout: WorldLayout, wind: Node) {
  if (!prepared) return null;
  const {parts, sourceMaterial, atlas} = prepared;
  const material = new ThinLeafMaterial({
    map: atlas, alphaTest: cutoff, side: DoubleSide, alphaToCoverage:true,
    normalMap:sourceMaterial.normalMap, normalScale:sourceMaterial.normalScale.clone(),
    roughnessMap:sourceMaterial.roughnessMap, roughness:sourceMaterial.roughness,
    metalness:0, ior:1.42, specularIntensity:.36,
  }, .00018, 'grass');
  material.name = 'Grass Medium 02 photographic blades'; material.positionNode = wind;
  const patches = [[0,1,2], [0,3,4]].map(indices => {
    const sprigs = indices.map((index, j) => {
      const g = parts[index].clone().rotateY(j * 2.25);
      return g.translate(Math.cos(j * 2.45) * .13, 0, Math.sin(j * 2.45) * .12);
    });
    const geometry = mergeGeometries(sprigs);
    sprigs.forEach(g => g.dispose());
    return geometry;
  });
  const random = seededRandom(layout.seed + 8127);
  const cells = new Map<string,{variant:number; placements:GrassPlacement[]}>();
  let count = 0;
  // Colonies follow the unpaved sides of the sidewalk, lay-by and shop yard.
  for (let patch = 0; patch < 160; patch++) {
    const cz = -135 + random() * 263;
    const side = random() < .68 ? 1 : -1;
    const sidewalk = side > 0 && cz > -71 && cz < 107;
    const cx = layout.roadX(cz) + side * ((sidewalk ? 6.68 : 5.2) + random() ** 1.7 * 3.5);
    const length = 1.0 + random() * 4.2;
    const population = 7 + Math.floor(random() * 8);
    for (let j = 0; j < population; j++) {
      const x = cx + (random() - .5) * 1.68, z = cz + (random() - .5) * length;
      if (!grassCanGrow(layout, x, z) || !grassCanGrow(layout, x - .08, z) || !grassCanGrow(layout, x + .08, z)
        || footpathDistance(x, z) < .81) continue;
      const edgeDistance = Math.abs(x - layout.roadX(z)) - (sidewalk ? 6.24 : 4.65);
      const variant = edgeDistance > 1.4 && random() < .4 ? 1 : 0;
      const key = Math.floor(z / 40) + ':' + variant;
      if (!cells.has(key)) cells.set(key, {variant, placements:[]});
      const scale = (.49 + .53 * smoothstep(.18, 2.5, edgeDistance)) * (.74 + random() * .44);
      cells.get(key)!.placements.push({x,z,angle:random() * Math.PI * 2,scale}); count++;
    }
  }
  return {material, patches, cells, count};
}

// Pennywort forms low mats in disturbed, moist ground. Each node of the runner
// carries a leaf on a separate stalk, letting gaps in grass show through.
export function createPennywort(layout: WorldLayout) {
  const random = seededRandom(layout.seed + 4971);
  const plant = new PlantGeometry(.24);
  const stemColor = new Color('#788347');
  for (let branch = 0; branch < 3; branch++) {
    const angle = branch * 2.4 + random() * .45;
    const along = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const across = new Vector3(-along.z, 0, along.x);
    for (let joint = 0; joint < 4; joint++) {
      const base = along.clone().multiplyScalar(.043 + .057 * joint)
        .addScaledVector(across, (random() - .5) * .048);
      const centre = base.clone().addScaledVector(across, (joint % 2 ? 1 : -1) * .031);
      centre.y = .025 + random() * .044;
      plant.blade(base, centre, .0028, stemColor);
      const radius = (.012 + random() ** 1.3 * .024) * (.72 + joint * .09);
      const aspect = .68 + random() * .39, fold = .12 + random() * .32;
      const face = new Color(['#70833f','#657b39','#536d37','#7a8847'][Math.floor(random() * 4)]);
      const axis = plant.vertex(centre, face.clone().multiplyScalar(.75));
      const rim: number[] = [];
      const tilt = random() * .65 - .28;
      for (let k = 0; k < 14; k++) {
        const t = -k * Math.PI * 2 / 14, r = radius * (.94 + random() * .08) * (k % 2 ? .87 : 1);
        const leaf = centre.clone().addScaledVector(along, Math.cos(t) * r)
          .addScaledVector(across, Math.sin(t) * r * aspect);
        leaf.y += radius * (fold + tilt * Math.cos(t) + .12 * Math.sin(2*t) + (k % 2) * .06);
        rim.push(plant.vertex(leaf, face));
      }
      for (let k = 0; k < rim.length; k++) plant.indices.push(axis, rim[k], rim[(k + 1) % rim.length]);
    }
  }
  const strips = new Map<number,GrassPlacement[]>();
  for (let colony = 0; colony < 206; colony++) {
    const trail = colony >= 138;
    const centreZ = trail ? PATH_START_Z + random() * (PATH_END_Z - PATH_START_Z) : -70 + random() * 175;
    const trailOffset = (random() < .5 ? -1 : 1) * (.71 + random() ** 2 * 1.5);
    const offset = 6.31 + random() ** 1.7 * 2.9;
    const length = .55 + random() ** 2 * 5.3;
    const width = .2 + random() * .61;
    const shoots = Math.ceil(length * (3 + random() * 4));
    for (let j = 0; j < shoots; j++) {
      const z = centreZ + (random() - .5) * length;
      const centreX = trail ? footpathX(z) + trailOffset : layout.roadX(z) + offset;
      const x = centreX + (random() - .5) * width;
      if (!grassCanGrow(layout,x,z) || footpathDistance(x,z) < .69) continue;
      const key = Math.floor(z / 54);
      if (!strips.has(key)) strips.set(key,[]);
      strips.get(key)!.push({x,z,angle: random() * Math.PI * 2,scale: .61 + random() * .64});
    }
  }
  return {geometry:plant.build(), strips};
}
