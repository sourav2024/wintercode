/**
 * Canvas 2D renderer for KiteEngine. Runs inside the webview (browser).
 *
 * Performance notes:
 *  - Each kite design is drawn once into a small sprite (paper, creases,
 *    frame, tail and soft shadow) and then stamped with drawImage. Sprites
 *    are rebuilt only when the light or the pixel ratio changes.
 *  - A frame costs one drawImage and one short curve per kite, plus one
 *    drawImage per particle. There are at most 14 kites.
 *  - The renderer owns no timers; the animation loop lives in main.ts.
 */
import { KITE_ASPECT, KITE_DESIGNS, KITE_SPAR_AT, type KiteDesign } from '../kites/designs';
import type { Kite, KiteEngine, Particle } from '../kites/engine';
import { withAlpha } from './renderer';

/** Sprite canvas size in CSS-independent pixels (the kite fills ~62% of it). */
const SPRITE = 160;
const KITE_IN_SPRITE = 0.62;
const DOT = 32;

export interface KiteRenderOptions {
  /** Lohri Celebration: warm light on the paper. */
  warm: boolean;
  /** Draw the flying strings. */
  strings: boolean;
  /** Soft glow around embers and sparks. */
  glow: boolean;
  /** String colour (depends on whether a sky is behind the kites). */
  stringColor: string;
}

const EMBER_TINTS = ['#ffd27a', '#ffab4d', '#ff8a3c'] as const;
const SPARK_TINTS = ['#fff1c2', '#ffd27a', '#ffb347'] as const;
const CONFETTI_TINTS = ['#f0b429', '#e0424f', '#2f93cf', '#3da868', '#c8336f'] as const;

function makeCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function makeDot(color: string, soft: boolean): HTMLCanvasElement {
  const c = makeCanvas(DOT);
  const ctx = c.getContext('2d')!;
  const h = DOT / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  if (soft) {
    g.addColorStop(0, withAlpha(color, 0.6));
    g.addColorStop(0.4, withAlpha(color, 0.16));
  } else {
    g.addColorStop(0, color);
    g.addColorStop(0.45, color);
    g.addColorStop(0.7, withAlpha(color, 0.3));
  }
  g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, DOT, DOT);
  return c;
}

interface Corners {
  top: readonly [number, number];
  right: readonly [number, number];
  bottom: readonly [number, number];
  left: readonly [number, number];
  /** Where the spine meets the spar. */
  heart: readonly [number, number];
}

function corners(width: number): Corners {
  const height = width * KITE_ASPECT;
  const top = -height * KITE_SPAR_AT;
  return {
    top: [0, top],
    right: [width / 2, 0],
    bottom: [0, top + height],
    left: [-width / 2, 0],
    heart: [0, 0],
  };
}

function diamond(ctx: CanvasRenderingContext2D, c: Corners): void {
  ctx.beginPath();
  ctx.moveTo(...c.top);
  ctx.lineTo(...c.right);
  ctx.lineTo(...c.bottom);
  ctx.lineTo(...c.left);
  ctx.closePath();
}

