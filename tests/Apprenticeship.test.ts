import { describe, it, expect } from 'vitest';

import { DEFAULT_GAME_CONFIG, WORLD_SIZE_PRESETS, type GameConfig } from '@/config';
import { SimulationEngine } from '@/simulation';

function configWith(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    ...DEFAULT_GAME_CONFIG,
    ...overrides,
    world: { ...DEFAULT_GAME_CONFIG.world, ...overrides.world },
    weather: { ...DEFAULT_GAME_CONFIG.weather, ...overrides.weather },
    population: { ...DEFAULT_GAME_CONFIG.population, ...overrides.population },
    time: { ...DEFAULT_GAME_CONFIG.time, ...overrides.time },
    brains: { ...DEFAULT_GAME_CONFIG.brains, ...overrides.brains },
  };
}

describe('Imitation-learning warmup (apprenticeship)', () => {
  it('attaches a mentor to every q_learning agent at spawn and clears it on rule_based', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 7 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 4 },
        brains: { defaultBrainType: 'q_learning', training: { warmupDays: 30 } },
      }),
    );
    for (const agent of engine.agents.values()) {
      expect(agent.mentor).not.toBeNull();
      expect(agent.apprenticeUntilTick).toBe(30 * DEFAULT_GAME_CONFIG.time.ticksPerDay);
      expect(agent.isApprentice(0)).toBe(true);
    }

    const ruleEngine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 7 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
        brains: { defaultBrainType: 'rule_based', training: { warmupDays: 30 } },
      }),
    );
    for (const agent of ruleEngine.agents.values()) {
      expect(agent.mentor).toBeNull();
      expect(agent.apprenticeUntilTick).toBeNull();
    }
  });

  it('transitions out of apprenticeship exactly at the warmup boundary', () => {
    const warmupDays = 5;
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 11 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
        brains: { defaultBrainType: 'ppo', training: { warmupDays } },
      }),
    );
    const agent = [...engine.agents.values()][0]!;
    const boundary = warmupDays * DEFAULT_GAME_CONFIG.time.ticksPerDay;
    expect(agent.isApprentice(boundary - 1)).toBe(true);
    expect(agent.isApprentice(boundary)).toBe(false);
  });

  it('warmupDays = 0 skips apprenticeship entirely', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 13 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
        brains: { defaultBrainType: 'q_learning', training: { warmupDays: 0 } },
      }),
    );
    for (const agent of engine.agents.values()) {
      expect(agent.mentor).toBeNull();
      expect(agent.apprenticeUntilTick).toBeNull();
      expect(agent.isApprentice(0)).toBe(false);
    }
  });

  it('evolutionary agents use the first-generation warmup (not warmupDays)', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 17 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
        // warmupDays 30 should be ignored for evolutionary; generationTicks=240
        // is the apprenticeship window instead.
        brains: { defaultBrainType: 'evolutionary', training: { warmupDays: 30 } },
      }),
    );
    const agent = [...engine.agents.values()][0]!;
    expect(agent.apprenticeUntilTick).toBe(240);
    expect(agent.mentor).not.toBeNull();
  });

  it('a q_learning community survives the first 30 days in mild spring as if rule-based', () => {
    // Goal: the warmup should make a learning-brain community roughly as
    // viable as a rule-based one through the window where the learner has
    // no useful policy. We check most agents are alive at day 30.
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 2024 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 8 },
        brains: { defaultBrainType: 'q_learning', training: { warmupDays: 30 } },
      }),
    );
    engine.stepTicks(30 * DEFAULT_GAME_CONFIG.time.ticksPerDay);
    const alive = engine.livingAgents().length;
    // Allow 1 fluke death but require the community to hold together.
    expect(alive).toBeGreaterThanOrEqual(6);
  }, 20_000);

  it('apprenticeship survives round-trip through getFullState / loadFullState', () => {
    const config = configWith({
      world: { ...WORLD_SIZE_PRESETS.small, seed: 23 },
      population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
      brains: { defaultBrainType: 'q_learning', training: { warmupDays: 30 } },
    });
    const a = new SimulationEngine(config);
    a.stepTicks(40);
    const snap = JSON.parse(JSON.stringify(a.getFullState()));

    const b = new SimulationEngine(config);
    b.loadFullState(snap);
    for (const agent of b.agents.values()) {
      expect(agent.apprenticeUntilTick).toBe(30 * DEFAULT_GAME_CONFIG.time.ticksPerDay);
      expect(agent.mentor).not.toBeNull();
      expect(agent.isApprentice(b.tick)).toBe(true);
    }
  });
});
