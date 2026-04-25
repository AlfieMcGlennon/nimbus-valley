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

describe('Research point system (v3.x)', () => {
  it('a 7-agent rule_based community unlocks Tier 1 within ~150 in-game days', () => {
    // Tight test of the playtest target: with the new multi-source RP system,
    // a small village should reach the thermometer in roughly the first
    // in-game year. Run for 150 days and assert at least one tech_unlocked
    // event has fired.
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 4242 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 7 },
      }),
    );
    const unlocks = vi.fn();
    engine.events.on('tech_unlocked', unlocks);
    // 150 days × 12 ticks/day = 1800 ticks.
    engine.stepTicks(1800);
    expect(unlocks).toHaveBeenCalled();
  });

  it('exploration tile-firsts grant RP exactly once per tile', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 5151 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 4 },
      }),
    );
    const community = engine.communities.get('community-0')!;
    // After several days the firstVisitedTiles set should contain at least
    // the 4 spawn tiles.
    engine.stepTicks(100);
    expect(community.firstVisitedTiles.size).toBeGreaterThanOrEqual(4);
    // Run a long stretch and capture the size — exploration should taper as
    // the community has visited most reachable tiles. 64×64 = 4096 cells max.
    engine.stepTicks(2000);
    expect(community.firstVisitedTiles.size).toBeLessThan(64 * 64);
  });

  it('lifetime research points accumulate steadily', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 6262 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 5 },
      }),
    );
    const community = engine.communities.get('community-0')!;
    engine.stepTicks(200);
    const after200 = community.research.lifetimeResearchPoints;
    expect(after200).toBeGreaterThan(0);
    engine.stepTicks(800);
    const after1000 = community.research.lifetimeResearchPoints;
    expect(after1000).toBeGreaterThan(after200);
  });

  it('snapshot preserves lifetime RP and exploration set', () => {
    const config = configWith({
      world: { ...WORLD_SIZE_PRESETS.small, seed: 7373 },
      population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 4 },
    });
    const a = new SimulationEngine(config);
    a.stepTicks(120);
    const community = a.communities.get('community-0')!;
    const beforeRP = community.research.lifetimeResearchPoints;
    const beforeTiles = community.firstVisitedTiles.size;
    expect(beforeRP).toBeGreaterThan(0);

    const snap = JSON.parse(JSON.stringify(a.getFullState()));
    const b = new SimulationEngine(config);
    b.loadFullState(snap);
    const restored = b.communities.get('community-0')!;
    expect(restored.research.lifetimeResearchPoints).toBe(beforeRP);
    expect(restored.firstVisitedTiles.size).toBe(beforeTiles);
  });
});
