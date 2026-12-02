import { Box3, InstancedBufferAttribute, InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, type BufferGeometry, type Object3D, type Material, type InstancedMesh, type LOD } from 'three';
import type { AssetRecord } from '../core/types';
import type { TelemetrySnapshot } from './telemetry';

export interface AdapterInfoEvidence {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
  isFallbackAdapter?: boolean;
}
export interface BackendEvidence {
  backend: 'webgpu' | 'webgl' | 'unavailable';
  adapter: AdapterInfoEvidence | null;
}

export interface SourceProvenanceEvidence {
  commit?: string;
  sourceDirty?: boolean | null;
}

/** A clean checkout cannot retroactively make an earlier dirty bundle clean. */
export function sourceProvenanceEligibility(build: SourceProvenanceEvidence, checkout: SourceProvenanceEvidence) {
  const blockers: string[] = [];
  const recordedCommit = (value: string | undefined) => typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value);
  if (!recordedCommit(checkout.commit) || checkout.sourceDirty !== false) blockers.push('Measured checkout must have a recorded clean commit.');
  if (!recordedCommit(build.commit)) blockers.push('Served bundle has no recorded source commit.');
  if (build.sourceDirty !== false) blockers.push('Served bundle was built from dirty or unknown source. Rebuild from the clean commit and restart preview.');
  if (build.commit !== checkout.commit) blockers.push('Served build commit does not match the measured source checkout. Rebuild and restart preview.');
  return { eligible: blockers.length === 0, blockers, build: {commit: build.commit ?? null, sourceDirty: build.sourceDirty ?? null}, checkout: {commit: checkout.commit ?? null, sourceDirty: checkout.sourceDirty ?? null} };
}

/** Positive identification is required; absence of a software string is not proof. */
export function classifyAdapter(adapter: AdapterInfoEvidence | null): 'hardware' | 'software' | 'unknown' {
  if (!adapter) return 'unknown';
  const identity = [adapter.vendor, adapter.architecture, adapter.device, adapter.description].filter(Boolean).join(' ').toLowerCase();
  if (adapter.isFallbackAdapter === true || /swiftshader|llvmpipe|lavapipe|software|softpipe|basic render|cpu adapter|warp/.test(identity)) return 'software';
  if (/nvidia|geforce|quadro|radeon|\bamd\b|\bintel\b|apple|qualcomm|adreno|\barm\b|\bmali\b|powervr|0x10de|0x1002|0x8086|0x106b|0x5143/.test(identity)) return 'hardware';
  return 'unknown';
}

export function hardwareEligibility(evidence: BackendEvidence): { eligible: boolean; reason: string; adapterClass: ReturnType<typeof classifyAdapter> } {
  const adapterClass = classifyAdapter(evidence.adapter);
  if (evidence.backend !== 'webgpu') return { eligible: false, reason: `Requires WebGPU; active backend is ${evidence.backend}.`, adapterClass };
  if (adapterClass !== 'hardware') return { eligible: false, reason: `Adapter classification is ${adapterClass}; hardware performance is blocked.`, adapterClass };
  return { eligible: true, reason: 'Active WebGPU backend and positively identified hardware adapter.', adapterClass };
}

export function evaluatePerformance(evidence: BackendEvidence, telemetry: TelemetrySnapshot, durationSeconds = 60) {
  const eligibility = hardwareEligibility(evidence);
  if (!eligibility.eligible) return { status: 'BLOCKED' as const, reason: eligibility.reason };
  if (telemetry.scope !== 'complete-retained-run' || !telemetry.samplesIncluded || telemetry.frames.length !== telemetry.sampleCount) {
    return { status: 'BLOCKED' as const, reason: 'Performance acceptance requires the complete raw frame evidence, not a UI or statistics-only summary.' };
  }
  if (!telemetry.frameIntervalMs || telemetry.elapsedMs < durationSeconds * 1000 || telemetry.droppedSamples || telemetry.invalidSamples) {
    return { status: 'BLOCKED' as const, reason: 'Need a complete, valid warm sample of the required duration with no telemetry overflow.' };
  }
  const passed = telemetry.frameIntervalMs.p95 <= 33.3 && telemetry.frameIntervalMs.p99 <= 50;
  return { status: passed ? 'PASS' as const : 'FAIL' as const, reason: `p95=${telemetry.frameIntervalMs.p95.toFixed(3)} ms; p99=${telemetry.frameIntervalMs.p99.toFixed(3)} ms.` };
}

