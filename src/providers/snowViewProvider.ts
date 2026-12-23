import * as vscode from 'vscode';
import { SNOW_VIEW_ID } from '../commands/ids';
import { isKiteExperience } from '../configuration/schema';
import type { SnowHub } from './snowHub';
import { setupSceneWebview } from './webviewSetup';

export { SNOW_VIEW_ID };

/**
 * The Snow Globe: a webview view under the Explorer. Not retained when
 * hidden, so a collapsed or off-screen globe has no running page at all.
 */
export class SnowViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private connection: vscode.Disposable | undefined;
  private readonly titleSync: vscode.Disposable;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly hub: SnowHub,
  ) {
    this.titleSync = hub.onDidChange(() => this.syncTitle());
  }

  /** The view is the "Snow Globe" for snowfall and the "Kite Sky" for the kite experiences. */
  private syncTitle(): void {
    if (this.view) {
      this.view.title = isKiteExperience(this.hub.current.experience) ? 'Kite Sky' : 'Snow Globe';
    }
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.connection?.dispose();
    this.view = view;
    this.syncTitle();
    setupSceneWebview(view.webview, this.extensionUri, 'view');
    this.connection = this.hub.attach(view.webview, 'view', () => view.visible);
    view.onDidDispose(() => {
      this.connection?.dispose();
      this.connection = undefined;
      if (this.view === view) {
        this.view = undefined;
      }
    });
  }

  /** Shows the globe. With preserveFocus the editor keeps keyboard focus. */
  async reveal(preserveFocus: boolean): Promise<void> {
    if (this.view) {
      this.view.show(preserveFocus);
      return;
    }
    // Not resolved yet: the generated focus command opens and resolves it.
    const hadEditorFocus = vscode.window.activeTextEditor !== undefined;
    await vscode.commands.executeCommand(`${SNOW_VIEW_ID}.focus`);
    if (preserveFocus && hadEditorFocus) {
      await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
    }
  }

  dispose(): void {
    this.titleSync.dispose();
    this.connection?.dispose();
  }
}
