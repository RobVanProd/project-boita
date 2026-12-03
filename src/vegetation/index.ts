import { bedWeight } from '../world/bank-bed';
import { bankGround } from '../world/bank-ground';
import { bankRunners, workshopRunners } from './bank-runners';
import { buildDuneVines, duneVinePigment, DUNE_VINE_SEED } from './dune-vines';
import { bankDeposits, workshopFloorWeight } from '../world/woodland-footprint';
import { runnerGeometry, stationSurroundings } from './station-surroundings';
import {
  CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh,
  PerspectiveCamera, Quaternion, RepeatWrapping, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { renderGroup, uniform } from 'three/tsl';
import type { AssetRecord, EnvironmentState, WorldLayout, WorldSystem } from '../core/types';
import { buildStationTurf, ROOTED_VERGE, stationCover } from '../world/station-groundcover';
import { VERGE_OAK } from '../world/layout';
import { footpathDistance } from '../world/footpath';
import { seededRandom, smoothstep } from '../core/random';
import { makeBroadleaf, makeCabbagePalm, makeGrass, makePalm, makePalmetto, makeVergeRosette } from './species';
import { stationFoliage } from './station-oak-foliage';
import { materialTexture, seaGrapeTexture, stationOakSprigTexture } from '../materials/textures';
import { makeLiveOak } from './live-oak';
import type { PlantVariant } from './species';
import { ThinLeafMaterial } from './material';
import { createLeafClusterTexture, createOakBarkTexture, createPalmFrondTexture, LEAF_ALPHA_THRESHOLD } from './textures';
import { GRASS_CELL_SIZE, grassCanGrow, partitionGrassCells, scatterGrass } from './grass';
import { createDetailedTreeBatches, detailedTreePlacements } from './detailed-trees';
import { treeAssetStatus } from './licensed-tree';
import { createPennywort, createVergePatches } from './verge-scan';
import { coastalWindPosition } from './wind';

interface Placement { x: number; z: number; angle: number; scale: number }

export function createVegetation(layout: WorldLayout, terrain?:Group): WorldSystem & {deposits:Uint8Array; groundCells:InstancedMesh[]} {
  const group = new Group(); group.name = 'Coastal vegetation';
  const random = seededRandom(layout.seed + 347);
  // Every plant observes the same current and previous wind state in a pass.
  const clock = uniform(0).setGroup(renderGroup), wind = uniform(1).setGroup(renderGroup);
  const previousClock = uniform(0).setGroup(renderGroup), previousWind = uniform(1).setGroup(renderGroup);
  const windPosition = (grass = false) => coastalWindPosition(clock, wind, previousClock, previousWind, grass);

  const barkMaterial = new MeshStandardNodeMaterial({ color: '#ffffff', roughness: .94, vertexColors: true });
  barkMaterial.positionNode = windPosition();
  const leafParameters = { color: '#ffffff', roughness: .84, metalness: 0, side: DoubleSide, vertexColors: true, ior: 1.46, specularIntensity: .65 };
  const leafMaterial = new ThinLeafMaterial(leafParameters, .00023);
  leafMaterial.positionNode = windPosition();
  const palmMaterial = new ThinLeafMaterial(leafParameters, .00028, 'feather-palm'); palmMaterial.positionNode = windPosition();
  const fanMaterial = new ThinLeafMaterial(leafParameters, .00032, 'fan-palm'); fanMaterial.positionNode = windPosition();
  const grapeMaterial = new ThinLeafMaterial(leafParameters, .00042, 'sea-grape'); grapeMaterial.positionNode = windPosition();
  const grassMaterial = new ThinLeafMaterial({ ...leafParameters, roughness: .95 }, .00016, 'grass');
  grassMaterial.positionNode = windPosition(true);
  const oakTexture = createLeafClusterTexture(51017), grapeTexture = typeof document==='undefined'?null:seaGrapeTexture();
  const palmTexture = createPalmFrondTexture();
  for (const [material, texture] of [[leafMaterial, oakTexture], [grapeMaterial, grapeTexture], [palmMaterial, palmTexture]] as const) {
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

  const oakBarkMaterial = barkMaterial.clone(); oakBarkMaterial.map = createOakBarkTexture();
  oakBarkMaterial.positionNode = barkMaterial.positionNode;
  const stationLeaves=new ThinLeafMaterial(leafParameters,.00023);
  stationLeaves.diffuseSheet=true;
  stationLeaves.positionNode=leafMaterial.positionNode;
  if(typeof document!=='undefined'){
    stationLeaves.map=stationOakSprigTexture();stationLeaves.alphaTest=LEAF_ALPHA_THRESHOLD;
    stationLeaves.alphaToCoverage=true;
  }
  const stationBark=oakBarkMaterial.clone();
  stationBark.positionNode=barkMaterial.positionNode;
  if(typeof document!=='undefined'){
    stationBark.map=materialTexture('jolcham_oak_bark_01','diff');
    stationBark.normalMap=materialTexture('jolcham_oak_bark_01','nor_gl');
    stationBark.roughnessMap=materialTexture('jolcham_oak_bark_01','rough');
    stationBark.roughness=1;
  }
  const meshes: InstancedMesh[] = [];
  let treeCount = 0, shrubCount = 0, grassCount = 0, grassCellCount = 0;
  const matrix = new Matrix4(), quaternion = new Quaternion(), up = new Vector3(0, 1, 0);
  function installBatch(name: string, variant: PlantVariant, placements: Placement[]) {
    if (!placements.length) return;
    const oakSurface=variant.bark.userData.scaffoldTriangles ? stationBark : oakBarkMaterial;
    const bark = new InstancedMesh(variant.bark, name === 'Coastal live oak' ? oakSurface : barkMaterial, placements.length);
    const foliageMaterial = (name === 'Saw palmetto' || name === 'Cabbage palm') ? fanMaterial : name.toLowerCase().includes('palm') ? palmMaterial : name === 'Sea grape' ? grapeMaterial : leafMaterial;
    const station=Boolean(variant.bark.userData.scaffoldTriangles);
    const oak = name === 'Coastal live oak';
    const foliage = oak ? stationFoliage(variant.leaves, variant.height, !station) : variant.leaves;
    const leaves = new InstancedMesh(foliage, oak ? stationLeaves : foliageMaterial, placements.length);
    bark.name = `${name}: wood`; leaves.name = `${name}: leaves`;
    for (const mesh of [bark, leaves]) {
      mesh.castShadow = true; mesh.receiveShadow = true;
      placements.forEach((p, i) => {
        quaternion.setFromAxisAngle(up, p.angle);
        const size = new Vector3(p.scale, p.scale, p.scale);
        if (name === 'Coastal live oak') {
          // Opportunities for lateral growth change from the verge to the
          // crowded interior. Aspect also varies between individuals in one stand.
          const interior = smoothstep(28, 99, layout.roadX(p.z) - p.x);
          const aspect = Math.sin(p.x * .43 + p.z * .81) * .10;
          size.multiply(new Vector3(1.05 - interior * .13 + aspect, .96 + interior * .16, 1.03 - interior * .11 - aspect));
        }
        matrix.compose(new Vector3(p.x, layout.heightAt(p.x, p.z) - .025, p.z), quaternion, size);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere(); mesh.computeBoundingBox();
      mesh.boundingSphere!.radius += .6; mesh.boundingBox!.expandByScalar(.6);
      group.add(mesh); meshes.push(mesh);
    }
  }
  function install(name: string, variant: PlantVariant, placements: Placement[], shrubs = false) {
    // Keep distant stands out of near road and cascade draws. All strips share
    // the original mesh and material; their bounds contain only this stand.
    const strips = new Map<number, Placement[]>();
    for (const p of placements) {
      const key = Math.floor((p.z + 128) / 256);
      if (!strips.has(key)) strips.set(key, []);
      strips.get(key)!.push(p);
    }
    for (const plants of strips.values()) installBatch(name, variant, plants);
    if (shrubs) shrubCount += placements.length; else treeCount += placements.length;
  }
  const detailedPlacements = detailedTreePlacements(layout);
  const permitted = (x: number, z: number) => !layout.isReserved(x, z) && footpathDistance(x, z) > 2.15
    && !(Math.abs(z - 75) < 6 && x > layout.roadX(z) - 5 && x < layout.shoreX(z) + 2)
    && !detailedPlacements.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 36);
  const palmPlacements: Placement[][] = [[], [], [], []];
  // The shore has colonies of several ages, with open stretches between them.
  // Companion palms establish at a different height near a mature seed tree.
  for (let i = 0; i < 40; i++) {
    const z = -239 + i * 12.4 + (random() - .5) * 11;
    const x = i % 4 === 0 ? layout.roadX(z) - 12 - random() * 10 : layout.shoreX(z) - 11 - random() * 14;
    const colonySize = random() < .45 ? 1 : random() < .7 ? 2 : 3;
    for (let j = 0; j < colonySize; j++) {
      const px = x + (j ? (random() - .5) * 9 : 0);
      const pz = z + (j ? (random() > .5 ? 1 : -1) * (3.4 + random() * 5) : 0);
      if (!permitted(px, pz)) continue;
      const variant = j === 1 ? 2 : Math.floor(random() * 4);
      palmPlacements[variant].push({x: px, z: pz, angle: random() * Math.PI * 2,
        scale: j ? .62 + random() * .36 : .9 + random() * .38});
    }
  }
  for (let i = 0; i < 18; i++) {
    const x = -75 - random() * 95, z = -190 + random() * 390;
    if (permitted(x, z)) palmPlacements[i % 4].push({x, z, angle: random() * Math.PI * 2, scale: .87 + random() * .31});
  }
  palmPlacements.forEach((p, i) => install(i === 2 ? 'Short coastal palm' : 'Coconut palm', makePalm(500 + i, i === 2, {texturedFronds: true}), p));

  // Landscaped east verge. The stakes and crowns clear the adjoining walk.
  const nurseryPalms = [-93, -76, -57, -38, -17, 18, 94, 115, -139.2, -1.6].map((z, i) => ({
    x: layout.roadX(z) + 8.78 + Math.sin(i * 2.1) * .30, z,
    angle: i * 1.87, scale: .89 + .12 * Math.cos(i * 1.43),
  })).filter(p => footpathDistance(p.x, p.z) > 2.15
    && !detailedPlacements.some(q => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < 20));
  for (let i = 0; i < 3; i++) {
    install('Cabbage palm', makeCabbagePalm(1373 + 79 * i), nurseryPalms.filter((_, index) => index % 3 === i));
  }

  const oakPlacements: Placement[][] = [[], [], []];
  const used: Vector3[] = [];
  const groves = [-205, -128, -53, 28, 108, 188].flatMap(z => [-73, -127, -190].map(x => ({x, z})));
  for (let attempt = 0; attempt < 6000 && used.length < 310; attempt++) {
    const grove = groves[Math.floor(random() * groves.length)];
    const a = random() * Math.PI * 2, r = Math.sqrt(random());
    const x = grove.x + Math.cos(a) * r * 37, z = grove.z + Math.sin(a) * r * 49;
    if (!permitted(x, z) || used.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 42)) continue;
    used.push(new Vector3(x, 0, z));
    oakPlacements[used.length % 3].push({x, z, angle: random() * Math.PI * 2, scale: .71 + random() * .58});
  }
  // A few stands carry the coastal woodland past the southern turnaround.
  for (let stand = 0; stand < 13; stand++) {
    const cx = -23 - random() * 130, cz = 246 + random() * 260;
    for (let i = 0; i < 7; i++) {
      const x = cx + (random() - .5) * 48, z = cz + (random() - .5) * 54;
      if (x < -175 || x > layout.shoreX(z) - 13 || used.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 49)) continue;
      used.push(new Vector3(x, 0, z));
      oakPlacements[2].push({x, z, angle: random() * Math.PI * 2, scale: .87 + random() * .57});
    }
  }
  // Remnant shade trees occupy separate lawn openings between younger Sabals.
  // Turn their high scaffold forks over the street and the lower limbs towards
  // open turf. Roots lie behind the walk, clear of its branch to the boardwalk.
  for (const [z, setback, form, scale, angle] of [
    [-111.4, 10.6, 1, 1.19, 2.55], [-50.8, 11.05, 0, 1.16, .98],
    [VERGE_OAK.z, VERGE_OAK.setback, 1, 1.28, 2.85], [7.6, 10.4, 0, 1.10, 1.08],
    [52, 10.9, 1, 1.20, 5.10], [132, 10.8, 0, 1.17, .98],
  ]) {
    oakPlacements[form].push({x:layout.roadX(z) + setback, z, scale, angle});
  }
  oakPlacements.forEach((p, i) => {
    const roadside = p.filter(tree => tree.z === VERGE_OAK.z);
    install('Coastal live oak', makeLiveOak(800 + i, i === 2, false, true), p.filter(tree => tree.z !== VERGE_OAK.z));
    if(roadside.length) install('Coastal live oak', makeLiveOak(800+i,false,true), roadside);
  });
  const grapePlacements: Placement[][] = [[], []];
  const palmettos: Placement[] = [];
  for (let i = 0; i < 58; i++) {
    const cz = -230 + random() * 460, cx = layout.shoreX(cz) - 10 - random() * 22;
    const angle = random() * Math.PI * 2, grapeCount = 1 + Math.floor(random() * 3);
    for (let j = 0; j < grapeCount; j++) {
      const x = cx + Math.cos(angle) * j * 2.8, z = cz + Math.sin(angle) * j * 2.8;
      if (permitted(x, z)) grapePlacements[i % 2].push({x, z, angle: random() * Math.PI * 2, scale: .48 + random() * .66});
    }
    for (let j = 0; j < 6; j++) {
      const x = cx + (random() - .5) * 12, z = cz + (random() - .5) * 19;
      if (permitted(x, z)) palmettos.push({x, z, angle: random() * Math.PI * 2, scale: .57 + random() * .64});
    }
  }
  install('Saw palmetto', makePalmetto(1121), palmettos, true);
  grapePlacements.forEach((p, i) => install('Sea grape', makeBroadleaf(900 + i, 'grape', true), p, true));
  const scrubPlacements: Placement[] = [];
  for (let i = 0; i < 270; i++) {
    const root = used[Math.floor(random() * used.length)];
    const angle = random() * Math.PI * 2, radius = 3 + random() * 5;
    const z = root.z + Math.sin(angle) * radius, x = root.x + Math.cos(angle) * radius;
    if (permitted(x, z)) scrubPlacements.push({x, z, angle: random() * Math.PI * 2, scale: .6 + random() * .5});
  }
  install('Wax myrtle scrub', makeBroadleaf(999, 'scrub'), scrubPlacements, true);

  const deposits=bankDeposits(layout,group);
  const bufferSize = new Vector2();
  const groundNormal = new Vector3(), root = new Vector3(), scale = new Vector3(), yaw = new Quaternion();
  const stem=new Vector3(), across=new Vector3();
  function placeGroundCover(mesh: InstancedMesh, placements: Placement[], ground=support, fitStem=false) {
    placements.forEach((p, i) => {
      groundNormal.set(ground(p.x - .2, p.z) - ground(p.x + .2, p.z), .4,
        ground(p.x, p.z - .2) - ground(p.x, p.z + .2)).normalize();
      root.set(p.x,ground(p.x,p.z),p.z);
      if(fitStem && (bedWeight(layout,p.x,p.z)>0 || workshopFloorWeight(layout,p.x,p.z)>0)) {
        const length=.156*p.scale,dx=length*Math.cos(p.angle),dz=-length*Math.sin(p.angle);
        stem.set(dx,ground(p.x+dx,p.z+dz)-root.y,dz);
        across.crossVectors(stem,groundNormal).normalize();
        groundNormal.crossVectors(across,stem).normalize();
        matrix.makeBasis(stem.divideScalar(.156),groundNormal.multiplyScalar(p.scale),across.multiplyScalar(p.scale)).setPosition(root);
      } else {
        quaternion.setFromUnitVectors(up,groundNormal).multiply(yaw.setFromAxisAngle(up,p.angle));
        matrix.compose(root,quaternion,scale.setScalar(p.scale));
      }
      mesh.setMatrixAt(i,matrix);
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); mesh.computeBoundingBox();
    mesh.boundingSphere!.radius += .22; mesh.boundingBox!.expandByScalar(.22);
  }
  const groundCells: InstancedMesh[] = [];
  function thinSubpixelGrass(mesh: InstancedMesh, authoredCount: number, bladeWidth: number) {
    groundCells.push(mesh);
    const boundsCenter = mesh.boundingBox!.getCenter(new Vector3());
    const halfExtent = mesh.boundingBox!.getSize(new Vector3()).multiplyScalar(.5);
    mesh.onBeforeRender = (renderer, _scene, camera) => {
      if (!(camera instanceof PerspectiveCamera)) return;
      // Frontmost depth of this cell. Keep every blade close to the lens,
      // then thin a deterministic prefix as the projected blade falls below a pixel.
      const m = camera.matrixWorldInverse.elements;
      const depth = -(m[2] * boundsCenter.x + m[6] * boundsCenter.y + m[10] * boundsCenter.z + m[14])
        - Math.abs(m[2]) * halfExtent.x - Math.abs(m[6]) * halfExtent.y - Math.abs(m[10]) * halfExtent.z;
      const heightPixels = renderer.getDrawingBufferSize(bufferSize).y;
      const bladePixels = bladeWidth * heightPixels * camera.projectionMatrix.elements[5] / (2 * Math.max(1, depth));
      const density = .18 + .82 * smoothstep(.065, .55, bladePixels);
      mesh.count = Math.ceil(authoredCount * density);
    };
    mesh.onAfterRender = () => { mesh.count = authoredCount; };
  }
  const photographicVerge = createVergePatches(layout, windPosition(true));
  const gradedTerrain=terrain?.children.flatMap(o=>o instanceof Mesh && o.name.startsWith('graded-terrain-and-seabed-tile-')?[o.geometry]:[])??[];
  // Analytic grades can differ centimetres from the triangles between samples.
  // Seat every low plant on the same surface that shades the visible ground.
  const renderedGround=gradedTerrain.length
    ? bankGround(gradedTerrain,{left:-180,right:52,near:-192,far:192}) : layout.heightAt;
  function support(x:number,z:number) {
    const y=renderedGround(x,z);
    return Number.isFinite(y)?y:layout.heightAt(x,z);
  }
  const rooted=photographicVerge && gradedTerrain.length?buildStationTurf(layout,gradedTerrain).geometry:null;
  if(rooted && photographicVerge) {
    const mesh=new InstancedMesh(rooted,photographicVerge.material,1);
    mesh.userData.assetId='polyhaven-grass-medium-02';
    mesh.name='Rooted roadside turf';mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
    meshes.push(mesh);
  }
  if(rooted && photographicVerge) {
    const margin=stationSurroundings(layout,gradedTerrain);
    for(const [strip,placements] of margin.strips){
      const mesh=new InstancedMesh(margin.geometry,photographicVerge.material,placements.length);
      mesh.name='Station margin grass '+strip;mesh.receiveShadow=true;
      placeGroundCover(mesh,placements,margin.ground);
      thinSubpixelGrass(mesh,placements.length,.009);
      group.add(mesh);meshes.push(mesh);
    }
  }
  let bankCount=0,workshopCount=0;
  if(photographicVerge && gradedTerrain.length) {
    const cells=bankRunners(layout,deposits,support);
    const runners=runnerGeometry();
    for(const [cell,plants] of cells){
      const mesh=new InstancedMesh(runners,photographicVerge.material,plants.length);
      mesh.name='Bank grass runners '+cell;mesh.receiveShadow=true;
      placeGroundCover(mesh,plants,support,true);
      thinSubpixelGrass(mesh,plants.length,.014);
      group.add(mesh);meshes.push(mesh);bankCount+=plants.length;
    }
    for(const [cell,plants] of workshopRunners(layout,deposits)){
      const mesh=new InstancedMesh(runners,photographicVerge.material,plants.length);
      mesh.name='Workshop understory '+cell;mesh.receiveShadow=true;
      placeGroundCover(mesh,plants,support,true);
      thinSubpixelGrass(mesh,plants.length,.014);
      group.add(mesh);meshes.push(mesh);workshopCount+=plants.length;
    }
  }
  function retainTallClump(plant:Placement) {
    if(!rooted || plant.z<ROOTED_VERGE.start || plant.z>ROOTED_VERGE.end)return true;
    const density=stationCover(layout,plant.x,plant.z);
    // Keep occasional flowering stems but clear the isolated tall tufts from worn edges.
    return density.extent<.03 || plant.scale>density.extent*(.90+.22*(1-density.cover));
  }
  const duneVines = gradedTerrain.length ? buildDuneVines(layout, renderedGround) : undefined;
  const duneVineMap = duneVines?.roots.length ? duneVinePigment() : undefined;
  const duneVineMaterial = duneVineMap
    ? new ThinLeafMaterial({ ...leafParameters, map: duneVineMap, roughness: .66, specularIntensity: .4 }, .00053, 'sea-grape')
    : undefined;
  if (duneVineMaterial && duneVines) {
    duneVineMaterial.positionNode = windPosition(true);
    for (const {centre, geometry} of duneVines.strips) {
      const mesh = new InstancedMesh(geometry, duneVineMaterial, 1);
      mesh.name = 'Railroad vine on the upper beach ' + centre;
      mesh.userData.assetId = 'biota-dune-vine';
      mesh.position.z = centre;
      mesh.receiveShadow = true;
      group.add(mesh); meshes.push(mesh);
    }
  }
  for (const [species, layer] of (['meadow', 'dune'] as const).entries()) {
    const geometry = makeGrass(193 + species, layer === 'dune');
    const placements = scatterGrass(layout, layer).filter(plant => retainTallClump(plant)
      && (layer !== 'dune' || !duneVines?.shadesClump(plant.x, plant.z)));
    for (const cell of partitionGrassCells(placements)) {
      const mesh = new InstancedMesh(geometry, grassMaterial, cell.placements.length);
      mesh.name = `${layer === 'meadow' ? 'Meadow' : 'Dune'} grass cell ${cell.x},${cell.z}`;
      mesh.userData.grassCell = { x: cell.x, z: cell.z, size: GRASS_CELL_SIZE, layer };
      mesh.castShadow = false; mesh.receiveShadow = true;
      placeGroundCover(mesh, cell.placements);
      thinSubpixelGrass(mesh, cell.placements.length, .016);
      group.add(mesh); meshes.push(mesh); grassCellCount++;
    }
    grassCount += placements.length;
  }

  let scannedTufts=0;
  if (photographicVerge) {
    for (const [cell, {variant, placements:original}] of photographicVerge.cells) {
      const placements=original.filter(retainTallClump);if(!placements.length)continue;
      scannedTufts+=placements.length*3;
      const mesh = new InstancedMesh(photographicVerge.patches[variant], photographicVerge.material, placements.length);
      mesh.name = 'Photographic verge ' + cell; mesh.receiveShadow = true;
      mesh.userData.assetId = 'polyhaven-grass-medium-02';
      placeGroundCover(mesh, placements);
      thinSubpixelGrass(mesh, placements.length, .009);
      group.add(mesh); meshes.push(mesh);
    }
  }

  // Rosettes spread in small colonies through meadow gaps. Each plant retains
  // a low leafy silhouette beside the thin blades, particularly along path edges.
  const rosettes: Placement[] = [], herbRandom = seededRandom(layout.seed + 1493);
  for (let patch = 0; patch < 750; patch++) {
    const cz = herbRandom() * 316 - 158, side = herbRandom() < .73 ? 1 : -1;
    const cx = layout.roadX(cz) + side * (6.7 + herbRandom() ** 1.7 * 24);
    const count = 3 + Math.floor(herbRandom() * 7);
    for (let i = 0; i < count; i++) {
      const x = cx + (herbRandom() - .5) * 2.9, z = cz + (herbRandom() - .5) * 4.4;
      if (grassCanGrow(layout, x, z) && footpathDistance(x, z) > .72) {
        rosettes.push({x, z, angle: herbRandom() * Math.PI * 2, scale: .62 + herbRandom() * .70});
      }
    }
  }
  const herbGeometry = makeVergeRosette();
  const herbCells = new Map<number, Placement[]>();
  for (const p of rosettes) {
    const strip = Math.floor((p.z + 64) / 128);
    if (!herbCells.has(strip)) herbCells.set(strip, []);
    herbCells.get(strip)!.push(p);
  }
  for (const [strip, placements] of herbCells) {
    const mesh = new InstancedMesh(herbGeometry, grassMaterial, placements.length);
    mesh.name = 'Coastal rosettes ' + strip; mesh.receiveShadow = true;
    placeGroundCover(mesh, placements);
    group.add(mesh); meshes.push(mesh);
  }

  const pennywort = createPennywort(layout);
  let pennywortCount = 0;
  for (const [strip, placements] of pennywort.strips) {
    const mesh = new InstancedMesh(pennywort.geometry, grassMaterial, placements.length);
    mesh.name = 'Pennywort on the mown verge ' + strip;
    mesh.receiveShadow = true;
    placeGroundCover(mesh, placements);
    thinSubpixelGrass(mesh, placements.length, .05);
    group.add(mesh); meshes.push(mesh);
    pennywortCount += placements.length;
  }

  const detailedTrees = createDetailedTreeBatches(layout, detailedPlacements, windPosition());
  for (const mesh of detailedTrees.meshes) { group.add(mesh); meshes.push(mesh); }
  const detailedCount = detailedTrees.asset?.count ?? 0; treeCount += detailedCount;
  const assets: AssetRecord[] = [
    {id: 'biota-palm-mesh-v1', kind: 'vegetation', source: 'Original pinnate crowns and curved pinna atlas: src/vegetation/palm-crowns.ts and textures.ts', license: 'Project-owned original', version: '2', seed: 500, count: palmPlacements.flat().length},
    {id:'polyhaven-jolcham-oak-bark-01',kind:'material',source:'https://polyhaven.com/a/jolcham_oak_bark_01',
      license:'CC0-1.0',version:'1k original diffuse, normal and roughness',seed:0,count:1},
    {id: 'biota-live-oak-v1', kind: 'vegetation', source: 'Original coastal live oak forms: src/vegetation/live-oak.ts', license: 'Project-owned original', version: '2', seed: 800, count: oakPlacements.flat().length},
    {id:'starr-sea-grape-leaf',kind:'vegetation',source:'Forest & Kim Starr, Lido Beach 2003. Cropped leaf from https://commons.wikimedia.org/wiki/File:Starr_031108-0019_Coccoloba_uvifera.jpg',license:'CC BY 3.0, https://creativecommons.org/licenses/by/3.0/',version:'1',seed:900,count:grapePlacements.flat().length},
    {id: 'biota-shrub-biome-v1', kind: 'vegetation', source: 'Original procedural mesh: src/vegetation/species.ts', license: 'Project-owned original', version: '1', seed: 900, count: shrubCount - palmettos.length},
    {id: 'biota-cabbage-palm', kind: 'vegetation', source: 'Original braced Sabal trunks, three costapalmate crowns: src/vegetation/species.ts and palm-crowns.ts', license: 'Project-owned original', version: '2', seed: 1373, count: nurseryPalms.length},
    {id: 'biota-saw-palmetto', kind: 'vegetation', source: 'Original pleated fan mesh: src/vegetation/species.ts', license: 'Project-owned original', version: '1', seed: 1121, count: palmettos.length},
    {id: 'biota-verge-pennywort', kind:'vegetation', source:'Original creeping pennywort: src/vegetation/verge-scan.ts', license:'Project-owned original', version:'1', seed:4971, count:pennywortCount},
    {id: 'biota-verge-rosette', kind: 'vegetation', source: 'Original coastal ground herb: src/vegetation/species.ts', license: 'Project-owned original', version: '1', seed: 1493, count: rosettes.length},
    {id: 'biota-grass-v1', kind: 'vegetation', source: 'Original procedural geometry: src/vegetation/species.ts', license: 'Project-owned original', version: '1', seed: 193, count: grassCount},
    ...(duneVines?.roots.length ? [{id:'biota-dune-vine',kind:'vegetation',source:'Original rooted railroad-vine geometry. Botanical reference https://ask.ifas.ufl.edu/publication/EP587',license:'Project-owned original',version:'1',seed:layout.seed+DUNE_VINE_SEED,count:duneVines.roots.length}] : []),
    ...(photographicVerge ? [{id:'polyhaven-grass-medium-02', kind:'vegetation', source:'https://polyhaven.com/a/grass_medium_02',
      license:'CC0-1.0', version:'1k tuft reduction', seed:layout.seed + 8127, count:scannedTufts}] : []),
    ...(bankCount ? [{id:'coastal-bank-runners',kind:'vegetation',source:'Original rooted colonies with Poly Haven Grass Medium 02 leaf maps',license:'Project-owned geometry, CC0-1.0 maps',version:'1',seed:layout.seed+71641,count:bankCount}] : []),
    ...(workshopCount ? [{id:'workshop-understory',kind:'vegetation',source:'Original service-lot sward with Poly Haven Grass Medium 02 leaf maps',license:'Project-owned geometry, CC0-1.0 maps',version:'1',seed:layout.seed+74165,count:workshopCount}] : []),
    ...(rooted ? [{id:'biota-rooted-verge',kind:'vegetation',source:'Original creeping turf; leaf maps from Poly Haven Grass Medium 02',
      license:'Project-owned geometry, CC0-1.0 maps',version:'1',seed:layout.seed+170531,count:rooted.userData.runners}] : []),
    ...(detailedTrees.asset ? [detailedTrees.asset] : []),
  ];
  group.userData.licensedTree = treeAssetStatus();
  group.userData.statistics = {trees: treeCount, licensedTrees: detailedCount, shrubs: shrubCount, grassClumps: grassCount, grassCells: grassCellCount, grassCellSize: GRASS_CELL_SIZE,
    triangles: meshes.reduce((n, m) => n + (m.geometry.index?.count ?? 0) / 3 * m.count, 0)};
  return {
    group, assets, deposits, groundCells,
    update(environment: EnvironmentState) {
      previousClock.value = clock.value; previousWind.value = wind.value;
      clock.value = environment.time; wind.value = environment.wind;
    },
    dispose() { photographicVerge?.material.dispose(); duneVineMap?.dispose(); duneVineMaterial?.dispose(); for (const geometry of new Set(meshes.map(m => m.geometry))) geometry.dispose(); meshes.forEach(m => m.dispose()); stationLeaves.dispose(); stationBark.dispose(); oakBarkMaterial.map?.dispose(); oakBarkMaterial.dispose(); barkMaterial.map?.dispose(); oakTexture?.dispose(); grapeTexture?.dispose(); palmTexture?.dispose(); fanMaterial.dispose(); detailedTrees.textures.forEach(t => t.dispose()); detailedTrees.materials.forEach(m => m.dispose()); barkMaterial.dispose(); leafMaterial.dispose(); palmMaterial.dispose(); grapeMaterial.dispose(); grassMaterial.dispose(); },
  };
}
