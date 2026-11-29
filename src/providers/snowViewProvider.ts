import * as vscode from 'vscode';
import { SNOW_VIEW_ID } from '../commands/ids';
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

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly hub: SnowHub,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.connection?.dispose();
    this.view = view;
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
    this.connection?.dispose();
  }
}
