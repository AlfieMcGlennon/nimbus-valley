// Visibility — the rules for what an agent can perceive about the spatial
// weather layer (moving WeatherBlobs). Lives outside SimulationEngine so it
// is testable in isolation and so a future ERA5 / custom provider can share
// the same gating semantics.
//
// Two axes worth distinguishing:
//   - Visibility  — what one agent perceives from where they stand.
//                   Driven by instruments (thermometer / barometer /
//                   precipwind / station / signal tower / observation
//                   network / satellite). Wider visibility = the agent
//                   sees storms further away.
//   - Communication — whether agents can share what they perceive with
//                     other agents. A separate axis (the `communication`
//                     node and its branches). A community can have wide
//                     visibility but no sharing capability, or narrow
//                     visibility but the ability to telegraph it.
//
// The visibility radius for a community is the MAX across all unlocked
// nodes — so a community that has both `thermometer` (4 tiles) and
// `signal_tower` (18 tiles) uses 18.

import type { NearbyBlob } from '@/brains/BrainInterface';

import type { CompassBearing, SharedSighting } from './Community';
import type { TechNode } from './TechTree';

export const BLOB_VISIBILITY_BY_NODE: Partial<Record<TechNode, number>> = {
  innate: 1,
  thermometer: 4,
  precipwind: 8,
  barometer: 8,
  wind_patterns: 10,
  soil_moisture: 10,
  hygrometer: 10,
  pressure_tendency: 10,
  station: 12,
  pattern_analysis: 12,
  communication: 12,
  signal_tower: 18,
  shared_records: 14,
  observation_network: 24,
  upper_air: 24,
  spatial_coverage: 36,
  circulation_maps: 48,
  numerical_prediction: 80,
  omniscience: 1024,
};

/**
 * Return the visibility radius (in tiles) for an agent in a community with
 * the given set of unlocked tech nodes. Tier 0 (no instruments) returns 1.
 */
export function blobVisibilityRadius(unlockedNodes: ReadonlySet<string>): number {
  let max = 1;
  for (const node of unlockedNodes) {
    const r = BLOB_VISIBILITY_BY_NODE[node as TechNode];
    if (r !== undefined && r > max) max = r;
  }
  return max;
}

/**
 * From a sorted nearbyBlobs list, return the most threatening sighting that
 * is worth warning the village about — or null if nothing in view counts.
 *
 * "Threatening" today:
 *   - any storm
 *   - rain_band with intensity > 0.7
 *   - heatwave with intensity > 0.6 (dangerous heat)
 *   - drought_dome with intensity > 0.6 (sustained dry spell)
 *
 * The blob's approach is also relevant — a storm moving AWAY isn't worth
 * a share — so callers may filter further if they like. The function
 * here picks the closest threatening blob regardless of approach; the
 * share trigger in the brain layer can apply additional gating.
 */
export function pickThreateningSighting(
  nearbyBlobs: readonly NearbyBlob[] | undefined,
): SharedSighting | null {
  if (!nearbyBlobs || nearbyBlobs.length === 0) return null;
  for (const b of nearbyBlobs) {
    const threatening =
      b.type === 'storm' ||
      (b.type === 'rain_band' && b.intensity > 0.7) ||
      (b.type === 'heatwave' && b.intensity > 0.6) ||
      (b.type === 'drought_dome' && b.intensity > 0.6);
    if (!threatening) continue;
    const approaching = b.vx * b.dx + b.vy * b.dy < 0;
    return {
      type: b.type,
      bearing: bearingFromVector(b.dx, b.dy),
      distance: b.distance,
      approaching,
    };
  }
  return null;
}

/**
 * Convert an (dx, dy) tile vector into an 8-point compass bearing. dx
 * positive = east, dy positive = south (Phaser/grid convention). The
 * sectors are 45° wide centred on each cardinal/intercardinal direction.
 */
export function bearingFromVector(dx: number, dy: number): CompassBearing {
  const angle = Math.atan2(dy, dx); // -PI..PI, 0=east
  const deg = (angle * 180) / Math.PI;
  // Map to 0..360 with 0=east, then rotate so 0=north.
  const fromNorth = ((deg + 90 + 360) % 360);
  const sector = Math.round(fromNorth / 45) % 8;
  return (['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const)[sector]!;
}

/**
 * Human-readable phrase for a sighting, used in chronicle dialogue and
 * memory journal entries. "a storm approaching from the west" / "a
 * heatwave sitting to the south".
 */
export function sightingPhrase(s: SharedSighting): string {
  const typeWord = SIGHTING_TYPE_WORDS[s.type] ?? s.type;
  const dir = COMPASS_PHRASE[s.bearing];
  if (s.approaching) {
    return `${typeWord} approaching from ${dir}`;
  }
  return `${typeWord} sitting to ${dir}`;
}

const SIGHTING_TYPE_WORDS: Partial<Record<NearbyBlob['type'], string>> = {
  storm: 'a storm',
  rain_band: 'heavy rain',
  warm_front: 'a warm front',
  cold_front: 'a cold front',
  heatwave: 'a heatwave',
  drought_dome: 'a dry high',
  fog: 'thick fog',
  cold_pool: 'a pool of cold air',
};

const COMPASS_PHRASE: Record<CompassBearing, string> = {
  N: 'the north',
  NE: 'the northeast',
  E: 'the east',
  SE: 'the southeast',
  S: 'the south',
  SW: 'the southwest',
  W: 'the west',
  NW: 'the northwest',
};
