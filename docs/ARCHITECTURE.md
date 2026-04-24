# ARCHITECTURE.md — Living System Architecture

> **This file is maintained by Claude Code. Update when any class, interface, module, or significant function is added, removed, or restructured.**

---

## Current State: Phase 1C complete — five learning brains behind one interface

Every brain type the project targets is now live behind the stable `BrainInterface`: RuleBasedBrain (1B baseline), QLearningBrain (tabular), NeuralNetBrain (supervised weather forecaster), EvolutionaryBrain (linear-policy genome + community population), and PPOBrain (actor-critic with clipped surrogate). `BrainFactory` centralises construction and deserialisation, closing the agent save/load round-trip. The DOM UI gained a per-brain detail section in the inspector (top Q-values, policy probabilities, forecast preview, fitness/genome summary) and a `BrainComparison` dashboard that ranks live brain types by alive/total, T-MAE, and Brier. 105 tests pass across 17 files.

The Phase 1B baseline was also tuned — agents now survive 30+ days in mild spring with the rule-based brain — after adding Tier-0 resource direction hints to `Observation` and seeding every community with starter houses, a storage, and a well.

## Module Map

```
src/
├── main.ts                               — Builds SimulationEngine + SelectionStore, hands them
│                                           to Phaser's registry, mounts DOM UI. COMPLETE
├── config/
│   ├── GameConfig.ts                     — Master configuration; WORLD_SIZE_PRESETS. COMPLETE
│   ├── defaults.ts                       — Medium world, 12 starting agents, rule-based brain. COMPLETE
│   └── index.ts                          — Barrel.
├── simulation/                           — INVARIANT: no Phaser / renderer imports here.
│   ├── SimulationEngine.ts               — Tick loop, speed, agent per-tick sequence (observe →
│   │                                       predict → decide → apply → passive tick), snapshots. COMPLETE
│   ├── World.ts                          — Configurable grid (small/medium/large), fBm terrain. COMPLETE
│   ├── Terrain.ts                        — TerrainType + isPassable/isFarmable/isShelter. COMPLETE
│   ├── WeatherProvider.ts                — Swap-in interface for weather sources. COMPLETE
│   ├── WeatherTypes.ts                   — Shared shapes + ExtremeEventKind + WeatherPrediction. COMPLETE
│   ├── ProceduralWeatherProvider.ts      — AR(1) regional + advecting fBm anomaly + emergent
│   │                                       storm / heatwave / frost / drought. COMPLETE
│   ├── Season.ts                         — Calendar helpers. COMPLETE
│   ├── EventBus.ts                       — Discriminated-union pub/sub covering 1A + 1B events. COMPLETE
│   ├── Memory.ts                         — Bounded ring buffer; replaced in-place in v2A. COMPLETE (1B)
│   ├── Agent.ts                          — Five needs, traits, memory, brain ref, action emission,
│   │                                       death checks, shelter-aware weather drain. COMPLETE (1B)
│   ├── Community.ts                      — Slim settlement grouping (v3 ensemble + v4 multiplayer
│   │                                       hook). COMPLETE (1B)
│   ├── Buildings.ts                      — BuildingLayer over terrain: house/farm/storage/well
│   │                                       with per-kind placement rules. COMPLETE (1B)
│   ├── Crops.ts                          — CropField with bell-curve growth, frost/drought/storm
│   │                                       failures, yield-on-harvest. COMPLETE (1B)
│   ├── PredictionTracker.ts              — Scores brain predictions against regional reality. COMPLETE
│   ├── Reward.ts                         — Survival-outcome reward (spec 5.3). COMPLETE (1C)
│   ├── TechTree.ts                       — NOT STARTED (Phase 1D)
│   └── index.ts                          — Barrel.
├── brains/
│   ├── BrainInterface.ts                 — Stable contract (incl. Tier-0 nearby hints). COMPLETE
│   ├── encoding.ts                       — Observation → Float32Array(OBS_DIM=22). COMPLETE (1C)
│   ├── actionCanon.ts                    — CANONICAL_ACTIONS(17) + availability helpers. COMPLETE (1C)
│   ├── RuleBasedBrain.ts                 — Priority-ordered heuristic with goal-seeking. COMPLETE
│   ├── QLearningBrain.ts                 — Tabular Q, discretised state, epsilon-greedy. COMPLETE (1C)
│   ├── NeuralNetBrain.ts                 — MLP supervised weather forecaster. COMPLETE (1C)
│   ├── EvolutionaryBrain.ts              — Linear-policy genome, softmax sampling. COMPLETE (1C)
│   ├── EvolutionaryPopulation.ts         — Community-level tournament + mutation. COMPLETE (1C)
│   ├── PPOBrain.ts                       — Actor-critic, clipped surrogate, entropy bonus. COMPLETE (1C)
│   ├── BrainFactory.ts                   — createBrain / deserializeBrain. COMPLETE (1C)
│   ├── nn/Mlp.ts                         — Hand-rolled 2-hidden-layer MLP. COMPLETE (1C)
│   └── index.ts                          — Barrel.
├── scenes/
│   ├── BootScene.ts                      — Forwards to GameScene. COMPLETE
│   ├── MenuScene.ts                      — Placeholder forward. COMPLETE
│   ├── GameScene.ts                      — Baked terrain texture, batched weather overlay,
│   │                                       buildings, agents, click-select, pan + zoom. COMPLETE
│   ├── palette.ts                        — Placeholder colour palette, incl. building + selection
│   │                                       colours. COMPLETE
│   └── index.ts                          — Barrel.
├── ui/                                   — DOM overlay; no Phaser UI.
│   ├── StartScreen.ts                    — Pre-game config form (size, pop, brain, season). COMPLETE (UX pass)
│   ├── Hud.ts                            — Persistent top bar (day/season/pop/deaths). COMPLETE (UX pass)
│   ├── RosterSidebar.ts                  — Left sidebar, Agents/Buildings tabs, click-to-focus. COMPLETE (UX pass)
│   ├── Analytics.ts                      — Population / mean-needs / pred-skill sparklines. COMPLETE (UX pass)
│   ├── Toolbar.ts                        — Top-right Brains / Analytics toggles. COMPLETE (UX pass)
│   ├── SpeedControls.ts                  — Pause / 1x / 5x / 20x / Max. COMPLETE
│   ├── WeatherPanel.ts                   — Live regional readout + sparkline + extremes. COMPLETE
│   ├── AgentInspector.ts                 — Needs bars, traits, brain detail, memory, skill. COMPLETE
│   ├── BrainComparison.ts                — Per-brain-type skill + survival table (toggleable). COMPLETE
│   ├── GameOverOverlay.ts                — Summary (causes / longest-lived / day-timeline) + restart/change-setup. COMPLETE
│   ├── selection.ts                      — SelectionStore (subscribe + select). COMPLETE
│   ├── styles.ts                         — Shared panel CSS injected once. COMPLETE
│   └── index.ts                          — Barrel.
├── data/
│   ├── archetypes.ts                     — 5 archetypes + trait ranges + rollTraits/neutralTraits. COMPLETE (1B)
│   └── index.ts                          — Barrel.
└── utils/
    ├── prng.ts                           — Mulberry32 + combineSeeds + hashInt. COMPLETE
    ├── math.ts                           — clamp/lerp/smoothstep/remap/mean/stddev/percentile. COMPLETE
    ├── noise.ts                          — 2D value noise + fBm. COMPLETE
    ├── grid.ts                           — Grid<T> + FloatGrid with ReadonlyGrid view. COMPLETE
    └── index.ts                          — Barrel.

tests/                                    — Vitest (105 passing as of 1C).
├── EventBus.test.ts
├── Season.test.ts
├── prng.test.ts
├── World.test.ts
├── ProceduralWeatherProvider.test.ts
├── SimulationEngine.test.ts
├── archetypes.test.ts
├── Agent.test.ts
├── Community.test.ts
├── Buildings.test.ts
├── Crops.test.ts
├── RuleBasedBrain.test.ts
├── QLearningBrain.test.ts                — Q-learning converges on toy two-state world.
├── Mlp.test.ts                           — SGD descent on y = x1 + 2 x2.
├── BrainFactory.test.ts                  — Every brain type round-trips through JSON.
├── PredictionTracker.test.ts
└── EngineAgentIntegration.test.ts        — Incl. loadFullState with learning brains.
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

### `BrainInterface` (src/brains/BrainInterface.ts)

Every agent brain implements this. Stable from 1B. 1C adds the four learning brains without modifying the interface:

```
interface BrainInterface {
  readonly type: BrainType;
  observe(observation: Observation): void;
  predict(forTick: number): WeatherPrediction;
  decideAction(available: readonly Action[]): Action;
  learn(reward: number, next: Observation): void;
  getInspectionData(): BrainInspectionData;
  serialize(): BrainSerialisedState;
}
```

### `Observation` and `Action`

`Observation` carries self-state, Tier-0 local weather, shelter flag, terrain, season, tick, and a reserved `extensions` bag. Later tiers grow this without changing the interface. `Action` is a discriminated union over the full spec 2.2 action space; 1B implements a subset, and `availableActions` in the engine restricts what a brain can choose on each tile.

### `EventBus` (src/simulation/EventBus.ts)

Typed discriminated-union pub/sub. Current event types:

Phase 1A:
- `tick`, `season_change`, `weather_update`, `extreme_weather`, `speed_change`

Phase 1B:
- `agent_spawned`, `agent_action`, `agent_need_crossed`, `agent_died`
- `agent_prediction_scored`
- `crop_planted`, `crop_harvested`, `crop_lost`
- `building_placed`, `building_demolished`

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
        ├── 1. seasonAtTick(), yearFraction()
        ├── 2. weather.step(tick, season, yearFraction)
        ├── 3. emit tick → season_change? → weather_update → extreme_weather transitions
        ├── 4. crops.tick (growth, frost/drought/storm failures)
        ├── 5. for each living agent — STAGED activation (Mesa-style):
        │       (a) build observation (reads weather + terrain + shelter)
        │       (b) brain.observe
        │       (c) brain.predict(t+1) — predictions.record
        │       (d) append 'prediction' to agent memory
        │     all observations complete before any action mutates state.
        │     then per agent:
        │       (e) brain.decideAction — chooses from availableActions(agent)
        │       (f) agent.applyAction — mutates self + emits agent_action
        │       (g) applySideEffects — plant/harvest into CropField, seek_shelter
        │                              steps toward nearest house
        │       (h) agent.tick — passive drain + weather damage + death check
        │       (i) brain.learn(reward, next) — no-op for rule-based
        └── 6. predictions.resolve(t, regional) — scores predictions whose
               forTick == t and emits agent_prediction_scored

Phaser GameScene.update(time, deltaMs)
  ├── engine.advance(deltaMs)
  ├── drawWeatherOverlay() — reads weather grid views (viewport-culled, batched)
  ├── drawWindOverlay()    — reads windUView, windVView
  ├── drawBuildings()      — reads engine.buildings
  ├── drawAgents()         — reads engine.livingAgents + SelectionStore
  └── updateHud()          — reads engine.weather.regional()

DOM UI
  ├── SpeedControls   — listens for speed_change
  ├── WeatherPanel    — listens for tick, weather_update, extreme_weather
  └── AgentInspector  — reads SelectionStore + engine.agents + engine.predictions;
                        refreshes on tick / agent_died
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
data/*                      → utils (for RNG), (no simulation deps)
brains/*                    → simulation (types), data (traits), utils
  BrainInterface            → simulation types only
  RuleBasedBrain            → BrainInterface, utils (Rng)
simulation/*                → config, utils, brains (only for the Brain types used at construction)
  SimulationEngine          → World, Weather, Agent, Community, Buildings, Crops,
                              PredictionTracker, brains, data
  ProceduralWeatherProvider → WeatherProvider, WeatherTypes, Season, utils
  Agent                     → brains (types), data (traits), utils, EventBus, Memory
  Community                 → Agent
  Buildings                 → Terrain, EventBus
  Crops                     → WeatherProvider, Season, EventBus
  PredictionTracker         → EventBus, WeatherTypes
  World                     → Terrain, utils
  EventBus                  → Season, WeatherTypes
scenes/*                    → simulation, config, data, ui (SelectionStore), phaser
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
