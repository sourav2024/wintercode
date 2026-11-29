import type { Intensity, Quality } from '../configuration/schema';

export interface IntensityPreset {
  /** Flakes per 10,000 CSS pixels² of scene area. */
  density: number;
  /** Multiplier on base falling speed. */
  speed: number;
  /** Amplitude of natural wind gusts (in wind units, -1..1 scale). */
  gust: number;
  /** Extra wind added in the direction the user's wind already blows. */
  windBias: number;
  /** Multiplier on how fast snow settles at the bottom. */
  settle: number;
}

export const INTENSITY_PRESETS: Readonly<Record<Intensity, IntensityPreset>> = {
  light: { density: 1.4, speed: 0.85, gust: 0.12, windBias: 0, settle: 0.6 },
  normal: { density: 3.4, speed: 1, gust: 0.22, windBias: 0, settle: 1 },
  heavy: { density: 6.5, speed: 1.15, gust: 0.35, windBias: 0.1, settle: 1.4 },
  blizzard: { density: 11, speed: 1.9, gust: 0.75, windBias: 0.55, settle: 1.8 },
};

export type ResolvedQuality = Exclude<Quality, 'auto'>;

export interface QualityPreset {
  /** Frame-rate cap. Frames between ticks are skipped entirely. */
  fps: number;
  /** Hard upper bound on simultaneous flakes. */
  maxFlakes: number;
  /** Device-pixel-ratio cap for the canvas backing store. */
  maxPixelRatio: number;
  /** Whether large near flakes may render as six-armed crystals. */
  crystals: boolean;
  /** Whether the soft glow sprite is allowed. */
  glow: boolean;
  /** Whether CSS aurora animation is allowed (otherwise shown static). */
  animatedAurora: boolean;
}

export const QUALITY_PRESETS: Readonly<Record<ResolvedQuality, QualityPreset>> = {
  high: { fps: 60, maxFlakes: 900, maxPixelRatio: 2, crystals: true, glow: true, animatedAurora: true },
  balanced: { fps: 40, maxFlakes: 450, maxPixelRatio: 1.5, crystals: true, glow: true, animatedAurora: true },
  low: { fps: 24, maxFlakes: 140, maxPixelRatio: 1, crystals: false, glow: false, animatedAurora: false },
};

/** `auto` starts balanced; the renderer may downgrade it to `low` at runtime. */
export function resolveQuality(quality: Quality, autoDowngraded: boolean): ResolvedQuality {
  if (quality === 'auto') {
    return autoDowngraded ? 'low' : 'balanced';
  }
  return quality;
}

/**
 * Number of flakes to aim for in a scene of the given size.
 * `density` is flakes per 10,000 px² (see IntensityPreset.density).
 */
export function targetFlakeCount(width: number, height: number, density: number, maxFlakes: number): number {
  if (!(width > 0) || !(height > 0) || !(density > 0)) {
    return 0;
  }
  return Math.min(maxFlakes, Math.round(((width * height) / 10_000) * density));
}
