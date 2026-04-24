import { describe, it, expect } from 'vitest';

import {
  ARCHETYPES,
  ARCHETYPE_IDS,
  TRAIT_NAMES,
  neutralTraits,
  rollTraits,
  type ArchetypeId,
} from '@/data';
import { mulberry32 } from '@/utils';

describe('archetypes', () => {
  it('every archetype id resolves to a definition', () => {
    for (const id of ARCHETYPE_IDS) {
      expect(ARCHETYPES[id].id).toBe(id);
      expect(ARCHETYPES[id].displayName).toBeTruthy();
    }
  });

  it('rollTraits produces values inside the archetype range', () => {
    const rng = mulberry32(99);
    for (const id of ARCHETYPE_IDS) {
      const arche: ArchetypeId = id;
      for (let i = 0; i < 100; i++) {
        const traits = rollTraits(arche, rng);
        for (const trait of TRAIT_NAMES) {
          const [min, max] = ARCHETYPES[arche].ranges[trait];
          expect(traits[trait]).toBeGreaterThanOrEqual(min);
          expect(traits[trait]).toBeLessThanOrEqual(max);
        }
      }
    }
  });

  it('neutralTraits returns 0.5 for every trait', () => {
    const t = neutralTraits();
    for (const trait of TRAIT_NAMES) {
      expect(t[trait]).toBe(0.5);
    }
  });

  it('same RNG seed produces identical trait rolls', () => {
    const a = rollTraits('explorer', mulberry32(7));
    const b = rollTraits('explorer', mulberry32(7));
    expect(a).toEqual(b);
  });
});
