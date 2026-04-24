// General-purpose math helpers used across simulation and rendering.
// Kept tiny and pure — no allocations on the hot path, no PRNG dependency.

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smoothstep — C1-continuous, zero derivative at endpoints. */
export function smoothstep(t: number): number {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
}

/** Map value from [inMin, inMax] to [outMin, outMax] (not clamped). */
export function remap(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
): number {
  const span = inMax - inMin;
  if (span === 0) return outMin;
  return outMin + ((value - inMin) / span) * (outMax - outMin);
}

export function wrap(value: number, min: number, max: number): number {
  const span = max - min;
  if (span <= 0) return min;
  return min + (((value - min) % span) + span) % span;
}

/** Circular mean of an angle in radians. Used for wind direction aggregation. */
export function normaliseAngle(radians: number): number {
  return wrap(radians, -Math.PI, Math.PI);
}

/** Mean of a non-empty array. Throws on empty so callers cannot silently NaN. */
export function mean(values: readonly number[]): number {
  if (values.length === 0) throw new Error('mean() of empty array');
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/** Uncorrected sample standard deviation. Empty array returns 0. */
export function stddev(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const m = mean(values);
  let acc = 0;
  for (const v of values) {
    const d = v - m;
    acc += d * d;
  }
  return Math.sqrt(acc / values.length);
}

export function percentile(sortedAscending: readonly number[], q: number): number {
  if (sortedAscending.length === 0) throw new Error('percentile() of empty array');
  const clamped = clamp01(q);
  const idx = Math.floor(clamped * (sortedAscending.length - 1));
  return sortedAscending[idx]!;
}
