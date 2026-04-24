// Seedable pseudo-random number generator.
//
// Mulberry32 — 32-bit state, fast, high statistical quality for non-crypto use.
// Public domain (Tommy Ettinger). We use it everywhere the simulation needs
// randomness so that any run is exactly reproducible from its seed.
//
// Why not Math.random? Math.random is not seedable across environments.
// Reproducibility is a hard requirement: replays, save/load, and research
// experiments must produce identical outputs given identical input seeds.

export interface Rng {
  /** Returns a float in [0, 1). */
  next(): number;
  /** Returns an integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number;
  /** Returns a float in [min, max). */
  nextFloat(min: number, max: number): number;
  /** Normal(0, 1) sample via Box-Muller. */
  nextGaussian(): number;
  /** Bernoulli draw — true with probability p. */
  chance(p: number): boolean;
  /** Fork a child RNG so a subsystem has its own stream independent of parent draws. */
  fork(streamSalt: number): Rng;
}

export function mulberry32(seed: number): Rng {
  // Normalise to 32-bit unsigned so negative / fractional / >2^32 seeds are accepted.
  let state = (seed | 0) >>> 0;
  // Lazy second sample for Box-Muller.
  let gaussianSpare: number | null = null;

  const next = (): number => {
    state = (state + 0x6d2b_79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000;
  };

  const rng: Rng = {
    next,
    nextInt(min, max) {
      if (max < min) [min, max] = [max, min];
      return Math.floor(next() * (max - min + 1)) + min;
    },
    nextFloat(min, max) {
      return next() * (max - min) + min;
    },
    nextGaussian() {
      if (gaussianSpare !== null) {
        const g = gaussianSpare;
        gaussianSpare = null;
        return g;
      }
      // Box-Muller: two uniforms in (0, 1) -> two independent normals.
      let u1 = 0;
      let u2 = 0;
      // Resample zeros so log() is finite.
      while (u1 === 0) u1 = next();
      while (u2 === 0) u2 = next();
      const mag = Math.sqrt(-2 * Math.log(u1));
      const z0 = mag * Math.cos(2 * Math.PI * u2);
      const z1 = mag * Math.sin(2 * Math.PI * u2);
      gaussianSpare = z1;
      return z0;
    },
    chance(p) {
      return next() < p;
    },
    fork(streamSalt) {
      return mulberry32((state ^ streamSalt) >>> 0);
    },
  };

  return rng;
}

/**
 * Hash an integer to a pseudo-random 32-bit unsigned value. Deterministic.
 * Used for seed derivation — combines a base seed with a subsystem tag.
 */
export function hashInt(x: number): number {
  let h = (x | 0) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85eb_ca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2_ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Combine multiple integer seeds into a single deterministic seed. */
export function combineSeeds(...parts: number[]): number {
  let h = 0x9e37_79b9;
  for (const part of parts) {
    h = hashInt(h ^ (part | 0));
  }
  return h >>> 0;
}
