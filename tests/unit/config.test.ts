import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { DEFAULT_CONFIG, sanitizeConfig } from '../../src/configuration/schema';

describe('sanitizeConfig', () => {
  it('returns defaults for empty input', () => {
    assert.deepEqual(sanitizeConfig({}), DEFAULT_CONFIG);
  });

  it('keeps valid values', () => {
    const c = sanitizeConfig({
      'snowfall.enabled': false,
      'snowfall.intensity': 'blizzard',
      'snowfall.flakeSize': 1.5,
      'snowfall.speed': 2,
      'snowfall.wind': -0.5,
      'snowfall.opacity': 0.4,
      'performance.quality': 'low',
      'performance.respectReducedMotion': false,
      theme: 'cozy-winter',
      'snowstorm.durationSeconds': 60,
      'effects.aurora': false,
    });
    assert.equal(c.enabled, false);
    assert.equal(c.intensity, 'blizzard');
    assert.equal(c.flakeSize, 1.5);
    assert.equal(c.speed, 2);
    assert.equal(c.wind, -0.5);
    assert.equal(c.opacity, 0.4);
    assert.equal(c.quality, 'low');
    assert.equal(c.respectReducedMotion, false);
    assert.equal(c.theme, 'cozy-winter');
    assert.equal(c.snowstormDurationSeconds, 60);
    assert.equal(c.effects.aurora, false);
    assert.equal(c.effects.glow, true);
  });

  it('clamps out-of-range numbers', () => {
    const c = sanitizeConfig({
      'snowfall.flakeSize': 99,
      'snowfall.speed': 0,
      'snowfall.wind': -7,
      'snowfall.opacity': 5,
      'snowstorm.durationSeconds': 1,
    });
    assert.equal(c.flakeSize, 2);
    assert.equal(c.speed, 0.25);
    assert.equal(c.wind, -1);
    assert.equal(c.opacity, 1);
    assert.equal(c.snowstormDurationSeconds, 5);
  });

  it('falls back to defaults for wrong types and unknown enum values', () => {
    const c = sanitizeConfig({
      'snowfall.enabled': 'yes',
      'snowfall.intensity': 'hurricane',
      'snowfall.speed': Number.NaN,
      'snowfall.wind': Number.POSITIVE_INFINITY,
      'performance.quality': 3,
      theme: 'Default Dark+',
      'effects.glow': null,
    });
    assert.equal(c.enabled, DEFAULT_CONFIG.enabled);
    assert.equal(c.intensity, DEFAULT_CONFIG.intensity);
    assert.equal(c.speed, DEFAULT_CONFIG.speed);
    assert.equal(c.wind, DEFAULT_CONFIG.wind);
    assert.equal(c.quality, DEFAULT_CONFIG.quality);
    assert.equal(c.theme, DEFAULT_CONFIG.theme);
    assert.equal(c.effects.glow, DEFAULT_CONFIG.effects.glow);
  });
});
