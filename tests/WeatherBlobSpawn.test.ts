// Tests for the spatial spawn pipeline: type weights, regime steering,
// seasonal filters, and the long-run integration of the provider building
// up a steady-state blob population.

import { describe, it, expect } from 'vitest';

import {
  BASE_SPAWN_CHANCE_PER_EDGE,
  buildBlob,
  passesSeasonalFilter,
  pickBlobType,
  placeAtEdge,
  regimeToSpawn,
} from '@/simulation/WeatherBlobSpawn';
import { ProceduralWeatherProvider } from '@/simulation/ProceduralWeatherProvider';
import { mulberry32 } from '@/utils';

describe('WeatherBlobSpawn — type distribution', () => {
  it('matches the spec weights within sampling tolerance', () => {
    const rng = mulberry32(42);
    const counts: Record<string, number> = {};
    const N = 10000;
    for (let i = 0; i < N; i++) {
      const t = pickBlobType(rng);
      counts[t] = (counts[t] ?? 0) + 1;
    }
    // Loose tolerance — we only need the ordering / ballpark right.
    expect((counts.rain_band ?? 0) / N).toBeGreaterThan(0.30);
    expect((counts.rain_band ?? 0) / N).toBeLessThan(0.40);
    expect((counts.storm ?? 0) / N).toBeGreaterThan(0.10);
    expect((counts.storm ?? 0) / N).toBeLessThan(0.20);
    expect((counts.fog ?? 0) / N).toBeGreaterThan(0.02);
    expect((counts.fog ?? 0) / N).toBeLessThan(0.08);
  });
});

describe('WeatherBlobSpawn — regime steering', () => {
  it('westerly produces eastward velocity', () => {
    const rng = mulberry32(1);
    for (let i = 0; i < 50; i++) {
      const out = regimeToSpawn('westerly', rng);
      expect(out.edge).toBe('west');
      expect(out.vx).toBeGreaterThan(1);
      expect(Math.abs(out.vy)).toBeLessThan(1);
    }
  });
  it('blocked produces near-zero velocity from centre', () => {
    const rng = mulberry32(1);
    for (let i = 0; i < 30; i++) {
      const out = regimeToSpawn('blocked', rng);
      expect(out.edge).toBe('centre');
      expect(Math.hypot(out.vx, out.vy)).toBeLessThan(0.5);
    }
  });
  it('SW regime moves NE, NW regime moves SE', () => {
    const rng = mulberry32(1);
    const sw = regimeToSpawn('southwesterly', rng);
    expect(sw.vx).toBeGreaterThan(0);
    expect(sw.vy).toBeLessThan(0);
    const nw = regimeToSpawn('northwesterly', rng);
    expect(nw.vx).toBeGreaterThan(0);
    expect(nw.vy).toBeGreaterThan(0);
  });
});

describe('WeatherBlobSpawn — placeAtEdge', () => {
  it('westerly spawns are off the west edge', () => {
    const rng = mulberry32(1);
    const pos = placeAtEdge('west', 12, 64, 64, rng);
    expect(pos.x).toBeLessThan(0);
    expect(pos.y).toBeGreaterThanOrEqual(0);
    expect(pos.y).toBeLessThanOrEqual(64);
  });
  it('centre spawns land inside the map', () => {
    const rng = mulberry32(1);
    for (let i = 0; i < 50; i++) {
      const pos = placeAtEdge('centre', 10, 64, 64, rng);
      expect(pos.x).toBeGreaterThan(0);
      expect(pos.x).toBeLessThan(64);
      expect(pos.y).toBeGreaterThan(0);
      expect(pos.y).toBeLessThan(64);
    }
  });
});

