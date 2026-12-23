import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { KITE_DENSITIES, KITE_WINDS } from '../../src/configuration/schema';
import { KITE_DESIGNS } from '../../src/kites/designs';
import { KiteEngine, type KiteEngineOptions } from '../../src/kites/engine';
import {
  KITE_DENSITY_PRESETS,
  KITE_QUALITY_PRESETS,
  KITE_WIND_PRESETS,
  targetKiteCount,
} from '../../src/kites/presets';
import { mulberry32 } from '../../src/snowfall/random';

const BASE: KiteEngineOptions = {
  wind: 'breeze',
  density: 'medium',
  speed: 1,
  maxKites: 14,
  maxParticles: 40,
  lohri: false,
  festive: false,
};

const W = 1000;
const H = 650;

function engine(patch: Partial<KiteEngineOptions> = {}, seed = 7, w = W, h = H): KiteEngine {
  const e = new KiteEngine({ ...BASE, ...patch }, mulberry32(seed));
  e.resize(w, h);
  return e;
}

function run(e: KiteEngine, seconds: number, fps = 60, each?: () => void): void {
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) {
    e.step(dt);
    each?.();
  }
}

function active(e: KiteEngine): number {
  return e.kites.filter((k) => !k.retiring).length;
}

describe('kite presets', () => {
  it('ships five distinct kite designs', () => {
    assert.equal(KITE_DESIGNS.length, 5);
    assert.equal(new Set(KITE_DESIGNS.map((d) => d.id)).size, 5);
    assert.equal(new Set(KITE_DESIGNS.map((d) => d.layout)).size, 5);
    for (const d of KITE_DESIGNS) {
      for (const c of [...d.colors, d.frame, d.tail]) {
        assert.match(c, /^#[0-9a-f]{6}$/, `${d.id} colour ${c}`);
      }
    }
  });

  it('wind levels get strictly faster, livelier and more tilted', () => {
    for (let i = 1; i < KITE_WINDS.length; i++) {
      const prev = KITE_WIND_PRESETS[KITE_WINDS[i - 1]!];
      const cur = KITE_WIND_PRESETS[KITE_WINDS[i]!];
      assert.ok(cur.drift > prev.drift, `${KITE_WINDS[i]} drift`);
      assert.ok(cur.wanderX > prev.wanderX, `${KITE_WINDS[i]} wander`);
      assert.ok(cur.tempo > prev.tempo, `${KITE_WINDS[i]} tempo`);
      assert.ok(cur.maxTilt > prev.maxTilt, `${KITE_WINDS[i]} tilt`);
    }
    // Even the strongest wind keeps a kite well short of lying on its side.
    assert.ok(KITE_WIND_PRESETS.windy.maxTilt < Math.PI / 6);
  });

  it('density maximums match the documented ranges', () => {
    assert.deepEqual(KITE_DENSITY_PRESETS.low, { min: 3, max: 5 });
    assert.deepEqual(KITE_DENSITY_PRESETS.medium, { min: 6, max: 9 });
    assert.deepEqual(KITE_DENSITY_PRESETS.high, { min: 10, max: 14 });
  });

  it('target count stays inside the density range in a full-size scene', () => {
    for (const density of KITE_DENSITIES) {
      const { min, max } = KITE_DENSITY_PRESETS[density];
      const n = targetKiteCount(1200, 800, density, 14);
      assert.ok(n >= min && n <= max, `${density}: ${n}`);
    }
  });

  it('target count shrinks for small scenes, respects the cap and handles empty scenes', () => {
    assert.ok(targetKiteCount(300, 220, 'high', 14) <= 5);
    assert.ok(targetKiteCount(300, 220, 'high', 14) >= 1);
    assert.equal(targetKiteCount(1200, 800, 'high', 6), 6);
    assert.equal(targetKiteCount(0, 800, 'high', 14), 0);
    assert.equal(targetKiteCount(1200, 800, 'high', 0), 0);
  });

  it('lower quality tiers never fly more kites or particles', () => {
    const { high, balanced, low } = KITE_QUALITY_PRESETS;
    assert.ok(high.maxKites >= balanced.maxKites && balanced.maxKites >= low.maxKites);
    assert.ok(high.maxParticles >= balanced.maxParticles && balanced.maxParticles >= low.maxParticles);
    assert.ok(low.backgroundFps <= balanced.backgroundFps);
  });
});

describe('KiteEngine', () => {
  it('fills the sky to the target count on first resize', () => {
    const e = engine();
    assert.equal(e.kites.length, e.targetCount());
    assert.ok(e.kites.length >= 6 && e.kites.length <= 9);
    for (const k of e.kites) {
      assert.equal(k.fade, 1);
      assert.ok(k.x > -k.size * 2 && k.x < W + k.size * 2);
      assert.ok(k.y > 0 && k.y < H * 0.75, `kite stays above the rooftops (${k.y})`);
    }
  });

  it('is deterministic for a given seed', () => {
    const a = engine({}, 99);
    const b = engine({}, 99);
    run(a, 20);
    run(b, 20);
    assert.deepEqual(
      a.kites.map((k) => [k.id, k.x, k.y, k.rotation]),
      b.kites.map((k) => [k.id, k.x, k.y, k.rotation]),
    );
  });

  it('never teleports: every kite moves a small distance per frame', () => {
    for (const wind of KITE_WINDS) {
      const e = engine({ wind, density: 'high' }, 3);
      const last = new Map<number, { x: number; y: number }>();
      let worst = 0;
      run(e, 240, 60, () => {
        for (const k of e.kites) {
          const p = last.get(k.id);
          if (p) {
            worst = Math.max(worst, Math.hypot(k.x - p.x, k.y - p.y));
          }
          last.set(k.id, { x: k.x, y: k.y });
        }
      });
      // 60 fps: even "windy" stays under ~2.5 px per frame (150 px/s).
      assert.ok(worst < 2.5, `${wind}: jumped ${worst.toFixed(2)} px in one frame`);
    }
  });

  it('keeps every kite finite, in the flying band and gently tilted', () => {
    for (const wind of KITE_WINDS) {
      const e = engine({ wind, density: 'high' }, 11);
      const limit = KITE_WIND_PRESETS[wind].maxTilt * 1.25;
      run(e, 300, 40, () => {
        for (const k of e.kites) {
          assert.ok(Number.isFinite(k.x) && Number.isFinite(k.y) && Number.isFinite(k.rotation));
          assert.ok(k.y > -k.size && k.y < H * 0.78, `${wind}: y ${k.y}`);
          assert.ok(Math.abs(k.rotation) <= limit, `${wind}: tilt ${k.rotation}`);
        }
      });
    }
  });

  it('stronger wind carries kites faster', () => {
    const travelled = (wind: (typeof KITE_WINDS)[number]): number => {
      const e = engine({ wind }, 5);
      let total = 0;
      const last = new Map<number, number>();
      run(e, 60, 60, () => {
        for (const k of e.kites) {
          const p = last.get(k.id);
          if (p !== undefined) {
            total += Math.abs(k.x - p);
          }
          last.set(k.id, k.x);
        }
      });
      return total;
    };
    const calm = travelled('calm');
    const breeze = travelled('breeze');
    const windy = travelled('windy');
    assert.ok(calm < breeze && breeze < windy, `${calm} < ${breeze} < ${windy}`);
  });

  it('kites do not all move alike', () => {
    const e = engine({ density: 'high' }, 21);
    run(e, 5);
    const before = new Map(e.kites.map((k) => [k.id, { x: k.x, y: k.y }]));
    run(e, 2);
    const velocities = e.kites
      .filter((k) => before.has(k.id))
      .map((k) => ({ vx: k.x - before.get(k.id)!.x, vy: k.y - before.get(k.id)!.y }));
    const vxs = velocities.map((v) => v.vx);
    const spread = Math.max(...vxs) - Math.min(...vxs);
    assert.ok(spread > 4, `horizontal speeds differ (spread ${spread.toFixed(1)} px over 2 s)`);
    assert.ok(velocities.some((v) => v.vy > 0.3) && velocities.some((v) => v.vy < -0.3), 'some climb while others sink');
  });

  it('changes altitude occasionally and smoothly', () => {
    const e = engine({ wind: 'windy' }, 13);
    const first = new Map(e.kites.map((k) => [k.id, k.altitudeTarget]));
    let maxAltitudeStep = 0;
    const lastAlt = new Map<number, number>();
    run(e, 40, 60, () => {
      for (const k of e.kites) {
        const p = lastAlt.get(k.id);
        if (p !== undefined) {
          maxAltitudeStep = Math.max(maxAltitudeStep, Math.abs(k.altitude - p));
        }
        lastAlt.set(k.id, k.altitude);
      }
    });
    const retargeted = e.kites.filter((k) => first.has(k.id) && first.get(k.id) !== k.altitudeTarget).length;
    assert.ok(retargeted > 0, 'at least one kite chose a new altitude');
    assert.ok(maxAltitudeStep < 0.004, `altitude eases (largest step ${maxAltitudeStep})`);
  });

  it('kites leave past one edge and new ones enter from beyond the other, faded in', () => {
    const e = engine({ wind: 'windy' }, 17);
    const original = new Set(e.kites.map((k) => k.id));
    const entered: { x: number; fade: number }[] = [];
    const seen = new Set(original);
    run(e, 400, 30, () => {
      for (const k of e.kites) {
        if (!seen.has(k.id)) {
          seen.add(k.id);
          entered.push({ x: k.baseX, fade: k.fade });
        }
      }
    });
    assert.ok(entered.length > 0, 'new kites arrived');
    for (const k of entered) {
      assert.ok(k.x < 0 || k.x > W, `new kite starts off-screen (x=${k.x})`);
      assert.ok(k.fade < 0.2, 'new kite starts faded out');
    }
    assert.ok(e.kites.some((k) => !original.has(k.id)));
    // The population stays near its target instead of draining or piling up.
    assert.ok(active(e) >= e.targetCount() - 3 && active(e) <= e.targetCount());
  });

  it('arrivals are staggered, never a cluster', () => {
    const e = engine({ density: 'high' }, 23);
    e.kites.length = 0;
    const arrivals: number[] = [];
    let known = 0;
    run(e, 30, 60, () => {
      if (e.kites.length > known) {
        arrivals.push(e.time);
      }
      known = e.kites.length;
    });
    assert.ok(arrivals.length >= 3);
    for (let i = 1; i < arrivals.length; i++) {
      assert.ok(arrivals[i]! - arrivals[i - 1]! >= 2, 'at least two seconds between arrivals');
    }
  });

  it('density changes retire or add kites gradually', () => {
    const e = engine({ density: 'high' }, 29);
    const many = e.kites.length;
    e.configure({ density: 'low' });
    e.step(1 / 60);
    assert.equal(e.kites.length, many, 'nothing pops out in one frame');
    assert.ok(e.kites.some((k) => k.retiring));
    run(e, 4);
    assert.ok(e.kites.length <= KITE_DENSITY_PRESETS.low.max);
    e.configure({ density: 'high' });
    run(e, 60);
    assert.ok(active(e) > KITE_DENSITY_PRESETS.low.max, 'the sky fills up again');
  });

  it('the quality cap limits the number of kites', () => {
    const e = engine({ density: 'high', maxKites: 6 }, 31);
    run(e, 30);
    assert.ok(e.kites.length <= 6);
  });

  it('the speed setting scales the pace of the whole scene', () => {
    const slow = engine({ speed: 0.25 }, 37);
    const fast = engine({ speed: 2 }, 37);
    run(slow, 10);
    run(fast, 10);
    assert.ok(Math.abs(fast.time - slow.time * 8) < 0.01);
  });

  it('resize keeps kites in place proportionally and refreshes their size', () => {
    const e = engine({}, 41);
    run(e, 3);
    const before = e.kites.map((k) => ({ id: k.id, fx: k.baseX / W, size: k.size }));
    e.resize(W / 2, H / 2);
    for (const b of before) {
      const k = e.kites.find((kite) => kite.id === b.id)!;
      assert.ok(Math.abs(k.baseX / (W / 2) - b.fx) < 1e-9);
      assert.ok(k.size < b.size);
    }
    run(e, 5);
    assert.ok(e.kites.length <= e.targetCount() + before.length);
  });

  it('a zero-sized scene is inert', () => {
    const e = new KiteEngine(BASE, mulberry32(1));
    e.step(1);
    assert.equal(e.kites.length, 0);
    assert.equal(e.time, 0);
    assert.equal(e.targetCount(), 0);
  });

  it('long pauses do not cause a jump', () => {
    const e = engine({}, 43);
    const before = e.kites.map((k) => k.x);
    e.step(30);
    e.kites.forEach((k, i) => assert.ok(Math.abs(k.x - before[i]!) < 12));
  });

  it('Lohri favours the celebration kite; Patangbazi keeps it rare', () => {
    const count = (lohri: boolean): number => {
      const e = engine({ lohri, wind: 'windy', speed: 2 }, 47);
      const designs = new Map<number, number>();
      const seen = new Set<number>();
      run(e, 900, 20, () => {
        for (const k of e.kites) {
          if (!seen.has(k.id)) {
            seen.add(k.id);
            designs.set(k.design, (designs.get(k.design) ?? 0) + 1);
          }
        }
      });
      return (designs.get(4) ?? 0) / seen.size;
    };
    assert.ok(count(true) > count(false) * 2);
  });

  it('festive effects add a bounded number of embers and sparks, and stop when turned off', () => {
    const e = engine({ lohri: true, festive: true, maxParticles: 40 }, 53);
    let peak = 0;
    let sawSpark = false;
    run(e, 60, 30, () => {
      peak = Math.max(peak, e.particles.length);
      sawSpark ||= e.particles.some((p) => p.kind === 'spark');
    });
    assert.ok(peak > 0 && peak <= 40, `particles stay within the cap (peak ${peak})`);
    assert.ok(sawSpark, 'an occasional spark burst happened');
    e.configure({ festive: false });
    assert.equal(e.particles.length, 0);
    run(e, 20);
    assert.equal(e.particles.length, 0);
  });

  it('Patangbazi has no particles at all', () => {
    const e = engine({}, 59);
    run(e, 60, 30, () => assert.equal(e.particles.length, 0));
  });

  it('hit testing finds the kite under a point and nothing in empty sky', () => {
    const e = engine({}, 61);
    const k = e.kites[e.kites.length - 1]!;
    assert.equal(e.hitTest(k.x, k.y)?.id, k.id);
    assert.equal(e.hitTest(-500, -500), undefined);
  });

  it('a click celebration is brief, bounded and leaves the kite flying', () => {
    const e = engine({}, 67);
    const k = e.kites[0]!;
    assert.equal(e.celebrate(k.id), true);
    assert.equal(e.celebrate(k.id), false, 'no stacking while one is running');
    assert.equal(e.celebrate(123456), false);
    const confetti = e.particles.filter((p) => p.kind === 'confetti').length;
    assert.ok(confetti >= 6 && confetti <= 14);
    let worstTilt = 0;
    run(e, 3, 60, () => {
      worstTilt = Math.max(worstTilt, Math.abs(k.rotation));
    });
    assert.ok(worstTilt < 0.75, `the wobble stays controlled (${worstTilt})`);
    assert.equal(k.celebration, -1, 'the celebration ended');
    assert.equal(e.particles.length, 0, 'the confetti is gone');
    assert.ok(e.kites.includes(k));
  });
});
