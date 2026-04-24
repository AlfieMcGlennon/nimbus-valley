import { describe, it, expect, vi } from 'vitest';

import { EventBus, Agent } from '@/simulation';
import { RuleBasedBrain } from '@/brains';
import { neutralTraits } from '@/data';

function mkAgent(events = new EventBus(), overrides: Partial<{ x: number; y: number }> = {}): Agent {
  return new Agent({
    id: 1,
    communityId: 'c0',
    archetype: 'cautious',
    traits: neutralTraits(),
    brain: new RuleBasedBrain(),
    x: overrides.x ?? 5,
    y: overrides.y ?? 5,
    events,
  });
}

describe('Agent', () => {
  it('applyAction(move) clamps to world bounds', () => {
    const events = new EventBus();
    const agent = mkAgent(events, { x: 0, y: 0 });
    agent.applyAction({ kind: 'move', dx: -1, dy: -1 }, 0, 10, 10);
    expect(agent.x).toBe(0);
    expect(agent.y).toBe(0);
    agent.applyAction({ kind: 'move', dx: 1, dy: 1 }, 0, 10, 10);
    expect(agent.x).toBe(1);
    expect(agent.y).toBe(1);
  });

  it('applyAction(eat) raises food from inventory', () => {
    const events = new EventBus();
    const agent = mkAgent(events);
    agent.needs.food = 0.3;
    agent.inventory.food = 1;
    agent.applyAction({ kind: 'eat' }, 0, 10, 10);
    expect(agent.needs.food).toBeGreaterThan(0.3);
    expect(agent.inventory.food).toBeLessThan(1);
  });

  it('applyAction emits agent_action with kind and position', () => {
    const events = new EventBus();
    const handler = vi.fn();
    events.on('agent_action', handler);
    const agent = mkAgent(events, { x: 3, y: 4 });
    agent.applyAction({ kind: 'rest' }, 7, 10, 10);
    expect(handler).toHaveBeenCalledOnce();
    const e = handler.mock.calls[0]![0]!;
    expect(e.action).toBe('rest');
    expect(e.x).toBe(3);
    expect(e.y).toBe(4);
    expect(e.tick).toBe(7);
  });

  it('tick drains needs over time in mild conditions', () => {
    const events = new EventBus();
    const agent = mkAgent(events);
    const before = { ...agent.needs };
    for (let t = 0; t < 50; t++) {
      agent.tick(t, 15, 0, 2, false);
    }
    expect(agent.needs.food).toBeLessThan(before.food);
    expect(agent.needs.water).toBeLessThan(before.water);
  });

  it('dies of exposure under sustained sub-zero weather', () => {
    const events = new EventBus();
    const deaths = vi.fn();
    events.on('agent_died', deaths);
    const agent = mkAgent(events);
    for (let t = 0; t < 500 && agent.alive; t++) {
      agent.tick(t, -15, 0.6, 12, false);
    }
    expect(agent.alive).toBe(false);
    expect(deaths).toHaveBeenCalled();
  });

  it('emits agent_need_crossed when a need drops below critical', () => {
    const events = new EventBus();
    const crossings: string[] = [];
    events.on('agent_need_crossed', (ev) => crossings.push(`${ev.need}:${ev.direction}`));
    const agent = mkAgent(events);
    agent.needs.food = 0.22; // will fall under 0.2 quickly
    for (let t = 0; t < 60; t++) agent.tick(t, 15, 0, 2, true);
    expect(crossings.some((c) => c.startsWith('food:critical'))).toBe(true);
  });

  it('staying sheltered in mild weather keeps the agent alive', () => {
    const events = new EventBus();
    const agent = mkAgent(events);
    // Keep inventory topped up so eat/drink would work if needed.
    agent.inventory.food = 2;
    agent.inventory.water = 2;
    for (let t = 0; t < 200; t++) {
      // Eat/drink every 10 ticks.
      if (t % 10 === 0) {
        agent.applyAction({ kind: 'eat' }, t, 10, 10);
        agent.applyAction({ kind: 'drink' }, t, 10, 10);
      }
      agent.tick(t, 16, 0.1, 1, true);
    }
    expect(agent.alive).toBe(true);
  });
});
