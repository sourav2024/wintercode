/**
 * Kite flight simulation for the Patangbazi and Lohri scenes.
 *
 * DOM-free and deterministic for a given RandomSource, like SnowEngine, so
 * it is unit tested in Node and drawn by the webview's Canvas renderer.
 *
 * Model:
 *  - A slow global wind (mean drift, layered gusts and a rare, eased change
 *    of direction) carries every kite across the sky. Near kites (depth ≈ 1)
 *    are larger and drift faster than far ones, which gives parallax.
 *  - On top of the drift each kite wanders on its own pair of layered sine
 *    paths, so no two kites share a direction or a rhythm.
 *  - Altitude changes are occasional and eased with a critically damped
 *    spring: a kite climbs or sinks over several seconds, never in a jump.
 *  - A kite leans into the way it is moving. The lean is smoothed and capped
 *    by the wind level, so kites never spin.
 *  - Kites enter from beyond the upwind edge and leave beyond the downwind
 *    edge. Arrivals are staggered and given the emptiest altitude, and close
 *    neighbours ease apart, so kites do not bunch up.
 *  - Population changes (density, resize, quality) fade kites in and out.
 */
import type { KiteDensity, KiteWind } from '../configuration/schema';
import { range, type RandomSource } from '../snowfall/random';
import { KITE_DESIGNS } from './designs';
import { KITE_WIND_PRESETS, targetKiteCount, type KiteWindPreset } from './presets';

export interface KiteEngineOptions {
  wind: KiteWind;
  density: KiteDensity;
  /** Animation speed multiplier, 0.25..2. */
  speed: number;
  /** Quality cap on the number of kites. */
  maxKites: number;
  /** Quality cap on the number of particles (embers, sparks, confetti). */
  maxParticles: number;
  /** Lohri Celebration: favours the richer, festive designs. */
  lohri: boolean;
  /** Rising embers and occasional spark bursts (Lohri effects). */
  festive: boolean;
}

export interface Kite {
  id: number;
  /** Index into KITE_DESIGNS. */
  design: number;
  /** Centre of the kite in CSS pixels. */
  x: number;
  y: number;
  /** 0 = far away, 1 = closest to the viewer. */
  depth: number;
  /** Width in CSS pixels. */
  size: number;
  /** Lean in radians; 0 is upright. */
  rotation: number;
  /** Fade-in/out progress, 0..1. */
  fade: number;
  /** True when the kite is fading out to reduce the population. */
  retiring: boolean;
  /** Seconds since this kite was created (drives the tail flutter). */
  age: number;
  /** 0..1 progress of a click celebration, or -1 when idle. */
  celebration: number;

  /** Drift position before wander is added. */
  baseX: number;
  /** Altitude as a fraction of the flying band, 0 (top) .. 1 (bottom). */
  altitude: number;
  altitudeTarget: number;
  altitudeVelocity: number;
  /** Seconds until the next altitude change. */
  altitudeIn: number;
  /** Per-kite multiplier on the wind drift. */
  pace: number;
  wanderX: number;
  wanderY: number;
  /** Wander frequencies (rad/s) and phases: two for x, two for y. */
  freq: readonly [number, number, number, number];
  phase: readonly [number, number, number, number];
  /** Where the string runs off the bottom, as a horizontal offset from the kite. */
  stringLean: number;
}

export type ParticleKind = 'ember' | 'spark' | 'confetti';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Radius in CSS pixels. */
  r: number;
  age: number;
  life: number;
  /** Index into the renderer's colour list for this kind. */
  tint: number;
  phase: number;
}

