// Buildings — a layer over World that tracks placed structures.
//
// Spec 2.4:
//   house     — shelter (warmth, weather protection)
//   farm      — designates fertile soil tiles for crops
//   storage   — preserves food (no spoilage) — Phase 1B honours this passively
//   well      — water source, refills/depletes with rain/drought
//
// The layer is deliberately separate from terrain. Terrain stays immutable
// (see DECISIONS 2026-04-24 — Terrain v1 scope). Buildings can be placed,
// demolished, and serialised without touching the terrain grid.
//
// Placement rules enforced here — they are the spec "spatial validation"
// pattern adapted from Mountaincore's rooms/ package, simplified to one
// tile per building:
//   house    — anywhere passable; grants shelter
//   farm     — only fertile_soil
//   storage  — anywhere passable
//   well     — must be adjacent to a water tile
//
// `shelterAt(x, y)` returns true if there is a house on (x, y) — the
// per-tile lookup used by Agent.tick() for warmth maths. v1 does not model
// building quality or capacity; those arrive with sprite assets.

import type { BuildingKind, EventBus } from './EventBus';
import { isFarmable, isPassable, type TerrainType } from './Terrain';
import type { ReadonlyGrid } from '@/utils';

export interface Building {
  id: number;
  kind: BuildingKind;
  x: number;
  y: number;
  communityId: string;
  placedAt: number;
  /**
   * Structural condition in [0, 1]. New buildings start at 1. Storms grind
   * the number down; shelter protection is only granted above SHELTER_THRESHOLD.
   * Reaching 0 demolishes the building.
   */
  condition: number;
}

/** Minimum condition a house must retain to still count as shelter. */
export const SHELTER_CONDITION_THRESHOLD = 0.25;

export interface BuildingsSnapshot {
  nextId: number;
  buildings: Building[];
}

export interface BuildingPlacementResult {
  ok: boolean;
  reason?: string;
  building?: Building;
}

export class BuildingLayer {
  private readonly byId: Map<number, Building> = new Map();
  private readonly byTile: Map<number, Building> = new Map(); // keyed by y * width + x
  private readonly width: number;
  private readonly height: number;
  private readonly terrain: ReadonlyGrid<TerrainType>;
  private readonly events: EventBus;
  private nextId = 1;

  constructor(
    width: number,
    height: number,
    terrain: ReadonlyGrid<TerrainType>,
    events: EventBus,
  ) {
    this.width = width;
    this.height = height;
    this.terrain = terrain;
    this.events = events;
  }

  place(
    kind: BuildingKind,
    x: number,
    y: number,
    communityId: string,
    tick: number,
  ): BuildingPlacementResult {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
      return { ok: false, reason: 'out_of_bounds' };
    }
    const tileKey = this.keyOf(x, y);
    if (this.byTile.has(tileKey)) return { ok: false, reason: 'tile_occupied' };
    const terrainKind = this.terrain.get(x, y);
    if (!this.canPlaceOn(kind, x, y, terrainKind)) {
      return { ok: false, reason: 'invalid_terrain' };
    }

    const building: Building = {
      id: this.nextId++,
      kind,
      x,
      y,
      communityId,
      placedAt: tick,
      condition: 1,
    };
    this.byId.set(building.id, building);
    this.byTile.set(tileKey, building);
    this.events.emit({
      type: 'building_placed',
      tick,
      buildingId: building.id,
      kind,
      x,
      y,
      communityId,
    });
    return { ok: true, building };
  }

  demolish(id: number, tick: number): boolean {
    const b = this.byId.get(id);
    if (!b) return false;
    this.byId.delete(id);
    this.byTile.delete(this.keyOf(b.x, b.y));
    this.events.emit({ type: 'building_demolished', tick, buildingId: id });
    return true;
  }

  at(x: number, y: number): Building | undefined {
    return this.byTile.get(this.keyOf(x, y));
  }

  shelterAt(x: number, y: number): boolean {
    const b = this.at(x, y);
    return b?.kind === 'house' && b.condition > SHELTER_CONDITION_THRESHOLD;
  }

  /**
   * Apply a condition-damage amount to every building (or a subset matching
   * `filter`). Buildings whose condition drops to zero are demolished.
   * Used by the engine during storms.
   */
  damageAll(amount: number, tick: number, filter?: (b: Building) => boolean): void {
    for (const b of [...this.byId.values()]) {
      if (filter && !filter(b)) continue;
      b.condition = Math.max(0, b.condition - amount);
      if (b.condition <= 0) this.demolish(b.id, tick);
    }
  }

  /** Apply condition-repair to a single building. Used by a repair action. */
  repair(id: number, amount: number): void {
    const b = this.byId.get(id);
    if (!b) return;
    b.condition = Math.min(1, b.condition + amount);
  }

  wellAt(x: number, y: number): Building | undefined {
    const b = this.at(x, y);
    return b?.kind === 'well' ? b : undefined;
  }

  farmAt(x: number, y: number): Building | undefined {
    const b = this.at(x, y);
    return b?.kind === 'farm' ? b : undefined;
  }

  allBuildings(): readonly Building[] {
    return [...this.byId.values()];
  }

  byKind(kind: BuildingKind): readonly Building[] {
    return this.allBuildings().filter((b) => b.kind === kind);
  }

  canPlaceOn(kind: BuildingKind, x: number, y: number, terrainKind: TerrainType): boolean {
    switch (kind) {
      case 'farm':
        return isFarmable(terrainKind);
      case 'well':
        return isPassable(terrainKind) && this.hasWaterNeighbour(x, y);
      case 'house':
      case 'storage':
      case 'research':
        return isPassable(terrainKind);
    }
  }

  researchAt(x: number, y: number): Building | undefined {
    const b = this.at(x, y);
    return b?.kind === 'research' ? b : undefined;
  }

  toSnapshot(): BuildingsSnapshot {
    return {
      nextId: this.nextId,
      buildings: this.allBuildings().map((b) => ({ ...b })),
    };
  }

  restoreFromSnapshot(snap: BuildingsSnapshot): void {
    this.byId.clear();
    this.byTile.clear();
    this.nextId = snap.nextId;
    for (const b of snap.buildings) {
      const withCondition: Building = { ...b, condition: b.condition ?? 1 };
      this.byId.set(b.id, withCondition);
      this.byTile.set(this.keyOf(b.x, b.y), withCondition);
    }
  }

  private keyOf(x: number, y: number): number {
    return y * this.width + x;
  }

  private hasWaterNeighbour(x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue;
        if (this.terrain.get(nx, ny) === 'water') return true;
      }
    }
    return false;
  }
}
