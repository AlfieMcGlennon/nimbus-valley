// Unit tests for the WeatherBlob spatial system. Verifies the math and
// the integration with ProceduralWeatherProvider — but commit-1 spawn
// logic is a stub, so we drive blobs in directly via the protected
// addBlob hook (subclassed for testability).

import { describe, it, expect } from 'vitest';

import {
  applyBlobToTile,
  blobBounds,
  blobWeightAt,
  clampToPhysicalLimits,
  PHYSICAL_LIMITS,
  snapshotBlob,
  tickBlob,
  type WeatherBlob,
} from '@/simulation/WeatherBlob';
import { ProceduralWeatherProvider } from '@/simulation/ProceduralWeatherProvider';

function makeBlob(overrides: Partial<WeatherBlob> = {}): WeatherBlob {
  return {
    id: 'b1',
    type: 'storm',
    x: 32,
    y: 32,
    vx: 0,
    vy: 0,
    radius: 10,
    intensity: 1,
    lifetime: 20,
    maxLifetime: 20,
    variables: {
      temperature: -5,
      precipitation: 0.8,
      pressure: -10,
      windSpeed: 8,
      humidity: 0.3,
    },
    ...overrides,
  };
}

describe('WeatherBlob — Gaussian falloff', () => {
  it('peaks at the centre and falls off with distance', () => {
    const blob = makeBlob();
    const wCentre = blobWeightAt(blob, blob.x, blob.y);
    const wEdge = blobWeightAt(blob, blob.x + blob.radius, blob.y);
    const wFar = blobWeightAt(blob, blob.x + blob.radius * 1.5, blob.y);
    expect(wCentre).toBeCloseTo(blob.intensity, 5);
    expect(wEdge).toBeLessThan(wCentre);
    expect(wEdge).toBeGreaterThan(0.1);
    expect(wFar).toBeLessThan(wEdge);
  });

  it('returns zero outside 2× radius', () => {
    const blob = makeBlob();
    const w = blobWeightAt(blob, blob.x + blob.radius * 2 + 1, blob.y);
    expect(w).toBe(0);
  });
});

describe('WeatherBlob — tickBlob movement and decay', () => {
  it('advances position by velocity each tick', () => {
    const blob = makeBlob({ vx: 2, vy: 1, lifetime: 100, maxLifetime: 100 });
    tickBlob(blob, 64, 64);
    expect(blob.x).toBeCloseTo(34, 5);
    expect(blob.y).toBeCloseTo(33, 5);
  });

  it('returns false when blob has left the map', () => {
    const blob = makeBlob({ x: -50, y: 32, vx: -10, vy: 0, radius: 5 });
    expect(tickBlob(blob, 64, 64)).toBe(false);
  });

  it('returns false when lifetime hits zero', () => {
    const blob = makeBlob({ lifetime: 1, maxLifetime: 1 });
    expect(tickBlob(blob, 64, 64)).toBe(false);
  });
});

describe('WeatherBlob — applyBlobToTile', () => {
  it('contributes signed deltas at centre, zero outside', () => {
    const blob = makeBlob();
    const tileAtCentre = {
      temperatureC: 20,
      precipitation: 0,
      pressureAnomalyHpa: 0,
      windSpeed: 3,
      humidity: 0.5,
    };
    applyBlobToTile(blob, blob.x, blob.y, tileAtCentre);
    expect(tileAtCentre.temperatureC).toBeCloseTo(15, 5); // 20 + (-5 * 1)
    expect(tileAtCentre.precipitation).toBeCloseTo(0.8, 5);
    expect(tileAtCentre.windSpeed).toBeCloseTo(11, 5);

    const tileFar = {
      temperatureC: 20,
      precipitation: 0,
      pressureAnomalyHpa: 0,
      windSpeed: 3,
      humidity: 0.5,
    };
    applyBlobToTile(blob, blob.x + 100, blob.y, tileFar);
    // Untouched.
    expect(tileFar.temperatureC).toBe(20);
    expect(tileFar.precipitation).toBe(0);
  });
});

describe('WeatherBlob — physical clamping', () => {
  it('clamps temperature, pressure, wind, humidity, precipitation', () => {
    const tile = {
      temperatureC: 100,
      precipitation: -1,
      pressureAnomalyHpa: 200,
      windSpeed: 999,
      humidity: 5,
    };
    clampToPhysicalLimits(tile);
    expect(tile.temperatureC).toBe(PHYSICAL_LIMITS.temperatureMaxC);
    expect(tile.precipitation).toBe(PHYSICAL_LIMITS.precipitationMin);
    expect(tile.pressureAnomalyHpa).toBe(PHYSICAL_LIMITS.pressureMaxHpa);
    expect(tile.windSpeed).toBe(PHYSICAL_LIMITS.windSpeedMax);
    expect(tile.humidity).toBe(PHYSICAL_LIMITS.humidityMax);
  });
});

