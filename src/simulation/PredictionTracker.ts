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
//   for each, emits an `agent_prediction_scored` event, and appends a record
//   to that agent's per-agent skill history.
// - Skill stats (mean-absolute error of temperature and precipitation, plus
//   a Brier-ish component for precipitation-yes/no) are exposed via
//   `agentSkill(agentId)` for the inspector UI.
//
// Design notes:
// - Predictions-by-tick is a Map<number, Array<...>>. Drained entries are
//   removed so the map stays bounded by the prediction horizon (typically
//   just 1 — predict-next-tick).
// - All numbers stored are primitive to keep snapshots JSON-safe.
// - Skill history is a bounded ring buffer per agent.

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
  temperatureError: number; // absolute difference in °C
  precipitationError: number; // absolute difference in normalised units
  brierComponent: number; // (pred_rain_prob - actual_rain_bit)^2
}

export interface AgentSkill {
  samples: number;
  meanTemperatureError: number;
  meanPrecipitationError: number;
  brierMean: number;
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
      // The brain reports precipitation as a magnitude in [0, 1]; treat that
      // as the probability of "it rained" for Brier scoring. Good enough for
      // v1 — v3 separates magnitude from probability properly.
      const predRainProb = Math.min(1, Math.max(0, prediction.precipitation));
      const brier = (predRainProb - actualRain) ** 2;

      const score: PredictionScore = {
        tick,
        forTick: prediction.forTick,
        agentId,
        temperatureError: tError,
        precipitationError: pError,
        brierComponent: brier,
      };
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
      return { samples: 0, meanTemperatureError: 0, meanPrecipitationError: 0, brierMean: 0 };
    }
    let sumT = 0;
    let sumP = 0;
    let sumB = 0;
    for (const s of log) {
      sumT += s.temperatureError;
      sumP += s.precipitationError;
      sumB += s.brierComponent;
    }
    const n = log.length;
    return {
      samples: n,
      meanTemperatureError: sumT / n,
      meanPrecipitationError: sumP / n,
      brierMean: sumB / n,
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
