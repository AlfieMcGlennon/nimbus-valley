// TechTree — per-community research graph (sweep3 branching).
//
// The tree is no longer a straight line. After Tier 1 it branches into two
// parallel instrument paths; both must be complete to unlock the weather
// station. From the station the tree branches again into communication and
// circulation; both are needed for omniscience.
//
//   innate ──→ thermometer ──→  precipwind (Path A: rain gauge + anemometer)
//                      └────→  barometer  (Path B)
//                                          ╲
//                                           station (needs A + B)
//                                          ╱       ╲
//              communication (Path C) ←───        ───→ circulation (Path D)
//                                           ╲    ╱
//                                          omniscience (needs C + D)
//
// A single TechNode union replaces the old numeric TechTier. Each node knows:
//   - its cost in research ticks
//   - its prerequisite nodes (AND semantics)
//   - a legacy `tier` number used by the Observation gate and the
//     instrument-placement table so downstream consumers can keep using
//     contiguous-tier logic without a full rewrite
//
// Callers that still work with the legacy numeric tier can use
// `unlockedTiersFor(log)` — it returns the union of each unlocked node's
// legacy tier.

import type { CommunityId } from './Community';
import type { EventBus } from './EventBus';

// ---- Node identifiers ----

export type TechNode =
  | 'innate'
  | 'thermometer'
  | 'precipwind'
  | 'barometer'
  | 'station'
  | 'communication'
  | 'circulation'
  | 'omniscience';

export const ALL_NODES: readonly TechNode[] = [
  'innate',
  'thermometer',
  'precipwind',
  'barometer',
  'station',
  'communication',
  'circulation',
  'omniscience',
];

// ---- Legacy numeric tier mapping ----

export type TechTier = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Map each node to the numeric tier consumers expected before branching:
 *   thermometer  → 1
 *   precipwind   → 2 (Path A)
 *   barometer    → 3 (Path B)
 *   station      → 4
 *   communication/ circulation → 5 (both share the slot; the actual unlock
 *                                   check uses the node, not the number)
 *   omniscience  → 6
 *
 * The Observation tier gate still keys off this number, so — for example —
 * a community that has barometer but not precipwind will see
 * `unlockedTiers = [0, 1, 3]` and get numerical pressure without numerical
 * precipitation.
 */
export const NODE_TO_TIER: Readonly<Record<TechNode, TechTier>> = Object.freeze({
  innate: 0,
  thermometer: 1,
  precipwind: 2,
  barometer: 3,
  station: 4,
  communication: 5,
  circulation: 5,
  omniscience: 6,
});

// ---- Prerequisites (AND semantics) ----

export const NODE_PREREQS: Readonly<Record<TechNode, readonly TechNode[]>> = Object.freeze({
  innate: [],
  thermometer: ['innate'],
  precipwind: ['thermometer'],
  barometer: ['thermometer'],
  station: ['precipwind', 'barometer'],
  communication: ['station'],
  circulation: ['station'],
  omniscience: ['communication', 'circulation'],
});

// ---- Costs ----

/** Research ticks required to unlock each node. */
export const NODE_COST_TICKS: Readonly<Record<TechNode, number>> = Object.freeze({
  innate: 0,
  thermometer: 500,
  precipwind: 400,    // was tier-2 linear cost
  barometer: 900,     // was tier-3
  station: 1000,      // was tier-4
  communication: 1400,
  circulation: 1400,  // same cost as communication (parallel branches)
  omniscience: 1600,
});

/** Legacy constant for tests that still reference numeric tiers. Maps the
 *  numeric tier to the cost of reaching it via the "default" path choice
 *  (precipwind first, then barometer, then circulation before communication). */
export const TIER_COST_TICKS: Record<TechTier, number> = {
  0: 0,
  1: NODE_COST_TICKS.thermometer,
  2: NODE_COST_TICKS.precipwind,
  3: NODE_COST_TICKS.barometer,
  4: NODE_COST_TICKS.station,
  5: NODE_COST_TICKS.circulation,
  6: NODE_COST_TICKS.omniscience,
};

