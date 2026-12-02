/** Register dry lines of sight across the original planform. Count only the moulded
 * deck, gunwales and painted hull, so consoles or skippers cannot hide holes. */
import {Mesh,Raycaster,Vector3} from 'three';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
const [root,out]=process.argv.slice(2);
const {createLaunch}=await import(pathToFileURL(path.resolve(root,'src/water/boat.ts')).href);
const boat=createLaunch();boat.updateMatrixWorld(true);
const receivers=boat.children.filter((m:Mesh)=>m.isMesh && ['Painted hull','Moulded deck and gunwales'].includes(m.name));
if(receivers.length!==2)throw Error('Missing the production hull or liner batch');
const ray=new Raycaster(),direction=new Vector3(0,-1,0),origin=new Vector3();
const stations=[[-2.8,1.05],[-2.1,1.14],[-.7,1.17],[.7,1.08],[1.8,.78],[2.55,.36],[3,.015]];
const counts:Record<string,{rays:number,open:number}>=Object.fromEntries(['bow','port','starboard','transom','cockpit'].map(k=>[k,{rays:0,open:0}]));
for(let row=0;row<116;row++){
  const z=-2.8+(row+.5)*.05,j=stations.findIndex(([zz])=>zz>=z),[z0,w0]=stations[j-1],[z1,w1]=stations[j];
  const w=w0+(w1-w0)*(z-z0)/(z1-z0);
  for(let col=0;col<55;col++){
    const u=(col+.5)/55*2-1,x=u*w;
    const key=z>1.9?'bow':z< -2.45?'transom':u<-.77?'port':u>.77?'starboard':'cockpit';
    ray.set(origin.set(x,3.5,z),direction);const hit=ray.intersectObjects(receivers,false)[0];
    const result=counts[key];result.rays++;
    if(!hit || hit.point.y<=.20)result.open++;
  }
}
console.log(counts);
await writeFile(out,JSON.stringify({registration:'116 transverse sections at 5 cm spacing, 55 interior samples each. Vertical ray from y=3.5 m. First opaque shell or deck hit must be above y=0.20 m in local boat coordinates.',counts},null,2)+'\n');
