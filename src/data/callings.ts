// callings.ts — per-archetype calling definitions.
//
// Each agent's archetype is promoted from cosmetic personality to functional
// "calling" — a reward weighting + mechanical perk that drives behavioural
// divergence between agents in the same village. Cautious agents are
// Survivors who really do prefer shelter; Explorer agents (Pioneers) really
// do wander further; Social agents (Communicators) get more reward from
// sharing observations. Same brain types behind the wheel; different
// reward landscapes for each.
//
// The five archetypes (cautious / explorer / social / industrious /
// analytical) map onto five callings (Survivor / Pioneer / Communicator /
// Scholar / Forecaster). Callings overlay calling-specific multipliers
// over engine constants — base costs and rewards are unchanged; only the
// "how much does THIS agent value THIS outcome" varies.

import type { Action } from '@/brains';

import type { ArchetypeId } from './archetypes';

export type Calling = ArchetypeId;

export type CallingAccessory =
  | 'wood_bundle'
  | 'walking_stick'
  | 'horn'
  | 'book'
  | 'thermometer';

export interface CallingDef {
  displayName: string;
  motto: string;
  /** Single-character pixel glyph rendered next to the name in the roster. */
  glyph: string;
  /** Pixel-art accessory key consumed by GameScene's villager sprite. */
  accessory: CallingAccessory;

  /** Passive drain multiplier in Agent.tick. <1 = slower drain. */
  drainMultiplier: number;
  /** Visibility radius bonus added to the community's tech-driven radius. */
  visibilityBonus: number;
  /** RP multiplier for share_observation events. */
  shareRpMultiplier: number;
  /** RP multiplier for first-visit exploration events. */
  tileFirstRpMultiplier: number;
  /** RP multiplier for indoor-thinking research accumulation. */
  indoorResearchMultiplier: number;
  /** RP multiplier for accurate-prediction events. */
  predictionRpMultiplier: number;
  /** Per-action reward bonus added in computeReward when this action fires. */
  actionRewardBonus: Partial<Record<Action['kind'], number>>;
}

const CALLING_DEFS: Readonly<Record<Calling, CallingDef>> = {
  cautious: {
    displayName: 'Survivor',
    motto: 'Keeps the village alive through the worst seasons.',
    glyph: '⛨',
    accessory: 'wood_bundle',
    drainMultiplier: 0.85,
    visibilityBonus: 0,
    shareRpMultiplier: 1,
    tileFirstRpMultiplier: 1,
    indoorResearchMultiplier: 1,
    predictionRpMultiplier: 1,
    actionRewardBonus: {
      seek_shelter: 0.04,
      eat: 0.02,
      rest: 0.02,
    },
  },
  explorer: {
    displayName: 'Pioneer',
    motto: "Walks the valley's edges and brings back what's out there.",
    glyph: '↗',
    accessory: 'walking_stick',
    drainMultiplier: 1,
    visibilityBonus: 2,
    shareRpMultiplier: 1,
    tileFirstRpMultiplier: 2,
    indoorResearchMultiplier: 1,
    predictionRpMultiplier: 1,
    actionRewardBonus: {
      move: 0.008,
    },
  },
  social: {
    displayName: 'Communicator',
    motto: 'Carries warnings faster than the storm.',
    glyph: '✉',
    accessory: 'horn',
    drainMultiplier: 1,
    visibilityBonus: 0,
    shareRpMultiplier: 2,
    tileFirstRpMultiplier: 1,
    indoorResearchMultiplier: 1,
    predictionRpMultiplier: 1,
    actionRewardBonus: {
      share_observation: 0.10,
    },
  },
  industrious: {
    displayName: 'Scholar',
    motto: 'Turns long days into knowledge for the next generation.',
    glyph: '✎',
    accessory: 'book',
    drainMultiplier: 1,
    visibilityBonus: 0,
    shareRpMultiplier: 1,
    tileFirstRpMultiplier: 1,
    indoorResearchMultiplier: 1.5,
    predictionRpMultiplier: 1,
    actionRewardBonus: {
      research: 0.08,
      read_instrument: 0.02,
    },
  },
  analytical: {
    displayName: 'Forecaster',
    motto: 'Reads the sky and gives the village its odds.',
    glyph: '☼',
    accessory: 'thermometer',
    drainMultiplier: 1,
    visibilityBonus: 0,
    shareRpMultiplier: 1,
    tileFirstRpMultiplier: 1,
    indoorResearchMultiplier: 1,
    predictionRpMultiplier: 1.5,
    actionRewardBonus: {
      read_instrument: 0.08,
      share_observation: 0.03,
    },
  },
};

const FALLBACK = CALLING_DEFS.cautious;

/** Lookup with a safe fallback for legacy/unknown archetype strings. */
export function callingDef(archetype: string): CallingDef {
  return (CALLING_DEFS as Record<string, CallingDef | undefined>)[archetype] ?? FALLBACK;
}

/** Reward delta for the given action under this calling (0 when unbonused). */
export function callingActionBonus(archetype: string, actionKind: string): number {
  const def = callingDef(archetype);
  return (def.actionRewardBonus as Record<string, number | undefined>)[actionKind] ?? 0;
}

export const CALLING_IDS: readonly Calling[] = [
  'cautious',
  'explorer',
  'social',
  'industrious',
  'analytical',
];

export { CALLING_DEFS };
