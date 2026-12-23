import type { KiteDensity, KiteWind } from '../configuration/schema';

export interface KiteWindPreset {
  /** Mean horizontal drift in px/s for a 900 px wide scene. */
  drift: number;
  /** How much the drift swells and eases with gusts, 0..1. */
  gust: number;
  /** Side-to-side wander amplitude as a fraction of the scene's short side. */
  wanderX: number;
  /** Up-and-down wander amplitude as a fraction of the scene's short side. */
  wanderY: number;
  /** Multiplier on the wander frequencies. */
  tempo: number;
  /** Largest lean away from upright, in radians. */
  maxTilt: number;
  /** Seconds between altitude changes: [min, max]. */
  altitudeEvery: readonly [number, number];
  /** Stiffness of the eased altitude change (higher settles sooner). */
  altitudeStiffness: number;
}

const DEG = Math.PI / 180;

export const KITE_WIND_PRESETS: Readonly<Record<KiteWind, KiteWindPreset>> = {
  calm: {
    drift: 7,
    gust: 0.2,
    wanderX: 0.03,
    wanderY: 0.014,
    tempo: 0.7,
    maxTilt: 5 * DEG,
    altitudeEvery: [16, 30],
    altitudeStiffness: 0.12,
  },
  breeze: {
    drift: 15,
    gust: 0.35,
    wanderX: 0.055,
    wanderY: 0.028,
    tempo: 1,
    maxTilt: 10 * DEG,
    altitudeEvery: [10, 20],
    altitudeStiffness: 0.2,
  },
  windy: {
    drift: 30,
    gust: 0.5,
    wanderX: 0.08,
    wanderY: 0.042,
    tempo: 1.45,
    maxTilt: 17 * DEG,
    altitudeEvery: [6, 13],
    altitudeStiffness: 0.34,
  },
};

export interface KiteDensityPreset {
  /** Fewest kites in a scene large enough to hold them. */
  min: number;
  /** Most kites ever shown at this density. */
  max: number;
}

export const KITE_DENSITY_PRESETS: Readonly<Record<KiteDensity, KiteDensityPreset>> = {
  low: { min: 3, max: 5 },
  medium: { min: 6, max: 9 },
  high: { min: 10, max: 14 },
};

/** Scene area (CSS px²) at which a density reaches its maximum kite count. */
export const FULL_DENSITY_AREA = 900 * 600;
/** Each kite needs roughly this much sky (CSS px²) to avoid crowding. */
const AREA_PER_KITE = 14_000;

/**
 * Number of kites to aim for. The density maximum is an upper target: small
 * scenes (the Snow Globe) get fewer kites so they never crowd, and the
 * quality tier can cap the count further.
 */
export function targetKiteCount(width: number, height: number, density: KiteDensity, maxKites: number): number {
  if (!(width > 0) || !(height > 0) || !(maxKites > 0)) {
    return 0;
  }
  const preset = KITE_DENSITY_PRESETS[density];
  const area = width * height;
  const scaled = Math.round(preset.max * Math.sqrt(Math.min(1, area / FULL_DENSITY_AREA)));
  const roomFor = Math.max(1, Math.floor(area / AREA_PER_KITE));
  return Math.max(1, Math.min(preset.max, maxKites, roomFor, Math.max(scaled, Math.min(preset.min, roomFor))));
}

export interface KiteQualityPreset {
  /** Hard upper bound on simultaneous kites. */
  maxKites: number;
  /** Hard upper bound on embers, sparks and confetti. */
  maxParticles: number;
  /** Frame-rate cap while the VS Code window is in the background. */
  backgroundFps: number;
}

/** Kite-scene limits per resolved quality tier (see QUALITY_PRESETS for the shared ones). */
export const KITE_QUALITY_PRESETS: Readonly<Record<'high' | 'balanced' | 'low', KiteQualityPreset>> = {
  high: { maxKites: 14, maxParticles: 60, backgroundFps: 15 },
  balanced: { maxKites: 14, maxParticles: 40, backgroundFps: 12 },
  low: { maxKites: 6, maxParticles: 14, backgroundFps: 8 },
};