describe('WeatherBlobSpawn — seasonal filter', () => {
  it('fog only spawns at night, never in summer', () => {
    expect(passesSeasonalFilter('fog', 'summer', true)).toBe(false);
    expect(passesSeasonalFilter('fog', 'autumn', false)).toBe(false);
    expect(passesSeasonalFilter('fog', 'autumn', true)).toBe(true);
    expect(passesSeasonalFilter('fog', 'winter', true)).toBe(true);
  });
  it('heatwave never spawns in winter', () => {
    expect(passesSeasonalFilter('heatwave', 'winter', false)).toBe(false);
    expect(passesSeasonalFilter('heatwave', 'summer', false)).toBe(true);
  });
  it('drought_dome never spawns in winter', () => {
    expect(passesSeasonalFilter('drought_dome', 'winter', false)).toBe(false);
    expect(passesSeasonalFilter('drought_dome', 'summer', false)).toBe(true);
  });
});

describe('WeatherBlobSpawn — buildBlob', () => {
  it('storm has the expected variable signature', () => {
    const rng = mulberry32(7);
    const blob = buildBlob('storm', 'b', { x: 0, y: 0 }, { vx: 2, vy: 0 }, rng);
    expect(blob.type).toBe('storm');
    expect(blob.radius).toBeGreaterThanOrEqual(15);
    expect(blob.radius).toBeLessThanOrEqual(25);
    expect(blob.lifetime).toBeGreaterThanOrEqual(5);
    expect(blob.lifetime).toBeLessThanOrEqual(10);
    expect(blob.variables.precipitation).toBeGreaterThan(0.6);
    expect(blob.variables.temperature).toBeLessThan(0);
    expect(blob.variables.windSpeed).toBeGreaterThan(7);
  });
  it('drought_dome has positive pressure and negative precip contribution', () => {
    const rng = mulberry32(7);
    const blob = buildBlob('drought_dome', 'd', { x: 0, y: 0 }, { vx: 0, vy: 0 }, rng);
    expect(blob.variables.pressure).toBeGreaterThan(0);
    expect(blob.variables.precipitation).toBeLessThan(0);
    expect(blob.variables.temperature).toBeGreaterThan(0);
  });
});

describe('WeatherBlobSpawn — long-run provider integration', () => {
  it('builds up a non-trivial blob population over 200 ticks', () => {
    const provider = new ProceduralWeatherProvider({
      width: 64,
      height: 64,
      seed: 99,
      extremeEventRateScale: 1,
      ticksPerDay: 12,
    });
    const samples: number[] = [];
    for (let t = 0; t < 200; t++) {
      provider.step(t, 'spring', t / 200);
      samples.push(provider.activeBlobs().length);
    }
    const max = Math.max(...samples);
    const meanLatter = samples.slice(100).reduce((a, b) => a + b, 0) / 100;
    // After warm-up we expect at least a few simultaneous blobs on average.
    expect(max).toBeGreaterThanOrEqual(2);
    expect(meanLatter).toBeGreaterThan(0.5);
  });
  it('blob spawn rate respects the per-edge base chance approximately', () => {
    // Sanity: with chance 0.03, over 1000 ticks we expect ~30 spawns.
    // Allow generous slop because rejected (seasonal-filter) rolls drop the
    // realised rate.
    const provider = new ProceduralWeatherProvider({
      width: 64,
      height: 64,
      seed: 1234,
      extremeEventRateScale: 1,
      ticksPerDay: 12,
    });
    let everSpawned = 0;
    let lastIds = new Set<string>();
    for (let t = 0; t < 1000; t++) {
      provider.step(t, 'spring', 0.5);
      const cur = new Set(provider.activeBlobs().map((b) => b.id));
      for (const id of cur) {
        if (!lastIds.has(id)) everSpawned += 1;
      }
      lastIds = cur;
    }
    // At BASE_SPAWN_CHANCE_PER_EDGE = 0.03, 1000 rolls → ~30 spawns. Account
    // for seasonal/night filters and pick rejections.
    expect(BASE_SPAWN_CHANCE_PER_EDGE).toBeCloseTo(0.03, 5);
    expect(everSpawned).toBeGreaterThan(10);
    expect(everSpawned).toBeLessThan(80);
  });
});
