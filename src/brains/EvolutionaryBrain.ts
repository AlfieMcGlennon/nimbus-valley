// EvolutionaryBrain — linear-policy genome selected and mutated by the
// community-level population rather than by gradient descent.
//
// Per spec 2.2:
//   "Population of weight vectors. Fittest survive and reproduce with
//    mutation. No gradient computation."
//
// Per-agent: the brain holds a weight vector w of shape (OBS_DIM × ACTION_DIM)
// and a single bias vector b of shape ACTION_DIM. At decision time it scores
// each canonical action as (x · w_a) + b_a, applies softmax over available
// actions, samples from the distribution (with a temperature that cools over
// generations), and returns the chosen action.
//
// Fitness accumulates in the brain from rewards. The EvolutionaryPopulation
// class (in EvolutionaryPopulation.ts) pulls fitness data at generation
// boundaries, ranks agents in the community, and replaces the lower half's
// genomes with mutated copies of the upper half. This keeps the per-agent
// brain pattern intact while realising "population-level learning".

import { ACTION_DIM, CANONICAL_ACTIONS, isCanonicalAvailable } from './actionCanon';
import { OBS_DIM, encodeObservation } from './encoding';
import type {
  Action,
  BrainInspectionData,
  BrainInterface,
  BrainSerialisedState,
  Observation,
} from './BrainInterface';
import type { WeatherPrediction } from '@/simulation';
import { mulberry32, type Rng } from '@/utils';

const INIT_RANGE = 0.3;
const TEMPERATURE_INIT = 1;
const TEMPERATURE_MIN = 0.2;

export interface EvolutionaryInit {
  rng?: Rng;
  temperature?: number;
}

interface SerialisedEvolutionary {
  version: 1;
  weights: number[]; // OBS_DIM * ACTION_DIM
  bias: number[]; // ACTION_DIM
  fitness: number;
  generation: number;
  temperature: number;
}

export class EvolutionaryBrain implements BrainInterface {
  readonly type = 'evolutionary' as const;

  private readonly rng: Rng;
  private weights: Float32Array;
  private bias: Float32Array;

  /** Accumulated reward since the last generation boundary. */
  fitness = 0;
  /** Number of generations this genome has seen. */
  generation = 0;
  /** Softmax temperature for action sampling. */
  temperature: number;

  private lastObs: Observation | null = null;
  private lastAction: Action = { kind: 'rest' };
  private lastScores: Float32Array = new Float32Array(ACTION_DIM);
  private lastPrediction: WeatherPrediction | null = null;

  constructor(init: EvolutionaryInit = {}) {
    this.rng = init.rng ?? mulberry32(1);
    this.weights = new Float32Array(OBS_DIM * ACTION_DIM);
    this.bias = new Float32Array(ACTION_DIM);
    for (let i = 0; i < this.weights.length; i++) {
      this.weights[i] = this.rng.nextFloat(-INIT_RANGE, INIT_RANGE);
    }
    this.temperature = init.temperature ?? TEMPERATURE_INIT;
  }

  observe(observation: Observation): void {
    this.lastObs = observation;
  }

  predict(forTick: number): WeatherPrediction {
    // No weather model — persistence forecast.
    const obs = this.lastObs;
    const prediction: WeatherPrediction = obs
      ? {
          forTick,
          temperatureC: obs.localWeather.temperatureC,
          precipitation: obs.localWeather.precipitation,
          confidence: 0.2,
        }
      : { forTick, temperatureC: 10, precipitation: 0, confidence: 0 };
    this.lastPrediction = prediction;
    return prediction;
  }

  decideAction(available: readonly Action[]): Action {
    if (!this.lastObs) {
      this.lastAction = available[0] ?? { kind: 'rest' };
      return this.lastAction;
    }
    const x = encodeObservation(this.lastObs);
    for (let a = 0; a < ACTION_DIM; a++) {
      let s = this.bias[a]!;
      for (let i = 0; i < OBS_DIM; i++) {
        s += x[i]! * this.weights[i * ACTION_DIM + a]!;
      }
      this.lastScores[a] = s;
    }
    // Softmax over available-only, sample with temperature.
    const probs = softmaxOverAvailable(this.lastScores, available, this.temperature);
    const idx = sampleIndex(probs, this.rng);
    this.lastAction = CANONICAL_ACTIONS[idx] ?? available[0] ?? { kind: 'rest' };
    return this.lastAction;
  }

