import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { serializeTheme } from '../../scripts/generate-themes';
import { alpha, buildTheme, themeFileName } from '../../src/themes/buildTheme';
import { PALETTES, paletteForColorTheme, type SyntaxPalette } from '../../src/themes/palettes';
import { contrastRatio } from '../../src/utils/color';

const ROOT = join(__dirname, '..', '..', '..');
const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  contributes: { themes: { label: string; uiTheme: string; path: string }[] };
};

/** WCAG AA for normal text. */
const AA = 4.5;
/** Comments and punctuation are intentionally quieter but must stay readable. */
const QUIET: (keyof SyntaxPalette)[] = ['comment', 'punctuation'];
const QUIET_MIN = 3.6;

describe('winter themes', () => {
  for (const palette of Object.values(PALETTES)) {
    describe(palette.label, () => {
      const theme = buildTheme(palette);

      it('committed JSON matches the generator (run `npm run generate:themes`)', () => {
        const onDisk = readFileSync(join(ROOT, 'themes', themeFileName(palette)), 'utf8');
        assert.equal(onDisk, serializeTheme(theme));
      });

      it('is contributed in package.json with the matching label', () => {
        const entry = manifest.contributes.themes.find((t) => t.path === `./themes/${themeFileName(palette)}`);
        assert.ok(entry, 'theme is contributed');
        assert.equal(entry.label, palette.label);
        assert.equal(entry.uiTheme, 'vs-dark');
        assert.equal(paletteForColorTheme(entry.label), palette);
      });

      it('every syntax colour meets its contrast target on the editor background', () => {
        for (const [key, color] of Object.entries(palette.syntax) as [keyof SyntaxPalette, string][]) {
          const min = QUIET.includes(key) ? QUIET_MIN : AA;
          const ratio = contrastRatio(color, palette.bg);
          assert.ok(ratio >= min, `${key} ${color} on ${palette.bg} = ${ratio.toFixed(2)} (< ${min})`);
        }
      });

      it('UI text is readable on its surfaces', () => {
        const pairs: [string, string, string, number][] = [
          ['editor fg', palette.fg, palette.bg, 7],
          ['sidebar fg', palette.fgMuted, palette.bgAlt, AA],
          ['status bar fg', palette.fgMuted, palette.bgDeep, AA],
          ['widget fg', palette.fg, palette.bgRaised, 7],
          ['button text', palette.onAccent, palette.accent, AA],
          ['error', palette.error, palette.bg, AA],
          ['warning', palette.warning, palette.bg, AA],
          ['line numbers', theme.colors['editorLineNumber.foreground']!, palette.bg, 3],
        ];
        for (const [name, fg, bg, min] of pairs) {
          const ratio = contrastRatio(fg, bg);
          assert.ok(ratio >= min, `${name} ${fg} on ${bg} = ${ratio.toFixed(2)} (< ${min})`);
        }
      });

      it('selected text stays readable through the selection highlight', () => {
        // Composite selection over the editor background, then check text on top.
        const sel = palette.selection;
        const blended = blend(sel, palette.bg);
        for (const key of ['variable', 'keyword', 'string', 'function'] as const) {
          const ratio = contrastRatio(palette.syntax[key], blended);
          assert.ok(ratio >= AA, `${key} on selection = ${ratio.toFixed(2)}`);
        }
      });

      it('uses only valid colour values', () => {
        const values = [
          ...Object.values(theme.colors),
          ...theme.tokenColors.map((r) => r.settings.foreground).filter((v): v is string => Boolean(v)),
        ];
        for (const v of values) {
          assert.match(v, /^#[0-9a-f]{6}([0-9a-f]{2})?$/i, `invalid colour ${v}`);
        }
      });

      it('covers the scopes needed by popular languages', () => {
        const scopes = new Set(theme.tokenColors.flatMap((r) => r.scope));
        for (const scope of [
          'comment',
          'string',
          'keyword',
          'keyword.control',
          'storage.type',
          'constant.numeric',
          'entity.name.function',
          'entity.name.type',
          'variable.parameter',
          'meta.decorator',
          'entity.name.tag',
          'entity.other.attribute-name',
          'support.type.property-name.json',
          'support.type.property-name.css',
          'markup.heading',
          'support.function.magic.python',
          'string.regexp',
        ]) {
          assert.ok(scopes.has(scope), `missing scope ${scope}`);
        }
        assert.ok(theme.semanticHighlighting);
        assert.ok(Object.keys(theme.semanticTokenColors).length >= 20);
      });

      it('defines the core workbench colours', () => {
        for (const key of [
          'editor.background',
          'editor.foreground',
          'activityBar.background',
          'sideBar.background',
          'statusBar.background',
          'tab.activeBackground',
          'terminal.background',
          'terminal.ansiBrightWhite',
          'editorSuggestWidget.background',
          'diffEditor.insertedTextBackground',
        ]) {
          assert.ok(theme.colors[key], `missing ${key}`);
        }
      });
    });
  }

  it('alpha() appends a hex alpha and rejects bad input', () => {
    assert.equal(alpha('#000000', 1), '#000000ff');
    assert.equal(alpha('#ffffff', 0), '#ffffff00');
    assert.equal(alpha('#123456', 0.5), '#12345680');
    assert.throws(() => alpha('#fff', 0.5));
  });

  it('paletteForColorTheme ignores themes that are not ours', () => {
    assert.equal(paletteForColorTheme('Default Dark Modern'), undefined);
    assert.equal(paletteForColorTheme(undefined), undefined);
  });
});

function blend(fgHex: string, bgHex: string): string {
  const toRgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = fgHex.length === 9 ? parseInt(fgHex.slice(7, 9), 16) / 255 : 1;
  const f = toRgb(fgHex);
  const b = toRgb(bgHex);
  return `#${f
    .map((c, i) => Math.round(c * a + b[i]! * (1 - a)))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;
}
