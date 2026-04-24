# MEMORY.md — Running Progress & Context Log

> **This file is maintained by Claude Code. Update after every session or major milestone.**

---

## Current Status

**Phase:** 1B — Agents + Survival. **Complete.**
**Date:** 2026-04-24
**Last session:** 2026-04-24 — Phase 1A + grid refactor + Phase 1B end-to-end.
**Build state:** green; 91 unit tests across 14 files.

## What Has Been Completed

### Docs & repo hygiene
- [x] Docs relocated into `docs/` to match CLAUDE.md
- [x] `.claude/settings.local.json` ignored
- [x] Phase 1A plan recorded in MEMORY.md (this section now reflects completion)

### Scaffold
- [x] `package.json`, `tsconfig.json` (strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`), `vite.config.ts`, `vitest.config.ts`, `index.html`, `src/main.ts`
- [x] Dependencies installed: `phaser`, `typescript`, `vite`, `vitest`, `@types/node`
- [x] `src/{config,simulation,brains,scenes,ui,data,utils}/` with barrel exports
- [x] `tests/`, `public/assets/` created
- [x] `@/*` path alias resolved in Vite, Vitest, and tsc

### Simulation (no Phaser imports)
- [x] `config/GameConfig.ts` + `defaults.ts` — full configuration surface with reserved fields for later phases
- [x] `simulation/EventBus.ts` — typed discriminated-union pub/sub, error-isolated dispatch, mid-dispatch unsubscribe safe
- [x] `simulation/Season.ts` — seasonAtTick / yearAtTick / yearFraction / gameDayAtTick
- [x] `simulation/Terrain.ts` — TerrainType + helpers
- [x] `simulation/World.ts` — 64×64 grid with fBm elevation + moisture classified into 5 terrain types
- [x] `simulation/WeatherTypes.ts` — shared shapes (TileWeather, RegionalWeather, ExtremeEventKind, WeatherPrediction stub)
- [x] `simulation/WeatherProvider.ts` — swap-in interface (ERA5 lands here in v2C)
- [x] `simulation/ProceduralWeatherProvider.ts` — AR(1) regional state (z500, temp, humidity, pressure) + advecting fBm local anomaly + emergent extreme events
- [x] `simulation/SimulationEngine.ts` — tick loop, real-time and stepTicks modes, speed control, JSON snapshot, event emission order (tick → season_change → weather_update → extreme_weather)

### Utils
- [x] `utils/prng.ts` — Mulberry32, combineSeeds, hashInt, forkable streams
- [x] `utils/math.ts` — clamp / lerp / smoothstep / remap / mean / stddev / percentile
- [x] `utils/noise.ts` — 2D value noise + fBm
- [x] `utils/grid.ts` — `Grid<T>`, `FloatGrid`, `ReadonlyGrid<T>` view

### Renderer
- [x] `scenes/BootScene.ts`, `MenuScene.ts` (both forward to GameScene in 1A)
- [x] `scenes/GameScene.ts` — terrain painted once, per-frame weather overlay (warm/cool tint, cloud shadow, rain dots, wind-arrow field), HUD text
- [x] `scenes/palette.ts` — placeholder colour palette

### UI
- [x] `ui/styles.ts` — shared panel CSS, injected once
- [x] `ui/SpeedControls.ts` — Pause / 1× / 5× / 20× / Max; subscribes to `speed_change`
- [x] `ui/WeatherPanel.ts` — live regional readout + SVG sparkline (temperature + precipitation) + active extreme-event list

### Tests (44 passing)
- [x] `tests/prng.test.ts` — determinism, bounds, Gaussian moments, fork independence, combineSeeds
- [x] `tests/Season.test.ts` — calendar wrapping, rollover, yearFraction monotonicity
- [x] `tests/EventBus.test.ts` — typed dispatch, unsubscribe, onAny, error isolation, mid-dispatch unsubscribe
- [x] `tests/World.test.ts` — deterministic generation, terrain distribution sanity, bounds, non-square rejection
- [x] `tests/ProceduralWeatherProvider.test.ts` — summer > winter, day-to-day AR(1) autocorrelation > 0.5, seed determinism, tick-to-tick change, extreme events occur, rate=0 disables them, tile/view consistency
- [x] `tests/SimulationEngine.test.ts` — start state, pause, stepTicks, event emission, full-year rollover, determinism, speed timing, capped max, speed_change events, JSON snapshot round-trip, seed-mismatch rejection, mode rejection

### Living docs
- [x] `docs/ARCHITECTURE.md` populated with real module map, interfaces, data flow, deps, deviations
- [x] `docs/DECISIONS.md` extended with procedural-vs-ERA5, weather file split, AR(1) rationale, emergent extreme events, terrain v1 scope, DOM UI, tick cadence, strict tsconfig
- [x] `docs/MEMORY.md` updated (this file)

## What Is In Progress

_Nothing — Phase 1B is complete and tagged._

## What Is Blocked

_Nothing._

## What To Pick Up Next (Phase 1C preview)

Per spec Section "Phase 1C":
1. BrainFactory — dispatches on `BrainSerialisedState.kind` so save/load can restore any brain. Unblocks agent round-trip in loadFullState.
2. QLearningBrain — tabular with discretised observation bins. First non-trivial learner; starts out worse than RuleBasedBrain and should catch up over ticks.
3. PPOBrain — TensorFlow.js actor-critic (2×64 MLP). Training every N ticks.
4. NeuralNetBrain — TF.js supervised forecaster, predicts next-tick weather; actions chosen by a simple policy using the prediction.
5. EvolutionaryBrain — population of weight vectors, tournament selection.
6. Brain-specific inspector detail panels: Q-value slice, policy probability bars, NN prediction vs actual, fitness histogram.
7. Brain comparison panel (Detailed Mode only) — skill curves per brain type over the run.

---

## Phase 1B Implementation Plan

### Goal

Living agents survive on the terrain and react to weather. Rule-based brains only (the baseline). Every agent predicts next-tick weather and is scored against reality. Every action emits on the EventBus. Crops, buildings, and communities have working abstractions — even if only one of each exists to start.

### Test criteria (spec)

1. Agents survive longer in mild weather than extreme.
2. Agents cluster near resources (water tiles, forest, fertile soil, houses).
3. Farming cycle works — plant in spring, grow through summer, harvest in autumn; frost in winter destroys unharvested crops.

### Architectural invariants (new to 1B)

- **Brains are swap-in.** `BrainInterface` is stable from 1B onward. 1C adds Q-learning/PPO/NN/Evolutionary behind the same interface.
- **`predict()` every tick.** Even the rule-based brain emits a `WeatherPrediction` for the next tick. A `PredictionTracker` scores it against reality one tick later and records the result. This is the v3 verification seedbed.
- **Agent action emission.** Every time an agent commits to an action, it emits `agent_action` through the EventBus. Downstream (event log, inspector, exporter) subscribe — the agent does not know who listens.
- **Memory stub.** `Agent.memory` is a typed reference to a `MemoryStore` with `append(entry)` and `recent(n)`. v1 uses a bounded ring buffer; v2A replaces the implementation in-place.
- **Community as owner.** Agents belong to a `Community`. 1D's multi-settlement support drops in by adding more Community instances. For 1B there is exactly one.
- **Buildings as a separate layer.** `BuildingLayer` tracks placement over the `World` grid; terrain is still immutable. Agents query the layer for shelter, wells, farms.
- **Population knob.** `config.population.startingPopulation` drives Agent spawn at SimulationEngine construction. Default moves from 0 to 12 (spec's "Small" preset lower bound).

### New events

- `agent_spawned` `{ agentId, communityId, archetype, brainType, x, y }`
- `agent_action` `{ agentId, action, x, y }` — every tick
- `agent_need_crossed` `{ agentId, need, direction: 'critical' | 'recovered' }`
- `agent_died` `{ agentId, cause: 'starvation' | 'exposure' | 'dehydration' | 'health' }`
- `agent_prediction_scored` `{ agentId, forTick, error, brierComponent }`
- `crop_planted` / `crop_harvested` / `crop_lost` with reason
- `building_placed` / `building_demolished`

### Execution order (committed incrementally)

1. **Data: archetypes** — `src/data/archetypes.ts` with the five archetypes and per-trait numeric ranges. Pure data; testable. Commit: `1b/data: archetype presets`.
2. **BrainInterface + shared types** — `src/brains/BrainInterface.ts` defining `BrainInterface`, `Observation`, `Action`, `BrainInspectionData`, `BrainType` (already in config), `WeatherPrediction` re-export from simulation. Commit: `1b/brains: brain interface and shared types`.
3. **PredictionTracker** — `src/simulation/PredictionTracker.ts` — holds pending predictions keyed by (agentId, forTick), matches them against regional reality one tick later, emits `agent_prediction_scored`. Commit: `1b/sim: prediction tracker`.
4. **Agent** — `src/simulation/Agent.ts` with five needs (food, warmth, health, water, energy in [0,1]), archetype-derived traits, memory stub, brain property. Per-tick update: depletion based on weather and activity, replenishment from actions, crossed-threshold events, death. Commit: `1b/sim: agent with five needs and memory stub`.
5. **Community** — `src/simulation/Community.ts` — id, agents list, shared resource pool (wood, food, water), spawn location. Commit: `1b/sim: community abstraction`.
6. **BuildingLayer** — `src/simulation/Buildings.ts` with `Building` union (house, farm, storage, well), placement rules (farm only on fertile soil, well only near water), capacity, serialisation. Commit: `1b/sim: buildings layer`.
7. **Crops** — `src/simulation/Crops.ts` — one generic crop, growth stages tied to season + temperature band + water access, yield on harvest, kill conditions (frost, drought, storm). Commit: `1b/sim: crop planting and growth`.
8. **RuleBasedBrain** — `src/brains/RuleBasedBrain.ts` implementing `BrainInterface`. Action priorities: critical-need actions > shelter in storms > plant/harvest in season > gather > wander. `predict()`: "tomorrow looks like today" Markov baseline, adjusted by z500 sign if visible. Commit: `1b/brains: rule-based baseline brain`.
9. **SimulationEngine integration** — spawn agents from config into the single default community at construction, run the per-agent tick sequence (observe → predict → decide → act → learn → deplete), include agents in `getFullState()`. Commit: `1b/sim: engine runs agents`.
10. **Renderer** — draw agents as small coloured circles (colour = archetype, ring = critical-need warning), buildings as outlined squares. Click-to-select on agents; selected agent highlighted. Commit: `1b/render: agents and buildings sprites`.
11. **AgentInspector UI** — DOM panel that appears when an agent is selected: needs bars, trait values, archetype, brain type, current action, most recent 10 memory entries, recent prediction accuracy. Commit: `1b/ui: agent inspector`.
12. **Tests** — Vitest:
    - Archetype trait ranges respected
    - Agent need depletion/replenishment arithmetic
    - Agent death conditions
    - Community construction and agent membership
    - Crop full lifecycle, frost kill, drought kill
    - Building placement rules
    - PredictionTracker scoring
    - RuleBasedBrain acts plausibly (e.g. seeks shelter when warmth critical)
    - SimulationEngine: agents actually tick, emit events, die under sustained extreme weather, survive in mild weather
    Commit: `1b/tests: 1B coverage`.
13. **Docs sweep + tag `v0.1-phase1b`** — ARCHITECTURE, DECISIONS, MEMORY. Commit: `1b/docs: end-of-phase sweep`.

### Sprite strategy

Placeholders: small filled circles per agent (archetype colour + health ring). Outlined squares for buildings. All drawn as Phaser `Graphics` and (for agents) baked to per-archetype textures so each agent is a single `Image` draw. Real sprites arrive when someone picks an asset pack or generates them.

### Reference mapping (spec Section 5)

- Needs/health: Mountaincore `HappinessComponent`, `HungerComponent`, `BodyComponent` — simplify from ~10 to 5 needs.
- Action selection: Mountaincore GOAP as a mental model, but we implement a priority-queue rule brain rather than a planner. Planners arrive in 1C as the learned brains.
- Settler behaviour state machine: Mountaincore `entities/behaviour/creature/` — state transitions (working / resting / sheltering / moving).
- Farming: Mountaincore crop system, stripped to one crop with growth/yield/kill rules.
- Building placement: Mountaincore `rooms/` — placement validation, but no rooms (just tiles).
- Perception: Stanford `perceive.py` — Tier-0 senses (nearby tiles + own body) only; tiers unlock in 1D.


## Bugs, Gotchas & Unexpected Findings

- **Season rollover timing:** a full year at `ticksPerDay * daysPerSeason * 4` ticks does *not* include the winter→spring transition — that fires on the *next* tick. Tests should advance N+1 when validating all four transitions.
- **TypeScript class gotcha:** a method and field with the same name (`regional` as both field and method) is a compile error, not a shadow.
- **Operator precedence bug:** `clamp01(a + b + c < 0 ? x : 0)` is the ternary inside the clamp, not what I meant. Broke out into a named variable.
- **Passive health recovery masks direct death injection.** Setting `agent.needs.health = 0` then calling `tick()` in mild weather does *not* kill the agent — the passive tick adds +0.01 recovery before the death check runs. Use `needs.food = 0` instead (clamp01 keeps it there under the baseline drain). Fixed in Community.test.ts.
- **Rule-based baseline does not goal-seek.** The 1B brain only opportunistically gathers when a gather action is on the current tile, so agents can starve even in mild weather if they do not wander onto a food tile in time. Mitigated by lowering drain rates and raising starting inventory; proper fix is learned brains in 1C.
- **Default config now spawns agents.** `loadFullState` rejects snapshots containing agents until 1C's BrainFactory lands. Tests that exercise loadFullState should use a zero-pop config.
- **Dev-only vulnerabilities:** `npm audit` flags 5 moderate severities in esbuild's dev-server CORS handling. Fix requires vitest 4.x breaking upgrade. Not blocking. Revisit before public deploy.
- **Weather tests are slow (~30s total):** 1–3 years of simulation at 32×32 tiles per test. Needed for statistical properties.

## Session Log

| Date | Phase | Summary | Key Files Changed |
|------|-------|---------|-------------------|
| — | Pre-dev | Spec and docs created | SPEC.md, CLAUDE.md, MEMORY.md, ARCHITECTURE.md, DECISIONS.md |
| 2026-04-24 | 1A | Docs into `docs/`, scaffold, config, EventBus, Season, utils, World, weather, engine, renderer, UI, tests, docs sweep | ~30 files; 44 tests green; build clean |
| 2026-04-24 | refactor | Configurable grid size (small/medium/large presets) + viewport culling + RenderTexture terrain + camera pan/zoom | GameConfig, defaults, World, GameScene; 47 tests green |
| 2026-04-24 | 1B | Archetypes, BrainInterface, PredictionTracker, Agent + Memory, Community, Buildings, Crops, RuleBasedBrain, engine integration, agents + buildings rendering, click-select, AgentInspector, tuning, tests, docs | ~25 new files; 91 tests green; v0.1-phase1b tag |
