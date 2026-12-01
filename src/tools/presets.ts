import data from '../../bench/presets.json';
import type { PresetId } from '../core/types';

export interface CameraPreset {
  id: PresetId;
  label: string;
  reference: string[];
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  near: number;
  far: number;
  requiresVehicleCamera?: boolean;
}
export const CAMERA_PRESETS = data.presets as CameraPreset[];
export const REVIEW_ROUTE = data.route;
export const BENCHMARK_SETTINGS = data;
