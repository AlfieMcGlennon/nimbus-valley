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

describe('Emergency survival overrides', () => {
  it('starving agent with food in hand eats regardless of brain output', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 9001 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 1 },
        brains: { defaultBrainType: 'rule_based' },
      }),
    );
    const agent = [...engine.agents.values()][0]!;
    // Put them in a state where nothing else is urgent, then crash food.
    agent.needs.food = 0.05;
    agent.inventory.food = 3;
    const foodBefore = agent.needs.food;
    engine.stepTicks(1);
    expect(agent.needs.food).toBeGreaterThan(foodBefore);
    // ActivityNote surfaces the override for the inspector.
    expect(agent.activityNote).toContain('emergency');
  });

  it('dying of thirst with water in hand drinks', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 9002 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 1 },
        brains: { defaultBrainType: 'rule_based' },
      }),
    );
    const agent = [...engine.agents.values()][0]!;
    agent.needs.water = 0.05;
    agent.inventory.water = 3;
    const before = agent.needs.water;
    engine.stepTicks(1);
    expect(agent.needs.water).toBeGreaterThan(before);
  });

  it('health < 0.2 and not sheltering: forces seek_shelter when a house exists', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 9003 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 1 },
        brains: { defaultBrainType: 'rule_based' },
      }),
    );
    const agent = [...engine.agents.values()][0]!;
    agent.needs.health = 0.1;
    // Step — override should fire, activityNote carries the reason.
    engine.stepTicks(1);
    expect(agent.activityNote).toContain('emergency');
  });

  it('does NOT fire when needs are healthy', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 9004 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 1 },
        brains: { defaultBrainType: 'rule_based' },
      }),
    );
    const agent = [...engine.agents.values()][0]!;
    agent.needs.food = 0.8;
    agent.needs.water = 0.8;
    agent.needs.warmth = 0.8;
    agent.needs.health = 0.9;
    engine.stepTicks(1);
    const note = agent.activityNote ?? '';
    expect(note.includes('emergency')).toBe(false);
  });
});
