import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { buildContentSecurityPolicy, buildSceneHtml, escapeHtml } from '../../src/providers/webviewHtml';
import { isFromWebviewMessage, isToWebviewMessage } from '../../src/webview/protocol';
import { withAlpha } from '../../src/webview/renderer';

describe('webview HTML', () => {
  const html = buildSceneHtml({
    cspSource: 'https://webview.test',
    nonce: 'abc123',
    scriptUri: 'https://webview.test/dist/webview.js',
    styleUri: 'https://webview.test/media/styles/snow.css',
    surface: 'view',
  });

  it('locks scripts to the nonce and forbids everything else by default', () => {
    const csp = buildContentSecurityPolicy('https://webview.test', 'abc123');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'nonce-abc123'/);
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    assert.ok(html.includes(`content="${csp.replace(/'/g, '&#39;')}"`));
  });

  it('has exactly one script, carrying the nonce, and no inline styles', () => {
    const scripts = html.match(/<script\b[^>]*>/g) ?? [];
    assert.equal(scripts.length, 1);
    assert.match(scripts[0]!, /nonce="abc123"/);
    assert.match(scripts[0]!, /src="https:\/\/webview\.test\/dist\/webview\.js"/);
    assert.doesNotMatch(html, /<style\b|\sstyle="/);
  });

  it('contains the elements the renderer looks up', () => {
    for (const id of ['scene', 'snow', 'overlay', 'enable']) {
      assert.match(html, new RegExp(`id="${id}"`));
    }
  });

  it('contains the kite scenery layers, hidden by CSS unless a kite experience is active', () => {
    for (const cls of ['day-sky', 'sun', 'haze', 'rooftops']) {
      assert.match(html, new RegExp(`class="${cls}"`));
    }
    const css = readFileSync(join(__dirname, '..', '..', '..', 'media', 'styles', 'snow.css'), 'utf8');
    assert.match(css, /\.scene:not\(\.exp-kites\) \.rooftops/);
    // The canvas only accepts pointer input while the easter egg is on.
    assert.match(css, /#snow \{[^}]*pointer-events: none/s);
    assert.match(css, /\.scene\.interactive #snow \{\s*pointer-events: auto/);
  });

  it('escapes interpolated values', () => {
    assert.equal(escapeHtml(`"><script>'&`), '&quot;&gt;&lt;script&gt;&#39;&amp;');
  });
});

describe('protocol guards', () => {
  it('accepts valid webview messages and rejects junk', () => {
    assert.ok(isFromWebviewMessage({ type: 'ready' }));
    assert.ok(isFromWebviewMessage({ type: 'enableSnowfall' }));
    assert.ok(isFromWebviewMessage({ type: 'enableKites' }));
    assert.ok(isFromWebviewMessage({ type: 'qualityDowngraded', averageFrameMs: 9.1 }));
    assert.equal(isFromWebviewMessage({ type: 'qualityDowngraded' }), false);
    assert.equal(isFromWebviewMessage({ type: 'runCommand' }), false);
    assert.equal(isFromWebviewMessage(null), false);
    assert.equal(isFromWebviewMessage('ready'), false);
  });

  it('accepts valid extension messages and rejects junk', () => {
    assert.ok(isToWebviewMessage({ type: 'snowstorm', durationSeconds: 10 }));
    assert.ok(isToWebviewMessage({ type: 'config', config: {} }));
    assert.equal(isToWebviewMessage({ type: 'config' }), false);
    assert.equal(isToWebviewMessage({ type: 'snowstorm', durationSeconds: '10' }), false);
  });
});

describe('withAlpha', () => {
  it('converts hex colours to rgba', () => {
    assert.equal(withAlpha('#ffffff', 0.5), 'rgba(255, 255, 255, 0.5)');
    assert.equal(withAlpha('#0af', 1), 'rgba(0, 170, 255, 1)');
    assert.equal(withAlpha('#11223344', 0.2), 'rgba(17, 34, 51, 0.2)');
    assert.equal(withAlpha('red', 0.2), 'red');
  });
});
