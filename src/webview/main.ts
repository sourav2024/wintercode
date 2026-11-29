/**
 * Webview entry point: owns the animation loop and reacts to config,
 * visibility, reduced-motion and resize changes.
 *
 * The loop only runs while snow is enabled, the document is visible and
 * motion is allowed. In every other state no requestAnimationFrame callback
 * is pending, so an idle snow view costs no CPU at all.
 */
import { SnowEngine, type EngineOptions } from '../snowfall/engine';
import { QUALITY_PRESETS, resolveQuality, type QualityPreset } from '../snowfall/presets';
import { isToWebviewMessage, type FromWebviewMessage, type SceneConfig, type ScenePalette } from './protocol';
import { SnowRenderer } from './renderer';

interface VsCodeApi {
  postMessage(message: FromWebviewMessage): void;
}
declare function acquireVsCodeApi(): VsCodeApi;

/** Average per-frame work (ms) above which `auto` quality drops to `low`. */
const AUTO_DOWNGRADE_FRAME_MS = 7;
const AUTO_SAMPLE_FRAMES = 150;
/** Light-theme snow colour when the scenery background is turned off. */
const LIGHT_SURFACE_SNOW = '#7f9bb8';

const vscode = acquireVsCodeApi();

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`WinterCode webview is missing #${id}`);
  }
  return el as T;
}

const scene = byId<HTMLDivElement>('scene');
const canvas = byId<HTMLCanvasElement>('snow');
const overlay = byId<HTMLDivElement>('overlay');
const enableButton = byId<HTMLButtonElement>('enable');
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

let renderer: SnowRenderer;
try {
  renderer = new SnowRenderer(canvas);
} catch (err) {
  overlay.hidden = false;
  overlay.querySelector('p')!.textContent = String(err instanceof Error ? err.message : err);
  enableButton.hidden = true;
  throw err;
}

let config: SceneConfig | undefined;
let engine: SnowEngine | undefined;
let quality: QualityPreset = QUALITY_PRESETS.balanced;
let autoDowngraded = false;

let running = false;
let rafId = 0;
let lastFrame = 0;
let lastStep = 0;
let frameCostEma = 0;
let sampledFrames = 0;

function motionReduced(c: SceneConfig): boolean {
  if (!c.respectReducedMotion) {
    return false;
  }
  if (c.reduceMotion === 'on') {
    return true;
  }
  if (c.reduceMotion === 'off') {
    return false;
  }
  return reducedMotionQuery.matches;
}

function snowColor(c: SceneConfig): string {
  if (!c.effects.scenery && document.body.classList.contains('vscode-light')) {
    return LIGHT_SURFACE_SNOW;
  }
  return c.palette.snow;
}

function applyPalette(p: ScenePalette): void {
  const vars: Record<string, string> = {
    '--sky-top': p.skyTop,
    '--sky-mid': p.skyMid,
    '--sky-bottom': p.skyBottom,
    '--stars': p.stars,
    '--moon': p.moon,
    '--mountain-far': p.mountainFar,
    '--mountain-near': p.mountainNear,
    '--mountain-snow': p.mountainSnow,
    '--aurora-1': p.aurora[0],
    '--aurora-2': p.aurora[1],
    '--aurora-3': p.aurora[2],
    '--cabin-light': p.cabinLight,
  };
  for (const [name, value] of Object.entries(vars)) {
    scene.style.setProperty(name, value);
  }
  scene.classList.toggle('has-cabin', p.cabin);
}

function engineOptions(c: SceneConfig): EngineOptions {
  return {
    intensity: c.intensity,
    flakeSize: c.flakeSize,
    speed: c.speed,
    wind: c.wind,
    maxFlakes: quality.maxFlakes,
    crystals: quality.crystals,
    accumulation: c.effects.accumulation,
  };
}

