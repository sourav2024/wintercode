import * as vscode from 'vscode';
import { registerCommands } from './commands';
import { CONTEXT_KITES_ENABLED, CONTEXT_KITE_EXPERIENCE, CONTEXT_SNOWFALL_ENABLED } from './commands/ids';
import { affectsWinterCode, readConfig } from './configuration/config';
import { CONFIG_SECTION, isKiteExperience } from './configuration/schema';
import { SnowHub } from './providers/snowHub';
import { SnowPanelManager } from './providers/snowPanel';
import { SnowStatusBar } from './providers/statusBar';
import { SNOW_VIEW_ID, SnowViewProvider } from './providers/snowViewProvider';
import { applyWinterTheme } from './themes/applyTheme';

const WELCOMED_KEY = 'wintercode.welcomed';

export function activate(context: vscode.ExtensionContext): void {
  const log = vscode.window.createOutputChannel('WinterCode', { log: true });
  const hub = new SnowHub(log);
  const view = new SnowViewProvider(context.extensionUri, hub);
  const panel = new SnowPanelManager(context.extensionUri, hub);
  const statusBar = new SnowStatusBar(hub);

  const syncContext = (): void => {
    const c = hub.current;
    void vscode.commands.executeCommand('setContext', CONTEXT_SNOWFALL_ENABLED, c.enabled);
    void vscode.commands.executeCommand('setContext', CONTEXT_KITE_EXPERIENCE, isKiteExperience(c.experience));
    void vscode.commands.executeCommand('setContext', CONTEXT_KITES_ENABLED, c.kites.enabled);
  };
  syncContext();

  context.subscriptions.push(
    log,
    hub,
    view,
    panel,
    statusBar,
    vscode.window.registerWebviewViewProvider(SNOW_VIEW_ID, view),
    ...registerCommands({ extensionId: context.extension.id, hub, view, panel, log }),
    hub.onDidChange(syncContext),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (affectsWinterCode(e) || e.affectsConfiguration('workbench.reduceMotion') || e.affectsConfiguration('workbench.colorTheme')) {
        hub.refresh();
      }
      // Changing the preferred theme in Settings applies it, just like the command.
      if (e.affectsConfiguration(`${CONFIG_SECTION}.theme`)) {
        applyWinterTheme(readConfig().theme).then(undefined, (err: unknown) => log.error('Applying theme failed', err));
      }
    }),
    vscode.window.onDidChangeActiveColorTheme(() => hub.refresh()),
    vscode.window.onDidChangeWindowState((state) => hub.setWindowFocused(state.focused)),
  );

  // First run: a quiet, self-dismissing hint instead of a notification popup.
  if (!context.globalState.get<boolean>(WELCOMED_KEY)) {
    void context.globalState.update(WELCOMED_KEY, true);
    context.subscriptions.push(
      vscode.window.setStatusBarMessage('❄ WinterCode is ready. Try "WinterCode: Change Winter Theme".', 10_000),
    );
  }

  log.info('WinterCode activated.');
}

export function deactivate(): void {
  // Everything is released through context.subscriptions.
}