export function validateAssets(assets: readonly AssetRecord[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  if (!assets.length) errors.push('Asset manifest is empty.');
  for (const asset of assets) {
    if (!asset.id?.trim()) errors.push('Asset lacks stable id.');
    if (ids.has(asset.id)) errors.push(`Duplicate asset id: ${asset.id}`);
    ids.add(asset.id);
    for (const field of ['kind', 'source', 'license', 'version'] as const) {
      if (!asset[field]?.trim()) errors.push(`${asset.id}: missing ${field}.`);
    }
    if (!Number.isFinite(asset.seed)) errors.push(`${asset.id}: nonfinite seed.`);
    if (asset.dimensions && (asset.dimensions.length !== 3 || asset.dimensions.some((n) => !Number.isFinite(n) || n <= 0))) errors.push(`${asset.id}: invalid dimensions.`);
    if (asset.count !== undefined && (!Number.isInteger(asset.count) || asset.count < 1)) errors.push(`${asset.id}: invalid count.`);
  }
  return errors;
}

/** Run once on authored content, not in the render loop. All attribute values are scanned. */
export function validateGeometry(geometry: BufferGeometry, label = geometry.name || geometry.uuid): string[] {
  const errors: string[] = [];
  const position = geometry.getAttribute('position');
  if (!position || position.itemSize !== 3 || position.count < 1) errors.push(`${label}: missing/invalid position attribute.`);
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (!Number.isInteger(attribute.count) || attribute.count < 1) errors.push(`${label}.${name}: invalid attribute count.`);
    const values = 'isInterleavedBufferAttribute' in attribute ? attribute.data.array : attribute.array;
    for (let i = 0; i < values.length; i++) {
      if (!Number.isFinite(values[i])) { errors.push(`${label}.${name}: nonfinite value at ${i}.`); break; }
    }
    const instanceData = attribute instanceof InterleavedBufferAttribute ? attribute.data : attribute;
    const perInstance = instanceData instanceof InstancedInterleavedBuffer || instanceData instanceof InstancedBufferAttribute;
    if (position && !perInstance && attribute.count !== position.count && name !== 'instanceMatrix' && name !== 'instanceColor') {
      errors.push(`${label}.${name}: vertex count mismatch.`);
    }
  }
  if (geometry.index && position) {
    for (const index of geometry.index.array) {
      if (!Number.isInteger(index) || index < 0 || index >= position.count) { errors.push(`${label}: index outside vertex buffer.`); break; }
    }
  }
  return errors;
}

export function validateObjectTree(root: Object3D): string[] {
  const errors: string[] = [];
  const checkedGeometry = new Set<string>();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const label = object.name || object.uuid;
    if ([...object.position.toArray(), ...object.quaternion.toArray(), ...object.scale.toArray(), ...object.matrixWorld.elements].some((n) => !Number.isFinite(n))) errors.push(`${label}: nonfinite transform.`);
    const candidate = object as Object3D & { geometry?: BufferGeometry; instanceMatrix?: { array: ArrayLike<number> } };
    if (candidate.geometry && !checkedGeometry.has(candidate.geometry.uuid)) {
      checkedGeometry.add(candidate.geometry.uuid);
      errors.push(...validateGeometry(candidate.geometry, label));
    }
    if (candidate.instanceMatrix) {
      for (let i = 0; i < candidate.instanceMatrix.array.length; i++) {
        if (!Number.isFinite(candidate.instanceMatrix.array[i])) { errors.push(`${label}: nonfinite instance matrix.`); break; }
      }
    }
  });
  return errors;
}

export interface WorldBoundsRecord { min: number[]; max: number[]; basis: 'authored-geometry-before-shader-deformation'; motionExpanded: false }
export interface SceneObjectRecord {
  id: string;
  path: string;
  parentId: string | null;
  name: string;
  type: string;
  visible: boolean;
  worldTransform: number[];
  worldBounds: WorldBoundsRecord | null;
  materialIds: string[];
  assetId: string | null;
  geometry: { vertices: number; indices: number | null; triangles: number | null; instanceCount: number } | null;
  instances?: { id: string; index: number; worldTransform: number[]; worldBounds: WorldBoundsRecord | null }[];
  lod: { status: 'not-implemented' | 'declared-distance-lod'; projectedErrorPixels: null; geometryErrorMetres: null; levels: { distanceMetres: number; hysteresis: number }[] };
  collision: { status: 'not-implemented' | 'declared-unvalidated'; proxyId: string | null; validated: false };
}

