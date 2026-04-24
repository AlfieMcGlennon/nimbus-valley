// Mlp — a small multi-layer perceptron implemented from scratch.
//
// Architecture: input → hidden1 (tanh) → hidden2 (tanh) → output (linear).
// Training: per-sample SGD with MSE loss. For multi-output regression
// (e.g. predicting next-tick weather with 4 outputs) the loss is a sum over
// output dimensions.
//
// Why not TensorFlow.js? For the 64-64 architecture the spec calls for, the
// forward/backward math is about 200 lines of straightforward TypeScript.
// Hand-rolling it avoids a 1 MB+ runtime dependency, keeps the bundle lean,
// and makes save/load trivial because weights are plain Float32Array slabs.
// The shape of this class — forward(x), trainStep(x, target, lr), serialize,
// restore — would let us swap to tfjs in a later phase without touching the
// brains that use it.

import type { Rng } from '@/utils';

/** Xavier/Glorot uniform init range for a layer of `fanIn` inputs. */
function xavierRange(fanIn: number): number {
  return Math.sqrt(6 / (fanIn + 1));
}

export interface MlpConfig {
  input: number;
  hidden1: number;
  hidden2: number;
  output: number;
}

export interface MlpSnapshot {
  config: MlpConfig;
  w1: number[];
  b1: number[];
  w2: number[];
  b2: number[];
  w3: number[];
  b3: number[];
}

export class Mlp {
  readonly config: MlpConfig;

  // Weights stored row-major: w[i][j] = weights from input i to output j,
  // flattened as flatIdx = i * outputDim + j.
  private w1: Float32Array; // input × hidden1
  private b1: Float32Array; // hidden1
  private w2: Float32Array; // hidden1 × hidden2
  private b2: Float32Array; // hidden2
  private w3: Float32Array; // hidden2 × output
  private b3: Float32Array; // output

  // Scratch buffers, reused every forward pass.
  private h1 = new Float32Array(0);
  private h2 = new Float32Array(0);
  private out = new Float32Array(0);

  constructor(config: MlpConfig, rng: Rng) {
    this.config = config;
    this.w1 = new Float32Array(config.input * config.hidden1);
    this.b1 = new Float32Array(config.hidden1);
    this.w2 = new Float32Array(config.hidden1 * config.hidden2);
    this.b2 = new Float32Array(config.hidden2);
    this.w3 = new Float32Array(config.hidden2 * config.output);
    this.b3 = new Float32Array(config.output);

    this.initLayer(this.w1, config.input, rng);
    this.initLayer(this.w2, config.hidden1, rng);
    this.initLayer(this.w3, config.hidden2, rng);
    // Biases start at zero.

    this.h1 = new Float32Array(config.hidden1);
    this.h2 = new Float32Array(config.hidden2);
    this.out = new Float32Array(config.output);
  }

  private initLayer(w: Float32Array, fanIn: number, rng: Rng): void {
    const r = xavierRange(fanIn);
    for (let i = 0; i < w.length; i++) w[i] = rng.nextFloat(-r, r);
  }

  forward(x: Float32Array): Float32Array {
    if (x.length !== this.config.input) {
      throw new Error(`Mlp.forward: expected ${this.config.input} inputs, got ${x.length}`);
    }
    matvec(this.w1, x, this.b1, this.h1, this.config.input, this.config.hidden1);
    tanhInPlace(this.h1);
    matvec(this.w2, this.h1, this.b2, this.h2, this.config.hidden1, this.config.hidden2);
    tanhInPlace(this.h2);
    matvec(this.w3, this.h2, this.b3, this.out, this.config.hidden2, this.config.output);
    return this.out;
  }

  /**
   * Single SGD step on a (x, target) pair with MSE loss. Returns the scalar
   * loss for the caller to track.
   */
  trainStep(x: Float32Array, target: Float32Array, lr: number): number {
    const y = this.forward(x);
    if (target.length !== y.length) {
      throw new Error(`Mlp.trainStep: target length ${target.length} != output ${y.length}`);
    }
    // dL/dy = 2 (y - t) for MSE.
    const dOut = new Float32Array(y.length);
    let loss = 0;
    for (let i = 0; i < y.length; i++) {
      const e = y[i]! - target[i]!;
      loss += e * e;
      dOut[i] = 2 * e;
    }
    loss /= y.length;
    this.backwardFromOutputGrad(x, dOut, lr);
    return loss;
  }

