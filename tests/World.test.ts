import { describe, it, expect } from 'vitest';

import { World, TERRAIN_TYPES, type TerrainType } from '@/simulation';

describe('World terrain generation', () => {
  it('is deterministic for a given seed', () => {
    const a = new World({ width: 64, height: 64, seed: 12345 });
    const b = new World({ width: 64, height: 64, seed: 12345 });
    expect(a.toSnapshot().terrain).toEqual(b.toSnapshot().terrain);
    expect(a.toSnapshot().elevation).toEqual(b.toSnapshot().elevation);
  });

  it('produces different maps for different seeds', () => {
    const a = new World({ width: 64, height: 64, seed: 1 });
    const b = new World({ width: 64, height: 64, seed: 2 });
    const sameTiles = a
      .toSnapshot()
      .terrain.filter((t, i) => b.toSnapshot().terrain[i] === t).length;
    expect(sameTiles).toBeLessThan(64 * 64);
  });

  it('classifies every tile as a valid terrain type', () => {
    const world = new World({ width: 64, height: 64, seed: 7 });
    const valid = new Set<TerrainType>(TERRAIN_TYPES);
    world.terrainView.inBounds(0, 0);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        expect(valid.has(world.terrainAt(x, y))).toBe(true);
      }
    }
  });

  it('produces a plausible mix of terrain types', () => {
    const world = new World({ width: 64, height: 64, seed: 42 });
    const hist = world.terrainHistogram();
    const total = 64 * 64;
    // Sanity bounds: every type should appear, none should dominate (>80%).
    for (const kind of TERRAIN_TYPES) {
      expect(hist[kind]).toBeGreaterThan(0);
      expect(hist[kind]).toBeLessThan(total * 0.8);
    }
    // Sum should be total.
    const sum = Object.values(hist).reduce((a, b) => a + b, 0);
    expect(sum).toBe(total);
  });

  it('rejects non-square dimensions', () => {
    expect(() => new World({ width: 32, height: 64, seed: 1 })).toThrow();
  });

  it('elevation and moisture views are in [0,1]', () => {
    const world = new World({ width: 64, height: 64, seed: 99 });
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const e = world.elevationAt(x, y);
        const m = world.moistureAt(x, y);
        expect(e).toBeGreaterThanOrEqual(0);
        expect(e).toBeLessThanOrEqual(1);
        expect(m).toBeGreaterThanOrEqual(0);
        expect(m).toBeLessThanOrEqual(1);
      }
    }
  });
});