const FADE_IN_SECONDS = 2.2;
const FADE_OUT_SECONDS = 1.8;
const MAX_STEP_SECONDS = 0.1;
/** Flying band, as fractions of the scene height (kites stay above the rooftops). */
const BAND_TOP = 0.1;
const BAND_BOTTOM = 0.62;
/** Seconds for the wind to ease from one direction to the other. */
const TURN_SECONDS = 14;
const TURN_EVERY: readonly [number, number] = [150, 320];
const CELEBRATION_SECONDS = 1.7;
const CONFETTI_COUNT = 14;
const SPARKS_EVERY: readonly [number, number] = [9, 17];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class KiteEngine {
  readonly kites: Kite[] = [];
  readonly particles: Particle[] = [];
  width = 0;
  height = 0;
  /** Simulation clock in seconds (already scaled by the speed setting). */
  time = 0;
  /** Current wind as a signed fraction of the preset's mean drift, roughly -1.5..1.5. */
  currentWind = 0;

  private options: KiteEngineOptions;
  private readonly random: RandomSource;
  private readonly gustPhases: readonly [number, number, number];
  /** Eased wind direction, -1..1. */
  private direction: number;
  private directionTarget: number;
  private turnIn: number;
  private spawnIn = 0;
  private sparksIn: number;
  private emberDebt = 0;
  private nextId = 1;
  private lastDesign = -1;

  constructor(options: KiteEngineOptions, random: RandomSource = Math.random) {
    this.options = { ...options };
    this.random = random;
    this.gustPhases = [random() * Math.PI * 2, random() * Math.PI * 2, random() * Math.PI * 2];
    this.directionTarget = random() < 0.5 ? -1 : 1;
    this.direction = this.directionTarget;
    this.turnIn = range(random, TURN_EVERY[0], TURN_EVERY[1]);
    this.sparksIn = range(random, 4, SPARKS_EVERY[0]);
  }

  get settings(): Readonly<KiteEngineOptions> {
    return this.options;
  }

  configure(patch: Partial<KiteEngineOptions>): void {
    const wasFestive = this.options.festive;
    this.options = { ...this.options, ...patch };
    if (wasFestive && !this.options.festive) {
      // Embers and sparks stop at once; a click celebration may finish.
      for (let i = this.particles.length - 1; i >= 0; i--) {
        if (this.particles[i]!.kind !== 'confetti') {
          this.particles.splice(i, 1);
        }
      }
    }
  }

  /** Number of kites the engine is currently converging towards. */
  targetCount(): number {
    return targetKiteCount(this.width, this.height, this.options.density, this.options.maxKites);
  }

  /** Kite width for a given depth in the current scene. */
  kiteSize(depth: number): number {
    const base = clamp(Math.min(this.width, this.height) * 0.085, 15, 46);
    return base * (0.62 + 0.5 * depth);
  }

  /** Sets the scene size. Kites keep their relative place; sizes are refreshed. */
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
      const short = Math.min(w, h) / Math.min(oldW, oldH);
      for (const k of this.kites) {
        k.baseX *= sx;
        k.size = this.kiteSize(k.depth);
        k.wanderX *= short;
        k.wanderY *= short;
        k.stringLean *= sx;
        this.place(k);
      }
      for (const p of this.particles) {
        p.x *= sx;
        p.y *= sy;
      }
    } else if (w > 0 && h > 0) {
      this.fill();
    }
  }

  /** Immediately populates the scene to its target count, spread across the sky. */
  fill(): void {
    const target = this.targetCount();
    this.kites.length = Math.min(this.kites.length, target);
    for (const k of this.kites) {
      k.fade = 1;
      k.retiring = false;
    }
    const missing = target - this.kites.length;
    for (let i = 0; i < missing; i++) {
      const k = this.createKite();
      // Even spacing across the width with a little jitter, so a full sky looks composed.
      const slot = (i + 0.5 + range(this.random, -0.28, 0.28)) / Math.max(1, missing);
      k.baseX = slot * this.width;
      k.fade = 1;
      this.place(k);
      this.kites.push(k);
    }
    this.sortByDepth();
  }

  /** The front-most kite under a point, or undefined. */
  hitTest(x: number, y: number): Kite | undefined {
    for (let i = this.kites.length - 1; i >= 0; i--) {
      const k = this.kites[i]!;
      if (k.fade < 0.5) {
        continue;
      }
      const reach = Math.max(14, k.size * 0.62);
      if (Math.abs(x - k.x) <= reach && Math.abs(y - k.y) <= reach) {
        return k;
      }
    }
    return undefined;
  }

  /**
   * A small celebration on one kite: a quick tug, a wobble and a puff of
   * paper confetti. Returns false if the kite is gone or already celebrating.
   */
  celebrate(id: number): boolean {
    const k = this.kites.find((kite) => kite.id === id);
    if (!k || k.celebration >= 0) {
      return false;
    }
    k.celebration = 0;
    const room = Math.max(0, this.options.maxParticles - this.particles.length);
    const count = Math.min(CONFETTI_COUNT, Math.max(6, room));
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + range(this.random, -0.25, 0.25);
      const speed = range(this.random, 34, 78) * (0.7 + 0.5 * k.depth);
      this.particles.push({
        kind: 'confetti',
        x: k.x,
        y: k.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 26,
        r: range(this.random, 1.4, 2.6),
        age: 0,
        life: range(this.random, 0.9, 1.4),
        tint: Math.floor(this.random() * 5),
        phase: this.random() * Math.PI * 2,
      });
    }
    return true;
  }

  /** Advances the simulation by `dtSeconds` (clamped to avoid jumps after a pause). */
  step(dtSeconds: number): void {
    if (!(dtSeconds > 0) || this.width === 0 || this.height === 0) {
      return;
    }
    const real = Math.min(dtSeconds, MAX_STEP_SECONDS);
    const dt = real * this.options.speed;
    this.time += dt;

    const preset = KITE_WIND_PRESETS[this.options.wind];
    this.updateWind(preset, dt);
    this.updatePopulation(dt);

    const drift = this.currentWind * preset.drift * clamp(this.width / 900, 0.35, 1.4);
    const t = this.time;
    const lean = 1 - Math.exp(-dt * 2.6);

    for (let i = this.kites.length - 1; i >= 0; i--) {
      const k = this.kites[i]!;
      k.age += dt;

      if (k.retiring) {
        k.fade -= real / FADE_OUT_SECONDS;
        if (k.fade <= 0) {
          this.kites.splice(i, 1);
          continue;
        }
      } else if (k.fade < 1) {
        k.fade = Math.min(1, k.fade + real / FADE_IN_SECONDS);
      }

      const prevX = k.x;
      k.baseX += drift * (0.55 + 0.6 * k.depth) * k.pace * dt;
      this.updateAltitude(k, preset, dt);
      this.place(k);

      // Lean into the direction of travel; the smoothing keeps it gentle.
      const vx = (k.x - prevX) / dt;
      const sway = 0.18 * preset.maxTilt * Math.sin(t * k.freq[0] * 1.9 + k.phase[2]);
      let target = clamp((vx / 42) * preset.maxTilt, -preset.maxTilt, preset.maxTilt) + sway;
      if (k.celebration >= 0) {
        k.celebration += real / CELEBRATION_SECONDS;
        if (k.celebration >= 1) {
          k.celebration = -1;
        } else {
          const ease = 1 - k.celebration;
          target += 0.42 * Math.sin(k.celebration * Math.PI * 5) * ease;
        }
      }
      k.rotation += (target - k.rotation) * (k.celebration >= 0 ? Math.min(1, lean * 4) : lean);

      const margin = k.size * 1.3 + k.wanderX;
      if (k.baseX > this.width + margin || k.baseX < -margin) {
        // Flew off the edge: the kite is finished, a new one will enter upwind.
        this.kites.splice(i, 1);
      }
    }

    this.easeApart(dt);
    this.updateParticles(dt, real);
  }

  /** Applies wander and altitude to get the kite's drawn position. */
  private place(k: Kite): void {
    const t = this.time;
    const h = this.height;
    const ox = k.wanderX * (0.65 * Math.sin(t * k.freq[0] + k.phase[0]) + 0.35 * Math.sin(t * k.freq[1] + k.phase[1]));
    const oy = k.wanderY * (0.7 * Math.sin(t * k.freq[2] + k.phase[2]) + 0.3 * Math.sin(t * k.freq[3] + k.phase[3]));
    let tug = 0;
    if (k.celebration >= 0) {
      // A quick upward tug that settles back, like a flyer pulling the string.
      tug = -k.size * 0.75 * Math.sin(k.celebration * Math.PI) * (1 - k.celebration * 0.5);
    }
    k.x = k.baseX + ox;
    k.y = h * (BAND_TOP + (BAND_BOTTOM - BAND_TOP) * k.altitude) + oy + tug;
  }

  private updateWind(preset: KiteWindPreset, dt: number): void {
    this.turnIn -= dt;
    if (this.turnIn <= 0) {
      this.directionTarget = -this.directionTarget;
      this.turnIn = range(this.random, TURN_EVERY[0], TURN_EVERY[1]);
    }
    const stepSize = (2 / TURN_SECONDS) * dt;
    const gap = this.directionTarget - this.direction;
    this.direction += clamp(gap, -stepSize, stepSize);

    const t = this.time;
    const [p1, p2, p3] = this.gustPhases;
    const gust = 0.6 * Math.sin(0.17 * t + p1) + 0.3 * Math.sin(0.41 * t + p2) + 0.1 * Math.sin(1.03 * t + p3);
    // Smoothstep the direction so a turn starts and ends softly.
    const d = this.direction;
    const eased = d * (1.5 - 0.5 * d * d);
    this.currentWind = eased * (1 + preset.gust * gust);
  }

  private updateAltitude(k: Kite, preset: KiteWindPreset, dt: number): void {
    k.altitudeIn -= dt;
    if (k.altitudeIn <= 0) {
      k.altitudeTarget = this.freeAltitude(k);
      k.altitudeIn = range(this.random, preset.altitudeEvery[0], preset.altitudeEvery[1]);
    }
    // Critically damped spring: eases in and out with no overshoot.
    const stiffness = preset.altitudeStiffness;
    const accel = stiffness * (k.altitudeTarget - k.altitude) - 2 * Math.sqrt(stiffness) * k.altitudeVelocity;
    k.altitudeVelocity += accel * dt;
    k.altitude = clamp(k.altitude + k.altitudeVelocity * dt, 0, 1);
  }

  /** Picks the candidate altitude farthest from the kites flying nearby. */
  private freeAltitude(self: Kite | undefined, baseX = self?.baseX ?? 0): number {
    const bandPx = this.height * (BAND_BOTTOM - BAND_TOP);
    const nearX = Math.max(60, this.width * 0.22);
    let best = this.random();
    let bestGap = -1;
    for (let i = 0; i < 6; i++) {
      const candidate = this.random();
      let gap = Number.POSITIVE_INFINITY;
      for (const other of this.kites) {
        if (other === self || other.retiring || Math.abs(other.baseX - baseX) > nearX) {
          continue;
        }
        gap = Math.min(gap, Math.abs(other.altitudeTarget - candidate) * bandPx);
      }
      if (gap > bestGap) {
        bestGap = gap;
        best = candidate;
      }
    }
    return best;
  }

  /** Neighbours that drift too close ease their altitude targets apart. */
  private easeApart(dt: number): void {
    const bandPx = this.height * (BAND_BOTTOM - BAND_TOP);
    if (bandPx <= 0) {
      return;
    }
    const n = this.kites.length;
    for (let i = 0; i < n; i++) {
      const a = this.kites[i]!;
      for (let j = i + 1; j < n; j++) {
        const b = this.kites[j]!;
        const reach = (a.size + b.size) * 0.85;
        const dx = Math.abs(a.x - b.x);
        const dy = b.y - a.y;
        if (dx >= reach || Math.abs(dy) >= reach) {
          continue;
        }
        const push = ((1 - Math.abs(dy) / reach) * (1 - dx / reach) * 0.3 * dt * reach) / bandPx;
        const sign = dy >= 0 ? 1 : -1;
        a.altitudeTarget = clamp(a.altitudeTarget - sign * push, 0, 1);
        b.altitudeTarget = clamp(b.altitudeTarget + sign * push, 0, 1);
      }
    }
  }

  private updatePopulation(dt: number): void {
    const target = this.targetCount();
    let active = 0;
    for (const k of this.kites) {
      if (!k.retiring) {
        active++;
      }
    }

    if (active > target) {
      // Retire the kites closest to leaving anyway.
      const downwind = this.directionTarget;
      const order = this.kites
        .filter((k) => !k.retiring)
        .sort((a, b) => (b.baseX - a.baseX) * downwind);
      for (let i = 0; i < active - target; i++) {
        order[i]!.retiring = true;
      }
      return;
    }

    this.spawnIn -= dt;
    if (active < target && this.spawnIn <= 0) {
      const k = this.createKite();
      const side = this.directionTarget;
      const margin = k.size * 1.3 + k.wanderX;
      k.baseX = side > 0 ? -margin * 0.95 : this.width + margin * 0.95;
      k.fade = 0;
      k.altitude = k.altitudeTarget = this.freeAltitude(undefined, k.baseX);
      this.place(k);
      this.kites.push(k);
      this.sortByDepth();
      // Stagger arrivals so kites never enter as a cluster.
      this.spawnIn = range(this.random, 2.2, 5.5);
    }
  }

  private createKite(): Kite {
    const rnd = this.random;
    const preset = KITE_WIND_PRESETS[this.options.wind];
    const depth = range(rnd, 0.08, 1);
    const short = Math.min(this.width, this.height);
    const tempo = preset.tempo;
    const altitude = this.freeAltitude(undefined, rnd() * this.width);
    return {
      id: this.nextId++,
      design: this.pickDesign(),
      x: 0,
      y: 0,
      depth,
      size: this.kiteSize(depth),
      rotation: 0,
      fade: 1,
      retiring: false,
      age: rnd() * 10,
      celebration: -1,
      baseX: 0,
      altitude,
      altitudeTarget: altitude,
      altitudeVelocity: 0,
      altitudeIn: range(rnd, preset.altitudeEvery[0] * 0.3, preset.altitudeEvery[1]),
      pace: range(rnd, 0.72, 1.28),
      wanderX: short * preset.wanderX * range(rnd, 0.65, 1.35),
      wanderY: short * preset.wanderY * range(rnd, 0.65, 1.35),
      freq: [
        range(rnd, 0.16, 0.34) * tempo,
        range(rnd, 0.4, 0.75) * tempo,
        range(rnd, 0.2, 0.42) * tempo,
        range(rnd, 0.5, 0.9) * tempo,
      ],
      phase: [rnd() * Math.PI * 2, rnd() * Math.PI * 2, rnd() * Math.PI * 2, rnd() * Math.PI * 2],
      stringLean: range(rnd, 0.25, 0.6) * this.width * 0.35,
    };
  }

  /** Weighted pick that avoids flying the same design twice in a row. */
  private pickDesign(): number {
    const weights = KITE_DESIGNS.map((d) => (this.options.lohri ? d.lohriWeight : d.weight));
    let total = 0;
    for (let i = 0; i < weights.length; i++) {
      if (i === this.lastDesign) {
        weights[i] = weights[i]! * 0.15;
      }
      total += weights[i]!;
    }
    let roll = this.random() * total;
    let pick = weights.length - 1;
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i]!;
      if (roll <= 0) {
        pick = i;
        break;
      }
    }
    this.lastDesign = pick;
    return pick;
  }

  /** Far kites are drawn first so near ones overlap them. */
  private sortByDepth(): void {
    this.kites.sort((a, b) => a.depth - b.depth);
  }

  private updateParticles(dt: number, real: number): void {
    const w = this.width;
    const h = this.height;
    const cap = this.options.maxParticles;

    if (this.options.festive && cap > 0) {
      // Embers: a slow, sparse rise from below the rooftops.
      const emberCap = Math.floor(cap * 0.7);
      this.emberDebt += dt * clamp(w / 260, 0.6, 5);
      while (this.emberDebt >= 1) {
        this.emberDebt -= 1;
        if (this.countKind('ember') < emberCap) {
          this.particles.push({
            kind: 'ember',
            x: this.random() * w,
            y: h * range(this.random, 0.8, 1.02),
            vx: range(this.random, -5, 5),
            vy: -range(this.random, 11, 26),
            r: range(this.random, 0.8, 1.9),
            age: 0,
            life: range(this.random, 4.5, 8),
            tint: Math.floor(this.random() * 3),
            phase: this.random() * Math.PI * 2,
          });
        }
      }

      this.sparksIn -= dt;
      if (this.sparksIn <= 0) {
        this.sparksIn = range(this.random, SPARKS_EVERY[0], SPARKS_EVERY[1]);
        this.burst(range(this.random, 0.15, 0.85) * w, range(this.random, 0.2, 0.46) * h);
      }
    }

    const drift = this.currentWind * 6;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      // Confetti follows real time so a click always feels the same.
      const step = p.kind === 'confetti' ? real : dt;
      p.age += step;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind === 'ember') {
        p.x += (p.vx + drift + 5 * Math.sin(p.age * 1.3 + p.phase)) * step;
        p.y += p.vy * step;
      } else {
        const gravity = p.kind === 'spark' ? 34 : 120;
        const drag = Math.exp(-step * (p.kind === 'spark' ? 1.6 : 2.4));
        p.vx *= drag;
        p.vy = p.vy * drag + gravity * step;
        p.x += p.vx * step;
        p.y += p.vy * step;
      }
    }
  }

  /** A small, short-lived spray of sparks. */
  private burst(x: number, y: number): void {
    const room = this.options.maxParticles - this.particles.length;
    const count = Math.min(12, room);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + range(this.random, -0.2, 0.2);
      const speed = range(this.random, 26, 62);
      this.particles.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: range(this.random, 0.8, 1.5),
        age: 0,
        life: range(this.random, 0.9, 1.5),
        tint: Math.floor(this.random() * 3),
        phase: 0,
      });
    }
  }

  private countKind(kind: ParticleKind): number {
    let n = 0;
    for (const p of this.particles) {
      if (p.kind === kind) {
        n++;
      }
    }
    return n;
  }
}
