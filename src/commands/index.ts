import * as vscode from 'vscode';
import { updateSetting } from '../configuration/config';
import { INTENSITIES, INTENSITY_LABELS, WINTER_THEME_IDS, type Intensity, type WinterThemeId } from '../configuration/schema';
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
      if (!hub.current.enabled) {
        await updateSetting('snowfall.enabled', true);
      }
      await ensureSnowVisible();
      hub.startSnowstorm();
    }),
    [COMMANDS.openSnowWindow]: safe('Open Snow Window', () => panel.show()),
    [COMMANDS.showSnowGlobe]: safe('Show Snow Globe', () => view.reveal(false)),
  };

  return Object.entries(handlers).map(([id, handler]) => vscode.commands.registerCommand(id, handler));
}
