import * as vscode from 'vscode';
import type { Surface } from '../webview/protocol';
import { createNonce } from '../utils/nonce';
import { buildSceneHtml } from './webviewHtml';

export function webviewOptions(extensionUri: vscode.Uri): vscode.WebviewOptions {
  return {
    enableScripts: true,
    localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist'), vscode.Uri.joinPath(extensionUri, 'media')],
  };
}

/** Configures a webview with locked-down options and the snow scene HTML. */
export function setupSceneWebview(webview: vscode.Webview, extensionUri: vscode.Uri, surface: Surface): void {
  webview.options = webviewOptions(extensionUri);
  webview.html = buildSceneHtml({
    cspSource: webview.cspSource,
    nonce: createNonce(),
    scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webview.js')).toString(),
    styleUri: webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'styles', 'snow.css')).toString(),
    surface,
  });
}