  learn(reward: number, _next: Observation): void {
    this.fitness += reward;
  }

  /** Called by EvolutionaryPopulation at generation boundaries to swap the
   *  genome in-place (keeps the Agent's brain reference stable). */
  replaceGenome(weights: Float32Array, bias: Float32Array): void {
    if (weights.length !== this.weights.length) throw new Error('genome size mismatch');
    if (bias.length !== this.bias.length) throw new Error('bias size mismatch');
    this.weights.set(weights);
    this.bias.set(bias);
  }

  resetFitness(): void {
    this.fitness = 0;
  }

  advanceGeneration(): void {
    this.generation++;
    // Anneal temperature toward TEMPERATURE_MIN so exploration narrows.
    this.temperature = Math.max(TEMPERATURE_MIN, this.temperature * 0.95);
  }

  getWeights(): Float32Array {
    return this.weights;
  }
  getBias(): Float32Array {
    return this.bias;
  }

  getInspectionData(): BrainInspectionData {
    const data: BrainInspectionData = { brainType: this.type };
    data.lastAction = this.lastAction;
    if (this.lastPrediction) data.lastPrediction = this.lastPrediction;
    const topScores: { action: string; score: number }[] = [];
    const idx: number[] = [];
    for (let i = 0; i < ACTION_DIM; i++) idx.push(i);
    idx.sort((a, b) => this.lastScores[b]! - this.lastScores[a]!);
    for (let k = 0; k < Math.min(5, idx.length); k++) {
      const i = idx[k]!;
      topScores.push({
        action: describeCanonical(i),
        score: Number(this.lastScores[i]!.toFixed(3)),
      });
    }
    data.detail = {
      generation: this.generation,
      fitness: Number(this.fitness.toFixed(3)),
      temperature: Number(this.temperature.toFixed(3)),
      topScores,
    };
    return data;
  }

  serialize(): BrainSerialisedState {
    const data: SerialisedEvolutionary = {
      version: 1,
      weights: Array.from(this.weights),
      bias: Array.from(this.bias),
      fitness: this.fitness,
      generation: this.generation,
      temperature: this.temperature,
    };
    return { kind: this.type, data };
  }

  restoreFromSerialised(data: SerialisedEvolutionary): void {
    this.weights.set(data.weights);
    this.bias.set(data.bias);
    this.fitness = data.fitness;
    this.generation = data.generation;
    this.temperature = data.temperature;
  }
}

function softmaxOverAvailable(
  scores: Float32Array,
  available: readonly Action[],
  temperature: number,
): Map<number, number> {
  const probs = new Map<number, number>();
  let maxScore = -Infinity;
  for (let i = 0; i < scores.length; i++) {
    if (!isCanonicalAvailable(i, available)) continue;
    if (scores[i]! > maxScore) maxScore = scores[i]!;
  }
  if (!Number.isFinite(maxScore)) return probs;
  let sum = 0;
  for (let i = 0; i < scores.length; i++) {
    if (!isCanonicalAvailable(i, available)) continue;
    const v = Math.exp((scores[i]! - maxScore) / temperature);
    probs.set(i, v);
    sum += v;
  }
  for (const [k, v] of probs) probs.set(k, v / sum);
  return probs;
}

function sampleIndex(probs: Map<number, number>, rng: import('@/utils').Rng): number {
  const r = rng.next();
  let cum = 0;
  for (const [i, p] of probs) {
    cum += p;
    if (r < cum) return i;
  }
  // Fallback: last key.
  let last = 0;
  for (const k of probs.keys()) last = k;
  return last;
}

function describeCanonical(idx: number): string {
  const a = CANONICAL_ACTIONS[idx];
  if (!a) return `#${idx}`;
  if (a.kind === 'move') return `move(${a.dx},${a.dy})`;
  if (a.kind === 'gather') return `gather-${a.resource}`;
  return a.kind;
}
