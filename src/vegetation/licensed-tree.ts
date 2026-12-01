import {
  Box3, ClampToEdgeWrapping, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter,
  LinearMipmapNearestFilter, Mesh, MeshStandardMaterial, MirroredRepeatWrapping,
  NearestFilter, NearestMipmapLinearFilter, NearestMipmapNearestFilter, RepeatWrapping, Texture, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetRecord } from '../core/types';
import { assertRequiredGLTFTextures } from '../world/gltf-validation';

export const TREE_ASSET_ID = 'polyhaven-island-tree-02-lod2';
export const TREE_LEAF_ALPHA_CUTOFF = .45;
export interface TreeAssetOptions {
  gltf?: string;
  basePath?: string;
  /** Callbacks receive the exact relative URI in the checked-in derived glTF. */
  loadBuffer?: (uri: string) => Promise<ArrayBuffer>;
  loadTexture?: (uri: string) => Promise<Texture>;
}
export interface TreeAssetStatus {
  state: 'unprepared' | 'ready' | 'failed';
  error?: string;
  dimensions?: [number, number, number];
  triangles?: number;
  meshes?: number;
  leafAlphaCutoff: number;
}
let template: Group | null = null;
let status: TreeAssetStatus = { state: 'unprepared', leafAlphaCutoff: TREE_LEAF_ALPHA_CUTOFF };
let preparing: Promise<TreeAssetStatus> | null = null;

export function treeAssetStatus(): TreeAssetStatus { return { ...status }; }

