import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { SnowEngine, type EngineOptions } from '../../src/snowfall/engine';
import { INTENSITY_PRESETS, QUALITY_PRESETS, resolveQuality, targetFlakeCount } from '../../src/snowfall/presets';
import { mulberry32 } from '../../src/snowfall/random';
import { INTENSITIES } from '../../src/configuration/schema';

const BASE: EngineOptions = {
  intensity: 'normal',
  flakeSize: 1,
  speed: 1,
  wind: 0,
  maxFlakes: 10_000,
  crystals: true,
  accumulation: true,
};

function engine(patch: Partial<EngineOptions> = {}, seed = 42): SnowEngine {
  return new SnowEngine({ ...BASE, ...patch }, mulberry32(seed));
}

function run(e: SnowEngine, seconds: number, fps = 60): void {
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) {
    e.step(dt);
  }
}

function activeCount(e: SnowEngine): number {
  return e.flakes.filter((f) => !f.retiring).length;
}

describe('presets', () => {
  it('intensities get strictly denser, faster and gustier', () => {
    for (let i = 1; i < INTENSITIES.length; i++) {
      const prev = INTENSITY_PRESETS[INTENSITIES[i - 1]!];
      const cur = INTENSITY_PRESETS[INTENSITIES[i]!];
      assert.ok(cur.density > prev.density, `${INTENSITIES[i]} density`);
      assert.ok(cur.speed > prev.speed, `${INTENSITIES[i]} speed`);
      assert.ok(cur.gust > prev.gust, `${INTENSITIES[i]} gust`);
    }
  });

  it('lower quality tiers never cost more than higher ones', () => {
    const { high, balanced, low } = QUALITY_PRESETS;
    assert.ok(high.fps >= balanced.fps && balanced.fps >= low.fps);
    assert.ok(high.maxFlakes >= balanced.maxFlakes && balanced.maxFlakes >= low.maxFlakes);
    assert.ok(high.maxPixelRatio >= balanced.maxPixelRatio && balanced.maxPixelRatio >= low.maxPixelRatio);
    assert.equal(low.glow, false);
    assert.equal(low.crystals, false);
  });

  it('auto quality resolves to balanced, then low once downgraded', () => {
    assert.equal(resolveQuality('auto', false), 'balanced');
    assert.equal(resolveQuality('auto', true), 'low');
    assert.equal(resolveQuality('high', true), 'high');
  });

  it('target count scales with area, respects the cap and handles empty scenes', () => {
    assert.equal(targetFlakeCount(100, 100, 2, 1000), 2);
    assert.equal(targetFlakeCount(1000, 1000, 2, 1000), 200);
    assert.equal(targetFlakeCount(1000, 1000, 2, 50), 50);
    assert.equal(targetFlakeCount(0, 500, 2, 1000), 0);
    assert.equal(targetFlakeCount(Number.NaN, 500, 2, 1000), 0);
  });
});

