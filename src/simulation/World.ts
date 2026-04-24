// World — the 64x64 tile grid and its terrain.
//
// Spec references:
// - Section 2.1: terrain types (grassland, forest, water, rock, fertile soil)
// - Section 3.2.1: simulation must be renderer-free. No Phaser imports here.
// - Section 5.1 (Mountaincore TiledMapFactory): adapt procedural generation
//   but simplify drastically. We only need plausible-looking terrain that
//   produces rivers, forests, and arable patches.
//
// Generation sketch:
// 1. Elevation field from multi-octave value noise, seeded from config.seed.
// 2. Moisture field from an independent noise stream.
// 3. Tile classification from (elevation, moisture):
//    elevation < SEA_LEVEL         -> water
//    elevation > MOUNTAIN_LEVEL    -> rock
//    moisture  > FOREST_WETNESS    -> forest
//    moisture  > FERTILE_WETNESS   -> fertile_soil
//    otherwise                     -> grassland
// 4. A few river carves: trace a descending path from a high-moisture peak to
//    the nearest water tile, painting water along the way. Phase 1A skips
//    this for simplicity — the lake-forming behaviour from sea-level already
//    produces bodies of water good enough to see weather moving over.
//
// All thresholds are constants here, not in GameConfig, because they are
// implementation details of this generator and the player should not tune
// them. A different biome algorithm would replace this file wholesale.

import {
  fbm2D,
  FloatGrid,
  Grid,
  type ReadonlyGrid,
  combineSeeds,
} from '@/utils';

import { TERRAIN_TYPES, type TerrainType } from './Terrain';

const ELEVATION_SEED_SALT = 0x71b1_5e10;
const MOISTURE_SEED_SALT = 0x6a15_7077;

const SEA_LEVEL = 0.38;
const MOUNTAIN_LEVEL = 0.78;
const FOREST_WETNESS = 0.62;
const FERTILE_WETNESS = 0.45;

export interface WorldInit {
  width: number;
  height: number;
  seed: number;
}

export interface WorldStateSnapshot {
  width: number;
  height: number;
  seed: number;
  /** Row-major terrain array length width*height. TerrainType strings. */
  terrain: TerrainType[];
  /** Row-major elevations length width*height. Range ~0..1. */
  elevation: number[];
  /** Row-major moisture length width*height. Range ~0..1. */
  moisture: number[];
}

/**
 * Immutable world: terrain is generated once in the constructor and never
 * mutated by the simulation after that. Phase 1B will add a separate
 * Buildings layer; terrain stays frozen.
 */
export class World {
  readonly width: number;
  readonly height: number;
  readonly seed: number;

  private readonly terrain: Grid<TerrainType>;
  private readonly elevation: FloatGrid;
  private readonly moisture: FloatGrid;

  constructor(init: WorldInit) {
    if (init.width <= 0 || init.height <= 0) {
      throw new Error(`World dimensions must be positive (got ${init.width}x${init.height})`);
    }
    this.width = init.width;
    this.height = init.height;
    this.seed = init.seed;

    const elevationSeed = combineSeeds(init.seed, ELEVATION_SEED_SALT);
    const moistureSeed = combineSeeds(init.seed, MOISTURE_SEED_SALT);

    this.elevation = new FloatGrid(init.width, init.height);
    this.moisture = new FloatGrid(init.width, init.height);
    this.terrain = new Grid<TerrainType>(init.width, init.height, 'grassland');

    // Feature scales are tuned for a 64x64 map: a frequency of 1/16 means the
    // dominant features span about four cells at octave 0, growing finer with
    // each octave. The 0.5 persistence and 2x lacunarity are textbook fBm.
    const baseFrequency = 1 / 16;

    for (let y = 0; y < init.height; y++) {
      for (let x = 0; x < init.width; x++) {
        const elev = fbm2D(elevationSeed, x, y, {
          octaves: 5,
          persistence: 0.5,
          lacunarity: 2,
          frequency: baseFrequency,
        });
        const moist = fbm2D(moistureSeed, x, y, {
          octaves: 4,
          persistence: 0.55,
          lacunarity: 2,
          frequency: baseFrequency,
        });
        this.elevation.set(x, y, elev);
        this.moisture.set(x, y, moist);
        this.terrain.set(x, y, classify(elev, moist));
      }
    }
  }

  /** Readonly view over terrain for the renderer. */
  get terrainView(): ReadonlyGrid<TerrainType> {
    return this.terrain;
  }

  /** Readonly view over elevation. */
  get elevationView(): ReadonlyGrid<number> {
    return this.elevation;
  }

  /** Readonly view over moisture. */
  get moistureView(): ReadonlyGrid<number> {
    return this.moisture;
  }

  terrainAt(x: number, y: number): TerrainType {
    return this.terrain.get(x, y);
  }

  elevationAt(x: number, y: number): number {
    return this.elevation.get(x, y);
  }

  moistureAt(x: number, y: number): number {
    return this.moisture.get(x, y);
  }

  /** Serialise to a JSON-safe snapshot. Used by save/load and for test equality. */
  toSnapshot(): WorldStateSnapshot {
    const terrain: TerrainType[] = new Array(this.width * this.height);
    const elevation: number[] = new Array(this.width * this.height);
    const moisture: number[] = new Array(this.width * this.height);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = y * this.width + x;
        terrain[i] = this.terrain.get(x, y);
        elevation[i] = this.elevation.get(x, y);
        moisture[i] = this.moisture.get(x, y);
      }
    }
    return {
      width: this.width,
      height: this.height,
      seed: this.seed,
      terrain,
      elevation,
      moisture,
    };
  }

  /** Tally of each terrain type — used by tests and the scenario exporter. */
  terrainHistogram(): Record<TerrainType, number> {
    const hist: Record<TerrainType, number> = {
      grassland: 0,
      forest: 0,
      water: 0,
      rock: 0,
      fertile_soil: 0,
    };
    this.terrain.forEach((_x, _y, kind) => {
      hist[kind]++;
    });
    return hist;
  }
}

function classify(elevation: number, moisture: number): TerrainType {
  if (elevation < SEA_LEVEL) return 'water';
  if (elevation > MOUNTAIN_LEVEL) return 'rock';
  if (moisture > FOREST_WETNESS) return 'forest';
  if (moisture > FERTILE_WETNESS) return 'fertile_soil';
  return 'grassland';
}

// Re-export the terrain type list so consumers can import from './World' if they want.
export { TERRAIN_TYPES };
