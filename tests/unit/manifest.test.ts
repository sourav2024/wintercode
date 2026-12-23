/**
 * Verifies that package.json (what users see) and the code (what runs) agree:
 * every contributed command is registered, every setting is read with the
 * same default and range, and every referenced file exists.
 */
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  COMMANDS,
  CONTEXT_KITES_ENABLED,
  CONTEXT_KITE_EXPERIENCE,
  CONTEXT_SNOWFALL_ENABLED,
  SNOW_VIEW_ID,
  SNOW_WINDOW_VIEW_TYPE,
} from '../../src/commands/ids';
import {
  CONFIG_SECTION,
  DEFAULT_CONFIG,
  EXPERIENCES,
  INTENSITIES,
  KITE_DENSITIES,
  KITE_WINDS,
  QUALITIES,
  RANGES,
  SETTING_KEYS,
  WINTER_THEME_IDS,
} from '../../src/configuration/schema';

const ROOT = join(__dirname, '..', '..', '..');

interface ConfigProperty {
  type: string;
  default: unknown;
  minimum?: number;
  maximum?: number;
  enum?: string[];
  enumDescriptions?: string[];
  description?: string;
  markdownDescription?: string;
}

interface Manifest {
  name: string;
  publisher: string;
  version: string;
  main: string;
  icon: string;
  engines: { vscode: string };
  activationEvents: string[];
  contributes: {
    commands: { command: string; title: string; category: string; icon?: string }[];
    menus: Record<string, { command: string; when?: string }[]>;
    views: Record<string, { id: string; type: string; icon?: string }[]>;
    themes: { path: string }[];
    configuration: { properties: Record<string, ConfigProperty> };
    walkthroughs: { steps: { media: { image?: string } }[] }[];
  };
}

const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as Manifest;
const props = manifest.contributes.configuration.properties;

/** Looks a field such as `kites.wind` up in DEFAULT_CONFIG. */
function defaultFor(field: string): unknown {
  let value: unknown = DEFAULT_CONFIG;
  for (const part of field.split('.')) {
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

describe('package.json manifest', () => {
  it('contributes exactly the commands the code registers', () => {
    const contributed = manifest.contributes.commands.map((c) => c.command).sort();
    assert.deepEqual(contributed, Object.values(COMMANDS).sort());
  });

  it('shows every command as "WinterCode: …" in the Command Palette', () => {
    for (const c of manifest.contributes.commands) {
      assert.equal(c.category, 'WinterCode', c.command);
      assert.ok(c.title.length > 0 && !c.title.startsWith('WinterCode'), `${c.command} title`);
    }
    const titles = manifest.contributes.commands.map((c) => `${c.category}: ${c.title}`);
    for (const required of [
      'WinterCode: Enable Snowfall',
      'WinterCode: Disable Snowfall',
      'WinterCode: Toggle Snowfall',
      'WinterCode: Change Snowfall Intensity',
      'WinterCode: Change Winter Theme',
      'WinterCode: Open Settings',
      'WinterCode: Snowstorm Mode',
    ]) {
      assert.ok(titles.includes(required), `missing "${required}"`);
    }
  });

  it('menus only reference contributed commands and known context keys', () => {
    const ids = new Set<string>(Object.values(COMMANDS));
    for (const [menu, entries] of Object.entries(manifest.contributes.menus)) {
      for (const e of entries) {
        assert.ok(ids.has(e.command), `${menu} references unknown ${e.command}`);
        const keys = (e.when ?? '').match(/wintercode\.[A-Za-z]+/g) ?? [];
        for (const k of keys) {
          assert.ok(
            [
              CONTEXT_SNOWFALL_ENABLED,
              CONTEXT_KITE_EXPERIENCE,
              CONTEXT_KITES_ENABLED,
              SNOW_VIEW_ID,
              SNOW_WINDOW_VIEW_TYPE,
            ].includes(k),
            `${menu}: unknown key ${k}`,
          );
        }
      }
    }
  });

  it('declares one setting per config field, with matching defaults', () => {
    const expected = Object.values(SETTING_KEYS).map((k) => `${CONFIG_SECTION}.${k}`).sort();
    assert.deepEqual(Object.keys(props).sort(), expected);
    for (const [field, key] of Object.entries(SETTING_KEYS)) {
      const prop = props[`${CONFIG_SECTION}.${key}`]!;
      assert.deepEqual(prop.default, defaultFor(field), `default of ${key}`);
      assert.ok(prop.description || prop.markdownDescription, `${key} has a description`);
    }
  });

  it('numeric settings declare the same ranges the code clamps to', () => {
    for (const [field, range] of Object.entries(RANGES)) {
      const key = SETTING_KEYS[field as keyof typeof SETTING_KEYS];
      const prop = props[`${CONFIG_SECTION}.${key}`]!;
      assert.equal(prop.type, 'number', key);
      assert.equal(prop.minimum, range.min, `${key} minimum`);
      assert.equal(prop.maximum, range.max, `${key} maximum`);
    }
  });

  it('enum settings list exactly the values the code accepts', () => {
    const check = (key: string, values: readonly string[]): void => {
      const prop = props[`${CONFIG_SECTION}.${key}`]!;
      assert.deepEqual(prop.enum, [...values], key);
      assert.equal(prop.enumDescriptions?.length, values.length, `${key} enumDescriptions`);
    };
    check(SETTING_KEYS.intensity, INTENSITIES);
    check(SETTING_KEYS.quality, QUALITIES);
    check(SETTING_KEYS.theme, WINTER_THEME_IDS);
    check(SETTING_KEYS.experience, EXPERIENCES);
    check(SETTING_KEYS['kites.wind'], KITE_WINDS);
    check(SETTING_KEYS['kites.density'], KITE_DENSITIES);
  });

  it('contributes the Snow Globe webview view', () => {
    const view = manifest.contributes.views['explorer']?.find((v) => v.id === SNOW_VIEW_ID);
    assert.ok(view);
    assert.equal(view.type, 'webview');
  });

  it('activates for the Snow Window serializer', () => {
    assert.ok(manifest.activationEvents.includes(`onWebviewPanel:${SNOW_WINDOW_VIEW_TYPE}`));
  });

  it('references files that exist', () => {
    const files = [
      manifest.icon,
      ...manifest.contributes.themes.map((t) => t.path),
      ...Object.values(manifest.contributes.views).flatMap((vs) => vs.map((v) => v.icon).filter(Boolean)),
      ...manifest.contributes.walkthroughs.flatMap((w) => w.steps.map((s) => s.media.image).filter(Boolean)),
    ] as string[];
    for (const f of files) {
      assert.ok(existsSync(join(ROOT, f)), `missing ${f}`);
    }
  });

  it('has the fields the Marketplace requires', () => {
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
    assert.ok(manifest.publisher);
    assert.equal(manifest.main, './dist/extension.js');
    assert.match(manifest.engines.vscode, /^\^1\.\d+\.0$/);
    assert.match(manifest.icon, /\.png$/, 'Marketplace icons must be PNG');
  });
});