/** Prepare once; creation stays synchronous and uses the same glTF parser in browser/native diagnostics. */
export async function prepareTreeAsset(options: TreeAssetOptions = {}): Promise<TreeAssetStatus> {
  if (preparing) return preparing;
  preparing = (async () => {
    try {
      const basePath = options.basePath ?? '/assets/vegetation/island_tree_02/';
      const source = options.gltf ?? await fetch(basePath + 'island_tree_02_lod2.gltf').then(response => {
        if (!response.ok) throw new Error(`Island Tree 02 HTTP ${response.status}`);
        return response.text();
      });
      if (typeof source !== 'string' || !source.length) throw new Error('Tree glTF source is empty.');
      const json = JSON.parse(source);
      const leaf = json.materials.find((material: { name: string }) => material.name === 'island_tree_02_leaves');
      if (!leaf || leaf.alphaMode !== 'MASK' || leaf.alphaCutoff !== TREE_LEAF_ALPHA_CUTOFF) throw new Error('Tree alpha coverage contract changed.');
      const loader = new GLTFLoader();
      if (options.loadBuffer || options.loadTexture) loader.register(parser => {
        const buffers = new Map<number, Promise<ArrayBuffer>>();
        return {
          name: 'BIOTA_tree_native_byte_io',
          ...(options.loadBuffer ? { loadBufferView(index: number) {
            const view = parser.json.bufferViews[index];
            let buffer = buffers.get(view.buffer);
            if (!buffer) { buffer = options.loadBuffer!(parser.json.buffers[view.buffer].uri); buffers.set(view.buffer, buffer); }
            return buffer.then(bytes => bytes.slice(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
          } } : {}),
          ...(options.loadTexture ? { async loadTexture(index: number) {
            const definition = parser.json.textures[index], uri = parser.json.images[definition.source].uri;
            const texture = await options.loadTexture!(uri), sampler = parser.json.samplers?.[definition.sampler] ?? {};
            const wraps = { 33071: ClampToEdgeWrapping, 33648: MirroredRepeatWrapping, 10497: RepeatWrapping };
            const filters = { 9728: NearestFilter, 9729: LinearFilter, 9984: NearestMipmapNearestFilter, 9985: LinearMipmapNearestFilter, 9986: NearestMipmapLinearFilter, 9987: LinearMipmapLinearFilter };
            texture.name = uri; texture.flipY = false;
            texture.wrapS = wraps[sampler.wrapS as keyof typeof wraps] ?? RepeatWrapping;
            texture.wrapT = wraps[sampler.wrapT as keyof typeof wraps] ?? RepeatWrapping;
            texture.magFilter = sampler.magFilter === 9728 ? NearestFilter : LinearFilter;
            texture.minFilter = filters[sampler.minFilter as keyof typeof filters] ?? LinearMipmapLinearFilter;
            texture.anisotropy = 4; texture.generateMipmaps = true; texture.needsUpdate = true;
            parser.associations.set(texture, { textures: index });
            return texture;
          } } : {}),
        };
      });
      const result = await loader.parseAsync(source, basePath);
      await assertRequiredGLTFTextures(result, 'Island Tree 02');
      result.scene.updateMatrixWorld(true);
      const bounds = new Box3().setFromObject(result.scene, true), rooted = new Group();
      rooted.name = 'licensed-island-tree-02'; rooted.userData.assetId = TREE_ASSET_ID;
      let triangles = 0;
      result.scene.traverse(object => {
        if (!(object instanceof Mesh)) return;
        if (Array.isArray(object.material)) throw new Error('Tree primitives must retain distinct named materials.');
        const material = (object.material as MeshStandardMaterial).clone();
        const part = material.name.endsWith('_leaves') ? 'leaves' : material.name.endsWith('_branches') ? 'branches' : 'trunk';
        material.name = `licensed-tree-${part}`; material.side = DoubleSide;
        material.transparent = false; material.depthWrite = true;
        if (part === 'leaves') { material.alphaTest = TREE_LEAF_ALPHA_CUTOFF; material.alphaToCoverage = true; }
        const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld); geometry.translate(0, -bounds.min.y, 0);
        geometry.computeBoundingBox(); geometry.computeBoundingSphere();
        triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
        const mesh = new Mesh(geometry, material); mesh.name = `licensed-tree-${part}`; mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.assetId = TREE_ASSET_ID; mesh.userData.treePart = part; rooted.add(mesh);
      });
      if (triangles !== 95000 || rooted.children.length !== 3) throw new Error(`Unexpected tree budget: ${triangles} triangles / ${rooted.children.length} parts.`);
      rooted.updateMatrixWorld(true);
      const size = new Box3().setFromObject(rooted, true).getSize(new Vector3());
      template = rooted; status = { state: 'ready', dimensions: [size.x, size.y, size.z], meshes: 3, triangles, leafAlphaCutoff: TREE_LEAF_ALPHA_CUTOFF };
    } catch (error) {
      status = { state: 'failed', error: error instanceof Error ? error.message : String(error), leafAlphaCutoff: TREE_LEAF_ALPHA_CUTOFF };
      console.error(`[BIOTA] Licensed near-tree preparation failed: ${status.error}`);
    }
    return treeAssetStatus();
  })();
  return preparing;
}

/** Three rooted Y-up meshes with identity local transforms; geometries/maps are shared, materials are cloned. */
export function instantiateTreeAsset(): Group | null {
  if (status.state === 'unprepared') throw new Error('Call and await prepareTreeAsset() before creating the licensed tree.');
  if (!template) return null;
  const group = template.clone(true);
  group.traverse(object => { if (object instanceof Mesh) object.material = (object.material as MeshStandardMaterial).clone(); });
  return group;
}

export function treeAssetRecord(count: number): AssetRecord {
  return {
    id: TREE_ASSET_ID, kind: 'vegetation', license: 'CC0-1.0', seed: 0, count,
    source: 'Island Tree 02 by Rob Tuytel and Rico Cilliers, Poly Haven: https://polyhaven.com/a/island_tree_02. Derived95k LOD; source and retained file hashes in public/assets/vegetation/island_tree_02/asset-manifest.json.',
    version: '4292954a33702fc0809a2b2f17a310bb36fd1aca-biota-lod2-95k',
    dimensions: status.dimensions,
  };
}
