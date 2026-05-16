// ProceduralWeatherProvider — weather from first principles.
//
// Spec references:
// - Section 2.3 (variables, extreme events, z500 analogue)
// - Section 5.6: "weather system — Original, no direct source. Use AR(1) with
//   seasonal forcing for procedural mode."
//
// Design:
// - A single "regional" state vector drives the large-scale climate each tick.
//   It carries z500, a seasonal temperature baseline, a humidity regime, and a
//   pressure anomaly. All advance as AR(1) processes — x_{t+1} = a * x_t +
//   sqrt(1 - a^2) * N(0, sigma) — around their season-dependent means.
// - The per-tile fields are built each step as:
//     tile_field = regional_field + local_anomaly
//   where local_anomaly is a slowly advecting noise pattern. Advection is done
//   by offsetting the sampling coordinates by an integrated wind vector, so
//   features visibly drift across the map from tick to tick — satisfying the
//   "weather moves across the grid" test criterion.
// - Extreme events are detected from the regional state, not hand-scripted:
//     storm    = regional wind speed above p95 AND precipitation above p90
//     heatwave = temperature > p95 for >= 3 consecutive days
//     frost    = temperature < p05 (single day is enough, it is still dramatic)
//     drought  = precipitation < p10 daily mean for >= 10 consecutive days
//   Thresholds are scaled by config.weather.extremeEventRateScale so playtests
//   can turn events up or down.
//
// Calibration targets (rough, from the spec's "realistic frequencies" criterion):
//   - Heatwaves: 1-5% of summer days
//   - Frost: 5-20% of winter days
//   - Storms: ~2% of all days
//   - Drought: 1-2 events per year in procedural mode
// The AR(1) parameters and seasonal amplitudes below aim for that without
// pretending to be authoritative meteorology.

import {
  clamp,
  clamp01,
  combineSeeds,
  fbm2D,
  FloatGrid,
  mulberry32,
  type Rng,
} from '@/utils';

import type { Season } from './Season';
import type {
  ActiveExtremeEvent,
  ExtremeEventKind,
  RegionalWeather,
  TileWeather,
} from './WeatherTypes';
import type {
  WeatherProvider,
  WeatherProviderSnapshot,
} from './WeatherProvider';
import {
  applyBlobToTile,
  blobBounds,
  clampToPhysicalLimits,
  snapshotBlob,
  tickBlob,
  type WeatherBlob,
} from './WeatherBlob';
import {
  BASE_SPAWN_CHANCE_PER_EDGE,
  buildBlob,
  passesSeasonalFilter,
  pickBlobTypeForRegime,
  placeAtEdge,
  regimeToSpawn,
} from './WeatherBlobSpawn';

const WEATHER_SEED_SALT = 0x71ee_ba11;
const LOCAL_NOISE_SALT = 0x9017_10c0;

/**
 * AR(1) persistence — higher = more autocorrelation day to day. Playtest
 * feedback: the old values (0.85–0.90) produced weather that drifted too
 * smoothly. Lowered so day-to-day swings feel less sluggish while the
 * lag-1 correlation test still clears 0.5.
 */
const AR_PERSISTENCE = {
  z500: 0.84,
  temperature: 0.72,
  humidity: 0.68,
  pressure: 0.80,
} as const;

/**
 * Innovation stddev in normalised units. Larger → more dramatic daily
 * variation. Playtest asked for bigger pressure swings so the barometer
 * gives agents a meaningful signal.
 */
const AR_INNOVATION_SIGMA = {
  z500: 0.20,
  temperature: 0.18,
  humidity: 0.14,
  pressure: 0.35,
} as const;

/** Map season to (mean temperature °C, temperature amplitude, wetness bias).
 *  Summer warmer, winter colder after the playtest-feedback wider swing pass. */
const SEASON_CLIMATE: Record<
  Season,
  { meanTempC: number; wetnessBias: number; windBaseMs: number }
> = {
  spring: { meanTempC: 11, wetnessBias: 0.12, windBaseMs: 3.5 },
  summer: { meanTempC: 23, wetnessBias: -0.12, windBaseMs: 2.5 },
  autumn: { meanTempC: 10, wetnessBias: 0.10, windBaseMs: 4.0 },
  winter: { meanTempC: 0,  wetnessBias: -0.02, windBaseMs: 4.8 },
};

/** Daily climatological amplitude — winter vs summer temperature spread. */
const SEASONAL_TEMP_AMPLITUDE_C = 13;

/** Thresholds above which extreme events trigger. Loosened slightly so the
 *  valley sees 2–3 events per in-game year per spec feedback. */
const EXTREME_THRESHOLDS = {
  stormWindMs: 8.5,
  stormPrecip: 0.55,
  heatwaveTempC: 26,
  heatwaveMinConsecutiveDays: 2,
  frostTempC: 0.5,
  droughtPrecip: 0.10,
  droughtMinConsecutiveDays: 10,
} as const;

