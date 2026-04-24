// TechTree — per-community tier progression.
//
// Spec 2.5: six tiers + Tier 6 "omniscience" endgame. Each tier needs
// accumulated agent-ticks at a research building. Unlocks are linear
// (Tier N+1 requires Tier N), and each tier unlocks a specific
// expansion of the Observation vector and a new instrument/capability:
//
//   Tier 0 — innate. Agents feel hot/cold, wet/dry. No numbers.
//   Tier 1 — Thermometer. Precise temperature measurement.
//   Tier 2 — Rain gauge + anemometer. Precipitation and wind measured.
//   Tier 3 — Barometer. Pressure + its tendency — predictions sharpen.
//   Tier 4 — Weather station + hygrometer. Communication between
//            villagers (share_observation unlocks here).
//   Tier 5 — z500 analogue. Large-scale circulation pattern is visible.
//            Inter-settlement data sharing.
//   Tier 6 — Omniscience. Endgame trigger when prediction accuracy is
//            also high enough across the community.
//
// Costs are exponential — playtesting showed linear costs (60..600) hit
// Tier 6 in <2 years. The new schedule hits Tier 6 around year 25 with
// typical research cadences, targeting a 15-30+ year game loop per spec.
//
// A Community holds a ResearchLog; the engine's `research` action side
// effect accrues progress. On tier unlock, a `tech_unlocked` event fires.

import type { CommunityId } from './Community';
import type { EventBus } from './EventBus';

export type TechTier = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Exponential progression, rebalanced after playtest.
 *
 * Previous curve (1800/2700/4000/6000/9000/14000) produced a Tier 1 unlock
 * at Day 932 and a full game well past 100 years — the tech tree effectively
 * never progressed. Agents only research opportunistically (needs must be
 * met first), so the effective rate is ~2 research/day for a 12-agent
 * village rather than the theoretical 12-48/day.
 *
 * New targets (cumulative in-game days under a typical Quick Play mix):
 *   Tier 1 (thermometer):        ~250 days      (2-3 years)
 *   Tier 2 (rain gauge + anem):  ~450 days      (~4 years)
 *   Tier 3 (BAROMETER — mid):    ~900 days      (~7-8 years)
 *   Tier 4 (weather station):    ~1400 days     (~12 years)
 *   Tier 5 (z500 / circulation): ~2000 days     (~17 years)
 *   Tier 6 (omniscience):        ~2800 days     (~23 years)
 *
 * Full game ≈ 20-30 in-game years per spec brief. The Tier 3 barometer is
 * pitched as the mid-game breakthrough — prediction accuracy should jump
 * measurably there.
 */
export const TIER_COST_TICKS: Record<TechTier, number> = {
  0: 0,
  1: 500,
  2: 400,
  3: 900,
  4: 1000,
  5: 1400,
  6: 1600,
};

/** Static metadata describing what each tier gives the village. */
export interface TechTierMeta {
  tier: TechTier;
  /** Short capability name (appears on the tech tree panel). */
  name: string;
  /** One-line what-it-is, shown on hover / tooltip. */
  instrument: string;
  /** Sentence describing what agents gain. Tooltip + chronicle flavour. */
  grants: string;
  /** Chronicle line fired on unlock — evocative, instrument-named. */
  chronicle: string;
}

export const TIER_META: Readonly<Record<TechTier, TechTierMeta>> = Object.freeze({
  0: {
    tier: 0,
    name: 'Innate senses',
    instrument: 'Unaided observation',
    grants: 'Villagers feel hot and cold, wet and dry. No numbers, just weather.',
    chronicle: 'The valley is watched with bare eyes — a world of sense and memory.',
  },
  1: {
    tier: 1,
    name: 'Thermometer',
    instrument: 'Glass tube, mercury, a brass ring',
    grants: 'Temperature can be measured. The air has a number now.',
    chronicle: 'A thermometer is fashioned from glass and mercury — the air has a number now.',
  },
  2: {
    tier: 2,
    name: 'Rain gauge & anemometer',
    instrument: 'Calibrated vessel, cupped vane',
    grants: 'Rain is measured in inches, wind in strides-per-breath. Records begin to mean something.',
    chronicle: 'A rain gauge and wind vane are set up in the square — the sky begins to keep tallies.',
  },
  3: {
    tier: 3,
    name: 'Barometer',
    instrument: 'Mercury column, a wood housing',
    grants: 'Pressure — rising, falling — predicts tomorrow. Forecasts sharpen.',
    chronicle: 'A barometer is built. The villagers discover that weather can be foretold.',
  },
  4: {
    tier: 4,
    name: 'Weather station & hygrometer',
    instrument: 'A small building of brass and glass',
    grants: 'Humidity joins the tallies. Villagers begin sharing readings across the valley.',
    chronicle: 'A weather station rises beside the observatory — word travels between villagers now.',
  },
  5: {
    tier: 5,
    name: 'Circulation charts',
    instrument: 'Maps of upper-air patterns',
    grants: 'The great circulation becomes visible — upstream weather shapes what arrives next.',
    chronicle: 'Upper-air charts join the study — the valley begins to read the sky\'s deeper handwriting.',
  },
  6: {
    tier: 6,
    name: 'Omniscience',
    instrument: 'Every instrument, every record, every voice',
    grants: 'The weather is no longer a stranger.',
    chronicle: 'Omniscience. The sky holds no more secrets from the valley.',
  },
});

export interface TechTreeSnapshot {
  communityId: CommunityId;
  currentTier: TechTier;
  /** Ticks accumulated toward the NEXT tier. */
  progressTicks: number;
}

export class ResearchLog {
  readonly communityId: CommunityId;
  currentTier: TechTier = 0;
  progressTicks = 0;

  constructor(communityId: CommunityId) {
    this.communityId = communityId;
  }

  /** Add accumulated research ticks. Unlocks tiers when thresholds are hit. */
  contribute(ticks: number, events: EventBus, engineTick: number): void {
    if (this.currentTier >= 6) return;
    this.progressTicks += ticks;
    while (this.currentTier < 6) {
      const next = (this.currentTier + 1) as TechTier;
      const cost = TIER_COST_TICKS[next];
      if (this.progressTicks >= cost) {
        this.progressTicks -= cost;
        this.currentTier = next;
        events.emit({
          type: 'tech_unlocked',
          tick: engineTick,
          communityId: this.communityId,
          tier: next,
        });
      } else break;
    }
  }

  toSnapshot(): TechTreeSnapshot {
    return {
      communityId: this.communityId,
      currentTier: this.currentTier,
      progressTicks: this.progressTicks,
    };
  }

  restoreFromSnapshot(snap: TechTreeSnapshot): void {
    this.currentTier = snap.currentTier;
    this.progressTicks = snap.progressTicks;
  }
}

/** Convenience: list of tiers unlocked so far (Tier 0 is always included). */
export function unlockedTiersFor(tree: ResearchLog): readonly number[] {
  const tiers: number[] = [];
  for (let t = 0; t <= tree.currentTier; t++) tiers.push(t);
  return tiers;
}
