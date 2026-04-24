// Weather types — shared data shapes for the weather subsystem.
//
// All numeric values are in "game units" in [0, 1] by default (temperature is
// the exception — it maps through a human-readable °C range when reported).
// This keeps brain observation vectors and renderer colour maps on the same
// scale without extra conversion code.

import type { Season } from './Season';

/** The seven meteorological variables modelled in v1 (spec 2.3). */
export interface WeatherSnapshot {
  /** Temperature in °C for display; generator works in normalised space. */
  temperatureC: number;
  /** Normalised precipitation in [0, 1]. 0 = dry, 1 = extreme. */
  precipitation: number;
  /** Pressure in hPa relative to 1013. Positive = high pressure. */
  pressureAnomalyHpa: number;
  /** Wind speed in m/s. */
  windSpeed: number;
  /** Wind direction in radians (0 = east, pi/2 = north). */
  windDirection: number;
  /** Humidity in [0, 1]. */
  humidity: number;
  /** Cloud cover in [0, 1]. */
  cloudCover: number;
  /** z500 anomaly — large-scale circulation signal in normalised units. */
  z500Anomaly: number;
}

/** Aggregate summary across the whole grid, emitted once per tick. */
export interface RegionalWeather extends WeatherSnapshot {
  /** Season at the tick the snapshot was produced. */
  season: Season;
}

/** Extreme event currently in progress. Emitted on start and end via EventBus. */
export type ExtremeEventKind = 'storm' | 'heatwave' | 'frost' | 'drought';

export interface ActiveExtremeEvent {
  kind: ExtremeEventKind;
  startedAt: number;
  intensity: number;
}

/**
 * A single tile's weather state. Kept lightweight — per-tile grids of primitives
 * back this so we do not allocate an object per tile per tick.
 */
export interface TileWeather {
  temperatureC: number;
  precipitation: number;
  pressureAnomalyHpa: number;
  windU: number; // east component in m/s
  windV: number; // north component in m/s
  humidity: number;
  cloudCover: number;
}

/**
 * Predicted weather for a future tick. Optional fields are populated only
 * when the forecasting brain has the corresponding instrument tier unlocked.
 * `PredictionTracker` scores each available field against reality and
 * combines them into a composite skill score.
 */
export interface WeatherPrediction {
  forTick: number;
  temperatureC: number;
  precipitation: number;
  confidence: number; // [0, 1]
  /** Tier 2+ — wind speed forecast in m/s. */
  windSpeed?: number;
  /** Tier 3+ — pressure anomaly forecast in hPa relative to 1013. */
  pressureAnomalyHpa?: number;
  /** Tier 4+ — humidity forecast in [0, 1]. */
  humidity?: number;
}