interface RegionalState {
  z500Anomaly: number;
  tempAnomalyC: number;
  humidity: number;
  pressureAnomalyHpa: number;
  windBaseMs: number;
  windDirectionRad: number;
}

interface ExtremeCounters {
  heatwaveStreak: number;
  droughtStreak: number;
  stormActive: boolean;
  stormTicksRemaining: number;
  frostActive: boolean;
  heatwaveActive: boolean;
  droughtActive: boolean;
}

/**
 * z500 steering regime. Determines the prevailing direction blobs are
 * advected across the map. Switches every 30–60 ticks (synoptic-scale
 * flow evolution). 'blocked' regimes near-stall the blobs so a low or
 * high pressure feature can sit over the same area for many ticks.
 */
export type Z500Regime =
  | 'westerly'
  | 'southwesterly'
  | 'northwesterly'
  | 'blocked';

interface SteeringState {
  regime: Z500Regime;
  ticksUntilSwitch: number;
}

interface Snapshot {
  tick: number;
  regional: RegionalState;
  counters: ExtremeCounters;
  active: ActiveExtremeEvent[];
  rngState: number;
  blobs?: WeatherBlob[];
  steering?: SteeringState;
  blobIdCounter?: number;
}

export interface ProceduralWeatherInit {
  width: number;
  height: number;
  seed: number;
  /** Multiplier on extreme event rates; 1 = calibrated default. */
  extremeEventRateScale: number;
  /** How many ticks make up a game day. Needed to convert day-scale streaks. */
  ticksPerDay: number;
  /** Rework v1 — optional scheduled regime shifts. Cumulative + permanent. */
  regimeShifts?: readonly RegimeShiftSpec[];
}

/**
 * Rework v1 — climate regime shift specification. Provider-local mirror of
 * the GameConfig `RegimeShift` (kept here so the provider stays decoupled
 * from `@/config`). Engine constructs from config and passes through.
 */
export interface RegimeShiftSpec {
  atTick: number;
  label: string;
  description: string;
  tempBiasC?: number;
  precipScale?: number;
  windAddMs?: number;
  /**
   * Rework v2 — when > 0, additive biases (tempBiasC, windAddMs) ramp
   * linearly from 0 to their target over this many ticks starting at
   * `atTick`. Multiplicative bias (precipScale) applies at ramp completion.
   * Undefined or 0 = step-change at `atTick` (original behaviour).
   */
  rampOverTicks?: number;
}

export class ProceduralWeatherProvider implements WeatherProvider {
  readonly width: number;
  readonly height: number;

  private readonly rng: Rng;
  private readonly localNoiseSeed: number;
  private readonly ticksPerDay: number;
  private readonly extremeEventRateScale: number;

  private readonly temperature: FloatGrid;
  private readonly precipitation: FloatGrid;
  private readonly pressure: FloatGrid;
  private readonly windU: FloatGrid;
  private readonly windV: FloatGrid;
  private readonly humidity: FloatGrid;
  private readonly cloudCover: FloatGrid;
  private readonly soilMoisture: FloatGrid;

  private regionalState: RegionalState;
  private counters: ExtremeCounters;
  private active: ActiveExtremeEvent[] = [];
  private pendingTransitions: {
    kind: ExtremeEventKind;
    phase: 'start' | 'end';
    intensity: number;
  }[] = [];

  /**
   * Rework v1 — scheduled regime shifts. The provider tracks which indices
   * have fired and accumulates per-shift biases into the running totals.
   */
  private readonly regimeShifts: readonly RegimeShiftSpec[];
  private appliedShiftIndices: Set<number> = new Set();
  /** Rework v2 — for ramping shifts, the fraction of the ramp already applied. */
  private rampedFraction: Map<number, number> = new Map();
  private regimeTempBiasC = 0;
  private regimePrecipScale = 1;
  private regimeWindAddMs = 0;
  private pendingRegimeShifts: RegimeShiftSpec[] = [];

  private currentTick = 0;
  private currentSeason: Season = 'spring';
  protected currentYearFraction = 0;

  /** Integrated advection offset in tile units; grows monotonically as wind blows. */
  private advectX = 0;
  private advectY = 0;

  /** Active spatial weather blobs — moving perturbations on top of base state. */
  private blobs: WeatherBlob[] = [];
  /** z500 steering — picks where blobs spawn and which way they move. */
  private steering: SteeringState = { regime: 'westerly', ticksUntilSwitch: 30 };
  /** Monotonic counter for blob ids. Combined with the seed makes ids unique. */
  private blobIdCounter = 0;

