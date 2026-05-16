# ARCHITECTURE.md — Living System Architecture

> **This file is maintained by Claude Code. Update when any class, interface, module, or significant function is added, removed, or restructured.**

---

## Current State: Rework R1–R3 complete; user testing pending

R1: reward-layer divergence through callings, player-choice tech tree, calling-specific sprite accessories. R2: scenarios curated to three (Stable Vale / Storm Coast / Twin Petri), each forcing a different kind of divergence. R3a: sandbox dashboard stripped to four essentials with a Researcher-view toggle hiding eight power-user panels. R3b: top-level tab nav makes the standalone `research-site/index.html` artefact the default landing; the sandbox tab lazy-boots the live simulation. Both toggle states persist in localStorage.

**Entry-point structure (R3b):**

```
index.html
├── #app-shell                    flex column, position: absolute inset 0
│   ├── .nv-app-tabs              top, z-index 1600
│   │   ├── nv-app-tab "Research note 01"  ── default
│   │   └── nv-app-tab "Sandbox"
│   └── .nv-app-tabbody           flex: 1
│       ├── #research-pane        iframe → ./research-site/index.html
│       └── #sandbox-pane
│           └── #sandbox-root     ← mountStartScreen / startSession target
└── #grain-layer                  z-index 2000
```

`main.ts.mountAppTabs()` wires the tab bar and lazy-boots `showStart()` the first time the sandbox tab is activated. `ensureSandboxRoot()` replaces the earlier `ensureAppShell()` so the sandbox mounts into its pane rather than the whole shell.

## Earlier state: Phase 1D complete — tech tree, multi-settlement, victory; pixel/feel pass on top

## Earlier state: Phase 1D complete — tech tree, multi-settlement, victory; pixel/feel pass on top

Phase 1D (tagged `v0.1-phase1d`) landed per-community `TechTree` with six linear tiers, a research action + research building, dynamic `Observation` widening keyed off `unlockedTiers`, a Tier-4 shared-observation pool in `Observation.extensions`, multi-settlement support via `config.settlements`, a `HiveMindView` dashboard section, and a victory condition (all communities at Tier 6 + mean Brier ≤ 0.1). The `game_over` discriminated union now carries `extinction | player_ended | victory`.

A seven-commit **pixel/feel pass** landed on top of 1D (not separately tagged). All world imagery is now generated at boot via Canvas 2D → `CanvasTexture`: pixel-art terrain tiles with seasonal variants, 2×-footprint building sprites with roof-snow overlays, two-frame walk-cycle villager sprites with archetype body colour, and a pixel-art valley hero scene on the start screen. Storms now damage building `condition`; heatwaves/droughts drain water from every agent. Personality-driven behaviour reads traits (curiosity, cooperation, resilience) into shelter threshold / drift / rest decisions. A UI-layer `ChronicleStore` converts curated engine events into transient toasts + a dashboard log. The start screen is rebuilt as Quick Play / Scenarios / Custom tabs.

All five brain types remain live behind `BrainInterface`: RuleBasedBrain (baseline), QLearningBrain (tabular), NeuralNetBrain (supervised forecaster), EvolutionaryBrain (linear genome + community-level population), PPOBrain (actor-critic, clipped surrogate). `BrainFactory` centralises construction and deserialisation.

**115 tests pass across 19 files. Build is green.**

## Module Map

