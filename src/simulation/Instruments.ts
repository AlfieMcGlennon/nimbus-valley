// Instruments — physical measurement devices placed in the world as
// tiers unlock.
//
// Spec 2.5 (tech tree) + sweep2/8: when a community crosses a tech tier,
// the corresponding instruments appear on the outdoor map near its
// research building. This is the diegetic counterpart to the tier-gating
// in Observations — the player can SEE what the village has built.
//
// Tier → instrument mapping:
//   Tier 1 (thermometer)     → thermometer post + rain gauge
//   Tier 2 (rain gauge+anem)  → anemometer + wind vane
//   Tier 3 (barometer)        → barometer + hygrometer
//   Tier 4 (weather station)  → Stevenson screen + signal tower
//   Tier 5 (z500 / circ)      → observatory + radar
//   Tier 6 (omniscience)      — no new instruments; existing set is canonical
//
// Placement is a ring around the research building: the engine finds free
// passable tiles within a few squares and drops one instrument per free
// slot. On failure it skips — losing a sprite is better than crashing.

import type { BuildingLayer } from './Buildings';
import type { EventBus, InstrumentKind } from './EventBus';
import type { TerrainType } from './Terrain';
import type { ReadonlyGrid } from '@/utils';

export interface Instrument {
  id: number;
  kind: InstrumentKind;
  communityId: string;
  tier: number;
  x: number;
  y: number;
}

export interface InstrumentsSnapshot {
  nextId: number;
  instruments: Instrument[];
}

/** Which instrument kinds appear at each tier unlock. Kept as a legacy map
 *  for tests/consumers that index by number. The branching-aware lookup is
 *  `INSTRUMENTS_BY_NODE` below. */
export const INSTRUMENTS_BY_TIER: Readonly<Record<number, readonly InstrumentKind[]>> = Object.freeze({
  1: ['thermometer'],
  2: ['rain_gauge', 'anemometer', 'wind_vane'],
  3: ['barometer', 'hygrometer'],
  4: ['stevenson_screen'],
  5: ['signal_tower', 'observatory', 'radar'],
  6: [],
});

/**
 * Instruments keyed on the branching tech tree's node identifier. The engine
 * reads the `node` field from `tech_unlocked` events (added in sweep3/4) to
 * pick the right set — so `communication` gets the signal tower, while
 * `circulation` gets the observatory + radar. Both map to numeric tier 5.
 */
export const INSTRUMENTS_BY_NODE: Readonly<Record<string, readonly InstrumentKind[]>> = Object.freeze({
  innate: [],
  thermometer: ['thermometer'],
  precipwind: ['rain_gauge', 'anemometer', 'wind_vane'],
  barometer: ['barometer'],
  station: ['stevenson_screen', 'hygrometer'],
  communication: ['signal_tower'],
  circulation: ['observatory', 'radar'],
  omniscience: [],
});

export class InstrumentLayer {
  private readonly byId: Map<number, Instrument> = new Map();
  private readonly byCommunity: Map<string, Instrument[]> = new Map();
  private nextId = 1;

  private readonly width: number;
  private readonly height: number;
  private readonly terrain: ReadonlyGrid<TerrainType>;
  private readonly buildings: BuildingLayer;
  private readonly events: EventBus;

  constructor(
    width: number,
    height: number,
    terrain: ReadonlyGrid<TerrainType>,
    buildings: BuildingLayer,
    events: EventBus,
  ) {
    this.width = width;
    this.height = height;
    this.terrain = terrain;
    this.buildings = buildings;
    this.events = events;
  }

  /**
   * Place every instrument for the given tier near the community's research
   * building. Silently skips kinds that can't find a free tile.
   */
  placeForTier(tier: number, communityId: string, tick: number): void {
    this.placeKinds(INSTRUMENTS_BY_TIER[tier] ?? [], communityId, tier, tick);
  }

  /**
   * Place every instrument for a specific tech node. The branching-aware
   * caller in the engine uses this so `communication` and `circulation`
   * (both tier 5) don't share the same instrument set.
   */
  placeForNode(node: string, tier: number, communityId: string, tick: number): void {
    this.placeKinds(INSTRUMENTS_BY_NODE[node] ?? [], communityId, tier, tick);
  }

  private placeKinds(kinds: readonly InstrumentKind[], communityId: string, tier: number, tick: number): void {
    if (kinds.length === 0) return;
    const research = this.buildings
      .byKind('research')
      .find((b) => b.communityId === communityId);
    if (!research) return;
    const claimed = new Set<string>();
    for (const existing of this.all()) claimed.add(tileKey(existing.x, existing.y));
    for (const kind of kinds) {
      const spot = this.findFreeTileNear(research.x, research.y, claimed);
      if (!spot) continue;
      claimed.add(tileKey(spot.x, spot.y));
      this.placeOne(kind, communityId, tier, spot.x, spot.y, tick);
    }
  }

  /** Back-door to place a single instrument — used by tests and snapshot restore. */
  placeOne(kind: InstrumentKind, communityId: string, tier: number, x: number, y: number, tick: number): Instrument {
    const inst: Instrument = {
      id: this.nextId++,
      kind,
      communityId,
      tier,
      x,
      y,
    };
    this.byId.set(inst.id, inst);
    const bucket = this.byCommunity.get(communityId) ?? [];
    bucket.push(inst);
    this.byCommunity.set(communityId, bucket);
    this.events.emit({
      type: 'instrument_placed',
      tick,
      instrumentId: inst.id,
      kind,
      communityId,
      tier,
      x,
      y,
    });
    return inst;
  }

  all(): readonly Instrument[] {
    return [...this.byId.values()];
  }

  forCommunity(id: string): readonly Instrument[] {
    return this.byCommunity.get(id) ?? [];
  }

  toSnapshot(): InstrumentsSnapshot {
    return {
      nextId: this.nextId,
      instruments: this.all().map((i) => ({ ...i })),
    };
  }

  restoreFromSnapshot(snap: InstrumentsSnapshot): void {
    this.byId.clear();
    this.byCommunity.clear();
    this.nextId = snap.nextId;
    for (const i of snap.instruments) {
      this.byId.set(i.id, { ...i });
      const bucket = this.byCommunity.get(i.communityId) ?? [];
      bucket.push({ ...i });
      this.byCommunity.set(i.communityId, bucket);
    }
  }

  private findFreeTileNear(
    cx: number,
    cy: number,
    claimed: ReadonlySet<string>,
  ): { x: number; y: number } | null {
    // Ring-expanding search — matches the engine's findFreePassable pattern.
    const MAX_R = 5;
    for (let r = 1; r <= MAX_R; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
          const kind = this.terrain.get(x, y);
          if (kind === 'water' || kind === 'rock') continue;
          if (this.buildings.at(x, y)) continue;
          if (claimed.has(tileKey(x, y))) continue;
          return { x, y };
        }
      }
    }
    return null;
  }
}

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}
