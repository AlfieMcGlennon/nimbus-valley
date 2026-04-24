import { describe, it, expect } from 'vitest';

import { mulberry32, combineSeeds, hashInt, mean, stddev } from '@/utils';

describe('mulberry32', () => {
  it('produces identical sequences from identical seeds', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('produces different sequences from different seeds', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    let differences = 0;
    for (let i = 0; i < 100; i++) {
      if (a.next() !== b.next()) differences++;
    }
    expect(differences).toBeGreaterThan(90);
  });

  it('next() stays within [0, 1)', () => {
    const rng = mulberry32(123);
    for (let i = 0; i < 10_000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('nextInt respects inclusive bounds', () => {
    const rng = mulberry32(99);
    let sawMin = false;
    let sawMax = false;
    for (let i = 0; i < 2000; i++) {
      const v = rng.nextInt(3, 7);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
      if (v === 3) sawMin = true;
      if (v === 7) sawMax = true;
    }
    expect(sawMin).toBe(true);
    expect(sawMax).toBe(true);
  });

  it('nextGaussian has approximately zero mean and unit variance', () => {
    const rng = mulberry32(17);
    const samples: number[] = [];
    for (let i = 0; i < 20_000; i++) samples.push(rng.nextGaussian());
    expect(Math.abs(mean(samples))).toBeLessThan(0.05);
    expect(Math.abs(stddev(samples) - 1)).toBeLessThan(0.05);
  });

  it('fork produces an independent stream', () => {
    const parent = mulberry32(7);
    const child = parent.fork(0xdead_beef);
    const samplesParent: number[] = [];
    const samplesChild: number[] = [];
    for (let i = 0; i < 100; i++) {
      samplesParent.push(parent.next());
      samplesChild.push(child.next());
    }
    // Not equal (with overwhelming probability).
    expect(samplesParent).not.toEqual(samplesChild);
  });

  it('combineSeeds is deterministic and order-sensitive', () => {
    expect(combineSeeds(1, 2, 3)).toBe(combineSeeds(1, 2, 3));
    expect(combineSeeds(1, 2, 3)).not.toBe(combineSeeds(3, 2, 1));
    expect(hashInt(1)).not.toBe(hashInt(2));
  });
});
