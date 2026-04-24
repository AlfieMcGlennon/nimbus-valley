import { describe, it, expect, vi } from 'vitest';

import {
  EventBus,
  PredictionTracker,
  type RegionalWeather,
  type WeatherPrediction,
} from '@/simulation';

function mkReality(_tick: number, tempC: number, precip: number): RegionalWeather {
  return {
    temperatureC: tempC,
    precipitation: precip,
    pressureAnomalyHpa: 0,
    windSpeed: 2,
    windDirection: 0,
    humidity: 0.5,
    cloudCover: 0.5,
    z500Anomaly: 0,
    season: 'spring',
  };
}

function mkPrediction(forTick: number, tempC: number, precip: number): WeatherPrediction {
  return { forTick, temperatureC: tempC, precipitation: precip, confidence: 0.5 };
}

describe('PredictionTracker', () => {
  it('records a prediction and scores it when the target tick arrives', () => {
    const bus = new EventBus();
    const tracker = new PredictionTracker(bus);
    const onScored = vi.fn();
    bus.on('agent_prediction_scored', onScored);

    tracker.record(1, mkPrediction(10, 15, 0.3));
    expect(onScored).not.toHaveBeenCalled();

    tracker.resolve(10, mkReality(10, 18, 0.5));
    expect(onScored).toHaveBeenCalledOnce();
    const ev = onScored.mock.calls[0]![0]!;
    expect(ev.agentId).toBe(1);
    expect(ev.forTick).toBe(10);
    expect(ev.temperatureError).toBeCloseTo(3);
    expect(ev.precipitationError).toBeCloseTo(0.2);
  });

  it('does not double-score the same prediction', () => {
    const bus = new EventBus();
    const tracker = new PredictionTracker(bus);
    const onScored = vi.fn();
    bus.on('agent_prediction_scored', onScored);

    tracker.record(1, mkPrediction(5, 10, 0));
    tracker.resolve(5, mkReality(5, 10, 0));
    tracker.resolve(5, mkReality(5, 10, 0));
    expect(onScored).toHaveBeenCalledTimes(1);
  });

  it('agentSkill averages errors over recent samples', () => {
    const bus = new EventBus();
    const tracker = new PredictionTracker(bus);

    tracker.record(7, mkPrediction(1, 10, 0.1));
    tracker.resolve(1, mkReality(1, 12, 0.3));
    tracker.record(7, mkPrediction(2, 15, 0.4));
    tracker.resolve(2, mkReality(2, 17, 0.1));

    const skill = tracker.agentSkill(7);
    expect(skill.samples).toBe(2);
    expect(skill.meanTemperatureError).toBeCloseTo(2, 5);
    expect(skill.meanPrecipitationError).toBeCloseTo(0.25, 5);
  });

  it('pending prediction cleared after resolve', () => {
    const bus = new EventBus();
    const tracker = new PredictionTracker(bus);
    tracker.record(1, mkPrediction(3, 10, 0));
    tracker.resolve(3, mkReality(3, 10, 0));
    const snap = tracker.toSnapshot();
    expect(snap.pending.length).toBe(0);
  });

  it('snapshot round-trips via plain JSON', () => {
    const bus = new EventBus();
    const tracker = new PredictionTracker(bus);
    tracker.record(1, mkPrediction(3, 10, 0));
    tracker.resolve(3, mkReality(3, 12, 0.05));
    const snap = JSON.parse(JSON.stringify(tracker.toSnapshot()));
    const revived = new PredictionTracker(bus);
    revived.restoreFromSnapshot(snap);
    expect(revived.agentSkill(1).samples).toBe(1);
  });

  it('scores optional wind / pressure / humidity when the brain predicts them', () => {
    const bus = new EventBus();
    const tracker = new PredictionTracker(bus);
    tracker.record(42, {
      forTick: 1,
      temperatureC: 10,
      precipitation: 0.2,
      confidence: 0.5,
      windSpeed: 5,
      pressureAnomalyHpa: 3,
      humidity: 0.5,
    });
    tracker.resolve(1, {
      temperatureC: 12,
      precipitation: 0.4,
      pressureAnomalyHpa: 7,
      windSpeed: 6,
      windDirection: 0,
      humidity: 0.6,
      cloudCover: 0.5,
      z500Anomaly: 0,
      season: 'spring',
    });
    const s = tracker.agentSkill(42);
    expect(s.meanWindError).toBeCloseTo(1);
    expect(s.meanPressureError).toBeCloseTo(4);
    expect(s.meanHumidityError).toBeCloseTo(0.1);
    expect(s.windSamples).toBe(1);
    expect(s.pressureSamples).toBe(1);
    expect(s.humiditySamples).toBe(1);
    // Composite is in [0, 1].
    expect(s.composite).toBeGreaterThan(0);
    expect(s.composite).toBeLessThan(1);
  });

  it('composite averages only the components the brain forecasts', () => {
    const bus = new EventBus();
    const tracker = new PredictionTracker(bus);
    // Brain with only temp+precip forecasts.
    tracker.record(1, mkPrediction(5, 10, 0.1));
    tracker.resolve(5, mkReality(5, 11, 0.1));
    const skillSparse = tracker.agentSkill(1);
    // Should use 2 components (temp, precip) — no wind/pressure/humidity.
    expect(skillSparse.windSamples).toBe(0);
    expect(skillSparse.pressureSamples).toBe(0);
    expect(skillSparse.humiditySamples).toBe(0);
    expect(skillSparse.composite).toBeGreaterThan(0);
  });
});
