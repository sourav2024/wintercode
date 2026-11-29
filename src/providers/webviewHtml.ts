/**
 * Builds the snow scene HTML. Pure (no `vscode` import) so the CSP can be
 * unit tested. Inline scripts and styles are forbidden by the CSP; the only
 * script allowed is the bundled renderer, identified by a per-load nonce.
 */
import type { Surface } from '../webview/protocol';

export interface SceneHtmlOptions {
  cspSource: string;
  nonce: string;
  scriptUri: string;
  styleUri: string;
  surface: Surface;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ESCAPES[ch]!);
}

export function buildContentSecurityPolicy(cspSource: string, nonce: string): string {
  return [
    "default-src 'none'",
    `img-src ${cspSource} data:`,
    `style-src ${cspSource}`,
    `script-src 'nonce-${nonce}'`,
  ].join('; ');
}

const MOUNTAINS_SVG = `
<svg class="mountains" viewBox="0 0 1000 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
  <path class="far" d="M0 222 L58 182 L104 200 L176 128 L236 186 L298 150 L360 192 L432 104 L500 168 L560 140 L640 196 L704 150 L782 180 L852 116 L922 172 L1000 146 L1000 320 L0 320 Z"/>
  <path class="caps" d="M160 144 L176 128 L194 146 L184 142 L176 150 L168 141 Z M416 120 L432 104 L452 124 L440 120 L432 130 L424 119 Z M836 132 L852 116 L870 135 L860 131 L852 140 L845 130 Z"/>
  <g class="cabin">
    <path class="cabin-body" d="M612 252 L612 226 L640 206 L668 226 L668 252 Z"/>
    <path class="cabin-roof" d="M604 230 L640 202 L676 230 L672 234 L640 210 L608 234 Z"/>
    <rect class="cabin-window" x="624" y="228" width="12" height="10" rx="1"/>
    <rect class="cabin-chimney" x="652" y="206" width="6" height="12"/>
  </g>
  <path class="near" d="M0 256 C110 238 210 252 330 248 C450 244 540 262 650 254 C770 246 850 236 940 246 C970 249 990 250 1000 249 L1000 320 L0 320 Z"/>
  <g class="pines">
    <path d="M86 252 L96 222 L106 252 Z M98 254 L110 214 L122 254 Z M248 250 L258 226 L268 250 Z M452 262 L464 230 L476 262 Z M466 262 L476 238 L486 262 Z M772 246 L784 212 L796 246 Z M912 256 L922 230 L932 256 Z M926 256 L938 220 L950 256 Z"/>
  </g>
</svg>`;

export function buildSceneHtml(o: SceneHtmlOptions): string {
  const csp = buildContentSecurityPolicy(o.cspSource, o.nonce);
  const title = o.surface === 'panel' ? 'Snow Window' : 'Snow Globe';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${escapeHtml(o.styleUri)}">
  <title>${title}</title>
</head>
<body>
  <div id="scene" class="scene" role="img" aria-label="Animated winter scene with falling snow">
    <div class="sky"></div>
    <div class="stars"></div>
    <div class="aurora" aria-hidden="true"><span class="band b1"></span><span class="band b2"></span><span class="band b3"></span></div>
    <div class="moon" aria-hidden="true"></div>
    ${MOUNTAINS_SVG}
    <canvas id="snow" aria-hidden="true"></canvas>
    <div id="overlay" class="overlay" hidden>
      <div class="card">
        <div class="glyph" aria-hidden="true">❄</div>
        <p>Snowfall is paused.</p>
        <button id="enable" type="button">Let it snow</button>
      </div>
    </div>
  </div>
  <script nonce="${escapeHtml(o.nonce)}" src="${escapeHtml(o.scriptUri)}"></script>
</body>
</html>`;
}