// ---- Metadata ----

export interface TechNodeMeta {
  node: TechNode;
  tier: TechTier;
  name: string;
  instrument: string;
  grants: string;
  chronicle: string;
}

export const NODE_META: Readonly<Record<TechNode, TechNodeMeta>> = Object.freeze({
  innate: {
    node: 'innate',
    tier: 0,
    name: 'Innate senses',
    instrument: 'Unaided observation',
    grants: 'Villagers feel hot and cold, wet and dry. No numbers, just weather.',
    chronicle: 'The valley is watched with bare eyes — a world of sense and memory.',
  },
  thermometer: {
    node: 'thermometer',
    tier: 1,
    name: 'Thermometer',
    instrument: 'Glass tube, mercury, a brass ring',
    grants: 'Temperature can be measured. The air has a number now.',
    chronicle: 'A thermometer is fashioned from glass and mercury — the air has a number now.',
  },
  precipwind: {
    node: 'precipwind',
    tier: 2,
    name: 'Rain gauge & anemometer',
    instrument: 'Calibrated vessel, cupped vane',
    grants: 'Rain is measured in inches, wind in strides-per-breath. Records begin to mean something.',
    chronicle: 'A rain gauge and wind vane are set up in the square — the sky begins to keep tallies.',
  },
  barometer: {
    node: 'barometer',
    tier: 3,
    name: 'Barometer',
    instrument: 'Mercury column, a wood housing',
    grants: 'Pressure — rising, falling — predicts tomorrow. Forecasts sharpen.',
    chronicle: 'A barometer is built. The villagers discover that weather can be foretold.',
  },
  station: {
    node: 'station',
    tier: 4,
    name: 'Weather station & hygrometer',
    instrument: 'A small building of brass and glass',
    grants: 'Humidity joins the tallies — a single place to keep every instrument together.',
    chronicle: 'A weather station rises — the village\'s instruments gather under one roof.',
  },
  communication: {
    node: 'communication',
    tier: 5,
    name: 'Communication networks',
    instrument: 'Signal flags, bells, shared ledgers',
    grants: 'Villagers pass observations between one another and between settlements.',
    chronicle: 'Signals pass between villages — readings travel on flags and flame.',
  },
  circulation: {
    node: 'circulation',
    tier: 5,
    name: 'Circulation charts',
    instrument: 'Maps of upper-air patterns',
    grants: 'The great circulation becomes visible — upstream weather shapes what arrives next.',
    chronicle: 'Upper-air charts join the study — the valley begins to read the sky\'s deeper handwriting.',
  },
  omniscience: {
    node: 'omniscience',
    tier: 6,
    name: 'Omniscience',
    instrument: 'Every instrument, every record, every voice',
    grants: 'The weather is no longer a stranger.',
    chronicle: 'Omniscience. The sky holds no more secrets from the valley.',
  },
});

/** Legacy accessor — kept so existing consumers that index by number still work. */
export const TIER_META: Readonly<Record<TechTier, TechNodeMeta>> = Object.freeze({
  0: NODE_META.innate,
  1: NODE_META.thermometer,
  2: NODE_META.precipwind,
  3: NODE_META.barometer,
  4: NODE_META.station,
  5: NODE_META.circulation, // Tier 5 maps to circulation for backwards-compatible display.
  6: NODE_META.omniscience,
});

// ---- ResearchLog ----

export interface TechTreeSnapshot {
  communityId: CommunityId;
  unlocked: TechNode[];
  currentGoal: TechNode | null;
  progressTicks: number;
}

export class ResearchLog {
  readonly communityId: CommunityId;
  /** Set of nodes the community has fully unlocked. `innate` is always in. */
  readonly unlocked: Set<TechNode> = new Set(['innate']);
  /** The node currently being researched — one of the available choices. */
  currentGoal: TechNode | null = 'thermometer';
  progressTicks = 0;

