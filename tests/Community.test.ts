import { describe, it, expect } from 'vitest';

import { Agent, Community, EventBus } from '@/simulation';
import { RuleBasedBrain } from '@/brains';
import { neutralTraits } from '@/data';

function mkAgent(community: Community, events: EventBus, id: number): Agent {
  return new Agent({
    id,
    communityId: community.id,
    archetype: 'cautious',
    traits: neutralTraits(),
    brain: new RuleBasedBrain(),
    x: 0,
    y: 0,
    events,
  });
}

describe('Community', () => {
  it('tracks members and exposes livingAgents', () => {
    const bus = new EventBus();
    const community = new Community({ id: 'c0', name: 'Test', centre: { x: 1, y: 1 } });
    const a1 = mkAgent(community, bus, 1);
    const a2 = mkAgent(community, bus, 2);
    community.addAgent(a1);
    community.addAgent(a2);
    expect(community.size).toBe(2);
    expect(community.livingAgents()).toHaveLength(2);
    // Starve the agent to death — passive tick's death check sees food=0
    // (clamp keeps it there under the baseline drain).
    a2.needs.food = 0;
    a2.tick(1, 20, 0, 0, false);
    expect(a2.alive).toBe(false);
    expect(community.livingAgents()).toHaveLength(1);
  });

  it('refuses to add an agent from another community', () => {
    const bus = new EventBus();
    const c = new Community({ id: 'c0', name: 'A', centre: { x: 0, y: 0 } });
    const foreign = new Agent({
      id: 1,
      communityId: 'other',
      archetype: 'cautious',
      traits: neutralTraits(),
      brain: new RuleBasedBrain(),
      x: 0,
      y: 0,
      events: bus,
    });
    expect(() => c.addAgent(foreign)).toThrow();
  });

  it('snapshot carries member ids and shared resources', () => {
    const bus = new EventBus();
    const c = new Community({ id: 'c0', name: 'A', centre: { x: 5, y: 7 } });
    c.addAgent(mkAgent(c, bus, 1));
    c.addAgent(mkAgent(c, bus, 2));
    c.shared.food = 3;
    const snap = c.toSnapshot();
    expect(snap.id).toBe('c0');
    expect(snap.agentIds.sort()).toEqual([1, 2]);
    expect(snap.shared.food).toBe(3);
    expect(snap.centre).toEqual({ x: 5, y: 7 });
  });
});
