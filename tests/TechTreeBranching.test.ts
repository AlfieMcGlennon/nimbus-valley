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
  it('starts at innate with no goal until the player picks one', () => {
    const log = new ResearchLog('c1');
    expect(log.unlocked.has('innate')).toBe(true);
    expect(log.currentGoal).toBe(null);
    expect(log.currentTier).toBe(0);
    // thermometer is the only T1 choice — picking it is the canonical first move.
    expect(log.availableChoices()).toEqual(['thermometer']);
  });

  it('after thermometer, both precipwind and barometer become available choices', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    log.setGoal('thermometer');
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    expect(log.unlocked.has('thermometer')).toBe(true);
    const choices = log.availableChoices();
    expect(new Set(choices)).toEqual(new Set(['precipwind', 'barometer']));
  });

  it('station requires both precipwind and barometer', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    log.setGoal('thermometer');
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

  it('communication requires both station and pattern_analysis', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    log.setGoal('thermometer');
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    log.setGoal('precipwind'); log.contribute(NODE_COST_TICKS.precipwind, bus, 0);
    log.setGoal('barometer');  log.contribute(NODE_COST_TICKS.barometer, bus, 0);
    log.setGoal('station');    log.contribute(NODE_COST_TICKS.station, bus, 0);
    // With only station, communication should NOT be available — pattern_analysis is also needed.
    expect(log.availableChoices()).not.toContain('communication');
    log.setGoal('pattern_analysis'); log.contribute(NODE_COST_TICKS.pattern_analysis, bus, 0);
    expect(log.availableChoices()).toContain('communication');
  });

  it('omniscience requires the full T6→T7→T8 chain', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    // Drive everything along the linear endgame path.
    log.setGoal('thermometer');
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    log.setGoal('precipwind'); log.contribute(NODE_COST_TICKS.precipwind, bus, 0);
    log.setGoal('barometer');  log.contribute(NODE_COST_TICKS.barometer, bus, 0);
    log.setGoal('station');    log.contribute(NODE_COST_TICKS.station, bus, 0);
    log.setGoal('pattern_analysis'); log.contribute(NODE_COST_TICKS.pattern_analysis, bus, 0);
    log.setGoal('communication'); log.contribute(NODE_COST_TICKS.communication, bus, 0);
    log.setGoal('signal_tower'); log.contribute(NODE_COST_TICKS.signal_tower, bus, 0);
    log.setGoal('shared_records'); log.contribute(NODE_COST_TICKS.shared_records, bus, 0);
    log.setGoal('observation_network'); log.contribute(NODE_COST_TICKS.observation_network, bus, 0);
    log.setGoal('upper_air'); log.contribute(NODE_COST_TICKS.upper_air, bus, 0);
    log.setGoal('spatial_coverage'); log.contribute(NODE_COST_TICKS.spatial_coverage, bus, 0);
    log.setGoal('circulation_maps'); log.contribute(NODE_COST_TICKS.circulation_maps, bus, 0);
    expect(log.availableChoices()).not.toContain('omniscience');
    log.setGoal('numerical_prediction'); log.contribute(NODE_COST_TICKS.numerical_prediction, bus, 0);
    expect(log.availableChoices()).toContain('omniscience');
  });

  it('tech_unlocked events carry the node identifier', () => {
    const bus = new EventBus();
    const fired = vi.fn();
    bus.on('tech_unlocked', fired);
    const log = new ResearchLog('c1');
    log.setGoal('thermometer');
    log.contribute(NODE_COST_TICKS.thermometer, bus, 0);
    expect(fired).toHaveBeenCalled();
    expect(fired.mock.calls[0]![0].node).toBe('thermometer');
    expect(fired.mock.calls[0]![0].tier).toBe(1);
  });

  it('INSTRUMENTS_BY_NODE distinguishes signal_tower from upper_air', () => {
    expect(INSTRUMENTS_BY_NODE.signal_tower).toContain('signal_tower');
    expect(INSTRUMENTS_BY_NODE.signal_tower).not.toContain('observatory');
    expect(INSTRUMENTS_BY_NODE.upper_air).toContain('observatory');
    expect(INSTRUMENTS_BY_NODE.upper_air).not.toContain('signal_tower');
  });

  it('unlockedTiersFor is non-contiguous when only one branch is researched', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c1');
    log.setGoal('thermometer');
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
    log.setGoal('thermometer');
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
