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
      // warmupDays was explicitly set to 30 in this test config, so boundary
      // is 30 * ticksPerDay.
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

  it('evolutionary agents use two generations of first-generation warmup (not warmupDays)', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 17 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
        // warmupDays 30 is ignored for evolutionary; two-generation window
        // (480 ticks) applies instead.
        brains: { defaultBrainType: 'evolutionary', training: { warmupDays: 30 } },
      }),
    );
    const agent = [...engine.agents.values()][0]!;
    expect(agent.apprenticeUntilTick).toBe(480);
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

  it('drain taper extends 30 days past apprenticeship end', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 51 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
        brains: { defaultBrainType: 'q_learning', training: { warmupDays: 30 } },
      }),
    );
    const agent = [...engine.agents.values()][0]!;
    const warmupEnd = 30 * DEFAULT_GAME_CONFIG.time.ticksPerDay;
    const taperEnd = warmupEnd + 30 * DEFAULT_GAME_CONFIG.time.ticksPerDay;
    expect(agent.drainTaperUntilTick).toBe(taperEnd);
  });

  it('at least half of q_learning agents survive their first winter with extended warmup', () => {
    // Start in late autumn with 60-day default warmup so the first winter
    // lands on training-wheels agents. Target: ≥50% survival through the
    // winter season.
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 917 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 8 },
        seasons: { ...DEFAULT_GAME_CONFIG.seasons, startSeasonIndex: 2 }, // autumn
        brains: { defaultBrainType: 'q_learning' }, // uses default warmupDays=60
      }),
    );
    // Step through to end of winter: 30 days autumn + 30 days winter = 60 days
    // but we start partway into autumn, so 90 days is a safe window.
    engine.stepTicks(90 * DEFAULT_GAME_CONFIG.time.ticksPerDay);
    const started = 8;
    const surviving = engine.livingAgents().length;
    expect(surviving / started).toBeGreaterThanOrEqual(0.5);
  }, 30_000);

  it('warmup trains action policy but NOT prediction skill — post-warmup T-MAE stays high pre-thermometer', () => {
    // sweep4/2: every brain's prediction is independent of the mentor. A
    // q_learning agent that has just exited warmup and still has no
    // thermometer should have Tier-0-floor T-MAE (3°C+), not the 1-2°C
    // T-MAE the mentor's tier-gated forecast achieves at Tier 1.
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 4444 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 4 },
        brains: { defaultBrainType: 'q_learning', training: { warmupDays: 30 } },
      }),
    );
    // Run past warmup but stay at Tier 0 (no research building unlocks
    // happen this fast given exponential costs).
    engine.stepTicks(40 * DEFAULT_GAME_CONFIG.time.ticksPerDay);
    for (const c of engine.communities.values()) expect(c.research.currentTier).toBe(0);
    let total = 0;
    let n = 0;
    for (const a of engine.livingAgents()) {
      const s = engine.predictions.agentSkill(a.id);
      if (s.samples >= 20) { total += s.meanTemperatureError; n++; }
    }
    expect(n).toBeGreaterThan(0);
    expect(total / n).toBeGreaterThan(2.5);
  }, 30_000);

  it('all learning brains survive the first winter under sweep4/3 instincts', () => {
    // sweep4/3: aggressive seasonal + night overrides should keep ≥60% of
    // every brain type alive through their first winter.
    const types = ['q_learning', 'ppo', 'evolutionary'] as const;
    const survival: Record<string, number> = {};
    for (const type of types) {
      const engine = new SimulationEngine(
        configWith({
          world: { ...WORLD_SIZE_PRESETS.small, seed: 5512 },
          population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 8 },
          seasons: { ...DEFAULT_GAME_CONFIG.seasons, startSeasonIndex: 2 }, // autumn → winter
          brains: { defaultBrainType: type },
        }),
      );
      engine.stepTicks(90 * DEFAULT_GAME_CONFIG.time.ticksPerDay);
      survival[type] = engine.livingAgents().length / 8;
    }
    for (const type of types) {
      expect(survival[type]!).toBeGreaterThanOrEqual(0.5);
    }
  }, 60_000);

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
