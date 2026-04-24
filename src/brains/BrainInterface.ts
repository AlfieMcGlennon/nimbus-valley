// BrainInterface — the contract every agent brain implements.
//
// Spec references:
// - Section 2.2 (agent brains) — five brain types share one interface
// - Section 3.2.2 (architecture) — the interface shape
// - "Architecture Implications for v1":
//   - item 5: observation vector length is dynamic (grows with tech tier)
//   - item 6: every brain produces a WeatherPrediction each tick, scored
//     against reality (v3 verification seedbed — PredictionTracker in 1B)
//
// Phase 1B ships only RuleBasedBrain behind this interface. 1C adds
// QLearningBrain, PPOBrain, NeuralNetBrain, EvolutionaryBrain. All four
// future brains must implement the methods below without needing the
// interface to change.

import type { WeatherPrediction, WeatherSnapshot } from '@/simulation';
import type { BrainType } from '@/config';
import type { Traits } from '@/data';

/** Spec 2.2 action space. Phase 1B implements a subset; later phases fill in. */
export type Action =
  | { kind: 'rest' }
  | { kind: 'move'; dx: -1 | 0 | 1; dy: -1 | 0 | 1 }
  | { kind: 'gather'; resource: 'food' | 'wood' | 'stone' | 'water' }
  | { kind: 'drink' }
  | { kind: 'eat' }
  | { kind: 'plant' }
  | { kind: 'harvest' }
  | { kind: 'seek_shelter' }
  | { kind: 'build'; building: 'house' | 'farm' | 'storage' | 'well' }
  | { kind: 'share_observation'; targetAgentId: number }
  | { kind: 'research' }
  | { kind: 'use_tool'; tool: string };

export type ActionKind = Action['kind'];

/** What an agent perceives each tick. Grows as tech tiers unlock (future). */
export interface Observation {
  /** Own body state. */
  self: {
    needs: Readonly<{
      food: number;
      warmth: number;
      health: number;
      water: number;
      energy: number;
    }>;
    traits: Traits;
    x: number;
    y: number;
    carrying: Readonly<{ food: number; wood: number; stone: number; water: number }>;
  };
  /** Tier-0 senses — immediate weather felt on the tile. */
  localWeather: WeatherSnapshot;
  /** Whether the agent is currently inside a shelter. */
  inShelter: boolean;
  /** Local terrain classification. */
  terrain: string;
  /** Season at the current tick. */
  season: string;
  /** Current tick for the prediction horizon. */
  tick: number;
  /** Tech tiers unlocked so far — 1B is 0, 1D adds more. Reserved. */
  unlockedTiers: readonly number[];
  /**
   * Tier-0 spatial senses: direction to the nearest visible resource of each
   * kind within a fixed sense radius. `null` when nothing is visible. These
   * let even the rule-based brain be goal-seeking, and they form part of the
   * observation vector for learning brains later. The fields are also what
   * Tier 2+ tech tree unlocks will widen (longer radius, more kinds).
   */
  nearby: ResourceHints;
  /** Room for future extensions. Keeping this field keeps brains
   *  tolerant to observation growth without an interface churn. */
  extensions?: Readonly<Record<string, number>>;
}

/** Direction vector (in tile units) to a nearby resource, plus its distance. */
export interface ResourceHint {
  dx: number;
  dy: number;
  distance: number;
}

export interface ResourceHints {
  food: ResourceHint | null;
  water: ResourceHint | null;
  shelter: ResourceHint | null;
  wood: ResourceHint | null;
  fertileSoil: ResourceHint | null;
  /** Nearest other living agent in the same community, or null. */
  peer: ResourceHint | null;
}

/** Snapshot for inspector UI / exporter. Content varies per brain type. */
export interface BrainInspectionData {
  brainType: BrainType;
  lastAction?: Action;
  lastPrediction?: WeatherPrediction;
  lastPredictionError?: number;
  /** Free-form payload — Q-table slice, policy probs, etc. */
  detail?: Readonly<Record<string, unknown>>;
}

/** Serialised state for save/load. `kind` discriminates brain type for deserialise. */
export interface BrainSerialisedState {
  kind: BrainType;
  data: unknown;
}

export interface BrainInterface {
  readonly type: BrainType;

  /** Note what was just observed. May update internal representations. */
  observe(observation: Observation): void;

  /**
   * Produce a prediction for the next tick's regional weather.
   * Scoring is done externally by PredictionTracker so brains do not need to
   * know how they are being judged.
   */
  predict(forTick: number): WeatherPrediction;

  /** Choose an action from the available set. */
  decideAction(available: readonly Action[]): Action;

  /** Update internal state given (reward, next observation) — RL hook. */
  learn(reward: number, next: Observation): void;

  /** Snapshot for the inspector UI. */
  getInspectionData(): BrainInspectionData;

  /** JSON-safe serialise for save/load. */
  serialize(): BrainSerialisedState;
}
