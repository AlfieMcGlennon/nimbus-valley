import type { GameConfig } from './GameConfig';

/**
 * Default configuration used when the player starts a new game without customising.
 * Tuned for Phase 1A — no agents yet, so population is zero.
 *
 * The seed is fixed (not random) so the first run of a fresh clone is reproducible;
 * the menu UI will randomise it on New Game in a later phase.
 */
const defaults: GameConfig = {
  world: {
    size: 64,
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
    startingPopulation: 0,
    traitMode: 'active',
  },
  brains: {
    defaultBrainType: 'rule_based',
  },
  research: {
    mode: 'autonomous',
  },
  player: {
    mode: 'observe',
    display: 'detailed',
  },
  render: {
    tilePixelSize: 12,
    showWeatherOverlay: true,
  },
};

export const DEFAULT_GAME_CONFIG: Readonly<GameConfig> = Object.freeze(defaults);
