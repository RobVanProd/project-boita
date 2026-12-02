import { Float32BufferAttribute, type InstancedMesh } from 'three';
import type { MeshStandardNodeMaterial, Node, NodeBuilder } from 'three/webgpu';
import { attribute, diffuseColor, mix, uniform } from 'three/tsl';

/** Camera-independent per-corner diffuse-return research control on the original indexed wood. */
export async function oakReceiverControl(wood:InstancedMesh, material:MeshStandardNodeMaterial, weather:string) {
  const geometry=wood.geometry, ix=geometry.index;
  if (!ix) throw Error('Expected indexed production scaffold');
  const count=geometry.attributes.position.count, uses=new Uint32Array(count);
  for(let corner=0;corner<ix.count;corner++) uses[ix.getX(corner)]++;
  for(const channel of ['sky','bounce']){
    const response=await fetch('/transfer/'+(weather==='overcast'?'overcast':'back')+'/wood-'+channel+'.f32');
    if(!response.ok) throw Error('Missing per-corner '+channel);
    const corners=new Float32Array(await response.arrayBuffer()), vertices=new Float32Array(3*count);
    if(corners.length!==ix.count*3) throw Error('Wood corner count differs from baked receiver');
    for(let corner=0;corner<ix.count;corner++){
      const vertex=ix.getX(corner);
      for(let c=0;c<3;c++) vertices[3*vertex+c]+=corners[3*corner+c]/uses[vertex];
    }
    geometry.setAttribute('oak_'+channel,new Float32BufferAttribute(vertices,3));
  }
  const weight=uniform(0), bounce=uniform(1), prior=material.setupLightingModel;
  material.setupLightingModel=function(){
    const model=prior.call(this), indirect=model.indirect;
    model.indirect=function(builder:NodeBuilder){
      indirect.call(this,builder);
      const context=builder.getContext() as {reflectedLight:{indirectDiffuse:Node}};
      const diffuse=context.reflectedLight.indirectDiffuse;
      const surface=attribute('oak_sky','vec3').add(attribute('oak_bounce','vec3').mul(bounce)).mul(diffuseColor.rgb);
      diffuse.assign(mix(diffuse,surface,weight));
    };
    return model;
  };
  material.needsUpdate=true;
  return {weight,bounce};
}
