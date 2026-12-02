import {
  BoxGeometry, Color, CylinderGeometry, DoubleSide,
  Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PointLight, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { launchLines,launchShell } from './launch-shell';
import { batchStatic } from '../world/geometry';

/** An original six-metre centre-console working launch, bow +Z. */
export function createLaunch(): Group {
  const boat = new Group(); boat.name = 'BIOTA 6 metre coastal launch';
  const white = new MeshPhysicalMaterial({color: '#e4e3d7', roughness: .37, metalness: .03, clearcoat: .4, clearcoatRoughness: .28});
  const hullPaint = new MeshPhysicalMaterial({color: '#315d61', roughness: .3, metalness: .08, clearcoat: .7, clearcoatRoughness: .23});
  const metal = new MeshStandardMaterial({color: '#b3b7b4', roughness: .25, metalness: .85});
  const rubber = new MeshStandardMaterial({color: '#222a29', roughness: .79});
  const fabric = new MeshStandardMaterial({color: '#a5a896', roughness: .95});
  const glass = new MeshPhysicalMaterial({color: '#b5d1c9', roughness: .12, metalness: 0, transparent: true, opacity: .42, side: DoubleSide});

  const {exterior,interior}=launchShell();
  boat.add(new Mesh(exterior,hullPaint),new Mesh(interior,white));
  const {z:zs,halfBeam:widths,sheer:topYs}=launchLines;

  function box(name: string, size: [number, number, number], position: [number, number, number], material: MeshStandardMaterial = white, radius = .04) {
    const mesh = new Mesh(new RoundedBoxGeometry(...size, 2, radius), material); mesh.name = name; mesh.position.set(...position);
    boat.add(mesh); return mesh;
  }
  function tube(a: Vector3, b: Vector3, radius: number, material = metal) {
    const length = a.distanceTo(b); const mesh = new Mesh(new CylinderGeometry(radius, radius, length, 7), material);
    mesh.position.copy(a).lerp(b, .5); mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize()); boat.add(mesh); return mesh;
  }
  box('Bow upholstered cushion', [1.04, .12, .62], [0, .775, 1.46], fabric, .06);
  for (const side of [-1, 1]) {
    for (let i = 0; i < zs.length - 1; i++) {
      tube(new Vector3(widths[i] * side, topYs[i], zs[i]), new Vector3(widths[i + 1] * side, topYs[i + 1], zs[i + 1]), .065, white);
      tube(new Vector3(widths[i] * side * 1.005, topYs[i] - .13, zs[i]), new Vector3(widths[i + 1] * side * 1.005, topYs[i + 1] - .13, zs[i + 1]), .031, rubber);
    }
    for (const z of [-1.5, .65, 1.5]) {
      const x = z > 1 ? .73 : 1.04;
      tube(new Vector3(side * x, .7, z), new Vector3(side * x, 1.1, z), .018, metal);
    }
    tube(new Vector3(side * 1.04, 1.1, -.9), new Vector3(side * 1.04, 1.1, .65), .021, metal);
    tube(new Vector3(side * 1.04, 1.1, .65), new Vector3(side * .73, 1.14, 1.5), .021, metal);
    tube(new Vector3(side * .73, 1.14, 1.5), new Vector3(side * .15, 1.33, 2.55), .021, metal);
  }
  box('Centre console base', [.78, .93, .60], [0, .825, .05], white);
  const consoleTop = box('Sloped instrument console', [.77, .16, .58], [0, 1.30, -.03], white); consoleTop.rotation.x = -.16;
  const windshield = new Mesh(new BoxGeometry(.86, .59, .035), glass); windshield.position.set(0, 1.58, .28); windshield.rotation.x = -.13; boat.add(windshield);
  for (const x of [-.44, .44]) tube(new Vector3(x, 1.28, .26), new Vector3(x, 1.89, .36), .019, metal);
  box('Instrument screen', [.24, .13, .018], [-.19, 1.40, -.24], rubber, .01);
  const wheel = new Mesh(new TorusGeometry(.145, .014, 6, 24), rubber); wheel.position.set(.16, 1.31, -.35); wheel.rotation.x = -.33; boat.add(wheel);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    tube(new Vector3(.16, 1.31, -.35), new Vector3(.16 + Math.cos(a) * .14, 1.31 + Math.sin(a) * .14, -.35), .009, metal);
  }
  box('Helm bench cushion', [.95, .14, .47], [0, .91, -.98], fabric, .07);
  box('Helm bench backrest', [.93, .42, .13], [0, 1.13, -1.17], fabric, .06);
  for (const x of [-.36, .36]) tube(new Vector3(x, .36, -.96), new Vector3(x, .87, -.96), .027, metal);
  for (const x of [-.67, .67]) {
    tube(new Vector3(x, .42, -.65), new Vector3(x, 2.37, -.4), .023, metal);
    tube(new Vector3(x, .54, .62), new Vector3(x, 2.37, .40), .023, metal);
  }
  box('Canvas T-top', [1.64, .08, 1.64], [0, 2.40, -.05], fabric, .05);
  tube(new Vector3(.55, 2.44, .2), new Vector3(.64, 3.07, .29), .009, metal);
  // Twin clamp brackets bear against the closed transom and carry the motor.
  for(const x of [-.16,.16]){
    box('Outboard transom clamp', [.060,.21,.11], [x,.51,-2.80], metal,.012);
    tube(new Vector3(x,.54,-2.82),new Vector3(x,.34,-3.01),.032,metal);
  }
  box('Outboard engine cowling', [.57, .67, .52], [0, .42, -3.04], rubber, .14);
  box('Outboard drive leg', [.14, .66, .18], [0, -.20, -3.03], metal, .03);
  const prop = new Mesh(new TorusGeometry(.12, .026, 5, 9), metal); prop.position.set(0, -.48, -3.17); boat.add(prop);
  const red = new MeshStandardMaterial({color: '#be4b37', roughness: .65});
  const lifeRing = new Mesh(new TorusGeometry(.21, .065, 8, 28), red); lifeRing.position.set(.98, .89, -1.75); lifeRing.rotation.y = Math.PI / 2; boat.add(lifeRing);
  for (const x of [-.98, .98]) {
    const fender = new Mesh(new SphereGeometry(.13, 10, 8), fabric); fender.scale.set(1, 2.2, 1); fender.position.set(x, .36, -1.8); boat.add(fender);
  }
  boat.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  white.name = 'Moulded deck and gunwales'; hullPaint.name = 'Painted hull';
  metal.name = 'Rails and steering gear'; fabric.name = 'Upholstery and canopy';
  rubber.name = 'Outboard and rub rail'; red.name = 'Flotation ring';
  // Windshield gets its own transparent sort position. The remaining rigid
  // hardware moves with the hull and shares material draws in every shadow pass.
  boat.remove(windshield);
  const launch = batchStatic(boat); launch.add(windshield);
  launch.userData.dimensions = [2.34, 3.64, 6.3];
  launch.userData.assetId = 'biota-working-launch-v1';
  return launch;
}

/** Small practicals travel with the launch. Their range stays within the cockpit and adjacent water. */
export function addLaunchLights(launch:Group) {
  const fixtures=new Group();fixtures.name='Launch running and cockpit lights';launch.add(fixtures);
  function lens(x:number,y:number,z:number,color:number,radius:number,intensity:number) {
    const material=new MeshStandardMaterial({color,emissive:color,emissiveIntensity:intensity,roughness:.24});
    const mesh=new Mesh(new SphereGeometry(radius,12,8),material);
    mesh.scale.set(1,.72,1);mesh.position.set(x,y,z);fixtures.add(mesh);
  }
  // The bow points along +Z. Port is on the left when looking forward.
  lens(.812,2.426,.59,0xff3825,.056,4.2);
  lens(-.812,2.426,.59,0x3cfa7e,.056,4.2);
  lens(.64,3.083,.29,0xffefd5,.052,5.6);
  lens(.28,2.342,-.68,0xffce88,.056,2.6);
  const cockpit=new PointLight(0xffcf91,11,7,2);
  cockpit.name='Warm cockpit work lamp';cockpit.position.set(.28,2.24,-.68);fixtures.add(cockpit);
  fixtures.visible=false;
  return fixtures;
}
