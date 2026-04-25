// WeatherBlob — spatial weather perturbations that move across the grid.
//
// Spatial-weather design (v3.x):
// The procedural AR(1) regional state still drives the large-scale climate
// (seasonal temperature, general humidity, day/night). On top of that we add
// a population of moving WeatherBlobs — semi-Lagrangian advection of discrete
// disturbances. Each blob is a parametric perturbation field with a Gaussian
// falloff. Per-tile weather = baseState + sum of blob influences clamped to
// physical ranges. See docs/DECISIONS.md for the rationale (semi-Lagrangian
// advection vs. grid-based fluid dynamics).
//
// The blob system gives the player a literal moving storm to watch — a
// thunderhead approaching from the west takes 5–10 ticks to cross the map.
// That is what makes the communication tech tree and multi-settlement
// gameplay genuinely valuable: an upstream observer has time to warn a
// downstream community before the front lands.

export type WeatherBlobType =
  | 'storm'
  | 'heatwave'
  | 'cold_front'
  | 'warm_front'
  | 'fog'
  | 'drought_dome'
  | 'rain_band'
  | 'cold_pool';

export interface WeatherBlobVariables {
  /** Delta from base temperature at centre, in °C. */
  temperature: number;
  /** Absolute precipitation contribution at centre, in [0, 1]. Negative
   *  values for blobs that suppress precipitation (drought dome / heatwave). */
  precipitation: number;
  /** Delta from base pressure at centre, in hPa. */
  pressure: number;
  /** Additional wind speed at centre, in m/s. Negative reduces base wind. */
  windSpeed: number;
  /** Delta from base humidity at centre, in [-1, 1] though usually [-0.4, 0.4]. */
  humidity: number;
}

export interface WeatherBlob {
  id: string;
  type: WeatherBlobType;
  /** Centre x position — continuous float, not grid-snapped. */
  x: number;
  /** Centre y position. */
  y: number;
  /** x velocity in tiles per tick. */
  vx: number;
  /** y velocity in tiles per tick. */
  vy: number;
  /** Influence radius in tiles (Gaussian falloff scales by this). */
  radius: number;
  /** Peak intensity at centre, in [0, 1]. */
  intensity: number;
  /** Remaining ticks before forced dissipation. */
  lifetime: number;
  /** Original lifetime — used for the intensity decay schedule. */
  maxLifetime: number;
  variables: WeatherBlobVariables;
}

/** Physical clamps applied to per-tile weather after blob influence sums. */
export const PHYSICAL_LIMITS = {
  temperatureMinC: -30,
  temperatureMaxC: 50,
  precipitationMin: 0,
  precipitationMax: 1,
  pressureMinHpa: -63, // 950 hPa relative to 1013
  pressureMaxHpa: 47,  // 1060 hPa relative to 1013
  windSpeedMin: 0,
  windSpeedMax: 30,
  humidityMin: 0,
  humidityMax: 1,
} as const;

/**
 * Gaussian weight for a single tile relative to a single blob. The blob's
 * influence falls off as exp(-d^2 / (2 σ^2)) with σ = radius * 0.6, so the
 * intensity has dropped to ~0.39 at the radius edge and ~0.04 at 2× radius.
 * Tiles further than 2× radius are treated as outside the blob's influence.
 */
export function blobWeightAt(blob: WeatherBlob, tileX: number, tileY: number): number {
  const dx = tileX - blob.x;
  const dy = tileY - blob.y;
  const distance = Math.hypot(dx, dy);
  const cutoff = blob.radius * 2;
  if (distance > cutoff) return 0;
  const sigma = blob.radius * 0.6;
  const expArg = -(distance * distance) / (2 * sigma * sigma);
  return blob.intensity * Math.exp(expArg);
}

/**
 * Decay an active blob in-place: advance position, age intensity by the
 * remaining-lifetime fraction so blobs visibly weaken. Returns true if the
 * blob is still alive after this tick (lifetime > 0 AND intensity > floor
 * AND centre still on or near the map).
 */
export function tickBlob(blob: WeatherBlob, mapW: number, mapH: number): boolean {
  blob.x += blob.vx;
  blob.y += blob.vy;
  blob.lifetime -= 1;
  if (blob.lifetime <= 0) return false;
  // Intensity follows a smooth ramp-up + decay: peak around the middle of
  // the lifetime, weaker at the start and end. Specifically, scale by the
  // ratio remaining/max but capped at 1 so newly spawned blobs aren't
  // amplified (peak intensity is set at spawn).
  const fraction = blob.lifetime / Math.max(1, blob.maxLifetime);
  blob.intensity = blob.intensity * Math.min(1, fraction + 0.1);
  if (blob.intensity < 0.05) return false;
  // Off-map by more than the radius — the blob has left and won't return.
  if (
    blob.x < -blob.radius ||
    blob.y < -blob.radius ||
    blob.x > mapW + blob.radius ||
    blob.y > mapH + blob.radius
  ) {
    return false;
  }
  return true;
}