  constructor(init: ProceduralWeatherInit) {
    this.width = init.width;
    this.height = init.height;
    this.ticksPerDay = Math.max(1, init.ticksPerDay);
    this.extremeEventRateScale = Math.max(0, init.extremeEventRateScale);
    this.regimeShifts = init.regimeShifts ?? [];

    const rngSeed = combineSeeds(init.seed, WEATHER_SEED_SALT);
    this.rng = mulberry32(rngSeed);
    this.localNoiseSeed = combineSeeds(init.seed, LOCAL_NOISE_SALT);

    this.regionalState = {
      z500Anomaly: 0,
      tempAnomalyC: 0,
      humidity: 0.5,
      pressureAnomalyHpa: 0,
      windBaseMs: SEASON_CLIMATE.spring.windBaseMs,
      windDirectionRad: this.rng.nextFloat(-Math.PI, Math.PI),
    };

    this.temperature = new FloatGrid(init.width, init.height);
    this.precipitation = new FloatGrid(init.width, init.height);
    this.pressure = new FloatGrid(init.width, init.height);
    this.windU = new FloatGrid(init.width, init.height);
    this.windV = new FloatGrid(init.width, init.height);
    this.humidity = new FloatGrid(init.width, init.height);
    this.cloudCover = new FloatGrid(init.width, init.height);
    this.soilMoisture = new FloatGrid(init.width, init.height);
    // Seed with a moderately moist soil so new worlds don't begin in drought.
    for (let y = 0; y < init.height; y++) {
      for (let x = 0; x < init.width; x++) this.soilMoisture.set(x, y, 0.5);
    }

    this.counters = {
      heatwaveStreak: 0,
      droughtStreak: 0,
      stormActive: false,
      stormTicksRemaining: 0,
      frostActive: false,
      heatwaveActive: false,
      droughtActive: false,
    };
  }

  step(tick: number, season: Season, yearFraction: number): void {
    this.currentTick = tick;
    this.currentSeason = season;
    this.currentYearFraction = yearFraction;
    this.pendingTransitions = [];
    this.pendingRegimeShifts = [];

    // Apply any regime shifts whose schedule has come up. Cumulative — each
    // shift's biases stack onto the running totals; once applied, never undone.
    // Step-change shifts apply once at atTick. Ramped shifts apply additive
    // biases (tempBiasC, windAddMs) in equal slices each tick over the ramp;
    // multiplicative precipScale applies once at ramp completion.
    for (let i = 0; i < this.regimeShifts.length; i++) {
      if (this.appliedShiftIndices.has(i)) continue;
      const shift = this.regimeShifts[i]!;
      if (tick < shift.atTick) continue;

      const ramp = shift.rampOverTicks ?? 0;
      if (ramp <= 0) {
        if (shift.tempBiasC !== undefined) this.regimeTempBiasC += shift.tempBiasC;
        if (shift.precipScale !== undefined) this.regimePrecipScale *= shift.precipScale;
        if (shift.windAddMs !== undefined) this.regimeWindAddMs += shift.windAddMs;
        this.appliedShiftIndices.add(i);
        this.pendingRegimeShifts.push(shift);
      } else {
        const elapsed = tick - shift.atTick;
        const targetFraction = Math.min(1, elapsed / ramp);
        const appliedFraction = this.rampedFraction.get(i) ?? 0;
        if (appliedFraction === 0) {
          // First tick the ramp is touching — surface it for chronicle.
          this.pendingRegimeShifts.push(shift);
        }
        const deltaFraction = targetFraction - appliedFraction;
        if (deltaFraction > 0) {
          if (shift.tempBiasC !== undefined) this.regimeTempBiasC += shift.tempBiasC * deltaFraction;
          if (shift.windAddMs !== undefined) this.regimeWindAddMs += shift.windAddMs * deltaFraction;
          this.rampedFraction.set(i, targetFraction);
        }
        if (targetFraction >= 1) {
          if (shift.precipScale !== undefined) this.regimePrecipScale *= shift.precipScale;
          this.appliedShiftIndices.add(i);
        }
      }
    }

    this.advanceRegionalState(season, yearFraction);
    this.populatePerTileFields();
    // Blob system: advect existing blobs, spawn new ones, then sum their
    // influence on top of the base per-tile field. The result is what
    // agents and instruments observe at their tiles.
    this.advanceBlobs();
    this.applyBlobsToTileFields();
    this.updateSoilMoisture();
    this.updateExtremeEvents();
  }

