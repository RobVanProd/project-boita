import { Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import { box, quad, rod } from './geometry';

type YardMaterials = Record<'metal' | 'rubber' | 'wood' | 'trim' | 'darkWood', MeshStandardMaterial>;
const xyz = (x:number,y:number,z:number) => new Vector3(x,y,z);

function chassisRail(group:Group,from:Vector3,to:Vector3,width:number,depth:number,material:MeshStandardMaterial) {
  const delta=to.clone().sub(from);
  const member=box(group,[width,depth,delta.length()],from.clone().lerp(to,.5).toArray(),material,.004);
  member.quaternion.setFromUnitVectors(xyz(0,0,1),delta.normalize());
}

/** Existing skiff's empty bunk trailer in the turning apron. The jack foot
 * and tyre contact patches establish the local pavement elevation. */
export function addYardTrailer(raw:Group,m:YardMaterials) {
  const rig=new Group();
  rig.name='Galvanized skiff bunk trailer';
  rig.position.set(-52.4,2.69,-9.6);
  rig.rotation.y=.31;
  raw.add(rig);
  const beamY=.47,axleZ=-.66;
  for(const side of [-1,1]){
    const sx=side*.77;
    chassisRail(rig,xyz(sx,beamY,-2.46),xyz(sx,beamY,.49),.074,.10,m.metal);
    chassisRail(rig,xyz(sx,beamY,.49),xyz(side*.045,beamY,2.32),.074,.10,m.metal);
    // Carpeted bunks cant toward the keel. Each articulating saddle spans
    // the steel crossmember rather than projecting from the hull.
    const bunk=box(rig,[.112,.075,2.78],[side*.56,.764,-.72],m.darkWood,.009);
    bunk.rotation.z=side*.17;
    for(const z of [-1.55,.11]){
      box(rig,[.042,.24,.065],[side*.56,.629,z],m.metal,.004);
      box(rig,[.15,.032,.12],[side*.56,.73,z],m.metal,.003);
    }
    const wheelX=side*.976,rad=.282;
    const axle = (radius:number,a:number,b:number,material:MeshStandardMaterial) =>
      rod(rig,xyz(side*a,rad,axleZ),xyz(side*b,rad,axleZ),radius,material,radius,24);
    const tire=new Mesh(new TorusGeometry(.209,.073,10,36),m.rubber);
    tire.rotation.y=Math.PI/2;tire.position.set(wheelX,rad,axleZ);
    tire.castShadow=tire.receiveShadow=true;rig.add(tire);
    axle(.155,.925,1.028,m.trim);
    axle(.077,1.024,1.056,m.metal);
    for(let lug=0;lug<5;lug++){
      const ang=lug*Math.PI*2/5, y=rad+.093*Math.cos(ang),z=axleZ+.093*Math.sin(ang);
      rod(rig,xyz(side*1.026,y,z),xyz(side*1.041,y,z),.012,m.metal,.012,6);
    }
    const cheek=.118,rz=.389,ry=.375;
    for(let i=0;i<13;i++){
      const a=(-.18+i/13*1.36)*Math.PI,b=(-.18+(i+1)/13*1.36)*Math.PI;
      const skin=(angle:number,x:number):[number,number,number]=>[wheelX+x,rad+Math.sin(angle)*ry,axleZ+Math.cos(angle)*rz];
      quad(rig,[skin(a,-cheek),skin(a,cheek),skin(b,cheek),skin(b,-cheek)],m.metal);
      const x=side*cheek;
      const p=skin(a,x),q=skin(b,x);
      quad(rig,[q,p,[p[0],p[1]-.018,p[2]],[q[0],q[1]-.018,q[2]]],m.metal);
    }
    const tail=box(rig,[.14,.092,.043],[sx,.49,-2.513],m.rubber,.01);
    box(rig,[.111,.06,.016],[sx,.49,tail.position.z-.026],m.trim,.006);
  }
  for(const z of [-2.38,-1.55,.11]){
    chassisRail(rig,xyz(-.77,beamY,z),xyz(0,beamY-.072,z),.069,.069,m.metal);
    chassisRail(rig,xyz(0,beamY-.072,z),xyz(.77,beamY,z),.069,.069,m.metal);
  }
  rod(rig,xyz(-.99,.282,axleZ),xyz(.99,.282,axleZ),.038,m.metal,.038,12);
  box(rig,[.083,.094,1.11],[0,beamY,2.58],m.metal,.007);
  box(rig,[.12,.09,.25],[0,beamY+.021,3.13],m.metal,.021);
  chassisRail(rig,xyz(0,beamY,1.49),xyz(0,1.16,1.27),.075,.069,m.metal);
  rod(rig,xyz(-.12,1.15,1.25),xyz(.12,1.15,1.25),.071,m.rubber,.071,14);
  rod(rig,xyz(.105,.035,2.37),xyz(.105,.62,2.37),.022,m.metal,.025,8);
  box(rig,[.14,.02,.17],[.105,.010,2.37],m.metal,.004);
  rod(rig,xyz(.105,.63,2.37),xyz(.105,.63,2.48),.012,m.metal,.012,8);
  return rig;
}
