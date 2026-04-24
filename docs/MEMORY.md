# MEMORY.md — Running Progress & Context Log

> **This file is maintained by Claude Code. Update after every session or major milestone.**

---

## Current Status

**Phase:** 1A — World + Weather. **Complete.**
**Date:** 2026-04-24
**Last session:** 2026-04-24 — Phase 1A landed end-to-end.
**Build state:** green (`npm run build`, `npm run typecheck`, `npm test` all passing; 44 unit tests).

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

_Nothing — Phase 1A is complete and ready to tag._

## What Is Blocked

_Nothing._

## What To Pick Up Next (Phase 1B preview)

Per spec Section "Phase 1B":
1. `simulation/Agent.ts` — needs (food/warmth/health/water/energy), archetype traits, brain property typed against a stub `BrainInterface` that returns rule-based actions only.
2. `simulation/Crops.ts` — plant/grow/harvest tied to season and weather.
3. Buildings layer (separate from terrain) — houses, farms, storage, wells.
4. `brains/BrainInterface.ts` + `RuleBasedBrain.ts` (the other four brain types arrive in 1C but the interface lives now).
5. `data/archetypes.ts` — Cautious/Explorer/Social/Industrious/Analytical presets.
6. Click-an-agent inspector.
7. Sprite assets to replace 1A's coloured-rectangle palette.

## Bugs, Gotchas & Unexpected Findings

- **Season rollover timing:** a full year at `ticksPerDay * daysPerSeason * 4` ticks does *not* include the winter→spring transition — that fires on the *next* tick. Tests should advance N+1 when validating all four transitions. Caught by a test that initially failed.
- **TypeScript class gotcha:** a method and field with the same name (`regional` as both field and method) is a compile error, not a shadow. Caught during weather implementation; renamed field to `regionalState`.
- **Operator precedence bug:** `clamp01(a + b + c < 0 ? x : 0)` is the ternary inside the clamp, not what I meant. Broke out into a named variable. No symptom would have surfaced without code review because it still produced a valid-looking number.
- **Dev-only vulnerabilities:** `npm audit` flags 5 moderate severities in esbuild's dev-server CORS handling (bundled via vite/vitest). Fix requires vitest 4.x breaking upgrade. Not blocking Phase 1A. Revisit before public deploy.
- **Weather tests are slow (~30s total):** 1–3 years of simulation at 32×32 tiles per test. Keeping them as-is because they validate statistical properties that need real history to measure.

## Session Log

| Date | Phase | Summary | Key Files Changed |
|------|-------|---------|-------------------|
| — | Pre-dev | Spec and docs created | SPEC.md, CLAUDE.md, MEMORY.md, ARCHITECTURE.md, DECISIONS.md |
| 2026-04-24 | 1A | Docs into `docs/`, scaffold, config, EventBus, Season, utils, World, weather, engine, renderer, UI, tests, docs sweep | ~30 files; 44 tests green; build clean |
