// palette.ts — placeholder colour palette for Phase 1A/1B.
//
// Phase 1B replaces agent/building placeholders with real sprites later.
// For now the renderer draws flat colours keyed off archetype / building kind.

import type { TerrainType } from '@/simulation';

export const TERRAIN_COLOURS: Record<TerrainType, number> = {
  grassland: 0x6aa84f,
  forest: 0x34652a,
  water: 0x2f5aa8,
  rock: 0x8a8a8a,
  fertile_soil: 0xa0733c,
};

/** Hue shift per degree C from the seasonal baseline — cool tint when cold, warm when hot. */
export const TEMP_TINT_COOL = 0x4f74d8;
export const TEMP_TINT_WARM = 0xd86a4f;

export const CLOUD_SHADOW_COLOUR = 0x000000;
export const RAIN_COLOUR = 0x79c0ff;

export const BUILDING_COLOURS: Record<'house' | 'farm' | 'storage' | 'well', number> = {
  house: 0xe6ecff,
  farm: 0xffcf73,
  storage: 0xc28a58,
  well: 0x79c0ff,
};

export const SELECTION_RING_COLOUR = 0xffffaa;
export const CRITICAL_RING_COLOUR = 0xff5c5c;

// WeatherBlob 4-colour palette. Eight blob types map to four colour
// families so the player can read a blob's nature at a glance from across
// the map. Sub-types are differentiated by glyph + saturation, not hue.
//
//   blue    — rain    (rain_band, warm_front)
//   grey    — storm   (storm)
//   orange  — heat    (heatwave, drought_dome)
//   white   — cold    (cold_front, cold_pool, fog)
export const BLOB_COLOUR_RAIN  = 0x4a8bd0;
export const BLOB_COLOUR_STORM = 0x4a4d58;
export const BLOB_COLOUR_HEAT  = 0xe6883d;
export const BLOB_COLOUR_COLD  = 0xd8e4f0;
