// WeatherBlobSpawn — spawn rules for moving weather features.
//
// Spawn pipeline (per tick):
//  1. Read the steering regime (westerly / SW / NW / blocked) from the
//     provider; this determines which edge blobs spawn at and the velocity
//     direction they move in.
//  2. For each regime-relevant edge, roll the per-edge base chance. On hit,
//     pick a blob type from the weighted distribution.
//  3. Build a blob from the type's template — radius, lifetime, variables
//     are sampled from the template's ranges so each instance is distinct.
//  4. Position centre off the edge so the blob "arrives" rather than
//     pop-spawning in view; velocity is set from the regime + a small
//     perpendicular jitter.
//
// Spawn distribution (commit 2 spec, total 100%):
//   rain_band     35%   (the workhorse — moderate rain, common)
//   storm         15%   (large radius, dangerous, drives extreme_weather)
//   cold_front    15%   (sharp temperature drop)
//   warm_front    10%   (gradual warming, light persistent rain)
//   cold_pool     10%   (small localised cold air drainage)
//   heatwave       5%   (huge dome, slow, long lifetime)
//   drought_dome   5%   (huge high-pressure dome, very long)
//   fog            5%   (small, overnight)

import type { Rng } from '@/utils';

import type { Season } from './Season';
import type { WeatherBlob, WeatherBlobType } from './WeatherBlob';

/** Per-tick base spawn chance per active edge. */
export const BASE_SPAWN_CHANCE_PER_EDGE = 0.03;

interface BlobTemplate {
  radiusRange: [number, number];
  lifetimeRange: [number, number];
  /** Ranges: temperature delta °C, precipitation 0–1, pressure delta hPa,
   *  wind delta m/s, humidity delta. */
  variables: {
    temperature: [number, number];
    precipitation: [number, number];
    pressure: [number, number];
    windSpeed: [number, number];
    humidity: [number, number];
  };
  /** Peak intensity at spawn — most blobs spawn near 1, fog softer. */
  intensityRange: [number, number];
}

const TEMPLATES: Record<WeatherBlobType, BlobTemplate> = {
  storm: {
    radiusRange: [15, 25],
    lifetimeRange: [5, 10],
    variables: {
      temperature: [-6, -3],
      precipitation: [0.7, 1.0],
      pressure: [-20, -8],
      windSpeed: [8, 15],
      humidity: [0.2, 0.4],
    },
    intensityRange: [0.7, 1.0],
  },
  cold_front: {
    radiusRange: [8, 12],
    lifetimeRange: [20, 40],
    variables: {
      temperature: [-12, -6],
      precipitation: [0.3, 0.6],
      pressure: [-8, -3],
      windSpeed: [3, 6],
      humidity: [0.05, 0.15],
    },
    intensityRange: [0.6, 0.95],
  },
  warm_front: {
    radiusRange: [20, 30],
    lifetimeRange: [30, 50],
    variables: {
      temperature: [3, 6],
      precipitation: [0.2, 0.4],
      pressure: [-5, -2],
      windSpeed: [1, 3],
      humidity: [0.1, 0.3],
    },
    intensityRange: [0.5, 0.85],
  },
  heatwave: {
    radiusRange: [30, 50],
    lifetimeRange: [50, 100],
    variables: {
      temperature: [5, 12],
      precipitation: [-0.4, -0.2],
      pressure: [5, 15],
      windSpeed: [-3, -1],
      humidity: [-0.3, -0.1],
    },
    intensityRange: [0.5, 0.9],
  },
  rain_band: {
    radiusRange: [10, 18],
    lifetimeRange: [5, 10],
    variables: {
      temperature: [-3, -1],
      precipitation: [0.3, 0.7],
      pressure: [-5, -2],
      windSpeed: [2, 5],
      humidity: [0.1, 0.3],
    },
    intensityRange: [0.5, 0.9],
  },
  drought_dome: {
    radiusRange: [40, 60],
    lifetimeRange: [80, 150],
    variables: {
      temperature: [2, 5],
      precipitation: [-0.6, -0.4],
      pressure: [8, 15],
      windSpeed: [-4, -2],
      humidity: [-0.4, -0.2],
    },
    intensityRange: [0.5, 0.85],
  },
  fog: {
    radiusRange: [8, 15],
    lifetimeRange: [5, 10],
    variables: {
      temperature: [-2, -0.5],
      precipitation: [0.0, 0.1],
      pressure: [-1, 1],
      windSpeed: [-4, -2],
      humidity: [0.3, 0.5],
    },
    intensityRange: [0.4, 0.7],
  },
  cold_pool: {
    radiusRange: [5, 10],
    lifetimeRange: [10, 20],
    variables: {
      temperature: [-8, -4],
      precipitation: [0, 0],
      pressure: [1, 3],
      windSpeed: [-3, -1],
      humidity: [-0.15, -0.05],
    },
    intensityRange: [0.5, 0.85],
  },
};

