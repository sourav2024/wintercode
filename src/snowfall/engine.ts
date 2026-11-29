/**
 * Snowfall simulation.
 *
 * DOM-free and deterministic for a given RandomSource, so it can be unit
 * tested in Node and rendered by any backend (the webview uses Canvas 2D).
 *
 * Model:
 *  - Each flake has a `depth` in [0, 1]. Far flakes (depth ≈ 0) are small,
 *    dim and slow; near flakes are large, bright and fast. That gives parallax.
 *  - Horizontal motion = global wind (base + layered sine gusts) scaled by
 *    depth, plus a per-flake sinusoidal sway.
 *  - Population changes (intensity, resize, snowstorm) fade flakes in and out
 *    instead of popping, so every transition is smooth.
 *  - Near flakes can settle into a shallow, self-melting ground layer whose
 *    height is capped to a small fraction of the scene.
 */
import type { Intensity } from '../configuration/schema';
import { INTENSITY_PRESETS, targetFlakeCount, type IntensityPreset } from './presets';
import { range, type RandomSource } from './random';

export interface EngineOptions {
  intensity: Intensity;
  /** Size multiplier, 0.5..2. */
  flakeSize: number;
  /** Fall speed multiplier, 0.25..3. */
  speed: number;
  /** Base wind, -1..1 (positive blows right). */
  wind: number;
  /** Quality cap on the number of flakes. */
  maxFlakes: number;
  /** Allow crystal-shaped flakes for large near flakes. */
  crystals: boolean;
  /** Let near flakes settle into the ground layer. */
  accumulation: boolean;
}

export interface Flake {
  x: number;
  y: number;
  /** Radius in CSS pixels. */
  r: number;
  /** 0 = far away, 1 = closest to the viewer. */
  depth: number;
  /** Base fall speed in px/s before speed multipliers. */
  vy: number;
  /** Sway amplitude in px/s. */
  sway: number;
  swayFreq: number;
  phase: number;
  rotation: number;
  rotationSpeed: number;
  /** Intrinsic opacity, 0..1 (multiplied by `fade` and the user opacity). */
  alpha: number;
  /** Fade-in/out progress, 0..1. */
  fade: number;
  /** True when the flake is fading out to reduce the population. */
  retiring: boolean;
  crystal: boolean;
}

/** Ground layer bucket width in CSS pixels. */
export const GROUND_BUCKET_WIDTH = 6;

const FADE_IN_SECONDS = 1.2;
const FADE_OUT_SECONDS = 1.6;
const STORM_RAMP_UP_SECONDS = 1.5;
const STORM_RAMP_DOWN_SECONDS = 4;
const MAX_STEP_SECONDS = 0.1;
/** Depth above which a flake is "near" enough to land on the ground layer. */
const LANDING_DEPTH = 0.5;

