// Spatial communication — the share_observation pathway now carries a
// SharedSighting when the speaker had a threatening blob in view. These
// tests cover the threshold helpers and the (dx, dy) → compass conversion
// without spinning up the full engine.

import { describe, it, expect } from 'vitest';

import type { NearbyBlob } from '@/brains';
import {
  bearingFromVector,
  pickThreateningSighting,
  sightingPhrase,
} from '@/simulation';

function blob(partial: Partial<NearbyBlob> & { type: NearbyBlob['type'] }): NearbyBlob {
  return {
    dx: 0,
    dy: 0,
    distance: 5,
    vx: 0,
    vy: 0,
    radius: 10,
    intensity: 1,
    ...partial,
  };
}

describe('bearingFromVector', () => {
  it('maps cardinal directions to N/E/S/W', () => {
    expect(bearingFromVector(0, -5)).toBe('N');
    expect(bearingFromVector(5, 0)).toBe('E');
    expect(bearingFromVector(0, 5)).toBe('S');
    expect(bearingFromVector(-5, 0)).toBe('W');
  });
  it('maps intercardinal directions to NE/SE/SW/NW', () => {
    expect(bearingFromVector(3, -3)).toBe('NE');
    expect(bearingFromVector(3, 3)).toBe('SE');
    expect(bearingFromVector(-3, 3)).toBe('SW');
    expect(bearingFromVector(-3, -3)).toBe('NW');
  });
});

describe('pickThreateningSighting', () => {
  it('returns null when nearbyBlobs is empty', () => {
    expect(pickThreateningSighting([])).toBeNull();
    expect(pickThreateningSighting(undefined)).toBeNull();
  });
  it('returns null when only non-threatening blobs are in view', () => {
    const benign: NearbyBlob[] = [
      blob({ type: 'fog', intensity: 0.5 }),
      blob({ type: 'warm_front', intensity: 0.5 }),
      blob({ type: 'rain_band', intensity: 0.4 }), // below 0.7 threshold
    ];
    expect(pickThreateningSighting(benign)).toBeNull();
  });
  it('picks a storm at any intensity', () => {
    const blobs: NearbyBlob[] = [
      blob({ type: 'storm', intensity: 0.3, dx: -5, dy: 0 }),
    ];
    const sighting = pickThreateningSighting(blobs)!;
    expect(sighting).not.toBeNull();
    expect(sighting.type).toBe('storm');
    expect(sighting.bearing).toBe('W');
  });
  it('picks a high-intensity rain band but not a low-intensity one', () => {
    const high = pickThreateningSighting([blob({ type: 'rain_band', intensity: 0.9 })]);
    expect(high).not.toBeNull();
    const low = pickThreateningSighting([blob({ type: 'rain_band', intensity: 0.5 })]);
    expect(low).toBeNull();
  });
  it('reports approaching=true when blob velocity points toward agent', () => {
    // Blob is east of agent (dx=5), moving west (vx=-2). vx*dx + vy*dy = -10 < 0
    // ⇒ approaching.
    const approaching = pickThreateningSighting([
      blob({ type: 'storm', dx: 5, dy: 0, vx: -2, vy: 0 }),
    ])!;
    expect(approaching.approaching).toBe(true);
  });
  it('reports approaching=false when blob velocity points away', () => {
    const receding = pickThreateningSighting([
      blob({ type: 'storm', dx: 5, dy: 0, vx: 2, vy: 0 }),
    ])!;
    expect(receding.approaching).toBe(false);
  });
});

describe('sightingPhrase', () => {
  it('produces "approaching" copy when approaching=true', () => {
    const phrase = sightingPhrase({
      type: 'storm',
      bearing: 'W',
      distance: 12,
      approaching: true,
    });
    expect(phrase).toMatch(/storm/);
    expect(phrase).toMatch(/approaching/);
    expect(phrase).toMatch(/west/);
  });
  it('produces "sitting to" copy when not approaching', () => {
    const phrase = sightingPhrase({
      type: 'heatwave',
      bearing: 'S',
      distance: 8,
      approaching: false,
    });
    expect(phrase).toMatch(/heatwave/);
    expect(phrase).toMatch(/sitting/);
    expect(phrase).toMatch(/south/);
  });
});