type RegimeKind = 'westerly' | 'southwesterly' | 'northwesterly' | 'blocked';

/**
 * Per-regime cumulative spawn distribution. Each entry's `cum` is the
 * cumulative weight up to and including this type; the last entry of each
 * regime sums to 1.0.
 *
 * The regimes are deliberately distinct:
 * - Westerly is the workhorse — fronts and rain bands arrive from the Atlantic.
 * - Southwesterly carries warm moist air — warm fronts and heat dominate.
 * - Northwesterly drives cold dry air — cold fronts and cold pools dominate.
 * - Blocked is a stalled high — drought domes, heatwaves and overnight fog
 *   dominate, and rain-bearing systems are rare. This is what produces the
 *   30%+ dry-day baseline the weather variability test asserts.
 */
const SPAWN_CUMULATIVE_BY_REGIME: Record<RegimeKind, { type: WeatherBlobType; cum: number }[]> = {
  westerly: [
    { type: 'rain_band',    cum: 0.35 },
    { type: 'storm',        cum: 0.50 },
    { type: 'cold_front',   cum: 0.65 },
    { type: 'warm_front',   cum: 0.75 },
    { type: 'cold_pool',    cum: 0.85 },
    { type: 'heatwave',     cum: 0.90 },
    { type: 'drought_dome', cum: 0.95 },
    { type: 'fog',          cum: 1.00 },
  ],
  southwesterly: [
    { type: 'rain_band',    cum: 0.30 },
    { type: 'warm_front',   cum: 0.55 },
    { type: 'storm',        cum: 0.70 },
    { type: 'heatwave',     cum: 0.80 },
    { type: 'fog',          cum: 0.90 },
    { type: 'cold_pool',    cum: 0.95 },
    { type: 'cold_front',   cum: 1.00 },
  ],
  northwesterly: [
    { type: 'cold_front',   cum: 0.30 },
    { type: 'cold_pool',    cum: 0.50 },
    { type: 'rain_band',    cum: 0.65 },
    { type: 'storm',        cum: 0.75 },
    { type: 'fog',          cum: 0.85 },
    { type: 'drought_dome', cum: 0.90 },
    { type: 'warm_front',   cum: 0.95 },
    { type: 'heatwave',     cum: 1.00 },
  ],
  blocked: [
    { type: 'drought_dome', cum: 0.40 },
    { type: 'heatwave',     cum: 0.65 },
    { type: 'fog',          cum: 0.85 },
    { type: 'cold_pool',    cum: 0.93 },
    { type: 'rain_band',    cum: 0.97 },
    { type: 'storm',        cum: 0.99 },
    { type: 'warm_front',   cum: 0.995 },
    { type: 'cold_front',   cum: 1.00 },
  ],
};

/**
 * Regime-blind sampler. Kept for tests and any caller that wants the
 * "average year" distribution; the per-tick spawn pipeline should prefer
 * pickBlobTypeForRegime so blocked regimes actually suppress rain.
 */
export function pickBlobType(rng: Rng): WeatherBlobType {
  return pickBlobTypeForRegime('westerly', rng);
}

/** Regime-aware sampler. */
export function pickBlobTypeForRegime(regime: RegimeKind, rng: Rng): WeatherBlobType {
  const table = SPAWN_CUMULATIVE_BY_REGIME[regime];
  const r = rng.nextFloat(0, 1);
  for (const entry of table) {
    if (r <= entry.cum) return entry.type;
  }
  return table[table.length - 1]!.type;
}

export type SpawnEdge = 'west' | 'east' | 'north' | 'south' | 'sw' | 'nw' | 'se' | 'ne' | 'centre';

/**
 * Translate the steering regime into a spawn-edge + velocity vector.
 * Westerly is the most common — blobs come in from the west and move east.
 * Blocked regimes spawn rarely with near-zero velocity, so a feature can sit
 * over an area and persist (a stalled high or cut-off low).
 */
