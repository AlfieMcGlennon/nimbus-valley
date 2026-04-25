import { describe, it, expect } from 'vitest';

import { DEFAULT_GAME_CONFIG, type GameConfig } from '@/config';
import { SimulationEngine, Community } from '@/simulation';

function configWithRespawn(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    ...DEFAULT_GAME_CONFIG,
    population: {
      ...DEFAULT_GAME_CONFIG.population,
      startingPopulation: 4,
      respawn: {
        enabled: true,
        delayTicks: 24,
        requiresFood: 0,
        maxPerCommunity: 8,
      },
    },
    brains: {
      ...DEFAULT_GAME_CONFIG.brains,
      defaultBrainType: 'rule_based',
      inheritance: 'full',
    },
    ...overrides,
  };
}

describe('Community knowledge base + respawn (v3C)', () => {
  it('Community.addToKnowledge respects the cap and protects reflections', () => {
    const c = new Community({ id: 'k0', name: 'Test', centre: { x: 0, y: 0 } });
    // Fill past capacity with low-importance entries.
    for (let i = 0; i < Community.KNOWLEDGE_CAPACITY + 10; i++) {
      c.addToKnowledge([{ tick: i, type: 'observation', importance: 0.1 }]);
    }
    expect(c.knowledgeBase.length).toBe(Community.KNOWLEDGE_CAPACITY);
    // Add a reflection — it should survive even when more low-importance
    // entries arrive.
    c.addToKnowledge([{ tick: 999, type: 'reflection', importance: 0.9, note: 'a pattern' }]);
    for (let i = 0; i < 30; i++) {
      c.addToKnowledge([{ tick: 1000 + i, type: 'observation', importance: 0.1 }]);
    }
    const reflectionsLeft = c.knowledgeBase.filter((e) => e.type === 'reflection');
    expect(reflectionsLeft.length).toBe(1);
  });

  it('a dying agent contributes top-importance memories to community knowledge', () => {
    const cfg = configWithRespawn();
    const engine = new SimulationEngine(cfg);
    const community = [...engine.communities.values()][0]!;
    const victim = engine.livingAgents()[0]!;
    // Pre-populate the victim's memory with a high-importance reflection
    // so the harvest has something interesting to capture.
    victim.memory.append({
      tick: 0,
      type: 'reflection',
      importance: 0.9,
      note: 'A bitter cold lesson.',
    });
    // Force-kill via emit (simulate a death without running survival).
    engine.events.emit({
      type: 'agent_died',
      tick: 0,
      agentId: victim.id,
      cause: 'exposure',
    });
    const reflectionInBase = community.knowledgeBase.find(
      (e) => e.note === 'A bitter cold lesson.',
    );
    expect(reflectionInBase).toBeDefined();
  });

  it('respawn delay is honoured — no new agent appears until readyAtTick', () => {
    const cfg = configWithRespawn();
    const engine = new SimulationEngine(cfg);
    const before = engine.agents.size;
    const victim = engine.livingAgents()[0]!;
    // Kill an agent at tick 0.
    victim.alive = false;
    engine.events.emit({
      type: 'agent_died',
      tick: 0,
      agentId: victim.id,
      cause: 'starvation',
    });
    // Step 10 ticks — under the 24-tick delay.
    engine.stepTicks(10);
    expect(engine.agents.size).toBe(before);
    // Step well past the delay — a respawn should fire.
    engine.stepTicks(40);
    expect(engine.agents.size).toBeGreaterThan(before);
  });

  it('inherited agent carries the donor name + Gen 1 + community knowledge', () => {
    const cfg = configWithRespawn();
    const engine = new SimulationEngine(cfg);
    const community = [...engine.communities.values()][0]!;
    // Seed the knowledge base directly so we can spot it on the new agent.
    community.addToKnowledge([
      { tick: 0, type: 'reflection', importance: 0.85, note: 'Heritage A' },
      { tick: 0, type: 'reflection', importance: 0.85, note: 'Heritage B' },
    ]);
    const victim = engine.livingAgents()[0]!;
    const donorName = victim.name;
    victim.alive = false;
    engine.events.emit({
      type: 'agent_died',
      tick: 0,
      agentId: victim.id,
      cause: 'starvation',
    });
    const before = engine.agents.size;
    engine.stepTicks(60);
    expect(engine.agents.size).toBeGreaterThan(before);

    // Find the new agent — anyone with generation > 0.
    const newcomer = [...engine.agents.values()].find((a) => a.generation > 0);
    expect(newcomer).toBeDefined();
    expect(newcomer!.generation).toBe(1);
    // Donor name should have been recorded.
    expect(newcomer!.inheritedFrom).toBeTruthy();
    // Donor was alive at death-time; its name shows up in the donor list.
    expect([donorName, ...engine.livingAgents().map((a) => a.name)]).toContain(
      newcomer!.inheritedFrom,
    );
    // Memory should include both heritage notes.
    const notes = newcomer!.memory.recent().map((e) => e.note);
    expect(notes).toContain('Heritage A');
    expect(notes).toContain('Heritage B');
  });

  it('respawn is gated by the food-on-hand requirement', () => {
    const cfg = configWithRespawn();
    cfg.population = {
      ...cfg.population,
      respawn: {
        enabled: true,
        delayTicks: 12,
        requiresFood: 1000, // unreachably high
        maxPerCommunity: 8,
      },
    };
    const engine = new SimulationEngine(cfg);
    const before = engine.agents.size;
    const victim = engine.livingAgents()[0]!;
    victim.alive = false;
    engine.events.emit({
      type: 'agent_died',
      tick: 0,
      agentId: victim.id,
      cause: 'starvation',
    });
    engine.stepTicks(120);
    // Respawn should NOT have fired — food gate.
    expect(engine.agents.size).toBe(before);
  });

  it('respawn cap stops growth at maxPerCommunity', () => {
    const cfg = configWithRespawn();
    cfg.population = {
      ...cfg.population,
      respawn: {
        enabled: true,
        delayTicks: 12,
        requiresFood: 0,
        maxPerCommunity: 4, // == startingPopulation
      },
    };
    const engine = new SimulationEngine(cfg);
    // Kill someone, but the cap is exactly startingPopulation — there'd
    // still be headroom (3 living + 1 cap headroom = 4). Add another life.
    const a = engine.livingAgents()[0]!;
    const b = engine.livingAgents()[1]!;
    a.alive = false;
    b.alive = false;
    engine.events.emit({ type: 'agent_died', tick: 0, agentId: a.id, cause: 'starvation' });
    engine.events.emit({ type: 'agent_died', tick: 0, agentId: b.id, cause: 'starvation' });
    engine.stepTicks(120);
    // Should grow back up to 4 but no further.
    const community = [...engine.communities.values()][0]!;
    expect(community.livingAgents().length).toBeLessThanOrEqual(4);
  });

  it('snapshot round-trips knowledgeBase and generationsPassed', () => {
    const cfg = configWithRespawn();
    const engine = new SimulationEngine(cfg);
    const community = [...engine.communities.values()][0]!;
    community.addToKnowledge([
      { tick: 5, type: 'reflection', importance: 0.9, note: 'persistent wisdom' },
    ]);
    community.generationsPassed = 7;

    const snap = JSON.parse(JSON.stringify(engine.getFullState()));
    const engine2 = new SimulationEngine(cfg);
    engine2.loadFullState(snap);
    const restored = [...engine2.communities.values()][0]!;
    expect(restored.knowledgeBase.length).toBe(1);
    expect(restored.knowledgeBase[0]!.note).toBe('persistent wisdom');
    expect(restored.generationsPassed).toBe(7);
  });
});
