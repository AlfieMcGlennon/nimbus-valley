// WeatherProvider — the interface that every weather source implements.
//
// v1A ships with ProceduralWeatherProvider. v2C will add an ERA5-backed
// provider that reads real atmospheric data. Both must be swappable without
// touching SimulationEngine, World, or any consumer downstream.
//
// Contract:
// - step(tick) advances internal state and populates the per-tile fields.
// - After a step, consumers read from the read-only grid views.
// - tileAt(x, y) is a convenience for consumers that need a single tile.
// - regional() is the whole-grid aggregate used for panels and the EventBus.
// - activeExtremeEvents() returns events currently in progress (start/end
//   transitions are announced separately via the EventBus).
// - toSnapshot / restoreFromSnapshot support save/load (spec v1 requirement
//   and a Phase 2B replay requirement).

import type { ReadonlyGrid } from '@/utils';

import type { Season } from './Season';
import type { WeatherBlob } from './WeatherBlob';
import type {
  ActiveExtremeEvent,
  ExtremeEventKind,
  RegionalWeather,
  TileWeather,
  WeatherSnapshot,
} from './WeatherTypes';

export interface WeatherProviderSnapshot {
  kind: string;
  data: unknown;
}

export interface WeatherProvider {
  readonly width: number;
  readonly height: number;

  /** Advance the weather state by one tick. */
  step(tick: number, season: Season, yearFraction: number): void;

  /** Per-tile read-only fields, updated after step(). */
  readonly temperatureView: ReadonlyGrid<number>;
  readonly precipitationView: ReadonlyGrid<number>;
  readonly pressureView: ReadonlyGrid<number>;
  readonly windUView: ReadonlyGrid<number>;
  readonly windVView: ReadonlyGrid<number>;
  readonly humidityView: ReadonlyGrid<number>;
  readonly cloudCoverView: ReadonlyGrid<number>;
  /**
   * Derived soil moisture in [0, 1]. Accumulates precipitation; loses to
   * evaporation driven by temperature. Needed for drought mechanics and a
   * visible dry-soil tile variant in the renderer.
   */
  readonly soilMoistureView: ReadonlyGrid<number>;

  /** Single-tile convenience accessor. */
  tileAt(x: number, y: number): TileWeather;

  /** Whole-grid aggregate for UI panels and EventBus emissions. */
  regional(): RegionalWeather;

  /** All extreme events currently active. */
  activeExtremeEvents(): readonly ActiveExtremeEvent[];

  /**
   * Events that started or ended in the most recent step(). The engine reads
   * these once per tick and drains them to the EventBus. This keeps the
   * provider free of bus coupling.
   */
  drainExtremeEventTransitions(): readonly {
    kind: ExtremeEventKind;
    phase: 'start' | 'end';
    intensity: number;
  }[];

  /**
   * Rework v1 — regime shifts that fired in the most recent step. Providers
   * without scheduled shifts return an empty array. Engine emits
   * `regime_shift` events from this.
   */
  drainRegimeShiftTransitions?(): readonly {
    atTick: number;
    label: string;
    description: string;
    tempBiasC?: number;
    precipScale?: number;
    windAddMs?: number;
  }[];

  /**
   * Discrete moving features (storms, fronts, heatwaves, drought domes, fog,
   * cold pools, etc) that perturb the per-tile fields. Providers without a
   * spatial-feature layer (e.g. a future ERA5 provider that reads gridded
   * reanalysis) return an empty array.
   */
  activeBlobs(): readonly WeatherBlob[];

  toSnapshot(): WeatherProviderSnapshot;
  restoreFromSnapshot(snapshot: WeatherProviderSnapshot): void;
}

/** Helper used by UI code that wants a single weather point from the grid view. */
export function sampleTileFromViews(
  x: number,
  y: number,
  temperature: ReadonlyGrid<number>,
  precipitation: ReadonlyGrid<number>,
  pressure: ReadonlyGrid<number>,
  windU: ReadonlyGrid<number>,
  windV: ReadonlyGrid<number>,
  humidity: ReadonlyGrid<number>,
  cloudCover: ReadonlyGrid<number>,
): WeatherSnapshot {
  const u = windU.get(x, y);
  const v = windV.get(x, y);
  const speed = Math.hypot(u, v);
  const direction = Math.atan2(v, u);
  return {
    temperatureC: temperature.get(x, y),
    precipitation: precipitation.get(x, y),
    pressureAnomalyHpa: pressure.get(x, y),
    windSpeed: speed,
    windDirection: direction,
    humidity: humidity.get(x, y),
    cloudCover: cloudCover.get(x, y),
    z500Anomaly: 0, // z500 is a single regional signal — not per-tile.
  };
}
