// PredictionTracker — scores agent weather predictions against reality.
//
// Spec "Architecture Implications for v1" item 6:
//   "Even in v1, every brain should produce a `WeatherPrediction` each tick
//   and the system should score it against reality. This data feeds v3's
//   verification metrics."
//
// How it works:
// - Agents call `record(agentId, prediction)` each tick. Predictions are
//   indexed by (forTick, agentId).
// - On each tick the tracker calls `resolve(tick, reality)` which drains any
//   predictions whose `forTick` equals the current tick, computes an error
//   for each field the agent actually forecast, emits an
//   `agent_prediction_scored` event, and appends a record to the agent's
//   per-agent skill history.
// - Skill stats per variable (temperature, precipitation, wind, pressure)
//   plus a composite score are exposed via `agentSkill(agentId)` for the
//   inspector UI, the BrainComparison dashboard, and the end-game report.
//
// Composite design:
//   Each component contributes a normalised accuracy in [0, 1] — higher is
//   better. Only components the agent actually predicted are averaged. The
//   normalisers are picked so that "chance-level" accuracy for each field
//   lands near zero; see `componentAccuracy` below.

import type { EventBus } from './EventBus';
import type { RegionalWeather, WeatherPrediction } from './WeatherTypes';

const SKILL_HISTORY_LENGTH = 60;

interface PendingPrediction {
  agentId: number;
  prediction: WeatherPrediction;
}

export interface PredictionScore {
  tick: number;
  forTick: number;
  agentId: number;
  temperatureError: number;
  precipitationError: number;
  brierComponent: number;
  /** Optional — only set when the brain forecast this variable. */
  windError?: number;
  pressureError?: number;
  humidityError?: number;
  /** 0..1, higher is better. Average of per-variable normalised accuracy. */
  composite: number;
}

export interface AgentSkill {
  samples: number;
  meanTemperatureError: number;
  meanPrecipitationError: number;
  brierMean: number;
  /** Optional per-variable means; 0 when no samples carried that variable. */
  meanWindError: number;
  windSamples: number;
  meanPressureError: number;
  pressureSamples: number;
  meanHumidityError: number;
  humiditySamples: number;
  /** 0..1, higher is better. Across available-variable accuracy. */
  composite: number;
}

export interface PredictionTrackerSnapshot {
  pending: [number, PendingPrediction[]][]; // entries of Map
  history: [number, PredictionScore[]][];
}

export class PredictionTracker {
  private readonly pending: Map<number, PendingPrediction[]> = new Map();
  private readonly history: Map<number, PredictionScore[]> = new Map();

  constructor(private readonly events: EventBus) {}

  /** Register a prediction made at `tick` for a future `forTick`. */
  record(agentId: number, prediction: WeatherPrediction): void {
    const bucket = this.pending.get(prediction.forTick) ?? [];
    bucket.push({ agentId, prediction });
    this.pending.set(prediction.forTick, bucket);
  }

  /** Score any predictions whose forTick has just arrived. */
  resolve(tick: number, reality: RegionalWeather): void {
    const bucket = this.pending.get(tick);
    if (!bucket) return;
    this.pending.delete(tick);
    for (const entry of bucket) {
      const { agentId, prediction } = entry;
      const tError = Math.abs(prediction.temperatureC - reality.temperatureC);
      const pError = Math.abs(prediction.precipitation - reality.precipitation);
      const actualRain = reality.precipitation > 0.15 ? 1 : 0;
      const predRainProb = Math.min(1, Math.max(0, prediction.precipitation));
      const brier = (predRainProb - actualRain) ** 2;

      const windError =
        prediction.windSpeed !== undefined
          ? Math.abs(prediction.windSpeed - reality.windSpeed)
          : undefined;
      const pressureError =
        prediction.pressureAnomalyHpa !== undefined
          ? Math.abs(prediction.pressureAnomalyHpa - reality.pressureAnomalyHpa)
          : undefined;
      const humidityError =
        prediction.humidity !== undefined
          ? Math.abs(prediction.humidity - reality.humidity)
          : undefined;

      // Composite — average of per-variable accuracies, only counting fields
      // the agent actually predicted. Temperature and precipitation are
      // always predicted, so there are always at least 2 components.
      const parts: number[] = [];
      parts.push(componentAccuracy('temperature', tError));
      parts.push(componentAccuracy('precipitation', pError));
      if (windError !== undefined) parts.push(componentAccuracy('wind', windError));
      if (pressureError !== undefined) parts.push(componentAccuracy('pressure', pressureError));
      if (humidityError !== undefined) parts.push(componentAccuracy('humidity', humidityError));
      const composite = parts.reduce((s, v) => s + v, 0) / parts.length;

      const score: PredictionScore = {
        tick,
        forTick: prediction.forTick,
        agentId,
        temperatureError: tError,
        precipitationError: pError,
        brierComponent: brier,
        composite,
      };
      if (windError !== undefined) score.windError = windError;
      if (pressureError !== undefined) score.pressureError = pressureError;
      if (humidityError !== undefined) score.humidityError = humidityError;
      this.appendHistory(agentId, score);

      this.events.emit({
        type: 'agent_prediction_scored',
        tick,
        agentId,
        forTick: prediction.forTick,
        temperatureError: tError,
        precipitationError: pError,
        brierComponent: brier,
      });
    }
  }

