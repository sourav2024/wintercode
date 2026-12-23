/**
 * WinterCode configuration model.
 *
 * Pure module: no `vscode` import, so it is shared by the extension host,
 * the webview bundle and the unit tests. `package.json` is the source of truth
 * for what users see; `tests/unit/manifest.test.ts` verifies the two agree.
 */

export const CONFIG_SECTION = 'wintercode';

export const INTENSITIES = ['light', 'normal', 'heavy', 'blizzard'] as const;
export type Intensity = (typeof INTENSITIES)[number];

export const QUALITIES = ['auto', 'high', 'balanced', 'low'] as const;
export type Quality = (typeof QUALITIES)[number];

export const WINTER_THEME_IDS = ['midnight-snow', 'arctic-aurora', 'cozy-winter'] as const;
export type WinterThemeId = (typeof WINTER_THEME_IDS)[number];

/** The seasonal experience shown in the scenes. `snowfall` is the original Midnight Snow scene. */
export const EXPERIENCES = ['snowfall', 'patangbazi', 'lohri'] as const;
export type Experience = (typeof EXPERIENCES)[number];

export const KITE_WINDS = ['calm', 'breeze', 'windy'] as const;
export type KiteWind = (typeof KITE_WINDS)[number];

export const KITE_DENSITIES = ['low', 'medium', 'high'] as const;
export type KiteDensity = (typeof KITE_DENSITIES)[number];

export interface KitesConfig {
  enabled: boolean;
  wind: KiteWind;
  density: KiteDensity;
  /** Animation speed multiplier, 0.25..2. */
  speed: number;
  /** Click a kite for a small celebration (off by default). */
  interactive: boolean;
}

export interface LohriConfig {
  /** Embers and occasional sparks in the Lohri Celebration scene. */
  effects: boolean;
}

export interface EffectsConfig {
  accumulation: boolean;
  scenery: boolean;
  aurora: boolean;
  glow: boolean;
  statusBar: boolean;
}

export interface WinterConfig {
  enabled: boolean;
  intensity: Intensity;
  flakeSize: number;
  speed: number;
  wind: number;
  opacity: number;
  quality: Quality;
  respectReducedMotion: boolean;
  theme: WinterThemeId;
  snowstormDurationSeconds: number;
  effects: EffectsConfig;
  experience: Experience;
  kites: KitesConfig;
  lohri: LohriConfig;
}

export interface NumericRange {
  min: number;
  max: number;
}

/** Ranges mirror the `minimum` / `maximum` declared in package.json. */
export const RANGES = {
  flakeSize: { min: 0.5, max: 2 },
  speed: { min: 0.25, max: 3 },
  wind: { min: -1, max: 1 },
  opacity: { min: 0.1, max: 1 },
  snowstormDurationSeconds: { min: 5, max: 300 },
  'kites.speed': { min: 0.25, max: 2 },
} as const satisfies Record<string, NumericRange>;

export const DEFAULT_CONFIG: Readonly<WinterConfig> = Object.freeze({
  enabled: true,
  intensity: 'normal',
  flakeSize: 1,
  speed: 1,
  wind: 0.15,
  opacity: 0.85,
  quality: 'auto',
  respectReducedMotion: true,
  theme: 'midnight-snow',
  snowstormDurationSeconds: 20,
  effects: Object.freeze({
    accumulation: true,
    scenery: true,
    aurora: true,
    glow: true,
    statusBar: true,
  }),
  experience: 'snowfall',
  kites: Object.freeze({
    enabled: true,
    wind: 'breeze',
    density: 'medium',
    speed: 1,
    interactive: false,
  }),
  lohri: Object.freeze({ effects: true }),
});

/**
 * Maps each config field to its full setting key under `wintercode.`.
 * Used both to read settings and to verify package.json.
 */
