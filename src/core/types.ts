import type { Group, Vector3 } from 'three';
export type Weather = 'sunset' | 'noon' | 'overcast' | 'wet' | 'dusk' | 'night';
export type PresetId = 'V0' | 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6' | 'V7';
export interface EnvironmentState {
  time: number;
  delta: number;
  weather: Weather;
  wind: number;
  wetness: number;
  sunDirection: Vector3;
}
export interface AssetRecord {
  id: string;
  kind: string;
  source: string;
  license: string;
  version: string;
  seed: number;
  dimensions?: [number, number, number];
  count?: number;
}
export interface WorldSystem {
  group: Group;
  update(environment: EnvironmentState): void;
  dispose?(): void;
  assets: AssetRecord[];
}
export interface WorldLayout {
  seed: number;
  roadHalfWidth: number;
  roadLength: number;
  roadX(z: number): number;
  shoreX(z: number): number;
  heightAt(x: number, z: number): number;
  isReserved(x: number, z: number): boolean;
}
