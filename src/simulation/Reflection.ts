// Reflection — periodic pattern detection over an agent's memory stream.
//
// Inspired by Stanford Generative Agents' reflect.py: when accumulated
// importance crosses a threshold, an agent generates higher-level insights
// from its recent memories. We adapt this without LLM dependency — instead
// we run statistical pattern-matching over the structured MemoryEntry log
// and append "reflection" entries with note text describing the pattern.
//
// Reflections themselves carry importance 0.8 so they survive compression
// and rank near the top of retrieval. The high-importance ones also fire an
// `agent_reflected` event so Chronicle can surface them as narrative beats.

import type { Agent } from './Agent';
import type { EventBus } from './EventBus';
import type { MemoryEntry } from './Memory';

/** How many ticks between reflection cycles per agent. */
export const REFLECTION_INTERVAL_TICKS = 120;
/** How many recent entries the reflection looks back over. */
const REFLECT_WINDOW = 80;
/** Reflections at or above this importance fire a Chronicle hook. */
const CHRONICLE_IMPORTANCE_FLOOR = 0.8;

/**
 * Run a reflection cycle for the agent. Returns the reflection entries
 * appended (mostly used by tests). Caller is responsible for choosing when
 * to call — typically every REFLECTION_INTERVAL_TICKS ticks staggered by
 * agent.id so all agents don't reflect simultaneously.
 */
export function reflectAgent(
  agent: Agent,
  currentTick: number,
  events: EventBus,
): MemoryEntry[] {
  const recent = agent.memory.recent(REFLECT_WINDOW);
  if (recent.length < 20) return [];

  const out: MemoryEntry[] = [];

  // ---- 1. Pressure-falls-precede-rain pattern -----------------------------
  //
  // Look at consecutive entries: did pressure-drop snapshots line up with
  // an actually rainy next-tick observation? Counts how often a falling
  // pressure (pressureAnomalyHpa < -2) precedes precipitation > 0.2 (or
  // isWet=1) in the next observation window.
  const pressureRain = detectPressureRain(recent);
  if (pressureRain && pressureRain.confidence >= 0.6) {
    out.push(makeReflection(currentTick,
      'Pressure drops tend to precede rain.',
      pressureRain.snapshot));
  }

  // ---- 2. Cold near-miss pattern ------------------------------------------
  //
  // Did the agent suffer badly from cold recently? If recent memories
  // include outcome entries with health drops in low-warmth conditions,
  // record the lesson — Commit 6 uses this to bias shelter behaviour.
  const coldNearMiss = detectColdNearMiss(recent);
  if (coldNearMiss) {
    out.push(makeReflection(currentTick,
      'A bitter cold nearly took me — shelter is worth seeking earlier.',
      coldNearMiss.snapshot));
  }

  // ---- 3. Prediction-skill-trend pattern ---------------------------------
  //
  // Has the agent's prediction accuracy improved meaningfully? Compare the
  // first half of the window to the second half.
  const trend = detectPredictionTrend(recent);
  if (trend) {
    const direction = trend.delta > 0 ? 'improving' : 'slipping';
    out.push(makeReflection(currentTick,
      `My forecasts are ${direction}.`,
      undefined,
      0.6));
  }

  // Append everything to the memory stream.
  for (const entry of out) agent.memory.append(entry);

  // Emit the most-interesting reflection so Chronicle can pick it up.
  const headline = out.find((e) => (e.importance ?? 0) >= CHRONICLE_IMPORTANCE_FLOOR);
  if (headline) {
    events.emit({
      type: 'agent_reflected',
      tick: currentTick,
      agentId: agent.id,
      note: headline.note ?? '',
      importance: headline.importance ?? CHRONICLE_IMPORTANCE_FLOOR,
    });
  }

  return out;
}

// =========================================================================
// Pattern detectors
// =========================================================================

interface DetectorResult {
  confidence: number;
  snapshot?: MemoryEntry['weatherSnapshot'];
}

/**
 * Look through recent memories for a co-occurrence between low-pressure
 * snapshots and "wet" outcomes. Returns confidence ≥ 0.6 when the pattern
 * is significant — cheap rule, not a real correlation.
 */
function detectPressureRain(recent: readonly MemoryEntry[]): DetectorResult | null {
  let lowPressureFollowedByRain = 0;
  let lowPressureTotal = 0;
  for (let i = 0; i < recent.length - 1; i++) {
    const e = recent[i]!;
    const next = recent[i + 1]!;
    const ePr = e.weatherSnapshot?.pressureAnomalyHpa;
    if (ePr === undefined) continue;
    if (ePr < -2) {
      lowPressureTotal++;
      const nextPrec = next.weatherSnapshot?.precipitation ?? 0;
      const nextWet = next.weatherSnapshot?.isWet ?? 0;
      if (nextPrec > 0.2 || nextWet === 1) lowPressureFollowedByRain++;
    }
  }
  if (lowPressureTotal < 3) return null;
  const confidence = lowPressureFollowedByRain / lowPressureTotal;
  return { confidence };
}

/**
 * Detect cold near-miss patterns — outcome entries with sharp negative
 * health/warmth deltas in cold-weather snapshots.
 */
function detectColdNearMiss(recent: readonly MemoryEntry[]): DetectorResult | null {
  for (const e of recent) {
    const w = e.weatherSnapshot;
    if (!w) continue;
    const cold = (w.temperatureC !== undefined && w.temperatureC < 2) ||
                 (w.feelsLike !== undefined && w.feelsLike <= 1);
    if (!cold) continue;
    const reward = e.outcome?.reward ?? 0;
    if (reward < -0.3) {
      return { confidence: Math.min(1, -reward), snapshot: w };
    }
  }
  return null;
}

/**
 * Compare first-half vs second-half mean prediction accuracy in the window.
 * Returns a positive delta if accuracy improved meaningfully.
 */
function detectPredictionTrend(recent: readonly MemoryEntry[]): { delta: number } | null {
  const accuracies = recent
    .filter((e) => e.predictionAccuracy !== undefined)
    .map((e) => e.predictionAccuracy!);
  if (accuracies.length < 10) return null;
  const half = Math.floor(accuracies.length / 2);
  const first = mean(accuracies.slice(0, half));
  const second = mean(accuracies.slice(half));
  const delta = second - first;
  if (Math.abs(delta) < 0.15) return null;
  return { delta };
}

function mean(arr: readonly number[]): number {
  if (arr.length === 0) return 0;
  let s = 0;
  for (const v of arr) s += v;
  return s / arr.length;
}

function makeReflection(
  tick: number,
  note: string,
  snapshot?: MemoryEntry['weatherSnapshot'],
  importance = 0.8,
): MemoryEntry {
  const out: MemoryEntry = {
    tick,
    type: 'reflection',
    importance,
    note,
  };
  if (snapshot) out.weatherSnapshot = snapshot;
  return out;
}
