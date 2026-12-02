/** Survey the designed hair-covered crown on the released scan, independent of camera angle. */
import { readFile, writeFile } from 'node:fs/promises';
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Texture, TextureLoader, Vector3 } from 'three';
import { prepareDriverScan, scannedDriverHead } from '../../src/world/driver-scan';
import { addDriverHair } from '../../src/world/driver-hair';

const output = process.argv[2];
if (!output) throw Error('Specify a JSON output for the scalp clearance survey.');
TextureLoader.prototype.loadAsync = async () => new Texture();
const file = await readFile('public/assets/driver/LeePerrySmith.glb');
await prepareDriverScan(Uint8Array.from(file).buffer);
const scan = scannedDriverHead();
if (!scan) throw Error('Actual production head unavailable');
const mat = new MeshBasicMaterial({side:DoubleSide}), skin = new Mesh(scan.geometry,mat);
const ray = new Raycaster(), origin = new Vector3(), direction = new Vector3();
const survey = (fitted:boolean) => {
  const head = new Group();
  addDriverHair(head, null, fitted ? scan.geometry : undefined);
  const cap = head.getObjectByName('driver-hairline') as Mesh;
  cap.material = mat;
  const values:number[] = [], breaches:{angle:number;y:number;clearanceMm:number}[] = [];
  let misses=0;
  // Cylindrical receivers span the back, sides, and crown-facing forehead above the fringe.
  for (let deg = 0; deg < 360; deg += 3) for (let level=-7; level<14; level++) {
    const angle=deg*Math.PI/180, y=.0435+.005*level;
    if (Math.cos(angle) > .3 && y < .084) continue;
    if (level<0 && Math.cos(angle)>-.35) continue; // lower occiput behind the ears
    origin.set(.003,y,-.006); direction.set(Math.sin(angle),0,Math.cos(angle)); ray.set(origin,direction);
    const skullHit=ray.intersectObject(skin,false)[0], coatHit=ray.intersectObject(cap,false)[0];
    if (!skullHit || !coatHit){misses++;continue;}
    const clearanceMm=1000*(coatHit.distance-skullHit.distance);values.push(clearanceMm);
    if (clearanceMm < 0) breaches.push({angle:deg,y,clearanceMm});
  }
  const sorted=values.sort((a,b)=>a-b);
  return {paired:values.length,misses,breachCount:breaches.length,minMm:sorted[0],medianMm:sorted[Math.floor(sorted.length/2)],breaches};
};
const before=survey(false), after=survey(true);
await writeFile(output,JSON.stringify({before,after},null,2)+'\n');
console.log(JSON.stringify({before:[before.paired,before.misses,before.breachCount,before.minMm],after:[after.paired,after.misses,after.breachCount,after.minMm]}));
if(after.misses || after.breachCount || !before.breachCount)process.exitCode=1;
