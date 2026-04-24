// Terrain — the typed set of tile kinds and helpers.
//
// Phase 1A surfaces only the five tile types listed in the spec (Section 2.1):
// grassland, forest, water, rock, and fertile soil. Buildings are a Phase 1B
// concern and live in a separate layer so terrain can stay immutable after
// world generation.

export type TerrainType =
  | 'grassland'
  | 'forest'
  | 'water'
  | 'rock'
  | 'fertile_soil';

export const TERRAIN_TYPES: readonly TerrainType[] = [
  'grassland',
  'forest',
  'water',
  'rock',
  'fertile_soil',
] as const;

/** Is this tile walkable on foot? Water and rock are impassable. */
export function isPassable(kind: TerrainType): boolean {
  return kind !== 'water' && kind !== 'rock';
}

/** Can crops be planted here? Spec: fertile soil only (Phase 1A baseline). */
export function isFarmable(kind: TerrainType): boolean {
  return kind === 'fertile_soil';
}

/** Does this tile block wind and provide partial shelter? Phase 1B will use this. */
export function isShelter(kind: TerrainType): boolean {
  return kind === 'forest' || kind === 'rock';
}