const STORM_PRESET: IntensityPreset = {
  density: INTENSITY_PRESETS.blizzard.density * 1.15,
  speed: 2.1,
  gust: 0.95,
  windBias: 0.75,
  settle: 2.2,
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class SnowEngine {
  readonly flakes: Flake[] = [];
  width = 0;
  height = 0;
  /** Simulation clock in seconds. */
  time = 0;
  /** Current effective wind (base + bias + gusts), roughly -2..2. */
  currentWind = 0;
  /** Ground layer heights in CSS pixels, one per GROUND_BUCKET_WIDTH column. */
  ground: Float32Array = new Float32Array(0);

  private options: EngineOptions;
  private readonly random: RandomSource;
  private readonly gustPhases: [number, number, number];
  private stormRemaining = 0;
  private stormLevel = 0;

  constructor(options: EngineOptions, random: RandomSource = Math.random) {
    this.options = { ...options };
    this.random = random;
    this.gustPhases = [random() * Math.PI * 2, random() * Math.PI * 2, random() * Math.PI * 2];
  }

  get settings(): Readonly<EngineOptions> {
    return this.options;
  }

  /** True while a snowstorm is running (including its ramp-down). */
  get stormActive(): boolean {
    return this.stormRemaining > 0 || this.stormLevel > 0.001;
  }

  /** 0..1 strength of the current snowstorm. */
  get stormStrength(): number {
    return this.stormLevel;
  }

  /** Maximum ground height for the current scene size. */
  get maxGroundHeight(): number {
    return clamp(this.height * 0.05, 4, 16);
  }

  configure(patch: Partial<EngineOptions>): void {
    const wasAccumulating = this.options.accumulation;
    const wasCrystals = this.options.crystals;
    const oldSize = this.options.flakeSize;
    this.options = { ...this.options, ...patch };
    if (this.options.flakeSize !== oldSize && oldSize > 0) {
      // Apply size changes to flakes already on screen, not just new ones.
      const k = this.options.flakeSize / oldSize;
      for (const f of this.flakes) {
        f.r *= k;
      }
    }
    if (wasAccumulating && !this.options.accumulation) {
      this.ground.fill(0);
    }
    if (wasCrystals && !this.options.crystals) {
      for (const f of this.flakes) {
        f.crystal = false;
      }
    }
  }

  /** Number of flakes the engine is currently converging towards. */
  targetCount(): number {
    return targetFlakeCount(this.width, this.height, this.effectivePreset().density, this.options.maxFlakes);
  }

  /**
   * Sets the scene size. Existing flakes are rescaled proportionally so a
   * resize never leaves empty bands; the ground layer is resampled.
   */
  resize(width: number, height: number): void {
    const w = Math.max(0, Math.floor(width));
    const h = Math.max(0, Math.floor(height));
    if (w === this.width && h === this.height) {
      return;
    }
    const oldW = this.width;
    const oldH = this.height;
    this.width = w;
    this.height = h;

    if (oldW > 0 && oldH > 0 && w > 0 && h > 0) {
      const sx = w / oldW;
      const sy = h / oldH;
      for (const f of this.flakes) {
        f.x *= sx;
        f.y *= sy;
      }
    }

    const buckets = w > 0 ? Math.ceil(w / GROUND_BUCKET_WIDTH) + 1 : 0;
    const next = new Float32Array(buckets);
    if (this.ground.length > 0 && buckets > 0) {
      const max = this.maxGroundHeight;
      for (let i = 0; i < buckets; i++) {
        const src = Math.min(this.ground.length - 1, Math.floor((i / buckets) * this.ground.length));
        next[i] = Math.min(max, this.ground[src] ?? 0);
      }
    }
    this.ground = next;

    if (oldW === 0 || oldH === 0) {
      this.fill();
    }
  }

  /** Immediately populates the scene to its target count, spread over the full height. */
  fill(): void {
    const target = this.targetCount();
    this.flakes.length = Math.min(this.flakes.length, target);
    for (const f of this.flakes) {
      f.fade = 1;
      f.retiring = false;
    }
    while (this.flakes.length < target) {
      const f = this.createFlake();
      f.y = range(this.random, -f.r, this.height);
      f.fade = 1;
      this.flakes.push(f);
    }
  }

  startSnowstorm(durationSeconds: number): void {
    this.stormRemaining = Math.max(0, durationSeconds);
  }

  stopSnowstorm(): void {
    this.stormRemaining = 0;
  }

  /** Ground height (CSS px) at horizontal position x. */
  groundAt(x: number): number {
    if (this.ground.length === 0) {
      return 0;
    }
    const i = clamp(Math.round(x / GROUND_BUCKET_WIDTH), 0, this.ground.length - 1);
    return this.ground[i] ?? 0;
  }

  /** Advances the simulation by `dtSeconds` (clamped to avoid jumps after a pause). */
  step(dtSeconds: number): void {
    if (!(dtSeconds > 0) || this.width === 0 || this.height === 0) {
      return;
    }
    const dt = Math.min(dtSeconds, MAX_STEP_SECONDS);
    this.time += dt;
    this.updateStorm(dt);

    const preset = this.effectivePreset();
    this.updateWind(preset);
    this.updatePopulation(dt);

    const speedMul = preset.speed * this.options.speed;
    const wind = this.currentWind;
    const t = this.time;
    const w = this.width;
    const h = this.height;
    const accumulate = this.options.accumulation;
    const spin = 1 + Math.abs(wind) * 1.5;

    for (let i = this.flakes.length - 1; i >= 0; i--) {
      const f = this.flakes[i]!;

      if (f.retiring) {
        f.fade -= dt / FADE_OUT_SECONDS;
        if (f.fade <= 0) {
          this.flakes.splice(i, 1);
          continue;
        }
      } else if (f.fade < 1) {
        f.fade = Math.min(1, f.fade + dt / FADE_IN_SECONDS);
      }

      const vx = wind * (20 + 70 * f.depth) + f.sway * Math.cos(t * f.swayFreq + f.phase);
      f.x += vx * dt;
      f.y += f.vy * speedMul * dt;
      f.rotation += f.rotationSpeed * spin * dt;

      // Wrap horizontally so wind never empties one side of the scene.
      const margin = f.r + 2;
      if (f.x < -margin) {
        f.x += w + margin * 2;
      } else if (f.x > w + margin) {
        f.x -= w + margin * 2;
      }

      if (accumulate && f.depth >= LANDING_DEPTH && f.y + f.r * 0.5 >= h - this.groundAt(f.x)) {
        this.deposit(f.x, f.r * 2.4 * preset.settle);
        this.respawn(f);
      } else if (f.y - f.r > h) {
        this.respawn(f);
      }
    }

    if (accumulate) {
      this.updateGround(dt);
    }
  }

  private effectivePreset(): IntensityPreset {
    const base = INTENSITY_PRESETS[this.options.intensity];
    const s = this.stormLevel;
    if (s <= 0) {
      return base;
    }
    return {
      density: lerp(base.density, STORM_PRESET.density, s),
      speed: lerp(base.speed, STORM_PRESET.speed, s),
      gust: lerp(base.gust, STORM_PRESET.gust, s),
      windBias: lerp(base.windBias, STORM_PRESET.windBias, s),
      settle: lerp(base.settle, STORM_PRESET.settle, s),
    };
  }

  private updateStorm(dt: number): void {
    if (this.stormRemaining > 0) {
      this.stormRemaining = Math.max(0, this.stormRemaining - dt);
      this.stormLevel = Math.min(1, this.stormLevel + dt / STORM_RAMP_UP_SECONDS);
    } else if (this.stormLevel > 0) {
      this.stormLevel = Math.max(0, this.stormLevel - dt / STORM_RAMP_DOWN_SECONDS);
    }
  }

  private updateWind(preset: IntensityPreset): void {
    const t = this.time;
    const [p1, p2, p3] = this.gustPhases;
    const direction = this.options.wind < 0 ? -1 : 1;
    const gust =
      0.6 * Math.sin(0.21 * t + p1) + 0.3 * Math.sin(0.53 * t + p2) + 0.1 * Math.sin(1.37 * t + p3);
    this.currentWind = clamp(this.options.wind + direction * preset.windBias + preset.gust * gust, -2, 2);
  }

  private updatePopulation(dt: number): void {
    const target = this.targetCount();
    let active = 0;
    for (const f of this.flakes) {
      if (!f.retiring) {
        active++;
      }
    }

    if (active < target) {
      // Fill the gap over roughly a second; new flakes fade in where they spawn.
      const budget = Math.max(1, Math.ceil(target * dt * 1.2));
      const toAdd = Math.min(target - active, budget);
      for (let i = 0; i < toAdd; i++) {
        const f = this.createFlake();
        f.y = range(this.random, -f.r, this.height * 0.85);
        f.fade = 0;
        this.flakes.push(f);
      }
    } else if (active > target) {
      let excess = active - target;
      for (let i = this.flakes.length - 1; i >= 0 && excess > 0; i--) {
        const f = this.flakes[i]!;
        if (!f.retiring) {
          f.retiring = true;
          excess--;
        }
      }
    }
  }

  private createFlake(): Flake {
    const rnd = this.random;
    // Bias towards far flakes: there are more distant flakes than close ones.
    const depth = Math.pow(rnd(), 1.4);
    const r = (0.7 + 2.6 * Math.pow(depth, 1.6)) * this.options.flakeSize * range(rnd, 0.85, 1.15);
    return {
      x: rnd() * this.width,
      y: -r,
      r,
      depth,
      vy: (14 + 46 * depth) * range(rnd, 0.85, 1.2),
      sway: range(rnd, 4, 14) * (0.4 + 0.6 * depth),
      swayFreq: range(rnd, 0.5, 1.6),
      phase: rnd() * Math.PI * 2,
      rotation: rnd() * Math.PI * 2,
      rotationSpeed: range(rnd, -0.8, 0.8),
      alpha: (0.35 + 0.65 * depth) * range(rnd, 0.85, 1),
      fade: 1,
      retiring: false,
      crystal: this.options.crystals && r >= 2.3 && rnd() < 0.55,
    };
  }

  private respawn(f: Flake): void {
    if (f.retiring) {
      // A retiring flake that leaves the scene is simply finished.
      f.fade = 0;
      return;
    }
    const fresh = this.createFlake();
    fresh.y = -fresh.r - this.random() * this.height * 0.1;
    Object.assign(f, fresh);
  }

  private deposit(x: number, amount: number): void {
    const g = this.ground;
    if (g.length === 0) {
      return;
    }
    const i = clamp(Math.round(x / GROUND_BUCKET_WIDTH), 0, g.length - 1);
    const max = this.maxGroundHeight;
    const add = (j: number, v: number): void => {
      if (j >= 0 && j < g.length) {
        g[j] = Math.min(this.dunesCap(j, max), (g[j] ?? 0) + v);
      }
    };
    add(i, amount * 0.5);
    add(i - 1, amount * 0.25);
    add(i + 1, amount * 0.25);
  }

  /** Gentle, stable dune profile so the settled snow is not a flat bar. */
  private dunesCap(i: number, max: number): number {
    const x = i * GROUND_BUCKET_WIDTH;
    return max * (0.72 + 0.18 * Math.sin(x * 0.011 + 1.3) + 0.1 * Math.sin(x * 0.037));
  }

  private updateGround(dt: number): void {
    const g = this.ground;
    const n = g.length;
    if (n === 0) {
      return;
    }
    const max = this.maxGroundHeight;
    // Slow melt that grows with height, so the layer reaches an equilibrium
    // that depends on intensity instead of growing without bound.
    const diffusion = Math.min(0.45, 0.8 * dt);
    let prev = g[0] ?? 0;
    for (let i = 0; i < n; i++) {
      const cur = g[i] ?? 0;
      const next = i + 1 < n ? (g[i + 1] ?? 0) : cur;
      const smoothed = cur + diffusion * (prev + next - 2 * cur) * 0.5;
      const melt = dt * (0.01 + 0.09 * (cur / max));
      prev = cur;
      g[i] = clamp(smoothed - melt, 0, this.dunesCap(i, max));
    }
  }
}
