import { describe, it, expect } from 'vitest';

import { MemoryStore, scoreImportance, type MemoryEntry } from '@/simulation';

describe('MemoryStream (v2A)', () => {
  it('auto-fills importance on append using rule-based scoring', () => {
    const m = new MemoryStore();
    m.append({ tick: 0, type: 'observation' });
    m.append({
      tick: 1,
      type: 'outcome',
      outcome: { survived: false },
    });
    const entries = m.recent();
    expect(entries[0]!.importance).toBeGreaterThan(0);
    expect(entries[1]!.importance).toBe(1.0); // death event
  });

  it('importance scoring: extreme weather > routine action', () => {
    const extreme: MemoryEntry = {
      tick: 0,
      type: 'observation',
      weatherSnapshot: { temperatureC: -10 },
    };
    const routine: MemoryEntry = {
      tick: 1,
      type: 'action',
    };
    expect(scoreImportance(extreme)).toBeGreaterThan(scoreImportance(routine));
  });

  it('retrieval ranks high-importance + relevant memories first', () => {
    const m = new MemoryStore();
    // Old, low-importance routine memory.
    m.append({ tick: 10, type: 'action' });
    // High-importance survival memory in a similar weather context.
    m.append({
      tick: 50,
      type: 'outcome',
      importance: 0.95,
      weatherSnapshot: { temperatureC: -2, season: 'winter' },
    });
    // Recent but unrelated memory.
    m.append({
      tick: 200,
      type: 'observation',
      weatherSnapshot: { temperatureC: 25, season: 'summer' },
    });

    const top = m.retrieve(220, { temperatureC: -1, season: 'winter' }, 1);
    // The cold-winter survival memory should rank top against a winter
    // context, even though it's older than the summer observation.
    expect(top[0]!.tick).toBe(50);
  });

  it('compress folds runs of old low-importance entries into summary entries', () => {
    const m = new MemoryStore(50);
    // Pad with 30 routine low-importance entries far in the past.
    for (let i = 0; i < 30; i++) {
      m.append({ tick: i * 2, type: 'action' });
    }
    // Add a high-importance recent reflection.
    m.append({ tick: 2000, type: 'reflection', importance: 0.9, note: 'Pattern X' });
    m.compress(2000);
    const entries = m.recent();
    // The 30 old routine entries collapsed into one summary; the reflection
    // remains.
    const summaries = entries.filter((e) => e.type === 'summary');
    const reflections = entries.filter((e) => e.type === 'reflection');
    expect(summaries.length).toBeGreaterThan(0);
    expect(reflections.length).toBe(1);
  });

  it('snapshot round-trip preserves importance', () => {
    const m = new MemoryStore();
    m.append({ tick: 1, type: 'reflection', importance: 0.85, note: 'a pattern' });
    const snap = JSON.parse(JSON.stringify(m.toSnapshot()));
    const m2 = new MemoryStore();
    m2.restoreFromSnapshot(snap);
    const e = m2.recent()[0]!;
    expect(e.importance).toBe(0.85);
    expect(e.note).toBe('a pattern');
  });
});