export function regimeToSpawn(
  regime: 'westerly' | 'southwesterly' | 'northwesterly' | 'blocked',
  rng: Rng,
): { edge: SpawnEdge; vx: number; vy: number } {
  switch (regime) {
    case 'westerly': {
      const vx = rng.nextFloat(1.5, 3.0);
      const vy = rng.nextFloat(-0.5, 0.5);
      return { edge: 'west', vx, vy };
    }
    case 'southwesterly': {
      const speed = rng.nextFloat(1.4, 2.6);
      // ~45° NE travel.
      return { edge: 'sw', vx: speed * Math.SQRT1_2, vy: -speed * Math.SQRT1_2 };
    }
    case 'northwesterly': {
      const speed = rng.nextFloat(1.4, 2.6);
      return { edge: 'nw', vx: speed * Math.SQRT1_2, vy: speed * Math.SQRT1_2 };
    }
    case 'blocked': {
      // Stall — pick any edge but move slowly. This is what produces the
      // long-sit features (heatwaves, drought domes) that genuinely test the
      // settlement's resilience.
      const vx = rng.nextFloat(-0.3, 0.3);
      const vy = rng.nextFloat(-0.3, 0.3);
      return { edge: 'centre', vx, vy };
    }
  }
}

/**
 * Spawn-edge to seed position. The blob centre is placed slightly outside
 * the edge so the gaussian falloff "arrives" naturally rather than appearing
 * mid-grid. Centre spawns appear inside the map to model in-place features
 * forming under blocked regimes.
 */
export function placeAtEdge(
  edge: SpawnEdge,
  radius: number,
  width: number,
  height: number,
  rng: Rng,
): { x: number; y: number } {
  const margin = radius * 0.6;
  switch (edge) {
    case 'west':  return { x: -margin, y: rng.nextFloat(0, height) };
    case 'east':  return { x: width + margin, y: rng.nextFloat(0, height) };
    case 'north': return { x: rng.nextFloat(0, width), y: -margin };
    case 'south': return { x: rng.nextFloat(0, width), y: height + margin };
    case 'sw':    return { x: -margin, y: height + margin };
    case 'nw':    return { x: -margin, y: -margin };
    case 'se':    return { x: width + margin, y: height + margin };
    case 'ne':    return { x: width + margin, y: -margin };
    case 'centre':
      return { x: rng.nextFloat(width * 0.2, width * 0.8), y: rng.nextFloat(height * 0.2, height * 0.8) };
  }
}

/** Sample uniformly from a [min, max] range. */
function rangeSample(rng: Rng, range: readonly [number, number]): number {
  return rng.nextFloat(range[0], range[1]);
}

/**
 * Build a fully-formed blob from a chosen type. Position and velocity are
 * supplied by the caller (already derived from the steering regime); the
 * template fills in radius, lifetime, intensity, and variables.
 */
export function buildBlob(
  type: WeatherBlobType,
  id: string,
  position: { x: number; y: number },
  velocity: { vx: number; vy: number },
  rng: Rng,
): WeatherBlob {
  const template = TEMPLATES[type];
  const radius = rangeSample(rng, template.radiusRange);
  const lifetime = Math.round(rangeSample(rng, template.lifetimeRange));
  const intensity = rangeSample(rng, template.intensityRange);
  return {
    id,
    type,
    x: position.x,
    y: position.y,
    vx: velocity.vx,
    vy: velocity.vy,
    radius,
    intensity,
    lifetime,
    maxLifetime: lifetime,
    variables: {
      temperature: rangeSample(rng, template.variables.temperature),
      precipitation: rangeSample(rng, template.variables.precipitation),
      pressure: rangeSample(rng, template.variables.pressure),
      windSpeed: rangeSample(rng, template.variables.windSpeed),
      humidity: rangeSample(rng, template.variables.humidity),
    },
  };
}

/**
 * Apply seasonal/time-of-day filters that suppress or favour certain blob
 * types. Returns true if the blob should be spawned, false to skip.
 *
 * Concrete rules:
 * - Fog only spawns at night (second half of the day) and never in summer.
 * - Heatwaves never spawn in winter.
 * - Drought domes never spawn in winter (snowmelt resets the bucket).
 */
export function passesSeasonalFilter(
  type: WeatherBlobType,
  season: Season,
  isNight: boolean,
): boolean {
  if (type === 'fog') return isNight && season !== 'summer';
  if (type === 'heatwave') return season !== 'winter';
  if (type === 'drought_dome') return season !== 'winter';
  return true;
}
