import type { GameConfig } from './GameConfig';
import { WORLD_SIZE_PRESETS } from './GameConfig';

/**
 * Default configuration used when the player starts a new game without customising.
 * Tuned for Phase 1A — no agents yet, so population is zero.
 *
 * The seed is fixed (not random) so the first run of a fresh clone is reproducible;
 * the menu UI will randomise it on New Game in a later phase.
 *
 * Grid defaults to medium (128x128). The small preset (64x64) is retained for
 * quick iteration and tests; large (256x256) stress-tests viewport culling.
 */
const defaults: GameConfig = {
  world: {
    width: WORLD_SIZE_PRESETS.medium.width,
    height: WORLD_SIZE_PRESETS.medium.height,
    seed: 0x5eed_1a_1a,
  },
  time: {
    ticksPerDay: 12,
    daysPerSeason: 30,
    initialSpeed: '1x',
  },
  seasons: {
    mode: 'fixed',
    startSeasonIndex: 0,
  },
  weather: {
    mode: 'procedural',
    enableExtremeEvents: true,
    extremeEventRateScale: 1,
  },
  population: {
    mode: 'growth',
    // Spec Section 2.2 "Small" preset lower bound. 1B runs this community
    // through mild spring so the survival cycle is visible.
    startingPopulation: 12,
    traitMode: 'active',
    // Generational respawn off by default — scenarios in v2A/5 turn it on
    // for runs that want to demonstrate brain inheritance and the village
    // surviving across human-scale timeframes.
    respawn: {
      enabled: false,
      delayTicks: 240,
      requiresFood: 4,
      maxPerCommunity: 16,
    },
  },
  brains: {
    defaultBrainType: 'rule_based',
    training: {
      // 60 days of rule-based mentoring + 30 more days of tapered drain
      // reduction. Playtest showed 30 days was too short — learning agents
      // still died in their first winter before any policy could emerge.
      warmupDays: 60,
    },
    // Inheritance is "full" by default — a no-op when respawn is disabled,
    // but enabled scenarios get clean knowledge transfer without further
    // wiring.
    inheritance: 'full',
  },
  research: {
    mode: 'autonomous',
  },
  player: {
    mode: 'observe',
    // v3.x — default to the middle "standard" depth for tech-tree popups.
    // Players with a younger audience can switch to 'simple', researchers
    // to 'detailed' on the start screen.
    display: 'standard',
  },
  render: {
    // 8 px per tile keeps the default medium world (128 tiles = 1024 px) on
    // most viewports without panning. Players can zoom in via the camera.
    tilePixelSize: 8,
    showWeatherOverlay: true,
  },
};

export const DEFAULT_GAME_CONFIG: Readonly<GameConfig> = Object.freeze(defaults);
