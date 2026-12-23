/**
 * Upgrade test: installs the previously published WinterCode from its VSIX,
 * saves a set of non-default settings and a winter color theme, upgrades to
 * the new VSIX and checks that nothing the user chose has changed.
 *
 *   WINTERCODE_OLD_VSIX=path/to/wintercode-1.0.0.vsix \
 *   WINTERCODE_NEW_VSIX=path/to/wintercode-1.1.0.vsix \
 *   npm run test:upgrade
 *
 * Everything happens in a throwaway user-data and extensions directory.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath, runTests } from '@vscode/test-electron';

/** What a 1.0.0 user could have saved: every setting, none at its default. */
export const SAVED_SETTINGS: Record<string, unknown> = {
  'workbench.colorTheme': 'WinterCode Arctic Aurora',
  'wintercode.theme': 'arctic-aurora',
  'wintercode.snowfall.enabled': true,
  'wintercode.snowfall.intensity': 'heavy',
  'wintercode.snowfall.flakeSize': 1.4,
  'wintercode.snowfall.speed': 0.5,
  'wintercode.snowfall.wind': -0.6,
  'wintercode.snowfall.opacity': 0.5,
  'wintercode.performance.quality': 'high',
  'wintercode.performance.respectReducedMotion': false,
  'wintercode.snowstorm.durationSeconds': 45,
  'wintercode.effects.accumulation': false,
  'wintercode.effects.scenery': true,
  'wintercode.effects.aurora': false,
  'wintercode.effects.glow': false,
  'wintercode.effects.statusBar': true,
};

function requireVsix(name: string): string {
  const value = process.env[name];
  if (!value || !existsSync(value)) {
    throw new Error(`${name} must point to an existing .vsix file (got ${value ?? 'nothing'}).`);
  }
  return resolve(value);
}

async function main(): Promise<void> {
  const oldVsix = requireVsix('WINTERCODE_OLD_VSIX');
  const newVsix = requireVsix('WINTERCODE_NEW_VSIX');
  const root = resolve(__dirname, '..', '..', '..');
  const probe = join(root, 'tests', 'fixtures', 'upgrade-probe');
  const suite = resolve(__dirname, 'suite', 'upgrade');
  const expectedVersion = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version;

  const sandbox = mkdtempSync(join(tmpdir(), 'wintercode-upgrade-'));
  const userData = join(sandbox, 'user-data');
  const extensions = join(sandbox, 'extensions');
  const settingsFile = join(userData, 'User', 'settings.json');
  const stateFile = join(sandbox, 'before.json');
  const dirs = [`--user-data-dir=${userData}`, `--extensions-dir=${extensions}`];

  try {
    const executable = process.env['VSCODE_EXECUTABLE'] ?? (await downloadAndUnzipVSCode());
    const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(executable);
    const install = (vsix: string): void => {
      const result = spawnSync(cli!, [...cliArgs, ...dirs, '--install-extension', vsix, '--force'], {
        encoding: 'utf8',
      });
      if (result.status !== 0) {
        throw new Error(`Installing ${vsix} failed:\n${result.stdout}\n${result.stderr}`);
      }
    };
    const launch = (phase: 'before' | 'after'): Promise<number> =>
      runTests({
        vscodeExecutablePath: executable,
        extensionDevelopmentPath: probe,
        extensionTestsPath: suite,
        extensionTestsEnv: {
          WINTERCODE_UPGRADE_PHASE: phase,
          WINTERCODE_UPGRADE_STATE: stateFile,
          WINTERCODE_UPGRADE_SETTINGS: JSON.stringify(SAVED_SETTINGS),
          WINTERCODE_UPGRADE_VERSION: phase === 'before' ? '1.0.0' : expectedVersion,
        },
        launchArgs: ['--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', ...dirs],
      });

    mkdirSync(join(userData, 'User'), { recursive: true });
    const settingsText = `${JSON.stringify(SAVED_SETTINGS, null, 2)}\n`;
    writeFileSync(settingsFile, settingsText);

    console.log('Installing the previous version…');
    install(oldVsix);
    await launch('before');

    console.log('Upgrading…');
    install(newVsix);
    await launch('after');

    if (readFileSync(settingsFile, 'utf8') !== settingsText) {
      throw new Error('settings.json was modified by the upgrade.');
    }
    console.log('  ✔ settings.json is byte-for-byte unchanged after the upgrade');
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}

main().catch((err: unknown) => {
  console.error('Upgrade test failed:', err);
  process.exit(1);
});
