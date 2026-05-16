// QLearningBrain — tabular Q-learning with a discretised state space.
//
// State discretisation:
//   food/water/warmth bins (3)  × 3 = 27
//   health / energy bins  (2)   × 2 = 4
//   temperature bins      (3)
//   precipitation bin     (2)
//   season                (4)
//   inShelter             (2)
//   terrain               (5)   — grassland/forest/water/rock/fertile_soil
// = ~25k reachable states, well under the 1M cap from spec 3.4.
//
// Q-values are stored as a `Map<stateKey, Float32Array(ACTION_DIM)>` and
// allocated on demand — only visited states consume memory.
//
// Update rule (per tick, after the agent received reward):
//   Q(s,a) += α ( r + γ max_a' Q(s', a') - Q(s,a) )
//
// Exploration is ε-greedy over the *available* actions only, so exploration
// never picks an action the tile forbids.
//
// Inspection: the inspector receives the current state key and its Q-values.

import type {
  Action,
  BrainInspectionData,
  BrainInterface,
  BrainSerialisedState,
  Observation,
} from './BrainInterface';
import type { WeatherPrediction } from '@/simulation';
import { mulberry32, type Rng } from '@/utils';

import {
  ACTION_DIM,
  CANONICAL_ACTIONS,
  fallbackAction,
  indexOfAction,
  isCanonicalAvailable,
  pickBestAvailable,
} from './actionCanon';
import { tierAwarePersistenceForecast } from './tierAwarePredict';

export interface QLearningInit {
  rng?: Rng;
  learningRate?: number;
  discount?: number;
  epsilon?: number;
  epsilonMin?: number;
  epsilonDecay?: number;
}

interface SerialisedQLearning {
  version: 1;
  learningRate: number;
  discount: number;
  epsilon: number;
  epsilonMin: number;
  epsilonDecay: number;
  // Flat pairs so JSON.stringify keeps it compact.
  entries: [string, number[]][];
}

export class QLearningBrain implements BrainInterface {
  readonly type = 'q_learning' as const;

  private readonly rng: Rng;
  private learningRate: number;
  private discount: number;
  private epsilon: number;
  private readonly epsilonMin: number;
  private readonly epsilonDecay: number;

  private readonly q: Map<string, Float32Array> = new Map();

  private lastObs: Observation | null = null;
  private lastStateKey: string | null = null;
  private lastActionIdx = -1;
  private lastAction: Action = { kind: 'rest' };
  private lastPrediction: WeatherPrediction | null = null;
  private lastDelta = 0; // last Bellman δ, for the inspector

  constructor(init: QLearningInit = {}) {
    this.rng = init.rng ?? mulberry32(1);
    this.learningRate = init.learningRate ?? 0.15;
    this.discount = init.discount ?? 0.95;
    this.epsilon = init.epsilon ?? 0.3;
    this.epsilonMin = init.epsilonMin ?? 0.05;
    this.epsilonDecay = init.epsilonDecay ?? 0.9999;
  }

  observe(observation: Observation): void {
    this.lastObs = observation;
  }

  predict(forTick: number): WeatherPrediction {
    // Tabular Q doesn't model weather. Fall back to the shared tier-aware
    // persistence forecast — feelsLike bin at Tier 0, numerical at Tier 1+ —
    // so Q-learning starts on equal footing with the rule-based baseline
    // instead of blindly reading the zero-at-Tier-0 numerical slot.
    const prediction = tierAwarePersistenceForecast(this.lastObs, forTick, 0.2);
    this.lastPrediction = prediction;
    return prediction;
  }

  decideAction(available: readonly Action[]): Action {
    const obs = this.lastObs;
    if (!obs) {
      const fb = fallbackAction(available);
      this.lastAction = fb;
      this.lastActionIdx = indexOfAction(fb);
      return fb;
    }
    const stateKey = stateKeyOf(obs);
    this.lastStateKey = stateKey;
    const row = this.getRow(stateKey);

    let idx: number;
    if (this.rng.chance(this.epsilon)) {
      idx = this.pickRandomAvailable(available);
    } else {
      // Greedy over available canonical actions.
      idx = bestAvailableIndex(row, available);
    }
    let action: Action;
    if (idx >= 0 && isCanonicalAvailable(idx, available)) {
      action = CANONICAL_ACTIONS[idx]!;
    } else {
      action = pickBestAvailable(row, available);
      idx = indexOfAction(action);
    }
    this.lastAction = action;
    this.lastActionIdx = idx;
    return action;
  }

  learn(reward: number, next: Observation): void {
    if (!this.lastStateKey || this.lastActionIdx < 0) return;
    const row = this.getRow(this.lastStateKey);
    const nextKey = stateKeyOf(next);
    const nextRow = this.q.get(nextKey);
    let maxNext = 0;
    if (nextRow) {
      maxNext = nextRow[0]!;
      for (let i = 1; i < nextRow.length; i++) if (nextRow[i]! > maxNext) maxNext = nextRow[i]!;
    }
    const current = row[this.lastActionIdx]!;
    const target = reward + this.discount * maxNext;
    const delta = target - current;
    row[this.lastActionIdx] = current + this.learningRate * delta;
    this.lastDelta = delta;

    if (this.epsilon > this.epsilonMin) {
      this.epsilon = Math.max(this.epsilonMin, this.epsilon * this.epsilonDecay);
    }
  }