function triangle(
  ctx: CanvasRenderingContext2D,
  a: readonly [number, number],
  b: readonly [number, number],
  c: readonly [number, number],
  fill: string,
): void {
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.lineTo(...c);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function paintPaper(ctx: CanvasRenderingContext2D, design: KiteDesign, c: Corners, width: number): void {
  const [c0, c1 = c0, c2 = c0, c3 = c0] = design.colors as readonly [string, ...string[]];
  switch (design.layout) {
    case 'solid':
      ctx.fillStyle = c0;
      ctx.fill();
      break;
    case 'blocks':
      triangle(ctx, c.left, c.top, c.right, c0);
      triangle(ctx, c.left, c.heart, c.bottom, c1);
      triangle(ctx, c.heart, c.right, c.bottom, c2);
      break;
    case 'quarters':
      triangle(ctx, c.left, c.top, c.heart, c0);
      triangle(ctx, c.top, c.right, c.heart, c1);
      triangle(ctx, c.heart, c.right, c.bottom, c2);
      triangle(ctx, c.left, c.heart, c.bottom, c3);
      break;
    case 'band': {
      ctx.fillStyle = c0;
      ctx.fill();
      // A paler diamond band set in from the edge.
      const inset = (k: number): Corners => ({
        top: [0, c.top[1] * k],
        right: [c.right[0] * k, 0],
        bottom: [0, c.bottom[1] * k],
        left: [c.left[0] * k, 0],
        heart: c.heart,
      });
      ctx.save();
      diamond(ctx, inset(0.74));
      ctx.fillStyle = c1;
      ctx.fill();
      diamond(ctx, inset(0.5));
      ctx.fillStyle = c0;
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'chand': {
      ctx.fillStyle = c0;
      ctx.fill();
      // The "chand": a gold moon on the heart of the kite.
      ctx.beginPath();
      ctx.arc(0, c.bottom[1] * 0.14, width * 0.17, 0, Math.PI * 2);
      ctx.fillStyle = c1;
      ctx.fill();
      // Gold corner tips.
      const tip = 0.2;
      triangle(ctx, c.top, [c.right[0] * tip, c.top[1] * (1 - tip)], [c.left[0] * tip, c.top[1] * (1 - tip)], c1);
      triangle(ctx, c.left, [c.left[0] * (1 - tip), c.top[1] * tip], [c.left[0] * (1 - tip), c.bottom[1] * tip], c1);
      triangle(ctx, c.right, [c.right[0] * (1 - tip), c.top[1] * tip], [c.right[0] * (1 - tip), c.bottom[1] * tip], c1);
      break;
    }
  }
}

/** Draws one kite, upright and centred on its heart, into a fresh sprite. */
function makeKiteSprite(design: KiteDesign, warm: boolean): HTMLCanvasElement {
  const canvas = makeCanvas(SPRITE);
  const ctx = canvas.getContext('2d')!;
  const width = SPRITE * KITE_IN_SPRITE;
  const c = corners(width);
  const height = width * KITE_ASPECT;
  // Centre the kite (with its tail) in the sprite.
  ctx.translate(SPRITE / 2, SPRITE / 2 - (c.top[1] + height * 0.56));

  // Tail first, so the paper overlaps its root.
  const tailW = width * 0.17;
  const tailH = width * 0.16;
  ctx.save();
  ctx.shadowColor = 'rgba(10, 20, 40, 0.28)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  triangle(ctx, [0, c.bottom[1] - 2], [tailW / 2, c.bottom[1] + tailH], [-tailW / 2, c.bottom[1] + tailH], design.tail);
  ctx.restore();

  // Paper with a soft drop shadow.
  ctx.save();
  ctx.shadowColor = 'rgba(10, 20, 40, 0.3)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetX = 1.5;
  ctx.shadowOffsetY = 3;
  diamond(ctx, c);
  ctx.fillStyle = design.colors[0]!;
  ctx.fill();
  ctx.restore();

  ctx.save();
  diamond(ctx, c);
  ctx.clip();
  diamond(ctx, c);
  paintPaper(ctx, design, c, width);

  // Sunlight: thin paper glows on the lit side and deepens on the other.
  const light = ctx.createLinearGradient(c.left[0], c.top[1], c.right[0], c.bottom[1]);
  if (warm) {
    light.addColorStop(0, 'rgba(255, 214, 140, 0.34)');
    light.addColorStop(0.5, 'rgba(255, 190, 110, 0.08)');
    light.addColorStop(1, 'rgba(70, 20, 30, 0.24)');
  } else {
    light.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
    light.addColorStop(0.5, 'rgba(255, 255, 255, 0.05)');
    light.addColorStop(1, 'rgba(20, 30, 60, 0.2)');
  }
  ctx.fillStyle = light;
  ctx.fillRect(-width, -width, width * 2, width * 2);

  // Two faint creases, as in folded tissue paper.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(c.left[0] * 0.55, c.top[1] * 0.45);
  ctx.lineTo(c.right[0] * 0.2, c.bottom[1] * 0.62);
  ctx.moveTo(c.right[0] * 0.6, c.top[1] * 0.4);
  ctx.lineTo(c.left[0] * 0.15, c.bottom[1] * 0.5);
  ctx.stroke();
  ctx.restore();

  // Frame: straight spine and a bowed spar.
  ctx.strokeStyle = withAlpha(design.frame, 0.85);
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(...c.top);
  ctx.lineTo(...c.bottom);
  ctx.stroke();
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(...c.left);
  ctx.quadraticCurveTo(0, c.top[1] * 0.62, ...c.right);
  ctx.stroke();

  // A thin edge keeps the kite readable against any sky.
  diamond(ctx, c);
  ctx.strokeStyle = withAlpha(design.frame, 0.45);
  ctx.lineWidth = 1;
  ctx.stroke();
  return canvas;
}

export class KiteRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private pixelRatio = 1;
  private cssWidth = 0;
  private cssHeight = 0;
  private sprites: HTMLCanvasElement[] = [];
  private spritesWarm: boolean | undefined;
  private readonly dots = new Map<string, HTMLCanvasElement>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      throw new Error('Canvas 2D is not available in this webview.');
    }
    this.ctx = ctx;
  }

  /** Resizes the backing store. Returns true if anything changed. */
  resize(cssWidth: number, cssHeight: number, maxPixelRatio: number): boolean {
    const ratio = Math.max(1, Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    const w = Math.max(0, Math.floor(cssWidth));
    const h = Math.max(0, Math.floor(cssHeight));
    if (w === this.cssWidth && h === this.cssHeight && ratio === this.pixelRatio) {
      return false;
    }
    this.cssWidth = w;
    this.cssHeight = h;
    this.pixelRatio = ratio;
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    return true;
  }

  clear(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  draw(engine: KiteEngine, options: KiteRenderOptions): void {
    if (options.warm !== this.spritesWarm) {
      this.spritesWarm = options.warm;
      this.sprites = KITE_DESIGNS.map((d) => makeKiteSprite(d, options.warm));
    }
    const ctx = this.ctx;
    const pr = this.pixelRatio;
    this.clear();
    ctx.setTransform(pr, 0, 0, pr, 0, 0);

    // Embers and sparks sit behind the kites.
    for (const p of engine.particles) {
      if (p.kind !== 'confetti') {
        this.drawParticle(p, options.glow);
      }
    }
    ctx.globalAlpha = 1;

    if (options.strings) {
      ctx.lineCap = 'round';
      for (const k of engine.kites) {
        this.drawString(k, engine.currentWind, options.stringColor);
      }
    }

    for (const k of engine.kites) {
      const sprite = this.sprites[k.design];
      if (!sprite) {
        continue;
      }
      // Far kites are a little hazier, which reads as distance.
      ctx.globalAlpha = k.fade * (0.74 + 0.26 * k.depth);
      const s = k.size / KITE_IN_SPRITE;
      const cos = Math.cos(k.rotation) * pr;
      const sin = Math.sin(k.rotation) * pr;
      ctx.setTransform(cos, sin, -sin, cos, k.x * pr, k.y * pr);
      ctx.drawImage(sprite, -s / 2, -s / 2, s, s);
    }
    ctx.setTransform(pr, 0, 0, pr, 0, 0);

    for (const p of engine.particles) {
      if (p.kind === 'confetti') {
        this.drawParticle(p, false);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** The string leaves the kite's heart and sags towards a flyer below the scene. */
  private drawString(k: Kite, wind: number, color: string): void {
    const ctx = this.ctx;
    const h = this.cssHeight;
    const side = wind >= 0 ? -1 : 1;
    const endX = k.x + side * k.stringLean * Math.min(1, Math.abs(wind) + 0.35);
    const endY = h * 0.93;
    const midX = k.x + (endX - k.x) * 0.3;
    const midY = k.y + (endY - k.y) * 0.72;
    const startY = k.y + k.size * 0.08;
    // The string thins to nothing as it reaches the flyer's rooftop.
    const fade = ctx.createLinearGradient(0, startY, 0, endY);
    fade.addColorStop(0, color);
    fade.addColorStop(0.7, withAlpha(color, 0.75));
    fade.addColorStop(1, withAlpha(color, 0));
    ctx.globalAlpha = k.fade * (0.2 + 0.22 * k.depth);
    ctx.strokeStyle = fade;
    ctx.lineWidth = 0.5 + 0.4 * k.depth;
    ctx.beginPath();
    ctx.moveTo(k.x, startY);
    ctx.quadraticCurveTo(midX, midY, endX, endY);
    ctx.stroke();
  }

  private drawParticle(p: Particle, glow: boolean): void {
    const ctx = this.ctx;
    const t = p.age / p.life;
    let alpha: number;
    let color: string;
    if (p.kind === 'ember') {
      alpha = Math.sin(Math.PI * t) * 0.7;
      color = EMBER_TINTS[p.tint % EMBER_TINTS.length]!;
    } else if (p.kind === 'spark') {
      alpha = (1 - t) * (1 - t) * 0.9;
      color = SPARK_TINTS[p.tint % SPARK_TINTS.length]!;
    } else {
      alpha = (1 - t) * 0.9;
      color = CONFETTI_TINTS[p.tint % CONFETTI_TINTS.length]!;
    }
    if (alpha <= 0.01) {
      return;
    }
    if (glow && p.kind !== 'confetti') {
      const gs = p.r * 9;
      ctx.globalAlpha = alpha * 0.4;
      ctx.drawImage(this.dot(color, true), p.x - gs / 2, p.y - gs / 2, gs, gs);
    }
    const s = p.r * 4;
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.dot(color, false), p.x - s / 2, p.y - s / 2, s, s);
  }

  private dot(color: string, soft: boolean): HTMLCanvasElement {
    const key = `${color}${soft ? '~' : ''}`;
    let sprite = this.dots.get(key);
    if (!sprite) {
      sprite = makeDot(color, soft);
      this.dots.set(key, sprite);
    }
    return sprite;
  }
}
