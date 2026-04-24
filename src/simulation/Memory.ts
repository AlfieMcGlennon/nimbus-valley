// Memory — a bounded ring buffer of recent experiences per agent.
//
// This is the Phase 1B stub for what becomes MemoryStream in v2A. The
// public surface is deliberately minimal (append, recent, clear, snapshot)
// so that replacing the implementation with the full Stanford-inspired
// importance-scored retrieval store is a drop-in change.
//
// Each entry captures what was observed, what was done, and what happened.
// v2A will add importance scoring, reflection, and similarity retrieval —
// none of which need to exist for the interface to be stable.

import type { Action } from '@/brains';
import type { WeatherPrediction } from './WeatherTypes';

export type MemoryEntryType =
  | 'observation'
  | 'action'
  | 'outcome'
  | 'prediction'
  | 'communication';

export interface MemoryEntry {
  tick: number;
  type: MemoryEntryType;
  /** Compact, JSON-safe payload. One of the optional fields below is set. */
  action?: Action;
  needDelta?: Readonly<Partial<Record<'food' | 'warmth' | 'health' | 'water' | 'energy', number>>>;
  observedTemperatureC?: number;
  observedPrecipitation?: number;
  prediction?: WeatherPrediction;
  communicationWith?: number;
  /** Free-form short note. Kept tiny; the inspector renders this verbatim. */
  note?: string;
}

const DEFAULT_CAPACITY = 120;

export class MemoryStore {
  private readonly entries: MemoryEntry[] = [];
  readonly capacity: number;

  constructor(capacity: number = DEFAULT_CAPACITY) {
    this.capacity = capacity;
  }

  append(entry: MemoryEntry): void {
    this.entries.push(entry);
    while (this.entries.length > this.capacity) this.entries.shift();
  }

  /** Most recent N entries, oldest first. If N omitted, returns the full buffer. */
  recent(n?: number): readonly MemoryEntry[] {
    if (n === undefined) return this.entries;
    const start = Math.max(0, this.entries.length - n);
    return this.entries.slice(start);
  }

  get size(): number {
    return this.entries.length;
  }

  clear(): void {
    this.entries.length = 0;
  }

  toSnapshot(): MemoryEntry[] {
    // Deep-ish copy — entries hold primitives and plain objects.
    return this.entries.map((e) => ({ ...e }));
  }

  restoreFromSnapshot(snap: readonly MemoryEntry[]): void {
    this.entries.length = 0;
    for (const e of snap) this.entries.push({ ...e });
  }
}
