// Community — a settlement grouping.
//
// Spec "Architecture Implications for v1" item 7 requires the Community class
// to exist in v1 so v3 ensemble forecasting and v4 multiplayer-per-settlement
// can build on it. Phase 1B has exactly one community by default, but the
// abstraction is real: agents reference their community by id, the engine
// can iterate multiple communities, and shared resources live here rather
// than on individual agents.
//
// Phase 1D adds multi-settlement support and inter-community links. Until
// then, this class is intentionally slim.

import type { Agent, AgentId } from './Agent';
import { ResearchLog } from './TechTree';

export type CommunityId = string;

export interface CommunityShared {
  food: number;
  wood: number;
  stone: number;
  water: number;
}

export interface CommunityInit {
  id: CommunityId;
  name: string;
  centre: { x: number; y: number };
}

export interface CommunitySnapshot {
  id: CommunityId;
  name: string;
  centre: { x: number; y: number };
  shared: CommunityShared;
  agentIds: AgentId[];
}

export class Community {
  readonly id: CommunityId;
  readonly name: string;
  readonly centre: Readonly<{ x: number; y: number }>;
  readonly research: ResearchLog;

  private readonly agents: Map<AgentId, Agent> = new Map();

  shared: CommunityShared = { food: 0, wood: 0, stone: 0, water: 0 };

  /** Most recent shared observations — Tier-4 communication pool. */
  sharedObservations: { agentId: number; temperatureC: number; precipitation: number; tick: number }[] = [];

  constructor(init: CommunityInit) {
    this.id = init.id;
    this.name = init.name;
    this.centre = init.centre;
    this.research = new ResearchLog(init.id);
  }

  addAgent(agent: Agent): void {
    if (agent.communityId !== this.id) {
      throw new Error(`Agent ${agent.id} belongs to ${agent.communityId}, not ${this.id}`);
    }
    this.agents.set(agent.id, agent);
  }

  removeAgent(id: AgentId): void {
    this.agents.delete(id);
  }

  getAgent(id: AgentId): Agent | undefined {
    return this.agents.get(id);
  }

  allAgents(): readonly Agent[] {
    return [...this.agents.values()];
  }

  livingAgents(): readonly Agent[] {
    return this.allAgents().filter((a) => a.alive);
  }

  get size(): number {
    return this.agents.size;
  }

  toSnapshot(): CommunitySnapshot {
    return {
      id: this.id,
      name: this.name,
      centre: { ...this.centre },
      shared: { ...this.shared },
      agentIds: [...this.agents.keys()],
    };
  }
}
