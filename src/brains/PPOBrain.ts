// PPOBrain — actor-critic with a clipped surrogate objective.
//
// Architecture (per spec 2.2): small MLP for the actor (OBS_DIM → 64 → 64 →
// ACTION_DIM logits, softmax policy) and a separate MLP for the critic
// (OBS_DIM → 64 → 64 → 1 scalar value).
//
// Training cycle:
//   - Every tick, the brain logs (obs, action_idx, logprob_old, value, reward)
//     into a per-agent rollout buffer.
//   - When the buffer reaches `rolloutSize` samples, we compute returns
//     (R_t = sum_{k>=t} γ^{k-t} r_k bootstrapped with V(s_T)) and advantages
//     A_t = R_t - V(s_t), then run K mini-epochs of PPO updates: for each
//     sample, a gradient step on the clipped surrogate loss
//         L_actor = -min(r·A, clip(r, 1-ε, 1+ε)·A) - β·H[π(s)]
//     and on the value MSE loss for the critic.
//   - The buffer then resets.
//
// Notes:
//   - Gradient on actor logits for the clipped surrogate is computed in
//     closed form: dL/dlogit_i = (π_i - 1_{a=i}) · surrogate_factor, where
//     surrogate_factor is the PPO clipping gate (A when ratio inside the
//     clip band, 0 when outside and clipped).
//   - Entropy bonus uses dH/dlogit_i = π_i (log π_i - H). β kept small so
//     entropy does not overwhelm the signal.
//   - Only the taken action contributes to the surrogate gradient; entropy
//     contributes over all actions.

import { Mlp, type MlpSnapshot } from './nn/Mlp';
import { OBS_DIM, encodeObservation } from './encoding';
import { tierAwarePersistenceForecast } from './tierAwarePredict';
import {
  ACTION_DIM,
  CANONICAL_ACTIONS,
  isCanonicalAvailable,
  pickBestAvailable,
} from './actionCanon';
import type {
  Action,
  BrainInspectionData,
  BrainInterface,
  BrainSerialisedState,
  Observation,
} from './BrainInterface';
import type { WeatherPrediction } from '@/simulation';
import { mulberry32, type Rng } from '@/utils';

export interface PPOInit {
  rng?: Rng;
  rolloutSize?: number;
  updateEpochs?: number;
  clipEps?: number;
  entropyBeta?: number;
  actorLr?: number;
  criticLr?: number;
  gamma?: number;
}

interface PPOSample {
  obs: Float32Array;
  actionIdx: number;
  logprobOld: number;
  valueOld: number;
  reward: number;
  available: boolean[];
}

interface SerialisedPPO {
  version: 1;
  actor: MlpSnapshot;
  critic: MlpSnapshot;
  rolloutSize: number;
  updateEpochs: number;
  clipEps: number;
  entropyBeta: number;
  actorLr: number;
  criticLr: number;
  gamma: number;
}

export class PPOBrain implements BrainInterface {
  readonly type = 'ppo' as const;

  private readonly rng: Rng;
  private readonly actor: Mlp;
  private readonly critic: Mlp;

  private readonly rolloutSize: number;
  private readonly updateEpochs: number;
  private readonly clipEps: number;
  private readonly entropyBeta: number;
  private readonly actorLr: number;
  private readonly criticLr: number;
  private readonly gamma: number;

  private buffer: PPOSample[] = [];

  private lastObs: Observation | null = null;
  private lastEncoded: Float32Array | null = null;
  private lastAvailabilityMask: boolean[] = [];
  private lastPolicy: Float32Array = new Float32Array(ACTION_DIM);
  private lastValue = 0;
  private lastActionIdx = -1;
  private lastLogprob = 0;
  private lastAction: Action = { kind: 'rest' };
  private lastPrediction: WeatherPrediction | null = null;
  private lastLoss = 0;
  private updatesRun = 0;

