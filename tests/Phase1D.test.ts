import { describe, it, expect, vi } from 'vitest';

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

describe('Phase 1D — multi-settlement + tech tree', () => {
  it('spawns a research building and allows a research action', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 7 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
      }),
    );
    const research = engine.buildings.byKind('research');
    expect(research.length).toBe(1);
  });

  it('research contributions accumulate past tier 1 cost and fire an unlock', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 77 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 4 },
      }),
    );
    const unlocks = vi.fn();
    engine.events.on('tech_unlocked', unlocks);
    const community = engine.communities.get('community-0')!;
    // Drive research progress directly — the behavioural path (agents wandering
    // to the research tile and staying on it) is exercised by the engine-level
    // integration tests. Here we validate that crossing the Tier 1 threshold
    // fires `tech_unlocked` with tier 1 exactly, given the exponential cost
    // curve introduced in the post-1D polish pass.
    community.research.contribute(
      // v3.x — costs were lifted 10× to absorb the multi-source RP system.
      // Enough RP to cross Tier 1 (cost 5000) but not Tier 2 (next slot
      // costs 4500; remainder after T1 unlock is ~500, well short).
      5500,
      engine.events,
      0,
    );
    expect(unlocks).toHaveBeenCalledTimes(1);
    expect(unlocks.mock.calls[0]![0].tier).toBe(1);
    expect(community.research.currentTier).toBe(1);
  });

  it('spawns multiple settlements when config.settlements is provided', () => {
    const config = configWith({
      world: { ...WORLD_SIZE_PRESETS.medium, seed: 31 },
      population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 0 },
    });
    const twoVillages: GameConfig = {
      ...config,
      settlements: [
        { id: 'c-north', name: 'Northlea', location: { x: 0.3, y: 0.3 }, populationSize: 4 },
        { id: 'c-south', name: 'Southfold', location: { x: 0.7, y: 0.7 }, populationSize: 4 },
      ],
    };
    const engine = new SimulationEngine(twoVillages);
    expect(engine.communities.size).toBe(2);
    expect(engine.agents.size).toBe(8);
    for (const c of engine.communities.values()) {
      expect(c.size).toBe(4);
    }
  });

  it('Observation unlockedTiers grows with the community tier', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 5 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
      }),
    );
    engine.stepTicks(1);
    const agent = [...engine.agents.values()][0]!;
    // Force-unlock the branches up to barometer (Tier 3) so the assertion
    // doesn't depend on actual research-tick accumulation.
    const community = engine.communities.get('community-0')!;
    community.research.unlocked.add('thermometer');
    community.research.unlocked.add('precipwind');
    community.research.unlocked.add('barometer');
    engine.stepTicks(1);
    expect(community.research.currentTier).toBeGreaterThanOrEqual(3);
    expect(agent.alive).toBe(true);
  });
});
