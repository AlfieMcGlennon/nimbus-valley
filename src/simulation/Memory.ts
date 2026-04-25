// Memory — agent associative memory stream (v2A).
//
// Replaces the Phase-1B ring-buffer stub with a full memory stream loosely
// inspired by Stanford Generative Agents' associative_memory.py. Same
// architecture (timestamped log, per-entry importance, retrieval scored on
// recency + relevance + importance) but no LLM dependency — everything is
// rule-based.
//
// The store still exposes the legacy `MemoryStore` API (append, recent,
// toSnapshot, restoreFromSnapshot) so existing call sites keep working.
// New methods (`retrieve`, `score`, `compress`) layer on top.

import type { Action } from '@/brains';
import type { WeatherPrediction } from './WeatherTypes';

/** Entry types — slightly widened from the Phase-1B stub. */
export type MemoryEntryType =
  | 'observation'
  | 'action'
  | 'outcome'
  | 'prediction'
  | 'communication'
  | 'reflection'
  /** A summary entry produced when the stream compresses old low-importance
   *  memories. Carries an aggregated weatherSnapshot + a `note` describing
   *  the cluster ("Days 200-250: routine foraging, mild weather"). */
  | 'summary';

/**
 * Compact weather record stored alongside the entry. Only the fields the
 * agent actually had access to at the time get filled in — Tier 0 entries
 * may have only `feelsLike` even if temperatureC was zero-gated.
 */
export interface MemoryWeatherSnapshot {
  temperatureC?: number;
  precipitation?: number;
  pressureAnomalyHpa?: number;
  windSpeed?: number;
  humidity?: number;
  /** Tier-0 qualitative bin, always populated. */
  feelsLike?: number;
  isWet?: 0 | 1;
  season?: string;
}

export interface MemoryOutcome {
  /** Per-need delta over the tick the entry covers. */
  needDeltas?: Readonly<Partial<Record<'food' | 'warmth' | 'health' | 'water' | 'energy', number>>>;
  /** Combined reward from `Reward.computeReward`. */
  reward?: number;
  /** True when the agent survived the tick. */
  survived?: boolean;
}

export interface MemoryEntry {
  tick: number;
  type: MemoryEntryType;
  /** Importance in [0, 1]. Set by the caller for explicit overrides; the
   *  store auto-fills via `scoreImportance` when omitted. */
  importance?: number;
  /** What weather the agent was sensing at the time. */
  weatherSnapshot?: MemoryWeatherSnapshot;
  /** Action taken on the tick this entry covers. */
  actionTaken?: Action;
  /** Outcome of the action / passive tick. */
  outcome?: MemoryOutcome;
  /** Prediction made at this tick (for the next tick's weather). */
  predictionMade?: WeatherPrediction;
  /** Accuracy of an earlier prediction, scored when reality arrived. */
  predictionAccuracy?: number;
  /** Other agent involved in a communication exchange. */
  communicationWith?: number;
  /** Free-form short note for the inspector. */
  note?: string;

  // ---- Legacy aliases (Phase 1B). Kept so saved games still parse. ----
  action?: Action;
  needDelta?: Readonly<Partial<Record<'food' | 'warmth' | 'health' | 'water' | 'energy', number>>>;
  observedTemperatureC?: number;
  observedPrecipitation?: number;
  prediction?: WeatherPrediction;
}

/** Hard cap on the per-agent stream — beyond this we compress. */
export const MEMORY_CAPACITY = 500;
/** Entries older than this with importance below COMPRESS_IMPORTANCE_THRESHOLD
 *  become candidates for the rolling compress pass. */
export const COMPRESS_AGE_TICKS = 500;
export const COMPRESS_IMPORTANCE_THRESHOLD = 0.3;

/** Retrieval weights — sum to roughly 1.0. */
const W_RECENCY = 0.35;
const W_IMPORTANCE = 0.40;
const W_RELEVANCE = 0.25;

/** Recency decay: half-life in ticks. */
const RECENCY_HALF_LIFE_TICKS = 600;

/**
 * The agent-side memory stream. Append-only with periodic compression.
 * Drops the oldest, lowest-importance entries when capacity is hit.
 */
export class MemoryStore {
  private readonly entries: MemoryEntry[] = [];
  /**
   * Capacity at which the stream starts evicting / compressing. Larger
   * than the Phase-1B 120-entry cap so reflections and pattern detection
   * have something to chew on.
   */
  readonly capacity: number;

