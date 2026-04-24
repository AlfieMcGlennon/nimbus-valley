// archetypes.ts — agent archetype presets.
//
// Spec Section 2.2 defines five archetypes. Each is a template: the agent
// inherits fixed colour and starting tendencies, and gets numeric trait
// values sampled from per-trait ranges. Under `traitMode: 'aesthetic'`
// (spec Section 2.2), the trait sampling is skipped and every agent uses
// the neutral midpoint — useful for pure brain-type comparison studies.
//
// Traits (all in [0, 1], spec 2.2):
//   resilience     — damage absorption from weather, recovery speed
//   curiosity      — exploration radius, willingness to try new actions
//   cooperation    — likelihood of sharing observations, group research
//   stamina        — actions per day, work duration before rest
//   learningRate   — speed of brain weight / Q-table updates

import type { Rng } from '@/utils';
import { clamp01 } from '@/utils';

export type ArchetypeId =
  | 'cautious'
  | 'explorer'
  | 'social'
  | 'industrious'
  | 'analytical';

export const ARCHETYPE_IDS: readonly ArchetypeId[] = [
  'cautious',
  'explorer',
  'social',
  'industrious',
  'analytical',
] as const;

export type TraitName =
  | 'resilience'
  | 'curiosity'
  | 'cooperation'
  | 'stamina'
  | 'learningRate';

export type Traits = Readonly<Record<TraitName, number>>;

/** Per-trait sampling range. `[min, max]` inclusive of min, exclusive of max. */
export type TraitRange = readonly [number, number];

export interface ArchetypeDefinition {
  id: ArchetypeId;
  displayName: string;
  /** Hex RGB colour for the renderer placeholder. */
  colour: number;
  /** One-line description for the inspector UI. */
  description: string;
  ranges: Readonly<Record<TraitName, TraitRange>>;
}

const NEUTRAL_RANGE: TraitRange = [0.4, 0.6];

export const ARCHETYPES: Readonly<Record<ArchetypeId, ArchetypeDefinition>> = Object.freeze({
  cautious: {
    id: 'cautious',
    displayName: 'Cautious',
    colour: 0x6dcaff,
    description: 'High resilience, low curiosity — shelters and stockpiles.',
    ranges: {
      resilience: [0.65, 0.9],
      curiosity: [0.1, 0.35],
      cooperation: NEUTRAL_RANGE,
      stamina: [0.4, 0.6],
      learningRate: NEUTRAL_RANGE,
    },
  },
  explorer: {
    id: 'explorer',
    displayName: 'Explorer',
    colour: 0xffd96d,
    description: 'High curiosity, low cooperation — ranges far, finds more.',
    ranges: {
      resilience: [0.4, 0.6],
      curiosity: [0.7, 0.95],
      cooperation: [0.1, 0.35],
      stamina: [0.55, 0.75],
      learningRate: NEUTRAL_RANGE,
    },
  },
  social: {
    id: 'social',
    displayName: 'Social',
    colour: 0xff8fd1,
    description: 'High cooperation, lower resilience — shares info, coordinates.',
    ranges: {
      resilience: [0.3, 0.5],
      curiosity: NEUTRAL_RANGE,
      cooperation: [0.7, 0.95],
      stamina: NEUTRAL_RANGE,
      learningRate: NEUTRAL_RANGE,
    },
  },
  industrious: {
    id: 'industrious',
    displayName: 'Industrious',
    colour: 0xb28c59,
    description: 'High stamina, balanced elsewhere — works long, builds much.',
    ranges: {
      resilience: NEUTRAL_RANGE,
      curiosity: NEUTRAL_RANGE,
      cooperation: NEUTRAL_RANGE,
      stamina: [0.75, 0.95],
      learningRate: NEUTRAL_RANGE,
    },
  },
  analytical: {
    id: 'analytical',
    displayName: 'Analytical',
    colour: 0x9d7bff,
    description: 'High learning rate, lower stamina — sees patterns, tires fast.',
    ranges: {
      resilience: NEUTRAL_RANGE,
      curiosity: [0.55, 0.75],
      cooperation: NEUTRAL_RANGE,
      stamina: [0.25, 0.45],
      learningRate: [0.75, 0.95],
    },
  },
});

export const TRAIT_NAMES: readonly TraitName[] = [
  'resilience',
  'curiosity',
  'cooperation',
  'stamina',
  'learningRate',
] as const;

/** Sample a Traits object for the given archetype using the supplied RNG. */
export function rollTraits(archetype: ArchetypeId, rng: Rng): Traits {
  const def = ARCHETYPES[archetype];
  const out: Record<TraitName, number> = {
    resilience: 0,
    curiosity: 0,
    cooperation: 0,
    stamina: 0,
    learningRate: 0,
  };
  for (const trait of TRAIT_NAMES) {
    const [min, max] = def.ranges[trait];
    out[trait] = clamp01(rng.nextFloat(min, max));
  }
  return out;
}

/** Aesthetic mode (spec 2.2) — return neutral 0.5 for every trait. */
export function neutralTraits(): Traits {
  return {
    resilience: 0.5,
    curiosity: 0.5,
    cooperation: 0.5,
    stamina: 0.5,
    learningRate: 0.5,
  };
}