  agentSkill(agentId: number): AgentSkill {
    const log = this.history.get(agentId);
    if (!log || log.length === 0) {
      return {
        samples: 0,
        meanTemperatureError: 0,
        meanPrecipitationError: 0,
        brierMean: 0,
        meanWindError: 0,
        windSamples: 0,
        meanPressureError: 0,
        pressureSamples: 0,
        meanHumidityError: 0,
        humiditySamples: 0,
        composite: 0,
      };
    }
    let sumT = 0;
    let sumP = 0;
    let sumB = 0;
    let sumC = 0;
    let sumW = 0, nW = 0;
    let sumPr = 0, nPr = 0;
    let sumH = 0, nH = 0;
    for (const s of log) {
      sumT += s.temperatureError;
      sumP += s.precipitationError;
      sumB += s.brierComponent;
      sumC += s.composite;
      if (s.windError !== undefined) { sumW += s.windError; nW++; }
      if (s.pressureError !== undefined) { sumPr += s.pressureError; nPr++; }
      if (s.humidityError !== undefined) { sumH += s.humidityError; nH++; }
    }
    const n = log.length;
    return {
      samples: n,
      meanTemperatureError: sumT / n,
      meanPrecipitationError: sumP / n,
      brierMean: sumB / n,
      meanWindError: nW > 0 ? sumW / nW : 0,
      windSamples: nW,
      meanPressureError: nPr > 0 ? sumPr / nPr : 0,
      pressureSamples: nPr,
      meanHumidityError: nH > 0 ? sumH / nH : 0,
      humiditySamples: nH,
      composite: sumC / n,
    };
  }

  /** Most recent scores for an agent, newest last. */
  recentScores(agentId: number): readonly PredictionScore[] {
    return this.history.get(agentId) ?? [];
  }

  toSnapshot(): PredictionTrackerSnapshot {
    return {
      pending: [...this.pending.entries()].map(([k, v]) => [k, v.map((p) => ({ ...p, prediction: { ...p.prediction } }))]),
      history: [...this.history.entries()].map(([k, v]) => [k, v.map((s) => ({ ...s }))]),
    };
  }

  restoreFromSnapshot(snap: PredictionTrackerSnapshot): void {
    this.pending.clear();
    this.history.clear();
    for (const [k, v] of snap.pending) this.pending.set(k, v.map((p) => ({ ...p })));
    for (const [k, v] of snap.history) this.history.set(k, v.slice());
  }

  private appendHistory(agentId: number, score: PredictionScore): void {
    let log = this.history.get(agentId);
    if (!log) {
      log = [];
      this.history.set(agentId, log);
    }
    log.push(score);
    while (log.length > SKILL_HISTORY_LENGTH) log.shift();
  }
}

/**
 * Map a variable's absolute error to a normalised [0, 1] accuracy. Each
 * scale is chosen so that errors at the "chance level" (persistence forecast
 * on average weather) land near zero, and a near-perfect forecast lands
 * near 1. Tuned from playtest distributions.
 */
function componentAccuracy(kind: 'temperature' | 'precipitation' | 'wind' | 'pressure' | 'humidity', err: number): number {
  const scale =
    kind === 'temperature'  ? 8 :
    kind === 'precipitation'? 0.5 :
    kind === 'wind'         ? 10 :
    kind === 'pressure'     ? 15 :
                              0.5; // humidity
  return Math.max(0, Math.min(1, 1 - err / scale));
}
