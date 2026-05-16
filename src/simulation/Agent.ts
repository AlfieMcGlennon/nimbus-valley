// Agent — a single simulated person.
//
// Spec 2.2 + 2.4: five needs (food, warmth, health, water, energy), archetype
// traits, a brain that implements BrainInterface, and behaviour driven by the
// brain's action choice. Needs deplete from activity and weather, replenish
// from actions (eat, drink, rest, shelter).
//
// Phase 1B scope:
// - Needs depletion is outcome-linked: e.g. low food lowers health over time.
// - Shelter is detected by the BuildingLayer (the building layer checks the
//   agent's tile against placed houses). Agent only holds a boolean each tick.
// - Carrying inventory is tracked per agent so gather/eat/drink make sense.
// - Every agent action emits through the EventBus.
// - Every tick the agent asks its brain for a weather prediction, forwarded
//   to PredictionTracker by SimulationEngine for scoring.
//
// Deliberately not in 1B:
// - Pathfinding beyond step-by-step 8-neighbour movement.
// - Tech tree usage.
// - Inter-agent communication (cooperation trait exists but is inert until 1D).
// - Reflection / memory importance scoring (v2A).

import type { BrainInterface, Action, Observation } from '@/brains';
import { callingDef, type Traits } from '@/data';

import { clamp01 } from '@/utils';

import type { EventBus, AgentNeedName } from './EventBus';
import { MemoryStore, type MemoryEntry } from './Memory';
import { RoleTracker, type Role } from './Roles';

export type AgentId = number;

export interface AgentNeeds {
  food: number;
  warmth: number;
  health: number;
  water: number;
  energy: number;
}

export interface AgentInventory {
  food: number;
  wood: number;
  stone: number;
  water: number;
}

export interface AgentInit {
  id: AgentId;
  /** Human-readable display name for UIs. Falls back to `#<id>` if omitted. */
  name?: string;
  communityId: string;
  archetype: string;
  traits: Traits;
  brain: BrainInterface;
  x: number;
  y: number;
  events: EventBus;
}

export interface AgentSnapshot {
  id: AgentId;
  name: string;
  communityId: string;
  archetype: string;
  traits: Traits;
  x: number;
  y: number;
  needs: AgentNeeds;
  inventory: AgentInventory;
  alive: boolean;
  lastActionKind: string;
  brain: ReturnType<BrainInterface['serialize']>;
  memory: readonly MemoryEntry[];
  /** Tick at which apprenticeship ends. `null` means this agent was never
   *  an apprentice (rule-based agents, or warmup disabled). */
  apprenticeUntilTick?: number | null;
  wintersSurvived?: number;
  /** Generation number — 0 for fresh spawns, +1 per inheritance. */
  generation?: number;
  /** Donor name when this agent's brain was inherited (v3C). */
  inheritedFrom?: string | null;
}

/** Thresholds for critical-need events. */
const CRITICAL_THRESHOLD = 0.2;
const RECOVERED_THRESHOLD = 0.5;

export class Agent {
  readonly id: AgentId;
  readonly name: string;
  readonly communityId: string;
  readonly archetype: string;
  readonly traits: Traits;
  readonly memory: MemoryStore = new MemoryStore();
  /**
   * Rolling action histogram used to derive an emergent role label
   * (Farmer / Builder / Explorer / Scholar / Weather Watcher /
   * Communicator / Generalist). v3D — see Roles.ts. The current role is
   * cached in `currentRole` and refreshed by the engine; `roles` is the
   * underlying distribution the cache is computed from.
   */
  readonly roles: RoleTracker = new RoleTracker();
  /** Cached role label, refreshed by SimulationEngine on a slow cadence. */
  currentRole: Role = 'generalist';
  /**
   * Generation number — 0 for initial spawns, incremented when an agent
   * inherits its brain from a community ancestor (v3C). Surfaces in the
   * inspector so the player can see "Bram (Gen 3)" once descent kicks in.
   */
  generation = 0;
  /** Optional name of the donor agent this brain was cloned from. */
  inheritedFrom: string | null = null;
  brain: BrainInterface;

