import { describe, it, expect, vi } from 'vitest';

import {
  Agent,
  EventBus,
  reflectAgent,
  REFLECTION_INTERVAL_TICKS,
  type AgentReflectedEvent,
  type MemoryEntry,
} from '@/simulation';
import { RuleBasedBrain } from '@/brains';
import { neutralTraits } from '@/data';

function mkAgent(events = new EventBus(), id = 1): Agent {
  return new Agent({
    id,
    communityId: 'c0',
    archetype: 'cautious',
    traits: neutralTraits(),
    brain: new RuleBasedBrain(),
    x: 5,
    y: 5,
    events,
  });
}

describe('Reflection (v2A)', () => {
  it('exports a sane interval', () => {
    expect(REFLECTION_INTERVAL_TICKS).toBeGreaterThan(0);
    expect(REFLECTION_INTERVAL_TICKS).toBeLessThanOrEqual(240);
  });

  it('returns nothing when the stream is too small', () => {
    const events = new EventBus();
    const agent = mkAgent(events);
    // <20 entries → reflectAgent should return [] without firing events.
    for (let t = 0; t < 5; t++) {
      agent.memory.append({ tick: t, type: 'observation' });
    }
    const handler = vi.fn();
    events.on('agent_reflected', handler);
    const out = reflectAgent(agent, 100, events);
    expect(out).toEqual([]);
    expect(handler).not.toHaveBeenCalled();
  });

  it('detects the pressure-drops-precede-rain pattern', () => {
    const events = new EventBus();
    const agent = mkAgent(events);
    // Build a window where every low-pressure entry is followed by a wet one.
    for (let i = 0; i < 30; i++) {
      const lowP: MemoryEntry = {
        tick: i * 2,
        type: 'observation',
        weatherSnapshot: { pressureAnomalyHpa: -3 },
      };
      const wet: MemoryEntry = {
        tick: i * 2 + 1,
        type: 'observation',
        weatherSnapshot: { precipitation: 0.5, isWet: 1 },
      };
      agent.memory.append(lowP);
      agent.memory.append(wet);
    }
    const out = reflectAgent(agent, 100, events);
    const note = out.find((e) => e.note?.startsWith('Pressure drops'));
    expect(note).toBeDefined();
    // Reflections store at high importance so they survive compression.
    expect((note?.importance ?? 0) >= 0.8).toBe(true);
  });

  it('detects a cold near-miss outcome', () => {
    const events = new EventBus();
    const agent = mkAgent(events);
    // Pad with low-importance entries so the stream clears the 20-entry floor.
    for (let i = 0; i < 25; i++) {
      agent.memory.append({ tick: i, type: 'observation' });
    }
    // Add one painful cold-weather outcome.
    agent.memory.append({
      tick: 30,
      type: 'outcome',
      weatherSnapshot: { temperatureC: -4, feelsLike: 0 },
      outcome: { reward: -0.6 },
    });
    const out = reflectAgent(agent, 100, events);
    const lesson = out.find((e) => e.note?.includes('bitter cold'));
    expect(lesson).toBeDefined();
  });

  it('detects an improving prediction trend', () => {
    const events = new EventBus();
    const agent = mkAgent(events);
    // First half: poor accuracies. Second half: strong accuracies.
    for (let i = 0; i < 15; i++) {
      agent.memory.append({ tick: i, type: 'prediction', predictionAccuracy: 0.3 });
    }
    for (let i = 15; i < 30; i++) {
      agent.memory.append({ tick: i, type: 'prediction', predictionAccuracy: 0.9 });
    }
    const out = reflectAgent(agent, 100, events);
    const trend = out.find((e) => e.note?.includes('improving'));
    expect(trend).toBeDefined();
  });

  it('emits agent_reflected when a high-importance reflection fires', () => {
    const events = new EventBus();
    const agent = mkAgent(events, 7);
    for (let i = 0; i < 30; i++) {
      const lowP: MemoryEntry = {
        tick: i * 2,
        type: 'observation',
        weatherSnapshot: { pressureAnomalyHpa: -3 },
      };
      const wet: MemoryEntry = {
        tick: i * 2 + 1,
        type: 'observation',
        weatherSnapshot: { precipitation: 0.5, isWet: 1 },
      };
      agent.memory.append(lowP);
      agent.memory.append(wet);
    }
    const calls: AgentReflectedEvent[] = [];
    events.on('agent_reflected', (e) => calls.push(e));
    reflectAgent(agent, 250, events);
    expect(calls.length).toBe(1);
    expect(calls[0]!.agentId).toBe(7);
    expect(calls[0]!.tick).toBe(250);
    expect(calls[0]!.importance).toBeGreaterThanOrEqual(0.8);
  });

  it('appends reflection entries to the agent memory stream', () => {
    const events = new EventBus();
    const agent = mkAgent(events);
    for (let i = 0; i < 30; i++) {
      agent.memory.append({
        tick: i,
        type: 'observation',
        weatherSnapshot: { pressureAnomalyHpa: -3 },
      });
      agent.memory.append({
        tick: i,
        type: 'observation',
        weatherSnapshot: { precipitation: 0.5, isWet: 1 },
      });
    }
    const beforeCount = agent.memory.size;
    reflectAgent(agent, 200, events);
    const afterCount = agent.memory.size;
    expect(afterCount).toBeGreaterThan(beforeCount);
    const reflections = agent.memory
      .recent()
      .filter((e) => e.type === 'reflection');
    expect(reflections.length).toBeGreaterThan(0);
  });
});