  constructor(communityId: CommunityId) {
    this.communityId = communityId;
  }

  /** Legacy getter — "highest contiguous numeric tier reached". */
  get currentTier(): TechTier {
    let t: TechTier = 0;
    for (let i = 1; i <= 6; i++) {
      if (this.hasAnyAtTier(i as TechTier)) t = i as TechTier;
      else break;
    }
    return t;
  }

  /** Returns true if at least one unlocked node lives at the given tier. */
  hasAnyAtTier(tier: TechTier): boolean {
    for (const node of this.unlocked) if (NODE_TO_TIER[node] === tier) return true;
    return false;
  }

  /** Every node that has prereqs met but isn't unlocked yet. */
  availableChoices(): readonly TechNode[] {
    const out: TechNode[] = [];
    for (const node of ALL_NODES) {
      if (this.unlocked.has(node)) continue;
      const prereqs = NODE_PREREQS[node];
      if (prereqs.every((p) => this.unlocked.has(p))) out.push(node);
    }
    return out;
  }

  /**
   * Add accumulated research ticks toward `currentGoal`. Unlocks a node when
   * its cost is crossed, then picks the next goal deterministically — the
   * first available choice in ALL_NODES order. Seed variation lands elsewhere
   * (in the community's branch preference — see `autoPickGoal`).
   */
  contribute(ticks: number, events: EventBus, engineTick: number): void {
    if (this.currentGoal === null) return;
    if (ticks <= 0) return;
    this.progressTicks += ticks;
    // Unlock in a loop so a huge one-shot contribution can cross multiple
    // nodes (used by tests that step thousands of ticks at once).
    while (this.currentGoal !== null) {
      const cost = NODE_COST_TICKS[this.currentGoal];
      if (this.progressTicks < cost) break;
      this.progressTicks -= cost;
      const unlocked = this.currentGoal;
      this.unlocked.add(unlocked);
      events.emit({
        type: 'tech_unlocked',
        tick: engineTick,
        communityId: this.communityId,
        tier: NODE_TO_TIER[unlocked],
        node: unlocked,
      });
      // Pick the next goal. If none available, the community is done.
      this.currentGoal = this.autoPickGoal();
    }
  }

  /**
   * Pick a next research goal from the available choices. Autonomous rule:
   * pick the first available node in ALL_NODES order. Deterministic; won't
   * flip-flop across runs. Seeded or player-driven picks can call
   * `setGoal(node)` explicitly to override.
   */
  autoPickGoal(): TechNode | null {
    const choices = this.availableChoices();
    return choices.length > 0 ? choices[0]! : null;
  }

  /** Explicitly set the goal — used by player-driven nudge mode and tests. */
  setGoal(node: TechNode | null): void {
    if (node === null) { this.currentGoal = null; this.progressTicks = 0; return; }
    if (this.unlocked.has(node)) return;
    const prereqs = NODE_PREREQS[node];
    if (!prereqs.every((p) => this.unlocked.has(p))) return;
    if (this.currentGoal !== node) this.progressTicks = 0;
    this.currentGoal = node;
  }

  toSnapshot(): TechTreeSnapshot {
    return {
      communityId: this.communityId,
      unlocked: [...this.unlocked],
      currentGoal: this.currentGoal,
      progressTicks: this.progressTicks,
    };
  }

  restoreFromSnapshot(snap: TechTreeSnapshot): void {
    this.unlocked.clear();
    for (const node of snap.unlocked) this.unlocked.add(node);
    if (!this.unlocked.has('innate')) this.unlocked.add('innate');
    this.currentGoal = snap.currentGoal;
    this.progressTicks = snap.progressTicks;
  }
}

/** Back-compat: list of legacy tier numbers unlocked so far. */
export function unlockedTiersFor(log: ResearchLog): readonly number[] {
  const tiers = new Set<number>();
  for (const node of log.unlocked) tiers.add(NODE_TO_TIER[node]);
  return [...tiers].sort((a, b) => a - b);
}