  constructor(init: PPOInit = {}) {
    this.rng = init.rng ?? mulberry32(1);
    this.actor = new Mlp(
      { input: OBS_DIM, hidden1: 64, hidden2: 64, output: ACTION_DIM },
      this.rng,
    );
    this.critic = new Mlp(
      { input: OBS_DIM, hidden1: 64, hidden2: 64, output: 1 },
      this.rng.fork(0xcafe_b0),
    );
    this.rolloutSize = init.rolloutSize ?? 32;
    this.updateEpochs = init.updateEpochs ?? 3;
    this.clipEps = init.clipEps ?? 0.2;
    this.entropyBeta = init.entropyBeta ?? 0.01;
    this.actorLr = init.actorLr ?? 0.002;
    this.criticLr = init.criticLr ?? 0.005;
    this.gamma = init.gamma ?? 0.97;
  }

  observe(observation: Observation): void {
    this.lastObs = observation;
    const enc = encodeObservation(observation);
    this.lastEncoded = Float32Array.from(enc);
    const logits = this.actor.forward(this.lastEncoded);
    this.lastPolicy = softmax(Float32Array.from(logits));
    const v = this.critic.forward(this.lastEncoded);
    this.lastValue = v[0]!;
  }

  predict(forTick: number): WeatherPrediction {
    // PPO doesn't forecast; use the shared tier-aware persistence forecast so
    // Tier 0 agents fall back to the feelsLike bin centre rather than reading
    // the zeroed numerical slot.
    const prediction = tierAwarePersistenceForecast(this.lastObs, forTick, 0.2);
    this.lastPrediction = prediction;
    return prediction;
  }

  decideAction(available: readonly Action[]): Action {
    if (!this.lastObs || !this.lastEncoded) {
      return available[0] ?? { kind: 'rest' };
    }
    const mask: boolean[] = [];
    for (let i = 0; i < ACTION_DIM; i++) mask.push(isCanonicalAvailable(i, available));
    this.lastAvailabilityMask = mask;

    // Sample from the policy restricted to available actions.
    const masked = maskPolicy(this.lastPolicy, mask);
    if (masked.every((p) => p === 0)) {
      const fb = pickBestAvailable(this.lastPolicy, available);
      this.lastAction = fb;
      this.lastActionIdx = -1;
      return fb;
    }
    const idx = sampleFrom(masked, this.rng);
    this.lastActionIdx = idx;
    this.lastLogprob = Math.log(Math.max(1e-9, this.lastPolicy[idx]!));
    this.lastAction = CANONICAL_ACTIONS[idx]!;
    return this.lastAction;
  }

  learn(reward: number, _next: Observation): void {
    if (!this.lastEncoded || this.lastActionIdx < 0) return;
    // Push the sample into the rollout buffer.
    this.buffer.push({
      obs: this.lastEncoded,
      actionIdx: this.lastActionIdx,
      logprobOld: this.lastLogprob,
      valueOld: this.lastValue,
      reward,
      available: this.lastAvailabilityMask.slice(),
    });
    if (this.buffer.length >= this.rolloutSize) {
      this.runPPOUpdate();
      this.buffer.length = 0;
      this.updatesRun++;
    }
  }

  /**
   * Rework v2 — behaviour cloning from a mentor action. PPO's on-policy
   * rollouts won't fill during apprenticeship (decideAction isn't called),
   * so without this hook the actor network would never train. We run a
   * single supervised step on the actor: cross-entropy loss against the
   * mentor's one-hot action. Gradient on logits = softmax(logits) − one_hot.
   * The critic gets no signal here — that's fine, it picks up rewards
   * during off-mentor play later. Also stash the action in our own state
   * so any subsequent rollout/inspector reads see the action taken.
   */
  recordExternalAction(action: Action, observation: Observation): void {
    const enc = Float32Array.from(encodeObservation(observation));
    const actionIdx = (() => {
      // Match Action to canonical index; -1 if not canonical (non-canonical
      // actions like research/read_instrument don't have a logit slot).
      for (let i = 0; i < CANONICAL_ACTIONS.length; i++) {
        const c = CANONICAL_ACTIONS[i]!;
        if (c.kind !== action.kind) continue;
        if (c.kind === 'move' && action.kind === 'move') {
          if (c.dx === action.dx && c.dy === action.dy) return i;
        } else if (c.kind === 'gather' && action.kind === 'gather') {
          if (c.resource === action.resource) return i;
        } else if (c.kind === 'build' && action.kind === 'build') {
          if (c.building === action.building) return i;
        } else {
          return i;
        }
      }
      return -1;
    })();
    if (actionIdx < 0) {
      // Non-canonical mentor action (e.g. research). Skip the BC step but
      // still mark the action so inspection reads it.
      this.lastAction = action;
      return;
    }
    // Forward → softmax → cross-entropy gradient → backward.
    const logits = this.actor.forward(enc);
    const probs = softmax(Float32Array.from(logits));
    const dLogits = new Float32Array(ACTION_DIM);
    for (let i = 0; i < ACTION_DIM; i++) {
      dLogits[i] = probs[i]! - (i === actionIdx ? 1 : 0);
    }
    this.actor.backwardFromOutputGrad(enc, dLogits, this.actorLr);
    // Update our own state so the inspector + subsequent learn() see this.
    this.lastEncoded = enc;
    this.lastObs = observation;
    this.lastPolicy = probs;
    this.lastAction = action;
    this.lastActionIdx = actionIdx;
    this.lastLogprob = Math.log(Math.max(1e-9, probs[actionIdx]!));
  }