  /**
   * Lower-level hook: given an input x (already passed through forward) and
   * the gradient of loss with respect to the MLP's output, apply one SGD step.
   * Used by PPOBrain where the output gradient comes from the clipped
   * surrogate objective rather than from an MSE target.
   *
   * PRECONDITION: `forward(x)` must have been called immediately before this
   * so that the hidden activations `h1` and `h2` reflect this input. The PPO
   * code enforces that by re-running forward() for each sample.
   */
  backwardFromOutputGrad(x: Float32Array, dOut: Float32Array, lr: number): void {
    if (x.length !== this.config.input) throw new Error('backward: input size mismatch');
    if (dOut.length !== this.config.output) throw new Error('backward: dOut size mismatch');

    // Backprop through the linear output layer: dH2 = dOut · w3^T.
    const dH2 = new Float32Array(this.config.hidden2);
    for (let h = 0; h < this.config.hidden2; h++) {
      let s = 0;
      for (let o = 0; o < this.config.output; o++) {
        s += dOut[o]! * this.w3[h * this.config.output + o]!;
      }
      dH2[h] = s;
    }
    for (let h = 0; h < this.config.hidden2; h++) {
      for (let o = 0; o < this.config.output; o++) {
        const grad = dOut[o]! * this.h2[h]!;
        this.w3[h * this.config.output + o]! -= lr * grad;
      }
    }
    for (let o = 0; o < this.config.output; o++) this.b3[o]! -= lr * dOut[o]!;

    const dPre2 = new Float32Array(this.config.hidden2);
    for (let h = 0; h < this.config.hidden2; h++) {
      dPre2[h] = dH2[h]! * (1 - this.h2[h]! * this.h2[h]!);
    }

    const dH1 = new Float32Array(this.config.hidden1);
    for (let h = 0; h < this.config.hidden1; h++) {
      let s = 0;
      for (let o = 0; o < this.config.hidden2; o++) {
        s += dPre2[o]! * this.w2[h * this.config.hidden2 + o]!;
      }
      dH1[h] = s;
    }
    for (let h = 0; h < this.config.hidden1; h++) {
      for (let o = 0; o < this.config.hidden2; o++) {
        const grad = dPre2[o]! * this.h1[h]!;
        this.w2[h * this.config.hidden2 + o]! -= lr * grad;
      }
    }
    for (let o = 0; o < this.config.hidden2; o++) this.b2[o]! -= lr * dPre2[o]!;

    const dPre1 = new Float32Array(this.config.hidden1);
    for (let h = 0; h < this.config.hidden1; h++) {
      dPre1[h] = dH1[h]! * (1 - this.h1[h]! * this.h1[h]!);
    }
    for (let i = 0; i < this.config.input; i++) {
      for (let o = 0; o < this.config.hidden1; o++) {
        const grad = dPre1[o]! * x[i]!;
        this.w1[i * this.config.hidden1 + o]! -= lr * grad;
      }
    }
    for (let o = 0; o < this.config.hidden1; o++) this.b1[o]! -= lr * dPre1[o]!;
  }

  toSnapshot(): MlpSnapshot {
    return {
      config: { ...this.config },
      w1: Array.from(this.w1),
      b1: Array.from(this.b1),
      w2: Array.from(this.w2),
      b2: Array.from(this.b2),
      w3: Array.from(this.w3),
      b3: Array.from(this.b3),
    };
  }

  restoreFromSnapshot(snap: MlpSnapshot): void {
    if (
      snap.config.input !== this.config.input ||
      snap.config.hidden1 !== this.config.hidden1 ||
      snap.config.hidden2 !== this.config.hidden2 ||
      snap.config.output !== this.config.output
    ) {
      throw new Error('Mlp.restoreFromSnapshot: config mismatch');
    }
    this.w1.set(snap.w1);
    this.b1.set(snap.b1);
    this.w2.set(snap.w2);
    this.b2.set(snap.b2);
    this.w3.set(snap.w3);
    this.b3.set(snap.b3);
  }
}

/** y = W^T * x + b. W is inputDim × outputDim row-major (W[i * outputDim + o]). */
function matvec(
  w: Float32Array,
  x: Float32Array,
  b: Float32Array,
  y: Float32Array,
  inputDim: number,
  outputDim: number,
): void {
  for (let o = 0; o < outputDim; o++) {
    let s = b[o]!;
    for (let i = 0; i < inputDim; i++) {
      s += x[i]! * w[i * outputDim + o]!;
    }
    y[o] = s;
  }
}

function tanhInPlace(v: Float32Array): void {
  for (let i = 0; i < v.length; i++) v[i] = Math.tanh(v[i]!);
}
