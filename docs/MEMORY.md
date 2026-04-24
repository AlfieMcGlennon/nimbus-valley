# MEMORY.md — Running Progress & Context Log

> **This file is maintained by Claude Code. Update after every session or major milestone.**

---

## Current Status

**Phase:** 1A — World + Weather
**Date:** 2026-04-24
**Last session:** 2026-04-24 (in progress)

## What Has Been Completed

- [x] Full game design specification (docs/SPEC.md)
- [x] CLAUDE.md project instructions
- [x] Initial documentation structure (docs/ now contains SPEC, MEMORY, ARCHITECTURE, DECISIONS)

## What Is In Progress

- [ ] Phase 1A — see plan below

## What Is Blocked

_Nothing currently blocked._

---

## Phase 1A Implementation Plan

### Goal

A 64×64 grid world with terrain, seasonally-driven weather that moves across it, extreme events at realistic frequencies, and speed controls. No agents. Simulation fully decoupled from rendering.

### Test criteria (from spec)

1. Weather visibly moves across the map tick-to-tick.
2. Seasons feel different (temperature distribution, precipitation frequency).
3. Extreme events occur at realistic frequencies (not every day, not never).
4. Speed controls (pause, 1×, 5×, 20×, max) behave correctly.
5. Max speed runs without rendering.

### Execution order (committed incrementally)

1. **Project scaffold** — `package.json`, `tsconfig.json` (strict), `vite.config.ts`, `index.html`, `src/main.ts`. Dependencies: `phaser`, `typescript`, `vite`, `vitest`. Commit: `1a/scaffold: initialise TS + Vite + Phaser 3 project`.
2. **Directory skeleton** — `src/{config,simulation,brains,scenes,ui,data,utils}/` with `index.ts` barrel files (empty placeholders). `tests/` created. Commit: `1a/scaffold: directory structure with barrel exports`.
3. **GameConfig + defaults** — Full configuration interface covering world size, season mode, weather mode, speed settings, RNG seed, population preset (reserved), brain assignment (reserved), player mode, display mode, day length. Commit: `1a/config: GameConfig interface and defaults`.
4. **EventBus** — Typed pub/sub. Event types defined as discriminated union so new event categories compile-fail consumers. Commit: `1a/sim: EventBus`.
5. **Helpers** — seedable PRNG (mulberry32), 2D value/noise utility, 2D array helpers. Pure, tested. Commit: `1a/utils: seedable PRNG and helpers`.
6. **World + terrain** — 64×64 tile grid. Terrain generation: multi-octave value noise → elevation → terrain classification (water < sea-level, rock near ridgelines, forest in moist mid-elevation, fertile soil in low humidity mid-elevation, grassland default). Deterministic from seed. No Phaser imports. Commit: `1a/world: procedural terrain generation`.
7. **Weather system + WeatherProvider interface** — `WeatherProvider` interface supplies per-tick weather state so ERA5 can swap in later. `ProceduralWeatherProvider`:
   - z500-analogue: AR(1) process with seasonal mean (drives regime)
   - Temperature: AR(1) around seasonal climatology + z500 coupling
   - Pressure: derived from z500 + noise
   - Precipitation: sampled given pressure tendency + humidity + season
   - Wind: speed from pressure gradient magnitude proxy, direction from z500 gradient
   - Humidity: AR(1), bounded
   - Cloud cover: function of humidity + precip occurrence
   - Spatial: large-scale regional signal + local noise field that advects by wind each tick
   - Extreme events: emergent from thresholds (storm = wind + precip, heatwave = temp sustained > p95, frost = temp < p05, drought = precip < p10 for N days). Flagged via EventBus.
   Commit: `1a/weather: procedural weather provider with AR(1) and z500 analogue`.
8. **SimulationEngine** — owns World + WeatherProvider. `tick()` advances time → weather.update() → emit events → increment tick counter. `getFullState()` / `loadFullState()` for serialisation. Speed applied by caller (how many ticks per animation frame). Commit: `1a/sim: SimulationEngine with tick loop and state snapshot hooks`.
9. **Phaser scenes + renderer** — BootScene (no external assets for now, uses Phaser graphics), MenuScene (start button → GameScene with defaults), GameScene:
   - Draws terrain tiles as coloured rectangles (placeholder palette until sprites sourced)
   - Weather overlay: tint by temperature, rain particle density by precipitation, cloud alpha by cloud cover, wind arrow per N tiles
   - Reads `SimulationEngine.getRenderSnapshot()` each frame (no writes back)
   Commit: `1a/render: GameScene with terrain + weather overlay`.
10. **UI: SpeedControls + WeatherPanel** — DOM-based overlay (simpler than Phaser UI, and accessible). SpeedControls adjusts `SimulationEngine.speed`. WeatherPanel subscribes to EventBus `tick` events, displays current averages + 60-tick history sparkline. Commit: `1a/ui: speed controls and weather panel`.
11. **Tests** — Vitest unit tests:
    - PRNG determinism (same seed → same sequence)
    - Terrain generation determinism and terrain-type distribution sanity
    - EventBus pub/sub, unsubscribe
    - AR(1) autocorrelation statistic over long run
    - Seasonal mean temperature differs between winter and summer
    - Extreme event frequency falls in plausible band
    - SimulationEngine tick reproducibility with same seed
    Commit: `1a/tests: simulation unit tests`.
12. **Docs sweep** — ARCHITECTURE.md module map populated, DECISIONS.md entries for non-trivial design choices made during 1A, MEMORY.md end-of-phase status. Tag `v0.1-phase1a`.

### Architectural invariants to preserve

- **No Phaser imports in `src/simulation/` or `src/brains/`.** Enforced by convention and (later) lint rule.
- **No circular references in state.** `getFullState()` must return JSON-serialisable objects.
- **`WeatherProvider` interface** is stable — ERA5Provider (v2C) slots in without touching `SimulationEngine` or `World`.
- **Every tick emits through EventBus** — timeline system (v2B) and exporter subscribe to the same bus.
- **`WeatherPrediction` scaffold** — leave a `PredictionTracker` stub in `src/simulation/` that Phase 1C can fill in. Prediction-versus-reality scoring must exist from v1 onwards (v3 verification depends on it).
- **Dynamic observation vector ready** — stub `Observation` type in `src/brains/` scoped to weather observations only (no agent state yet). 1C extends this.

### Open decisions for this phase

- **Weather data source:** Going procedural for 1A (spec Open Question 1). ERA5 becomes a v2C alternate `WeatherProvider`. Decision logged in DECISIONS.md.
- **Tick-to-time mapping:** Provisional 12 ticks/in-game day, 30 days/season, 120 days/year. Configurable. Tunable during playtesting.
- **Sprite assets:** Deferred to Phase 1B. 1A uses coloured-rectangle placeholder palette.
- **Web Worker:** Main-thread simulation for now. Revisit if frame drops emerge after agents added.

---

## What To Pick Up Next

Execute the plan above in order. Commit after each numbered step.

## Bugs, Gotchas & Unexpected Findings

_None yet._

## Session Log

| Date | Phase | Summary | Key Files Changed |
|------|-------|---------|-------------------|
| — | Pre-dev | Spec and docs created | SPEC.md, CLAUDE.md, MEMORY.md, ARCHITECTURE.md, DECISIONS.md |
| 2026-04-24 | 1A | Reorganised docs into docs/; planned Phase 1A | docs/MEMORY.md |
