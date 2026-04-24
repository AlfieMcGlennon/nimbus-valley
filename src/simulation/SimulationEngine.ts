// SimulationEngine — the tick loop and state owner.
//
// Spec references:
// - Section 3.2 principles 1, 2, 4: simulation/renderer decoupling, brain
//   interface, event-driven logging.
// - "Architecture Implications for v1" items 4 and 8: getFullState /
//   loadFullState hooks for save/load today and v2 replay tomorrow; all state
//   must be JSON-safe.
//
// Contract:
// - Accepts a GameConfig. Builds World and WeatherProvider from it.
// - Exposes setSpeed / getSpeed for UI control.
// - advance(deltaMs) runs as many ticks as the current speed dictates. Calling
//   code (Phaser's per-frame update, or a test loop) feeds it elapsed ms.
// - Each tick: weather.step -> emit tick/season_change/extreme_weather events
//   -> update aggregates. Agents and brains hook in here in Phase 1B/1C.
// - getFullState() returns a structurally-cloneable snapshot. Phase 1A covers
//   world seed, current tick, weather snapshot, and speed. Later phases extend.
//
// Deliberate non-goals for 1A: no pathfinding, no agents, no buildings, no
// persistence layer wiring (SaveManager lands later but will call
// getFullState here).

import { DEFAULT_GAME_CONFIG, type GameConfig } from '@/config';

import {
  EventBus,
  type ExtremeWeatherEvent,
  type SeasonChangeEvent,
  type TickEvent,
  type WeatherUpdateEvent,
  type SpeedChangeEvent,
} from './EventBus';
import {
  gameDayAtTick,
  seasonAtTick,
  yearAtTick,
  yearFraction,
  type Season,
} from './Season';
import { World, type WorldStateSnapshot } from './World';
import type { WeatherProvider, WeatherProviderSnapshot } from './WeatherProvider';
import { ProceduralWeatherProvider } from './ProceduralWeatherProvider';
import type { SimulationSpeed } from '@/config';

/** How many ticks per real-time second each speed represents. */
const TICKS_PER_SECOND: Record<SimulationSpeed, number> = {
  paused: 0,
  '1x': 2,
  '5x': 10,
  '20x': 40,
  max: Number.POSITIVE_INFINITY,
};

/**
 * Max ticks the engine processes in a single advance() call.
 * Keeps the "max" speed responsive on the main thread — the UI still breathes
 * between pumps, and long pauses in a background tab do not drown the sim.
 */
const MAX_TICKS_PER_ADVANCE = 1000;

export interface EngineSnapshot {
  version: 1;
  tick: number;
  gameDay: number;
  year: number;
  season: Season;
  speed: SimulationSpeed;
  config: GameConfig;
  world: WorldStateSnapshot;
  weather: WeatherProviderSnapshot;
}

export class SimulationEngine {
  readonly config: GameConfig;
  readonly events: EventBus;
  readonly world: World;
  readonly weather: WeatherProvider;

  private currentTick = 0;
  private currentSeason: Season;
  private speed: SimulationSpeed;

  /**
   * Leftover real-time accumulator between advance() calls. When speed is
   * lower than the frame rate we only tick every few frames; this stores the
   * fractional tick owed.
   */
  private timeDebtSeconds = 0;

  constructor(config: GameConfig = DEFAULT_GAME_CONFIG) {
    this.config = config;
    this.events = new EventBus();

    this.world = new World({
      width: config.world.width,
      height: config.world.height,
      seed: config.world.seed,
    });

    // Phase 1A only supports procedural. era5 / custom dispatch lands in v2C/v2D.
    if (config.weather.mode !== 'procedural') {
      throw new Error(
        `Weather mode '${config.weather.mode}' is not yet implemented — v2C will add it.`,
      );
    }
    this.weather = new ProceduralWeatherProvider({
      width: config.world.width,
      height: config.world.height,
      seed: config.world.seed,
      extremeEventRateScale: config.weather.extremeEventRateScale,
      ticksPerDay: config.time.ticksPerDay,
    });

    this.speed = config.time.initialSpeed;
    this.currentSeason = seasonAtTick(
      0,
      config.time.ticksPerDay,
      config.time.daysPerSeason,
      config.seasons.startSeasonIndex,
    );
  }

  get tick(): number {
    return this.currentTick;
  }

  get season(): Season {
    return this.currentSeason;
  }

  get gameDay(): number {
    return gameDayAtTick(this.currentTick, this.config.time.ticksPerDay);
  }

  get year(): number {
    return yearAtTick(
      this.currentTick,
      this.config.time.ticksPerDay,
      this.config.time.daysPerSeason,
    );
  }

  getSpeed(): SimulationSpeed {
    return this.speed;
  }

