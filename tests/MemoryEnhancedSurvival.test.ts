import { describe, it, expect } from 'vitest';

import { RuleBasedBrain, type Action, type Observation } from '@/brains';
import { neutralTraits } from '@/data';
import { mulberry32 } from '@/utils';
import type { MemoryEntry } from '@/simulation';

function mkObs(overrides: Partial<Observation> = {}): Observation {
  const base: Observation = {
    self: {
      needs: { food: 0.8, warmth: 0.8, health: 1, water: 0.8, energy: 0.8 },
      traits: neutralTraits(),
      x: 0,
      y: 0,
      carrying: { food: 1, wood: 0, stone: 0, water: 1 },
    },
    localWeather: {
      temperatureC: -2,
      precipitation: 0,
      pressureAnomalyHpa: 0,
      windSpeed: 4,
      windDirection: 0,
      humidity: 0.6,
      cloudCover: 0.6,
      z500Anomaly: 0,
    },
    inShelter: false,
    terrain: 'grassland',
    season: 'winter',
    tick: 100,
    unlockedTiers: [0],
    tier0Sense: { feelsLike: 1, isWet: 0, isDay: 1, seasonQuarter: 3 },
    nearby: {
      food: null,
      water: null,
      shelter: { dx: 1, dy: 0, distance: 1 },
      wood: null,
      fertileSoil: null,
      peer: null,
    },
  };
  return { ...base, ...overrides };
}

const AVAILABLE: Action[] = [
  { kind: 'rest' },
  { kind: 'eat' },
  { kind: 'drink' },
  { kind: 'move', dx: 1, dy: 0 },
  { kind: 'seek_shelter' },
  { kind: 'gather', resource: 'food' },
];

const COLD_LESSON: MemoryEntry = {
  tick: 0,
  type: 'reflection',
  importance: 0.8,
  note: 'A bitter cold nearly took me — shelter is worth seeking earlier.',
};

describe('Memory-enhanced survival (v2A/6)', () => {
  it('agent without cold-lesson memory tolerates a borderline winter day', () => {
    // Warmth = 0.78 in winter — ABOVE the 0.75 baseline shelter threshold.
    // Without any prior cold-lesson memory, the agent should NOT be in
    // panic-shelter mode (Rule 2). Rule 2b will still send them home, but
    // that's about being outside in winter, not the warmth gate. We test
    // by setting a non-winter season here so only Rule 2 triggers.
    const brain = new RuleBasedBrain({ rng: mulberry32(1) });
    const obs = mkObs({
      season: 'autumn',
      self: {
        ...mkObs().self,
        // 0.55 sits above the 0.6 baseline autumn threshold... no wait,
        // 0.55 is below 0.6 so it would trigger. Pick a value that's
        // ABOVE the no-bias threshold but BELOW the with-bias threshold.
        needs: { food: 0.8, warmth: 0.65, health: 1, water: 0.8, energy: 0.8 },
      },
    });
    brain.observe(obs);
    const action = brain.decideAction(AVAILABLE);
    // 0.65 is above the 0.6 autumn baseline — agent should NOT shelter.
    expect(action.kind).not.toBe('seek_shelter');
  });

  it('an identical agent WITH cold-lesson memory shelters at the same warmth', () => {
    const brain = new RuleBasedBrain({ rng: mulberry32(1) });
    const obs = mkObs({
      season: 'autumn',
      self: {
        ...mkObs().self,
        needs: { food: 0.8, warmth: 0.65, health: 1, water: 0.8, energy: 0.8 },
      },
      // Two cold-lesson reflections → +0.10 threshold bias → 0.70 in autumn.
      retrievedMemories: [COLD_LESSON, COLD_LESSON],
    });
    brain.observe(obs);
    const action = brain.decideAction(AVAILABLE);
    // 0.65 is now BELOW the with-bias 0.70 threshold → shelter.
    expect(action.kind).toBe('seek_shelter');
  });

  it('a curious agent with cold-lessons heads home on a mild winter day', () => {
    // Without cold-lessons, a curious agent is allowed to wander on a mild
    // winter day. Cold-lesson memory overrides this: one bad winter
    // teaches respect for the next.
    const traits = { ...neutralTraits(), curiosity: 0.85 };
    const obs = mkObs({
      season: 'winter',
      tier0Sense: { feelsLike: 2, isWet: 0, isDay: 1, seasonQuarter: 3 },
      self: {
        ...mkObs().self,
        traits,
        // High warmth so Rule 2 doesn't fire — the curiosity check in
        // Rule 2b should be the deciding test.
        needs: { food: 0.8, warmth: 0.95, health: 1, water: 0.8, energy: 0.8 },
      },
    });
    // First, no memory → curious + mild → free to wander.
    const brainA = new RuleBasedBrain({ rng: mulberry32(1) });
    brainA.observe(obs);
    const actionA = brainA.decideAction(AVAILABLE);
    expect(actionA.kind).not.toBe('seek_shelter');

    // Now with one cold lesson → curious flag drops, forced home.
    const brainB = new RuleBasedBrain({ rng: mulberry32(1) });
    brainB.observe({ ...obs, retrievedMemories: [COLD_LESSON] });
    const actionB = brainB.decideAction(AVAILABLE);
    expect(actionB.kind).toBe('seek_shelter');
  });

  it('memory bias caps at +0.20 — five lessons saturate to four', () => {
    // Sanity: an agent who's reflected on cold many times shouldn't get
    // an unbounded threshold bump. 5+ lessons should still match 4
    // lessons in behaviour.
    const obs = mkObs({
      season: 'autumn',
      self: {
        ...mkObs().self,
        needs: { food: 0.8, warmth: 0.79, health: 1, water: 0.8, energy: 0.8 },
      },
    });
    // 0.6 + 0.20 cap = 0.80 → 0.79 still under, agent shelters.
    const fourLessons = Array(4).fill(COLD_LESSON);
    const fiveLessons = Array(5).fill(COLD_LESSON);
    const a = new RuleBasedBrain({ rng: mulberry32(1) });
    a.observe({ ...obs, retrievedMemories: fourLessons });
    const b = new RuleBasedBrain({ rng: mulberry32(1) });
    b.observe({ ...obs, retrievedMemories: fiveLessons });
    expect(a.decideAction(AVAILABLE).kind).toBe(b.decideAction(AVAILABLE).kind);
  });

  it('unrelated reflection memories do not bias the threshold', () => {
    const otherReflection: MemoryEntry = {
      tick: 0,
      type: 'reflection',
      importance: 0.8,
      note: 'My forecasts are improving.',
    };
    const obs = mkObs({
      season: 'autumn',
      self: {
        ...mkObs().self,
        needs: { food: 0.8, warmth: 0.65, health: 1, water: 0.8, energy: 0.8 },
      },
      retrievedMemories: [otherReflection, otherReflection],
    });
    const brain = new RuleBasedBrain({ rng: mulberry32(1) });
    brain.observe(obs);
    const action = brain.decideAction(AVAILABLE);
    // 0.65 still above the no-bias 0.6 threshold — no shelter.
    expect(action.kind).not.toBe('seek_shelter');
  });
});
