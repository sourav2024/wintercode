/**
 * Webview entry point: owns the animation loop and reacts to config,
 * visibility, reduced-motion and resize changes.
 *
 * One canvas shows either the snow scene or a kite scene (Patangbazi, Lohri),
 * chosen by `config.experience`. The snow path is unchanged from 1.0.
 *
 * The loop only runs while the scene is enabled, the document is visible and
 * motion is allowed. In every other state no requestAnimationFrame callback
 * is pending, so an idle snow view costs no CPU at all.
 */
import { isKiteExperience } from '../configuration/schema';
import { KiteEngine, type KiteEngineOptions } from '../kites/engine';
import { KITE_QUALITY_PRESETS, type KiteQualityPreset } from '../kites/presets';
import { SnowEngine, type EngineOptions } from '../snowfall/engine';
import { QUALITY_PRESETS, resolveQuality, type QualityPreset } from '../snowfall/presets';
import { isToWebviewMessage, type FromWebviewMessage, type SceneConfig, type ScenePalette } from './protocol';
import { KiteRenderer, type KiteRenderOptions } from './kiteRenderer';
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
const overlayGlyph = overlay.querySelector<HTMLElement>('.glyph');
const overlayText = overlay.querySelector<HTMLElement>('p');
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

let renderer: SnowRenderer;
let kiteRenderer: KiteRenderer;
try {
  renderer = new SnowRenderer(canvas);
  kiteRenderer = new KiteRenderer(canvas);
} catch (err) {
  overlay.hidden = false;
  overlay.querySelector('p')!.textContent = String(err instanceof Error ? err.message : err);
  enableButton.hidden = true;
  throw err;
}

let config: SceneConfig | undefined;
let engine: SnowEngine | undefined;
let kiteEngine: KiteEngine | undefined;
let quality: QualityPreset = QUALITY_PRESETS.balanced;
let kiteQuality: KiteQualityPreset = KITE_QUALITY_PRESETS.balanced;
let autoDowngraded = false;

let running = false;
let rafId = 0;
let lastFrame = 0;
let lastStep = 0;
let frameCostEma = 0;
let sampledFrames = 0;

/** True when the active experience flies kites instead of snow. */
function kiteMode(c: SceneConfig): boolean {
  return isKiteExperience(c.experience);
}

/** Whether the active experience's animation is switched on. */
function sceneEnabled(c: SceneConfig): boolean {
  return kiteMode(c) ? c.kites.enabled : c.enabled;
}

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

function kiteEngineOptions(c: SceneConfig): KiteEngineOptions {
  return {
    wind: c.kites.wind,
    density: c.kites.density,
    speed: c.kites.speed,
    maxKites: kiteQuality.maxKites,
    maxParticles: kiteQuality.maxParticles,
    lohri: c.experience === 'lohri',
    festive: c.experience === 'lohri' && c.kites.lohriEffects,
  };
}

function kiteRenderOptions(c: SceneConfig): KiteRenderOptions {
  const lohri = c.experience === 'lohri';
  let stringColor = lohri ? '#ffe9c4' : '#f4f8ff';
  if (!c.effects.scenery) {
    stringColor = document.body.classList.contains('vscode-light') ? '#4a5568' : '#cfd8e6';
  }
  return { warm: lohri, strings: true, glow: c.effects.glow && quality.glow, stringColor };
}