/**
 * On-demand evidence export, not a per-frame query. IDs derive from deterministic
 * construction paths (stable for the same scene version/seed, not an edit-proof GUID).
 */
export function exportSceneManifest(root: Object3D, options: { includeInstances?: boolean } = {}) {
  const includeInstances = options.includeInstances !== false;
  const objects: SceneObjectRecord[] = [];
  const materials: { id: string; name: string; type: string; shaderParametersComplete: false }[] = [];
  const materialIds = new Map<Material, string>();
  const makeBounds = (bounds: Box3): WorldBoundsRecord | null => bounds.isEmpty() || [...bounds.min.toArray(), ...bounds.max.toArray()].some((n) => !Number.isFinite(n)) ? null
    : { min: bounds.min.toArray(), max: bounds.max.toArray(), basis: 'authored-geometry-before-shader-deformation', motionExpanded: false };
  const segment = (value: string) => value.trim().replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 100) || 'unnamed';
  root.updateMatrixWorld(true);
  let instanceCount = 0;
  function visit(object: Object3D, parentId: string | null, index: number) {
    const path = `${parentId ? parentId + '/' : ''}${segment(object.name || object.type)}[${index}]`;
    const candidate = object as Object3D & { geometry?: BufferGeometry; material?: Material | Material[]; isMesh?: boolean; isInstancedMesh?: boolean; isLOD?: boolean };
    const geometry = candidate.geometry;
    const ids: string[] = [];
    for (const material of candidate.material ? Array.isArray(candidate.material) ? candidate.material : [candidate.material] : []) {
      let id = materialIds.get(material);
      if (!id) {
        id = `material/${materials.length}-${segment(material.name || material.type)}`;
        materialIds.set(material, id); materials.push({ id, name: material.name, type: material.type, shaderParametersComplete: false });
      }
      ids.push(id);
    }
    const count = candidate.isInstancedMesh ? (object as InstancedMesh).count : geometry ? 1 : 0;
    const lod = candidate.isLOD ? (object as LOD) : null;
    const declaredProxy = typeof object.userData.collisionProxyId === 'string' ? object.userData.collisionProxyId as string : null;
    const entry: SceneObjectRecord = {
      id: path, path, parentId, name: object.name, type: object.type, visible: object.visible,
      worldTransform: object.matrixWorld.toArray(), worldBounds: makeBounds(new Box3().setFromObject(object)),
      materialIds: ids, assetId: typeof object.userData.assetId === 'string' ? object.userData.assetId as string : null,
      geometry: geometry ? {
        vertices: geometry.getAttribute('position')?.count ?? 0,
        indices: geometry.index?.count ?? null,
        triangles: candidate.isMesh ? (geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0) / 3 : null,
        instanceCount: count,
      } : null,
      lod: { status: lod ? 'declared-distance-lod' : 'not-implemented', projectedErrorPixels: null, geometryErrorMetres: null,
        levels: lod ? lod.levels.map((level) => ({ distanceMetres: level.distance, hysteresis: level.hysteresis })) : [] },
      collision: { status: declaredProxy ? 'declared-unvalidated' : 'not-implemented', proxyId: declaredProxy, validated: false },
    };
    if (candidate.isInstancedMesh && geometry) {
      instanceCount += count;
      if (includeInstances) {
        geometry.computeBoundingBox();
        const local = new Matrix4(), world = new Matrix4();
        entry.instances = [];
        for (let i = 0; i < count; i++) {
          (object as InstancedMesh).getMatrixAt(i, local); world.multiplyMatrices(object.matrixWorld, local);
          entry.instances.push({ id: `${path}/instance[${i}]`, index: i, worldTransform: world.toArray(),
            worldBounds: geometry.boundingBox ? makeBounds(geometry.boundingBox.clone().applyMatrix4(world)) : null });
        }
      }
    }
    objects.push(entry);
    object.children.forEach((child, childIndex) => visit(child, path, childIndex));
  }
  visit(root, null, 0);
  return {
    schemaVersion: 1, units: 'metres', verticalAxis: 'Y', identityBasis: 'deterministic construction path for this scene version and seed',
    objectCount: objects.length, instanceCount, instancesIncluded: includeInstances, materials, objects,
    limitations: [
      'Bounds cover authored geometry and transforms only; shader wind/waves can move outside them.',
      'Missing LOD error and collision support remain null/not-implemented; declarations alone are not validation.',
      'Material IDs identify shared materials; this registry does not serialize every TSL graph/uniform.',
      'A null assetId means no object-to-provenance link was declared; aggregate asset records remain separate.',
    ],
  };
}
