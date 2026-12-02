import { Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, Material, Mesh, MeshLambertMaterial, Scene, Sphere, Texture, Vector3 } from 'three';
import { MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, PMREMGenerator, type Node, type NodeBuilder, type WebGPURenderer } from 'three/webgpu';
import { Fn, float, mix, materialRoughness, normalViewGeometry, roughness, pmremTexture, positionWorld, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import { setCabinGlazing } from '../world/cabin-glazing';

type Surface=Material & {color?:Color;map?:Texture;alphaMap?:Texture;vertexColors?:boolean;colorNode?:Node|null};
const centre=new Vector3(-36.8,4.05,-15);
const roomMin=new Vector3(-67,2.3,-53), roomMax=new Vector3(-17,18,17);

/** Project a reflected ray to the finite service-yard envelope before looking
 * it up from the capture origin. The large open sky retains its angular bearing. */
function projectedRay(ray:Node) {
  const direction=ray.normalize().toVar();
  const edge=direction.greaterThanEqual(0).select(uniform(roomMax),uniform(roomMin));
  const safe=direction.abs().max(.0001).mul(direction.greaterThanEqual(0).select(vec3(1),vec3(-1)));
  const distances=edge.sub(positionWorld).div(safe);
  const exit=distances.x.min(distances.y).min(distances.z).max(0);
  return positionWorld.add(direction.mul(exit)).sub(uniform(centre)).normalize();
}


/** Static angular reflection of the service yard. Fade into the coast sky as the car leaves its vicinity. */
export class RoadsideReflections {
  private capture=new Scene();
  private silhouettes=new Scene();
  private coverage=pmremTexture(new Texture());
  private coverageTarget:ReturnType<PMREMGenerator['fromScene']>|null=null;
  private key=new DirectionalLight();
  private fill=new HemisphereLight();
  private local=pmremTexture(new Texture());
  private distant=pmremTexture(new Texture());
  private active=uniform(1);
  private target:ReturnType<PMREMGenerator['fromScene']>|null=null;

  constructor(renderer:WebGPURenderer,scenery:Group[],cars:Group,private legacy=false,varianceAA=true){
    const surfaces=new Map<Material,Material>();
    const masks=new Map<Material,MeshBasicNodeMaterial>();
    this.capture.background=new Color(0,0,0);
    this.silhouettes.background=new Color(0,0,0);
    const bounds=new Sphere();
    for(const root of scenery){
      root.updateMatrixWorld(true);
      root.traverse(o=>{
        if(!(o instanceof Mesh)||Array.isArray(o.material)||o.userData.grassCell)return;
        const m=o.material as Surface;
        if(m.transparent || o.name.includes('grass') || o.name.includes('rosettes'))return;
        const instanced=o instanceof InstancedMesh;
        if(instanced){if(!o.boundingSphere)o.computeBoundingSphere();bounds.copy(o.boundingSphere!);}
        else{if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();bounds.copy(o.geometry.boundingSphere!);}
        bounds.applyMatrix4(o.matrixWorld);
        if(bounds.distanceToPoint(centre)>105)return;
        let surface=surfaces.get(m);
        if(!surface){
          const ground=o.name.includes('terrain-and-seabed') || o.name.includes('extension') || o.name.includes('headland');
          const options={color:ground&&legacy?0x716e4f:(m.color??0xffffff),map:m.map??null,alphaMap:m.alphaMap??null,
            vertexColors:m.vertexColors??false,alphaTest:m.alphaTest,side:m.side};
          if(!legacy && m.colorNode){
            // The roadway stores wear masks in COLOR_0 and samples its aggregate
            // in its colorNode. Evaluate that same graph from the probe position.
            const physicalColor=new MeshLambertNodeMaterial(options);
            physicalColor.colorNode=m.colorNode;
            surface=physicalColor;
          }else surface=new MeshLambertMaterial(options);
          surfaces.set(m,surface);
        }
        // Geometry and planting matrices are immutable; capture only their static silhouettes.
        const shell=instanced ? new InstancedMesh(o.geometry,surface,0) : new Mesh(o.geometry,surface);
        if(shell instanceof InstancedMesh && instanced){
          shell.instanceMatrix=o.instanceMatrix;shell.instanceColor=o.instanceColor;shell.count=o.count;
          shell.boundingSphere=o.boundingSphere;
        }
        shell.matrixAutoUpdate=false;shell.matrix.copy(o.matrixWorld);this.capture.add(shell);
        if(!legacy){
          let mask=masks.get(m);
          if(!mask){
            mask=new MeshBasicNodeMaterial({color:0xffffff,side:m.side,alphaTest:m.alphaTest});
            if(m.alphaTest>0){
              const diffuseAlpha=m.map?texture(m.map).a:float(1);
              mask.opacityNode=m.alphaMap?diffuseAlpha.mul(texture(m.alphaMap).g):diffuseAlpha;
            }
            masks.set(m,mask);
          }
          // Share the immutable instance and geometry buffers with the lit shell.
          const silhouette=instanced?new InstancedMesh(o.geometry,mask,0):new Mesh(o.geometry,mask);
          if(silhouette instanceof InstancedMesh&&instanced){
            silhouette.instanceMatrix=o.instanceMatrix;silhouette.count=o.count;silhouette.boundingSphere=o.boundingSphere;
          }
          silhouette.matrixAutoUpdate=false;silhouette.matrix.copy(o.matrixWorld);this.silhouettes.add(silhouette);
        }
      });
    }
    this.capture.add(this.key,this.key.target,this.fill);
    const edges=positionWorld.sub(uniform(roomMin)).min(uniform(roomMax).sub(positionWorld));
    const inside=edges.x.min(edges.z).min(edges.y.add(3));
    const blend=smoothstep(0,3,inside).mul(this.active);
    const environment=legacy?mix(this.distant,this.local,smoothstep(14,90,positionWorld.distance(uniform(centre))).oneMinus().mul(this.active)):Fn((builder:NodeBuilder)=>{
      const context=(builder as NodeBuilder & {context:{getUV:()=>Node;getTextureLevel:()=>Node}}).context;
      if(!context.getUV||!context.getTextureLevel)return this.distant;
      const level=context.getTextureLevel();
      // Diffuse irradiance is supplied by the sky + visibility/bounce field.
      // Only the directional reflection lookup needs a local parallax correction.
      if(level===float(1))return this.distant;
      const ray=context.getUV(), localRay=projectedRay(ray);
      const filtered=this.local.context({getUV:()=>localRay,getTextureLevel:()=>level});
      const covered=this.coverage.context({getUV:()=>localRay,getTextureLevel:()=>level}).r.clamp();
      // Only scenery has a finite ray intersection. Clouds stay at their true
      // angular direction, including at the boundary of a roof or tree.
      return mix(this.distant,filtered.add(this.distant.mul(covered.oneMinus())),blend);
    })();
    const materials=new Map<Material,Material>();
    for(const root of [cars,...scenery])root.traverse(o=>{
      if(!(o instanceof Mesh)||Array.isArray(o.material))return;
      const source=o.material;
      // Steel, rim and mirror slots see the same incident field as body paint.
      // Their authored roughness selects the appropriate PMREM footprint.
      const hardware=/_m_veh_(rim|metal_chrome|metal_steel|mirror|plastic_gloss|window|windshield|glass)$/.test(source.name);
      const hero=['carconcept-Glass','carconcept-Paint 1 Carmine','layered-car-paint'].includes(source.name);
      const glazing=['marina-window-glass','harbor-window-bands','outer-key-glazed-railings'].includes(source.name);
      const assignEnvironment=source.userData.cityVehiclePaint || hero || (!legacy&&(hardware||glazing));
      // Both painted panels and curved rim spokes can span many surface
      // orientations within one pixel. Keep the scanned roughness as the
      // intrinsic width before integrating the geometric normal footprint.
      const filterGloss=varianceAA && (source.userData.cityVehiclePaint===true || source.name.endsWith('_m_veh_rim'));
      if(!assignEnvironment&&!filterGloss)return;
      let derived=materials.get(source);
      if(!derived){
        const node=renderer.library.fromMaterial(source);
        if(!node || !('envNode' in node))return;
        if(assignEnvironment)node.envNode=environment;
        if(filterGloss && node instanceof MeshStandardNodeMaterial){
          const variants=node.setupVariants;
          node.setupVariants=function(builder:NodeBuilder){
            variants.call(this,builder);
            // A one-pixel box has variance 1/12 on each axis. Approximate the
            // unresolved normal distribution in GGX slope-width space (alpha=r²).
            // Constant normals preserve the authored finish, including its map.
            const dx=normalViewGeometry.dFdx(),dy=normalViewGeometry.dFdy();
            const variance=dx.dot(dx).add(dy.dot(dy)).div(12);
            const intrinsic=this.roughnessNode?float(this.roughnessNode):materialRoughness;
            roughness.assign(intrinsic.max(.0525).pow(4).add(variance).min(1).pow(.25));
          };
        }
        if (source.name === 'carconcept-Glass' && node instanceof MeshPhysicalNodeMaterial) {
          setCabinGlazing(node, source.userData.laminatedWindshield === true);
        }
        derived=node;materials.set(source,node);
      }
      o.material=derived;
    });
  }

  refresh(generator:PMREMGenerator,sky:Mesh,farField:Texture,sun:DirectionalLight,hemi:HemisphereLight,night:boolean,skyE?:Vector3){
    this.distant.value=farField;
    this.active.value=night?0:1;
    if(night){this.local.value=farField;if(!this.coverageTarget)this.coverage.value=farField;return;}
    if(!this.legacy && !this.coverageTarget){
      this.coverageTarget=generator.fromScene(this.silhouettes,0,.16,500000,{size:64,position:centre});
      this.coverage.value=this.coverageTarget.texture;
    }
    this.key.position.copy(sun.position).sub(sun.target.position);
    if(!this.legacy && 'colorNode' in sun)Object.assign(this.key,{colorNode:sun.colorNode});
    this.key.color.copy(sun.color);this.key.intensity=sun.intensity;
    this.fill.color.copy(hemi.color);this.fill.groundColor.copy(hemi.groundColor);
    if(skyE){this.fill.color.setRGB(skyE.x,skyE.y,skyE.z);this.fill.groundColor.setRGB(0,0,0);this.fill.intensity=1;}
    else this.fill.intensity=hemi.intensity;
    const skyShell=new Mesh(sky.geometry,sky.material);skyShell.scale.copy(sky.scale);skyShell.frustumCulled=false;if(this.legacy)this.capture.add(skyShell);
    try{
      const fresh=generator.fromScene(this.capture,0,.16,500000,{size:64,position:centre});
      const prior=this.target;this.target=fresh;this.local.value=fresh.texture;prior?.dispose();
    }finally{this.capture.remove(skyShell);}
  }
}
