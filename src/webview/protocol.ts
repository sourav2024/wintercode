/**
 * Messages exchanged between the extension host and the snow webviews.
 * Pure types + guards; shared by both sides.
 */
import type { EffectsConfig, Intensity, Quality } from '../configuration/schema';

export interface ScenePalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  stars: string;
  moon: string;
  mountainFar: string;
  mountainNear: string;
  mountainSnow: string;
  aurora: readonly [string, string, string];
  snow: string;
  /** Show the little cabin with a lit window (Cozy Winter). */
  cabin: boolean;
  cabinLight: string;
}

export type ReduceMotion = 'on' | 'off' | 'auto';
export type Surface = 'view' | 'panel';

/** Everything a snow webview needs to render. Sent whole on every change. */
export interface SceneConfig {
  surface: Surface;
  enabled: boolean;
  intensity: Intensity;
  flakeSize: number;
  speed: number;
  wind: number;
  opacity: number;
  quality: Quality;
  respectReducedMotion: boolean;
  /** The workbench `workbench.reduceMotion` setting. */
  reduceMotion: ReduceMotion;
  effects: Omit<EffectsConfig, 'statusBar'>;
  palette: ScenePalette;
}

export type ToWebviewMessage =
  | { type: 'config'; config: SceneConfig }
  | { type: 'snowstorm'; durationSeconds: number };

export type FromWebviewMessage =
  | { type: 'ready' }
  | { type: 'enableSnowfall' }
  | { type: 'qualityDowngraded'; averageFrameMs: number };

export function isFromWebviewMessage(value: unknown): value is FromWebviewMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const type = (value as { type?: unknown }).type;
  if (type === 'ready' || type === 'enableSnowfall') {
    return true;
  }
  return type === 'qualityDowngraded' && typeof (value as { averageFrameMs?: unknown }).averageFrameMs === 'number';
}

export function isToWebviewMessage(value: unknown): value is ToWebviewMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const msg = value as { type?: unknown; config?: unknown; durationSeconds?: unknown };
  if (msg.type === 'config') {
    return typeof msg.config === 'object' && msg.config !== null;
  }
  return msg.type === 'snowstorm' && typeof msg.durationSeconds === 'number';
}