export const SETTING_KEYS = {
  enabled: 'snowfall.enabled',
  intensity: 'snowfall.intensity',
  flakeSize: 'snowfall.flakeSize',
  speed: 'snowfall.speed',
  wind: 'snowfall.wind',
  opacity: 'snowfall.opacity',
  quality: 'performance.quality',
  respectReducedMotion: 'performance.respectReducedMotion',
  theme: 'theme',
  snowstormDurationSeconds: 'snowstorm.durationSeconds',
  'effects.accumulation': 'effects.accumulation',
  'effects.scenery': 'effects.scenery',
  'effects.aurora': 'effects.aurora',
  'effects.glow': 'effects.glow',
  'effects.statusBar': 'effects.statusBar',
  experience: 'experience',
  'kites.enabled': 'kites.enabled',
  'kites.wind': 'kites.wind',
  'kites.density': 'kites.density',
  'kites.speed': 'kites.speed',
  'kites.interactive': 'kites.interactive',
  'lohri.effects': 'lohri.effects',
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

/** Raw values as read from settings: anything may be missing or malformed. */
export type RawSettings = Partial<Record<SettingKey, unknown>>;

function clampNumber(value: unknown, range: NumericRange, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(range.max, Math.max(range.min, value));
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function pickBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Turns untrusted raw settings into a fully valid config. Out-of-range numbers
 * are clamped, unknown enum values and wrong types fall back to defaults.
 */
export function sanitizeConfig(raw: RawSettings): WinterConfig {
  const d = DEFAULT_CONFIG;
  return {
    enabled: pickBool(raw['snowfall.enabled'], d.enabled),
    intensity: pickEnum(raw['snowfall.intensity'], INTENSITIES, d.intensity),
    flakeSize: clampNumber(raw['snowfall.flakeSize'], RANGES.flakeSize, d.flakeSize),
    speed: clampNumber(raw['snowfall.speed'], RANGES.speed, d.speed),
    wind: clampNumber(raw['snowfall.wind'], RANGES.wind, d.wind),
    opacity: clampNumber(raw['snowfall.opacity'], RANGES.opacity, d.opacity),
    quality: pickEnum(raw['performance.quality'], QUALITIES, d.quality),
    respectReducedMotion: pickBool(raw['performance.respectReducedMotion'], d.respectReducedMotion),
    theme: pickEnum(raw['theme'], WINTER_THEME_IDS, d.theme),
    snowstormDurationSeconds: clampNumber(
      raw['snowstorm.durationSeconds'],
      RANGES.snowstormDurationSeconds,
      d.snowstormDurationSeconds,
    ),
    effects: {
      accumulation: pickBool(raw['effects.accumulation'], d.effects.accumulation),
      scenery: pickBool(raw['effects.scenery'], d.effects.scenery),
      aurora: pickBool(raw['effects.aurora'], d.effects.aurora),
      glow: pickBool(raw['effects.glow'], d.effects.glow),
      statusBar: pickBool(raw['effects.statusBar'], d.effects.statusBar),
    },
    experience: pickEnum(raw['experience'], EXPERIENCES, d.experience),
    kites: {
      enabled: pickBool(raw['kites.enabled'], d.kites.enabled),
      wind: pickEnum(raw['kites.wind'], KITE_WINDS, d.kites.wind),
      density: pickEnum(raw['kites.density'], KITE_DENSITIES, d.kites.density),
      speed: clampNumber(raw['kites.speed'], RANGES['kites.speed'], d.kites.speed),
      interactive: pickBool(raw['kites.interactive'], d.kites.interactive),
    },
    lohri: {
      effects: pickBool(raw['lohri.effects'], d.lohri.effects),
    },
  };
}

/** True for the experiences that fly kites instead of snow. */
export function isKiteExperience(experience: Experience): boolean {
  return experience !== 'snowfall';
}

export const EXPERIENCE_LABELS: Record<Experience, { label: string; detail: string }> = {
  snowfall: { label: 'Midnight Snow', detail: 'The original WinterCode snowfall under a night sky.' },
  patangbazi: { label: 'Patangbazi', detail: 'Colourful paper kites drifting across a clear winter sky.' },
  lohri: { label: 'Lohri Celebration', detail: 'Kites at golden hour, with soft embers and the odd festive spark.' },
};

export const KITE_WIND_LABELS: Record<KiteWind, { label: string; detail: string }> = {
  calm: { label: 'Calm', detail: 'Gentle drifting, slow kites, very little tilt.' },
  breeze: { label: 'Breeze', detail: 'Natural side-to-side movement at a moderate pace.' },
  windy: { label: 'Windy', detail: 'Faster, livelier kites that still stay under control.' },
};

export const INTENSITY_LABELS: Record<Intensity, { label: string; detail: string }> = {
  light: { label: 'Light Snow', detail: 'A few drifting flakes. Barely-there ambience.' },
  normal: { label: 'Normal Snow', detail: 'Steady, gentle snowfall.' },
  heavy: { label: 'Heavy Snow', detail: 'Dense snowfall with livelier gusts.' },
  blizzard: { label: 'Blizzard', detail: 'Fast, wind-driven snow.' },
};
