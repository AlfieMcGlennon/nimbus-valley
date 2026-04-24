import { describe, it, expect } from 'vitest';

import { createBrain, deserializeBrain } from '@/brains';
import type { Observation } from '@/brains';
import type { BrainType } from '@/config';
import { neutralTraits } from '@/data';
import { mulberry32 } from '@/utils';

function mkObs(tick: number): Observation {
  return {
    self: {
      needs: { food: 0.6, water: 0.6, warmth: 0.6, energy: 0.6, health: 0.9 },
      traits: neutralTraits(),
      x: 0,
      y: 0,
      carrying: { food: 1, wood: 0, stone: 0, water: 1 },
    },
    localWeather: {
      temperatureC: 15,
      precipitation: 0.2,
      pressureAnomalyHpa: 0,
      windSpeed: 3,
      windDirection: 0,
      humidity: 0.5,
      cloudCover: 0.4,
      z500Anomaly: 0,
    },
    inShelter: false,
    terrain: 'grassland',
    season: 'spring',
    tick,
    unlockedTiers: [0],
    tier0Sense: { feelsLike: 0, isWet: 0, isDay: 1, seasonQuarter: 0 },
    nearby: {
      food: null,
      water: null,
      shelter: null,
      wood: null,
      fertileSoil: null,
      peer: null,
    },
  };
}

describe('BrainFactory', () => {
  const types: BrainType[] = ['rule_based', 'q_learning', 'neural_net', 'evolutionary', 'ppo'];

  for (const type of types) {
    it(`creates a ${type} brain and round-trips via serialize/deserialize`, () => {
      const rng = mulberry32(77);
      const brain = createBrain(type, rng);
      expect(brain.type).toBe(type);

      // Exercise it a bit so state is non-trivial.
      brain.observe(mkObs(0));
      brain.predict(1);
      const action = brain.decideAction([{ kind: 'rest' }, { kind: 'eat' }]);
      expect(action).toBeDefined();
      brain.learn(0.1, mkObs(1));

      const snap = JSON.parse(JSON.stringify(brain.serialize())) as ReturnType<
        typeof brain.serialize
      >;
      const restored = deserializeBrain(snap, mulberry32(88));
      expect(restored.type).toBe(type);
      // Can still make decisions post-restore.
      restored.observe(mkObs(2));
      const action2 = restored.decideAction([{ kind: 'rest' }]);
      expect(action2).toBeDefined();
    });
  }
});
