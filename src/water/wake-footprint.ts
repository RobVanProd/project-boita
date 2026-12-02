import { DataTexture, LinearFilter, RGFormat, Vector2 } from 'three';
import { boatPosition } from './waves';

const resolution = 384;
const spacing = .25;
const extent = resolution * spacing;
const ageSeconds = 13;
const steps = 96;

interface Section { x:number; z:number; width:number; density:number; fresh:number }

/** The stern and both chines leave foam in world coordinates. Snapping the window
 * to the water grid keeps its sampling phase fixed when the camera or launch moves. */
export function createWakeFootprint() {
  const data = new Uint8Array(resolution * resolution * 2);
  const origin = new Vector2();
  const map = new DataTexture(data, resolution, resolution, RGFormat);
  map.name = 'World-space entrained foam';
  map.minFilter = map.magFilter = LinearFilter;
  const tracks:Section[][] = Array.from({length:3}, () =>
    Array.from({length:steps+1}, () => ({x:0, z:0, width:0, density:0, fresh:0})));

  function paintSegment(a:Section, b:Section) {
    const dx = b.x-a.x, dz = b.z-a.z;
    const squaredLength = Math.max(.00001, dx*dx + dz*dz);
    const width = Math.max(a.width, b.width);
    const left = Math.max(0, Math.floor((Math.min(a.x,b.x)-width-origin.x)/spacing));
    const right = Math.min(resolution-1, Math.ceil((Math.max(a.x,b.x)+width-origin.x)/spacing));
    const near = Math.max(0, Math.floor((Math.min(a.z,b.z)-width-origin.y)/spacing));
    const far = Math.min(resolution-1, Math.ceil((Math.max(a.z,b.z)+width-origin.y)/spacing));
    for (let row=near; row<=far; row++) {
      for (let col=left; col<=right; col++) {
        const x = origin.x + (col+.5)*spacing-a.x;
        const z = origin.y + (row+.5)*spacing-a.z;
        const u = Math.min(1, Math.max(0, (x*dx+z*dz)/squaredLength));
        const sx = x-u*dx, sz = z-u*dz, radius = a.width+u*(b.width-a.width);
        const edge = 1-(sx*sx+sz*sz)/(radius*radius);
        if (edge<=0) continue;
        const mask = edge*edge*(3-2*edge);
        const k = 2*(row*resolution+col);
        const density = a.density + u*(b.density-a.density);
        const freshness = a.fresh + u*(b.fresh-a.fresh);
        data[k] = Math.max(data[k], Math.min(255, Math.round(255*mask*density)));
        data[k+1] = Math.max(data[k+1], Math.round(255*mask*freshness));
      }
    }
  }

  function update(time:number, wind:number) {
    let xmin=Infinity, zmin=Infinity, xmax=-Infinity, zmax=-Infinity;
    for (let i=0; i<=steps; i++) {
      const age = i/steps*ageSeconds, emitted = time-age;
      const boat = boatPosition(emitted);
      const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
      const opening = 1-Math.exp(-age*4), reach = 1-Math.exp(-age*.78);
      const mixing = .51*Math.sin(emitted*1.27+1.6*Math.sin(emitted*.71))
        +.31*Math.sin(emitted*2.63-.8*Math.cos(emitted*.31))+.18*Math.cos(emitted*.43);
      const pulse = .83+.17*Math.sin(emitted*3.17+2.1*Math.sin(emitted*.79));
      for (let j=0; j<3; j++) {
        const side=j-1, propeller=side===0, section=tracks[j][i];
        const spread = side*(.70+opening*.37+age*(.22+.16*Math.min(1,boat.speed/6.7)))
          +mixing*reach*(.30+.14*age);
        const offset = propeller ? -3.10 : 1.44;
        section.x = boat.x+fx*offset+fz*spread-age*.032*wind;
        section.z = boat.z+fz*offset-fx*spread+age*.013*wind;
        section.width = propeller ? .42+opening*(.72+.25*pulse)+Math.sqrt(age)*.54*(1+mixing*.42)
          : .09+opening*.33+age*(.11+.046*mixing);
        section.density = (propeller?1.10:.79)*pulse*Math.min(1,boat.speed/5.7)
          * Math.exp(-age/(propeller?7.5:2.8))*Math.min(1,(ageSeconds-age)/2);
        section.fresh = Math.exp(-age*.93);
        xmin = Math.min(xmin,section.x-section.width);
        xmax = Math.max(xmax,section.x+section.width);
        zmin = Math.min(zmin,section.z-section.width);
        zmax = Math.max(zmax,section.z+section.width);
      }
    }
    origin.set(Math.floor((xmin+xmax-extent)*.5/spacing)*spacing,
      Math.floor((zmin+zmax-extent)*.5/spacing)*spacing);
    data.fill(0);
    for (const strip of tracks) {
      for (let i=1; i<=steps; i++) paintSegment(strip[i-1],strip[i]);
    }
    map.needsUpdate = true;
  }
  return {map, origin, extent, update};
}