  constructor(capacity: number = MEMORY_CAPACITY) {
    this.capacity = capacity;
  }

  /**
   * Append an entry. Importance is computed if not already set on the entry.
   * When capacity is exceeded the lowest-importance entry across the oldest
   * half is dropped.
   */
  append(entry: MemoryEntry): void {
    if (entry.importance === undefined) {
      (entry as MemoryEntry).importance = scoreImportance(entry);
    }
    this.entries.push(entry);
    if (this.entries.length > this.capacity) this.evictOne();
  }

  /** Most recent N entries, oldest-first. If N omitted, returns the full stream. */
  recent(n?: number): readonly MemoryEntry[] {
    if (n === undefined) return this.entries;
    const start = Math.max(0, this.entries.length - n);
    return this.entries.slice(start);
  }

  /**
   * Score every entry against the current observation context and return the
   * top-K. Score = recency * W_RECENCY + importance * W_IMPORTANCE +
   * relevance * W_RELEVANCE — each component normalised to [0, 1].
   *
   * Relevance is a similarity between the current weather snapshot and the
   * memory's snapshot — Euclidean distance on the available numerical
   * fields, inverted to [0, 1].
   */
  retrieve(
    currentTick: number,
    context: MemoryWeatherSnapshot | null,
    k: number,
  ): readonly MemoryEntry[] {
    if (this.entries.length === 0) return [];
    const scored: { entry: MemoryEntry; score: number }[] = [];
    for (const e of this.entries) {
      const recency = Math.exp(-Math.max(0, currentTick - e.tick) / RECENCY_HALF_LIFE_TICKS);
      const relevance = context ? snapshotRelevance(context, e.weatherSnapshot) : 0.5;
      const score =
        W_RECENCY * recency +
        W_IMPORTANCE * (e.importance ?? 0) +
        W_RELEVANCE * relevance;
      scored.push({ entry: e, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, k).map((s) => s.entry);
  }

  /**
   * Compress old, low-importance entries into single summary entries.
   * Called occasionally by the engine; cheap to run. Idempotent. The
   * caller decides when to trigger — there's no internal threshold.
   */
  compress(currentTick: number): void {
    if (this.entries.length === 0) return;
    const cutoffTick = currentTick - COMPRESS_AGE_TICKS;
    // Find runs of low-importance non-summary entries older than cutoff.
    const out: MemoryEntry[] = [];
    let i = 0;
    while (i < this.entries.length) {
      const e = this.entries[i]!;
      if (
        e.tick < cutoffTick &&
        e.type !== 'summary' &&
        (e.importance ?? 0) < COMPRESS_IMPORTANCE_THRESHOLD
      ) {
        // Sweep forward over a contiguous low-importance run.
        let j = i + 1;
        while (
          j < this.entries.length &&
          this.entries[j]!.tick < cutoffTick &&
          this.entries[j]!.type !== 'summary' &&
          (this.entries[j]!.importance ?? 0) < COMPRESS_IMPORTANCE_THRESHOLD &&
          j - i < 80 // bound the run so single summary entries don't get huge
        ) j++;
        if (j - i >= 5) {
          out.push(summariseRun(this.entries.slice(i, j)));
          i = j;
          continue;
        }
      }
      out.push(e);
      i++;
    }
    this.entries.length = 0;
    for (const e of out) this.entries.push(e);
  }

  get size(): number {
    return this.entries.length;
  }

  clear(): void {
    this.entries.length = 0;
  }

  toSnapshot(): MemoryEntry[] {
    return this.entries.map((e) => ({ ...e }));
  }

  restoreFromSnapshot(snap: readonly MemoryEntry[]): void {
    this.entries.length = 0;
    for (const e of snap) {
      // Backfill importance for old saves where it was absent.
      const copy: MemoryEntry = { ...e };
      if (copy.importance === undefined) copy.importance = scoreImportance(copy);
      this.entries.push(copy);
    }
  }

  // ---- Internals ----

  private evictOne(): void {
    // Search the oldest half for the lowest-importance entry; drop it.
    const half = Math.max(1, Math.floor(this.entries.length / 2));
    let worstIdx = 0;
    let worstImp = this.entries[0]!.importance ?? 0;
    for (let i = 1; i < half; i++) {
      const imp = this.entries[i]!.importance ?? 0;
      if (imp < worstImp) { worstImp = imp; worstIdx = i; }
    }
    this.entries.splice(worstIdx, 1);
  }
}

// =====================================================================
// Importance scoring — rule-based table driven by the entry's contents.
// =====================================================================

/**
 * Compute a [0, 1] importance score from an entry. Reasoning:
 * survival events dominate, followed by extreme weather, tech unlocks, and
 * confirmed prediction accuracies (hits or misses both matter — patterns
 * either way are useful for reflection).
 */
export function scoreImportance(e: MemoryEntry): number {
  // Caller-supplied importance wins.
  if (e.importance !== undefined && e.importance >= 0) return e.importance;

  // Survival emergencies — outcome.survived === false implies death.
  if (e.outcome?.survived === false) return 1.0;
  // Critical-need crossing or large negative reward.
  const reward = e.outcome?.reward;
  if (reward !== undefined && reward < -0.4) return 0.95;

  // Reflections, summaries, communications tracked at fixed levels.
  if (e.type === 'reflection') return 0.8;

  // Prediction-accuracy-tagged entries: accurate or wildly wrong both teach.
  if (e.predictionAccuracy !== undefined) {
    if (e.predictionAccuracy > 0.8) return 0.6;
    if (e.predictionAccuracy < 0.3) return 0.6;
    return 0.3;
  }

  // Extreme weather noted in the snapshot — a temperature outside typical
  // bands or precipitation > 0.6.
  const w = e.weatherSnapshot;
  if (w) {
    if ((w.temperatureC !== undefined && (w.temperatureC < -3 || w.temperatureC > 28)) ||
        (w.precipitation !== undefined && w.precipitation > 0.6)) {
      return 0.9;
    }
  }

  // Communications — useful for relationship modelling later.
  if (e.type === 'communication') return 0.4;

  // Routine actions with positive outcome.
  if (e.type === 'action' || e.type === 'outcome') {
    if (reward !== undefined && reward > 0.05) return 0.2;
    return 0.1;
  }

  // Plain observations.
  if (e.type === 'observation') return 0.15;

  return 0.1;
}

// =====================================================================
// Helpers
// =====================================================================

function snapshotRelevance(
  current: MemoryWeatherSnapshot,
  past: MemoryWeatherSnapshot | undefined,
): number {
  if (!past) return 0.0;
  // Euclidean over the variables both snapshots have, with each variable
  // normalised so they contribute on similar scales.
  const components: number[] = [];
  if (current.temperatureC !== undefined && past.temperatureC !== undefined) {
    components.push(Math.abs(current.temperatureC - past.temperatureC) / 30);
  }
  if (current.feelsLike !== undefined && past.feelsLike !== undefined) {
    components.push(Math.abs(current.feelsLike - past.feelsLike) / 4);
  }
  if (current.precipitation !== undefined && past.precipitation !== undefined) {
    components.push(Math.abs(current.precipitation - past.precipitation));
  }
  if (current.season !== undefined && past.season !== undefined) {
    components.push(current.season === past.season ? 0 : 1);
  }
  if (components.length === 0) return 0.0;
  const meanDist = components.reduce((s, x) => s + x, 0) / components.length;
  return Math.max(0, 1 - meanDist);
}

/** Summarise a run of low-importance entries into a single 'summary' entry. */
function summariseRun(run: readonly MemoryEntry[]): MemoryEntry {
  const first = run[0]!;
  const last = run[run.length - 1]!;
  // Aggregate weather averages from the run.
  let tSum = 0, tN = 0;
  let pSum = 0, pN = 0;
  let fSum = 0, fN = 0;
  for (const e of run) {
    const w = e.weatherSnapshot;
    if (!w) continue;
    if (w.temperatureC !== undefined) { tSum += w.temperatureC; tN++; }
    if (w.precipitation !== undefined) { pSum += w.precipitation; pN++; }
    if (w.feelsLike !== undefined) { fSum += w.feelsLike; fN++; }
  }
  const dayStart = Math.floor(first.tick / 12);
  const dayEnd = Math.floor(last.tick / 12);
  const avg: MemoryWeatherSnapshot = {};
  if (tN > 0) avg.temperatureC = tSum / tN;
  if (pN > 0) avg.precipitation = pSum / pN;
  if (fN > 0) avg.feelsLike = fSum / fN;
  return {
    tick: first.tick,
    type: 'summary',
    importance: 0.15,
    weatherSnapshot: avg,
    note: `Days ${dayStart}-${dayEnd}: ${run.length} routine entries.`,
  };
}
