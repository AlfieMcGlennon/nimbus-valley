// Crops — one generic crop, growth tied to season and weather, fail modes
// from the spec (frost, drought, storm, wrong-season).
//
// Spec 2.4 + Mountaincore crop system (simplified):
//   plant     — on a fertile_soil tile in spring or summer
//   grow      — growth rate depends on temperature being in the optimal band
//               (10°C to 25°C in game terms) and on water availability (recent
//               precipitation above a floor). Temperature outside the band
//               slows growth; winter months stall it entirely.
//   harvest   — when maturity >= 1, an agent picks it. Yields food.
//   fail modes — frost kills (temp below 0°C), drought stops growth for > N
//                consecutive dry days, storms damage mature crops.
//
// Crops are owned by the CropField layer. Each tile holds at most one crop.
// Failures and harvests emit on the EventBus.

import type { EventBus } from './EventBus';
import type { Season } from './Season';
import type { WeatherProvider } from './WeatherProvider';

export type CropStage = 'seedling' | 'growing' | 'mature' | 'harvested' | 'dead';

export interface Crop {
  id: number;
  x: number;
  y: number;
  plantedAt: number;
  plantedBy: number;
  maturity: number; // 0..1
  stage: CropStage;
  dryDayStreak: number;
  stormDamage: number; // 0..1
}

export interface CropsSnapshot {
  nextId: number;
  crops: Crop[];
}

const OPTIMAL_TEMP_MIN = 10;
const OPTIMAL_TEMP_MAX = 25;
const FROST_TEMP_C = 0;
const DROUGHT_DRY_DAYS = 5;
const DROUGHT_PRECIP_FLOOR = 0.1;
const STORM_WIND_MS = 10;
const STORM_DAMAGE_PER_TICK = 0.1;

/** Seasons in which planting is permitted. Planting in winter is rejected. */
const PLANTABLE_SEASONS: readonly Season[] = ['spring', 'summer'];

export class CropField {
  private readonly byId: Map<number, Crop> = new Map();
  private readonly byTile: Map<number, Crop> = new Map();
  private readonly width: number;
  private readonly events: EventBus;
  private nextId = 1;

  constructor(width: number, _height: number, events: EventBus) {
    this.width = width;
    this.events = events;
  }

  /** Attempt to plant on (x, y). Returns the new crop or null on failure. */
  plant(x: number, y: number, tick: number, season: Season, plantedBy: number): Crop | null {
    if (!PLANTABLE_SEASONS.includes(season)) return null;
    if (this.byTile.has(this.keyOf(x, y))) return null;
    const crop: Crop = {
      id: this.nextId++,
      x,
      y,
      plantedAt: tick,
      plantedBy,
      maturity: 0,
      stage: 'seedling',
      dryDayStreak: 0,
      stormDamage: 0,
    };
    this.byId.set(crop.id, crop);
    this.byTile.set(this.keyOf(x, y), crop);
    this.events.emit({ type: 'crop_planted', tick, cropId: crop.id, x, y, plantedBy });
    return crop;
  }

  harvest(x: number, y: number, tick: number, harvestedBy: number): number {
    const crop = this.byTile.get(this.keyOf(x, y));
    if (!crop || crop.stage !== 'mature') return 0;
    const yieldAmount = 1 + Math.max(0, crop.maturity - 1) * 0.5;
    crop.stage = 'harvested';
    this.byTile.delete(this.keyOf(x, y));
    this.byId.delete(crop.id);
    this.events.emit({
      type: 'crop_harvested',
      tick,
      cropId: crop.id,
      x,
      y,
      yield: yieldAmount,
      harvestedBy,
    });
    return yieldAmount;
  }

  /** Advance every crop one tick given the current weather provider. */
  tick(tickNumber: number, season: Season, isDayBoundary: boolean, weather: WeatherProvider): void {
    for (const crop of [...this.byId.values()]) {
      this.advanceCrop(crop, tickNumber, season, isDayBoundary, weather);
    }
  }

  at(x: number, y: number): Crop | undefined {
    return this.byTile.get(this.keyOf(x, y));
  }

  all(): readonly Crop[] {
    return [...this.byId.values()];
  }

  toSnapshot(): CropsSnapshot {
    return { nextId: this.nextId, crops: this.all().map((c) => ({ ...c })) };
  }

  restoreFromSnapshot(snap: CropsSnapshot): void {
    this.byId.clear();
    this.byTile.clear();
    this.nextId = snap.nextId;
    for (const c of snap.crops) {
      this.byId.set(c.id, { ...c });
      this.byTile.set(this.keyOf(c.x, c.y), { ...c });
    }
  }

  private advanceCrop(
    crop: Crop,
    tick: number,
    season: Season,
    isDayBoundary: boolean,
    weather: WeatherProvider,
  ): void {
    const tile = weather.tileAt(crop.x, crop.y);
    const tempC = tile.temperatureC;
    const precip = tile.precipitation;
    const windSpeed = Math.hypot(tile.windU, tile.windV);

    // FROST kill — a single tick below threshold is enough.
    if (tempC < FROST_TEMP_C) {
      this.killCrop(crop, tick, 'frost');
      return;
    }

    // STORM damage accumulates when mature.
    if (crop.stage === 'mature' && windSpeed > STORM_WIND_MS && precip > 0.5) {
      crop.stormDamage += STORM_DAMAGE_PER_TICK;
      if (crop.stormDamage >= 1) {
        this.killCrop(crop, tick, 'storm');
        return;
      }
    }

    // DROUGHT — tick the dry-day streak on day boundaries only.
    if (isDayBoundary) {
      if (precip < DROUGHT_PRECIP_FLOOR) crop.dryDayStreak += 1;
      else crop.dryDayStreak = 0;
      if (crop.dryDayStreak >= DROUGHT_DRY_DAYS) {
        this.killCrop(crop, tick, 'drought');
        return;
      }
    }

    // GROWTH — rate depends on temperature proximity to optimal and on water.
    if (season === 'winter') {
      // Wrong season: no growth this tick. Planting is already blocked above.
      return;
    }
    const tempFactor = this.bellFactor(tempC, OPTIMAL_TEMP_MIN, OPTIMAL_TEMP_MAX);
    const waterFactor = Math.min(1, precip * 3 + 0.3); // slight base water
    const growthPerTick = 0.01 * tempFactor * waterFactor;
    crop.maturity += growthPerTick;
    if (crop.maturity > 0.25 && crop.stage === 'seedling') crop.stage = 'growing';
    if (crop.maturity >= 1 && crop.stage !== 'mature') {
      crop.maturity = Math.min(1.4, crop.maturity);
      crop.stage = 'mature';
    }
  }

  private killCrop(crop: Crop, tick: number, reason: 'frost' | 'drought' | 'storm' | 'out_of_season'): void {
    crop.stage = 'dead';
    this.byId.delete(crop.id);
    this.byTile.delete(this.keyOf(crop.x, crop.y));
    this.events.emit({ type: 'crop_lost', tick, cropId: crop.id, x: crop.x, y: crop.y, reason });
  }

  /**
   * Piecewise bell curve: 1 inside [min, max], drops linearly to 0 over a
   * ±5°C shoulder outside the range.
   */
  private bellFactor(value: number, min: number, max: number): number {
    if (value >= min && value <= max) return 1;
    const shoulder = 5;
    if (value < min) return Math.max(0, (value - (min - shoulder)) / shoulder);
    return Math.max(0, ((max + shoulder) - value) / shoulder);
  }

  private keyOf(x: number, y: number): number {
    return y * this.width + x;
  }
}