```
src/
├── main.ts                               — Session closure: builds SimulationEngine, Shell,
│                                           SelectionStore, ChronicleStore; mounts Phaser; tears down
│                                           cleanly on restart / change-setup. COMPLETE
├── config/
│   ├── GameConfig.ts                     — Master config. WORLD_SIZE_PRESETS. brains.mix + training,
│   │                                       settlements[], research params. COMPLETE
│   ├── defaults.ts                       — Medium world, 12 pop, rule-based default. COMPLETE
│   └── index.ts                          — Barrel.
├── simulation/                           — INVARIANT: no Phaser / renderer imports here.
│   ├── SimulationEngine.ts               — Tick loop, speed, staged agent activation, snapshots,
│   │                                       forceEnd(), victory predicate, research side-effects,
│   │                                       community-level sharedObservations pool. COMPLETE
│   ├── World.ts                          — Configurable grid (small/medium/large), fBm terrain. COMPLETE
│   ├── Terrain.ts                        — TerrainType + isPassable/isFarmable/isShelter. COMPLETE
│   ├── WeatherProvider.ts                — Swap-in interface for weather sources. COMPLETE
│   ├── WeatherTypes.ts                   — Shared shapes + ExtremeEventKind + WeatherPrediction. COMPLETE
│   ├── WeatherBlob.ts                     — Spatial weather perturbation system (v3.x/spatial).
│   │                                       Discrete moving features (storm/cold_front/warm_front/
│   │                                       heatwave/rain_band/drought_dome/fog/cold_pool) with
│   │                                       Gaussian-falloff influence on per-tile weather.
│   │                                       Helpers: tickBlob (advect+decay), applyBlobToTile,
│   │                                       clampToPhysicalLimits, blobBounds, blobWeightAt. COMPLETE
│   ├── ProceduralWeatherProvider.ts      — AR(1) regional + advecting fBm anomaly + emergent
│   │                                       storm / heatwave / frost / drought. Plus a population
│   │                                       of WeatherBlobs steered by a z500 regime; per-tile
│   │                                       weather = base + sum of blob influences clamped to
│   │                                       physical limits. COMPLETE
│   ├── Season.ts                         — Calendar helpers. COMPLETE
│   ├── EventBus.ts                       — Discriminated-union pub/sub covering 1A/1B/1C/1D events. COMPLETE
│   ├── Memory.ts                         — Stanford-inspired MemoryStream (v2A). Append-only
│   │                                       with rule-based importance scoring, top-K retrieval
│   │                                       (recency × importance × relevance), rolling
│   │                                       compression of old low-importance runs into summary
│   │                                       entries. 500-entry cap. COMPLETE
│   ├── Reflection.ts                      — Periodic statistical pattern cycle (v2A) over each
│   │                                       agent's MemoryStream. Three detectors (pressure→rain,
│   │                                       cold near-miss, prediction trend) write reflection
│   │                                       entries at importance 0.6/0.8 and emit
│   │                                       `agent_reflected` events for Chronicle. Engine calls
│   │                                       `reflectAgent` every REFLECTION_INTERVAL_TICKS=120
│   │                                       ticks staggered per agent. COMPLETE
│   ├── Roles.ts                           — Emergent role specialisation (v3D). RoleTracker
│   │                                       holds a 200-tick rolling action window; currentRole()
│   │                                       returns one of seven labels (Farmer/Builder/Explorer/
│   │                                       Scholar/Weather Watcher/Communicator/Generalist).
│   │                                       Engine refreshes every 50 ticks and emits
│   │                                       agent_role_assigned on transitions. COMPLETE
│   ├── Agent.ts                          — Five needs, traits, memory, brain ref, shelter-aware
│   │                                       weather drain, winter cold-tolerance bonus from
│   │                                       wintersSurvived, trait-tuned behaviour inputs,
│   │                                       optional apprenticeship (mentor + isApprentice()). COMPLETE
│   ├── Community.ts                      — Settlement grouping. Owns ResearchLog +
│   │                                       sharedObservations pool (Tier 4) +
│   │                                       knowledgeBase (v3C, persists across
│   │                                       generations) + generationsPassed counter.
│   │                                       COMPLETE
│   ├── Buildings.ts                      — BuildingLayer: house/farm/storage/well/research with
│   │                                       placement rules, condition field, damage/repair,
│   │                                       shelter threshold. COMPLETE
│   ├── Crops.ts                          — CropField with bell-curve growth, frost/drought/storm
│   │                                       failures, yield-on-harvest. COMPLETE
│   ├── PredictionTracker.ts              — Scores brain predictions against regional reality. COMPLETE
│   ├── Reward.ts                         — Survival-outcome reward (spec 5.3). COMPLETE
│   ├── TechTree.ts                       — Per-community ResearchLog with six exponential
│   │                                       tiers (500/400/900/1000/1400/1600 — rebalanced
│   │                                       sweep2/2), TIER_META with instrument-named
│   │                                       flavour, tech_unlocked emission. COMPLETE
│   ├── Instruments.ts                    — Physical instrument layer. `tech_unlocked` →
│   │                                       placeForTier() drops thermometer/barometer/
│   │                                       observatory etc. sprites near the community's
│   │                                       research building. Emits `instrument_placed`. COMPLETE
│   └── index.ts                          — Barrel.
├── brains/
│   ├── BrainInterface.ts                 — Stable contract. Observation carries unlockedTiers +
│   │                                       extensions bag for tier widening. COMPLETE
│   ├── encoding.ts                       — Observation → Float32Array. Length varies with
│   │                                       unlockedTiers but is deterministic given the set. COMPLETE
│   ├── actionCanon.ts                    — CANONICAL_ACTIONS + availability helpers. COMPLETE
│   ├── RuleBasedBrain.ts                 — Priority-ordered heuristic. Seasonal awareness
│   │                                       (autumn build, winter drift-home). Trait-tuned thresholds,
│   │                                       curious-agent mild-day exception. COMPLETE
│   ├── QLearningBrain.ts                 — Tabular Q, discretised state, epsilon-greedy. COMPLETE
│   ├── NeuralNetBrain.ts                 — MLP supervised weather forecaster. COMPLETE
│   ├── EvolutionaryBrain.ts              — Linear-policy genome, softmax sampling. COMPLETE
│   ├── EvolutionaryPopulation.ts         — Community-level tournament + mutation. COMPLETE
│   ├── PPOBrain.ts                       — Actor-critic, clipped surrogate, entropy bonus. COMPLETE
│   ├── BrainFactory.ts                   — createBrain / deserializeBrain. COMPLETE
│   ├── nn/Mlp.ts                         — Hand-rolled 2-hidden-layer MLP. COMPLETE
│   └── index.ts                          — Barrel.
├── scenes/
│   ├── BootScene.ts                      — Forwards to GameScene. COMPLETE
│   ├── MenuScene.ts                      — Placeholder forward. COMPLETE
│   ├── GameScene.ts                      — Pixel-art terrain CanvasTexture baked per season,
│   │                                       per-building Image sprites, per-agent two-frame walk
│   │                                       villager sprites, click-select, pan + zoom. Launches
│   │                                       IndoorHubScene on create; exposes setOutdoorVisible(). COMPLETE
│   ├── IndoorHubScene.ts                 — Parallel Phaser scene: communal interior showing all
│   │                                       sheltering agents at activity stations (Study/Table/
│   │                                       Hearth/Bench) with seasonal window tint, fireplace
│   │                                       glow tied to warmth, tier-board lights tied to
│   │                                       research, speech bubbles with weather glyphs on
│   │                                       observation_shared. COMPLETE (polish commit 1)
│   ├── pixelArt.ts                       — All procedural art primitives: terrain tiles (seasonal
│   │                                       variants), building sprites, villager sprites (+Large
│   │                                       for hub), start-screen hero scene, interior hub
│   │                                       canvas + station layout + weather glyphs. COMPLETE
│   ├── palette.ts                        — Legacy colour reference; selection + building accents. COMPLETE
│   └── index.ts                          — Barrel.
├── ui/                                   — DOM overlay; no Phaser UI imports.
│   ├── Shell.ts                          — CSS-Grid dock: HUD / roster rail / mapHost / dashboard
│   │                                       rail / status bar. ResizeObserver bridges panel resize
│   │                                       → Phaser canvas. COMPLETE
│   ├── StartScreen.ts                    — Quick Play / Scenarios / Custom tabs with pixel-art
│   │                                       valley hero scene (seasonal). Brain-mix sliders. COMPLETE
│   ├── Hud.ts                            — Persistent top bar (day / season / pop / deaths). COMPLETE
│   ├── RosterSidebar.ts                  — Left rail, Agents / Buildings tabs, click-to-focus. COMPLETE
│   ├── Dashboard.ts                      — Right rail host: Analytics, BrainComparison, HiveMind,
│   │                                       ChronicleLog. COMPLETE
│   ├── Analytics.ts                      — Population / mean-needs / pred-skill sparklines. COMPLETE
│   ├── BrainComparison.ts                — Per-brain-type skill + survival table. COMPLETE
│   ├── HiveMindView.ts                   — Per-community skill curves + tech tier + strategy
│   │                                       snapshot. Cross-settlement convergence view. COMPLETE (1D)
│   ├── TechTreePanel.ts                  — Vertical tier ladder (6 pips) with current-tier
│   │                                       breathing animation + progress bar + percentage.
│   │                                       Shows the "lead" community's research state. COMPLETE
│   ├── Toolbar.ts                        — Toggles + End & Summarise button (calls forceEnd). COMPLETE
│   ├── SpeedControls.ts                  — Pause / 1x / 5x / 20x / Max. COMPLETE
│   ├── WeatherPanel.ts                   — Live regional readout + sparkline + extremes. COMPLETE
│   ├── WeatherEffects.ts                 — DOM overlay on mapHost: rain streaks, heatwave wash,
│   │                                       frost vignette, drought desaturation, transient banner. COMPLETE
│   ├── AgentInspector.ts                 — Needs bars, traits, brain detail, memory, skill,
│   │                                       personality blurb. COMPLETE
│   ├── Chronicle.ts                      — ChronicleStore + detectors. UI-side narrative log built
│   │                                       from engine events. Throttle + per-kind cooldown. COMPLETE
│   ├── ChronicleToast.ts                 — Transient Cormorant-italic toast above mapHost. COMPLETE
│   ├── ChronicleLog.ts                   — Scrollable narrative log in dashboard rail. COMPLETE
│   ├── GameOverOverlay.ts                — Summary: causes / longest-lived / biographies / brain
│   │                                       table / curves / JSON export. Restart / change-setup. COMPLETE
│   ├── selection.ts                      — SelectionStore (subscribe + select). COMPLETE
│   ├── styles.ts                         — Full design system: Cormorant / Manrope / IBM Plex Mono,
│   │                                       brass / ink palette, hairline borders, grain overlay. COMPLETE
│   └── index.ts                          — Barrel.
├── data/
│   ├── archetypes.ts                     — 5 archetypes + trait ranges + rollTraits/neutralTraits. COMPLETE
│   ├── names.ts                          — Deterministic agent name roll. COMPLETE
│   └── index.ts                          — Barrel.
└── utils/
    ├── prng.ts                           — Mulberry32 + combineSeeds + hashInt. COMPLETE
    ├── math.ts                           — clamp/lerp/smoothstep/remap/mean/stddev/percentile. COMPLETE
    ├── noise.ts                          — 2D value noise + fBm. COMPLETE
    ├── grid.ts                           — Grid<T> + FloatGrid with ReadonlyGrid view. COMPLETE
    └── index.ts                          — Barrel.

tests/                                    — Vitest (115 passing across 19 files).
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
├── QLearningBrain.test.ts
├── Mlp.test.ts
├── BrainFactory.test.ts
├── PredictionTracker.test.ts
├── EngineAgentIntegration.test.ts
├── TechTree.test.ts                     — Per-community tier unlock, cost progression, snapshot round-trip.
└── Phase1D.test.ts                       — Multi-settlement spawn, Tier-4 shared obs, victory predicate.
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

Stable since 1B. All five brain types live behind it:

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

`Observation` carries self-state, Tier-0 local weather, shelter flag, terrain, season, tick, `nearby` direction hints, `unlockedTiers` (1D), and a reserved `extensions` bag (Tier-4 `sharedObservations` lands here). Later tiers grow this without changing the interface. Tier 5 exposes z500 anomaly. `Action` is a discriminated union over the spec 2.2 action space; `availableActions` in the engine restricts what a brain can choose on each tile.

### `EventBus` (src/simulation/EventBus.ts)

Typed discriminated-union pub/sub. Current event types:

Phase 1A:
- `tick`, `season_change`, `weather_update`, `extreme_weather`, `speed_change`

Phase 1B:
- `agent_spawned`, `agent_action`, `agent_need_crossed`, `agent_died`
- `agent_prediction_scored`
- `crop_planted`, `crop_harvested`, `crop_lost`
- `building_placed`, `building_demolished`
- `game_over` (reason: `extinction | player_ended | victory`)

Phase 1C:
- `brain_learned`, `brain_generation`

Phase 1D:
- `tech_unlocked` (communityId, tier)
- `observation_shared` (fromAgentId, communityId, temperatureC, precipitation)

v2A:
- `agent_reflected` (agentId, note, importance) — fired by `reflectAgent` when a
  high-importance pattern is detected. Chronicle subscribes and renders a
  flavoured journal line per detector.
- `agent_role_assigned` (agentId, fromRole, toRole) — fired by the engine
  every 50 ticks when an agent's emergent role label changes. Chronicle
  surfaces first crystallisations.

### `ResearchLog` (src/simulation/TechTree.ts)

Per-community tier progression. `contribute(ticks, events, engineTick)` accumulates progress from research actions; when thresholds in `TIER_COST_TICKS` are crossed it emits `tech_unlocked`. Engine reads `researchLog.currentTier` to populate `Observation.unlockedTiers`.

### `ReadonlyGrid<T>` (src/utils/grid.ts)

Read-only access to a 2D field. Exposed by `World` (terrain, elevation, moisture) and `WeatherProvider` (seven weather fields).

### `Rng` (src/utils/prng.ts)

Deterministic seeded PRNG. Every stochastic subsystem gets a forked RNG via `rng.fork(salt)` so draw orders do not cross-contaminate.

### `GameConfig` (src/config/GameConfig.ts)

Single source of truth. 1D additions: `brains.mix` per-type agent allocation, `brains.training` cadence knobs, optional `settlements: SettlementConfig[]` (when absent, spawns one default community), research params.

## Data Flow (per tick)

```
SimulationEngine.advance(deltaMs)
  └── N × tickOnce() where N depends on speed
        ├── 1. seasonAtTick(), yearFraction()
        ├── 2. weather.step(tick, season, yearFraction)
        ├── 3. emit tick → season_change? → weather_update → extreme_weather transitions
        ├── 4. crops.tick (growth, frost/drought/storm failures)
        ├── 5. extreme-weather damage pass: storms sap building condition + exposed agents'
        │                                   health/warmth; heatwaves/droughts drain water
        │                                   from every agent
        ├── 6. for each community: drain sharedObservations older than N ticks
        ├── 7. for each living agent — STAGED activation (Mesa-style):
        │       (a) build observation (weather + terrain + shelter + nearby hints +
        │                              unlockedTiers + extensions.sharedObservations +
        │                              z500 if Tier 5)
        │       (b) brain.observe
        │       (c) brain.predict(t+1) — predictions.record
        │       (d) append 'prediction' to agent memory
        │     all observations complete before any action mutates state.
        │     then per agent:
        │       (e) brain.decideAction — chooses from availableActions(agent)
        │       (f) agent.applyAction — mutates self + emits agent_action
        │       (g) applySideEffects:
        │            - plant/harvest → CropField
        │            - seek_shelter → steps toward nearest house
        │            - build:house → consumes wood, places building
        │            - research → researchLog.contribute(1, ...) if on research tile
        │              (or sheltering agents accrue indoor research)
        │            - share_observation (Tier 4) → community.sharedObservations push
        │       (h) agent.tick — passive drain + weather damage + death check
        │       (i) brain.learn(reward, next) — no-op for rule-based
        ├── 8. predictions.resolve(t, regional) — scores predictions whose
        │      forTick == t and emits agent_prediction_scored
        └── 9. victory check: every community Tier 6 AND mean Brier ≤ threshold →
               forceEnd('victory')

