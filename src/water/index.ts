import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group,
  Mesh, Vector3,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  abs, attribute, cameraPosition, cameraViewMatrix, color, cos, dFdx, dFdy, exp, float, Fn, mix, mx_noise_float, positionLocal,
  positionPrevious, positionWorld, refract, sin, smoothstep, uniform, uv, vec2, vec3,
} from 'three/tsl';
import type { AssetRecord, EnvironmentState, WorldLayout, WorldSystem } from '../core/types';
import { createLaunch, addLaunchLights } from './boat';
import { createSkipper } from './skipper';
import { boatPosition, MICRO_WAVES, sampleWaveHeight, WAVE_COMPONENTS } from './waves';
import { SANDBANK } from '../world/layout';
import { harborKeyDepthNode } from '../world/harbor-key';
import { CoastalWaterMaterial, WATER_EXTINCTION_PER_METRE, WATER_IOR } from './material';

const nx = 288, nz = 420;
function oceanGeometry(): BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let j = 0; j <= nz; j++) {
    const v = j / nz * 2 - 1;
    const av = Math.abs(v);
    const z = Math.sign(v) * (av < .82 ? av / .82 * 340 : 340 + ((av - .82) / .18) ** 1.7 * 2300);
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const x = u < .76 ? -65 + u / .76 * 420 : 355 + ((u - .76) / .24) ** 1.55 * 2500;
      positions.push(x, 0, z); uvs.push(x / 100, z / 100);
    }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  return geometry;
}

/** Match the wave triangles under foam. Raw analytic heights can dip below the
 * interpolated raster surface between ocean grid vertices and cut a wake into dots. */
function foamSurface(geometry: BufferGeometry) {
  const vertices = geometry.getAttribute('position');
  const xs = Array.from({length: nx + 1}, (_, i) => vertices.getX(i));
  const zs = Array.from({length: nz + 1}, (_, j) => vertices.getZ(j * (nx + 1)));
  const heights = new Float32Array(vertices.count), stamps = new Uint32Array(vertices.count);
  let frame = 0, time = 0, wind = 0;
  const interval = (value: number, grid: number[]) => {
    let low = 0, high = grid.length - 1;
    while (high - low > 1) {
      const mid = (high + low) >>> 1;
      if (value < grid[mid]) high = mid; else low = mid;
    }
    return low;
  };
  function height(i: number, j: number) {
    const index = j * (nx + 1) + i;
    if (stamps[index] !== frame) {
      heights[index] = sampleWaveHeight(xs[i], zs[j], time, wind); stamps[index] = frame;
    }
    return heights[index];
  }
  return {
    update(t: number, w: number) {
      time = t; wind = w;
      if (++frame >= 0xffffffff) { stamps.fill(0); frame = 1; }
    },
    at(x: number, z: number) {
      const i = interval(x, xs), j = interval(z, zs);
      const u = (x - xs[i]) / (xs[i + 1] - xs[i]), v = (z - zs[j]) / (zs[j + 1] - zs[j]);
      const b = height(i + 1, j), c = height(i, j + 1);
      if (u + v < 1) return height(i, j) * (1 - u - v) + b * u + c * v;
      return height(i + 1, j + 1) * (u + v - 1) + b * (1 - v) + c * (1 - u);
    },
  };
}

