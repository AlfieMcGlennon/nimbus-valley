// NeuralNetBrain — supervised weather forecaster.
//
// Unlike the RL brains, this one does not choose actions via the network.
// It uses the MLP purely to predict next-tick weather and delegates action
// selection to a wrapped RuleBasedBrain that gets to see the prediction
// (via the extensions field on Observation). This mirrors spec 2.2:
//   "Supervised/predictive. Small MLP trained to predict next-day weather
//    from current observations. Not RL — doesn't choose actions, just
//    forecasts. Actions selected by separate simple policy that uses NN
//    predictions."
//
// Training cadence: every tick we store (observation, next-weather-truth).
// The truth arrives from the engine one tick later in `learn()` via `next`'s
// localWeather — which is already the "current" weather at tick t+1, i.e.
// exactly what the brain predicted at tick t. One SGD step per tick.
//
// Output dimensions (4): temperatureC (normalised), precipitation,
// humidity, windSpeed (normalised). These are the variables that matter
// most for survival decisions (cold? rain coming? storm?).

import { Mlp, type MlpSnapshot } from './nn/Mlp';
import { OBS_DIM, encodeObservation } from './encoding';
import { RuleBasedBrain } from './RuleBasedBrain';
import { tierAwarePersistenceForecast } from './tierAwarePredict';
import type {
  Action,
  BrainInspectionData,
  BrainInterface,
  BrainSerialisedState,
  Observation,
} from './BrainInterface';
import type { WeatherPrediction } from '@/simulation';
import { mulberry32, type Rng } from '@/utils';

const NN_HIDDEN = 32; // smaller than 64-64 — plenty for 4 outputs, trains faster.
const NN_OUTPUT = 4;

export interface NeuralNetInit {
  rng?: Rng;
  learningRate?: number;
}

interface SerialisedNN {
  version: 1;
  learningRate: number;
  mlp: MlpSnapshot;
  rollingLoss: number;
  trainedSteps: number;
}

export class NeuralNetBrain implements BrainInterface {
  readonly type = 'neural_net' as const;

  private readonly rng: Rng;
  private readonly mlp: Mlp;
  private readonly wrapped: RuleBasedBrain;
  private readonly learningRate: number;

  private lastInput: Float32Array | null = null;
  private lastObs: Observation | null = null;
  private lastPrediction: WeatherPrediction | null = null;
  private lastNNOutput: Float32Array | null = null;
  private lastAction: Action = { kind: 'rest' };

  private rollingLoss = 0;
  private trainedSteps = 0;

  constructor(init: NeuralNetInit = {}) {
    this.rng = init.rng ?? mulberry32(1);
    this.mlp = new Mlp(
      { input: OBS_DIM, hidden1: NN_HIDDEN, hidden2: NN_HIDDEN, output: NN_OUTPUT },
      this.rng,
    );
    this.wrapped = new RuleBasedBrain({ rng: this.rng.fork(0xb1a1_abcd) });
    this.learningRate = init.learningRate ?? 0.005;
  }

  observe(observation: Observation): void {
    this.lastObs = observation;
    const enc = encodeObservation(observation);
    this.lastInput = Float32Array.from(enc);
    this.lastNNOutput = Float32Array.from(this.mlp.forward(enc));
    // Forward output pushed back into the wrapped rule brain via the
    // extensions bag so the rule brain's decision logic can "see" the
    // forecast without the interface changing.
    const annotated: Observation = {
      ...observation,
      extensions: {
        ...(observation.extensions ?? {}),
        nnPredictedTempC: denormTemp(this.lastNNOutput[0]!),
        nnPredictedPrecip: Math.max(0, Math.min(1, this.lastNNOutput[1]!)),
        nnPredictedHumidity: Math.max(0, Math.min(1, this.lastNNOutput[2]!)),
        nnPredictedWind: denormWind(this.lastNNOutput[3]!),
      },
    };
    this.wrapped.observe(annotated);
  }