  /**
   * Soil moisture follows a simple bucket model: gains from precipitation,
   * losses to evaporation scaled by temperature. Saturates at [0, 1].
   */
  private updateSoilMoisture(): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const current = this.soilMoisture.get(x, y);
        const precip = this.precipitation.get(x, y);
        const temp = this.temperature.get(x, y);
        // Evaporation rate — more evaporation on hot dry days, negligible in cold.
        const evap = Math.max(0, (temp - 2) * 0.0005) * (1 + (1 - this.humidity.get(x, y)) * 0.5);
        const next = Math.max(0, Math.min(1, current + precip * 0.08 - evap));
        this.soilMoisture.set(x, y, next);
      }
    }
  }

  get temperatureView() {
    return this.temperature;
  }
  get precipitationView() {
    return this.precipitation;
  }
  get pressureView() {
    return this.pressure;
  }
  get windUView() {
    return this.windU;
  }
  get windVView() {
    return this.windV;
  }
  get humidityView() {
    return this.humidity;
  }
  get cloudCoverView() {
    return this.cloudCover;
  }
  get soilMoistureView() {
    return this.soilMoisture;
  }

  tileAt(x: number, y: number): TileWeather {
    return {
      temperatureC: this.temperature.get(x, y),
      precipitation: this.precipitation.get(x, y),
      pressureAnomalyHpa: this.pressure.get(x, y),
      windU: this.windU.get(x, y),
      windV: this.windV.get(x, y),
      humidity: this.humidity.get(x, y),
      cloudCover: this.cloudCover.get(x, y),
    };
  }

  regional(): RegionalWeather {
    // Whole-grid mean for display and EventBus emissions.
    const meanTempC = this.temperature.mean();
    const meanPrecip = this.precipitation.mean();
    const meanPressure = this.pressure.mean();
    const meanWindU = this.windU.mean();
    const meanWindV = this.windV.mean();
    const meanHumidity = this.humidity.mean();
    const meanCloud = this.cloudCover.mean();
    return {
      temperatureC: meanTempC,
      precipitation: meanPrecip,
      pressureAnomalyHpa: meanPressure,
      windSpeed: Math.hypot(meanWindU, meanWindV),
      windDirection: Math.atan2(meanWindV, meanWindU),
      humidity: meanHumidity,
      cloudCover: meanCloud,
      z500Anomaly: this.regionalState.z500Anomaly,
      season: this.currentSeason,
    };
  }

  activeExtremeEvents(): readonly ActiveExtremeEvent[] {
    return this.active;
  }

  drainExtremeEventTransitions(): readonly {
    kind: ExtremeEventKind;
    phase: 'start' | 'end';
    intensity: number;
  }[] {
    const drained = this.pendingTransitions;
    this.pendingTransitions = [];
    return drained;
  }

  /**
   * Rework v1 — regime shifts that fired in the most recent step. The engine
   * drains and emits `regime_shift` events. Cleared on read like the extreme
   * transitions above. Returns the shift specs verbatim.
   */
  drainRegimeShiftTransitions(): readonly RegimeShiftSpec[] {
    const drained = this.pendingRegimeShifts;
    this.pendingRegimeShifts = [];
    return drained;
  }

  toSnapshot(): WeatherProviderSnapshot {
    const snap: Snapshot = {
      tick: this.currentTick,
      regional: { ...this.regionalState },
      counters: { ...this.counters },
      active: this.active.map((e) => ({ ...e })),
      rngState: this.rng.next() * 0x1_0000_0000, // best-effort capture
      blobs: this.blobs.map(snapshotBlob),
      steering: { ...this.steering },
      blobIdCounter: this.blobIdCounter,
    };
    return { kind: 'procedural', data: snap };
  }

  restoreFromSnapshot(snapshot: WeatherProviderSnapshot): void {
    if (snapshot.kind !== 'procedural') {
      throw new Error(`Cannot restore ${snapshot.kind} snapshot into ProceduralWeatherProvider`);
    }
    const snap = snapshot.data as Snapshot;
    this.currentTick = snap.tick;
    this.regionalState = { ...snap.regional };
    this.counters = { ...snap.counters };
    this.active = snap.active.map((e) => ({ ...e }));
    // Spatial blob state — older saves predate this and won't have these
    // fields, so default them. New saves restore the full blob population.
    this.blobs = snap.blobs ? snap.blobs.map(snapshotBlob) : [];
    this.steering = snap.steering
      ? { ...snap.steering }
      : { regime: 'westerly', ticksUntilSwitch: 30 };
    this.blobIdCounter = snap.blobIdCounter ?? 0;
  }

  // ------------------------------------------------------------------
  // Internals

  private advanceRegionalState(season: Season, yearFraction: number): void {
    const climate = SEASON_CLIMATE[season];

    // AR(1) on z500: regime driver — large slow swings.
    this.regionalState.z500Anomaly = ar1Update(
      this.regionalState.z500Anomaly,
      0,
      AR_PERSISTENCE.z500,
      AR_INNOVATION_SIGMA.z500,
      this.rng,
    );

    // Temperature anomaly driven by z500 with AR(1) on top. High z500
    // anomalies loosely correlate with warm advection and settled weather.
    const z500TempPush = this.regionalState.z500Anomaly * 2.5; // °C per unit z500
    this.regionalState.tempAnomalyC = ar1Update(
      this.regionalState.tempAnomalyC,
      z500TempPush,
      AR_PERSISTENCE.temperature,
      AR_INNOVATION_SIGMA.temperature * SEASONAL_TEMP_AMPLITUDE_C * 0.5,
      this.rng,
    );

    // Humidity: season-biased AR(1), bounded to [0, 1].
    const humidityTarget = clamp01(0.55 + climate.wetnessBias);
    this.regionalState.humidity = clamp01(
      ar1Update(
        this.regionalState.humidity,
        humidityTarget,
        AR_PERSISTENCE.humidity,
        AR_INNOVATION_SIGMA.humidity,
        this.rng,
      ),
    );

    // Pressure: inversely related to z500 on the synoptic scale in the
    // northern mid-latitudes — low pressure systems have low geopotential.
    // The hPa multiplier was bumped from 8→12 and the sigma multiplier
    // from 6→10 to give the barometer a signal with stddev > 5 hPa —
    // playtest said smaller swings weren't predictively useful.
    const pressureTarget = -this.regionalState.z500Anomaly * 12;
    this.regionalState.pressureAnomalyHpa = ar1Update(
      this.regionalState.pressureAnomalyHpa,
      pressureTarget,
      AR_PERSISTENCE.pressure,
      AR_INNOVATION_SIGMA.pressure * 10,
      this.rng,
    );

    // Wind base: season base + z500 gradient proxy + noise.
    this.regionalState.windBaseMs = clamp(
      climate.windBaseMs + Math.abs(this.regionalState.z500Anomaly) * 2 + this.rng.nextGaussian() * 0.5,
      0.2,
      18,
    );
    // Slow rotation of wind direction driven by a random walk.
    this.regionalState.windDirectionRad = wrapAngle(
      this.regionalState.windDirectionRad + this.rng.nextGaussian() * 0.05 +
        // Tie direction loosely to year fraction so there is a prevailing shift
        // between seasons that feels like circulation changes.
        Math.sin(yearFraction * Math.PI * 2) * 0.005,
    );

    // Advection offset integrates per-tick wind in tile units. 1 m/s ≈ 0.02
    // tiles per tick at default ticksPerDay=12 — feeling: a noticeable drift.
    const advectionScalePerTick = 0.02;
    this.advectX += Math.cos(this.regionalState.windDirectionRad) *
      this.regionalState.windBaseMs * advectionScalePerTick;
    this.advectY += Math.sin(this.regionalState.windDirectionRad) *
      this.regionalState.windBaseMs * advectionScalePerTick;
  }

  private populatePerTileFields(): void {
    const climate = SEASON_CLIMATE[this.currentSeason];
    // Regime shifts apply additive temperature bias on top of the seasonal
    // climate baseline — a step-change in the mean. The AR(1) anomaly tracks
    // to this new baseline naturally over a few ticks.
    const regionalTemp = climate.meanTempC +
      seasonalTempCurve(this.currentSeason) +
      this.regionalState.tempAnomalyC +
      this.regimeTempBiasC;
    const regionalPressure = this.regionalState.pressureAnomalyHpa;
    const regionalHumidity = this.regionalState.humidity;

    // Precipitation probability from regional humidity and negative pressure.
    // High humidity + low pressure = rain likelihood rises. Negative z500
    // anomalies (troughs) add extra rain drive — a coarse synoptic coupling.
    const z500RainBoost =
      this.regionalState.z500Anomaly < 0
        ? Math.abs(this.regionalState.z500Anomaly) * 0.3
        : 0;
    // Shift the drive down by a substantial bias so low-humidity / high-
    // pressure days clamp to 0 — this is the "dry regime" filter after
    // playtest feedback asked for real dry spells.
    const DRY_BIAS = 0.32;
    // Regime shifts apply a multiplier on the rain drive — values < 1 push
    // the system toward a drier regime; > 1 toward wetter.
    const regionalRainDrive = clamp01(
      (regionalHumidity * 0.8 - regionalPressure / 28 + z500RainBoost - DRY_BIAS) *
        this.regimePrecipScale,
    );
    // Linear ramp-in so the transition from "no rain" to "rain possible"
    // isn't a sharp cliff.
    const DRY_REGIME_CEIL = 0.15;
    const rainLikelihood =
      regionalRainDrive <= 0
        ? 0
        : regionalRainDrive < DRY_REGIME_CEIL
        ? regionalRainDrive / DRY_REGIME_CEIL
        : 1;

    // Wind base = AR(1) baseline + regime shift addition (e.g. "storm-surge").
    const effectiveWindBase = Math.max(0, this.regionalState.windBaseMs + this.regimeWindAddMs);
    const windU = Math.cos(this.regionalState.windDirectionRad) * effectiveWindBase;
    const windV = Math.sin(this.regionalState.windDirectionRad) * effectiveWindBase;

    // Sample local noise per tile with the accumulated advection offset so
    // features drift with the wind rather than teleporting each tick.
    const noiseScale = 1 / 12;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const sx = x + this.advectX;
        const sy = y + this.advectY;
        const localTemp = (fbm2D(this.localNoiseSeed, sx * noiseScale, sy * noiseScale, {
          octaves: 3,
          persistence: 0.5,
          lacunarity: 2,
          frequency: 1,
        }) - 0.5) * 6;
        const localRain = fbm2D(
          this.localNoiseSeed ^ 0xa1,
          sx * noiseScale * 2,
          sy * noiseScale * 2,
          { octaves: 3, persistence: 0.5, lacunarity: 2, frequency: 1 },
        );
        const localHumid = fbm2D(
          this.localNoiseSeed ^ 0xb2,
          sx * noiseScale,
          sy * noiseScale,
          { octaves: 2, persistence: 0.5, lacunarity: 2, frequency: 1 },
        );

        const temperature = regionalTemp + localTemp;
        // Apply the regime filter so entire dry days produce 0 precip on
        // every tile. Gate the per-tile draw by rainLikelihood so partial
        // regimes still look patchy (some tiles rain, others dry).
        const rawPrecip = clamp01(regionalRainDrive * 1.3 + (localRain - 0.55) * 0.9);
        // Bi-modal concentration: push light values toward 0, preserve heavy
        // downpours, so intensity varies meaningfully instead of sitting
        // near a constant.
        const shapedPrecip = Math.pow(rawPrecip, 1.25);
        const precip = clamp01(shapedPrecip * rainLikelihood);
        const humidity = clamp01(regionalHumidity * 0.6 + localHumid * 0.5);

        const pressure = regionalPressure + (localRain - 0.5) * 2;

        // Wind: add a swirly perturbation so gusts do not look uniform.
        const swirl = (fbm2D(this.localNoiseSeed ^ 0xcc, sx * noiseScale, sy * noiseScale, {
          octaves: 2,
          persistence: 0.5,
          lacunarity: 2,
          frequency: 1,
        }) - 0.5) * 2;
        const uTile = windU + Math.cos(this.regionalState.windDirectionRad + Math.PI / 2) * swirl;
        const vTile = windV + Math.sin(this.regionalState.windDirectionRad + Math.PI / 2) * swirl;

        const cloud = clamp01(humidity * 0.8 + precip * 0.6 + (localRain - 0.5) * 0.3);

        this.temperature.set(x, y, temperature);
        this.precipitation.set(x, y, precip);
        this.pressure.set(x, y, pressure);
        this.windU.set(x, y, uTile);
        this.windV.set(x, y, vTile);
        this.humidity.set(x, y, humidity);
        this.cloudCover.set(x, y, cloud);
      }
    }
  }

  private updateExtremeEvents(): void {
    if (this.extremeEventRateScale === 0) {
      this.counters = {
        heatwaveStreak: 0,
        droughtStreak: 0,
        stormActive: false,
        stormTicksRemaining: 0,
        frostActive: false,
        heatwaveActive: false,
        droughtActive: false,
      };
      this.active = [];
      return;
    }

    const regional = this.regional();
    const scale = this.extremeEventRateScale;
    const ticksPerDay = this.ticksPerDay;

    // ---- STORM: regional wind and precipitation cross thresholds ----
    const stormTrigger =
      regional.windSpeed > EXTREME_THRESHOLDS.stormWindMs / Math.max(scale, 0.0001) &&
      regional.precipitation > EXTREME_THRESHOLDS.stormPrecip / Math.max(scale, 0.0001);
    if (stormTrigger && !this.counters.stormActive) {
      const intensity = clamp01((regional.windSpeed / 20) * 0.6 + regional.precipitation * 0.4);
      this.startEvent('storm', intensity);
      this.counters.stormActive = true;
      this.counters.stormTicksRemaining = ticksPerDay * 1; // storms last ~1 day
    }
    if (this.counters.stormActive) {
      this.counters.stormTicksRemaining--;
      if (this.counters.stormTicksRemaining <= 0 || !stormTrigger) {
        this.endEvent('storm');
        this.counters.stormActive = false;
      }
    }

    // ---- HEATWAVE: sustained high temperature for N days ----
    if (regional.temperatureC > EXTREME_THRESHOLDS.heatwaveTempC) {
      this.counters.heatwaveStreak += 1;
    } else {
      this.counters.heatwaveStreak = 0;
    }
    const heatwaveShouldBeActive =
      this.counters.heatwaveStreak >=
      EXTREME_THRESHOLDS.heatwaveMinConsecutiveDays * ticksPerDay / scale;
    if (heatwaveShouldBeActive && !this.counters.heatwaveActive) {
      this.startEvent(
        'heatwave',
        clamp01((regional.temperatureC - EXTREME_THRESHOLDS.heatwaveTempC) / 10),
      );
      this.counters.heatwaveActive = true;
    } else if (!heatwaveShouldBeActive && this.counters.heatwaveActive &&
      regional.temperatureC < EXTREME_THRESHOLDS.heatwaveTempC - 2) {
      this.endEvent('heatwave');
      this.counters.heatwaveActive = false;
    }

    // ---- FROST: temperature dives below threshold ----
    const frostTrigger = regional.temperatureC < EXTREME_THRESHOLDS.frostTempC * (1 / scale);
    if (frostTrigger && !this.counters.frostActive) {
      this.startEvent('frost', clamp01((EXTREME_THRESHOLDS.frostTempC - regional.temperatureC) / 5));
      this.counters.frostActive = true;
    } else if (!frostTrigger && this.counters.frostActive) {
      this.endEvent('frost');
      this.counters.frostActive = false;
    }

    // ---- DROUGHT: sustained low precipitation for N days ----
    if (regional.precipitation < EXTREME_THRESHOLDS.droughtPrecip) {
      this.counters.droughtStreak += 1;
    } else {
      this.counters.droughtStreak = 0;
    }
    const droughtShouldBeActive =
      this.counters.droughtStreak >=
      EXTREME_THRESHOLDS.droughtMinConsecutiveDays * ticksPerDay / scale;
    if (droughtShouldBeActive && !this.counters.droughtActive) {
      this.startEvent('drought', clamp01(this.counters.droughtStreak / (ticksPerDay * 30)));
      this.counters.droughtActive = true;
    } else if (!droughtShouldBeActive && this.counters.droughtActive) {
      this.endEvent('drought');
      this.counters.droughtActive = false;
    }
  }

  private startEvent(kind: ExtremeEventKind, intensity: number): void {
    this.active.push({ kind, startedAt: this.currentTick, intensity });
    this.pendingTransitions.push({ kind, phase: 'start', intensity });
  }

  private endEvent(kind: ExtremeEventKind): void {
    const idx = this.active.findIndex((e) => e.kind === kind);
    const intensity = idx >= 0 ? this.active[idx]!.intensity : 0;
    if (idx >= 0) this.active.splice(idx, 1);
    this.pendingTransitions.push({ kind, phase: 'end', intensity });
  }

  // ------------------------------------------------------------------
  // Blob system

  /** Read-only snapshot of the active blob list — used by renderer + tests. */
  activeBlobs(): readonly WeatherBlob[] {
    return this.blobs;
  }

  /** Current steering regime — used by the renderer + UI for the wind overlay. */
  steeringRegime(): Z500Regime {
    return this.steering.regime;
  }

  private advanceBlobs(): void {
    // Move and decay existing blobs; drop any that have left the map or
    // weakened below the perception floor.
    const survivors: WeatherBlob[] = [];
    for (const blob of this.blobs) {
      if (tickBlob(blob, this.width, this.height)) survivors.push(blob);
    }
    this.blobs = survivors;

    // Steering regime evolution: decrement the timer and switch when zero.
    this.steering.ticksUntilSwitch -= 1;
    if (this.steering.ticksUntilSwitch <= 0) {
      this.steering.regime = this.pickNextRegime();
      this.steering.ticksUntilSwitch = 30 + Math.floor(this.rng.nextFloat(0, 30));
    }

    // Spawning is delegated to a separate method so commit 2 can plug in
    // the full spawn distribution without changing the per-tick advection.
    this.spawnBlobs();
  }

  /**
   * Sum every blob's contribution onto the per-tile fields in place. Each
   * blob only touches tiles inside its 2× radius bounding box, so worst-case
   * cost is ~O(N_blobs × radius²) — at radius 30 with 10 active blobs, ~36k
   * tile updates per tick on the largest map. Trivial.
   */
  private applyBlobsToTileFields(): void {
    if (this.blobs.length === 0) return;
    // Per-tile working buffer reused across blobs so we don't allocate.
    const tile = {
      temperatureC: 0,
      precipitation: 0,
      pressureAnomalyHpa: 0,
      windSpeed: 0,
      humidity: 0,
    };
    for (const blob of this.blobs) {
      const bb = blobBounds(blob, this.width, this.height);
      for (let y = bb.yMin; y <= bb.yMax; y++) {
        for (let x = bb.xMin; x <= bb.xMax; x++) {
          // Read base values, derive scalar wind speed.
          const baseU = this.windU.get(x, y);
          const baseV = this.windV.get(x, y);
          const baseSpeed = Math.hypot(baseU, baseV);
          tile.temperatureC = this.temperature.get(x, y);
          tile.precipitation = this.precipitation.get(x, y);
          tile.pressureAnomalyHpa = this.pressure.get(x, y);
          tile.windSpeed = baseSpeed;
          tile.humidity = this.humidity.get(x, y);

          applyBlobToTile(blob, x, y, tile);
          clampToPhysicalLimits(tile);

          this.temperature.set(x, y, tile.temperatureC);
          this.precipitation.set(x, y, tile.precipitation);
          this.pressure.set(x, y, tile.pressureAnomalyHpa);
          this.humidity.set(x, y, tile.humidity);
          // Wind: rebuild u/v from new scalar speed, preserving direction.
          if (baseSpeed > 1e-4) {
            const k = tile.windSpeed / baseSpeed;
            this.windU.set(x, y, baseU * k);
            this.windV.set(x, y, baseV * k);
          } else {
            // Calm base — push wind in the blob's direction of motion if any.
            const blobSpeed = Math.hypot(blob.vx, blob.vy);
            if (blobSpeed > 1e-4) {
              const k = tile.windSpeed / blobSpeed;
              this.windU.set(x, y, blob.vx * k);
              this.windV.set(x, y, blob.vy * k);
            }
          }
          // Cloud cover bumps with humidity + precip — rebuild post-blob.
          const cloud = clamp01(tile.humidity * 0.8 + tile.precipitation * 0.6);
          this.cloudCover.set(x, y, cloud);
        }
      }
    }
  }

  private pickNextRegime(): Z500Regime {
    // Westerlies dominate, but blocking patterns are deliberately common —
    // real synoptic climatology has blocked regimes 25-35% of the time in
    // many mid-latitude summers, and blocked is what produces sustained dry
    // spells. Blocked likelihood is amplified by positive z500 anomaly.
    const z = this.regionalState.z500Anomaly;
    const rand = this.rng.nextFloat(0, 1);
    if (z > 0.3 && rand < 0.5) return 'blocked';
    if (rand < 0.50) return 'westerly';
    if (rand < 0.70) return 'southwesterly';
    if (rand < 0.85) return 'northwesterly';
    return 'blocked';
  }

  /**
   * Roll for new blob spawns each tick. Targets ~1–2 new blobs per 30 ticks
   * across the active edges so the active population averages 5–15 blobs at
   * steady state given typical lifetimes.
   *
   * Cap at 20 simultaneous blobs to keep the per-tick cost bounded.
   */
  protected spawnBlobs(): void {
    if (this.blobs.length >= 20) return;
    // Most regimes spawn from one edge; westerly is the "main" stream.
    // Fire one roll per active edge — westerly has 1 edge, blocked has 1
    // (centre), SW/NW have 1 (corner). The base chance keeps the average
    // spawn rate near the spec target (~1 per 30 ticks).
    if (this.rng.nextFloat(0, 1) >= BASE_SPAWN_CHANCE_PER_EDGE) return;

    const isNight =
      (this.currentTick % this.ticksPerDay) >= this.ticksPerDay / 2;

    let attempts = 0;
    let type = pickBlobTypeForRegime(this.steering.regime, this.rng);
    while (
      !passesSeasonalFilter(type, this.currentSeason, isNight) &&
      attempts < 4
    ) {
      type = pickBlobTypeForRegime(this.steering.regime, this.rng);
      attempts++;
    }
    if (!passesSeasonalFilter(type, this.currentSeason, isNight)) return;

    const spawn = regimeToSpawn(this.steering.regime, this.rng);
    // Build a temporary blob with placeholder position to know the radius,
    // then position it relative to the edge using that radius.
    const tempBlob = buildBlob(
      type,
      this.nextBlobId(`${this.currentSeason[0]}${this.steering.regime[0]}`),
      { x: 0, y: 0 },
      { vx: spawn.vx, vy: spawn.vy },
      this.rng,
    );
    const position = placeAtEdge(spawn.edge, tempBlob.radius, this.width, this.height, this.rng);
    tempBlob.x = position.x;
    tempBlob.y = position.y;
    this.addBlob(tempBlob);
  }

  /** Allocate a unique id for a freshly spawned blob. */
  protected nextBlobId(prefix: string): string {
    this.blobIdCounter += 1;
    return `${prefix}-${this.blobIdCounter}`;
  }

  /** Push a blob into the active set. Used by spawn helpers and tests. */
  protected addBlob(blob: WeatherBlob): void {
    this.blobs.push(blob);
  }
}

// ---- Helpers ----

function ar1Update(
  current: number,
  mean: number,
  persistence: number,
  innovationSigma: number,
  rng: Rng,
): number {
  // x_{t+1} = mean + a * (x_t - mean) + sigma * N(0, 1)
  return mean + persistence * (current - mean) + innovationSigma * rng.nextGaussian();
}

function wrapAngle(a: number): number {
  const twoPi = Math.PI * 2;
  return ((a + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
}

/**
 * Smooth seasonal temperature shape: spring and autumn near zero, summer
 * positive, winter negative. Uses seasonal tags directly so the step function
 * does not need to know the calendar.
 */
function seasonalTempCurve(season: Season): number {
  switch (season) {
    case 'spring':
      return -1;
    case 'summer':
      return 3;
    case 'autumn':
      return -1;
    case 'winter':
      return -4;
  }
}