/**
 * Apply a blob's contributions to a single tile's weather slots.
 * Mutates the passed `tile` in place. Precipitation is handled by max() so
 * an active rain band wins over the base value; other variables sum.
 */
export function applyBlobToTile(
  blob: WeatherBlob,
  tileX: number,
  tileY: number,
  tile: {
    temperatureC: number;
    precipitation: number;
    pressureAnomalyHpa: number;
    windSpeed: number;
    humidity: number;
  },
): void {
  const w = blobWeightAt(blob, tileX, tileY);
  if (w <= 0) return;
  tile.temperatureC += blob.variables.temperature * w;
  // Precipitation: positive blobs contribute additively (a rain band can
  // stack with a passing front); negative blobs (drought dome / heatwave)
  // subtract. The final value is clamped at the bottom by 0.
  tile.precipitation += blob.variables.precipitation * w;
  tile.pressureAnomalyHpa += blob.variables.pressure * w;
  tile.windSpeed += blob.variables.windSpeed * w;
  tile.humidity += blob.variables.humidity * w;
}

export function clampToPhysicalLimits(tile: {
  temperatureC: number;
  precipitation: number;
  pressureAnomalyHpa: number;
  windSpeed: number;
  humidity: number;
}): void {
  if (tile.temperatureC < PHYSICAL_LIMITS.temperatureMinC) tile.temperatureC = PHYSICAL_LIMITS.temperatureMinC;
  else if (tile.temperatureC > PHYSICAL_LIMITS.temperatureMaxC) tile.temperatureC = PHYSICAL_LIMITS.temperatureMaxC;
  if (tile.precipitation < PHYSICAL_LIMITS.precipitationMin) tile.precipitation = PHYSICAL_LIMITS.precipitationMin;
  else if (tile.precipitation > PHYSICAL_LIMITS.precipitationMax) tile.precipitation = PHYSICAL_LIMITS.precipitationMax;
  if (tile.pressureAnomalyHpa < PHYSICAL_LIMITS.pressureMinHpa) tile.pressureAnomalyHpa = PHYSICAL_LIMITS.pressureMinHpa;
  else if (tile.pressureAnomalyHpa > PHYSICAL_LIMITS.pressureMaxHpa) tile.pressureAnomalyHpa = PHYSICAL_LIMITS.pressureMaxHpa;
  if (tile.windSpeed < PHYSICAL_LIMITS.windSpeedMin) tile.windSpeed = PHYSICAL_LIMITS.windSpeedMin;
  else if (tile.windSpeed > PHYSICAL_LIMITS.windSpeedMax) tile.windSpeed = PHYSICAL_LIMITS.windSpeedMax;
  if (tile.humidity < PHYSICAL_LIMITS.humidityMin) tile.humidity = PHYSICAL_LIMITS.humidityMin;
  else if (tile.humidity > PHYSICAL_LIMITS.humidityMax) tile.humidity = PHYSICAL_LIMITS.humidityMax;
}

/** Tile-space bounding box of a blob. Used to skip tiles outside the cutoff. */
export function blobBounds(blob: WeatherBlob, mapW: number, mapH: number): {
  xMin: number; xMax: number; yMin: number; yMax: number;
} {
  const cutoff = blob.radius * 2;
  return {
    xMin: Math.max(0, Math.floor(blob.x - cutoff)),
    xMax: Math.min(mapW - 1, Math.ceil(blob.x + cutoff)),
    yMin: Math.max(0, Math.floor(blob.y - cutoff)),
    yMax: Math.min(mapH - 1, Math.ceil(blob.y + cutoff)),
  };
}

/** Serialize-ready clone (plain JSON-safe object). */
export function snapshotBlob(blob: WeatherBlob): WeatherBlob {
  return {
    id: blob.id,
    type: blob.type,
    x: blob.x,
    y: blob.y,
    vx: blob.vx,
    vy: blob.vy,
    radius: blob.radius,
    intensity: blob.intensity,
    lifetime: blob.lifetime,
    maxLifetime: blob.maxLifetime,
    variables: { ...blob.variables },
  };
}
