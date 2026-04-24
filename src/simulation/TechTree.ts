// TechTree — per-community tier progression.
//
// Spec 2.5: six tiers + Tier 6 "omniscience" endgame. Each tier needs
// accumulated agent-ticks at a research building. 1D keeps the topology
// simple — unlocks are linear (Tier N+1 requires Tier N), and each tier
// unlocks a specific expansion of the Observation vector:
//
//   Tier 0 — innate (every community starts here).
//   Tier 1 — precise temperature, precipitation, wind speed.
//   Tier 2 — pressure, pressure tendency, humidity, cloud cover.
//   Tier 3 — historical statistics (rolling means).
//   Tier 4 — inter-agent communication. Enables share_observation.
//   Tier 5 — z500 analogue visible.
//   Tier 6 — omniscience. Endgame trigger when prediction accuracy is
//            also high enough across the community.
//
// A Community holds a ResearchLog; the engine's `research` action side
// effect accrues progress. On tier unlock, a `tech_unlocked` event fires.

import type { CommunityId } from './Community';
import type { EventBus } from './EventBus';

export type TechTier = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const TIER_COST_TICKS: Record<TechTier, number> = {
  0: 0,
  1: 60,
  2: 120,
  3: 180,
  4: 240,
  5: 360,
  6: 600,
};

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
