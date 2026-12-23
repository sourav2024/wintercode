/**
 * Central state for every snow surface (Snow Globe view and Snow Window).
 * Holds the current config, pushes it to all connected webviews and routes
 * their messages. No per-frame work ever happens here: the extension host
 * only sends messages when something changes.
 */
import * as vscode from 'vscode';
import { readConfig, readReduceMotion, updateSetting } from '../configuration/config';
import { isKiteExperience, type WinterConfig } from '../configuration/schema';
import { PALETTES, paletteForColorTheme } from '../themes/palettes';
import { isFromWebviewMessage, type SceneConfig, type Surface, type ToWebviewMessage } from '../webview/protocol';

interface Client {
  webview: vscode.Webview;
  surface: Surface;
  isVisible: () => boolean;
}

export class SnowHub implements vscode.Disposable {
  private readonly clients = new Set<Client>();
  private config: WinterConfig = readConfig();
  private preview: Partial<WinterConfig> | undefined;
  private windowFocused = vscode.window.state.focused;
  private stormEndsAt = 0;
  private stormTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly changeEmitter = new vscode.EventEmitter<void>();

  /** Fires when the effective config or snowstorm state changes. */
  readonly onDidChange = this.changeEmitter.event;

  constructor(private readonly log: vscode.LogOutputChannel) {}

  get current(): Readonly<WinterConfig> {
    return { ...this.config, ...this.preview };
  }

  get stormActive(): boolean {
    return this.stormEndsAt > Date.now();
  }

  get hasVisibleSurface(): boolean {
    for (const c of this.clients) {
      if (c.isVisible()) {
        return true;
      }
    }
    return false;
  }

  /** Connects a webview. Dispose the result when the webview goes away. */
  attach(webview: vscode.Webview, surface: Surface, isVisible: () => boolean): vscode.Disposable {
    const client: Client = { webview, surface, isVisible };
    this.clients.add(client);
    const sub = webview.onDidReceiveMessage((msg: unknown) => this.onMessage(client, msg));
    return new vscode.Disposable(() => {
      sub.dispose();
      this.clients.delete(client);
    });
  }

  /** Re-reads settings and pushes them to every surface. */
  refresh(): void {
    this.config = readConfig();
    this.broadcast();
    this.changeEmitter.fire();
  }

  /** Tells the scenes whether the VS Code window is in the foreground. */
  setWindowFocused(focused: boolean): void {
    if (focused === this.windowFocused) {
      return;
    }
    this.windowFocused = focused;
    // Only the kite scenes react to window focus; snowfall behaves exactly as in 1.0.
    if (isKiteExperience(this.current.experience)) {
      this.broadcast();
    }
  }

  /** Temporarily overrides config (e.g. while browsing a quick pick). */
  setPreview(patch: Partial<WinterConfig> | undefined): void {
    this.preview = patch;
    this.broadcast();
    this.changeEmitter.fire();
  }

  startSnowstorm(): void {
    const seconds = this.current.snowstormDurationSeconds;
    this.stormEndsAt = Date.now() + seconds * 1000;
    clearTimeout(this.stormTimer);
    this.stormTimer = setTimeout(() => {
      this.stormTimer = undefined;
      this.changeEmitter.fire();
    }, seconds * 1000);
    this.postAll({ type: 'snowstorm', durationSeconds: seconds });
    this.changeEmitter.fire();
  }

  sceneConfig(surface: Surface): SceneConfig {
    const c = this.current;
    const active = paletteForColorTheme(vscode.workspace.getConfiguration('workbench').get('colorTheme'));
    const palette = (active ?? PALETTES[c.theme]).scene;
    return {
      surface,
      enabled: c.enabled,
      intensity: c.intensity,
      flakeSize: c.flakeSize,
      speed: c.speed,
      wind: c.wind,
      opacity: c.opacity,
      quality: c.quality,
      respectReducedMotion: c.respectReducedMotion,
      reduceMotion: readReduceMotion(),
      effects: {
        accumulation: c.effects.accumulation,
        scenery: c.effects.scenery,
        aurora: c.effects.aurora,
        glow: c.effects.glow,
      },
      palette,
      experience: c.experience,
      kites: {
        enabled: c.kites.enabled,
        wind: c.kites.wind,
        density: c.kites.density,
        speed: c.kites.speed,
        interactive: c.kites.interactive,
        lohriEffects: c.lohri.effects,
      },
      windowFocused: this.windowFocused,
    };
  }

  dispose(): void {
    clearTimeout(this.stormTimer);
    this.clients.clear();
    this.changeEmitter.dispose();
  }

  private broadcast(): void {
    for (const client of this.clients) {
      this.post(client, { type: 'config', config: this.sceneConfig(client.surface) });
    }
  }

  private postAll(message: ToWebviewMessage): void {
    for (const client of this.clients) {
      this.post(client, message);
    }
  }

  private post(client: Client, message: ToWebviewMessage): void {
    // postMessage rejects if the webview was disposed in the meantime; that is expected.
    client.webview.postMessage(message).then(undefined, () => undefined);
  }

  private onMessage(client: Client, msg: unknown): void {
    if (!isFromWebviewMessage(msg)) {
      this.log.warn('Ignoring unexpected webview message', msg);
      return;
    }
    switch (msg.type) {
      case 'ready': {
        this.post(client, { type: 'config', config: this.sceneConfig(client.surface) });
        const remaining = (this.stormEndsAt - Date.now()) / 1000;
        if (remaining > 1) {
          this.post(client, { type: 'snowstorm', durationSeconds: remaining });
        }
        break;
      }
      case 'enableSnowfall':
        updateSetting('snowfall.enabled', true).then(undefined, (err: unknown) =>
          this.log.error('Could not enable snowfall', err),
        );
        break;
      case 'enableKites':
        updateSetting('kites.enabled', true).then(undefined, (err: unknown) =>
          this.log.error('Could not enable kites', err),
        );
        break;
      case 'qualityDowngraded':
        this.log.info(
          `Auto quality switched a ${client.surface} to Low (average frame cost ${msg.averageFrameMs} ms).`,
        );
        break;
    }
  }
}