describe('WeatherBlob — bounding box', () => {
  it('clips to map edges', () => {
    const blob = makeBlob({ x: 5, y: 5, radius: 10 });
    const bb = blobBounds(blob, 64, 64);
    expect(bb.xMin).toBe(0);
    expect(bb.yMin).toBe(0);
    expect(bb.xMax).toBe(25);
    expect(bb.yMax).toBe(25);
  });
});

describe('WeatherBlob — provider integration', () => {
  /** Test subclass exposes the protected addBlob hook and disables auto
   *  spawning so injected blobs are the only spatial features in play. */
  class TestableProvider extends ProceduralWeatherProvider {
    inject(blob: WeatherBlob): void {
      this.addBlob(blob);
    }
    protected override spawnBlobs(): void {
      // disabled for deterministic assertions
    }
  }

  it('influences per-tile weather after step', () => {
    const provider = new TestableProvider({
      width: 64,
      height: 64,
      seed: 12345,
      extremeEventRateScale: 0,
      ticksPerDay: 12,
    });
    // Prime the base state.
    provider.step(0, 'spring', 0);
    const baseTemp = provider.tileAt(32, 32).temperatureC;

    // Inject a strong cold blob centred on (32, 32).
    provider.inject({
      id: 'test',
      type: 'cold_front',
      x: 32,
      y: 32,
      vx: 0,
      vy: 0,
      radius: 10,
      intensity: 1,
      lifetime: 100,
      maxLifetime: 100,
      variables: {
        temperature: -10,
        precipitation: 0.5,
        pressure: -5,
        windSpeed: 4,
        humidity: 0.2,
      },
    });
    provider.step(1, 'spring', 0);
    const afterTemp = provider.tileAt(32, 32).temperatureC;
    expect(afterTemp).toBeLessThan(baseTemp - 5);
    // A tile far away from the blob's centre should be near the base value.
    const farTemp = provider.tileAt(0, 0).temperatureC;
    // Far tile is outside the 2*radius=20 cutoff, so it sees base only.
    expect(Math.abs(farTemp - baseTemp)).toBeLessThan(2);
  });

  it('blobs round-trip through snapshot/restore', () => {
    const provider = new TestableProvider({
      width: 32,
      height: 32,
      seed: 1,
      extremeEventRateScale: 0,
      ticksPerDay: 12,
    });
    provider.step(0, 'spring', 0);
    provider.inject({
      id: 'roundtrip',
      type: 'storm',
      x: 16,
      y: 16,
      vx: 1,
      vy: 0,
      radius: 8,
      intensity: 0.7,
      lifetime: 12,
      maxLifetime: 12,
      variables: {
        temperature: -3,
        precipitation: 0.8,
        pressure: -10,
        windSpeed: 8,
        humidity: 0.2,
      },
    });
    const snap = provider.toSnapshot();

    const restored = new TestableProvider({
      width: 32,
      height: 32,
      seed: 1,
      extremeEventRateScale: 0,
      ticksPerDay: 12,
    });
    restored.step(0, 'spring', 0);
    restored.restoreFromSnapshot(snap);

    const blobs = restored.activeBlobs();
    expect(blobs.length).toBe(1);
    expect(blobs[0]!.id).toBe('roundtrip');
    expect(blobs[0]!.x).toBe(16);
    expect(blobs[0]!.intensity).toBeCloseTo(0.7);
  });
});

describe('WeatherBlob — snapshotBlob', () => {
  it('produces a deep copy', () => {
    const original = {
      id: 'x',
      type: 'storm' as const,
      x: 1,
      y: 2,
      vx: 0,
      vy: 0,
      radius: 5,
      intensity: 1,
      lifetime: 10,
      maxLifetime: 10,
      variables: {
        temperature: -1,
        precipitation: 0.5,
        pressure: -3,
        windSpeed: 4,
        humidity: 0.1,
      },
    };
    const copy = snapshotBlob(original);
    copy.x = 999;
    copy.variables.temperature = 999;
    expect(original.x).toBe(1);
    expect(original.variables.temperature).toBe(-1);
  });
});
