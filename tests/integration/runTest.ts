/**
 * Launches VS Code with WinterCode loaded and runs tests/integration/suite.
 *
 * Uses a throwaway user-data and extensions directory, so the developer's own
 * settings are never touched. Set VSCODE_EXECUTABLE to use an installed
 * VS Code instead of downloading one.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
  const extensionDevelopmentPath = resolve(__dirname, '..', '..', '..');
  const extensionTestsPath = resolve(__dirname, 'suite', 'index');
  const sandbox = mkdtempSync(join(tmpdir(), 'wintercode-it-'));
  try {
    await runTests({
      extensionDevelopmentPath,
      extensionTestsPath,
      ...(process.env['VSCODE_EXECUTABLE'] ? { vscodeExecutablePath: process.env['VSCODE_EXECUTABLE'] } : {}),
      launchArgs: [
        '--disable-extensions',
        '--disable-workspace-trust',
        '--skip-welcome',
        '--skip-release-notes',
        `--user-data-dir=${join(sandbox, 'user-data')}`,
        `--extensions-dir=${join(sandbox, 'extensions')}`,
      ],
    });
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}

main().catch((err: unknown) => {
  console.error('Integration tests failed:', err);
  process.exit(1);
});
