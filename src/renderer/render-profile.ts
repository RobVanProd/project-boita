export type RenderQuality = 'high' | 'inspection' | 'mobile';

export interface RenderProfile {
  readonly quality: RenderQuality;
  readonly samples: 0 | 4;
  readonly temporalAA: boolean;
  readonly screenSpaceIndirectLight: boolean;
  readonly bloom: boolean;
  readonly shadowCascades: 1 | 3;
  readonly shadowMapSize: 1024 | 2048;
  readonly shadowMaxFar: 160 | 360;
}

const profiles: Record<RenderQuality, Readonly<RenderProfile>> = {
  high: Object.freeze({
    quality: 'high', samples: 0, temporalAA: true, screenSpaceIndirectLight: true, bloom: true,
    shadowCascades: 3, shadowMapSize: 2048, shadowMaxFar: 360,
  }),
  inspection: Object.freeze({
    quality: 'inspection', samples: 4, temporalAA: false, screenSpaceIndirectLight: false, bloom: false,
    shadowCascades: 3, shadowMapSize: 2048, shadowMaxFar: 360,
  }),
  mobile: Object.freeze({
    quality: 'mobile', samples: 4, temporalAA: false, screenSpaceIndirectLight: false, bloom: false,
    shadowCascades: 1, shadowMapSize: 1024, shadowMaxFar: 160,
  }),
};

export function isRenderQuality(value: unknown): value is RenderQuality {
  return value === 'high' || value === 'inspection' || value === 'mobile';
}

export function getRenderProfile(quality: RenderQuality): Readonly<RenderProfile> {
  return profiles[quality];
}

export interface RenderProfileHints {
  coarsePointer: boolean;
  maxTouchPoints: number;
  width: number;
  height: number;
}

export type RenderProfileSelectionReason = 'explicit-query' | 'compact-touch-default' | 'default-high';

/** Select once at startup. Adapter identity and observed FPS never lower quality. */
export function selectInitialRenderProfile(requested: string | null, hints: RenderProfileHints): {
  quality: RenderQuality;
  reason: RenderProfileSelectionReason;
} {
  if (isRenderQuality(requested)) return { quality: requested, reason: 'explicit-query' };
  const validSize = [hints.width, hints.height].every(value => Number.isFinite(value) && value > 0);
  const compact = validSize && Math.min(hints.width, hints.height) <= 820;
  const touch = hints.coarsePointer || (Number.isFinite(hints.maxTouchPoints) && hints.maxTouchPoints > 0);
  return compact && touch
    ? { quality: 'mobile', reason: 'compact-touch-default' }
    : { quality: 'high', reason: 'default-high' };
}