function applyConfig(c: SceneConfig): void {
  config = c;
  quality = QUALITY_PRESETS[resolveQuality(c.quality, autoDowngraded)];
  if (c.quality !== 'auto') {
    autoDowngraded = false;
  }

  applyPalette(c.palette);
  scene.classList.toggle('surface-panel', c.surface === 'panel');
  scene.classList.toggle('no-scenery', !c.effects.scenery);
  scene.classList.toggle('no-aurora', !c.effects.aurora);
  scene.classList.toggle('static-aurora', !quality.animatedAurora);

  if (engine) {
    engine.configure(engineOptions(c));
  } else {
    engine = new SnowEngine(engineOptions(c));
  }
  measure();
  updateRunState();
}

function renderOptions(c: SceneConfig): { opacity: number; glow: boolean; snowColor: string } {
  return { opacity: c.opacity, glow: c.effects.glow && quality.glow, snowColor: snowColor(c) };
}

function measure(): void {
  const rect = scene.getBoundingClientRect();
  const changed = renderer.resize(rect.width, rect.height, quality.maxPixelRatio);
  engine?.resize(rect.width, rect.height);
  if (changed && !running) {
    renderStill();
  }
}

/** Draws a single frame for the paused / reduced-motion states. */
function renderStill(): void {
  if (!config || !engine) {
    return;
  }
  if (config.enabled && motionReduced(config)) {
    engine.fill();
    renderer.draw(engine, renderOptions(config));
  } else {
    renderer.clear();
  }
}

function updateRunState(): void {
  if (!config || !engine) {
    return;
  }
  const reduced = motionReduced(config);
  const shouldAnimate = config.enabled && !reduced && !document.hidden && engine.width > 0;

  overlay.hidden = config.enabled;
  scene.classList.toggle('animating', shouldAnimate);
  scene.classList.toggle('disabled', !config.enabled);

  if (shouldAnimate) {
    start();
  } else {
    stop();
    renderStill();
  }
}

function start(): void {
  if (running) {
    return;
  }
  running = true;
  lastStep = performance.now();
  lastFrame = 0;
  rafId = requestAnimationFrame(frame);
}

function stop(): void {
  running = false;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  scene.classList.remove('storm');
}

function frame(now: number): void {
  if (!running || !engine || !config) {
    return;
  }
  rafId = requestAnimationFrame(frame);

  // Frame-rate cap: skip display frames until the quality interval elapses.
  const interval = 1000 / quality.fps;
  if (now - lastFrame < interval - 1.5) {
    return;
  }
  lastFrame = now;

  const t0 = performance.now();
  engine.step((now - lastStep) / 1000);
  lastStep = now;
  renderer.draw(engine, renderOptions(config));
  scene.classList.toggle('storm', engine.stormStrength > 0.05);
  sampleCost(performance.now() - t0);
}

function sampleCost(ms: number): void {
  if (!config || config.quality !== 'auto' || autoDowngraded) {
    return;
  }
  sampledFrames++;
  frameCostEma = sampledFrames === 1 ? ms : frameCostEma * 0.95 + ms * 0.05;
  if (sampledFrames > AUTO_SAMPLE_FRAMES && frameCostEma > AUTO_DOWNGRADE_FRAME_MS) {
    autoDowngraded = true;
    vscode.postMessage({ type: 'qualityDowngraded', averageFrameMs: Math.round(frameCostEma * 10) / 10 });
    applyConfig(config);
  }
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  const msg = event.data;
  if (!isToWebviewMessage(msg)) {
    return;
  }
  if (msg.type === 'config') {
    applyConfig(msg.config);
  } else if (msg.type === 'snowstorm' && engine && config?.enabled) {
    engine.startSnowstorm(msg.durationSeconds);
  }
});

document.addEventListener('visibilitychange', updateRunState);
reducedMotionQuery.addEventListener('change', updateRunState);
new ResizeObserver(() => {
  measure();
  updateRunState(); // a scene that grows from 0×0 can start animating
}).observe(scene);
enableButton.addEventListener('click', () => vscode.postMessage({ type: 'enableSnowfall' }));

vscode.postMessage({ type: 'ready' });
