// GameConfig — the single source of truth for every toggleable option.
//
// Spec reference: Section 3.2 principle 3 (configuration-first). Nothing that a
// player or a researcher might want to change should be hardcoded elsewhere.
// The config is set at game start, serialised with saves, and flows through the
// SimulationEngine to every subsystem.
//
// Fields marked RESERVED belong to later phases but are defined now so that
// the shape is stable from v0.1 onwards.

export type SeasonMode = 'fixed' | 'variable' | 'continuous';
export type WeatherMode = 'procedural' | 'era5' | 'custom';
export type PlayerMode = 'observe' | 'nudge' | 'god';
/**
 * Three-depth display mode for celebration popups (and any future
 * educational surface). Per `docs/TECH_TREE.md`:
 * - `simple`   = primary / KS1-2 (ages 5-9), short and friendly.
 * - `standard` = secondary / KS3-4 (ages 11-16), one paragraph of context.
 * - `detailed` = KS5+, full historical and scientific context.
 *
 * The legacy values `simplified` / `detailed` are kept as accepted aliases
 * (`simplified` ≡ `simple`) so existing saves and configs still parse.
 */
export type DisplayMode = 'simple' | 'standard' | 'detailed' | 'simplified';
export type PopulationMode = 'growth' | 'fixed_replacement' | 'consequences_only';
export type TraitMode = 'active' | 'aesthetic';
export type ResearchMode = 'autonomous' | 'player' | 'vote' | 'hybrid';
export type BrainType =
  | 'rule_based'
  | 'q_learning'
  | 'ppo'
  | 'neural_net'
  | 'evolutionary';

/**
 * Fixed simulation speeds. The UI exposes integer multiples only.
 * `max` is kept as an internal option for tests and headless runs — it
 * uncaps the tick loop and skips rendering — but the UI no longer
 * surfaces it.
 */
export type SimulationSpeed =
  | 'paused'
  | '1x'
  | '2x'
  | '3x'
  | '5x'
  | '10x'
  | '20x'
  | '50x'
  | 'max';

/** Named world-size presets exposed to the menu UI. */
export type WorldSizePreset = 'small' | 'medium' | 'large';

/** Pixel dimensions for each preset. Keep these square so the fixed-size
 *  terrain generator parameters keep working, but the underlying WorldConfig
 *  allows non-square worlds for future scenarios. */
export const WORLD_SIZE_PRESETS: Readonly<Record<WorldSizePreset, { width: number; height: number }>> = Object.freeze({
  small: { width: 64, height: 64 },
  medium: { width: 128, height: 128 },
  large: { width: 256, height: 256 },
});

export interface WorldConfig {
  /** Width of the tile grid in tiles. */
  width: number;
  /** Height of the tile grid in tiles. */
  height: number;
  /** Deterministic seed for terrain and weather generation. */
  seed: number;
}

export interface TimeConfig {
  /** Ticks per in-game day. Provisional default 12 (spec Open Question 4). */
  ticksPerDay: number;
  /** Days per season. */
  daysPerSeason: number;
  /** How initial `paused` / `1x` / etc. is resolved. */
  initialSpeed: SimulationSpeed;
}

export interface SeasonConfig {
  mode: SeasonMode;
  /** Order is spring, summer, autumn, winter — index 0 = spring. */
  startSeasonIndex: 0 | 1 | 2 | 3;
}

export interface WeatherConfig {
  mode: WeatherMode;
  /** Enable storm, heatwave, frost, drought detection + emission. */
  enableExtremeEvents: boolean;
  /** Multiplier on extreme-event base rates. 1.0 = calibrated default. */
  extremeEventRateScale: number;
  /** Optional location label, used by ERA5 mode (v2C). Ignored in procedural. */
  locationLabel?: string;
}

/** RESERVED — Phase 1B will fill this in with archetype assignments and counts. */
export interface PopulationConfig {
  mode: PopulationMode;
  /** Starting population. 0 for Phase 1A (no agents yet). */
  startingPopulation: number;
  /** Agent traits either influence behaviour ('active') or are cosmetic. */
  traitMode: TraitMode;
  /**
   * Generational respawn — when enabled, agents that die are replaced after
   * a delay so the village can run for many in-game years. v3C — see
   * `brains.inheritance` for how the new agent's brain is constructed.
   */
  respawn?: PopulationRespawnConfig;
}

