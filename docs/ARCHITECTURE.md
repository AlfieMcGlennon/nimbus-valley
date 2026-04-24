# ARCHITECTURE.md — Living System Architecture

> **This file is maintained by Claude Code. Update when any class, interface, module, or significant function is added, removed, or restructured.**

---

## Current State: Phase 1A complete — World + Weather + Renderer

The simulation ticks, the renderer reads, and the UI subscribes. No agents, no brains, no tech tree — those arrive in 1B–1D on top of the interfaces defined here.

## Module Map

```
src/
├── main.ts                               — Entry point. Builds SimulationEngine, hands it to
│                                           Phaser registry, mounts DOM UI. COMPLETE
├── config/
│   ├── GameConfig.ts                     — Master configuration interface (world, time, seasons,
│   │                                       weather, population, brains, research, player, render). COMPLETE
│   ├── defaults.ts                       — DEFAULT_GAME_CONFIG for Phase 1A (no agents). COMPLETE
│   └── index.ts                          — Barrel.
├── simulation/                           — INVARIANT: no Phaser / renderer imports here.
│   ├── SimulationEngine.ts               — Tick loop, speed control, getFullState/loadFullState. COMPLETE
│   ├── World.ts                          — 64x64 terrain grid, procedurally generated. COMPLETE
│   ├── Terrain.ts                        — TerrainType + isPassable/isFarmable/isShelter. COMPLETE
│   ├── WeatherProvider.ts                — Interface for any weather source. COMPLETE
│   ├── WeatherTypes.ts                   — WeatherSnapshot, RegionalWeather, ExtremeEventKind,
│   │                                       TileWeather, WeatherPrediction. COMPLETE
│   ├── ProceduralWeatherProvider.ts      — AR(1) regional state + fBm local anomaly + wind-driven
│   │                                       advection + emergent extreme events. COMPLETE
│   ├── Season.ts                         — Calendar helpers (seasonAtTick, yearFraction,
│   │                                       gameDayAtTick). COMPLETE
│   ├── EventBus.ts                       — Typed pub/sub, discriminated union of SimEvent. COMPLETE
│   ├── Agent.ts                          — NOT STARTED (Phase 1B)
│   ├── Crops.ts                          — NOT STARTED (Phase 1B)
│   ├── TechTree.ts                       — NOT STARTED (Phase 1D)
│   ├── Community.ts                      — NOT STARTED (Phase 1D multi-settlement)
│   └── index.ts                          — Barrel.
├── brains/                               — NOT STARTED (Phase 1C). Empty barrel reserved.
│   └── index.ts
├── scenes/
│   ├── BootScene.ts                      — Forwards to GameScene (no assets yet). COMPLETE
│   ├── MenuScene.ts                      — Placeholder that forwards to GameScene. COMPLETE
│   ├── GameScene.ts                      — Draws terrain once, weather overlay each frame,
│   │                                       advances engine via deltaMs. COMPLETE
│   ├── palette.ts                        — Placeholder colour palette (replaced by sprites in 1B). COMPLETE
│   └── index.ts                          — Barrel.
├── ui/                                   — DOM overlay. No Phaser UI.
│   ├── SpeedControls.ts                  — Buttons for pause/1x/5x/20x/max. COMPLETE
│   ├── WeatherPanel.ts                   — Live regional readout + SVG sparkline +
│   │                                       active extreme-event list. COMPLETE
│   ├── styles.ts                         — Shared panel CSS injected once. COMPLETE
│   └── index.ts                          — Barrel.
├── data/                                 — NOT STARTED. Archetypes and ERA5 weather packs land later.
│   └── index.ts                          — Empty barrel.
└── utils/
    ├── prng.ts                           — Mulberry32 + combineSeeds + hashInt. COMPLETE
    ├── math.ts                           — clamp/lerp/smoothstep/remap/mean/stddev/percentile. COMPLETE
    ├── noise.ts                          — 2D value noise + fBm. COMPLETE
    ├── grid.ts                           — Grid<T> and FloatGrid with ReadonlyGrid view. COMPLETE
    └── index.ts                          — Barrel.

tests/                                    — Vitest unit tests (44 passing as of 1A).
├── EventBus.test.ts
├── Season.test.ts
├── prng.test.ts
├── World.test.ts
├── ProceduralWeatherProvider.test.ts
└── SimulationEngine.test.ts
```

## Key Interfaces

### `WeatherProvider` (src/simulation/WeatherProvider.ts)

The hot-swap seam for weather sources. Implementations: `ProceduralWeatherProvider` (1A). Future: `Era5WeatherProvider` (2C), `CustomImportWeatherProvider` (2D).

```
interface WeatherProvider {
  readonly width, height: number;
  step(tick, season, yearFraction): void;
  temperatureView, precipitationView, pressureView,
    windUView, windVView, humidityView, cloudCoverView: ReadonlyGrid<number>;
  tileAt(x, y): TileWeather;
  regional(): RegionalWeather;
  activeExtremeEvents(): readonly ActiveExtremeEvent[];
  drainExtremeEventTransitions(): readonly { kind, phase, intensity }[];
  toSnapshot(): WeatherProviderSnapshot;
  restoreFromSnapshot(snapshot): void;
}
```

