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
 * Exponential progression — each step roughly 1.4× the previous, so late
 * tiers feel earned. Numbers calibrated against a 12-agent community with
 * 2–3 agents researching dedicated and modest winter-shelter study:
 *
 *   Tier 1 unlocks around year 1       (1800 ticks ≈ 1.25 years)
 *   Tier 2 unlocks around year 3       (2700 additional)
 *   Tier 3 unlocks around year 6       (4000 additional)
 *   Tier 4 unlocks around year 10      (6000 additional)
 *   Tier 5 unlocks around year 16      (9000 additional)
 *   Tier 6 unlocks around year 26      (14000 additional)
 *
 * Tunable — playtesting can reduce the top bands if victory feels too
 * distant. The curve keeps the first two tiers reachable in-run while
 * making Tier 6 a genuine long-term commitment.
 */
export const TIER_COST_TICKS: Record<TechTier, number> = {
  0: 0,
  1: 1800,
  2: 2700,
  3: 4000,
  4: 6000,
  5: 9000,
  6: 14000,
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
