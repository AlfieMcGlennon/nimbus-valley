// ForecastMarket — zero-sum adversarial pressure between villages.
//
// Rework v1's central mechanic for breaking convergence. Under the original
// framing (all villages share the same weather, same reward, same observation
// space) the five architectures converged on the same policy — that's a
// theorem about RL, not a bug. The market introduces *adversarial pressure*
// between villages: each season every village gets a payout based on how its
// forecast skill compares to its neighbours'. Best forecasters take food
// from worst. Pure information competition, no combat — minimum new
// mechanic, maximum divergence pressure.
//
// Wiring: SimulationEngine calls `runForecastMarketRound` on every
// `season_change` event when `config.research.forecastMarket?.enabled`.
// The payouts mutate `community.shared.food` directly and emit
// `market_payout` events for chronicle/UI.

import type { Community } from './Community';
import type { EventBus } from './EventBus';
import type { PredictionTracker } from './PredictionTracker';

/**
 * Default magnitude — multiplier on (skill - mean_skill) per village.
 * Skill deviation ~0.1 → payout ~10 food. Over 4 seasons that's ~40 food
 * transfer per year, against a backdrop of ~50–80 food shared stock for
 * a ~10-agent village. Tunable through config.
 */
export const DEFAULT_FORECAST_MARKET_K = 100;

/**
 * Minimum prediction samples a single agent must have contributed before
 * counting toward their village's market score. Stops the market firing on
 * one-tick anomalies in the first season.
 */
export const DEFAULT_MIN_SAMPLES_PER_AGENT = 5;

export interface ForecastMarketConfig {
  enabled: boolean;
  /** Multiplier on skill-deviation when computing payouts. */
  k?: number;
  /** Minimum samples an agent must have to count. */
  minSamplesPerAgent?: number;
}

export interface MarketRoundResult {
  participants: number;
  /** Payouts per community after clamping. Negative = surrendered food. */
  payoutsByCommunity: Map<string, number>;
  /** Composite skill per participating community. */
  skillsByCommunity: Map<string, number>;
}

/**
 * Run one market round and apply payouts in-place to community food.
 * Returns a structured result for tests / harness. Emits `market_payout`
 * events for each participating community.
 *
 * Pure modulo the bus emit — given the same communities, predictions,
 * and config it produces the same payouts. No randomness inside.
 */
export function runForecastMarketRound(
  communities: ReadonlyMap<string, Community>,
  predictions: PredictionTracker,
  tick: number,
  events: EventBus,
  config: ForecastMarketConfig = { enabled: true },
): MarketRoundResult {
  const k = config.k ?? DEFAULT_FORECAST_MARKET_K;
  const minSamples = config.minSamplesPerAgent ?? DEFAULT_MIN_SAMPLES_PER_AGENT;

  // Compute per-village mean composite skill from agents with enough samples.
  const scores: { id: string; skill: number; agentCount: number }[] = [];
  for (const c of communities.values()) {
    let skillSum = 0;
    let n = 0;
    for (const agent of c.livingAgents()) {
      const s = predictions.agentSkill(agent.id);
      if (s.samples >= minSamples) {
        skillSum += s.composite;
        n++;
      }
    }
    if (n > 0) scores.push({ id: c.id, skill: skillSum / n, agentCount: n });
  }

  const result: MarketRoundResult = {
    participants: scores.length,
    payoutsByCommunity: new Map(),
    skillsByCommunity: new Map(),
  };

  // Need at least two villages with predictions before a market can form.
  if (scores.length < 2) return result;

  // Compute deviations from mean. Sum-zero by construction.
  const meanSkill = scores.reduce((a, s) => a + s.skill, 0) / scores.length;
  const sortedByRank = [...scores].sort((a, b) => b.skill - a.skill);

  for (const s of scores) {
    result.skillsByCommunity.set(s.id, s.skill);
  }

  for (const s of scores) {
    let payout = k * (s.skill - meanSkill);
    const c = communities.get(s.id);
    if (!c) continue;
    // Clamp negative payouts so a village cannot owe more food than it has.
    if (payout < 0 && Math.abs(payout) > c.shared.food) {
      payout = -c.shared.food;
    }
    c.shared.food += payout;
    result.payoutsByCommunity.set(s.id, payout);

    const rank = sortedByRank.findIndex((x) => x.id === s.id) + 1;
    events.emit({
      type: 'market_payout',
      tick,
      communityId: s.id,
      meanSkill: s.skill,
      payoutFood: payout,
      rank,
      participants: scores.length,
    });
  }

  return result;
}
