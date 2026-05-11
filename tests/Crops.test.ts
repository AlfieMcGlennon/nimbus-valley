import { describe, it, expect, vi } from 'vitest';

import {
  CropField,
  EventBus,
  type TileWeather,
  type WeatherProvider,
} from '@/simulation';

/** Minimal stub weather provider — returns a constant tile snapshot. */
function mkWeather(tile: TileWeather): WeatherProvider {
  const view = (): number => 0;
  return {
    width: 10,
    height: 10,
    step: () => {},
    temperatureView: viewWrap(view),
    precipitationView: viewWrap(view),
    pressureView: viewWrap(view),
    windUView: viewWrap(view),
    windVView: viewWrap(view),
    humidityView: viewWrap(view),
    cloudCoverView: viewWrap(view),
    soilMoistureView: viewWrap(view),
    tileAt: () => tile,
    regional: () => ({
      season: 'spring',
      temperatureC: tile.temperatureC,
      precipitation: tile.precipitation,
      pressureAnomalyHpa: tile.pressureAnomalyHpa,
      humidity: tile.humidity,
      cloudCover: tile.cloudCover,
      windSpeed: Math.hypot(tile.windU, tile.windV),
      windDirection: 0,
      z500Anomaly: 0,
    }),
    activeExtremeEvents: () => [],
    drainExtremeEventTransitions: () => [],
    activeBlobs: () => [],
    toSnapshot: () => ({ kind: 'stub', data: null }),
    restoreFromSnapshot: () => {},
  };
}

function viewWrap(get: (x: number, y: number) => number) {
  return {
    width: 10,
    height: 10,
    inBounds: (_x: number, _y: number) => true,
    get,
  };
}

describe('CropField', () => {
  it('rejects planting outside spring/summer', () => {
    const events = new EventBus();
    const field = new CropField(10, 10, events);
    expect(field.plant(3, 3, 0, 'winter', 1)).toBeNull();
    expect(field.plant(3, 3, 0, 'autumn', 1)).toBeNull();
    expect(field.plant(3, 3, 0, 'spring', 1)).not.toBeNull();
  });

  it('grows under optimal conditions and becomes harvestable', () => {
    const events = new EventBus();
    const field = new CropField(10, 10, events);
    const weather = mkWeather({
      temperatureC: 18,
      precipitation: 0.25,
      pressureAnomalyHpa: 0,
      windU: 1,
      windV: 0,
      humidity: 0.5,
      cloudCover: 0.5,
    });
    field.plant(3, 3, 0, 'spring', 1);
    for (let t = 1; t <= 400; t++) {
      field.tick(t, 'summer', t % 12 === 0, weather);
    }
    const crop = field.at(3, 3);
    expect(crop?.stage).toBe('mature');
  });

  it('frost kills the crop', () => {
    const events = new EventBus();
    const lost = vi.fn();
    events.on('crop_lost', lost);
    const field = new CropField(10, 10, events);
    field.plant(2, 2, 0, 'spring', 1);
    const weather = mkWeather({
      temperatureC: -5,
      precipitation: 0,
      pressureAnomalyHpa: 0,
      windU: 0,
      windV: 0,
      humidity: 0.5,
      cloudCover: 0.8,
    });
    field.tick(1, 'spring', false, weather);
    expect(lost).toHaveBeenCalled();
    expect(lost.mock.calls[0]![0]!.reason).toBe('frost');
    expect(field.at(2, 2)).toBeUndefined();
  });

  it('drought kills after sustained dry days', () => {
    const events = new EventBus();
    const lost = vi.fn();
    events.on('crop_lost', lost);
    const field = new CropField(10, 10, events);
    field.plant(2, 2, 0, 'summer', 1);
    const dry = mkWeather({
      temperatureC: 22,
      precipitation: 0,
      pressureAnomalyHpa: 0,
      windU: 0,
      windV: 0,
      humidity: 0.2,
      cloudCover: 0.1,
    });
    // 10 day boundaries worth of dry ticks should exceed DROUGHT_DRY_DAYS.
    for (let d = 0; d < 20; d++) {
      field.tick(d + 1, 'summer', true, dry); // every tick is a day boundary for this test
    }
    expect(lost).toHaveBeenCalled();
    expect(lost.mock.calls.some((c) => c[0]!.reason === 'drought')).toBe(true);
  });

  it('storm damage kills a mature crop over several ticks', () => {
    const events = new EventBus();
    const field = new CropField(10, 10, events);
    field.plant(2, 2, 0, 'spring', 1);
    const grow = mkWeather({
      temperatureC: 18,
      precipitation: 0.25,
      pressureAnomalyHpa: 0,
      windU: 1,
      windV: 0,
      humidity: 0.5,
      cloudCover: 0.5,
    });
    for (let t = 1; t <= 400; t++) field.tick(t, 'summer', false, grow);
    expect(field.at(2, 2)?.stage).toBe('mature');

    const storm = mkWeather({
      temperatureC: 18,
      precipitation: 0.8,
      pressureAnomalyHpa: 0,
      windU: 12,
      windV: 0,
      humidity: 0.9,
      cloudCover: 1,
    });
    for (let t = 401; t <= 440; t++) field.tick(t, 'summer', false, storm);
    expect(field.at(2, 2)).toBeUndefined();
  });

  it('harvest yields food and emits crop_harvested', () => {
    const events = new EventBus();
    const harvested = vi.fn();
    events.on('crop_harvested', harvested);
    const field = new CropField(10, 10, events);
    field.plant(2, 2, 0, 'spring', 1);
    const weather = mkWeather({
      temperatureC: 18,
      precipitation: 0.25,
      pressureAnomalyHpa: 0,
      windU: 1,
      windV: 0,
      humidity: 0.5,
      cloudCover: 0.5,
    });
    for (let t = 1; t <= 400; t++) field.tick(t, 'summer', false, weather);
    const yielded = field.harvest(2, 2, 401, 1);
    expect(yielded).toBeGreaterThan(0);
    expect(harvested).toHaveBeenCalledOnce();
  });
});
