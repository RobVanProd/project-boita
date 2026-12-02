import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import survey from '../../assets/workshop-roof.json';
import { seededRandom } from '../core/random';
import { workshopRoofTexture } from '../materials/textures';

/** The two slopes use the same measured transverse profile as the residual normal map. */
export function addWorkshopRoof(parent: Group, halfWidth: number, halfDepth: number, eave: number, ridge: number, seed: number) {
  const {heightMetres: height, widthMetres: period} = survey;
  const paint = workshopRoofTexture('pigment'), response = workshopRoofTexture('response');
  const material = new MeshStandardMaterial({map: paint, normalMap: workshopRoofTexture('normal'),
    roughness: 1, roughnessMap: response, metalness: 1, metalnessMap: response, side: DoubleSide});
  material.name = 'weathered-workshop-corrugated-iron';
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  const rise = ridge - eave, run = Math.hypot(halfDepth, rise);
  const up = halfDepth/run, out = rise/run, length = halfWidth*2;
  const step = period/height.length, panelWidth = period/2, rng = seededRandom(seed);
  const heights = (i: number) => height[(i % height.length + height.length) % height.length];
  const slope = (i: number) => (heights(i+1)-heights(i-1))/(2*step);
  for (const sign of [1,-1]) {
    for (let panel=0; panel*panelWidth<length; panel++) {
      const begin = panel*panelWidth, end = Math.min(length, begin+panelWidth);
      const cols = Math.ceil((end-begin)/step - 1e-7);
      // Each cut sheet keeps the survey's physical scale. A separate source
      // origin per length breaks identical oxidation runs across neighbouring seams.
      for (const [v0,v1] of [[0,.5],[.5,1]]) {
        const sourceV = rng(), start = positions.length/3;
        for(let i=0; i<=cols; i++) {
          const s = Math.min(end,begin+i*step), global = s/step, k = Math.floor(global), f = global-k;
          const h = heights(k)*(1-f)+heights(k+1)*f;
          const q = slope(k)*(1-f)+slope(k+1)*f, norm = 1/Math.hypot(1,q);
          for (const v of [v0,v1]) {
            positions.push(sign*(s-halfWidth),eave+rise*v+h*up,sign*(halfDepth*(1-v)+h*out));
            normals.push(-sign*q*norm,up*norm,sign*out*norm);
            uvs.push(s/period,sourceV+(v-v0)*run/period);
          }
          if(i<cols){const j=start+i*2;indices.push(j,j+2,j+1,j+1,j+2,j+3);}
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry,material);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
