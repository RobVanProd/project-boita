import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group,
  Mesh, Vector3,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  abs, attribute, cameraPosition, cameraViewMatrix, cos, dFdx, dFdy, exp, float, Fn, mix, positionLocal,
  positionPrevious, positionWorld, refract, sin, smoothstep, uniform, uv, vec3,
} from 'three/tsl';
import type { AssetRecord, EnvironmentState, WorldLayout, WorldSystem } from '../core/types';
import { createLaunch } from './boat';
import { boatPosition, MICRO_WAVES, sampleWater, WAVE_COMPONENTS } from './waves';
import { SANDBANK } from '../world/layout';
import { CoastalWaterMaterial, WATER_EXTINCTION_PER_METRE, WATER_IOR } from './material';

function oceanGeometry(): BufferGeometry {
  const nx = 288, nz = 420;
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

function ribbonGeometry(segments: number): BufferGeometry {
  const geometry = new BufferGeometry();
  const positions = new Float32Array((segments + 1) * 3 * 2);
  const textureCoordinates = new Float32Array((segments + 1) * 2 * 2);
  const foam = new Float32Array((segments + 1) * 2);
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    textureCoordinates.set([0, i / segments, 1, i / segments], i * 4);
    if (i < segments) { const a = i * 2; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('previousPosition', new Float32BufferAttribute(positions.slice(), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(textureCoordinates, 2));
  geometry.setAttribute('foam', new Float32BufferAttribute(foam, 1));
  geometry.setIndex(indices);
  return geometry;
}

export function createWater(layout: WorldLayout): WorldSystem {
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
    color: '#ffffff', metalness: 0, roughness: .235, ior: WATER_IOR,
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
  const bankRadius = positionWorld.x.sub(SANDBANK.x).div(SANDBANK.sigmaX).pow(2)
    .add(positionWorld.z.sub(SANDBANK.z).div(SANDBANK.sigmaZ).pow(2));
  const bankWeight = exp(bankRadius.negate()).mul(smoothstep(5, 28, shoreDistance));
  // Same continuous bathymetry as layout.seabedDepth; never paint a shallow tint
  // over a deep seafloor. Add current wave height to the physical water column.
  const depth = mix(baseDepth, float(SANDBANK.depth), bankWeight).add(positionWorld.y).clamp(.02, 14.4);
  // Refraction has neutral base colour and one Beer–Lambert attenuation model.
  // In-scattering is accumulated separately from the same lighting environment.
  material.colorNode = vec3(1);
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
  material.thicknessNode = opticalPath; material.volumePathNode = opticalPath;
  material.roughnessNode = float(.21).add(wind.mul(.025)).pow(2).add(unresolvedVariance).sqrt().clamp(.20, .38);
  const ocean = new Mesh(oceanGeometry(), material); ocean.name = 'Continuous analytic coastal surface';
  ocean.receiveShadow = true; ocean.castShadow = false; ocean.frustumCulled = false;
  group.add(ocean);

  const boat = createLaunch(); group.add(boat);
  const foamMaterial = new MeshStandardNodeMaterial({color: '#d6ded3', roughness: .91, metalness: 0, transparent: true, depthWrite: false, side: DoubleSide});
  foamMaterial.name = 'Advected launch foam';
  foamMaterial.positionNode = Fn(() => {
    positionPrevious.assign(attribute('previousPosition', 'vec3'));
    return positionLocal;
  })();
  const u = uv();
  const edge = float(1).sub(smoothstep(.15, 1, abs(u.x.mul(2).sub(1))));
  const streak = sin(u.x.mul(75).add(sin(u.y.mul(190)).mul(2))).mul(.28).add(.52);
  const breakup = smoothstep(-.5, .65, sin(u.x.mul(42).add(u.y.mul(480))).mul(sin(u.y.mul(170).sub(u.x.mul(91)))));
  foamMaterial.opacityNode = attribute('foam', 'float').mul(edge).mul(streak).mul(breakup).mul(.68);
  const wakeSegments = 84;
  const wakeMeshes = [-1, 0, 1].map(side => {
    const mesh = new Mesh(ribbonGeometry(wakeSegments), foamMaterial); mesh.name = `World-space wake ${side}`;
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 2;
    group.add(mesh); return mesh;
  });

  // Thin, broken shore foam forms only over the sloped, shallow coastal bed.
  const shoreSegments = 350;
  const shoreGeometry = ribbonGeometry(shoreSegments);
  const shoreMaterial = foamMaterial.clone(); shoreMaterial.name = 'Shoreline foam';
  shoreMaterial.opacityNode = attribute('foam', 'float').mul(edge).mul(breakup).mul(.28);
  const shoreFoam = new Mesh(shoreGeometry, shoreMaterial); shoreFoam.name = 'Shallow breakers';
  shoreFoam.frustumCulled = false; shoreFoam.renderOrder = 2; group.add(shoreFoam);

  let initializedFoam = false;
  function update(environment: EnvironmentState) {
    const t = environment.time, w = environment.wind;
    previousClock.value = clock.value; previousWind.value = wind.value;
    clock.value = t; wind.value = w;
    const path = boatPosition(t), surface = sampleWater(path.x, path.z, t, w);
    boat.position.set(path.x, surface.height + .05, path.z);
    boat.rotation.set(0, path.heading, 0);
    // Pitch and roll sample the very same geometry field as the rendered surface.
    const forward = new Vector3(Math.sin(path.heading), 0, Math.cos(path.heading));
    const lateral = new Vector3(forward.z, 0, -forward.x);
    const front = sampleWater(path.x + forward.x * 2, path.z + forward.z * 2, t, w).height;
    const back = sampleWater(path.x - forward.x * 2, path.z - forward.z * 2, t, w).height;
    const port = sampleWater(path.x - lateral.x, path.z - lateral.z, t, w).height;
    const starboard = sampleWater(path.x + lateral.x, path.z + lateral.z, t, w).height;
    boat.rotateX(-Math.atan2(front - back, 4)); boat.rotateZ(Math.atan2(starboard - port, 2));
    for (let wi = 0; wi < wakeMeshes.length; wi++) {
      const side = wi - 1, geometry = wakeMeshes[wi].geometry;
      const positions = geometry.getAttribute('position') as Float32BufferAttribute;
      const previousPositions = geometry.getAttribute('previousPosition') as Float32BufferAttribute;
      previousPositions.copy(positions);
      const foam = geometry.getAttribute('foam') as Float32BufferAttribute;
      for (let i = 0; i <= wakeSegments; i++) {
        const age = i / wakeSegments * 28;
        // Analytic history is world-space and deterministic across cuts and time scrubbing.
        const history = boatPosition(t - age);
        const fx = Math.sin(history.heading), fz = Math.cos(history.heading);
        const spread = side * (.5 + age * .23);
        const centerX = history.x - fx * 3 + fz * spread + age * .026 * w;
        const centerZ = history.z - fz * 3 - fx * spread + age * .011 * w;
        const halfWidth = side === 0 ? .25 + age * .065 : .16 + age * .025;
        for (let e = 0; e < 2; e++) {
          const sign = e * 2 - 1;
          const x = centerX + fz * halfWidth * sign, z = centerZ - fx * halfWidth * sign;
          positions.setXYZ(i * 2 + e, x, sampleWater(x, z, t, w).height + .027, z);
          foam.setX(i * 2 + e, Math.exp(-age / 11) * Math.min(1, age * 1.1) * (side === 0 ? 1 : .74));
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
      const pulse = .5 + .5 * Math.sin(t * .6 - z * .045);
      const distance = 1.4 + pulse * 1.1;
      for (let e = 0; e < 2; e++) {
        const x = layout.shoreX(z) + distance + (e * 2 - 1) * .48;
        shorePositions.setXYZ(i * 2 + e, x, sampleWater(x, z, t, w).height + .018, z);
        shoreAlpha.setX(i * 2 + e, (.35 + pulse * .4) * (.6 + .4 * Math.sin(z * .32)) * Math.min(1, w));
      }
    }
    if (!initializedFoam) previousShorePositions.copy(shorePositions);
    previousShorePositions.needsUpdate = true;
    shorePositions.needsUpdate = true; shoreAlpha.needsUpdate = true; shoreGeometry.computeVertexNormals();
    initializedFoam = true;
  }
  update({time: 0, delta: 0, weather: 'sunset', wind: 1, wetness: 0, sunDirection: new Vector3(0, 1, 0)});

  const assets: AssetRecord[] = [
    {id: 'biota-coastal-waves-v1', kind: 'water', source: 'Original analytic wave/absorption shader: src/water/index.ts; shared spectrum src/water/waves.ts', license: 'Project-owned original', version: '1', seed: layout.seed},
    {id: 'biota-working-launch-v1', kind: 'boat', source: 'Original mesh: src/water/boat.ts', license: 'Project-owned original', version: '1', seed: 0, dimensions: [2.34, 3.64, 6.3], count: 1},
    {id: 'biota-world-wake-v1', kind: 'water', source: 'Original deterministic world-space wake history: src/water/index.ts', license: 'Project-owned original', version: '1', seed: 0},
  ];
  group.userData.boatName = boat.name;
  group.userData.water = {model: `${WAVE_COMPONENTS.length} irregular analytic gravity waves + ${MICRO_WAVES.length} filtered normal-only micro-waves`, refraction: 'depth-valid LOD0 framebuffer refraction with one extinction model', scattering: 'homogeneous single-scattering approximation from shared shadowed direct/environment irradiance', wake: 'analytic world-space trail with age spread, wind drift, decay', gpuFFT: false, screenSpaceReflection: false};
  return {group, assets, update, dispose() {
    group.traverse(o => { if (o instanceof Mesh) { o.geometry.dispose(); const list = Array.isArray(o.material) ? o.material : [o.material]; list.forEach(m => m.dispose()); } });
  }};
}
