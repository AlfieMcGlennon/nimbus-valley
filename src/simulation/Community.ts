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
import type { MemoryEntry } from './Memory';
import { ResearchLog, type TechTreeSnapshot } from './TechTree';
import type { WeatherBlobType } from './WeatherBlob';

export type CommunityId = string;

/**
 * A single entry in a community's shared-observation pool — what one agent
 * told the village at a given tick. Carries the basic tile readings (temp,
 * precip) and, when the speaker had a spatial sighting in view, the closest
 * threatening WeatherBlob from their nearbyBlobs. The sighting is what
 * makes the communication tier genuinely valuable: an upstream observer
 * has time to warn a downstream community before the front lands.
 */
export interface SharedObservation {
  agentId: number;
  /** Display name of the speaker — populated for chronicle dialogue. */
  agentName?: string;
  temperatureC: number;
  precipitation: number;
  tick: number;
  /**
   * Optional spatial sighting carried with the share. Present when the
   * sharing agent had a threatening blob in their nearbyBlobs at the
   * moment they spoke.
   */
  sighting?: SharedSighting;
}

export interface SharedSighting {
  type: WeatherBlobType;
  /** Compass bearing from speaker to blob centre — N/NE/E/SE/S/SW/W/NW. */
  bearing: CompassBearing;
  /** Tile distance from speaker to blob centre at sighting. */
  distance: number;
  /** True when the blob's velocity points back toward the speaker. */
  approaching: boolean;
}

export type CompassBearing = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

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
  /** Optional — present for v3C+ saves carrying a community knowledge base. */
  knowledgeBase?: MemoryEntry[];
  /** Generations passed — increments with each successful respawn. */
  generationsPassed?: number;
  /** v3.x — set of "x,y" tile keys discovered for the exploration RP source. */
  firstVisitedTiles?: string[];
  /** Research log — unlocked nodes, current goal, RP progress. */
  research?: TechTreeSnapshot;
}

export class Community {
  readonly id: CommunityId;
  readonly name: string;
  readonly centre: Readonly<{ x: number; y: number }>;
  readonly research: ResearchLog;

  private readonly agents: Map<AgentId, Agent> = new Map();

  shared: CommunityShared = { food: 0, wood: 0, stone: 0, water: 0 };

  /** Most recent shared observations — Tier-4 communication pool. */
  sharedObservations: SharedObservation[] = [];

  /**
   * v3C — community knowledge base. Persists across generations: when an
   * agent dies, the engine harvests their highest-importance memories and
   * appends them here. Newly-respawned agents inherit a copy as starter
   * memories so the village's accumulated wisdom survives any one death.
   */
  knowledgeBase: MemoryEntry[] = [];

  /** v3C — number of successful respawns. Surfaced in the inspector. */
  generationsPassed = 0;

  /**
   * v3.x — extreme-weather kinds the community is currently *warned about*.
   * Populated when one of the community's agents accurately predicted the
   * coming event in the tick before it started. Cleared when each event
   * ends. Drives auto-preparation behaviour and the HUD warning banner.
   */
  readonly warningsActive: Set<string> = new Set();

  /**
   * v3.x — transient "was this event predicted" flag set the moment an
   * extreme event ends. The HUD reads it to compose the post-event
   * "forecast value" banner. Single-slot — overwritten on each new
   * end-of-event.
   */
  lastWarnedKindOnEnd: string | null = null;

  /** Cap on the knowledge base — beyond this we drop the oldest non-reflection. */
  static readonly KNOWLEDGE_CAPACITY = 50;

  /**
   * v3.x — set of "x,y" tile keys this community has visited at least once.
   * Drives the exploration-discovery RP source: each first visit grants the
   * community 5 RP. Soft-bounded — a 64×64 world has 4096 tiles, well under
   * any practical memory budget.
   */
  readonly firstVisitedTiles: Set<string> = new Set();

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

  /**
   * Add fresh entries to the knowledge base. Reflections are protected from
   * eviction (they're rare and high-value); other entries get popped from
   * the oldest end when the cap is hit.
   */
  addToKnowledge(entries: readonly MemoryEntry[]): void {
    for (const e of entries) {
      this.knowledgeBase.push({ ...e });
    }
    while (this.knowledgeBase.length > Community.KNOWLEDGE_CAPACITY) {
      // Find the oldest non-reflection entry to evict.
      const idx = this.knowledgeBase.findIndex((e) => e.type !== 'reflection');
      if (idx === -1) {
        // All reflections — keep capacity by dropping the oldest one anyway.
        this.knowledgeBase.shift();
      } else {
        this.knowledgeBase.splice(idx, 1);
      }
    }
  }

  toSnapshot(): CommunitySnapshot {
    return {
      id: this.id,
      name: this.name,
      centre: { ...this.centre },
      shared: { ...this.shared },
      agentIds: [...this.agents.keys()],
      knowledgeBase: this.knowledgeBase.map((e) => ({ ...e })),
      generationsPassed: this.generationsPassed,
      firstVisitedTiles: [...this.firstVisitedTiles],
      research: this.research.toSnapshot(),
    };
  }
}