describe('SnowEngine', () => {
  it('fills the scene to its target count on first resize', () => {
    const e = engine();
    e.resize(800, 600);
    assert.equal(e.flakes.length, e.targetCount());
    assert.ok(e.flakes.length > 50);
    assert.ok(e.flakes.every((f) => f.fade === 1 && !f.retiring));
  });

  it('does nothing before it has a size', () => {
    const e = engine();
    e.step(1 / 60);
    assert.equal(e.flakes.length, 0);
    assert.equal(e.time, 0);
  });

  it('flakes fall downward and stay finite over a long run', () => {
    const e = engine({ wind: 0.4 });
    e.resize(600, 400);
    const before = e.flakes.map((f) => f.y);
    e.step(0.05);
    const moved = e.flakes.slice(0, before.length).filter((f, i) => f.y > before[i]!).length;
    assert.ok(moved > before.length * 0.95, 'nearly every flake moves down each step');

    run(e, 60);
    for (const f of e.flakes) {
      for (const v of [f.x, f.y, f.r, f.rotation, f.fade]) {
        assert.ok(Number.isFinite(v));
      }
      assert.ok(f.x >= -f.r - 3 && f.x <= 600 + f.r + 3, 'x stays within the wrapped bounds');
      assert.ok(f.y <= 400 + f.r + 200, 'y never runs away below the scene');
    }
  });

  it('wind pushes flakes in its direction', () => {
    for (const wind of [1, -1]) {
      const e = engine({ wind, accumulation: false });
      e.resize(2000, 2000);
      const before = e.flakes.map((f) => f.x);
      run(e, 0.5);
      // Ignore the few edge flakes that wrapped around to the other side.
      const deltas = e.flakes
        .slice(0, before.length)
        .map((f, i) => f.x - before[i]!)
        .filter((d) => Math.abs(d) < 1000);
      const dx = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      assert.ok(Math.sign(dx) === Math.sign(wind), `wind ${wind} moved flakes by ${dx.toFixed(2)}`);
    }
  });

  it('near flakes are larger and faster than far flakes (parallax)', () => {
    const e = engine({ crystals: false });
    e.resize(1500, 1500);
    const near = e.flakes.filter((f) => f.depth > 0.7);
    const far = e.flakes.filter((f) => f.depth < 0.3);
    const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
    assert.ok(near.length > 0 && far.length > 0);
    assert.ok(avg(near.map((f) => f.r)) > avg(far.map((f) => f.r)) * 2);
    assert.ok(avg(near.map((f) => f.vy)) > avg(far.map((f) => f.vy)) * 1.8);
    assert.ok(far.length > near.length, 'more distant flakes than close ones');
  });

  it('changing intensity fades the population towards the new target', () => {
    const e = engine({ intensity: 'light' });
    e.resize(800, 600);
    const light = e.flakes.length;

    e.configure({ intensity: 'blizzard' });
    run(e, 3);
    const blizzard = activeCount(e);
    assert.equal(blizzard, e.targetCount());
    assert.ok(blizzard > light * 5);

    e.configure({ intensity: 'light' });
    e.step(1 / 60);
    assert.ok(e.flakes.some((f) => f.retiring), 'excess flakes retire instead of vanishing');
    run(e, 3);
    assert.equal(e.flakes.length, e.targetCount(), 'retired flakes are removed after fading out');
  });

  it('never exceeds the quality cap', () => {
    const e = engine({ intensity: 'blizzard', maxFlakes: 120 });
    e.resize(1920, 1080);
    e.startSnowstorm(5);
    run(e, 3);
    assert.ok(activeCount(e) <= 120);
  });

  it('snowstorm intensifies temporarily and then ramps back down', () => {
    const e = engine({ intensity: 'light' });
    e.resize(800, 600);
    const calm = e.targetCount();
    e.startSnowstorm(2);
    run(e, 1.5);
    assert.ok(e.stormActive);
    assert.ok(e.stormStrength > 0.9);
    assert.ok(e.targetCount() > calm * 5);
    run(e, 7);
    assert.equal(e.stormActive, false);
    assert.equal(e.targetCount(), calm);
  });

  it('accumulation stays below its cap and melts away when disabled', () => {
    const e = engine({ intensity: 'blizzard' });
    e.resize(600, 400);
    run(e, 90, 30);
    const max = e.maxGroundHeight;
    const peak = Math.max(...e.ground);
    assert.ok(peak > max * 0.3, `snow settled (peak ${peak.toFixed(2)})`);
    assert.ok(peak <= max + 1e-6, 'ground never exceeds its cap');
    assert.ok(max <= 16, 'cap is a thin layer');

    e.configure({ accumulation: false });
    assert.equal(Math.max(...e.ground), 0);
    run(e, 2);
    assert.equal(Math.max(...e.ground), 0);
  });

  it('light snow settles less than heavy snow', () => {
    const settle = (intensity: EngineOptions['intensity']): number => {
      const e = engine({ intensity });
      e.resize(600, 400);
      run(e, 60, 30);
      return e.ground.reduce((a, b) => a + b, 0) / e.ground.length;
    };
    assert.ok(settle('light') < settle('heavy'));
  });

  it('resize keeps flakes inside the new bounds and resamples the ground', () => {
    const e = engine();
    e.resize(1000, 800);
    run(e, 2);
    e.resize(300, 200);
    assert.ok(e.flakes.every((f) => f.x <= 300 + f.r + 3 && f.y <= 200 + f.r));
    assert.equal(e.ground.length, Math.ceil(300 / 6) + 1);
    run(e, 3);
    assert.equal(activeCount(e), e.targetCount());
  });

  it('clamps large time steps so a resumed scene does not jump', () => {
    const e = engine({ accumulation: false });
    e.resize(500, 500);
    const ys = e.flakes.map((f) => f.y);
    e.step(30); // e.g. the tab was hidden for 30 s
    const maxMove = Math.max(...e.flakes.slice(0, ys.length).map((f, i) => Math.abs(f.y - ys[i]!)));
    assert.ok(maxMove < 50, `max move ${maxMove.toFixed(1)} px`);
  });

  it('disabling crystals converts existing crystal flakes', () => {
    const e = engine({ flakeSize: 2 });
    e.resize(1000, 1000);
    assert.ok(e.flakes.some((f) => f.crystal));
    e.configure({ crystals: false });
    assert.ok(e.flakes.every((f) => !f.crystal));
  });

  it('is deterministic for a given seed', () => {
    const a = engine({}, 7);
    const b = engine({}, 7);
    a.resize(400, 300);
    b.resize(400, 300);
    run(a, 2);
    run(b, 2);
    assert.deepEqual(
      a.flakes.map((f) => [f.x, f.y]),
      b.flakes.map((f) => [f.x, f.y]),
    );
  });
});
