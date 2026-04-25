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
 * reads the `node` field from `tech_unlocked` events to pick the right set.
 * v3.x — table widened for the 19-node tree. Each named node drops at most
 * one "headline" sprite; refinement / abstract nodes (pattern_analysis,
 * shared_records, observation_network etc.) drop nothing — they're concept
 * nodes, not instrument nodes.
 */
export const INSTRUMENTS_BY_NODE: Readonly<Record<string, readonly InstrumentKind[]>> = Object.freeze({
  innate: [],
  thermometer: ['thermometer'],
  precipwind: ['rain_gauge', 'anemometer', 'wind_vane'],
  barometer: ['barometer'],
  // T3 specialisations — most don't get their own instrument sprite, but
  // hygrometer earns one earlier than it would have under the old tree.
  wind_patterns: [],
  soil_moisture: [],
  hygrometer: ['hygrometer'],
  pressure_tendency: [],
  station: ['stevenson_screen'],
  pattern_analysis: [],
  communication: [],
  signal_tower: ['signal_tower'],
  shared_records: [],
  observation_network: [],
  upper_air: ['observatory'],
  spatial_coverage: [],
  circulation_maps: ['radar'],
  numerical_prediction: [],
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
    // Ring-expanding search — start 2 tiles out from the anchor so the
    // cluster has breathing room. Playtest saw instruments stacking
    // shoulder-to-shoulder with the research building.
    const MAX_R = 7;
    for (let r = 2; r <= MAX_R; r++) {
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
          // Keep at least one tile of breathing room from any other
          // instrument already placed in this pass.
          let tooClose = false;
          for (let ay = -1; ay <= 1 && !tooClose; ay++) {
            for (let ax = -1; ax <= 1 && !tooClose; ax++) {
              if (ax === 0 && ay === 0) continue;
              if (claimed.has(tileKey(x + ax, y + ay))) tooClose = true;
            }
          }
          if (tooClose) continue;
          return { x, y };
        }
      }
    }
    return null;
  }

  /**
   * Place "satellite" instruments — copies of already-unlocked kinds — at
   * varied tiles around the community's research building. Creates a growing
   * network of observation coverage as the tree advances. The placement is
   * deterministic given (seed, tick, communityId) so runs stay reproducible.
   *
   * `count` is how many copies to drop; `unlockedKinds` is the pool they're
   * sampled from. The engine only calls this for T4+ unlocks.
   */
  placeSatellites(
    seed: number,
    tick: number,
    communityId: string,
    unlockedKinds: readonly InstrumentKind[],
    count: number,
  ): void {
    if (unlockedKinds.length === 0 || count <= 0) return;
    const research = this.buildings
      .byKind('research')
      .find((b) => b.communityId === communityId);
    if (!research) return;
    const claimed = new Set<string>();
    for (const existing of this.all()) claimed.add(tileKey(existing.x, existing.y));
    // Deterministic sampling via a tiny xorshift keyed on (seed, tick, id).
    const ihash = (...xs: number[]): number => {
      let h = 0x9e3779b1;
      for (const x of xs) {
        h ^= Math.imul(x | 0, 0x85ebca6b);
        h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
        h = (h ^ (h >>> 16)) >>> 0;
      }
      return h;
    };
    const idHash = (() => {
      let h = 0;
      for (let i = 0; i < communityId.length; i++) h = (h * 131 + communityId.charCodeAt(i)) | 0;
      return h;
    })();
    for (let i = 0; i < count; i++) {
      const kind = unlockedKinds[ihash(seed, tick, idHash, i) % unlockedKinds.length]!;
      // Pick a random passable tile within a moderate radius of the
      // research building. Tries a handful of candidates and falls back to
      // the closest free tile if none land.
      const MIN_R = 6;
      const MAX_R = 18;
      let placed: { x: number; y: number } | null = null;
      for (let attempt = 0; attempt < 12; attempt++) {
        const h = ihash(seed, tick, idHash, i, attempt);
        const angle = ((h % 1000) / 1000) * Math.PI * 2;
        const radius = MIN_R + ((h >>> 8) % (MAX_R - MIN_R));
        const x = Math.round(research.x + Math.cos(angle) * radius);
        const y = Math.round(research.y + Math.sin(angle) * radius);
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
        const t = this.terrain.get(x, y);
        if (t === 'water' || t === 'rock') continue;
        if (this.buildings.at(x, y)) continue;
        if (claimed.has(tileKey(x, y))) continue;
        placed = { x, y };
        break;
      }
      if (!placed) placed = this.findFreeTileNear(research.x, research.y, claimed);
      if (!placed) continue;
      claimed.add(tileKey(placed.x, placed.y));
      this.placeOne(kind, communityId, 0, placed.x, placed.y, tick);
    }
  }
}

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}
