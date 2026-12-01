import {
  DataTexture, Float32BufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, Texture, Vector3,
} from 'three';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import type { AssetRecord, WorldLayout } from '../core/types';
import { buildLeafMipChain } from './alpha-mips';
import { ThinLeafMaterial } from './material';
import { instantiateTreeAsset, treeAssetRecord, treeAssetStatus, TREE_LEAF_ALPHA_CUTOFF } from './licensed-tree';

export interface DetailedTreePlacement { x: number; z: number; angle: number }

export function detailedTreePlacements(layout: WorldLayout): DetailedTreePlacement[] {
  if (treeAssetStatus().state !== 'ready') return [];
  // Four authored locations retain the scanned tree's ~4m crown / 3.4m height.
  // These use actual pavement margins, not the broader reserved tree corridor.
  return [
    {x: layout.roadX(-32) + 10.8, z: -32, angle: .27},
    {x: layout.roadX(-67) + 12.4, z: -67, angle: 2.0},
    {x: layout.roadX(34) + 12.3, z: 34, angle: 4.1},
    {x: -75.2, z: 4, angle: 5.0},
  ];
}

function coverageMap(source: Texture, cutoff: number): DataTexture {
  const sourceImage = source.image as {width: number; height: number; data?: ArrayLike<number>};
  const {width, height} = sourceImage;
  let rgba: Uint8Array;
  if (sourceImage.data) {
    rgba = Uint8Array.from(sourceImage.data);
  } else {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Leaf coverage preprocessing requires a readable Canvas2D context.');
    context.drawImage(source.image as CanvasImageSource, 0, 0);
    rgba = new Uint8Array(context.getImageData(0, 0, width, height).data);
  }
  const chain = buildLeafMipChain({data: rgba, width, height}, cutoff);
  const texture = new DataTexture(chain.mipmaps[0].data, width, height);
  texture.name = `${source.name}: coverage-preserving mips`;
  texture.colorSpace = source.colorSpace; texture.flipY = source.flipY;
  texture.channel = source.channel; texture.wrapS = source.wrapS; texture.wrapT = source.wrapT;
  texture.offset.copy(source.offset); texture.repeat.copy(source.repeat); texture.center.copy(source.center);
  texture.rotation = source.rotation; texture.matrix.copy(source.matrix); texture.matrixAutoUpdate = source.matrixAutoUpdate;
  texture.anisotropy = source.anisotropy;
  texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter;
  texture.generateMipmaps = false; texture.mipmaps = chain.mipmaps; texture.needsUpdate = true;
  texture.userData.alphaCoverage = {threshold: cutoff, referenceCoverage: chain.referenceCoverage, terminalMipSize: 2, reports: chain.reports};
  return texture;
}

export function createDetailedTreeBatches(layout: WorldLayout, placements: DetailedTreePlacement[], positionNode: Node) {
  const meshes: InstancedMesh[] = [], materials: MeshPhysicalNodeMaterial[] = [], textures: Texture[] = [];
  let asset: AssetRecord | null = null;
  if (!placements.length) return {meshes, materials, textures, asset};
  const source = instantiateTreeAsset();
  if (!source) return {meshes, materials, textures, asset};
  const height = treeAssetStatus().dimensions![1];
  const matrix = new Matrix4(), orientation = new Quaternion(), up = new Vector3(0, 1, 0), scale = new Vector3(1, 1, 1);
  for (const child of source.children) {
    if (!(child instanceof Mesh)) continue;
    const original = child.material as MeshStandardMaterial;
    const leaf = child.userData.treePart === 'leaves';
    const parameters = {
      color: original.color.clone(), map: original.map, normalMap: original.normalMap, normalMapType: original.normalMapType,
      normalScale: original.normalScale.clone(), roughness: original.roughness, roughnessMap: original.roughnessMap,
      metalness: original.metalness, metalnessMap: original.metalnessMap, aoMap: original.aoMap, aoMapIntensity: original.aoMapIntensity,
      emissive: original.emissive.clone(), emissiveMap: original.emissiveMap, emissiveIntensity: original.emissiveIntensity,
      side: original.side, vertexColors: original.vertexColors, flatShading: original.flatShading,
      ior: original instanceof MeshPhysicalMaterial ? original.ior : 1.46,
      specularIntensity: original instanceof MeshPhysicalMaterial ? original.specularIntensity : .65,
      alphaTest: leaf ? TREE_LEAF_ALPHA_CUTOFF : 0, alphaToCoverage: leaf, transparent: false, depthWrite: true,
    };
    const material = leaf ? new ThinLeafMaterial(parameters, .00024) : new MeshPhysicalNodeMaterial(parameters);
    material.name = `${child.name}: shared wind`; material.positionNode = positionNode;
    if (leaf && original.map) { const map = coverageMap(original.map, TREE_LEAF_ALPHA_CUTOFF); material.map = map; textures.push(map); }
    const geometry = child.geometry.clone(), positions = geometry.getAttribute('position');
    const bend = new Float32Array(positions.count);
    for (let i = 0; i < bend.length; i++) bend[i] = Math.max(0, Math.min(1, positions.getY(i) / height));
    geometry.setAttribute('bend', new Float32BufferAttribute(bend, 1));
    const mesh = new InstancedMesh(geometry, material, placements.length);
    mesh.name = `${child.name}: ${placements.length} coastal specimens`;
    mesh.userData.assetId = source.userData.assetId; mesh.userData.treePart = child.userData.treePart;
    mesh.castShadow = mesh.receiveShadow = true;
    placements.forEach((p, index) => {
      orientation.setFromAxisAngle(up, p.angle);
      matrix.compose(new Vector3(p.x, layout.heightAt(p.x, p.z) - .015, p.z), orientation, scale);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingBox(); mesh.computeBoundingSphere();
    mesh.boundingBox!.expandByScalar(.6); mesh.boundingSphere!.radius += .6;
    meshes.push(mesh); materials.push(material); original.dispose();
  }
  asset = treeAssetRecord(placements.length);
  return {meshes, materials, textures, asset};
}
