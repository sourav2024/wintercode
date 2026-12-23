/**
 * Runs inside VS Code, next to an installed WinterCode (see runUpgradeTest).
 * Phase `before` runs against the previous version and records what the user
 * sees; phase `after` runs against the new version and compares.
 */
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import * as vscode from 'vscode';

const EXTENSION_ID = 'sourav2024.wintercode';
const OLD_COMMANDS = [
  'wintercode.enableSnowfall',
  'wintercode.disableSnowfall',
  'wintercode.toggleSnowfall',
  'wintercode.changeIntensity',
  'wintercode.changeTheme',
  'wintercode.openSettings',
  'wintercode.snowstorm',
  'wintercode.openSnowWindow',
  'wintercode.showSnowGlobe',
];

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface Snapshot {
  colorTheme: unknown;
  settings: Record<string, unknown>;
}

function snapshot(keys: string[]): Snapshot {
  const settings: Record<string, unknown> = {};
  for (const key of keys.filter((k) => k.startsWith('wintercode.'))) {
    settings[key] = vscode.workspace.getConfiguration().get(key);
  }
  return { colorTheme: vscode.workspace.getConfiguration('workbench').get('colorTheme'), settings };
}

export async function run(): Promise<void> {
  const phase = process.env['WINTERCODE_UPGRADE_PHASE'];
  const stateFile = process.env['WINTERCODE_UPGRADE_STATE']!;
  const saved = JSON.parse(process.env['WINTERCODE_UPGRADE_SETTINGS']!) as Record<string, unknown>;
  const expectedVersion = process.env['WINTERCODE_UPGRADE_VERSION'];

  const ext = vscode.extensions.getExtension(EXTENSION_ID);
  assert.ok(ext, 'WinterCode is installed');
  assert.equal((ext.packageJSON as { version: string }).version, expectedVersion, 'installed version');
  await ext.activate();
  await wait(1500); // let any startup logic (there should be none that writes) settle

  const all = new Set(await vscode.commands.getCommands(true));
  for (const id of OLD_COMMANDS) {
    assert.ok(all.has(id), `${id} is registered`);
  }

  const now = snapshot(Object.keys(saved));
  // The user's saved values are what the extension reads.
  assert.equal(now.colorTheme, saved['workbench.colorTheme'], 'color theme');
  for (const [key, value] of Object.entries(now.settings)) {
    assert.deepEqual(value, saved[key], key);
  }
  assert.equal(vscode.window.activeColorTheme.kind, vscode.ColorThemeKind.Dark);

  if (phase === 'before') {
    writeFileSync(stateFile, JSON.stringify(now));
    console.log(`  ✔ ${expectedVersion}: settings and theme recorded`);
    return;
  }

  const before = JSON.parse(readFileSync(stateFile, 'utf8')) as Snapshot;
  assert.deepEqual(now, before, 'settings and theme are identical after the upgrade');
  console.log(`  ✔ ${expectedVersion}: every 1.0.0 setting and the color theme are unchanged`);

  // New in this version, and inert until the user opts in.
  const config = vscode.workspace.getConfiguration('wintercode');
  assert.equal(config.get('experience'), 'snowfall');
  assert.equal(config.inspect('experience')?.globalValue, undefined, 'the upgrade wrote no new settings');
  assert.equal(config.inspect('kites.enabled')?.globalValue, undefined);
  console.log('  ✔ the experience is still snowfall and no new setting was written');

  // The snow scene still opens and the snow commands still work.
  await vscode.commands.executeCommand('wintercode.openSnowWindow');
  await vscode.commands.executeCommand('wintercode.snowstorm');
  await wait(800);
  assert.equal(config.get('experience'), 'snowfall');
  assert.equal(vscode.workspace.getConfiguration('workbench').get('colorTheme'), saved['workbench.colorTheme']);
  console.log('  ✔ the snow scene and Snowstorm Mode still run; the theme is untouched');
}
