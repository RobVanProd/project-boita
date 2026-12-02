import { CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { seededRandom } from '../core/random';
import { materialTexture } from '../materials/textures';

const SCAN_WIDTH=1.5;
const BOARD_COUNT=5;

export function timberFinish(treated:boolean) {
  const material=new MeshStandardMaterial({map:materialTexture('wood_planks_grey','diff'),
    normalMap:materialTexture('wood_planks_grey','nor_gl'),roughnessMap:materialTexture('wood_planks_grey','rough'),
    color:treated?0xb1a28d:0xffffff,roughness:1,metalness:0,vertexColors:true});
  material.normalScale.set(.82,.82);
  material.name=treated?'preservative-treated-wood':'original-wood';
  return material;
}

/** Preserve scan scale along each physical timber, before the static world batching. */
export function mapTimberMembers(raw:Group,wood:MeshStandardMaterial,treated:MeshStandardMaterial,seed:number) {
  const rng=seededRandom(seed+7409), point=new Vector3(), face=new Vector3(), world=new Vector3();
  raw.updateMatrixWorld(true);
  raw.traverse(item=>{
    if(!(item instanceof Mesh)||(item.material!==wood&&item.material!==treated))return;
    const geo=item.geometry, pos=geo.getAttribute('position'),normal=geo.getAttribute('normal'),uv=geo.getAttribute('uv');
    geo.computeBoundingBox();
    const dimensions=geo.boundingBox!.getSize(new Vector3()).toArray();
    const axis=dimensions.indexOf(Math.max(...dimensions));
    const a=(axis+1)%3, b=(axis+2)%3;
    const sourceBoard=(Math.floor(rng()*BOARD_COUNT)+.5)/BOARD_COUNT;
    const start=rng(), tone=.91+.19*rng(),colors=[];
    for(let i=0;i<pos.count;i++){
      point.fromBufferAttribute(pos,i);face.fromBufferAttribute(normal,i);
      const end=Math.abs(face.getComponent(axis))>.85;
      const across=Math.abs(face.getComponent(a))>Math.abs(face.getComponent(b))?b:a;
      let u=sourceBoard+point.getComponent(across)/SCAN_WIDTH;
      let v=start+point.getComponent(axis)/SCAN_WIDTH;
      if(end){u=sourceBoard+point.getComponent(a)/SCAN_WIDTH;v=start+point.getComponent(b)/SCAN_WIDTH;}
      else if(geo instanceof CylinderGeometry){
        const circumference=Math.PI*dimensions[a];
        u=sourceBoard+(uv.getX(i)-.5)*circumference/SCAN_WIDTH;
      }
      uv.setXY(i,u,v);
      // Salt-grey boards above splash height, dark porous fibres on tidal pilings.
      world.copy(point).applyMatrix4(item.matrixWorld);
      const splash=world.x>18?Math.max(0,Math.min(1,(1.10-world.y)/.65)):0;
      const shade=tone*(1-.37*splash);
      colors.push(shade,shade,shade);
    }
    geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  });
}
