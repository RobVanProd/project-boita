import { ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, LinearMipmapNearestFilter,
  MirroredRepeatWrapping, NearestFilter, NearestMipmapLinearFilter, NearestMipmapNearestFilter, RepeatWrapping, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assertRequiredGLTFTextures } from '../world/gltf-validation';

export interface PlantAssetOptions {
  gltf?: string;
  basePath?: string;
  /** Callbacks receive the exact relative URI in the checked-in derived glTF. */
  loadBuffer?: (uri: string) => Promise<ArrayBuffer>;
  loadTexture?: (uri: string) => Promise<Texture>;
}

export async function loadPlantGLTF(source: string, basePath: string, options: PlantAssetOptions, label: string) {
  const loader = new GLTFLoader();
  if (options.loadBuffer || options.loadTexture) loader.register(parser => {
    const buffers = new Map<number, Promise<ArrayBuffer>>();
    return {
      name: 'BIOTA_plant_native_byte_io',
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
  await assertRequiredGLTFTextures(result, label);
  return result;
}
