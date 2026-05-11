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
