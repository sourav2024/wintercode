import * as vscode from 'vscode';
import { SNOW_WINDOW_VIEW_TYPE } from '../commands/ids';
import type { SnowHub } from './snowHub';
import { setupSceneWebview, webviewOptions } from './webviewSetup';

const TITLE = 'Snow Window';

/**
 * The Snow Window: a full-size scene in an editor tab. Singleton; restored
 * after a window reload through the panel serializer.
 */
export class SnowPanelManager implements vscode.Disposable, vscode.WebviewPanelSerializer {
  private panel: vscode.WebviewPanel | undefined;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly hub: SnowHub,
  ) {
    this.disposables.push(vscode.window.registerWebviewPanelSerializer(SNOW_WINDOW_VIEW_TYPE, this));
  }

  get isOpen(): boolean {
    return this.panel !== undefined;
  }

  show(): void {
    if (this.panel) {
      this.panel.reveal(undefined, true);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      SNOW_WINDOW_VIEW_TYPE,
      TITLE,
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      { ...webviewOptions(this.extensionUri), retainContextWhenHidden: false },
    );
    this.adopt(panel);
  }

  async deserializeWebviewPanel(panel: vscode.WebviewPanel): Promise<void> {
    if (this.panel) {
      // Only one Snow Window at a time.
      panel.dispose();
      return;
    }
    this.adopt(panel);
  }

  close(): void {
    this.panel?.dispose();
  }

  dispose(): void {
    this.panel?.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }

  private adopt(panel: vscode.WebviewPanel): void {
    this.panel = panel;
    panel.title = TITLE;
    panel.iconPath = vscode.Uri.joinPath(this.extensionUri, 'media', 'icons', 'snowflake.svg');
    setupSceneWebview(panel.webview, this.extensionUri, 'panel');
    const connection = this.hub.attach(panel.webview, 'panel', () => panel.visible);
    panel.onDidDispose(() => {
      connection.dispose();
      if (this.panel === panel) {
        this.panel = undefined;
      }
    });
  }
}