  x: number;
  y: number;
  alive = true;
  deathCause: 'starvation' | 'exposure' | 'dehydration' | 'health' | null = null;

  needs: AgentNeeds = {
    food: 0.85,
    warmth: 0.8,
    health: 1,
    water: 0.85,
    energy: 0.9,
  };

  // Starting stockpile sized so a rule-based baseline brain can reach its
  // first foraging cycle without dying. Learning brains in 1C may choose to
  // start leaner if their reward shaping motivates earlier gathering.
  inventory: AgentInventory = { food: 3, wood: 0, stone: 0, water: 3 };

  /** Last-committed action — rendered in the inspector. */
  lastAction: Action = { kind: 'rest' };

  /**
   * Winters lived through. Incremented by the engine when the season flips
   * from winter to spring. Feeds a cold-tolerance bonus: each winter an
   * agent survives makes them a little better prepared for the next one.
   * First winter cold drain is 100%; fifth winter is about 65%.
   */
  wintersSurvived = 0;

  /**
   * Short, human-readable hint about what the agent is doing right now —
   * populated by RuleBasedBrain when it wants to surface a richer activity
   * than the raw action kind (e.g. "repairing tools by the fire" during a
   * winter shelter tick). Inspector reads this.
   */
  activityNote: string | null = null;

  /**
   * Imitation-learning warmup. When non-null, `mentor` picks the actions
   * while the real `brain` still observes/predicts/learns. When the engine
   * tick reaches this value the mentor is dropped and the real brain takes
   * over. Rule-based agents and warmup-disabled runs leave this null.
   */
  apprenticeUntilTick: number | null = null;

  /**
   * Tick at which the post-warmup drain taper fully ends. Between
   * `apprenticeUntilTick` and this value, the drain reduction lerps from
   * 30% to 0% — a gentle transition into full survival difficulty so the
   * learning brain has a chance to establish a policy before it's tested.
   */
  drainTaperUntilTick: number | null = null;

  /** Rule-based mentor that supervises the real brain during warmup. */
  mentor: BrainInterface | null = null;

  /**
   * v3.x — last tick this agent read a given instrument id. The
   * `read_instrument` action enforces a 30-tick cooldown per (agent ×
   * instrument) so the player can't game the RP system by camping on a
   * single thermometer.
   */
  readonly lastInstrumentReadAt: Map<number, number> = new Map();

  /** Per-need 'is in critical state' latch so we only emit on transitions. */
  private criticalLatch: Record<AgentNeedName, boolean> = {
    food: false,
    warmth: false,
    health: false,
    water: false,
    energy: false,
  };

  private readonly events: EventBus;

  constructor(init: AgentInit) {
    this.id = init.id;
    this.name = init.name ?? `Agent #${init.id}`;
    this.communityId = init.communityId;
    this.archetype = init.archetype;
    this.traits = init.traits;
    this.brain = init.brain;
    this.x = init.x;
    this.y = init.y;
    this.events = init.events;
  }

