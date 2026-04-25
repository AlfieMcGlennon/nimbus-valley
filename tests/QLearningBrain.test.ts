import { describe, it, expect } from 'vitest';

import { QLearningBrain, type Observation, type Action } from '@/brains';
import { neutralTraits } from '@/data';
import { mulberry32 } from '@/utils';

function mkObs(
  stateBias: { food?: number; warmth?: number } = {},
  tick = 0,
): Observation {
  return {
    self: {
      needs: {
        food: stateBias.food ?? 0.8,
        water: 0.8,
        warmth: stateBias.warmth ?? 0.8,
        energy: 0.8,
        health: 0.9,
      },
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
      humidity: 0.4,
      cloudCover: 0.3,
      z500Anomaly: 0,
    },
    inShelter: false,
    terrain: 'grassland',
    season: 'spring',
    tick,
    unlockedTiers: [0],
    tier0Sense: { feelsLike: 2, isWet: 0, isDay: 1, seasonQuarter: 0 },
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

const AVAIL: Action[] = [
  { kind: 'rest' },
  { kind: 'eat' },
  { kind: 'drink' },
];

describe('QLearningBrain', () => {
  it('prefers the action that rewards in a toy two-state world', () => {
    // State A (food low): eating gives +1 reward.
    // State B (food fine): resting gives +1 reward, everything else 0.
    const brain = new QLearningBrain({
      rng: mulberry32(1),
      learningRate: 0.4,
      discount: 0.9,
      epsilon: 0.3,
      epsilonDecay: 0.999,
    });

    for (let step = 0; step < 3000; step++) {
      const isA = step % 2 === 0;
      const obs = mkObs(isA ? { food: 0.1 } : { food: 0.9 }, step);
      brain.observe(obs);
      const action = brain.decideAction(AVAIL);
      let reward = 0;
      if (isA && action.kind === 'eat') reward = 1;
      if (!isA && action.kind === 'rest') reward = 1;
      // Pretend the next tick's observation is the OTHER state.
      const next = mkObs(isA ? { food: 0.9 } : { food: 0.1 }, step + 1);
      brain.learn(reward, next);
    }

    // Drive epsilon to 0 by setting epsilonMin below epsilon and decaying —
    // we already let the brain learn, now test greedy behaviour.
    // Force greedy by observing each state and checking the highest-Q action.
    const inspectEat = new QLearningBrain({ rng: mulberry32(99), epsilon: 0 });
    // Use the outer brain's getInspectionData to read top actions from the
    // low-food state after observing it.
    brain.observe(mkObs({ food: 0.1 }, 10000));
    brain.decideAction(AVAIL);
    const low = brain.getInspectionData().detail as { topActions: { action: string; q: number }[] };
    expect(low.topActions[0]!.action).toBe('eat');

    brain.observe(mkObs({ food: 0.9 }, 10001));
    brain.decideAction(AVAIL);
    const high = brain.getInspectionData().detail as { topActions: { action: string; q: number }[] };
    expect(high.topActions[0]!.action).toBe('rest');
    // Suppress unused var warning.
    void inspectEat;
  });

  it('epsilon decays over learn calls', () => {
    const brain = new QLearningBrain({
      rng: mulberry32(1),
      epsilon: 0.3,
      epsilonMin: 0.05,
      epsilonDecay: 0.9,
    });
    brain.observe(mkObs());
    brain.decideAction(AVAIL);
    brain.learn(0, mkObs({}, 1));
    brain.learn(0, mkObs({}, 2));
    const d = brain.getInspectionData().detail as { epsilon: number };
    expect(d.epsilon).toBeLessThan(0.3);
    expect(d.epsilon).toBeGreaterThanOrEqual(0.05);
  });
});
