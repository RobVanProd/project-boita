import { Color, Vector3 } from 'three';
import { PlantGeometry } from './geometry';

interface Branch { position:Vector3; radius:number }

/** Alternate leaves along each terminal shoot. Each lamina cups about the
 * photographed midrib and touches the twig at the actual petiole in the image. */
export function seaGrapeFoliage(clusters:Branch[],wood:PlantGeometry,height:number,rng:()=>number) {
  const leaves=new PlantGeometry(height+2.4),twig=new Color('#8d8371');
  const up=new Vector3(0,1,0),p=new Vector3(),side=new Vector3(),along=new Vector3(),face=new Vector3();
  for(let i=0;i<255;i++){
    const branch=clusters[i%clusters.length];
    const az=rng()*Math.PI*2,r=branch.radius*Math.sqrt(rng());
    const lateral=new Vector3(Math.cos(az),0,Math.sin(az));
    const joint=branch.position.clone().addScaledVector(lateral,r*.58);
    joint.y+=(rng()-.22)*r*.52;
    const end=joint.clone().addScaledVector(lateral,.29+r*.55);
    end.x+=(rng()-.5)*.24;end.z+=(rng()-.5)*.24;end.y+=.07+rng()*.38;
    wood.tube([branch.position,joint,end],[.011,.007,.002],twig,4);
    const count=6+Math.floor(rng()*5);
    const roll0=rng()*Math.PI*2;
    for(let j=0;j<count;j++){
      const f=(j+.6)/count,a=az+roll0+j*2.68+rng()*.31;
      const stem=joint.clone().lerp(end,f);
      along.set(Math.cos(a),-.30+rng()*.94,Math.sin(a)).normalize();
      side.crossVectors(up,along).normalize().applyAxisAngle(along,(rng()-.5)*1.20);
      face.crossVectors(along,side).normalize();
      // The Lido Beach source registration spans 400 x 362 units with attachment
      // at (248,286). Most mature laminae are 14 to 25 cm across in this stand.
      const width=.13+.125*rng(),length=width*362/400;
      const tint=new Color().setRGB(.88+rng()*.11,.88+rng()*.10,.83+rng()*.12);
      const top=leaves.positions.length/3;
      const coords=[[0,0],[1,0],[1,1],[0,1],[.62,1-286/362]];
      for(const [u,v] of coords){
        const du=u-.62,dv=v-(1-286/362);
        p.copy(stem).addScaledVector(side,du*width).addScaledVector(along,dv*length)
          .addScaledVector(face,-width*(.22*du*du+.10*dv*dv));
        leaves.vertex(p,tint,u,v);
      }
      leaves.indices.push(top,top+1,top+4,top+1,top+2,top+4,top+2,top+3,top+4,top+3,top,top+4);
    }
  }
  return leaves.build();
}