  /**
   * Apply the action chosen by the brain. This is the only code path that
   * mutates needs and inventory. Emits agent_action through the bus.
   */
  applyAction(action: Action, tick: number, worldWidth: number, worldHeight: number): void {
    this.lastAction = action;
    switch (action.kind) {
      case 'rest':
        this.needs.energy = clamp01(this.needs.energy + 0.06);
        break;
      case 'move': {
        const nx = Math.max(0, Math.min(worldWidth - 1, this.x + action.dx));
        const ny = Math.max(0, Math.min(worldHeight - 1, this.y + action.dy));
        this.x = nx;
        this.y = ny;
        break;
      }
      case 'gather':
        // Placeholder: each gather yields 0.2 of the target resource. Terrain
        // restrictions are enforced upstream — if the agent is not on a
        // valid tile, decideAction will have chosen something else.
        this.inventory[action.resource] += 0.2;
        break;
      case 'drink':
        if (this.inventory.water > 0) {
          this.needs.water = clamp01(this.needs.water + 0.3);
          this.inventory.water = Math.max(0, this.inventory.water - 0.2);
        }
        break;
      case 'eat':
        if (this.inventory.food > 0) {
          this.needs.food = clamp01(this.needs.food + 0.3);
          this.inventory.food = Math.max(0, this.inventory.food - 0.2);
        }
        break;
      case 'plant':
      case 'harvest':
      case 'build':
      case 'seek_shelter':
      case 'share_observation':
      case 'research':
      case 'read_instrument':
      case 'repair_building':
      case 'use_tool':
        // Phase 1B leaves these as state transitions handled by surrounding
        // systems (Crops.plantAt, BuildingLayer.buildAt / repair, etc.).
        // The Agent records the intent; the systems apply the effect.
        break;
    }
    this.memory.append({ tick, type: 'action', action });
    this.roles.record(action);
    this.events.emit({
      type: 'agent_action',
      tick,
      agentId: this.id,
      action: action.kind,
      x: this.x,
      y: this.y,
    });
  }

  /**
   * Apply per-tick passive effects: needs drain, weather damage, health
   * feedback from other needs, death checks.
   * Call this once per tick after applyAction.
   */
  tick(tick: number, tempC: number, precipitation: number, windSpeed: number, inShelter: boolean): void {
    if (!this.alive) return;

    const stamina = this.traits.stamina;
    const resilience = this.traits.resilience;

    // Apprentice drain multiplier. During warmup: 0.70× all drains so the
    // learning brain has a grace period. Between warmup end and taper end:
    // lerp back to 1.00× linearly. After taper: full drain.
    let drainMult = 1;
    if (this.apprenticeUntilTick !== null) {
      if (tick < this.apprenticeUntilTick) {
        drainMult = 0.7;
      } else if (this.drainTaperUntilTick !== null && tick < this.drainTaperUntilTick) {
        const span = this.drainTaperUntilTick - this.apprenticeUntilTick;
        const into = (tick - this.apprenticeUntilTick) / Math.max(1, span);
        drainMult = 0.7 + 0.3 * into; // 0.7 → 1.0 linearly
      }
    }
    // Calling multiplier — Survivors take longer to wear down; others sit at 1.0.
    drainMult *= callingDef(this.archetype).drainMultiplier;

    // Base drains — modulated by stamina so high-stamina agents last longer.
    // Tuned so a fresh agent with the default starting inventory can last
    // one or two seasons while the rule-based brain finds its rhythm.
    const baseDrain = 0.0035 * (1.3 - 0.6 * stamina) * drainMult;
    this.needs.food = clamp01(this.needs.food - baseDrain);
    this.needs.water = clamp01(this.needs.water - baseDrain * 1.1);
    this.needs.energy = clamp01(this.needs.energy - baseDrain * 0.8);

    // Weather effects on warmth.
    // Shelter sets a strong warmth-positive floor regardless of outside temp.
    // Outside, cold and exposure drain warmth; mild days recover it slowly.
    // Experience-based cold tolerance: each surviveed winter multiplies the
    // cold drain by 0.9, floored at 0.5. Fifth winter is roughly 60% as
    // harsh as the first.
    const coldTolerance = Math.max(0.5, 0.9 ** this.wintersSurvived);
    let warmthDelta = 0;
    if (inShelter) {
      warmthDelta += 0.05;
    } else {
      if (tempC < 5) warmthDelta -= (0.012 + (5 - tempC) * 0.002) * coldTolerance;
      else if (tempC > 26) this.needs.water = clamp01(this.needs.water - 0.01);
      else warmthDelta += 0.015;
      if (precipitation > 0.5) warmthDelta -= 0.01 * coldTolerance;
      if (windSpeed > 10) warmthDelta -= 0.008 * coldTolerance;
    }
    warmthDelta *= 1 + 0.3 * (1 - resilience);
    // Apprentice training-wheels: scale negative warmth deltas by drainMult
    // so cold weather bites less during warmup. Positive deltas (shelter /
    // mild-day recovery) are unaffected so apprentices can still recover
    // fully.
    if (drainMult < 1 && warmthDelta < 0) warmthDelta *= drainMult;
    this.needs.warmth = clamp01(this.needs.warmth + warmthDelta);

    // Health feedback. Multiple low needs compound.
    let healthDelta = 0;
    const low = (v: number) => (v < CRITICAL_THRESHOLD ? CRITICAL_THRESHOLD - v : 0);
    const stress =
      low(this.needs.food) * 2 +
      low(this.needs.water) * 2 +
      low(this.needs.warmth) * 1.5 +
      low(this.needs.energy) * 0.5;
    if (stress > 0) healthDelta -= 0.15 * stress;
    else healthDelta += 0.01; // slow recovery when everything's fine
    healthDelta *= 1 - 0.5 * (resilience - 0.5); // resilient agents heal faster / decay slower
    this.needs.health = clamp01(this.needs.health + healthDelta);

    this.checkNeedCrossings(tick);
    this.checkDeath(tick);
  }

