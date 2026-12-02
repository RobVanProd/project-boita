import { DoubleSide, Group, MeshStandardMaterial, Vector3 } from 'three';
import { box, quad, rod } from './geometry';

type Materials = Record<'wood' | 'roof' | 'metal' | 'trim' | 'rubber' | 'white', MeshStandardMaterial>;

/** The north end of the outboard shop doubles as a covered skiff repair stand. */
export function addRepairShelter(shop: Group, endWall: number, m: Materials) {
  const shed = new Group();
  shed.position.x = endWall;
  shop.add(shed);

  const canopy = m.roof.clone();
  canopy.name = 'salt-faded-shed-roof';
  canopy.color.setHex(0xb9b2a3);
  canopy.side = DoubleSide;
  quad(shed, [[.06,3.36,-4.65],[-3.5,2.83,-4.65],[-3.5,2.83,4.65],[.06,3.36,4.65]], canopy, [3,6]);
  for (let z = -4.5; z <= 4.5; z += .30) {
    rod(shed, new Vector3(0,3.37,z), new Vector3(-3.5,2.84,z), .018, canopy, .018, 5);
  }
  box(shed, [.12,.17,9.22], [-3.26,2.74,0], m.wood);
  for (const z of [-4.38, 0, 4.38]) {
    box(shed, [.13,2.67,.13], [-3.26,1.30,z], m.wood);
    rod(shed, new Vector3(-3.26,2.11,z), new Vector3(-2.55,2.88,z), .055, m.wood, .055, 4);
    rod(shed, new Vector3(-3.34,2.76,z), new Vector3(0,3.26,z), .07, m.wood, .07, 4);
  }

  const boat = new Group();
  boat.position.set(-1.72, .63, .66);
  boat.rotation.y = -.06;
  shed.add(boat);
  const hull = new MeshStandardMaterial({color:0x386969, roughness:.57, side:DoubleSide});
  hull.name = 'maintenance-skiff-faded-teal';
  // Stations run aft to forward. A raised, narrowing sheer and chine give the bow its rake.
  const stations = [
    {z:-2.30, beam:.76, keel:.00, sheer:.65},
    {z:-1.55, beam:.88, keel:.00, sheer:.65},
    {z:-.20, beam:.92, keel:.02, sheer:.67},
    {z:1.03, beam:.77, keel:.09, sheer:.70},
    {z:1.78, beam:.50, keel:.22, sheer:.81},
    {z:2.22, beam:.23, keel:.39, sheer:.92},
    {z:2.47, beam:.035, keel:.63, sheer:1.02},
  ];
  const rim = (s:typeof stations[number], side:number) => new Vector3(side*s.beam, s.sheer, s.z);
  const chine = (s:typeof stations[number], side:number) => new Vector3(side*s.beam*.78,s.keel+.15,s.z);
  const keel = (s:typeof stations[number]) => new Vector3(0,s.keel,s.z);
  for(let i=1;i<stations.length;i++) {
    const a=stations[i-1], b=stations[i];
    for(const side of [-1,1]){
      const upper=[rim(a,side),rim(b,side),chine(b,side),chine(a,side)];
      const lower=[chine(a,side),chine(b,side),keel(b),keel(a)];
      if(side===-1){upper.reverse();lower.reverse();}
      quad(boat,upper.map(p=>p.toArray()),hull);
      quad(boat,lower.map(p=>p.toArray()),hull);
      rod(boat,rim(a,side),rim(b,side),.037,m.white,.037,7);
      const rubRail=new Vector3(0,-.085,0);
      rod(boat,rim(a,side).add(rubRail),rim(b,side).add(rubRail),.019,m.rubber,.019,6);
    }
  }
  for(const s of [stations[0],stations.at(-1)!]) {
    quad(boat,[rim(s,-1),rim(s,1),chine(s,1),chine(s,-1)].map(p=>p.toArray()),hull);
    const tip=keel(s);
    rod(boat,chine(s,-1),tip,.024,hull);
    rod(boat,tip,chine(s,1),.024,hull);
  }
  for(const [z,halfWidth] of [[-1.42,.82],[-.15,.86],[1.10,.67]]) {
    box(boat,[halfWidth*2,.08,.32],[0,.48,z],m.wood,.018);
  }
  // The power unit clamps to the transom, with its lower leg tilted back for service.
  const motor=new Group();
  motor.position.set(0,.63,-2.33);
  motor.rotation.x=.39;
  boat.add(motor);
  box(motor,[.41,.41,.52],[0,.10,-.18],m.rubber,.10);
  box(motor,[.17,.59,.21],[0,-.33,-.19],m.metal,.045);
  box(motor,[.32,.045,.35],[0,-.52,-.22],m.trim,.016);

  // Cradle bunks meet the hull sides. The steel feet bear directly on the service apron.
  for(const z of [-.93,.88]){
    box(boat,[2.20,.10,.17],[0,-.61,z],m.metal);
    for(const side of [-1,1]){
      rod(boat,new Vector3(side*.99,-.56,z),new Vector3(side*.58,.11,z),.052,m.metal,.052,6);
      box(boat,[.19,.085,.55],[side*.58,.12,z],m.wood,.012);
    }
  }
}

export function addServiceBay(shop: Group, x: number, depth: number, m: Materials) {
  // Tracks, a partially raised shutter and a workbench are visible through the wall aperture.
  const front=depth/2;
  for(const side of [-1,1]){
    box(shop,[.13,2.89,.15],[x+side*1.94,1.44,front+.14],m.trim);
    box(shop,[.065,.085,2.2],[x+side*1.88,2.81,front-1.08],m.metal);
  }
  box(shop,[3.74,.45,.07],[x,2.57,front+.10],m.metal);
  for(const y of [2.40,2.59,2.77])box(shop,[3.73,.025,.045],[x,y,front+.16],m.trim);
  // A tool backboard, shelf and bench occupy the dark recess at the rear of this bay.
  box(shop,[3.70,1.55,.07],[x,1.81,front-2.80],m.wood);
  box(shop,[3.72,.08,.34],[x,2.52,front-2.68],m.trim);
  for(let i=0;i<6;i++){
    const left=x-1.35+i*.31;
    rod(shop,new Vector3(left,1.52,front-2.73),new Vector3(left+.055,1.92+i%3*.07,front-2.73),.014,m.metal,.020,6);
  }
  box(shop,[3.08,.11,.82],[x,.99,front-2.32],m.wood);
  for(const dx of [-1.30,1.30])for(const dz of [-.28,.28]) {
    box(shop,[.09,.92,.09],[x+dx,.48,front-2.32+dz],m.metal);
  }
  box(shop,[1.03,.98,.60],[x+1.05,.51,front-1.85],m.trim,.04);
  for(let y=.52;y<1.0;y+=.15)box(shop,[.71,.024,.032],[x+1.05,y,front-1.53],m.metal);
  box(shop,[.37,.23,.36],[x-.80,1.15,front-2.02],m.metal,.035);
  box(shop,[.53,.12,.18],[x-.80,1.30,front-2.02],m.trim,.015);
}
