// Reward — survival-focused outcome reward shared by every learning brain.
//
// Spec 5.3 (OpenAI hide-and-seek, reward-shape philosophy):
//   "Keep rewards simple and survival-focused. Don't reward specific
//    behaviours (using tools, building shelter) — reward outcomes
//    (being alive, being fed, being warm). Let tool use emerge because
//    it improves outcomes."
//
// The reward is a scalar per agent per tick. It is computed from:
//   - weighted deltas of the five needs (positive when a need rose,
//     negative when it fell)
//   - a small per-tick alive bonus
//   - a prediction-accuracy bonus (small, so predictions do not dominate
//     survival)
//   - a one-shot death penalty
//
// Learning brains import `computeReward`. The rule-based brain ignores it.

import type { Agent } from './Agent';
import type { Observation } from '@/brains';

export interface RewardComponents {
  needsDelta: number;
  alive: number;
  prediction: number;
  death: number;
  total: number;
}

const WEIGHTS = {
  food: 0.5,
  water: 0.5,
  warmth: 0.5,
  energy: 0.2,
  health: 0.8,
  alivePerTick: 0.05,
  prediction: 0.2,
  death: -1,
} as const;

export function computeReward(
  agent: Agent,
  previousObs: Observation,
  predictionBrier: number | null,
): RewardComponents {
  if (!agent.alive) {
    return {
      needsDelta: 0,
      alive: 0,
      prediction: 0,
      death: WEIGHTS.death,
      total: WEIGHTS.death,
    };
  }
  const prev = previousObs.self.needs;
  const now = agent.needs;
  const needsDelta =
    (now.food - prev.food) * WEIGHTS.food +
    (now.water - prev.water) * WEIGHTS.water +
    (now.warmth - prev.warmth) * WEIGHTS.warmth +
    (now.energy - prev.energy) * WEIGHTS.energy +
    (now.health - prev.health) * WEIGHTS.health;

  // Prediction reward: 1 - Brier (so perfect prediction ≈ 1, worst ≈ 0).
  // Passed in because only the engine sees the actual reality for scoring;
  // brains do not self-score.
  const prediction =
    predictionBrier !== null ? (1 - predictionBrier) * WEIGHTS.prediction : 0;

  const alive = WEIGHTS.alivePerTick;

  return {
    needsDelta,
    alive,
    prediction,
    death: 0,
    total: needsDelta + alive + prediction,
  };
}