  toObservation(
    tick: number,
    season: string,
    terrain: string,
    localWeather: Observation['localWeather'],
    inShelter: boolean,
    nearby: Observation['nearby'],
    tier0Sense: Observation['tier0Sense'],
  ): Observation {
    return {
      self: {
        needs: { ...this.needs },
        traits: this.traits,
        x: this.x,
        y: this.y,
        carrying: { ...this.inventory },
      },
      tier0Sense,
      localWeather,
      inShelter,
      terrain,
      season,
      tick,
      unlockedTiers: [0],
      nearby,
    };
  }

  toSnapshot(): AgentSnapshot {
    return {
      id: this.id,
      name: this.name,
      communityId: this.communityId,
      archetype: this.archetype,
      traits: this.traits,
      x: this.x,
      y: this.y,
      needs: { ...this.needs },
      inventory: { ...this.inventory },
      alive: this.alive,
      lastActionKind: this.lastAction.kind,
      brain: this.brain.serialize(),
      memory: this.memory.toSnapshot(),
      apprenticeUntilTick: this.apprenticeUntilTick,
      wintersSurvived: this.wintersSurvived,
      generation: this.generation,
      inheritedFrom: this.inheritedFrom,
    };
  }

  /** True while the mentor is still in charge of action selection. */
  isApprentice(tick: number): boolean {
    return this.apprenticeUntilTick !== null && this.mentor !== null && tick < this.apprenticeUntilTick;
  }

  private checkNeedCrossings(tick: number): void {
    const needs: AgentNeedName[] = ['food', 'warmth', 'health', 'water', 'energy'];
    for (const need of needs) {
      const level = this.needs[need];
      const wasCritical = this.criticalLatch[need];
      if (!wasCritical && level < CRITICAL_THRESHOLD) {
        this.criticalLatch[need] = true;
        this.events.emit({
          type: 'agent_need_crossed',
          tick,
          agentId: this.id,
          need,
          direction: 'critical',
        });
      } else if (wasCritical && level > RECOVERED_THRESHOLD) {
        this.criticalLatch[need] = false;
        this.events.emit({
          type: 'agent_need_crossed',
          tick,
          agentId: this.id,
          need,
          direction: 'recovered',
        });
      }
    }
  }

  private checkDeath(tick: number): void {
    if (!this.alive) return;
    if (this.needs.health <= 0) {
      this.die('health', tick);
    } else if (this.needs.food <= 0) {
      this.die('starvation', tick);
    } else if (this.needs.water <= 0) {
      this.die('dehydration', tick);
    } else if (this.needs.warmth <= 0) {
      this.die('exposure', tick);
    }
  }

  private die(cause: 'starvation' | 'exposure' | 'dehydration' | 'health', tick: number): void {
    this.alive = false;
    this.deathCause = cause;
    this.events.emit({ type: 'agent_died', tick, agentId: this.id, cause });
  }
}
