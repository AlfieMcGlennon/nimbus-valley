import { describe, it, expect, vi } from 'vitest';

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  type GameConfig,
} from '@/config';
import { SimulationEngine, INSTRUMENTS_BY_TIER } from '@/simulation';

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

describe('Instruments', () => {
  it('placing tier 1 adds the thermometer + rain_gauge and emits instrument_placed events', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 311 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
      }),
    );
    const events = vi.fn();
    engine.events.on('instrument_placed', events);
    const community = engine.communities.get('community-0')!;
    // v3.x — Tier 1 cost lifted to 5000 RP under the multi-source system.
    community.research.contribute(5500, engine.events, 0);
    // After the tier 1 unlock fires, the engine's own listener places the
    // matching instruments.
    const placed = engine.instruments.all();
    const kinds = new Set(placed.map((i) => i.kind));
    for (const k of INSTRUMENTS_BY_TIER[1] ?? []) {
      expect(kinds.has(k)).toBe(true);
    }
    expect(events).toHaveBeenCalled();
  });

  it('tier 5 unlock produces observatory and radar', () => {
    const engine = new SimulationEngine(
      configWith({
        world: { ...WORLD_SIZE_PRESETS.small, seed: 313 },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
      }),
    );
    const community = engine.communities.get('community-0')!;
    // Large contribution crosses every tier — engine places everything.
    community.research.contribute(99_999, engine.events, 0);
    const kinds = engine.instruments.all().map((i) => i.kind);
    expect(kinds).toContain('observatory');
    expect(kinds).toContain('radar');
  });

  it('instrument placement survives snapshot round-trip', () => {
    const config = configWith({
      world: { ...WORLD_SIZE_PRESETS.small, seed: 314 },
      population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 2 },
    });
    const a = new SimulationEngine(config);
    // v3.x — RP costs lifted; we want at least one instrument unlocked, so
    // cross the Tier 1 threshold (5000 RP) plus a margin.
    a.communities.get('community-0')!.research.contribute(6000, a.events, 0);
    const snap = JSON.parse(JSON.stringify(a.getFullState()));
    const b = new SimulationEngine(config);
    b.loadFullState(snap);
    expect(b.instruments.all().length).toBe(a.instruments.all().length);
    expect(b.instruments.all().map((i) => i.kind).sort())
      .toEqual(a.instruments.all().map((i) => i.kind).sort());
  });
});
