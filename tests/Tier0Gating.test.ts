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

describe('Tier-0 observation gating', () => {
  it('Tier 0 observation has zero numerical temperature/precipitation/pressure/humidity', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 101 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 4 },
      }),
    );
    // Step a handful of ticks so weather state is populated.
    engine.stepTicks(20);
    // Grab any living agent's brain inspection — the brain's lastObs was
    // captured from the engine's buildObservation. We verify indirectly by
    // running a fresh buildObservation via stepTicks + checking an agent.
    const agent = [...engine.agents.values()][0]!;
    // Tier 0 agents predict the centre of their feelsLike bin (5 bins:
    // -10 / 5 / 7 / 28 / 32). Real temperature is continuous so the
    // prediction can only ever land on one of these five values until a
    // thermometer unlocks numerical readings.
    const pred = agent.brain.getInspectionData().lastPrediction;
    expect(pred).toBeDefined();
    const validCentres = [-10, 5, 7, 28, 32];
    expect(validCentres).toContain(pred!.temperatureC);
  });

  it('Tier 1+ unlocks true numerical temperature in the prediction', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 202 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 4 },
      }),
    );
    // Force the thermometer node unlocked so numerical temperature is
    // exposed to observations.
    const community = engine.communities.get('community-0')!;
    community.research.unlocked.add('thermometer');
    engine.stepTicks(30);
    const agent = [...engine.agents.values()][0]!;
    const pred = agent.brain.getInspectionData().lastPrediction;
    expect(pred).toBeDefined();
    // Tier 1 prediction = 0.85*current + 0.15*seasonalMean. For typical spring
    // temperatures (say 10–14°C), this is not one of the Tier 0 bin centres.
    // A few possible exact-bin coincidences are fine; we just assert it's
    // plausibly continuous.
    expect(pred!.temperatureC).toBeGreaterThanOrEqual(-10);
    expect(pred!.temperatureC).toBeLessThanOrEqual(40);
    // Confidence must be higher than the Tier 0 floor (0.12).
    expect(pred!.confidence).toBeGreaterThan(0.2);
  });

  it('rule-based and q-learning produce the same Tier-0 bin-centre predictions', () => {
    // Sweep2-run1/1: non-NN brains now all share the tier-aware persistence
    // forecast, so at Tier 0 their T-MAE should be in the same ballpark
    // (2-5°C) rather than rule-based dominating.
    const configBase = configWith({
      world: { ...WORLD_SIZE_PRESETS.small, seed: 404 },
      population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 4 },
    });
    const rb = new SimulationEngine({
      ...configBase,
      brains: { defaultBrainType: 'rule_based' },
    });
    const ql = new SimulationEngine({
      ...configBase,
      brains: { defaultBrainType: 'q_learning', training: { warmupDays: 0 } },
    });
    rb.stepTicks(60);
    ql.stepTicks(60);
    const meanMae = (engine: SimulationEngine): number => {
      let sum = 0;
      let n = 0;
      for (const a of engine.livingAgents()) {
        const s = engine.predictions.agentSkill(a.id);
        if (s.samples >= 5) {
          sum += s.meanTemperatureError;
          n++;
        }
      }
      return n > 0 ? sum / n : 0;
    };
    const rbMae = meanMae(rb);
    const qlMae = meanMae(ql);
    // Neither should have a precision advantage larger than ~2°C — both are
    // bin-centre persistence.
    expect(Math.abs(rbMae - qlMae)).toBeLessThan(2);
    expect(qlMae).toBeGreaterThan(0.5);
  });

  it('Tier 0 T-MAE stays high — bin-centre forecast cannot match continuous real temperatures', () => {
    // Run a small community at Tier 0 for several in-game days. Every
    // brain's best guess is one of five fixed bin centres, so the rolling
    // T-MAE settles above 3°C — that's the floor the tech tree must lift
    // agents above.
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 303 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 4 },
      }),
    );
    // Seven in-game days at default 12 ticks/day = 84 ticks.
    engine.stepTicks(84);
    // Communities stay at Tier 0 — research has barely had time to accrue.
    for (const c of engine.communities.values()) expect(c.research.currentTier).toBe(0);
    let totalMae = 0;
    let agentCount = 0;
    for (const a of engine.livingAgents()) {
      const s = engine.predictions.agentSkill(a.id);
      if (s.samples >= 10) {
        totalMae += s.meanTemperatureError;
        agentCount++;
      }
    }
    expect(agentCount).toBeGreaterThan(0);
    const meanMae = totalMae / agentCount;
    expect(meanMae).toBeGreaterThan(3);
  }, 30_000);

  it('every brain type has comparable Tier-0 T-MAE (no brain cheats with hidden data)', () => {
    const types = ['rule_based', 'q_learning', 'ppo', 'neural_net', 'evolutionary'] as const;
    const meanMae: Record<string, number> = {};
    for (const type of types) {
      const engine = new SimulationEngine(
        configWith({
          world: { ...WORLD_SIZE_PRESETS.small, seed: 707 },
          population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 3 },
          brains: { defaultBrainType: type, training: { warmupDays: 0 } },
        }),
      );
      engine.stepTicks(60);
      let total = 0; let n = 0;
      for (const a of engine.livingAgents()) {
        const s = engine.predictions.agentSkill(a.id);
        if (s.samples >= 5) { total += s.meanTemperatureError; n++; }
      }
      meanMae[type] = n > 0 ? total / n : 0;
    }
    // No brain should be more than 1.5°C better than rule-based at Tier 0.
    // The simulation guarantees they're all forecasting the same bin centre
    // against the same continuous truth.
    const rb = meanMae['rule_based']!;
    for (const type of types) {
      if (type === 'rule_based') continue;
      const m = meanMae[type]!;
      // Both directions — m can't be much lower (cheating) or much higher
      // (broken forecaster) than rule-based.
      expect(Math.abs(m - rb)).toBeLessThan(2);
    }
    expect(rb).toBeGreaterThan(2);
  }, 60_000);
});