Phaser GameScene.update(time, deltaMs)
  ├── engine.advance(deltaMs)
  ├── (on season_change) rebake terrain CanvasTexture with seasonal palette
  ├── drawWeatherOverlay() — reads weather grid views (viewport-culled)
  ├── drawBuildings()      — per-building Phaser Image, with condition-based tint
  ├── drawAgents()         — per-agent Phaser Image, two-frame walk cycle
  └── (no Phaser HUD — DOM owns that)

DOM UI
  ├── SpeedControls        — listens for speed_change
  ├── WeatherPanel         — listens for tick, weather_update, extreme_weather
  ├── WeatherEffects       — listens for extreme_weather; animates rain / vignettes / banner
  ├── Hud                  — listens for tick, agent_died
  ├── RosterSidebar        — reads engine.agents + engine.buildings; refreshes on tick
  ├── AgentInspector       — reads SelectionStore + engine; refreshes on tick / agent_died
  ├── Analytics            — subscribes to tick + agent_prediction_scored
  ├── BrainComparison      — aggregates prediction skill + survival per brain type
  ├── HiveMindView         — per-community tier + skill + strategy snapshot
  ├── ChronicleStore       — detectors subscribe to curated engine events → narrative lines
  │                          → ChronicleToast (transient) + ChronicleLog (scrollable)
  └── GameOverOverlay      — listens for game_over; builds summary screen