  setSpeed(next: SimulationSpeed): void {
    if (next === this.speed) return;
    const from = this.speed;
    this.speed = next;
    // When transitioning into or out of paused/max, drop any accumulated debt
    // so resuming feels crisp rather than rushing through skipped ticks.
    this.timeDebtSeconds = 0;
    const event: SpeedChangeEvent = {
      type: 'speed_change',
      tick: this.currentTick,
      from,
      to: next,
    };
    this.events.emit(event);
  }

  /**
   * Advance simulation based on real-time elapsed milliseconds.
   * Returns how many ticks were processed. 'max' speed runs until
   * MAX_TICKS_PER_ADVANCE is hit so control returns to the caller.
   */
  advance(deltaMs: number): number {
    if (this.speed === 'paused') return 0;
    if (this.speed === 'max') {
      let processed = 0;
      while (processed < MAX_TICKS_PER_ADVANCE) {
        this.tickOnce();
        processed++;
      }
      return processed;
    }
    const ticksPerSecond = TICKS_PER_SECOND[this.speed];
    this.timeDebtSeconds += Math.max(0, deltaMs) / 1000;
    const owed = this.timeDebtSeconds * ticksPerSecond;
    const toRun = Math.min(Math.floor(owed), MAX_TICKS_PER_ADVANCE);
    if (toRun <= 0) return 0;
    this.timeDebtSeconds -= toRun / ticksPerSecond;
    for (let i = 0; i < toRun; i++) this.tickOnce();
    return toRun;
  }

  /**
   * Force-advance exactly N ticks, ignoring real time. Used by headless
   * runs, tests, and "single step" debug controls.
   */
  stepTicks(count: number): void {
    for (let i = 0; i < count; i++) this.tickOnce();
  }

  private tickOnce(): void {
    const prevSeason = this.currentSeason;
    const t = this.currentTick;

    const season = seasonAtTick(
      t,
      this.config.time.ticksPerDay,
      this.config.time.daysPerSeason,
      this.config.seasons.startSeasonIndex,
    );
    const yf = yearFraction(
      t,
      this.config.time.ticksPerDay,
      this.config.time.daysPerSeason,
      this.config.seasons.startSeasonIndex,
    );

    this.weather.step(t, season, yf);

    // Emit order: tick -> season_change (if crossed) -> weather_update -> extreme transitions.
    // This keeps subscribers that derive from time consistent before weather signals fire.
    const tickEvent: TickEvent = {
      type: 'tick',
      tick: t,
      gameDay: gameDayAtTick(t, this.config.time.ticksPerDay),
      year: yearAtTick(t, this.config.time.ticksPerDay, this.config.time.daysPerSeason),
      season,
    };
    this.events.emit(tickEvent);

    if (season !== prevSeason) {
      const seasonChange: SeasonChangeEvent = {
        type: 'season_change',
        tick: t,
        from: prevSeason,
        to: season,
        year: tickEvent.year,
      };
      this.events.emit(seasonChange);
      this.currentSeason = season;
    }

    const regional = this.weather.regional();
    const weatherEvent: WeatherUpdateEvent = {
      type: 'weather_update',
      tick: t,
      regionalMeanTemperature: regional.temperatureC,
      regionalMeanPrecipitation: regional.precipitation,
      regionalMeanPressure: regional.pressureAnomalyHpa,
      regionalMeanWindSpeed: regional.windSpeed,
      regionalMeanHumidity: regional.humidity,
      regionalMeanCloudCover: regional.cloudCover,
      z500Anomaly: regional.z500Anomaly,
    };
    this.events.emit(weatherEvent);

    for (const transition of this.weather.drainExtremeEventTransitions()) {
      const ev: ExtremeWeatherEvent = {
        type: 'extreme_weather',
        tick: t,
        kind: transition.kind,
        phase: transition.phase,
        intensity: transition.intensity,
      };
      this.events.emit(ev);
    }

    this.currentTick = t + 1;
  }

  /** JSON-safe snapshot. v2B replay and save/load both consume this. */
  getFullState(): EngineSnapshot {
    return {
      version: 1,
      tick: this.currentTick,
      gameDay: this.gameDay,
      year: this.year,
      season: this.currentSeason,
      speed: this.speed,
      config: this.config,
      world: this.world.toSnapshot(),
      weather: this.weather.toSnapshot(),
    };
  }

  loadFullState(snapshot: EngineSnapshot): void {
    if (snapshot.version !== 1) {
      throw new Error(`Unknown snapshot version ${snapshot.version}`);
    }
    this.currentTick = snapshot.tick;
    this.currentSeason = snapshot.season;
    this.speed = snapshot.speed;
    this.weather.restoreFromSnapshot(snapshot.weather);
    // World is immutable in Phase 1A — we only verify the seed matches so
    // players cannot load a save into a world with different terrain.
    if (snapshot.world.seed !== this.world.seed) {
      throw new Error(
        `Snapshot world seed ${snapshot.world.seed} does not match current world seed ${this.world.seed}`,
      );
    }
  }
}