function ribbonGeometry(segments: number, columns = 2): BufferGeometry {
  const geometry = new BufferGeometry(), count = (segments + 1) * columns;
  const positions = new Float32Array(count * 3), foam = new Float32Array(count);
  const textureCoordinates = new Float32Array(count * 2), indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    for (let j = 0; j < columns; j++) {
      const a = i * columns + j;
      textureCoordinates.set([j / (columns - 1), i / segments], a * 2);
      if (i < segments && j < columns - 1) {
        indices.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
      }
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('previousPosition', new Float32BufferAttribute(positions.slice(), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(textureCoordinates, 2));
  geometry.setAttribute('foam', new Float32BufferAttribute(foam, 1));
  geometry.setIndex(indices);
  return geometry;
}

export function createWater(layout: WorldLayout): WorldSystem & { launch: Group } {
  const group = new Group(); group.name = 'Coastal water and launch';
  const clock = uniform(0), wind = uniform(1), previousClock = uniform(0), previousWind = uniform(1);
  const amplitudeScale = wind.clamp(0, 2).mul(.65).add(.35);
  const previousAmplitudeScale = previousWind.clamp(0, 2).mul(.65).add(.35);
  const shoreAt = (z: typeof positionLocal.x) => sin(z.div(101)).mul(10).add(sin(z.div(29)).mul(2.4)).add(15);
  const localShoreDistance = positionLocal.x.sub(shoreAt(positionLocal.z));
  const shallowFade = smoothstep(0, 13, localShoreDistance);
  let height: Node = float(0), previousHeight: Node = float(0);
  for (const wave of WAVE_COMPONENTS) {
    const k = Math.PI * 2 / wave.wavelength;
    const phase = positionLocal.x.mul(Math.cos(wave.angle) * k)
      .add(positionLocal.z.mul(Math.sin(wave.angle) * k))
      .sub(clock.mul(Math.sqrt(9.81 * k))).add(wave.phase);
    height = height.add(sin(phase).mul(wave.amplitude));
    const previousPhase = positionLocal.x.mul(Math.cos(wave.angle) * k)
      .add(positionLocal.z.mul(Math.sin(wave.angle) * k))
      .sub(previousClock.mul(Math.sqrt(9.81 * k))).add(wave.phase);
    previousHeight = previousHeight.add(sin(previousPhase).mul(wave.amplitude));
  }
  const material = new CoastalWaterMaterial({
    // Water's interface reflects specular light and transmits the bed. Its
    // surface Lambertian albedo is zero. The participating medium adds its
    // separate physical scattering term in CoastalWaterLightingModel.finish.
    color: '#000000', metalness: 0, roughness: .235, ior: WATER_IOR,
    transmission: 1, thickness: 2, attenuationDistance: 1,
    attenuationColor: new Color(...WATER_EXTINCTION_PER_METRE.map(v => Math.exp(-v)) as [number, number, number]), clearcoat: 0,
    envMapIntensity: 1.0,
  });
  material.name = 'BIOTA coastal water: absorption, scattering, refraction';
  material.positionNode = Fn(() => {
    positionPrevious.assign(vec3(positionLocal.x, previousHeight.mul(shallowFade).mul(previousAmplitudeScale), positionLocal.z));
    return vec3(positionLocal.x, height.mul(shallowFade).mul(amplitudeScale), positionLocal.z);
  })();
  const shoreDistance = positionWorld.x.sub(shoreAt(positionWorld.z));
  const baseDepth = shoreDistance.mul(.17).add(.15).min(14);
  const bankX = positionWorld.x.sub(SANDBANK.x).div(SANDBANK.sigmaX), bankZ = positionWorld.z.sub(SANDBANK.z).div(SANDBANK.sigmaZ);
  const bankRadius = bankX.mul(bankX).add(bankZ.mul(bankZ));
  const bankWeight = exp(bankRadius.negate()).mul(smoothstep(5, 28, shoreDistance));
  // Same continuous bathymetry as layout.seabedDepth; never paint a shallow tint
  // over a deep seafloor. Add current wave height to the physical water column.
  const seabed = mix(baseDepth, float(SANDBANK.depth), bankWeight).min(harborKeyDepthNode(positionWorld.x, positionWorld.z));
  const depth = seabed.add(positionWorld.y).clamp(.02, 14.4);
  material.transmissionNode = float(1);
  material.attenuationColorNode = exp(vec3(...WATER_EXTINCTION_PER_METRE).negate());
  material.attenuationDistanceNode = float(1);
  material.maskNode = shoreDistance.greaterThan(-.08);

  const footprint = dFdx(positionWorld.xz).length().max(dFdy(positionWorld.xz).length()).max(.001).toVar();
  let slopeX: Node = float(0), slopeZ: Node = float(0), rawHeight: Node = float(0), unresolvedVariance: Node = float(0);
  for (const wave of [...WAVE_COMPONENTS, ...MICRO_WAVES]) {
    const k = Math.PI * 2 / wave.wavelength;
    const phase = positionWorld.x.mul(Math.cos(wave.angle) * k).add(positionWorld.z.mul(Math.sin(wave.angle) * k))
      .sub(clock.mul(Math.sqrt(9.81 * k))).add(wave.phase);
    // Frequencies narrower than their projected pixel footprint cannot be
    // resolved. Move their slope variance into roughness instead of aliasing it
    // into crosshatched glints that no amount of temporal AA can recover.
    const resolved = float(1).sub(smoothstep(wave.wavelength * .18, wave.wavelength * .70, footprint));
    const slope = cos(phase).mul(wave.amplitude * k).mul(amplitudeScale).mul(resolved);
    unresolvedVariance = unresolvedVariance.add(float(1).sub(resolved).mul(.5 * (wave.amplitude * k) ** 2).mul(amplitudeScale.pow(2)));
    slopeX = slopeX.add(slope.mul(Math.cos(wave.angle)));
    slopeZ = slopeZ.add(slope.mul(Math.sin(wave.angle)));
    if (WAVE_COMPONENTS.includes(wave)) rawHeight = rawHeight.add(sin(phase).mul(wave.amplitude).mul(amplitudeScale));
  }
  const q = shoreDistance.div(13).clamp(0, 1);
  const fade = smoothstep(0, 13, shoreDistance);
  const fadeDerivative = q.mul(float(1).sub(q)).mul(6 / 13);
  const shoreDerivative = cos(positionWorld.z.div(101)).mul(10 / 101).add(cos(positionWorld.z.div(29)).mul(2.4 / 29));
  const dx = slopeX.mul(fade).add(rawHeight.mul(fadeDerivative));
  const dz = slopeZ.mul(fade).sub(rawHeight.mul(fadeDerivative).mul(shoreDerivative));
  const waterNormal = vec3(dx.negate(), 1, dz.negate()).normalize();
  material.normalNode = cameraViewMatrix.transformDirection(waterNormal);
  const refractedDirection = refract(positionWorld.sub(cameraPosition).normalize(), waterNormal, 1 / WATER_IOR);
  // Three expects a ray travel distance. Convert the vertical water column to
  // that distance so the refracted exit reaches the actual seabed near the bank.
  const opticalPath = depth.div(abs(refractedDirection.y).max(.15));
  material.thicknessNode = opticalPath; material.volumePathNode = opticalPath; material.columnDepthNode = depth;
  material.roughnessNode = float(.21).add(wind.mul(.025)).pow(2).add(unresolvedVariance).sqrt().clamp(.20, .38);
  const ocean = new Mesh(oceanGeometry(), material); ocean.name = 'Continuous analytic coastal surface';
  ocean.receiveShadow = true; ocean.castShadow = false; ocean.frustumCulled = false;
  group.add(ocean);
  const foamPlane = foamSurface(ocean.geometry);

  const boat = createLaunch(); group.add(boat);
  const runningLights=addLaunchLights(boat);
  const skipper = createSkipper(); boat.add(skipper.group);
  const foamMaterial = new MeshStandardNodeMaterial({color: '#f4f3e7', roughness: .91, metalness: 0, transparent: true, depthWrite: false, side: DoubleSide});
  foamMaterial.name = 'Advected launch foam';
  foamMaterial.positionNode = Fn(() => {
    positionPrevious.assign(attribute('previousPosition', 'vec3'));
    return positionLocal;
  })();
  const u = uv();
  const edge = float(1).sub(smoothstep(.15, 1, abs(u.x.mul(2).sub(1))));
  // Foam fragments inherit surface drift in metres. Two noise scales break the
  // sheet into connected lace and leave clear water between dissolving patches.
  const drift = vec2(.039, -.016).mul(clock).mul(wind);
  const sheet = positionWorld.xz.add(drift);
  const eddy = mx_noise_float(sheet.mul(.91));
  const bubble = mx_noise_float(sheet.mul(5.7).add(eddy.mul(1.9)));
  const strands = smoothstep(.02, .36, bubble.add(eddy.mul(.68)).abs());
  const islands = smoothstep(-.37, .25, eddy.add(bubble.mul(.42)));
  const churn = exp(u.y.mul(-14));
  const pocket = eddy.mul(.75).add(bubble.mul(.58)).add(edge.mul(.42)).sub(.34);
  const cover = smoothstep(-.16, .33, pocket.add(churn.mul(.24)));
  const wakeEdge = smoothstep(-.02, .60, edge.add(eddy.mul(.43)).add(bubble.mul(.25)));
  foamMaterial.colorNode = mix(color('#a7cfc1'), color('#f1ecda'), cover.mul(.76).add(churn.mul(.24)));
  foamMaterial.opacityNode = attribute('foam', 'float').mul(wakeEdge)
    .mul(cover.mul(.76).add(churn.mul(.30)).add(.095)).clamp(0, .95);
  const wakeSegments = 128, wakeColumns = 11;
  const wakeMeshes = [-1, 0, 1].map(side => {
    const mesh = new Mesh(ribbonGeometry(wakeSegments, wakeColumns), foamMaterial); mesh.name = `World-space wake ${side}`;
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 2;
    group.add(mesh); return mesh;
  });

  // Thin, broken shore foam forms only over the sloped, shallow coastal bed.
  const shoreSegments = 350;
  const shoreGeometry = ribbonGeometry(shoreSegments);
  const shoreMaterial = foamMaterial.clone(); shoreMaterial.name = 'Shoreline foam';
  shoreMaterial.colorNode = null;
  shoreMaterial.opacityNode = attribute('foam', 'float').mul(edge).mul(strands).mul(islands).mul(.67);
  const shoreFoam = new Mesh(shoreGeometry, shoreMaterial); shoreFoam.name = 'Shallow breakers';
  shoreFoam.frustumCulled = false; shoreFoam.renderOrder = 2; group.add(shoreFoam);

  let initializedFoam = false, foamMoved = false;
  function update(environment: EnvironmentState) {
    runningLights.visible=environment.weather==='night'||environment.weather==='dusk';
    const t = environment.time, w = environment.wind;
    previousClock.value = clock.value; previousWind.value = wind.value;
    clock.value = t; wind.value = w;
    if (initializedFoam && previousClock.value === t && previousWind.value === w) {
      // A still needs one history sync after motion, then no CPU mesh uploads.
      if (foamMoved) {
        for (const mesh of [...wakeMeshes, shoreFoam]) {
          const positions = mesh.geometry.getAttribute('position') as Float32BufferAttribute;
          const previous = mesh.geometry.getAttribute('previousPosition') as Float32BufferAttribute;
          previous.copy(positions); previous.needsUpdate = true;
        }
        foamMoved = false;
      }
      return;
    }
    foamPlane.update(t, w);
    const path = boatPosition(t);
    const cruise = Math.min(1, path.speed / 6.7);
    boat.position.set(path.x, sampleWaveHeight(path.x, path.z, t, w) + .05 + cruise * .09, path.z);
    boat.rotation.set(0, path.heading, 0);
    // Pitch and roll sample the very same geometry field as the rendered surface.
    const forward = new Vector3(Math.sin(path.heading), 0, Math.cos(path.heading));
    const lateral = new Vector3(forward.z, 0, -forward.x);
    const front = sampleWaveHeight(path.x + forward.x * 2, path.z + forward.z * 2, t, w);
    const back = sampleWaveHeight(path.x - forward.x * 2, path.z - forward.z * 2, t, w);
    const port = sampleWaveHeight(path.x - lateral.x, path.z - lateral.z, t, w);
    const starboard = sampleWaveHeight(path.x + lateral.x, path.z + lateral.z, t, w);
    const pitch = -Math.atan2(front - back, 4) - cruise * .034;
    const roll = Math.atan2(starboard - port, 2) - Math.atan(path.turnRate * path.speed / 9.81);
    boat.rotateX(pitch); boat.rotateZ(roll);
    // Brief scans to port and starboard, with a small counter-roll at the neck.
    skipper.head.rotation.y = .43 * Math.max(0, Math.sin(t * .21 + .6)) ** 6
      - .28 * Math.max(0, Math.sin(t * .16 - 1.7)) ** 5;
    skipper.head.rotation.z = -roll * .48; skipper.head.rotation.x = -pitch * .32;
    for (let wi = 0; wi < wakeMeshes.length; wi++) {
      const side = wi - 1, geometry = wakeMeshes[wi].geometry;
      const positions = geometry.getAttribute('position') as Float32BufferAttribute;
      const previousPositions = geometry.getAttribute('previousPosition') as Float32BufferAttribute;
      previousPositions.copy(positions);
      const foam = geometry.getAttribute('foam') as Float32BufferAttribute;
      for (let i = 0; i <= wakeSegments; i++) {
        const age = i / wakeSegments * 13;
        // Analytic history is world-space and deterministic across cuts and time scrubbing.
        const history = boatPosition(t - age);
        const fx = Math.sin(history.heading), fz = Math.cos(history.heading);
        const opening = 1 - Math.exp(-age * 4);
        const emitted=t-age;
        const reach=1-Math.exp(-age*.78);
        const mixing=Math.sin(emitted*1.27+1.6*Math.sin(emitted*.71))*.51
          +Math.sin(emitted*2.63-.8*Math.cos(emitted*.31))*.31+Math.cos(emitted*.43)*.18;
        const discharge=.83+.17*Math.sin(emitted*3.17+2.1*Math.sin(emitted*.79));
        const lateralWidth=.70+opening*.37+age*(.22+.16*cruise);
        const shear=mixing*reach*(.30+.14*age);
        const spread=side*lateralWidth+shear;
        const origin=side===0?-3.10:1.44;
        const centerX=history.x+fx*origin+fz*spread-age*.032*w;
        const centerZ=history.z+fz*origin-fx*spread+age*.013*w;
        // Entrained propeller wash spreads and loses bubble coverage. Vortices
        // shed from the chines move to either side along the vessel's history.
        const halfWidth=side===0?.42+opening*(.72+.25*discharge)+Math.sqrt(age)*.54*(1+mixing*.42)
          :.09+opening*.33+age*(.11+.046*mixing);
        const density=(side===0?1.10:.79)*discharge*Math.min(1,history.speed/5.7)
          *Math.exp(-age/(side===0?7.5:2.80));
        for (let e = 0; e < wakeColumns; e++) {
          const sign = e / (wakeColumns - 1) * 2 - 1;
          const x = centerX + fz * halfWidth * sign, z = centerZ - fx * halfWidth * sign;
          positions.setXYZ(i * wakeColumns + e, x, foamPlane.at(x, z) + .026, z);
          foam.setX(i * wakeColumns + e, density);
        }
      }
      if (!initializedFoam) previousPositions.copy(positions);
      previousPositions.needsUpdate = true;
      positions.needsUpdate = true; foam.needsUpdate = true; geometry.computeVertexNormals();
    }
    const shorePositions = shoreGeometry.getAttribute('position') as Float32BufferAttribute;
    const previousShorePositions = shoreGeometry.getAttribute('previousPosition') as Float32BufferAttribute;
    previousShorePositions.copy(shorePositions);
    const shoreAlpha = shoreGeometry.getAttribute('foam') as Float32BufferAttribute;
    for (let i = 0; i <= shoreSegments; i++) {
      const z = -285 + i / shoreSegments * 570;
      const shoreline = layout.shoreX(z);
      const crest = sampleWaveHeight(shoreline + 9, z, t - .8, w);
      const pulse = Math.max(0, Math.min(1, .43 + crest * 5.3));
      const distance = 2.5 - pulse * 1.6;
      for (let e = 0; e < 2; e++) {
        const x = shoreline + distance + (e * 2 - 1) * (.18 + pulse * .59);
        shorePositions.setXYZ(i * 2 + e, x, foamPlane.at(x, z) + .019, z);
        shoreAlpha.setX(i * 2 + e, pulse * (.39 + Math.min(1.4, w) * .43));
      }
    }
    if (!initializedFoam) previousShorePositions.copy(shorePositions);
    previousShorePositions.needsUpdate = true;
    shorePositions.needsUpdate = true; shoreAlpha.needsUpdate = true; shoreGeometry.computeVertexNormals();
    initializedFoam = true; foamMoved = true;
  }
  update({time: 0, delta: 0, weather: 'sunset', wind: 1, wetness: 0, sunDirection: new Vector3(0, 1, 0)});

  const assets: AssetRecord[] = [
    {id: 'biota-coastal-waves-v1', kind: 'water', source: 'Original analytic wave/absorption shader: src/water/index.ts; shared spectrum src/water/waves.ts', license: 'Project-owned original', version: '1', seed: layout.seed},
    {id: 'biota-launch-skipper', kind: 'character', source: 'Original seated operator mesh: src/water/skipper.ts', license: 'Project-owned original', version: '1', seed: 0, count: 1},
    {id: 'biota-working-launch-v1', kind: 'boat', source: 'Original mesh: src/water/boat.ts', license: 'Project-owned original', version: '1', seed: 0, dimensions: [2.34, 3.64, 6.3], count: 1},
    {id: 'biota-world-wake-v1', kind: 'water', source: 'Original deterministic world-space wake history: src/water/index.ts', license: 'Project-owned original', version: '1', seed: 0},
  ];
  group.userData.boatName = boat.name;
  group.userData.water = {model: `${WAVE_COMPONENTS.length} irregular analytic gravity waves + ${MICRO_WAVES.length} filtered normal-only micro-waves`, refraction: 'depth-valid LOD0 framebuffer refraction with one extinction model', scattering: 'homogeneous single-scattering approximation from shared shadowed direct/environment irradiance', wake: 'analytic world-space trail with age spread, wind drift, decay', gpuFFT: false, screenSpaceReflection: true};
  return {group, launch: boat, assets, update, dispose() {
    group.traverse(o => { if (o instanceof Mesh) { o.geometry.dispose(); const list = Array.isArray(o.material) ? o.material : [o.material]; list.forEach(m => m.dispose()); } });
  }};
}
