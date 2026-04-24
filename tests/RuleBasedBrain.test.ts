import { describe, it, expect } from 'vitest';

import { RuleBasedBrain, type Action, type Observation } from '@/brains';
import { neutralTraits } from '@/data';
import { mulberry32 } from '@/utils';

function mkObs(overrides: Partial<Observation> = {}): Observation {
  const base: Observation = {
    self: {
      needs: { food: 0.8, warmth: 0.8, health: 1, water: 0.8, energy: 0.8 },
      traits: neutralTraits(),
      x: 0,
      y: 0,
      carrying: { food: 1, wood: 0, stone: 0, water: 1 },
    },
    localWeather: {
      temperatureC: 15,
      precipitation: 0,
      pressureAnomalyHpa: 0,
      windSpeed: 2,
      windDirection: 0,
      humidity: 0.5,
      cloudCover: 0.5,
      z500Anomaly: 0,
    },
    inShelter: false,
    terrain: 'grassland',
    season: 'summer',
    tick: 0,
    unlockedTiers: [0],
    tier0Sense: { feelsLike: 0.5, isWet: 0, isDay: 1, seasonQuarter: 1 },
    nearby: {
      food: null,
      water: null,
      shelter: null,
      wood: null,
      fertileSoil: null,
      peer: null,
    },
  };
  return { ...base, ...overrides };
}

const AVAILABLE: Action[] = [
  { kind: 'rest' },
  { kind: 'eat' },
  { kind: 'drink' },
  { kind: 'move', dx: 1, dy: 0 },
  { kind: 'move', dx: -1, dy: 0 },
  { kind: 'move', dx: 0, dy: 1 },
  { kind: 'move', dx: 0, dy: -1 },
  { kind: 'move', dx: 1, dy: 1 },
  { kind: 'move', dx: 1, dy: -1 },
  { kind: 'move', dx: -1, dy: 1 },
  { kind: 'move', dx: -1, dy: -1 },
  { kind: 'seek_shelter' },
  { kind: 'plant' },
  { kind: 'harvest' },
  { kind: 'gather', resource: 'food' },
  { kind: 'gather', resource: 'water' },
];

describe('RuleBasedBrain', () => {
  it('eats when food is critical and food is in inventory', () => {
    const brain = new RuleBasedBrain({ rng: mulberry32(1) });
    const obs = mkObs({
      self: {
        ...mkObs().self,
        needs: { food: 0.1, warmth: 0.8, health: 1, water: 0.8, energy: 0.8 },
      },
    });
    brain.observe(obs);
    const action = brain.decideAction(AVAILABLE);
    expect(action.kind).toBe('eat');
  });

  it('seeks shelter when cold and exposed', () => {
    const brain = new RuleBasedBrain({ rng: mulberry32(2) });
    const obs = mkObs({
      self: {
        ...mkObs().self,
        needs: { food: 0.8, warmth: 0.2, health: 1, water: 0.8, energy: 0.8 },
      },
      inShelter: false,
    });
    brain.observe(obs);
    const action = brain.decideAction(AVAILABLE);
    expect(action.kind).toBe('seek_shelter');
  });

  it('plants on fertile soil in spring', () => {
    const brain = new RuleBasedBrain({ rng: mulberry32(3) });
    const obs = mkObs({ terrain: 'fertile_soil', season: 'spring' });
    brain.observe(obs);
    const action = brain.decideAction(AVAILABLE);
    expect(action.kind).toBe('plant');
  });

  it('harvests in autumn when harvest is available', () => {
    const brain = new RuleBasedBrain({ rng: mulberry32(4) });
    const obs = mkObs({ season: 'autumn' });
    brain.observe(obs);
    const action = brain.decideAction(AVAILABLE);
    expect(action.kind).toBe('harvest');
  });

  it('produces a persistence weather prediction once the thermometer unlocks', () => {
    // With a thermometer (Tier 1), the brain uses persistence-plus-seasonal-
    // regression: 0.85 * current + 0.15 * seasonal mean. Summer mean = 22.
    // 22.5 * 0.85 + 22 * 0.15 ≈ 22.425.
    const brain = new RuleBasedBrain({ rng: mulberry32(5) });
    const obs = mkObs({
      unlockedTiers: [0, 1, 2],
      localWeather: {
        ...mkObs().localWeather,
        temperatureC: 22.5,
        precipitation: 0.3,
      },
    });
    brain.observe(obs);
    const pred = brain.predict(10);
    expect(pred.forTick).toBe(10);
    expect(pred.temperatureC).toBeCloseTo(22.425, 2);
    // Tier 2 scales precipitation persistence by 0.8.
    expect(pred.precipitation).toBeCloseTo(0.24, 2);
  });

  it('at Tier 0 the prediction is a crude feelsLike bin guess', () => {
    // Without instruments, the agent can only report "it feels warm" — so
    // the forecast maps back to the bin centre (19°C for warm). Real
    // temperature of 22.5°C therefore has a 3-4°C error.
    const brain = new RuleBasedBrain({ rng: mulberry32(5) });
    const obs = mkObs({
      unlockedTiers: [0],
      tier0Sense: { feelsLike: 0.5, isWet: 0, isDay: 1, seasonQuarter: 1 },
      localWeather: {
        ...mkObs().localWeather,
        temperatureC: 0, // tier-gated; engine would zero this at Tier 0
        precipitation: 0,
      },
    });
    brain.observe(obs);
    const pred = brain.predict(10);
    // Warm bin "best guess" is 17°C (deliberately offset so it produces
    // meaningful error against continuous real temperatures like 22°C).
    expect(pred.temperatureC).toBe(17);
    expect(pred.confidence).toBeLessThan(0.2);
  });

  it('exposes last action and last prediction via inspection', () => {
    const brain = new RuleBasedBrain({ rng: mulberry32(6) });
    brain.observe(mkObs());
    brain.predict(1);
    brain.decideAction(AVAILABLE);
    const data = brain.getInspectionData();
    expect(data.brainType).toBe('rule_based');
    expect(data.lastAction).toBeDefined();
    expect(data.lastPrediction).toBeDefined();
  });

  it('is deterministic given the same RNG seed', () => {
    const a = new RuleBasedBrain({ rng: mulberry32(99) });
    const b = new RuleBasedBrain({ rng: mulberry32(99) });
    a.observe(mkObs());
    b.observe(mkObs());
    const moves = 10;
    for (let i = 0; i < moves; i++) {
      expect(a.decideAction(AVAILABLE)).toEqual(b.decideAction(AVAILABLE));
    }
  });
});
