import type { AssetRecord, PresetId, Weather } from '../core/types';
import type { BackendEvidence } from './validation';
import type { TelemetrySnapshot } from './telemetry';

export interface BiotaDiagnostics extends BackendEvidence {
  ready: boolean;
  threeRevision: string;
  commit: string;
  /** Embedded when the served bundle was built, not the runner's current checkout. */
  sourceDirty: boolean | null;
  browser: string;
  features: string[];
  limits: Record<string, number>;
  outputResolution: { width: number; height: number };
  internalResolution: { width: number; height: number };
  preset: PresetId;
  weather: Weather;
  seed: number;
  time: number;
  frozen: boolean;
  errors: string[];
  geometryErrors: string[];
  assetErrors: string[];
  assets: AssetRecord[];
  /** Optional on captures from builds predating pickup detail inspection. */
  fleetDetail?: {slot:number;model:string;panels:{mesh:string;variant:string;triangles:number}[]}[];
  telemetry: TelemetrySnapshot;
  /** Resource allocation estimate only. Browser APIs do not expose total driver VRAM. */
  estimatedResidentBytes: number | null;
  drawCalls: number | null;
  renderPassCalls?: number | null;
  triangles: number | null;
  quality?: string;
  qualitySelectionReason?: string;
  diagnostic?: boolean;
}

export interface BiotaApi {
  ready: boolean;
  setPreset(id: PresetId): void;
  setWeather(weather: Weather): void;
  setTime(seconds: number): void;
  freeze(frozen: boolean): void;
  getDiagnostics(): BiotaDiagnostics;
  resetTelemetry?(): void;
  capture?(): Promise<string> | string;
}

declare global { interface Window { __BIOTA__: BiotaApi; } }
