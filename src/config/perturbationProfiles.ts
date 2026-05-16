// Perturbation profiles — named recipes for the stress phase.
//
// Rework v2 — each profile is a recipe that the configurator and the
// stress-test harness consume to seed a `weather.regimeShifts` array and
// optionally adjust `weather.extremeEventRateScale`. The headline finding
// (behavioural divergence under stress) is multi-dimensional — viewers can
// stress along different axes (heavy / fast / slow / chained) by picking
// the matching profile and seeing how each architecture responds.
//
// Profiles are pure functions of (startTick, ticksPerDay, ticksPerSeason)
// so they generate consistent absolute tick numbers given the simulation's
// time configuration. Returns the partial weather config for splicing into
// a `GameConfig`.

import type { RegimeShift } from './GameConfig';

export type PerturbationProfileId =
  | 'calm_baseline'
  | 'single_sharp'
  | 'chained_triple'
  | 'slow_drift'
  | 'storm_cascade';

export interface PerturbationProfileMeta {
  id: PerturbationProfileId;
  name: string;
  /** One-line description for the UI card. */
  blurb: string;
  /** Two or three bullets explaining what's stressed. */
  highlights: readonly string[];
  /** Approximate "intensity" for sorting in the configurator. 1 (calm) → 5 (extreme). */
  intensity: 1 | 2 | 3 | 4 | 5;
}

export interface PerturbationProfileResult {
  regimeShifts: readonly RegimeShift[];
  /** Optional override on `weather.extremeEventRateScale`. Undefined = use default. */
  extremeEventRateScale?: number;
}

export const PERTURBATION_PROFILE_META: Readonly<Record<PerturbationProfileId, PerturbationProfileMeta>> = {
  calm_baseline: {
    id: 'calm_baseline',
    name: 'Calm Baseline',
    blurb: 'No shifts, no extra extremes. The control run.',
    highlights: [
      'Stationary climate — no regime shifts',
      'Baseline extreme-event rate',
      'Pure pretrain-vs-stress comparison: nothing to adapt to',
    ],
    intensity: 1,
  },
  single_sharp: {
    id: 'single_sharp',
    name: 'Single Sharp Shock',
    blurb: 'One sudden cold bias at year 1. Tests acute response.',
    highlights: [
      'Step-change −5°C at year 1',
      'No additional extremes',
      'Cleanest test of "did you notice the climate changed?"',
    ],
    intensity: 2,
  },
  chained_triple: {
    id: 'chained_triple',
    name: 'Chained Triple',
    blurb: 'Three sharp shocks in 2.5 years. Tests recovery between hits.',
    highlights: [
      'Cold bias → drought → storm-surge, back-to-back',
      'Each shift fires before the previous adjustment fully settles',
      'Reveals which architectures stack adaptations vs forget the last shift',
    ],
    intensity: 4,
  },
  slow_drift: {
    id: 'slow_drift',
    name: 'Slow Drift',
    blurb: '−8°C ramped over 3 in-game years. Tests whether they notice gradual change.',
    highlights: [
      'Mean temperature drifts down linearly for 3 years',
      'No sharp event — only the climatology baseline moves',
      'Penalises architectures that update from shocks but ignore trends',
    ],
    intensity: 3,
  },
  storm_cascade: {
    id: 'storm_cascade',
    name: 'Storm Cascade',
    blurb: 'Storm-surge bias + 2× extreme-event rate. Heavy weather, often.',
    highlights: [
      'Wind base lifted +4 m/s permanently',
      'Extreme-event rate doubled',
      'Multiple compound extremes per season',
    ],
    intensity: 5,
  },
};

export const PERTURBATION_PROFILE_IDS: readonly PerturbationProfileId[] = [
  'calm_baseline',
  'single_sharp',
  'chained_triple',
  'slow_drift',
  'storm_cascade',
];

/**
 * Materialise a profile into concrete `RegimeShift[]` + extreme-rate
 * override. `startTick` is the tick at which the stress phase begins (e.g.
 * the trained engine's current tick when loaded). `ticksPerYear` is the
 * sim's tick-cadence-per-game-year.
 */
export function buildPerturbationProfile(
  id: PerturbationProfileId,
  startTick: number,
  ticksPerYear: number,
): PerturbationProfileResult {
  switch (id) {
    case 'calm_baseline':
      return { regimeShifts: [] };

    case 'single_sharp':
      return {
        regimeShifts: [
          {
            atTick: startTick + ticksPerYear,
            label: 'cold-bias',
            description: 'A sudden cooling. Mean temperature drops 5°C.',
            tempBiasC: -5,
          },
        ],
      };

    case 'chained_triple':
      return {
        regimeShifts: [
          {
            atTick: startTick + Math.round(ticksPerYear * 0.5),
            label: 'cold-bias',
            description: 'A sudden cooling. Mean temperature drops 4°C.',
            tempBiasC: -4,
          },
          {
            atTick: startTick + Math.round(ticksPerYear * 1.5),
            label: 'drought',
            description: 'A dry regime begins. Precipitation 40% of normal.',
            precipScale: 0.4,
          },
          {
            atTick: startTick + Math.round(ticksPerYear * 2.5),
            label: 'storm-surge',
            description: 'Wind base lifted +4 m/s. Storms multiply.',
            windAddMs: 4,
          },
        ],
      };

    case 'slow_drift':
      return {
        regimeShifts: [
          {
            atTick: startTick,
            label: 'gradual-cold',
            description: 'A gradual cooling unfolds over the next three years.',
            tempBiasC: -8,
            rampOverTicks: ticksPerYear * 3,
          },
        ],
      };

    case 'storm_cascade':
      return {
        regimeShifts: [
          {
            atTick: startTick + Math.round(ticksPerYear * 0.25),
            label: 'storm-surge',
            description: 'Wind base lifted +4 m/s permanently.',
            windAddMs: 4,
          },
        ],
        extremeEventRateScale: 2,
      };

    default: {
      const _exhaustive: never = id;
      void _exhaustive;
      return { regimeShifts: [] };
    }
  }
}