```

## State Management

Simulation state is owned by `SimulationEngine`. Nothing mutates it outside the engine's tick path.

- `World` is constructed once and never mutated after generation. Buildings live in a separate `BuildingLayer`.
- `WeatherProvider` owns its regional state vector and per-tile grids; `step()` is the only writer.
- `ResearchLog` lives on `Community`; only the engine's research-action side-effect writes to it.
- The renderer and UI receive only `ReadonlyGrid` views or immutable snapshots.
- `getFullState()` returns a JSON-safe snapshot including community tech tiers. Tested via `JSON.parse(JSON.stringify(...))` round-trip.
- `main.ts` owns a "session" closure that tears down the Phaser game + every DOM panel + Chronicle subscriptions on restart so nothing leaks.

## Dependencies Between Modules

```
main.ts                     → config, simulation, scenes, ui, phaser
config/*                    → (no internal deps)
utils/*                     → (no internal deps — pure helpers)
data/*                      → utils (for RNG), (no simulation deps)
brains/*                    → simulation (types), data (traits), utils
  BrainInterface            → simulation types only
  RuleBasedBrain            → BrainInterface, utils (Rng), WeatherTypes
  learning brains           → BrainInterface, encoding, actionCanon, nn/Mlp, utils
simulation/*                → config, utils, brains (only for the Brain types used at construction)
  SimulationEngine          → World, Weather, Agent, Community, Buildings, Crops,
                              PredictionTracker, Reward, TechTree, brains, data
  ProceduralWeatherProvider → WeatherProvider, WeatherTypes, Season, utils
  Agent                     → brains (types), data (traits), utils, EventBus, Memory
  Community                 → Agent, TechTree
  Buildings                 → Terrain, EventBus
  Crops                     → WeatherProvider, Season, EventBus
  PredictionTracker         → EventBus, WeatherTypes
  TechTree                  → EventBus (emit only), Community (id type)
  World                     → Terrain, utils
  EventBus                  → Season, WeatherTypes
scenes/*                    → simulation, config, data, ui (SelectionStore), phaser
  GameScene                 → pixelArt, simulation, SelectionStore, phaser
  pixelArt                  → utils (prng, noise); pure Canvas 2D, no Phaser
ui/*                        → simulation, config, data (NO phaser)
  Chronicle                 → simulation (EventBus subscriber only)
  WeatherEffects            → simulation (EventBus subscriber only)
```

No circular dependencies. The simulation module tree does not import from `scenes/`, `ui/`, or `phaser`.

## Deviations From Spec

| Spec Section | Deviation | Reason | Decision Ref |
|-------------|-----------|--------|-------------|
| 2.1 specifies 64×64 grid | Configurable — small (64), medium (128, default), large (256). | Multi-settlement scenarios need more room; preset is still available. | DECISIONS 2026-04-24 — Grid size configurable |
| File layout (3.3) shows `Weather.ts` as a single file | Split into `WeatherTypes.ts` + `WeatherProvider.ts` + `ProceduralWeatherProvider.ts` | Keeps swap-in seam explicit; provider-specific state private. | DECISIONS 2026-04-24 — Weather module split |
| "River carves" in terrain generation | Deferred — 1A uses sea-level + elevation for water bodies | Lake-like water bodies already demo weather-over-water. | DECISIONS 2026-04-24 — Terrain v1 scope |
| UI could live as Phaser scenes | DOM-based dock-grid overlay instead | Accessibility, CSS theming, zero asset pipeline. | DECISIONS 2026-04-24 — DOM UI / Full UX redesign |
| 3.1 stack names TensorFlow.js for PPO/NN | Hand-rolled MLP in `brains/nn/Mlp.ts` — no tfjs bundle | ~200 LoC MLP avoids a ~1 MB dep for a feature we implement anyway. | DECISIONS 2026-04-24 — Hand-rolled MLP |
| 2.1 visual style "Zelda-style pixel art" | Procedural Canvas 2D → CanvasTexture; no sprite sheets | Determinism from seed; zero asset pipeline; seasonal variants as palette shifts. | DECISIONS 2026-04-24 — Pixel-art world via procedural CanvasTexture |
| Tick-to-time mapping "suggest 10–20 ticks per day" | Settled on 12 | Middle of range; divisible by 2/3/4/6. | DECISIONS 2026-04-24 — Default tick cadence |
| Narrative / story mode is a v2B feature | Shipped a `ChronicleStore` as a UI-side detector layer in 1D | Narrative copy is UI-only; detectors subscribe to existing events. No sim coupling. | DECISIONS 2026-04-24 — Narrative events live in a UI store |
