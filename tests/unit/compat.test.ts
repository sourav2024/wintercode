/**
 * Backward compatibility with the published 1.0.0.
 *
 * `tests/fixtures/manifest-1.0.0.json` is a snapshot of what 1.0.0 shipped.
 * A user upgrading must keep every setting, command, theme and view they
 * had, with the same meaning, and must see the snow scene they saw before.
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  CONFIG_SECTION,
  DEFAULT_CONFIG,
  isKiteExperience,
  sanitizeConfig,
  type RawSettings,
} from '../../src/configuration/schema';
import { PALETTES } from '../../src/themes/palettes';

const ROOT = join(__dirname, '..', '..', '..');

interface OldSetting {
  type: string;
  default: unknown;
  enum?: string[];
  minimum?: number;
  maximum?: number;
}

interface OldManifest {
  version: string;
  settings: Record<string, OldSetting>;
  commands: string[];
  themes: { label: string; uiTheme: string; path: string }[];
  views: string[];
  activationEvents: string[];
}

interface Manifest {
  activationEvents: string[];
  contributes: {
    commands: { command: string }[];
    themes: { label: string; uiTheme: string; path: string }[];
    views: Record<string, { id: string }[]>;
    configuration: { properties: Record<string, OldSetting> };
  };
}

const old = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'manifest-1.0.0.json'), 'utf8')) as OldManifest;
const now = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as Manifest;
const props = now.contributes.configuration.properties;

describe('upgrade from 1.0.0', () => {
  it('keeps every 1.0.0 setting with the same type, default, values and range', () => {
    for (const [key, was] of Object.entries(old.settings)) {
      const is = props[key];
      assert.ok(is, `${key} was removed or renamed`);
      assert.equal(is.type, was.type, `${key} type`);
      assert.deepEqual(is.default, was.default, `${key} default`);
      assert.deepEqual(is.enum, was.enum, `${key} enum`);
      assert.equal(is.minimum, was.minimum, `${key} minimum`);
      assert.equal(is.maximum, was.maximum, `${key} maximum`);
    }
  });

  it('keeps every 1.0.0 command, theme, view and activation event', () => {
    const commands = new Set(now.contributes.commands.map((c) => c.command));
    for (const id of old.commands) {
      assert.ok(commands.has(id), `command ${id} was removed`);
    }
    assert.deepEqual(now.contributes.themes, old.themes, 'color themes changed');
    const views = Object.values(now.contributes.views).flatMap((vs) => vs.map((v) => v.id));
    for (const id of old.views) {
      assert.ok(views.includes(id), `view ${id} was removed`);
    }
    for (const event of old.activationEvents) {
      assert.ok(now.activationEvents.includes(event), `activation event ${event} was removed`);
    }
  });

  it('adds only new settings, and every new setting defaults to the 1.0.0 behaviour', () => {
    const added = Object.keys(props).filter((k) => !(k in old.settings));
    assert.deepEqual(added.sort(), [
      'wintercode.experience',
      'wintercode.kites.density',
      'wintercode.kites.enabled',
      'wintercode.kites.interactive',
      'wintercode.kites.speed',
      'wintercode.kites.wind',
      'wintercode.lohri.effects',
    ]);
    // The experience defaults to snowfall, so nothing changes until the user opts in.
    assert.equal(props['wintercode.experience']!.default, 'snowfall');
    assert.equal(isKiteExperience(DEFAULT_CONFIG.experience), false);
    assert.equal(props['wintercode.kites.interactive']!.default, false);
  });

  it('reads a 1.0.0 settings file exactly as 1.0.0 did', () => {
    // Every setting a 1.0.0 user could have saved, with non-default values.
    const saved: RawSettings = {
      'snowfall.enabled': false,
      'snowfall.intensity': 'heavy',
      'snowfall.flakeSize': 1.4,
      'snowfall.speed': 0.5,
      'snowfall.wind': -0.6,
      'snowfall.opacity': 0.5,
      'performance.quality': 'high',
      'performance.respectReducedMotion': false,
      theme: 'arctic-aurora',
      'snowstorm.durationSeconds': 45,
      'effects.accumulation': false,
      'effects.scenery': false,
      'effects.aurora': false,
      'effects.glow': false,
      'effects.statusBar': false,
    };
    for (const key of Object.keys(saved)) {
      assert.ok(`${CONFIG_SECTION}.${key}` in old.settings, `${key} is a 1.0.0 setting`);
    }
    const c = sanitizeConfig(saved);
    assert.equal(c.enabled, false);
    assert.equal(c.intensity, 'heavy');
    assert.equal(c.flakeSize, 1.4);
    assert.equal(c.speed, 0.5);
    assert.equal(c.wind, -0.6);
    assert.equal(c.opacity, 0.5);
    assert.equal(c.quality, 'high');
    assert.equal(c.respectReducedMotion, false);
    assert.equal(c.theme, 'arctic-aurora');
    assert.equal(c.snowstormDurationSeconds, 45);
    assert.deepEqual(c.effects, {
      accumulation: false,
      scenery: false,
      aurora: false,
      glow: false,
      statusBar: false,
    });
    // …and the upgrade shows them the scene they already had.
    assert.equal(c.experience, 'snowfall');
  });

  it('keeps each winter theme selectable under its 1.0.0 id and label', () => {
    for (const id of ['midnight-snow', 'arctic-aurora', 'cozy-winter'] as const) {
      const theme = old.themes.find((t) => t.label === PALETTES[id].label);
      assert.ok(theme, `${id} label changed`);
      assert.ok(old.settings['wintercode.theme']!.enum!.includes(id));
      assert.equal(sanitizeConfig({ theme: id }).theme, id);
    }
  });
});
