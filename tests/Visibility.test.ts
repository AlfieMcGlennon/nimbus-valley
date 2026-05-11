// Spatial visibility — the perception radius an agent has over the
// WeatherBlob layer. Tier 0 sees almost nothing; instruments widen the
// window; observation networks and satellites approach the full grid.

import { describe, it, expect } from 'vitest';

import { BLOB_VISIBILITY_BY_NODE, blobVisibilityRadius } from '@/simulation';

describe('Visibility — blob radius by tech node', () => {
  it('untouched community (innate only) sees a single tile', () => {
    expect(blobVisibilityRadius(new Set(['innate']))).toBe(1);
  });

  it('empty set defaults to 1 (no instruments == no spatial sight)', () => {
    expect(blobVisibilityRadius(new Set())).toBe(1);
  });

  it('thermometer extends visibility to a small instrument radius', () => {
    const r = blobVisibilityRadius(new Set(['innate', 'thermometer']));
    expect(r).toBeGreaterThan(1);
    expect(r).toBeLessThan(10);
  });

  it('signal_tower turns the agent into a remote-sensing platform', () => {
    const thermometerOnly = blobVisibilityRadius(new Set(['innate', 'thermometer']));
    const signal = blobVisibilityRadius(
      new Set(['innate', 'thermometer', 'precipwind', 'communication', 'signal_tower']),
    );
    expect(signal).toBeGreaterThan(thermometerOnly);
    expect(signal).toBeGreaterThanOrEqual(18);
  });

  it('omniscience reveals the entire grid', () => {
    const all = new Set([
      'innate', 'thermometer', 'precipwind', 'barometer', 'station',
      'communication', 'signal_tower', 'observation_network',
      'spatial_coverage', 'circulation_maps', 'numerical_prediction',
      'omniscience',
    ]);
    expect(blobVisibilityRadius(all)).toBeGreaterThanOrEqual(1024);
  });

  it('community visibility is the MAX across all unlocked nodes', () => {
    // Even if a strange path unlocks a wide node before the narrow ones,
    // the wider node still wins.
    const wideThenNarrow = blobVisibilityRadius(
      new Set(['innate', 'signal_tower', 'thermometer']),
    );
    const narrow = blobVisibilityRadius(new Set(['innate', 'thermometer']));
    expect(wideThenNarrow).toBeGreaterThan(narrow);
  });

  it('every tech node has a visibility entry', () => {
    // Sanity: if a new node is added to TechTree.ts but not to
    // BLOB_VISIBILITY_BY_NODE, that should be a deliberate choice. This
    // test surfaces the omission without forcing every node to be in
    // the map — but the existing core nodes should all map.
    const coreNodes = ['innate', 'thermometer', 'precipwind', 'barometer',
                       'station', 'communication', 'signal_tower',
                       'observation_network', 'omniscience'];
    for (const node of coreNodes) {
      expect(BLOB_VISIBILITY_BY_NODE[node as keyof typeof BLOB_VISIBILITY_BY_NODE]).toBeDefined();
    }
  });

  it('node visibility values are monotonically non-decreasing along the canonical path', () => {
    const path = [
      ['innate'],
      ['innate', 'thermometer'],
      ['innate', 'thermometer', 'precipwind'],
      ['innate', 'thermometer', 'precipwind', 'station'],
      ['innate', 'thermometer', 'precipwind', 'station', 'communication'],
      ['innate', 'thermometer', 'precipwind', 'station', 'communication', 'signal_tower'],
      ['innate', 'thermometer', 'precipwind', 'station', 'communication', 'signal_tower', 'observation_network'],
    ];
    let last = 0;
    for (const nodes of path) {
      const r = blobVisibilityRadius(new Set(nodes));
      expect(r).toBeGreaterThanOrEqual(last);
      last = r;
    }
  });
});