  getInspectionData(): BrainInspectionData {
    const data: BrainInspectionData = { brainType: this.type };
    data.lastAction = this.lastAction;
    if (this.lastPrediction) data.lastPrediction = this.lastPrediction;
    // Top-5 action probabilities.
    const probs = this.lastPolicy;
    const idx: number[] = [];
    for (let i = 0; i < probs.length; i++) idx.push(i);
    idx.sort((a, b) => probs[b]! - probs[a]!);
    const top = [];
    for (let k = 0; k < Math.min(5, idx.length); k++) {
      const i = idx[k]!;
      top.push({
        action: describeCanonical(i),
        prob: Number(probs[i]!.toFixed(3)),
      });
    }
    data.detail = {
      stateValue: Number(this.lastValue.toFixed(3)),
      bufferSize: this.buffer.length,
      updatesRun: this.updatesRun,
      lastLoss: Number(this.lastLoss.toFixed(4)),
      topActions: top,
    };
    return data;
  }

  serialize(): BrainSerialisedState {
    const data: SerialisedPPO = {
      version: 1,
      actor: this.actor.toSnapshot(),
      critic: this.critic.toSnapshot(),
      rolloutSize: this.rolloutSize,
      updateEpochs: this.updateEpochs,
      clipEps: this.clipEps,
      entropyBeta: this.entropyBeta,
      actorLr: this.actorLr,
      criticLr: this.criticLr,
      gamma: this.gamma,
    };
    return { kind: this.type, data };
  }

  restoreFromSerialised(data: SerialisedPPO): void {
    this.actor.restoreFromSnapshot(data.actor);
    this.critic.restoreFromSnapshot(data.critic);
  }

  // --------------------------------------------------------------------
  // PPO update — computes advantages from the rollout buffer and runs K
  // mini-epochs of actor/critic gradient steps.

