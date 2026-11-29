/**
 * Regenerates themes/*.json from src/themes/palettes.ts.
 * Run with `npm run generate:themes`. A unit test fails if the committed
 * JSON drifts from what this script would produce.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTheme, themeFileName } from '../src/themes/buildTheme';
import { PALETTES } from '../src/themes/palettes';

export function serializeTheme(doc: unknown): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

function main(): void {
  const outDir = join(__dirname, '..', '..', 'themes');
  mkdirSync(outDir, { recursive: true });
  for (const palette of Object.values(PALETTES)) {
    const file = join(outDir, themeFileName(palette));
    writeFileSync(file, serializeTheme(buildTheme(palette)));
    console.log(`wrote ${file}`);
  }
}

if (require.main === module) {
  main();
}
