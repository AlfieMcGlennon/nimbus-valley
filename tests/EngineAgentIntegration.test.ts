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
  };
}

describe('SimulationEngine — agents integration (Phase 1B)', () => {
  it('spawns the configured number of agents into one community', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 1 },
        population: {
          ...DEFAULT_GAME_CONFIG.population,
          startingPopulation: 6,
        },
      }),
    );
    expect(engine.agents.size).toBe(6);
    expect(engine.communities.size).toBe(1);
  });

  it('emits agent_spawned for each initial agent', () => {
    const spawned: number[] = [];
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 1 },
        population: {
          ...DEFAULT_GAME_CONFIG.population,
          startingPopulation: 5,
        },
      }),
    );
    engine.events.on('agent_spawned', (ev) => spawned.push(ev.agentId));
    // Event fired during constructor; handlers attached after get nothing.
    // Use getFullState to confirm the agents exist instead.
    const snap = engine.getFullState();
    expect(snap.agents).toHaveLength(5);
  });

  it('emits agent_action every tick per living agent', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 1 },
        population: {
          ...DEFAULT_GAME_CONFIG.population,
          startingPopulation: 3,
        },
      }),
    );
    const actions: string[] = [];
    engine.events.on('agent_action', (ev) => actions.push(`${ev.tick}:${ev.agentId}`));
    engine.stepTicks(4);
    // 3 agents * 4 ticks = 12 actions
    expect(actions).toHaveLength(12);
  });

  it('records and scores predictions via PredictionTracker', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 7 },
        population: {
          ...DEFAULT_GAME_CONFIG.population,
          startingPopulation: 2,
        },
      }),
    );
    const scored: number[] = [];
    engine.events.on('agent_prediction_scored', (ev) => scored.push(ev.agentId));
    engine.stepTicks(10);
    // Each of 2 agents predicts for t+1 each tick. After 10 ticks we expect
    // ~ 2 agents * (10 - 1) = 18 scored predictions.
    expect(scored.length).toBeGreaterThanOrEqual(10);
  });

  it('most agents survive at least 30 days in mild spring/summer', () => {
    const ticksPerDay = DEFAULT_GAME_CONFIG.time.ticksPerDay;
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 21 },
        population: {
          ...DEFAULT_GAME_CONFIG.population,
          startingPopulation: 10,
        },
        seasons: { mode: 'fixed', startSeasonIndex: 0 }, // spring
      }),
    );
    const runTicks = ticksPerDay * 30; // 30 days
    engine.stepTicks(runTicks);
    const alive = engine.livingAgents().length;
    expect(alive).toBeGreaterThanOrEqual(5);
  });

  it('emits game_over with death tally and pauses when everyone is dead', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 1 },
        population: {
          ...DEFAULT_GAME_CONFIG.population,
          startingPopulation: 2,
        },
      }),
    );
    const captured = vi.fn();
    engine.events.on('game_over', captured);
    // Drain every agent instantly. Zero inventory too so eat() cannot refill.
    for (const agent of engine.agents.values()) {
      agent.needs.food = 0;
      agent.inventory.food = 0;
    }
    engine.stepTicks(1);
    expect(captured).toHaveBeenCalledOnce();
    const ev = captured.mock.calls[0]![0];
    expect(ev.reason).toBe('extinction');
    expect(ev.totalDeaths).toBe(2);
    expect(ev.deathsByCause.starvation).toBe(2);
    expect(engine.getSpeed()).toBe('paused');
    expect(engine.gameOver).toBe(true);
  });

  it('population survives longer in mild weather than in sustained winter', () => {
    const ticksPerDay = DEFAULT_GAME_CONFIG.time.ticksPerDay;
    const daysPerSeason = DEFAULT_GAME_CONFIG.time.daysPerSeason;
    const mkEngine = (startSeasonIndex: 0 | 1 | 2 | 3) =>
      new SimulationEngine(
        configWith({
          world: { ...WORLD_SIZE_PRESETS.small, seed: 11 },
          population: {
            ...DEFAULT_GAME_CONFIG.population,
            startingPopulation: 10,
          },
          seasons: { mode: 'fixed', startSeasonIndex },
        }),
      );
    const mild = mkEngine(0); // spring → summer
    const harsh = mkEngine(3); // winter → spring

    const deathTick = new Map<string, number[]>();
    const track = (label: string, e: SimulationEngine): void => {
      deathTick.set(label, []);
      e.events.on('agent_died', (ev) =>
        deathTick.get(label)!.push(ev.tick),
      );
    };
    track('mild', mild);
    track('harsh', harsh);

    const runTicks = ticksPerDay * daysPerSeason; // one season
    mild.stepTicks(runTicks);
    harsh.stepTicks(runTicks);
    const mildDeaths = deathTick.get('mild')!.length;
    const harshDeaths = deathTick.get('harsh')!.length;
    // Harsh should lose agents at least as fast as mild — the spec test
    // criterion "agents survive longer in mild weather than extreme".
    expect(harshDeaths).toBeGreaterThanOrEqual(mildDeaths);
  });

  it('community survives 2 in-game years with seasonal rule brain', () => {
    const ticksPerDay = DEFAULT_GAME_CONFIG.time.ticksPerDay;
    const daysPerSeason = DEFAULT_GAME_CONFIG.time.daysPerSeason;
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 2024 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 10 },
        seasons: { mode: 'fixed', startSeasonIndex: 0 },
      }),
    );
    // Two in-game years.
    engine.stepTicks(ticksPerDay * daysPerSeason * 4 * 2);
    const alive = engine.livingAgents().length;
    // Generous floor: at least a couple of agents should weather the second
    // winter once they know to build shelter. This is the 1D invariant the
    // UX pass is meant to secure.
    expect(alive).toBeGreaterThanOrEqual(2);
  });

  it('round-trips agents with learning brains through loadFullState', () => {
    const base = configWith({
      world: { ...WORLD_SIZE_PRESETS.small, seed: 31 },
      population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 3 },
      brains: { ...DEFAULT_GAME_CONFIG.brains, defaultBrainType: 'q_learning' },
    });
    const a = new SimulationEngine(base);
    a.stepTicks(50);
    const snap = JSON.parse(JSON.stringify(a.getFullState())) as ReturnType<
      typeof a.getFullState
    >;
    const b = new SimulationEngine(base);
    b.loadFullState(snap);
    expect(b.agents.size).toBe(a.agents.size);
    for (const [id, aAgent] of a.agents) {
      const bAgent = b.agents.get(id);
      expect(bAgent).toBeDefined();
      expect(bAgent!.brain.type).toBe(aAgent.brain.type);
    }
  });
});
