import { describe, it, expect } from 'vitest';

import { Mlp } from '@/brains/nn/Mlp';
import { mulberry32 } from '@/utils';

describe('Mlp', () => {
  it('forward output matches declared output dimensions', () => {
    const mlp = new Mlp({ input: 6, hidden1: 8, hidden2: 8, output: 3 }, mulberry32(1));
    const y = mlp.forward(new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]));
    expect(y.length).toBe(3);
    for (const v of y) expect(Number.isFinite(v)).toBe(true);
  });

  it('SGD reduces MSE on a scalar regression target (y = x1 + 2 x2)', () => {
    const mlp = new Mlp({ input: 2, hidden1: 16, hidden2: 16, output: 1 }, mulberry32(99));
    const rng = mulberry32(5);
    const target = new Float32Array(1);

    // Measure starting loss on a held-out pair.
    const xStart = new Float32Array([0.3, 0.7]);
    target[0] = 0.3 + 2 * 0.7;
    const lossStart = (() => {
      const y = mlp.forward(xStart);
      const e = y[0]! - target[0]!;
      return e * e;
    })();

    const x = new Float32Array(2);
    for (let step = 0; step < 2000; step++) {
      x[0] = rng.nextFloat(-1, 1);
      x[1] = rng.nextFloat(-1, 1);
      target[0] = x[0]! + 2 * x[1]!;
      mlp.trainStep(x, target, 0.03);
    }

    const y = mlp.forward(xStart);
    const lossEnd = (y[0]! - (0.3 + 2 * 0.7)) ** 2;
    expect(lossEnd).toBeLessThan(lossStart);
    // Reasonable precision expected given the problem is trivial.
    expect(lossEnd).toBeLessThan(0.05);
  });

  it('snapshot round-trips weights', () => {
    const a = new Mlp({ input: 3, hidden1: 4, hidden2: 4, output: 2 }, mulberry32(7));
    const snap = a.toSnapshot();
    const b = new Mlp({ input: 3, hidden1: 4, hidden2: 4, output: 2 }, mulberry32(8));
    b.restoreFromSnapshot(snap);

    const x = new Float32Array([0.1, -0.5, 0.7]);
    const ya = a.forward(x);
    const yb = b.forward(x);
    for (let i = 0; i < ya.length; i++) expect(ya[i]).toBeCloseTo(yb[i]!, 6);
  });

  it('rejects mismatched input size', () => {
    const mlp = new Mlp({ input: 4, hidden1: 4, hidden2: 4, output: 1 }, mulberry32(1));
    expect(() => mlp.forward(new Float32Array([1, 2, 3]))).toThrow();
  });
});
