/**
 * Runs inside the VS Code extension host. A tiny sequential runner (no
 * test framework dependency): each case is an async function; any thrown
 * error fails the run.
 */
import { strict as assert } from 'node:assert';
import * as vscode from 'vscode';
import { COMMANDS, SNOW_WINDOW_VIEW_TYPE } from '../../../src/commands/ids';
import { PALETTES } from '../../../src/themes/palettes';

const EXTENSION_ID = 'sourav2024.wintercode';

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function waitFor(check: () => boolean, what: string, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out waiting for ${what}`);
    }
    await wait(50);
  }
}

const config = (): vscode.WorkspaceConfiguration => vscode.workspace.getConfiguration('wintercode');

function snowWindowTabs(): vscode.Tab[] {
  return vscode.window.tabGroups.all
    .flatMap((g) => g.tabs)
    .filter((t) => t.input instanceof vscode.TabInputWebview && t.input.viewType.endsWith(SNOW_WINDOW_VIEW_TYPE));
}

const cases: [string, () => Promise<void>][] = [
  [
    'extension activates',
    async () => {
      const ext = vscode.extensions.getExtension(EXTENSION_ID);
      assert.ok(ext, 'extension is installed');
      await ext.activate();
      assert.ok(ext.isActive);
    },
  ],
  [
    'all contributed commands are registered',
    async () => {
      const all = new Set(await vscode.commands.getCommands(true));
      for (const id of Object.values(COMMANDS)) {
        assert.ok(all.has(id), `${id} is registered`);
      }
    },
  ],
  [
    'disable / enable / toggle update the setting',
    async () => {
      await vscode.commands.executeCommand(COMMANDS.disableSnowfall);
      await waitFor(() => config().get('snowfall.enabled') === false, 'disabled');
      await vscode.commands.executeCommand(COMMANDS.enableSnowfall);
      await waitFor(() => config().get('snowfall.enabled') === true, 'enabled');
      await vscode.commands.executeCommand(COMMANDS.toggleSnowfall);
      await waitFor(() => config().get('snowfall.enabled') === false, 'toggled off');
      await vscode.commands.executeCommand(COMMANDS.toggleSnowfall);
      await waitFor(() => config().get('snowfall.enabled') === true, 'toggled on');
    },
  ],
  [
    'Open Snow Window opens exactly one webview tab',
    async () => {
      await vscode.commands.executeCommand(COMMANDS.openSnowWindow);
      await waitFor(() => snowWindowTabs().length === 1, 'snow window tab');
      await vscode.commands.executeCommand(COMMANDS.openSnowWindow);
      await wait(300);
      assert.equal(snowWindowTabs().length, 1, 'second call reveals instead of duplicating');
    },
  ],
  [
    'Snowstorm Mode runs and re-enables snowfall if needed',
    async () => {
      await config().update('snowfall.enabled', false, vscode.ConfigurationTarget.Global);
      await vscode.commands.executeCommand(COMMANDS.snowstorm);
      await waitFor(() => config().get('snowfall.enabled') === true, 'snowstorm enabled snowfall');
    },
  ],
  [
    'Show Snow Globe resolves the view without errors',
    async () => {
      await vscode.commands.executeCommand(COMMANDS.showSnowGlobe);
      await wait(500);
    },
  ],
  [
    'changing wintercode.theme applies the matching color theme',
    async () => {
      for (const palette of [PALETTES['arctic-aurora'], PALETTES['cozy-winter'], PALETTES['midnight-snow']]) {
        await config().update('theme', palette.id, vscode.ConfigurationTarget.Global);
        await waitFor(
          () => vscode.workspace.getConfiguration('workbench').get('colorTheme') === palette.label,
          `color theme ${palette.label}`,
        );
      }
    },
  ],
  [
    'contributed themes load as dark themes',
    async () => {
      await waitFor(() => vscode.window.activeColorTheme.kind === vscode.ColorThemeKind.Dark, 'dark theme active');
    },
  ],
  [
    'invalid settings do not break commands',
    async () => {
      await config().update('snowfall.intensity', 'hurricane', vscode.ConfigurationTarget.Global);
      await config().update('snowfall.speed', 999, vscode.ConfigurationTarget.Global);
      await vscode.commands.executeCommand(COMMANDS.toggleSnowfall);
      await vscode.commands.executeCommand(COMMANDS.toggleSnowfall);
      await config().update('snowfall.intensity', undefined, vscode.ConfigurationTarget.Global);
      await config().update('snowfall.speed', undefined, vscode.ConfigurationTarget.Global);
    },
  ],
  [
    'closing the Snow Window disposes it cleanly',
    async () => {
      await vscode.window.tabGroups.close(snowWindowTabs());
      await waitFor(() => snowWindowTabs().length === 0, 'snow window closed');
      await vscode.commands.executeCommand(COMMANDS.openSnowWindow);
      await waitFor(() => snowWindowTabs().length === 1, 'snow window reopened');
    },
  ],
];

export async function run(): Promise<void> {
  const failures: string[] = [];
  for (const [name, fn] of cases) {
    try {
      await fn();
      console.log(`  ✔ ${name}`);
    } catch (err) {
      failures.push(name);
      console.error(`  ✖ ${name}\n    ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    }
  }
  console.log(`\n${cases.length - failures.length}/${cases.length} integration tests passed`);
  if (failures.length > 0) {
    throw new Error(`${failures.length} integration test(s) failed: ${failures.join(', ')}`);
  }
}