  predict(forTick: number): WeatherPrediction {
    const nn = this.lastNNOutput;
    const obs = this.lastObs;
    if (!nn || !obs) {
      this.lastPrediction = { forTick, temperatureC: 10, precipitation: 0, confidence: 0 };
      return this.lastPrediction;
    }
    const tiers = obs.unlockedTiers;
    // Tier 0: NN must use the same coarse feelsLike bin centre as every
    // other brain — without a thermometer there is no real temperature
    // signal, so its MLP output is meaningless and would let it cheat.
    if (!tiers.includes(1)) {
      this.lastPrediction = tierAwarePersistenceForecast(obs, forTick, 0.12);
      return this.lastPrediction;
    }
    const tempC = denormTemp(nn[0]!);
    const precip = Math.max(0, Math.min(1, nn[1]!));
    const humidity = Math.max(0, Math.min(1, nn[2]!));
    const wind = denormWind(nn[3]!);
    // Confidence grows with training — saturates around 0.7 so the brain
    // stays honest about its limits.
    const confidence = Math.min(0.7, this.trainedSteps / 5000);
    const out: WeatherPrediction = { forTick, temperatureC: tempC, precipitation: precip, confidence };
    // Only report per-variable forecasts the community has the instruments
    // to score against — same tier gating the other brains use.
    if (tiers.includes(2)) out.windSpeed = wind;
    if (tiers.includes(4)) out.humidity = humidity;
    // Pressure isn't a direct NN output, so we borrow from the community's
    // observation at Tier 3 (it has a barometer) — simple persistence.
    if (tiers.includes(3)) out.pressureAnomalyHpa = obs.localWeather.pressureAnomalyHpa;
    this.lastPrediction = out;
    return out;
  }

  decideAction(available: readonly Action[]): Action {
    this.lastAction = this.wrapped.decideAction(available);
    return this.lastAction;
  }

  learn(_reward: number, next: Observation): void {
    // `next` holds the weather observed at t+1 — exactly the target for the
    // prediction we made at t.
    if (!this.lastInput) return;
    // Tier 0 weather observations are zero-gated, so training the MLP
    // against them would teach it to predict 0°C / 0 precip — useless.
    // Hold off on supervised updates until the thermometer node has
    // unlocked. Once unlocked, train on the fields that are observable.
    if (!next.unlockedTiers.includes(1)) return;

    const target = new Float32Array(NN_OUTPUT);
    target[0] = normTemp(next.localWeather.temperatureC);
    // Precipitation/humidity/wind come online at later tiers; until then
    // they're zero in `next`. Mask the gradient by writing the MLP's own
    // current prediction back as the target — zero loss on those slots.
    if (next.unlockedTiers.includes(2)) {
      target[1] = Math.max(0, Math.min(1, next.localWeather.precipitation));
      target[3] = normWind(next.localWeather.windSpeed);
    } else {
      target[1] = this.lastNNOutput ? this.lastNNOutput[1]! : 0;
      target[3] = this.lastNNOutput ? this.lastNNOutput[3]! : 0;
    }
    if (next.unlockedTiers.includes(4)) {
      target[2] = Math.max(0, Math.min(1, next.localWeather.humidity));
    } else {
      target[2] = this.lastNNOutput ? this.lastNNOutput[2]! : 0;
    }

    const loss = this.mlp.trainStep(this.lastInput, target, this.learningRate);
    // Exponential moving average over losses for the inspector.
    this.rollingLoss = this.rollingLoss * 0.95 + loss * 0.05;
    this.trainedSteps++;
  }

  getInspectionData(): BrainInspectionData {
    const data: BrainInspectionData = { brainType: this.type };
    data.lastAction = this.lastAction;
    if (this.lastPrediction) data.lastPrediction = this.lastPrediction;
    data.detail = {
      rollingLoss: Number(this.rollingLoss.toFixed(4)),
      trainedSteps: this.trainedSteps,
      predictedTempC: this.lastNNOutput ? Number(denormTemp(this.lastNNOutput[0]!).toFixed(1)) : null,
      predictedPrecip: this.lastNNOutput ? Number((this.lastNNOutput[1] ?? 0).toFixed(2)) : null,
      predictedWindMs: this.lastNNOutput ? Number(denormWind(this.lastNNOutput[3]!).toFixed(1)) : null,
    };
    return data;
  }

  serialize(): BrainSerialisedState {
    const data: SerialisedNN = {
      version: 1,
      learningRate: this.learningRate,
      mlp: this.mlp.toSnapshot(),
      rollingLoss: this.rollingLoss,
      trainedSteps: this.trainedSteps,
    };
    return { kind: this.type, data };
  }

  restoreFromSerialised(data: SerialisedNN): void {
    this.mlp.restoreFromSnapshot(data.mlp);
    this.rollingLoss = data.rollingLoss;
    this.trainedSteps = data.trainedSteps;
  }
}

function normTemp(tempC: number): number {
  return Math.max(0, Math.min(1, (tempC + 15) / 50));
}
function denormTemp(v: number): number {
  return v * 50 - 15;
}
function normWind(ms: number): number {
  return Math.max(0, Math.min(1, ms / 20));
}
function denormWind(v: number): number {
  return v * 20;
}
