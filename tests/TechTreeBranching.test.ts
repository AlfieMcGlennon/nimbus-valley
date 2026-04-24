import { describe, it, expect, vi } from 'vitest';

import {
  EventBus,
  ResearchLog,
  NODE_COST_TICKS,
  NODE_META,
  INSTRUMENTS_BY_NODE,
  unlockedTiersFor,
} from '@/simulation';

describe('TechTree branching (sweep3/4)', () => {
  it('starts at innate with thermometer as the first goal', () => {
    const log = new ResearchLog('c1');
    expect(log.unlocked.has('innate')).toBe(true);
    expect(log.currentGoal).toBe('thermometer');
    expect(log.currentTier).toBe(0);
  });

  it('after thermometer, both precipwind and barometer become available choices', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    expect(log.unlocked.has('thermometer')).toBe(true);
    const choices = log.availableChoices();
    expect(new Set(choices)).toEqual(new Set(['precipwind', 'barometer']));
  });

  it('station requires both precipwind and barometer', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    // With only precipwind, station should not be available.
    log.setGoal('precipwind');
    log.contribute(NODE_COST_TICKS.precipwind, bus, 0);
    expect(log.availableChoices()).not.toContain('station');
    expect(log.availableChoices()).toContain('barometer');
    // Once barometer is also unlocked, station becomes available.
    log.setGoal('barometer');
    log.contribute(NODE_COST_TICKS.barometer, bus, 0);
    expect(log.availableChoices()).toContain('station');
  });

  it('omniscience requires both communication and circulation', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    // Drive every prerequisite except one branch.
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    log.setGoal('precipwind'); log.contribute(NODE_COST_TICKS.precipwind, bus, 0);
    log.setGoal('barometer');  log.contribute(NODE_COST_TICKS.barometer, bus, 0);
    log.setGoal('station');    log.contribute(NODE_COST_TICKS.station, bus, 0);
    log.setGoal('circulation'); log.contribute(NODE_COST_TICKS.circulation, bus, 0);
    expect(log.availableChoices()).not.toContain('omniscience');
    log.setGoal('communication'); log.contribute(NODE_COST_TICKS.communication, bus, 0);
    expect(log.availableChoices()).toContain('omniscience');
  });

  it('tech_unlocked events carry the node identifier', () => {
    const bus = new EventBus();
    const fired = vi.fn();
    bus.on('tech_unlocked', fired);
    const log = new ResearchLog('c1');
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    expect(fired).toHaveBeenCalled();
    expect(fired.mock.calls[0]![0].node).toBe('thermometer');
    expect(fired.mock.calls[0]![0].tier).toBe(1);
  });

  it('INSTRUMENTS_BY_NODE distinguishes communication from circulation', () => {
    expect(INSTRUMENTS_BY_NODE.communication).toContain('signal_tower');
    expect(INSTRUMENTS_BY_NODE.communication).not.toContain('observatory');
    expect(INSTRUMENTS_BY_NODE.circulation).toContain('observatory');
    expect(INSTRUMENTS_BY_NODE.circulation).not.toContain('signal_tower');
  });

  it('unlockedTiersFor is non-contiguous when only one branch is researched', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    log.setGoal('barometer');
    log.contribute(NODE_COST_TICKS.barometer, bus, 0);
    const tiers = unlockedTiersFor(log);
    // innate(0), thermometer(1), barometer(3) — no Tier 2.
    expect(tiers).toEqual([0, 1, 3]);
    // All meta lookups still resolve.
    expect(NODE_META.barometer.name).toBe('Barometer');
  });

  it('snapshot round-trips unlocked set + current goal + progress', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    log.setGoal('barometer');
    log.contribute(100, bus, 10);
    const snap = JSON.parse(JSON.stringify(log.toSnapshot()));
    const revived = new ResearchLog('c1');
    revived.restoreFromSnapshot(snap);
    expect(revived.unlocked.has('thermometer')).toBe(true);
    expect(revived.currentGoal).toBe('barometer');
    expect(revived.progressTicks).toBe(100);
  });
});
