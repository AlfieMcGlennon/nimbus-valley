// Callings (R1a) — verify that per-calling reward weights and mechanical
// perks are wired correctly. The behavioural divergence between agents is
// driven entirely by this configuration table — if it regresses, the whole
// "agents diverge by calling" promise collapses.

import { describe, it, expect } from 'vitest';

import {
  ARCHETYPE_IDS,
  CALLING_DEFS,
  CALLING_IDS,
  callingActionBonus,
  callingDef,
} from '@/data';

describe('Callings — configuration', () => {
  it('exports one calling per archetype, with a stable id set', () => {
    expect(new Set(CALLING_IDS)).toEqual(new Set(ARCHETYPE_IDS));
    expect(Object.keys(CALLING_DEFS).sort()).toEqual([...ARCHETYPE_IDS].sort());
  });

  it('every calling has a non-empty display name, motto, glyph and accessory', () => {
    for (const id of CALLING_IDS) {
      const def = CALLING_DEFS[id];
      expect(def.displayName.length).toBeGreaterThan(0);
      expect(def.motto.length).toBeGreaterThan(0);
      expect(def.glyph.length).toBeGreaterThan(0);
      expect(def.accessory.length).toBeGreaterThan(0);
    }
  });

  it('callingDef falls back to Survivor for unknown archetype strings', () => {
    expect(callingDef('nonexistent_archetype').displayName).toBe('Survivor');
  });
});

describe('Callings — reward weights drive behavioural divergence', () => {
  it('Survivor takes less passive drain than every other calling', () => {
    const survivor = callingDef('cautious').drainMultiplier;
    for (const id of CALLING_IDS) {
      if (id === 'cautious') continue;
      expect(survivor).toBeLessThan(callingDef(id).drainMultiplier);
    }
  });

  it('Pioneer sees further than every other calling', () => {
    const pioneer = callingDef('explorer').visibilityBonus;
    expect(pioneer).toBeGreaterThan(0);
    for (const id of CALLING_IDS) {
      if (id === 'explorer') continue;
      expect(pioneer).toBeGreaterThan(callingDef(id).visibilityBonus);
    }
  });

  it('Communicator amplifies share-observation RP more than any other calling', () => {
    const communicator = callingDef('social').shareRpMultiplier;
    expect(communicator).toBeGreaterThan(1);
    for (const id of CALLING_IDS) {
      if (id === 'social') continue;
      expect(communicator).toBeGreaterThan(callingDef(id).shareRpMultiplier);
    }
  });

  it('Pioneer amplifies tile-first RP more than any other calling', () => {
    const pioneer = callingDef('explorer').tileFirstRpMultiplier;
    expect(pioneer).toBeGreaterThan(1);
    for (const id of CALLING_IDS) {
      if (id === 'explorer') continue;
      expect(pioneer).toBeGreaterThan(callingDef(id).tileFirstRpMultiplier);
    }
  });

  it('Scholar amplifies indoor-research RP more than any other calling', () => {
    const scholar = callingDef('industrious').indoorResearchMultiplier;
    expect(scholar).toBeGreaterThan(1);
    for (const id of CALLING_IDS) {
      if (id === 'industrious') continue;
      expect(scholar).toBeGreaterThan(callingDef(id).indoorResearchMultiplier);
    }
  });

  it('Forecaster amplifies prediction RP more than any other calling', () => {
    const forecaster = callingDef('analytical').predictionRpMultiplier;
    expect(forecaster).toBeGreaterThan(1);
    for (const id of CALLING_IDS) {
      if (id === 'analytical') continue;
      expect(forecaster).toBeGreaterThan(callingDef(id).predictionRpMultiplier);
    }
  });
});

describe('Callings — per-action reward bonuses', () => {
  it('rewards calling-aligned actions for every calling', () => {
    expect(callingActionBonus('cautious', 'seek_shelter')).toBeGreaterThan(0);
    expect(callingActionBonus('explorer', 'move')).toBeGreaterThan(0);
    expect(callingActionBonus('social', 'share_observation')).toBeGreaterThan(0);
    expect(callingActionBonus('industrious', 'research')).toBeGreaterThan(0);
    expect(callingActionBonus('analytical', 'read_instrument')).toBeGreaterThan(0);
  });

  it('does not reward unaligned actions (Survivor gets no move bonus, Pioneer no rest bonus)', () => {
    expect(callingActionBonus('cautious', 'move')).toBe(0);
    expect(callingActionBonus('explorer', 'rest')).toBe(0);
    expect(callingActionBonus('industrious', 'move')).toBe(0);
  });

  it('Communicator gets a much bigger share-observation bonus than the Forecaster (who also shares casually)', () => {
    const comm = callingActionBonus('social', 'share_observation');
    const fc = callingActionBonus('analytical', 'share_observation');
    expect(comm).toBeGreaterThan(fc);
  });

  it('returns zero for unknown actions (under the fallback profile)', () => {
    expect(callingActionBonus('cautious', 'nonexistent_action')).toBe(0);
    expect(callingActionBonus('unknown_archetype', 'nonexistent_action')).toBe(0);
  });
});
