import { BufferGeometry, Float32BufferAttribute } from 'three';

// Local metres, stern to bow. The sheer line also carries the rub rail.
export const launchLines = {
  z: [-2.8, -2.1, -.7, .7, 1.8, 2.55, 3],
  halfBeam: [1.05, 1.14, 1.17, 1.08, .78, .36, .015],
  sheer: [.62, .67, .70, .75, .83, .95, 1.04],
  keel: [-.42, -.5, -.57, -.52, -.34, .15, .91],
};
const deckZ = [-2.8,-2.72,-2.62,-2.34,-2.28,-2.21,-2.15,.78,.82,.86,.90,1.80,2.55,3];
const deckY = [.62,.62,.45,.45,.57,.57,.36,.36,.38,.69,.715,.715,.86,1.04];
type Point = [number,number,number];

function height(z:number,stations:number[],values:number[]) {
  const next=stations.findIndex(station=>station>=z);
  if(next===0)return values[0];
  if(next<0)return values[values.length-1];
  const fraction=(z-stations[next-1])/(stations[next]-stations[next-1]);
  return values[next-1]+fraction*(values[next]-values[next-1]);
}

/** A closed fibreglass shell. The moulded motor well, cockpit sole and raised
 * foredeck terminate at the same sheer vertices as the outside skin. */
export function launchShell() {
  const line=launchLines;
  const stations=[...new Set([...line.z,...deckZ])].sort((a,b)=>a-b);
  const chines=line.keel.map(y=>Math.max(0,y));
  const outside:Point[][]=[],inside:Point[][]=[];
  for(const z of stations){
    const w=height(z,line.z,line.halfBeam),top=height(z,line.z,line.sheer);
    const chine=height(z,line.z,chines),keel=height(z,line.z,line.keel);
    outside.push([[-w,top,z],[-.91*w,chine,z],[0,keel,z],[.91*w,chine,z],[w,top,z]]);
    const floor=height(z,deckZ,deckY),drop=top-floor;
    const flange=Math.min(.075,w*.20),turn=Math.min(.040,w*.10);
    const port:Point[]=[[-w,top,z],[-w+flange,top-.02*drop,z],
      [-w+flange+turn,floor+.09*drop,z],[-w+flange+2*turn,floor,z]];
    const starboard=port.slice().reverse().map(([x,y,z]):Point=>[-x,y,z]);
    inside.push([...port,...starboard]);
  }
  const positions=outside.flat(2),indices:number[]=[],deck:number[]=[];
  for(let j=1;j<stations.length;j++){
    for(let k=0;k<4;k++){
      const a=(j-1)*5+k,b=j*5+k;
      indices.push(a,a+1,b,a+1,b+1,b);
    }
    for(let k=0;k<inside[j].length-1;k++){
      const a=inside[j-1][k],b=inside[j][k],c=inside[j-1][k+1],d=inside[j][k+1];
      deck.push(...a,...b,...c,...c,...b,...d);
    }
  }
  // Split the transom and stem at each adjoining flange vertex too. Keep the
  // end normals independent of the coated topsides so their corners stay crisp.
  for(const row of [0,stations.length-1]){
    const outer=outside[row],lip=inside[row].slice(1,-1).reverse();
    const rim=[...outer,...lip],centre=positions.length/3;
    positions.push(0,(outer[0][1]+outer[2][1])*.5,stations[row],...rim.flat());
    for(let i=0;i<rim.length;i++){
      const a=centre+1+i,b=centre+1+(i+1)%rim.length;
      if(row===0)indices.push(centre,b,a);else indices.push(centre,a,b);
    }
  }
  const exterior=new BufferGeometry();
  exterior.setAttribute('position',new Float32BufferAttribute(positions,3));
  exterior.setIndex(indices);exterior.computeVertexNormals();
  const interior=new BufferGeometry();
  interior.setAttribute('position',new Float32BufferAttribute(deck,3));
  interior.computeVertexNormals();
  return {exterior,interior};
}