  private runPPOUpdate(): void {
    const samples = this.buffer;
    const N = samples.length;
    // Bootstrap the final return with the critic's current value estimate of
    // the last state (the "next state" for the last sample).
    const returns = new Float32Array(N);
    let running = samples[N - 1]!.valueOld;
    for (let t = N - 1; t >= 0; t--) {
      running = samples[t]!.reward + this.gamma * running;
      returns[t] = running;
    }
    // Advantage = return - value estimate at that step.
    const advantages = new Float32Array(N);
    let advMean = 0;
    for (let t = 0; t < N; t++) {
      advantages[t] = returns[t]! - samples[t]!.valueOld;
      advMean += advantages[t]!;
    }
    advMean /= N;
    let advVar = 0;
    for (let t = 0; t < N; t++) advVar += (advantages[t]! - advMean) ** 2;
    advVar /= N;
    const advStd = Math.sqrt(advVar) + 1e-6;
    // Normalise advantages for training stability.
    for (let t = 0; t < N; t++) advantages[t] = (advantages[t]! - advMean) / advStd;

    let lossSum = 0;
    for (let epoch = 0; epoch < this.updateEpochs; epoch++) {
      // Shuffled index order.
      const order = shuffledIndices(N, this.rng);
      for (const t of order) {
        const s = samples[t]!;
        // Re-run forward pass so the MLP's hidden activations reflect this
        // input (backwardFromOutputGrad reads them).
        const logits = this.actor.forward(s.obs);
        const probs = softmax(Float32Array.from(logits));
        const aidx = s.actionIdx;
        const newLogprob = Math.log(Math.max(1e-9, probs[aidx]!));
        const ratio = Math.exp(newLogprob - s.logprobOld);
        const adv = advantages[t]!;

        // Clipped surrogate factor: 0 if the clip is active and would make
        // the objective worse (i.e. update is pushing in the wrong direction
        // beyond the clip band), else adv.
        let factor = adv;
        if (adv > 0 && ratio > 1 + this.clipEps) factor = 0;
        if (adv < 0 && ratio < 1 - this.clipEps) factor = 0;

        // Policy gradient on logits: grad of −factor·log π(a) wrt logits:
        //   dL/dlogit_i = factor · (π_i − 1_{i==a})
        // (Standard softmax cross-entropy gradient with a multiplier.)
        const dLogits = new Float32Array(ACTION_DIM);
        for (let i = 0; i < ACTION_DIM; i++) {
          dLogits[i] = factor * (probs[i]! - (i === aidx ? 1 : 0));
        }

        // Entropy bonus: H = -Σ π log π. dH/dlogit_i = π_i (H + log π_i)…
        // Simpler equivalent: dH/dlogit_i = π_i (−log π_i) − π_i · H.
        // We MAXIMISE entropy, so subtract β·dH from dL.
        let entropy = 0;
        for (let i = 0; i < ACTION_DIM; i++) {
          if (probs[i]! > 0) entropy -= probs[i]! * Math.log(probs[i]!);
        }
        for (let i = 0; i < ACTION_DIM; i++) {
          const logp = Math.log(Math.max(1e-9, probs[i]!));
          const dH = probs[i]! * (-logp - entropy);
          dLogits[i]! -= this.entropyBeta * dH;
        }

        this.actor.backwardFromOutputGrad(s.obs, dLogits, this.actorLr);

        // Critic update: MSE against returns[t].
        this.critic.forward(s.obs);
        const vTarget = new Float32Array([returns[t]!]);
        const vLoss = this.critic.trainStep(s.obs, vTarget, this.criticLr);
        lossSum += vLoss;
      }
    }
    this.lastLoss = lossSum / Math.max(1, N * this.updateEpochs);
  }
}

// --------------------------------------------------------------------
// Helpers

function softmax(logits: Float32Array): Float32Array {
  const out = new Float32Array(logits.length);
  let max = logits[0]!;
  for (let i = 1; i < logits.length; i++) if (logits[i]! > max) max = logits[i]!;
  let sum = 0;
  for (let i = 0; i < logits.length; i++) {
    out[i] = Math.exp(logits[i]! - max);
    sum += out[i]!;
  }
  const inv = 1 / Math.max(1e-9, sum);
  for (let i = 0; i < out.length; i++) out[i]! *= inv;
  return out;
}

function maskPolicy(policy: Float32Array, mask: readonly boolean[]): Float32Array {
  const out = new Float32Array(policy.length);
  let sum = 0;
  for (let i = 0; i < policy.length; i++) {
    out[i] = mask[i] ? policy[i]! : 0;
    sum += out[i]!;
  }
  if (sum <= 0) return out;
  const inv = 1 / sum;
  for (let i = 0; i < out.length; i++) out[i]! *= inv;
  return out;
}

function sampleFrom(probs: Float32Array, rng: Rng): number {
  const r = rng.next();
  let cum = 0;
  for (let i = 0; i < probs.length; i++) {
    cum += probs[i]!;
    if (r < cum) return i;
  }
  return probs.length - 1;
}

function shuffledIndices(n: number, rng: Rng): number[] {
  const arr: number[] = [];
  for (let i = 0; i < n; i++) arr.push(i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng.nextInt(0, i);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function describeCanonical(idx: number): string {
  const a = CANONICAL_ACTIONS[idx];
  if (!a) return `#${idx}`;
  if (a.kind === 'move') return `move(${a.dx},${a.dy})`;
  if (a.kind === 'gather') return `gather-${a.resource}`;
  return a.kind;
}
