import { Float32BufferAttribute, type InstancedMesh } from 'three';
import type { MeshStandardNodeMaterial, Node, NodeBuilder } from 'three/webgpu';
import type PhysicalLightingModel from 'three/src/nodes/functions/PhysicalLightingModel.js';
import { attribute, diffuseColor, mix, specularF90, uniform, vec3 } from 'three/tsl';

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
  const weight=uniform(0), bounce=uniform(1), localSpecular=uniform(0), prior=material.setupLightingModel;
  material.setupLightingModel=function(){
    const model=prior.call(this) as PhysicalLightingModel, indirect=model.indirect;
    model.indirect=function(builder:NodeBuilder){
      indirect.call(this,builder);
      const context=builder.getContext() as {reflectedLight:{indirectDiffuse:Node;indirectSpecular:Node}};
      const diffuse=context.reflectedLight.indirectDiffuse;
      const incident=attribute('oak_sky','vec3').add(attribute('oak_bounce','vec3').mul(bounce));
      diffuse.assign(mix(diffuse,incident.mul(diffuseColor.rgb),weight));
      // At the measured 0.9–1.0 bark roughness the PMREM radiance and cosine
      // irradiance lobes both approach a broad normal-oriented hemisphere.
      const single=vec3(0).toVar(),multiple=vec3(0).toVar();
      model.computeMultiscattering(single,multiple,specularF90);
      const spec=context.reflectedLight.indirectSpecular;
      spec.assign(mix(spec,incident.mul(single.add(multiple)),localSpecular));
    };
    return model;
  };
  material.needsUpdate=true;
  return {weight,bounce,localSpecular};
}
