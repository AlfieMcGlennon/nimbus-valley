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
  | { kind: 'read_instrument' }
  | { kind: 'repair_building' }
  | { kind: 'use_tool'; tool: string };

export type ActionKind = Action['kind'];

/**
 * Qualitative "bare-eyes" senses always available to every agent, regardless
 * of tech tier. This is the Tier-0 sensory channel — no instruments required.
 *
 * `feelsLike` uses 5 wide, deliberately imprecise bins (sweep4/1). Each bin
 * spans roughly 10°C, so an agent predicting the bin centre gets a 3–5°C
 * baseline error against continuous real temperatures — and that error
 * cannot shrink without a thermometer. This is the floor the tech tree is
 * supposed to lift agents above.
 *
 * Bin boundaries:
 *    0 freezing  — below -2°C
 *    1 cold      — -2 to 8°C
 *    2 mild      — 8 to 16°C
 *    3 warm      — 16 to 24°C
 *    4 hot       — above 24°C
 */
export type FeelsLikeBin = 0 | 1 | 2 | 3 | 4;

export interface Tier0Sense {
  /** 5-bin coarse temperature sensation (see FeelsLikeBin). */
  feelsLike: FeelsLikeBin;
  /** 1 if rain/sleet/snow is currently falling on this tile, 0 otherwise. */
  isWet: 0 | 1;
  /** 1 during the light half of the day cycle, 0 during the dark half. */
  isDay: 0 | 1;
  /** 0=spring, 1=summer, 2=autumn, 3=winter — the coarse season estimate. */
  seasonQuarter: 0 | 1 | 2 | 3;
}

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
  /** Qualitative senses — always populated regardless of tech tier. */
  tier0Sense: Tier0Sense;
  /**
   * Numerical tile weather — tier-gated. Fields are zero-valued sentinel
   * until the corresponding tier unlocks the instrument that measures them:
   *   Tier 1 (thermometer):       temperatureC
   *   Tier 2 (rain gauge + anem): precipitation, windSpeed
   *   Tier 3 (barometer):          pressureAnomalyHpa
   *   Tier 4 (hygrometer):         humidity
   *   Tier 5 (z500/circulation):   z500Anomaly
   * Fields agents can always perceive qualitatively (windDirection, cloudCover)
   * stay populated at Tier 0 — they are what the eye can see of the sky.
   * Brains MUST consult `unlockedTiers` before trusting the numerical fields.
   */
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
   * Top-K most relevant memories for the current observation context,
   * scored by recency + importance + relevance via MemoryStore.retrieve.
   * v2A: brains may consult these for context-sensitive decisions.
   */
  retrievedMemories?: readonly import('@/simulation').MemoryEntry[];
  /**
   * Tier-0 spatial senses: direction to the nearest visible resource of each
   * kind within a fixed sense radius. `null` when nothing is visible. These
   * let even the rule-based brain be goal-seeking, and they form part of the
   * observation vector for learning brains later. The fields are also what
   * Tier 2+ tech tree unlocks will widen (longer radius, more kinds).
   */
  nearby: ResourceHints;
  /**
   * Spatial weather sightings — moving blob systems the agent can see from
   * their current vantage point. Visibility radius is set by the agent's
   * community's tech tree (1 tile at Tier 0, widening with instruments,
   * whole map at omniscience). Empty when the agent has no instruments or
   * no blobs are in range. Sorted by distance ascending.
   */
  nearbyBlobs?: readonly NearbyBlob[];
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

/**
 * Sighting of a single WeatherBlob from the agent's vantage point. Distance,
 * direction, velocity, and type. Visibility radius is gated by the agent's
 * community's tech tree — Tier 0 agents see ~1 tile (only what they stand
 * inside), instruments widen it, satellite tier reveals the whole map. See
 * `blobVisibilityRadius` in SimulationEngine.
 */
export interface NearbyBlob {
  /** WeatherBlob type — 8 kinds mapping to the 4-colour palette. */
  type: import('@/simulation').WeatherBlobType;
  /** Vector from agent to blob centre, in tiles. */
  dx: number;
  dy: number;
  /** Euclidean distance from agent to blob centre, in tiles. */
  distance: number;
  /** Blob velocity at sighting time, in tiles per tick. */
  vx: number;
  vy: number;
  /** Influence radius of the blob (Gaussian sigma proxy). */
  radius: number;
  /** Peak intensity at sighting — useful for ranking threat. */
  intensity: number;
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

  /**
   * Rework v2 — engine calls this when an EXTERNAL action (typically the
   * mentor's during apprenticeship) was taken instead of this brain's own
   * `decideAction`. Brains that can learn off-policy from someone else's
   * choices implement it: PPO does behaviour cloning, Q-learning records
   * the action so `learn()` updates Q(s,a) for the right pair. Brains that
   * don't need it (rule-based, NN supervised forecaster, evolutionary)
   * leave the default no-op.
   */
  recordExternalAction?(action: Action, observation: Observation): void;

  /** Snapshot for the inspector UI. */
  getInspectionData(): BrainInspectionData;

  /** JSON-safe serialise for save/load. */
  serialize(): BrainSerialisedState;
}
