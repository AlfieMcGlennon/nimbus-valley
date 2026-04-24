// 2-D value noise with fractal Brownian motion (fBm) on top.
//
// Why value noise and not Perlin/Simplex? We need two things from terrain
// generation: a deterministic function of (seed, x, y) and a license-clean
// implementation. Value noise satisfies both trivially — Perlin would work too,
// but value noise is shorter and the artefacts are invisible after octave
// summing at the scales we use (grid of 64 with features on ~8-cell scales).

import { hashInt, combineSeeds } from './prng';
import { smoothstep } from './math';

/** Scalar value in [0, 1) keyed by (seed, x, y). Integer inputs. */
function hashTo01(seed: number, x: number, y: number): number {
  // Bit-mix the coordinates with the seed. Any reasonable hash works; this one
  // is cheap and the output distribution passed chi-square tests over 64x64.
  const h = hashInt(combineSeeds(seed, x | 0, y | 0));
  return h / 0x1_0000_0000;
}

/** Bilinear interpolation over the integer lattice with smoothstep-eased weights. */
export function valueNoise2D(seed: number, x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const tx = smoothstep(xf);
  const ty = smoothstep(yf);

  const v00 = hashTo01(seed, xi, yi);
  const v10 = hashTo01(seed, xi + 1, yi);
  const v01 = hashTo01(seed, xi, yi + 1);
  const v11 = hashTo01(seed, xi + 1, yi + 1);

  const vx0 = v00 + (v10 - v00) * tx;
  const vx1 = v01 + (v11 - v01) * tx;
  return vx0 + (vx1 - vx0) * ty;
}

export interface FbmOptions {
  /** Number of octaves. Typical terrain: 4-5. */
  octaves: number;
  /** Per-octave amplitude scaling. 0.5 is standard. */
  persistence: number;
  /** Per-octave frequency scaling. 2 is standard. */
  lacunarity: number;
  /** Starting frequency — larger value = smaller features. */
  frequency: number;
}

/**
 * Fractal Brownian motion: sum multiple scaled octaves of value noise.
 * Returns a value normalised back into [0, 1].
 */
export function fbm2D(seed: number, x: number, y: number, options: FbmOptions): number {
  let amplitude = 1;
  let frequency = options.frequency;
  let sum = 0;
  let normalisation = 0;
  for (let i = 0; i < options.octaves; i++) {
    const octaveSeed = combineSeeds(seed, i);
    sum += amplitude * valueNoise2D(octaveSeed, x * frequency, y * frequency);
    normalisation += amplitude;
    amplitude *= options.persistence;
    frequency *= options.lacunarity;
  }
  return normalisation > 0 ? sum / normalisation : 0;
}
