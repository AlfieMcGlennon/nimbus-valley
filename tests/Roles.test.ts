import { describe, it, expect } from 'vitest';

import {
  RoleTracker,
  ROLE_DOMINANCE_FLOOR,
  ROLE_MIN_SAMPLES,
  aggregateRoleShares,
} from '@/simulation';

describe('Roles (v3D)', () => {
  it('returns generalist before the minimum sample count is reached', () => {
    const t = new RoleTracker();
    for (let i = 0; i < ROLE_MIN_SAMPLES - 1; i++) {
      t.record({ kind: 'plant' });
    }
    expect(t.currentRole()).toBe('generalist');
  });

  it('crystallises Farmer when planting + harvesting dominate', () => {
    const t = new RoleTracker();
    for (let i = 0; i < 60; i++) {
      t.record({ kind: i % 2 === 0 ? 'plant' : 'harvest' });
    }
    // A scattering of unrelated actions should still leave Farmer dominant.
    for (let i = 0; i < 20; i++) {
      t.record({ kind: 'rest' });
      t.record({ kind: 'eat' });
    }
    expect(t.currentRole()).toBe('farmer');
  });

  it('classifies wood-gather as Builder, food-gather as Farmer', () => {
    const wood = new RoleTracker();
    const food = new RoleTracker();
    for (let i = 0; i < 60; i++) {
      wood.record({ kind: 'gather', resource: 'wood' });
      food.record({ kind: 'gather', resource: 'food' });
    }
    expect(wood.currentRole()).toBe('builder');
    expect(food.currentRole()).toBe('farmer');
  });

  it('falls back to generalist when no category clears the dominance floor', () => {
    const t = new RoleTracker();
    // Even split across multiple roles → no role clears 30%.
    for (let i = 0; i < 60; i++) {
      t.record({ kind: 'plant' });        // farmer
      t.record({ kind: 'build', building: 'house' }); // builder
      t.record({ kind: 'research' });     // scholar
      t.record({ kind: 'read_instrument' }); // weather_watcher
      t.record({ kind: 'share_observation', targetAgentId: 0 }); // communicator
    }
    // Every category gets ~20% — below the floor.
    expect(t.currentRole()).toBe('generalist');
    expect(ROLE_DOMINANCE_FLOOR).toBeGreaterThanOrEqual(0.25);
  });

  it('respects the rolling window — older actions roll off', () => {
    const t = new RoleTracker(50);
    // First 50 ticks: pure researcher.
    for (let i = 0; i < 50; i++) {
      t.record({ kind: 'research' });
    }
    expect(t.currentRole()).toBe('scholar');
    // Next 50 ticks: pure farmer. The old researcher entries should age out.
    for (let i = 0; i < 50; i++) {
      t.record({ kind: 'plant' });
    }
    expect(t.currentRole()).toBe('farmer');
  });

  it('shares() distributes weight including a generalist remainder', () => {
    const t = new RoleTracker();
    // 60 plant + 60 idle (rest) → farmer ~50%, generalist ~50%.
    for (let i = 0; i < 60; i++) t.record({ kind: 'plant' });
    for (let i = 0; i < 60; i++) t.record({ kind: 'rest' });
    const s = t.shares();
    const sum = Object.values(s).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 5);
    expect(s.farmer).toBeGreaterThan(0.4);
    expect(s.generalist).toBeGreaterThan(0.4);
  });

  it('aggregateRoleShares averages across trackers', () => {
    const a = new RoleTracker();
    const b = new RoleTracker();
    for (let i = 0; i < 60; i++) a.record({ kind: 'plant' });
    for (let i = 0; i < 60; i++) b.record({ kind: 'research' });
    const agg = aggregateRoleShares([a, b]);
    expect(agg.farmer).toBeGreaterThan(0);
    expect(agg.scholar).toBeGreaterThan(0);
    // Each tracker contributes equally → farmer ≈ scholar.
    expect(Math.abs(agg.farmer - agg.scholar)).toBeLessThan(0.05);
  });

  it('handles the empty-tracker case without dividing by zero', () => {
    const t = new RoleTracker();
    expect(t.currentRole()).toBe('generalist');
    const s = t.shares();
    expect(s.generalist).toBe(1);
    const agg = aggregateRoleShares([]);
    const sum = Object.values(agg).reduce((a, b) => a + b, 0);
    expect(sum).toBe(0);
  });
});
