import { describe, it, expect, vi } from 'vitest';

import { DEFAULT_GAME_CONFIG, type GameConfig } from '@/config';
import { SimulationEngine } from '@/simulation';

function configWith(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    ...DEFAULT_GAME_CONFIG,
    ...overrides,
    world: { ...DEFAULT_GAME_CONFIG.world, ...overrides.world },
    weather: { ...DEFAULT_GAME_CONFIG.weather, ...overrides.weather },
    time: { ...DEFAULT_GAME_CONFIG.time, ...overrides.time },
  };
}

describe('SimulationEngine', () => {
  it('starts at tick 0, starting season, and no drift', () => {
    const engine = new SimulationEngine(DEFAULT_GAME_CONFIG);
    expect(engine.tick).toBe(0);
    expect(engine.year).toBe(0);
    expect(engine.gameDay).toBe(0);
    expect(engine.season).toBe('spring');
    expect(engine.getSpeed()).toBe('1x');
  });

  it('paused speed advances nothing', () => {
    const engine = new SimulationEngine(DEFAULT_GAME_CONFIG);
    engine.setSpeed('paused');
    const run = engine.advance(5000);
    expect(run).toBe(0);
    expect(engine.tick).toBe(0);
  });

  it('stepTicks advances by exact count regardless of speed', () => {
    const engine = new SimulationEngine(DEFAULT_GAME_CONFIG);
    engine.setSpeed('paused');
    engine.stepTicks(50);
    expect(engine.tick).toBe(50);
  });

  it('emits tick events for every tick', () => {
    const engine = new SimulationEngine(DEFAULT_GAME_CONFIG);
    const seen: number[] = [];
    engine.events.on('tick', (ev) => seen.push(ev.tick));
    engine.stepTicks(10);
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('emits season_change when the season flips', () => {
    const config = configWith({
      time: { ...DEFAULT_GAME_CONFIG.time, ticksPerDay: 2, daysPerSeason: 3 },
    });
    const engine = new SimulationEngine(config);
    const seasonChanges: string[] = [];
    engine.events.on('season_change', (ev) => seasonChanges.push(`${ev.from}->${ev.to}`));
    // A full year spans ticks [0, 24). The winter->spring flip happens at
    // tick 24 itself, so run one tick into the next year to see all four.
    engine.stepTicks(2 * 3 * 4 + 1);
    expect(seasonChanges).toEqual([
      'spring->summer',
      'summer->autumn',
      'autumn->winter',
      'winter->spring',
    ]);
  });

  it('advances deterministically for identical configs', () => {
    const a = new SimulationEngine(DEFAULT_GAME_CONFIG);
    const b = new SimulationEngine(DEFAULT_GAME_CONFIG);
    a.stepTicks(100);
    b.stepTicks(100);
    const ra = a.weather.regional();
    const rb = b.weather.regional();
    expect(ra.temperatureC).toBe(rb.temperatureC);
    expect(ra.precipitation).toBe(rb.precipitation);
  });

  it('advance() at 1x runs ~2 ticks per second', () => {
    const engine = new SimulationEngine(DEFAULT_GAME_CONFIG);
    engine.setSpeed('1x');
    const run = engine.advance(1000);
    expect(run).toBe(2);
  });

  it('advance() at 20x runs many ticks for 1 second', () => {
    const engine = new SimulationEngine(DEFAULT_GAME_CONFIG);
    engine.setSpeed('20x');
    const run = engine.advance(1000);
    expect(run).toBeGreaterThanOrEqual(40);
  });

  it('max speed is capped per advance() to keep UI responsive', () => {
    // Use the small preset — this test asserts the cap, not throughput.
    const config = configWith({
      world: { ...DEFAULT_GAME_CONFIG.world, width: 64, height: 64 },
    });
    const engine = new SimulationEngine(config);
    engine.setSpeed('max');
    const run = engine.advance(1);
    expect(run).toBe(1000);
  });

  it('setSpeed emits a speed_change event', () => {
    const engine = new SimulationEngine(DEFAULT_GAME_CONFIG);
    const handler = vi.fn();
    engine.events.on('speed_change', handler);
    engine.setSpeed('5x');
    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0]![0]!.to).toBe('5x');
  });

  it('getFullState is JSON-serialisable and round-trips tick+season', () => {
    const engine = new SimulationEngine(DEFAULT_GAME_CONFIG);
    engine.stepTicks(50);
    const snap = engine.getFullState();
    const roundTripped = JSON.parse(JSON.stringify(snap));
    expect(roundTripped.tick).toBe(50);
    expect(roundTripped.season).toBe(engine.season);
    expect(roundTripped.world.seed).toBe(DEFAULT_GAME_CONFIG.world.seed);
  });

  it('loadFullState restores tick and rejects seed mismatch', () => {
    // Zero-population config: agent state round-trip needs the BrainFactory
    // (Phase 1C). For 1B we verify non-agent state round-trips cleanly.
    const emptyPop = configWith({
      population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 0 },
    });
    const a = new SimulationEngine(emptyPop);
    a.stepTicks(25);
    const snap = a.getFullState();

    const b = new SimulationEngine(emptyPop);
    b.loadFullState(snap);
    expect(b.tick).toBe(25);

    const otherConfig = configWith({
      ...emptyPop,
      world: { ...emptyPop.world, seed: emptyPop.world.seed + 1 },
    });
    const c = new SimulationEngine(otherConfig);
    expect(() => c.loadFullState(snap)).toThrow();
  });

  it('runs at the large (256x256) preset without hanging', () => {
    const config = configWith({
      world: { ...DEFAULT_GAME_CONFIG.world, width: 256, height: 256 },
    });
    const engine = new SimulationEngine(config);
    const start = Date.now();
    engine.stepTicks(20);
    const elapsed = Date.now() - start;
    expect(engine.tick).toBe(20);
    // Sanity ceiling — if this ever blows out we know we need to optimise.
    expect(elapsed).toBeLessThan(15_000);
  });

  it('rejects unimplemented weather modes', () => {
    expect(() =>
      new SimulationEngine(
        configWith({ weather: { ...DEFAULT_GAME_CONFIG.weather, mode: 'era5' } }),
      ),
    ).toThrow();
  });
});
