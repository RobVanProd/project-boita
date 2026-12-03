import { BufferGeometry, CanvasTexture, DataTexture, Mesh, MeshPhysicalMaterial, SRGBColorSpace, Texture, TextureLoader } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const directory='/assets/driver/';
let scan:Mesh<BufferGeometry,MeshPhysicalMaterial>|undefined;

function copySpecularMask(rgba: Uint8Array | Uint8ClampedArray) {
  for (let i = 0; i < rgba.length; i += 4) rgba[i + 3] = rgba[i];
}

// The photographed specular map is grayscale. Three reads intensity from
// alpha, which is uniformly opaque in the source JPEG.
function skinSpecularMap(source: Texture<HTMLImageElement>) {
  if (!source.image) return source; // Geometry-only consumers omit image data.
  if (source instanceof DataTexture) {
    // The offscreen loader supplies already-decoded RGBA bytes.
    const pixels = new Uint8Array(source.image.data as Uint8Array);
    copySpecularMask(pixels);
    source.image = { ...source.image, data: pixels };
    source.needsUpdate = true;
    return source;
  }
  const mask = document.createElement('canvas');
  mask.width = source.image.width;
  mask.height = source.image.height;
  const context = mask.getContext('2d')!;
  context.drawImage(source.image, 0, 0);
  const pixels = context.getImageData(0, 0, mask.width, mask.height);
  copySpecularMask(pixels.data);
  context.putImageData(pixels, 0, 0);
  return new CanvasTexture(mask);
}

/** The source bust includes shoulders. Keep its face and neck above the shirt collar. */
export async function prepareDriverScan(bytes?:ArrayBuffer) {
  const loader=new TextureLoader();
  const file=bytes ?? await fetch(directory+'LeePerrySmith.glb').then(r=>{
    if(!r.ok)throw Error('Driver scan HTTP '+r.status);return r.arrayBuffer();
  });
  if(!file)throw Error('Empty driver scan');
  const [model,albedo,normal,specular]=await Promise.all([
    new GLTFLoader().parseAsync(file,directory),loader.loadAsync(directory+'Map-COL.jpg'),
    loader.loadAsync(directory+'Infinite-Level_02_Tangent_SmoothUV.jpg'),loader.loadAsync(directory+'Map-SPEC.jpg'),
  ]);
  const source=model.scene.getObjectByName('LeePerrySmith');
  if(!(source instanceof Mesh) || !source.geometry.index)throw Error('Driver scan is missing its indexed face mesh');
  const g=source.geometry.clone(),pos=g.getAttribute('position'),index=g.index!,triangles:number[]=[];
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    if(Math.max(pos.getY(a),pos.getY(b),pos.getY(c))> -1.55)triangles.push(a,b,c);
  }
  g.setIndex(triangles);
  g.scale(.047,.047,.047);g.translate(.003,-.071,-.009);
  // Tuck the base of the scanned neck inside the opening of the driver's shirt.
  const scaled=g.getAttribute('position');
  for(let i=0;i<scaled.count;i++){
    const y=scaled.getY(i),x=scaled.getX(i),z=scaled.getZ(i);
    if(y>=-.092)continue;
    const taper=Math.min(1,Math.max(0,(-.092-y)/.032));
    const ratio=1-taper*(1-Math.min(1,.048/Math.max(.001,Math.hypot(x,z))));
    scaled.setXYZ(i,x*ratio,y,z*ratio);
  }
  g.computeBoundingBox();g.computeBoundingSphere();
  albedo.colorSpace=SRGBColorSpace;
  const skin=new MeshPhysicalMaterial({map:albedo,normalMap:normal,roughness:.61,specularIntensity:.46,specularIntensityMap:skinSpecularMap(specular)});
  skin.normalScale.set(.60,.60);skin.name='Lee Perry-Smith photographic skin';
  scan=new Mesh(g,skin);scan.castShadow=scan.receiveShadow=true;
}
export function scannedDriverHead(){return scan ? new Mesh(scan.geometry.clone(),scan.material) : null;}
