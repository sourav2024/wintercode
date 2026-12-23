import * as vscode from 'vscode';
import { updateSetting } from '../configuration/config';
import {
  EXPERIENCES,
  EXPERIENCE_LABELS,
  INTENSITIES,
  INTENSITY_LABELS,
  KITE_WINDS,
  KITE_WIND_LABELS,
  WINTER_THEME_IDS,
  isKiteExperience,
  type Experience,
  type Intensity,
  type KiteWind,
  type SettingKey,
  type WinterConfig,
  type WinterThemeId,
} from '../configuration/schema';
import type { SnowHub } from '../providers/snowHub';
import type { SnowPanelManager } from '../providers/snowPanel';
import type { SnowViewProvider } from '../providers/snowViewProvider';
import { applyWinterTheme, setColorTheme, snapshotColorTheme } from '../themes/applyTheme';
import { PALETTES } from '../themes/palettes';
import { COMMANDS } from './ids';

export interface CommandDeps {
  extensionId: string;
  hub: SnowHub;
  view: SnowViewProvider;
  panel: SnowPanelManager;
  log: vscode.LogOutputChannel;
}

const PREVIEW_DEBOUNCE_MS = 140;

export function registerCommands(deps: CommandDeps): vscode.Disposable[] {
  const { hub, view, panel, log, extensionId } = deps;

  /** Wraps a handler so failures are logged and reported once, never thrown into the void. */
  const safe =
    (name: string, fn: () => Promise<void> | void) =>
    async (): Promise<void> => {
      try {
        await fn();
      } catch (err) {
        log.error(`${name} failed`, err);
        void vscode.window.showErrorMessage(`WinterCode: ${name} failed. See the "WinterCode" output for details.`);
      }
    };

  const ensureSnowVisible = async (): Promise<void> => {
    if (!hub.hasVisibleSurface) {
      await view.reveal(true);
    }
  };

  const enable = async (): Promise<void> => {
    await updateSetting('snowfall.enabled', true);
    await ensureSnowVisible();
  };

  const disable = async (): Promise<void> => {
    await updateSetting('snowfall.enabled', false);
  };

  const changeIntensity = async (): Promise<void> => {
    const current = hub.current.intensity;
    type Item = vscode.QuickPickItem & { id: Intensity };
    const items: Item[] = INTENSITIES.map((id) => ({
      id,
      label: INTENSITY_LABELS[id].label,
      detail: INTENSITY_LABELS[id].detail,
      description: id === current ? 'current' : undefined,
    }));
    const pick = vscode.window.createQuickPick<Item>();
    pick.title = 'WinterCode: Snowfall Intensity';
    pick.placeholder = 'Browse to preview, Enter to apply, Esc to cancel';
    pick.items = items;
    pick.activeItems = items.filter((i) => i.id === current);

    let accepted = false;
    pick.onDidChangeActive(([item]) => {
      if (item && hub.current.enabled) {
        hub.setPreview({ intensity: item.id });
      }
    });
    pick.onDidAccept(() => {
      const [item] = pick.selectedItems;
      accepted = true;
      pick.hide();
      if (item) {
        void updateSetting('snowfall.intensity', item.id)
          .then(() => hub.setPreview(undefined))
          .then(() => (hub.current.enabled ? ensureSnowVisible() : undefined))
          .then(undefined, (err: unknown) => log.error('Saving intensity failed', err));
      }
    });
    pick.onDidHide(() => {
      if (!accepted) {
        hub.setPreview(undefined);
      }
      pick.dispose();
    });
    pick.show();
  };

  /**
   * A quick pick that previews each option live in the open scenes, saves the
   * choice on Enter and restores the previous state on Esc.
   */
  const pickWithPreview = <T extends string>(o: {
    title: string;
    values: readonly T[];
    labels: Record<T, { label: string; detail: string }>;
    current: T;
    setting: SettingKey;
    preview: (value: T) => Partial<WinterConfig>;
  }): void => {
    type Item = vscode.QuickPickItem & { id: T };
    const items: Item[] = o.values.map((id) => ({
      id,
      label: o.labels[id].label,
      detail: o.labels[id].detail,
      description: id === o.current ? 'current' : undefined,
    }));
    const pick = vscode.window.createQuickPick<Item>();
    pick.title = o.title;
    pick.placeholder = 'Browse to preview, Enter to apply, Esc to cancel';
    pick.items = items;
    pick.activeItems = items.filter((i) => i.id === o.current);

    let accepted = false;
    pick.onDidChangeActive(([item]) => {
      if (item) {
        hub.setPreview(o.preview(item.id));
      }
    });
    pick.onDidAccept(() => {
      const [item] = pick.selectedItems;
      accepted = true;
      pick.hide();
      if (item) {
        void updateSetting(o.setting, item.id)
          .then(() => hub.setPreview(undefined))
          .then(() => ensureSnowVisible())
          .then(undefined, (err: unknown) => log.error(`Saving ${o.setting} failed`, err));
      }
    });
    pick.onDidHide(() => {
      if (!accepted) {
        hub.setPreview(undefined);
      }
      pick.dispose();
    });
    pick.show();
  };

  const changeExperience = async (): Promise<void> => {
    pickWithPreview<Experience>({
      title: 'WinterCode: Seasonal Experience',
      values: EXPERIENCES,
      labels: EXPERIENCE_LABELS,
      current: hub.current.experience,
      setting: 'experience',
      preview: (experience) => ({ experience }),
    });
  };

  const changeKiteWind = async (): Promise<void> => {
    pickWithPreview<KiteWind>({
      title: 'WinterCode: Kite Wind',
      values: KITE_WINDS,
      labels: KITE_WIND_LABELS,
      current: hub.current.kites.wind,
      setting: 'kites.wind',
      preview: (wind) => ({ kites: { ...hub.current.kites, wind } }),
    });
  };

  const toggleKites = async (): Promise<void> => {
    const c = hub.current;
    if (!isKiteExperience(c.experience)) {
      // Asking for kites from the snow scene switches to Patangbazi.
      await updateSetting('experience', 'patangbazi');
      if (!c.kites.enabled) {
        await updateSetting('kites.enabled', true);
      }
      await ensureSnowVisible();
      return;
    }
    await updateSetting('kites.enabled', !c.kites.enabled);
    if (!c.kites.enabled) {
      await ensureSnowVisible();
    }
  };

  const changeTheme = async (): Promise<void> => {
    const restore = snapshotColorTheme();
    type Item = vscode.QuickPickItem & { id: WinterThemeId };
    const preferred = hub.current.theme;
    const items: Item[] = WINTER_THEME_IDS.map((id) => ({
      id,
      label: PALETTES[id].label.replace(/^WinterCode /, ''),
      detail: PALETTES[id].description,
      description: id === preferred ? 'current' : undefined,
    }));
    const pick = vscode.window.createQuickPick<Item>();
    pick.title = 'WinterCode: Winter Theme';
    pick.placeholder = 'Browse to preview, Enter to apply, Esc to cancel';
    pick.items = items;
    pick.activeItems = items.filter((i) => i.id === preferred);

    let accepted = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    pick.onDidChangeActive(([item]) => {
      clearTimeout(timer);
      if (!item) {
        return;
      }
      timer = setTimeout(() => {
        setColorTheme(PALETTES[item.id].label).then(undefined, (err: unknown) => log.error('Theme preview failed', err));
      }, PREVIEW_DEBOUNCE_MS);
    });
    pick.onDidAccept(() => {
      const [item] = pick.selectedItems;
      accepted = true;
      clearTimeout(timer);
      pick.hide();
      if (item) {
        void Promise.all([updateSetting('theme', item.id), applyWinterTheme(item.id)]).then(undefined, (err: unknown) =>
          log.error('Applying theme failed', err),
        );
      }
    });
    pick.onDidHide(() => {
      clearTimeout(timer);
      if (!accepted) {
        restore().then(undefined, (err: unknown) => log.error('Restoring theme failed', err));
      }
      pick.dispose();
    });
    pick.show();
  };

  const handlers: Record<(typeof COMMANDS)[keyof typeof COMMANDS], () => Promise<void>> = {
    [COMMANDS.enableSnowfall]: safe('Enable Snowfall', enable),
    [COMMANDS.disableSnowfall]: safe('Disable Snowfall', disable),
    [COMMANDS.toggleSnowfall]: safe('Toggle Snowfall', () => (hub.current.enabled ? disable() : enable())),
    [COMMANDS.changeIntensity]: safe('Change Snowfall Intensity', changeIntensity),
    [COMMANDS.changeTheme]: safe('Change Winter Theme', changeTheme),
    [COMMANDS.openSettings]: safe('Open Settings', async () => {
      await vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${extensionId}`);
    }),
    [COMMANDS.snowstorm]: safe('Snowstorm Mode', async () => {
      if (isKiteExperience(hub.current.experience)) {
        // Never switch the user's experience behind their back: just say where the storm lives.
        void vscode.window.showInformationMessage(
          'WinterCode: Snowstorm Mode belongs to Midnight Snow. Use "WinterCode: Change Seasonal Experience" to switch back to snowfall.',
        );
        return;
      }
      if (!hub.current.enabled) {
        await updateSetting('snowfall.enabled', true);
      }
      await ensureSnowVisible();
      hub.startSnowstorm();
    }),
    [COMMANDS.openSnowWindow]: safe('Open Snow Window', () => panel.show()),
    [COMMANDS.showSnowGlobe]: safe('Show Snow Globe', () => view.reveal(false)),
    [COMMANDS.changeExperience]: safe('Change Seasonal Experience', changeExperience),
    [COMMANDS.toggleKites]: safe('Toggle Kites', toggleKites),
    [COMMANDS.changeKiteWind]: safe('Change Kite Wind', changeKiteWind),
  };

  return Object.entries(handlers).map(([id, handler]) => vscode.commands.registerCommand(id, handler));
}