  /**
   * Rework v2 — record an externally-chosen action (typically the mentor's
   * during apprenticeship). Q-learning is naturally off-policy, so we treat
   * the mentor's action as if it were our own: stash the state + action so
   * the next `learn()` updates Q(s, mentor_action) instead of skipping. Same
   * Bellman update path — just sourced from someone else's choice.
   */
  recordExternalAction(action: Action, observation: Observation): void {
    const stateKey = stateKeyOf(observation);
    this.lastStateKey = stateKey;
    this.lastAction = action;
    this.lastActionIdx = indexOfAction(action);
    this.lastObs = observation;
  }

  getInspectionData(): BrainInspectionData {
    const data: BrainInspectionData = { brainType: this.type };
    data.lastAction = this.lastAction;
    if (this.lastPrediction) data.lastPrediction = this.lastPrediction;
    const row = this.lastStateKey ? this.q.get(this.lastStateKey) : undefined;
    const topActions = row
      ? rankActions(row).slice(0, 5).map(([idx, q]) => ({
          action: describeCanonical(idx),
          q: Number(q.toFixed(3)),
        }))
      : [];
    data.detail = {
      stateKey: this.lastStateKey ?? '',
      statesVisited: this.q.size,
      epsilon: Number(this.epsilon.toFixed(3)),
      lastDelta: Number(this.lastDelta.toFixed(3)),
      topActions,
    };
    return data;
  }

  serialize(): BrainSerialisedState {
    const entries: [string, number[]][] = [];
    for (const [k, v] of this.q) entries.push([k, Array.from(v)]);
    const data: SerialisedQLearning = {
      version: 1,
      learningRate: this.learningRate,
      discount: this.discount,
      epsilon: this.epsilon,
      epsilonMin: this.epsilonMin,
      epsilonDecay: this.epsilonDecay,
      entries,
    };
    return { kind: this.type, data };
  }

  restoreFromSerialised(data: SerialisedQLearning): void {
    this.learningRate = data.learningRate;
    this.discount = data.discount;
    this.epsilon = data.epsilon;
    this.q.clear();
    for (const [k, v] of data.entries) this.q.set(k, Float32Array.from(v));
  }

  private getRow(key: string): Float32Array {
    let row = this.q.get(key);
    if (!row) {
      row = new Float32Array(ACTION_DIM);
      this.q.set(key, row);
    }
    return row;
  }

  private pickRandomAvailable(available: readonly Action[]): number {
    // Uniform over the canonical actions that are playable this tick.
    const indices: number[] = [];
    for (let i = 0; i < ACTION_DIM; i++) {
      if (isCanonicalAvailable(i, available)) indices.push(i);
    }
    if (indices.length === 0) return -1;
    return indices[this.rng.nextInt(0, indices.length - 1)]!;
  }
}

/** Build a discrete state key from an observation. Strings are cheap map keys. */
export function stateKeyOf(obs: Observation): string {
  const needs = obs.self.needs;
  // Temperature and precipitation come from tier-gated fields: at Tier 0
  // they're zero. Use tier0Sense bins instead so the Q-table still has
  // meaningful state coverage before the thermometer unlocks. At Tier 1+
  // the numerical temperatureC kicks in with a finer 3-bin split.
  // Tier 0 fallback: use the 5-bin feelsLike directly. Tier 1+ uses the
  // continuous 3-bin temperature split.
  const tempBucket = obs.unlockedTiers.includes(1)
    ? bucketTemp(obs.localWeather.temperatureC)
    : obs.tier0Sense.feelsLike;
  const wetBucket = obs.unlockedTiers.includes(2)
    ? (obs.localWeather.precipitation > 0.2 ? 1 : 0)
    : obs.tier0Sense.isWet;
  const bins = [
    bucket3(needs.food),
    bucket3(needs.water),
    bucket3(needs.warmth),
    bucket2(needs.health),
    bucket2(needs.energy),
    tempBucket,
    wetBucket,
    obs.season,
    obs.inShelter ? 1 : 0,
    obs.terrain,
  ];
  return bins.join('|');
}

function bucket3(v: number): 0 | 1 | 2 {
  if (v < 0.3) return 0;
  if (v < 0.65) return 1;
  return 2;
}

function bucket2(v: number): 0 | 1 {
  return v < 0.4 ? 0 : 1;
}

function bucketTemp(c: number): 0 | 1 | 2 {
  if (c < 5) return 0;
  if (c < 22) return 1;
  return 2;
}

function bestAvailableIndex(row: Float32Array, available: readonly Action[]): number {
  let bestIdx = -1;
  let bestQ = -Infinity;
  for (let i = 0; i < row.length; i++) {
    if (!isCanonicalAvailable(i, available)) continue;
    if (row[i]! > bestQ) {
      bestQ = row[i]!;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function rankActions(row: Float32Array): [number, number][] {
  const pairs: [number, number][] = [];
  for (let i = 0; i < row.length; i++) pairs.push([i, row[i]!]);
  pairs.sort((a, b) => b[1] - a[1]);
  return pairs;
}

function describeCanonical(idx: number): string {
  const a = CANONICAL_ACTIONS[idx];
  if (!a) return `#${idx}`;
  if (a.kind === 'move') return `move(${a.dx},${a.dy})`;
  if (a.kind === 'gather') return `gather-${a.resource}`;
  return a.kind;
}
