import { Mesh, type Object3D, type SpotLight } from 'three';
import { Fn, float, lightPosition, lightTargetPosition, positionWorld, smoothstep, uniform, vec2, vec3 } from 'three/tsl';

// The cab roof and pillars shelter the interior from overhead practicals.
// A per-object transmission factor avoids one additional shadow map per lamp.
const cabinTransmission=uniform(1).onObjectUpdate(frame=>frame.object?.userData.practicalTransmission??1);

export function markCabinSurfaces(root:Object3D) {
  root.traverse(object=>{
    if(!(object instanceof Mesh))return;
    const materials=Array.isArray(object.material)?object.material:[object.material];
    let occupant=false;
    for(let parent=object.parent;parent;parent=parent.parent){
      if(parent.userData.assetId==='driver-mannequin'||parent.userData.assetId==='lee-perry-smith-head'){occupant=true;break;}
    }
    if(occupant||materials.some(m=>/interior|dashboard|floormat|upholstery|cabin-|driver|mannequin/i.test(m.name))){
      object.userData.practicalTransmission=.055;
    }else if(materials.some(m=>/glass/i.test(m.name))){
      object.userData.practicalTransmission=.17;
    }
  });
}

export function configurePracticalLight(light:SpotLight,headlight=false) {
  if(headlight){
    // Three r181 uses the full spot intensity outside the projector. Include the
    // cone down to its 0.1 m inverse-square clamp radius, even at the rim.
    light.shadow.camera.near=Math.min(light.shadow.camera.near,.1*Math.cos(light.angle));
    light.shadow.camera.updateProjectionMatrix();
  }
  const halfSpacing=uniform(.66).onRenderUpdate(()=>light.userData.beamHalfSpacing??.66);
  Object.assign(light,{colorNode:Fn(()=>{
    if(!headlight)return vec3(cabinTransmission);
    const forward=lightTargetPosition(light).sub(lightPosition(light)).normalize();
    const right=forward.cross(vec3(0,1,0)).normalize();
    const displacement=positionWorld.sub(lightPosition(light));
    const distanceForward=displacement.dot(forward).max(.15);
    const elevation=displacement.dot(right.cross(forward)).div(distanceForward);
    // Tangents of the emission angles for the left and right lamp centres.
    // The measured low-beam pattern peaks about 1° right and 2° below horizontal
    // (FHWA-HRT-04-148, fig. 18). The two analytic lobes approximate its shape.
    const azimuth=displacement.dot(right).add(vec2(halfSpacing,halfSpacing.negate()))
      .div(distanceForward).sub(.0175);
    const fromPeak=elevation.add(.035);
    const angularLobe=(width:number,height:number)=>{
      const horizontal=azimuth.div(width),vertical=fromPeak.div(height);
      const radius=horizontal.mul(horizontal).add(vertical.mul(vertical)).add(1);
      const weights=float(1).div(radius.mul(radius));
      return weights.x.add(weights.y).mul(.5);
    };
    const distribution=angularLobe(.115,.045).mul(.86).add(angularLobe(.31,.12).mul(.14));
    const cutoff=float(1).sub(smoothstep(-.023,.012,elevation).mul(.987));
    return vec3(distribution.mul(cutoff).mul(cabinTransmission.max(.15)));
  })});
}