### `EventBus` (src/simulation/EventBus.ts)

Typed discriminated-union pub/sub. Every significant sim event emits through here. Current event types:

- `tick` — fires every simulation tick
- `season_change` — fires on season flip
- `weather_update` — regional aggregate per tick
- `extreme_weather` — start/end transitions for storm/heatwave/frost/drought
- `speed_change` — `SimulationEngine.setSpeed`

### `ReadonlyGrid<T>` (src/utils/grid.ts)

Read-only access to a 2D field. Exposed by `World` (terrain, elevation, moisture) and `WeatherProvider` (seven weather fields). Renderer and UI read via this; they cannot mutate simulation state.

### `Rng` (src/utils/prng.ts)

Deterministic seeded PRNG. Every stochastic subsystem gets a forked RNG via `rng.fork(salt)` or a fresh `mulberry32(combineSeeds(seed, salt))` so draw orders do not cross-contaminate.

### `GameConfig` (src/config/GameConfig.ts)

Single source of truth for all toggleable options. Serialised with saves. Extended (not mutated) by later phases — reserved fields (`population`, `brains`, `research`) are already declared so downstream code does not need migrations.

## Data Flow (per tick)

```
SimulationEngine.advance(deltaMs)
  └── N × tickOnce() where N depends on speed
        ├── 1. seasonAtTick(), yearFraction() — from Season.ts
        ├── 2. weather.step(tick, season, yearFraction)
        │       ├── advance regional AR(1) state
        │       ├── integrate wind advection
        │       ├── populate per-tile grids
        │       └── update extreme event counters
        ├── 3. events.emit('tick')
        ├── 4. events.emit('season_change') if season flipped
        ├── 5. events.emit('weather_update') with regional aggregate
        └── 6. events.emit('extreme_weather') for each drained transition

Phaser GameScene.update(time, deltaMs)
  ├── engine.advance(deltaMs)
  ├── drawWeatherOverlay() — reads temperatureView, cloudCoverView, precipView
  ├── drawWindOverlay()    — reads windUView, windVView
  └── updateHud()          — reads engine.weather.regional()

DOM UI
  ├── SpeedControls  — listens for speed_change
  └── WeatherPanel   — listens for tick, weather_update, extreme_weather
```

## State Management

Simulation state is owned by `SimulationEngine`. Nothing mutates it outside the engine's tick path.

- `World` is constructed once and never mutated after generation (Phase 1B will add a separate Buildings layer instead of mutating terrain).
- `WeatherProvider` owns its regional state vector and per-tile grids; `step()` is the only writer.
- The renderer and UI receive only `ReadonlyGrid` views or immutable snapshots.
- `getFullState()` returns a JSON-safe snapshot. Tested via `JSON.parse(JSON.stringify(...))` round-trip.

## Dependencies Between Modules

```
main.ts                     → config, simulation, scenes, ui, phaser
config/*                    → (no internal deps)
utils/*                     → (no internal deps — pure helpers)
simulation/*                → config (types), utils
  SimulationEngine          → World, ProceduralWeatherProvider, Season, EventBus, WeatherProvider
  ProceduralWeatherProvider → WeatherProvider, WeatherTypes, Season, utils
  World                     → Terrain, utils
  EventBus                  → Season, WeatherTypes
scenes/*                    → simulation, config, phaser
ui/*                        → simulation, config (NO phaser)
brains/* (empty)            → reserved — will depend on simulation types only
```

No circular dependencies. The simulation module tree does not import from `scenes/`, `ui/`, or `phaser`.

## Deviations From Spec

| Spec Section | Deviation | Reason | Decision Ref |
|-------------|-----------|--------|-------------|
| 2.1 specifies 64×64 grid | Configurable — small (64), medium (128, default), large (256). World accepts non-square dims. | Multi-settlement scenarios need more room; preset is still available for tests and quick iteration. | DECISIONS 2026-04-24 — Grid size configurable |
| File layout (3.3) shows `Weather.ts` as a single file | Split into `WeatherTypes.ts` + `WeatherProvider.ts` + `ProceduralWeatherProvider.ts` | Keeps the swap-in seam explicit and provider-specific state private to its class. | DECISIONS 2026-04-24 — Weather module split |
| Spec mentions "river carves" in terrain generation | Deferred — Phase 1A uses sea-level + elevation to form water bodies | Lake-like water bodies from elevation already demonstrate "weather moves over water". Carves can land in 1B with no architectural change. | DECISIONS 2026-04-24 — Terrain v1 scope |
| UI could live as Phaser scenes | DOM-based overlay instead | Accessibility (keyboard focus, copy/paste, native form controls), simpler dev loop, and zero asset pipeline for 1A. | DECISIONS 2026-04-24 — DOM UI |
| Tick-to-time mapping "suggest 10–20 ticks per day" | Settled on 12 | Middle of the range, divisible by 2, 3, 4, 6 — convenient for sub-daily cycles later (dawn/midday/dusk/night). | DECISIONS 2026-04-24 — Default tick cadence |
