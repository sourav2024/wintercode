/**
 * Canvas 2D renderer for SnowEngine. Runs inside the webview (browser).
 *
 * Performance notes:
 *  - Flakes are drawn from small pre-rendered sprites with drawImage, never
 *    by building gradients or paths per flake per frame.
 *  - The backing store is capped by the quality tier's max pixel ratio.
 *  - The renderer owns no timers; the animation loop lives in main.ts.
 */
import { GROUND_BUCKET_WIDTH, type SnowEngine } from '../snowfall/engine';

const SPRITE_SIZE = 64;

export interface RenderOptions {
  /** User opacity, 0.1..1. */
  opacity: number;
  glow: boolean;
  snowColor: string;
}

function makeCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

/** Round flake: solid core with a soft edge. Drawn at 4× the flake radius. */
function makeDotSprite(color: string): HTMLCanvasElement {
  const c = makeCanvas(SPRITE_SIZE);
  const ctx = c.getContext('2d')!;
  const h = SPRITE_SIZE / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, color);
  g.addColorStop(0.42, color);
  g.addColorStop(0.62, withAlpha(color, 0.35));
  g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  return c;
}

/** Very soft halo for near flakes. Drawn at 9× the flake radius. */
function makeGlowSprite(color: string): HTMLCanvasElement {
  const c = makeCanvas(SPRITE_SIZE);
  const ctx = c.getContext('2d')!;
  const h = SPRITE_SIZE / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, withAlpha(color, 0.55));
  g.addColorStop(0.35, withAlpha(color, 0.18));
  g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  return c;
}

/** Six-armed crystal with side branches. Drawn at 4.4× the flake radius. */
function makeCrystalSprite(color: string): HTMLCanvasElement {
  const c = makeCanvas(SPRITE_SIZE);
  const ctx = c.getContext('2d')!;
  const h = SPRITE_SIZE / 2;
  const arm = h * 0.86;
  ctx.translate(h, h);
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.shadowColor = withAlpha(color, 0.6);
  ctx.shadowBlur = 3;
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -arm);
    ctx.stroke();
    ctx.lineWidth = 2.4;
    for (const [at, len] of [
      [0.42, 0.3],
      [0.68, 0.22],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(0, -arm * at);
      ctx.lineTo(-arm * len, -arm * (at + len * 0.9));
      ctx.moveTo(0, -arm * at);
      ctx.lineTo(arm * len, -arm * (at + len * 0.9));
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.beginPath();
  ctx.fillStyle = color;
  ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

/** Accepts #rgb / #rrggbb / #rrggbbaa and returns an rgba() string. */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color.trim());
  if (!m) {
    return color;
  }
  let hex = m[1]!;
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export class SnowRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private pixelRatio = 1;
  private cssWidth = 0;
  private cssHeight = 0;
  private spriteColor = '';
  private dot!: HTMLCanvasElement;
  private glow!: HTMLCanvasElement;
  private crystal!: HTMLCanvasElement;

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

  draw(engine: SnowEngine, options: RenderOptions): void {
    if (options.snowColor !== this.spriteColor) {
      this.spriteColor = options.snowColor;
      this.dot = makeDotSprite(options.snowColor);
      this.glow = makeGlowSprite(options.snowColor);
      this.crystal = makeCrystalSprite(options.snowColor);
    }

    const ctx = this.ctx;
    const pr = this.pixelRatio;
    this.clear();
    ctx.setTransform(pr, 0, 0, pr, 0, 0);

    const opacity = options.opacity;
    for (const f of engine.flakes) {
      const a = f.alpha * f.fade * opacity;
      if (a <= 0.01) {
        continue;
      }
      if (options.glow && f.depth > 0.6) {
        const gs = f.r * 9;
        ctx.globalAlpha = a * 0.35;
        ctx.drawImage(this.glow, f.x - gs / 2, f.y - gs / 2, gs, gs);
      }
      ctx.globalAlpha = a;
      if (f.crystal) {
        const s = f.r * 4.4;
        const cos = Math.cos(f.rotation) * pr;
        const sin = Math.sin(f.rotation) * pr;
        ctx.setTransform(cos, sin, -sin, cos, f.x * pr, f.y * pr);
        ctx.drawImage(this.crystal, -s / 2, -s / 2, s, s);
        ctx.setTransform(pr, 0, 0, pr, 0, 0);
      } else {
        const s = f.r * 4;
        ctx.drawImage(this.dot, f.x - s / 2, f.y - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;

    if (engine.settings.accumulation) {
      this.drawGround(engine, options);
    }
  }

  private drawGround(engine: SnowEngine, options: RenderOptions): void {
    const g = engine.ground;
    if (g.length < 2) {
      return;
    }
    let peak = 0;
    for (const v of g) {
      peak = Math.max(peak, v);
    }
    if (peak < 0.3) {
      return;
    }
    const ctx = this.ctx;
    const h = this.cssHeight;
    const step = GROUND_BUCKET_WIDTH;

    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h - (g[0] ?? 0));
    // Quadratic curves through bucket midpoints give a soft, rounded surface.
    for (let i = 1; i < g.length; i++) {
      const x0 = (i - 1) * step;
      const x1 = i * step;
      const y0 = h - (g[i - 1] ?? 0);
      const y1 = h - (g[i] ?? 0);
      ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    ctx.lineTo((g.length - 1) * step, h - (g[g.length - 1] ?? 0));
    ctx.lineTo((g.length - 1) * step, h);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, h - peak, 0, h);
    grad.addColorStop(0, withAlpha(options.snowColor, 0.95 * options.opacity));
    grad.addColorStop(1, withAlpha(options.snowColor, 0.7 * options.opacity));
    ctx.fillStyle = grad;
    ctx.fill();
  }
}