function applyConfig(c: SceneConfig): void {
  const previous = config;
  config = c;
  const tier = resolveQuality(c.quality, autoDowngraded);
  quality = QUALITY_PRESETS[tier];
  kiteQuality = KITE_QUALITY_PRESETS[tier];
  if (c.quality !== 'auto') {
    autoDowngraded = false;
  }
  if (previous && previous.experience !== c.experience) {
    // Frame-cost samples from one scene say nothing about the other.
    sampledFrames = 0;
    frameCostEma = 0;
  }
  const kites = kiteMode(c);
  scene.classList.toggle('exp-snowfall', !kites);
  scene.classList.toggle('exp-kites', kites);
  scene.classList.toggle('exp-lohri', c.experience === 'lohri');
  scene.classList.toggle('interactive', kites && c.kites.enabled && c.kites.interactive);
  scene.setAttribute(
    'aria-label',
    kites ? 'Animated winter sky with paper kites flying over rooftops' : 'Animated winter scene with falling snow',
  );
  if (overlayGlyph && overlayText) {
    overlayGlyph.textContent = kites ? '🪁' : '❄';
    overlayText.textContent = kites ? 'The kites are resting.' : 'Snowfall is paused.';
    enableButton.textContent = kites ? 'Fly the kites' : 'Let it snow';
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
  if (kites) {
    if (kiteEngine) {
      kiteEngine.configure(kiteEngineOptions(c));
    } else {
      kiteEngine = new KiteEngine(kiteEngineOptions(c));
    }
  } else if (kiteEngine) {
    // Back to snowfall: drop the kite simulation entirely.
    kiteEngine = undefined;
  }
  measure();
  updateRunState();
}

function renderOptions(c: SceneConfig): { opacity: number; glow: boolean; snowColor: string } {
  return { opacity: c.opacity, glow: c.effects.glow && quality.glow, snowColor: snowColor(c) };
}

function measure(): void {
  const rect = scene.getBoundingClientRect();
  // Both renderers share the canvas; keep their idea of its size in step.
  const snowChanged = renderer.resize(rect.width, rect.height, quality.maxPixelRatio);
  const kiteChanged = kiteRenderer.resize(rect.width, rect.height, quality.maxPixelRatio);
  const changed = snowChanged || kiteChanged;
  engine?.resize(rect.width, rect.height);
  kiteEngine?.resize(rect.width, rect.height);
  if (changed && !running) {
    renderStill();
  }
}

/** Draws a single frame for the paused / reduced-motion states. */
function renderStill(): void {
  if (!config || !engine) {
    return;
  }
  if (kiteMode(config)) {
    if (config.kites.enabled && kiteEngine && motionReduced(config)) {
      kiteEngine.fill();
      kiteRenderer.draw(kiteEngine, kiteRenderOptions(config));
    } else {
      kiteRenderer.clear();
    }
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
  const enabled = sceneEnabled(config);
  const shouldAnimate = enabled && !reduced && !document.hidden && engine.width > 0;

  overlay.hidden = enabled;
  scene.classList.toggle('animating', shouldAnimate);
  scene.classList.toggle('disabled', !enabled);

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

  const kites = kiteMode(config) ? kiteEngine : undefined;

  // Frame-rate cap: skip display frames until the quality interval elapses.
  // Kite scenes slow right down while the VS Code window is in the background.
  const fps = kites && !config.windowFocused ? Math.min(quality.fps, kiteQuality.backgroundFps) : quality.fps;
  const interval = 1000 / fps;
  if (now - lastFrame < interval - 1.5) {
    return;
  }
  lastFrame = now;

  const t0 = performance.now();
  if (kites) {
    kites.step((now - lastStep) / 1000);
    lastStep = now;
    kiteRenderer.draw(kites, kiteRenderOptions(config));
    sampleCost(performance.now() - t0);
    return;
  }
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
  } else if (msg.type === 'snowstorm' && engine && config?.enabled && !kiteMode(config)) {
    engine.startSnowstorm(msg.durationSeconds);
  }
});

document.addEventListener('visibilitychange', updateRunState);
reducedMotionQuery.addEventListener('change', updateRunState);
new ResizeObserver(() => {
  measure();
  updateRunState(); // a scene that grows from 0×0 can start animating
}).observe(scene);
enableButton.addEventListener('click', () =>
  vscode.postMessage({ type: config && kiteMode(config) ? 'enableKites' : 'enableSnowfall' }),
);

/** Scene-relative pointer position, or undefined when the easter egg is off. */
function kiteAt(event: PointerEvent): { id: number } | undefined {
  if (!config || !kiteEngine || !running || !kiteMode(config) || !config.kites.interactive) {
    return undefined;
  }
  const rect = canvas.getBoundingClientRect();
  return kiteEngine.hitTest(event.clientX - rect.left, event.clientY - rect.top);
}

// The canvas only receives pointer events while `.interactive` is set (see
// snow.css), and only inside this webview: editor input is never touched.
canvas.addEventListener('pointerdown', (event) => {
  const kite = kiteAt(event);
  if (kite) {
    kiteEngine?.celebrate(kite.id);
  }
});
canvas.addEventListener('pointermove', (event) => {
  canvas.classList.toggle('over-kite', kiteAt(event) !== undefined);
});
canvas.addEventListener('pointerleave', () => canvas.classList.remove('over-kite'));

vscode.postMessage({ type: 'ready' });