export interface PopulationRespawnConfig {
  /** If false, dying agents are not replaced (Phase-1 default). */
  enabled: boolean;
  /** Ticks to wait after a death before scheduling the replacement. */
  delayTicks: number;
  /** Minimum food the community must have stockpiled (storage + summed
   *  inventories) before a respawn fires — prevents births in famine. */
  requiresFood: number;
  /** Hard cap on population per community. Respawn won't push above this. */
  maxPerCommunity: number;
}

/**
 * Phase 1D multi-settlement specification. If absent, the engine spawns a
 * single default community using `population` + `brains`. If provided, each
 * entry spawns its own community in a quadrant of the map.
 */
export interface SettlementConfig {
  id?: string;
  name?: string;
  /** Relative position on the map, 0..1 in each axis. */
  location: { x: number; y: number };
  populationSize: number;
  brainMix?: Readonly<Partial<Record<BrainType, number>>>;
}

/** Phase 1C brain assignment — default brain plus optional per-kind mix. */
export interface BrainAssignmentConfig {
  /** Default brain type. Used for any agent not covered by mix allocation. */
  defaultBrainType: BrainType;
  /** Per-community brain override, keyed by community id. */
  perCommunity?: Readonly<Record<string, BrainType>>;
  /**
   * Optional allocation — how many agents of each brain type to spawn in the
   * starter community. Unassigned slots fall back to `defaultBrainType`.
   * Sum should equal `population.startingPopulation` but the engine clamps.
   */
  mix?: Readonly<Partial<Record<BrainType, number>>>;
  /** Cold-start / warmup parameters for learning brains. */
  training?: BrainTrainingConfig;
  /**
   * Brain inheritance mode for replacement agents (v3C). When the engine
   * spawns a respawn into a community, this controls how the new brain is
   * constructed:
   *  - 'off'  : fresh brain, no inheritance.
   *  - 'full' : clone the highest-skill living agent's brain via
   *             serialise/deserialise. The new agent starts with the
   *             ancestor's full learned policy.
   *
   * Default: 'full' (cheap when no respawn fires; visible when it does).
   */
  inheritance?: BrainInheritanceMode;
}

export type BrainInheritanceMode = 'off' | 'full';

/**
 * Learning brains tend to die before they've learned anything. During the
 * warmup window each learning agent is given a `RuleBasedBrain` mentor; the
 * mentor picks the actual actions while the learning brain still observes,
 * predicts, and trains on the reward signal. After warmup the learning
 * brain takes over action selection.
 *
 * Evolutionary agents use their first generation (generationTicks ticks) as
 * the warmup instead — per the spec, the first generation uses rule-based
 * actions with fitness tracked, and the evolved policy takes over from
 * generation 1 onwards.
 */
export interface BrainTrainingConfig {
  /**
   * Warmup length in in-game days for q_learning / neural_net / ppo.
   * Default 30. Set to 0 to disable and have learning brains control from
   * tick 0 (useful for tests that isolate raw brain behaviour).
   */
  warmupDays?: number;
}

/** RESERVED — Phase 1D controls research direction. */
export interface ResearchConfig {
  mode: ResearchMode;
}

export interface PlayerConfig {
  mode: PlayerMode;
  display: DisplayMode;
}

export interface RenderConfig {
  /** Pixel size of each tile on screen. Placeholder palette until sprites land. */
  tilePixelSize: number;
  /** If true, renderer draws wind arrows, rain particles, cloud shadows. */
  showWeatherOverlay: boolean;
}

/** The master config object. Passed to SimulationEngine and serialised with saves. */
export interface GameConfig {
  world: WorldConfig;
  time: TimeConfig;
  seasons: SeasonConfig;
  weather: WeatherConfig;
  population: PopulationConfig;
  brains: BrainAssignmentConfig;
  research: ResearchConfig;
  player: PlayerConfig;
  render: RenderConfig;
  /** Optional multi-settlement layout. If omitted, a single community spawns. */
  settlements?: readonly SettlementConfig[];
}
