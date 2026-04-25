import { describe, it, expect } from 'vitest';

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  type GameConfig,
} from '@/config';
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

describe('Repair mechanics (v3.x/5)', () => {
  it('an agent on a damaged building with wood can pick repair_building', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 7777 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
      }),
    );
    // Damage the first house and place an agent on it with wood in
    // inventory. Then assert that the available-actions set contains
    // repair_building.
    const houses = engine.buildings.byKind('house');
    expect(houses.length).toBeGreaterThan(0);
    const house = houses[0]!;
    engine.buildings.damageAll(0.6, 0);
    const agent = engine.livingAgents()[0]!;
    agent.x = house.x;
    agent.y = house.y;
    agent.inventory.wood = 5;
    type Engine = { availableActions: (a: typeof agent) => readonly { kind: string }[] };
    const actions = (engine as unknown as Engine).availableActions(agent);
    expect(actions.map((a) => a.kind)).toContain('repair_building');
  });

  it('repair_building action restores condition and consumes wood', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 7778 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
      }),
    );
    const house = engine.buildings.byKind('house')[0]!;
    engine.buildings.damageAll(0.5, 0);
    const before = house.condition;
    const agent = engine.livingAgents()[0]!;
    agent.x = house.x;
    agent.y = house.y;
    agent.inventory.wood = 5;
    type Engine = { applyActionSideEffects: (a: typeof agent, ac: { kind: string }, t: number, s: string) => void };
    (engine as unknown as Engine).applyActionSideEffects(agent, { kind: 'repair_building' }, 0, 'spring');
    expect(house.condition).toBeGreaterThan(before);
    expect(agent.inventory.wood).toBeLessThan(5);
  });
});
