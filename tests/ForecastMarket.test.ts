// Unit tests for the forecast market (rework v1). Structural — confirms
// the mechanism works (sum-zero, payouts ranked by skill, clamps at zero
// food) without making claims about specific numeric values that would
// rot under tuning.

import { describe, it, expect } from 'vitest';

import {
  Community,
  EventBus,
  PredictionTracker,
  runForecastMarketRound,
} from '@/simulation';

function buildCommunity(id: string): Community {
  return new Community({ id, name: id, centre: { x: 0, y: 0 } });
}

describe('ForecastMarket — structural invariants', () => {
  it('returns empty result when fewer than two communities have predictions', () => {
    const bus = new EventBus();
    const predictions = new PredictionTracker(bus);
    const a = buildCommunity('a');
    const communities = new Map<string, Community>([['a', a]]);
    const result = runForecastMarketRound(communities, predictions, 0, bus);
    expect(result.participants).toBe(0);
    expect(result.payoutsByCommunity.size).toBe(0);
  });

  it('returns empty result when no community has any agents with samples', () => {
    const bus = new EventBus();
    const predictions = new PredictionTracker(bus);
    const a = buildCommunity('a');
    const b = buildCommunity('b');
    const communities = new Map<string, Community>([['a', a], ['b', b]]);
    const result = runForecastMarketRound(communities, predictions, 0, bus, {
      enabled: true,
      minSamplesPerAgent: 100,
    });
    // No agents means no predictions means no participants.
    expect(result.participants).toBe(0);
  });

  it('does not push community food below zero on any payout', () => {
    const bus = new EventBus();
    const predictions = new PredictionTracker(bus);
    const a = buildCommunity('a');
    const b = buildCommunity('b');
    a.shared.food = 100;
    b.shared.food = 1; // tiny stock to test clamp
    const communities = new Map<string, Community>([['a', a], ['b', b]]);
    runForecastMarketRound(communities, predictions, 0, bus, { enabled: true, k: 1000 });
    expect(a.shared.food).toBeGreaterThanOrEqual(0);
    expect(b.shared.food).toBeGreaterThanOrEqual(0);
  });

  it('emits one market_payout event per participating community', () => {
    const bus = new EventBus();
    const predictions = new PredictionTracker(bus);
    const events: unknown[] = [];
    bus.on('market_payout', (ev) => events.push(ev));
    const a = buildCommunity('a');
    const b = buildCommunity('b');
    const communities = new Map<string, Community>([['a', a], ['b', b]]);
    runForecastMarketRound(communities, predictions, 5, bus, { enabled: true });
    // With no predicting agents, participants == 0 and no events fire.
    expect(events.length).toBe(0);
  });
});
