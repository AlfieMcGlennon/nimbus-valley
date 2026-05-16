// pixelArt.ts — procedural pixel-art generators.
//
// Everything that appears on the world canvas (terrain tiles, building
// sprites, villagers) is drawn at boot via Canvas 2D into an offscreen
// bitmap and handed to Phaser as a CanvasTexture. No external assets.
//
// Palette is deliberately tight — 22ish named colours across three
// shades each for terrain, plus warm wood/thatch/stone tones for
// buildings. Seasonal variants mostly shift the grass / forest /
// water palette and layer a snow pass in winter.
//
// Determinism: every tile takes a `tileHash` — a 32-bit integer derived
// from (worldSeed, x, y). The same hash always produces the same
// variant, so the same seed redraws the same village every run.

import { combineSeeds, hashInt } from '@/utils';
import type { Season, TerrainType } from '@/simulation';

// =====================================================================
// Palette
// =====================================================================

interface TerrainPalette {
  shadow: string;
  base: string;
  hi: string;
  flourish?: string; // occasional detail pixel — flower, pebble, ripple
  flourishB?: string;
}

const GRASS: Record<Season, TerrainPalette> = {
  spring: { shadow: '#3e6a2b', base: '#5a8b3a', hi: '#7aa84f', flourish: '#e8c4d4', flourishB: '#f0d4a8' },
  summer: { shadow: '#5a8140', base: '#7aa450', hi: '#9bc266', flourish: '#f0c266', flourishB: '#e8ddc7' },
  // Autumn warmed to amber/orange — playtest feedback said autumn grass barely
  // shifted from summer olive. These values now read clearly as autumn.
  autumn: { shadow: '#6a4a20', base: '#a06a2a', hi: '#c8893a', flourish: '#d8733a', flourishB: '#e8a050' },
  winter: { shadow: '#4a5040', base: '#6a705a', hi: '#8a907a', flourish: '#e8e8f0', flourishB: '#c8d0d8' },
};

const FOREST: Record<Season, { trunk: string; dark: string; mid: string; hi: string }> = {
  spring: { trunk: '#4a3525', dark: '#1f3818', mid: '#345524', hi: '#4a7030' },
  summer: { trunk: '#4a3525', dark: '#24401a', mid: '#3a5d28', hi: '#55803a' },
  autumn: { trunk: '#4a3525', dark: '#6a3a1a', mid: '#a05a28', hi: '#d8853a' },
  winter: { trunk: '#3a2818', dark: '#2a3530', mid: '#4a4a4a', hi: '#7a7a7a' },
};

const WATER: Record<Season, { deep: string; mid: string; hi: string; foam: string; ice?: string }> = {
  // Foam values pushed bluer so they don't read as snow petals on the
  // spring map. The old #a0c0e0 was too washed out at 8 px / tile.
  spring: { deep: '#1a335c', mid: '#2f5aa8', hi: '#5a8cc8', foam: '#7ca8d8' },
  summer: { deep: '#1e3a6a', mid: '#3566b8', hi: '#6a9cd0', foam: '#85b8e0' },
  autumn: { deep: '#1a2e52', mid: '#2a4e94', hi: '#4a78b0', foam: '#7099c4' },
  winter: { deep: '#1a2838', mid: '#2a3a54', hi: '#5a7088', foam: '#a0b8c8', ice: '#d8e0ea' },
};

const ROCK: Record<Season, { shadow: string; base: string; hi: string; crack: string }> = {
  spring: { shadow: '#3a3a3a', base: '#6a6a6a', hi: '#8a8a8a', crack: '#2a2a2a' },
  summer: { shadow: '#3a3a3a', base: '#6a6a6a', hi: '#8a8a8a', crack: '#2a2a2a' },
  autumn: { shadow: '#403a30', base: '#6a6558', hi: '#8a8474', crack: '#2a2820' },
  winter: { shadow: '#404850', base: '#707880', hi: '#a0a8b0', crack: '#202830' },
};

const SOIL: Record<Season, { shadow: string; base: string; hi: string; crop?: string }> = {
  spring: { shadow: '#3a2818', base: '#6a4d35', hi: '#8a6a4a', crop: '#5a8b3a' },
  summer: { shadow: '#4a3520', base: '#7a5a3a', hi: '#9a7a52', crop: '#c8a050' },
  autumn: { shadow: '#4a2818', base: '#7a4a2a', hi: '#9a6a40', crop: '#a06a2a' },
  winter: { shadow: '#3a3525', base: '#5a5548', hi: '#7a7565', crop: '#c8d0d8' },
};

const SNOW = '#e8e8f0';
const SNOW_SHADOW = '#b8b8c8';

// Building palette (season-independent for now; snow overlay lands on roof in winter).
const BUILDING = {
  thatch: '#d4a256',
  thatchDark: '#a57a3a',
  thatchHi: '#f0c266',
  wallWood: '#8a6a4a',
  wallWoodDark: '#5a4225',
  wallStone: '#7a7a7a',
  wallStoneDark: '#4a4a4a',
  door: '#3a2818',
  window: '#f0c266',
  windowDark: '#8a6a3a',
  silver: '#c8d0e0',
  brass: '#d4a256',
  brassHi: '#f0c266',
  barnRed: '#8a4028',
  barnRedDark: '#5a2818',
  flag: '#d84f4f',
  roofPeak: '#6a4a2a',
};

// =====================================================================
// Tile drawing
// =====================================================================

/** Derive a stable 32-bit hash from (worldSeed, x, y). */
export function tileHash(worldSeed: number, x: number, y: number): number {
  return combineSeeds(worldSeed, x | 0, y | 0);
}

/** Draw a single tile's pixel art at (0,0) of the given 2D context. */
export function drawTile(
  ctx: CanvasRenderingContext2D,
  kind: TerrainType,
  season: Season,
  h: number,
  px: number,
): void {
  switch (kind) {
    case 'grassland': drawGrass(ctx, season, h, px); break;
    case 'forest': drawForest(ctx, season, h, px); break;
    case 'water': drawWater(ctx, season, h, px); break;
    case 'rock': drawRock(ctx, season, h, px); break;
    case 'fertile_soil': drawSoil(ctx, season, h, px); break;
  }
  if (season === 'winter' && kind !== 'water' && kind !== 'rock') {
    addSnowDusting(ctx, h, px);
  }
}

// A small deterministic pixel picker — draws between 0 and `count` 1x1 pixels
// at positions chosen from `h`. Used to sprinkle highlights, shadows, flowers.
function sprinkle(
  ctx: CanvasRenderingContext2D,
  h: number,
  count: number,
  px: number,
  colour: string,
  seedOffset = 0,
): void {
  ctx.fillStyle = colour;
  for (let i = 0; i < count; i++) {
    const hh = hashInt(h + i * 23 + seedOffset);
    const x = hh % px;
    const y = Math.floor((hh / px) % px);
    ctx.fillRect(x, y, 1, 1);
  }
}

function drawGrass(ctx: CanvasRenderingContext2D, season: Season, h: number, px: number): void {
  const pal = GRASS[season];
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, px, px);
  // Shadow speckles — gives the tile texture without looking noisy
  sprinkle(ctx, h, Math.max(2, Math.floor(px * 0.4)), px, pal.shadow, 1);
  sprinkle(ctx, h, Math.max(2, Math.floor(px * 0.3)), px, pal.hi, 7);
  // Flower tile. Playtest asked for flowers to punctuate, not carpet — now
  // 1 in 64 tiles (~1.5%). Spring still gets a delicate bloom but the
  // effect stops overwhelming the grass pattern.
  if ((h & 0x3f) === 0 && season !== 'winter' && pal.flourish) {
    const hh = hashInt(h + 31);
    const fx = hh % Math.max(1, px - 1);
    const fy = Math.floor((hh / Math.max(1, px - 1)) % Math.max(1, px - 1));
    ctx.fillStyle = pal.flourish;
    ctx.fillRect(fx, fy, 1, 1);
    if (pal.flourishB) {
      ctx.fillStyle = pal.flourishB;
      ctx.fillRect(fx + 1, fy, 1, 1);
    }
  }
  // Dirt patch tile, 1 in 16
  if ((h & 0xf) === 5) {
    const dh = hashInt(h + 97);
    const dx = dh % Math.max(1, px - 2);
    const dy = Math.floor((dh / Math.max(1, px - 2)) % Math.max(1, px - 2));
    ctx.fillStyle = season === 'winter' ? SNOW_SHADOW : '#6a4d35';
    ctx.fillRect(dx, dy, 2, 1);
  }
}

function drawForest(ctx: CanvasRenderingContext2D, season: Season, h: number, px: number): void {
  // Start with grass underneath so tree silhouettes don't sit on nothing
  drawGrass(ctx, season, hashInt(h + 0xf00d), px);
  const pal = FOREST[season];
  // One tree per tile, placed roughly in the middle. Tree size scales with px.
  const trunkW = Math.max(1, Math.floor(px / 6));
  const trunkH = Math.max(2, Math.floor(px / 3));
  const crownR = Math.max(2, Math.floor(px * 0.38));
  const cx = Math.floor(px / 2) + ((hashInt(h + 3) % 3) - 1);
  const cy = Math.floor(px * 0.55) + ((hashInt(h + 5) % 3) - 1);
  // Trunk
  ctx.fillStyle = pal.trunk;
  ctx.fillRect(cx - Math.floor(trunkW / 2), cy, trunkW, trunkH);
  // Crown — rough circle drawn as nested squares
  ctx.fillStyle = pal.dark;
  ctx.fillRect(cx - crownR, cy - crownR, crownR * 2, crownR * 2);
  ctx.fillStyle = pal.mid;
  ctx.fillRect(cx - crownR + 1, cy - crownR + 1, crownR * 2 - 2, crownR * 2 - 2);
  // Shape the crown — erase corners to look circular
  ctx.fillStyle = GRASS[season].base;
  ctx.fillRect(cx - crownR, cy - crownR, 1, 1);
  ctx.fillRect(cx + crownR - 1, cy - crownR, 1, 1);
  ctx.fillRect(cx - crownR, cy + crownR - 1, 1, 1);
  ctx.fillRect(cx + crownR - 1, cy + crownR - 1, 1, 1);
  // Highlight pixels
  ctx.fillStyle = pal.hi;
  const hh = hashInt(h + 11);
  for (let i = 0; i < 3; i++) {
    const hx = cx - crownR + 1 + ((hh >> (i * 3)) & 0x3);
    const hy = cy - crownR + 1 + ((hh >> (i * 3 + 2)) & 0x3);
    ctx.fillRect(hx, hy, 1, 1);
  }
  // Winter: bare trunk with a skeletal branch cross so trees read as
  // trees from above, not brown blobs. Trunk extends up where the crown
  // was; two diagonal branches + horizontal branches fan out.
  if (season === 'winter') {
    // Clear the whole crown area back to grass.
    ctx.fillStyle = GRASS[season].base;
    ctx.fillRect(cx - crownR, cy - crownR, crownR * 2, crownR * 2 - 1);
    // Trunk column extends up through where the crown sat.
    ctx.fillStyle = pal.trunk;
    ctx.fillRect(cx - Math.floor(trunkW / 2), cy - crownR, trunkW, trunkH + crownR);
    // Bare branches radiating from the top of the trunk. Symmetric cross
    // plus a diagonal asymmetric branch for variety.
    const branchY = cy - crownR + Math.max(1, Math.floor(crownR * 0.3));
    const branchLen = Math.max(2, Math.floor(crownR * 0.85));
    // Left branch
    ctx.fillRect(cx - branchLen, branchY, branchLen, 1);
    // Right branch — slightly lower for asymmetry
    ctx.fillRect(cx, branchY + 1, branchLen, 1);
    // Short diagonal up-right
    for (let i = 0; i < Math.max(2, Math.floor(crownR * 0.5)); i++) {
      ctx.fillRect(cx + i, branchY - i, 1, 1);
    }
    // Short diagonal up-left
    for (let i = 0; i < Math.max(2, Math.floor(crownR * 0.4)); i++) {
      ctx.fillRect(cx - i, branchY - i - 1, 1, 1);
    }
    // Snow-dusted branch tips — one pixel of bright white where a branch
    // catches the light.
    ctx.fillStyle = SNOW;
    ctx.fillRect(cx - branchLen, branchY, 1, 1);
    ctx.fillRect(cx + branchLen - 1, branchY + 1, 1, 1);
  }
}

function drawWater(ctx: CanvasRenderingContext2D, season: Season, h: number, px: number): void {
  // INVARIANT: this function never paints anything that could read as a
  // grassland flourish (pale pink/white speck). Playtesters mistook the
  // earlier single-pixel foam on spring water for "flowers" — fixed by
  // (a) lowering foam density and (b) keeping the colour clearly blue.
  const pal = WATER[season];
  ctx.fillStyle = pal.mid;
  ctx.fillRect(0, 0, px, px);
  // Dark patches for depth
  sprinkle(ctx, h, Math.max(3, Math.floor(px * 0.5)), px, pal.deep, 13);
  // Ripple highlights — draw small horizontal 2px lines
  ctx.fillStyle = pal.hi;
  const ripples = Math.max(1, Math.floor(px / 4));
  for (let i = 0; i < ripples; i++) {
    const hh = hashInt(h + i * 17);
    const rx = hh % Math.max(1, px - 1);
    const ry = Math.floor((hh / Math.max(1, px - 1)) % px);
    ctx.fillRect(rx, ry, 2, 1);
  }
  // Foam occasional single pixel — was 25% of tiles, now 6% so it doesn't
  // get mistaken for spring flowers / snow petals.
  ctx.fillStyle = pal.foam;
  const fh = hashInt(h + 41);
  if ((fh & 0xf) === 0) {
    ctx.fillRect(fh % px, (fh >> 4) % px, 1, 1);
  }
  // Winter: ice crust with a broader coverage and an edge-trim along the
  // top / left so neighbouring water tiles form a visible frozen rim.
  if (season === 'winter' && pal.ice) {
    // Sparse floating plates across the surface.
    ctx.fillStyle = pal.ice;
    const plates = Math.max(3, Math.floor(px * 0.6));
    for (let i = 0; i < plates; i++) {
      const ih = hashInt(h + 77 + i * 7);
      const ix = ih % px;
      const iy = (ih >> 4) % px;
      ctx.fillRect(ix, iy, 2, 1);
      if ((ih & 0x3) === 0) ctx.fillRect(ix, iy + 1, 1, 1);
    }
    // Top-edge rime — a 1-pixel band of brighter ice where wind has
    // scoured the surface.
    ctx.fillStyle = '#f0f4f8';
    for (let x = 0; x < px; x++) {
      if ((hashInt(h + x * 11) & 0x3) === 0) ctx.fillRect(x, 0, 1, 1);
    }
    // Shore crust — darker ice shadow along one edge, picked by hash.
    ctx.fillStyle = '#a8b4c4';
    const edge = h & 0x3;
    if (edge === 0) ctx.fillRect(0, 0, px, 1);
    else if (edge === 1) ctx.fillRect(px - 1, 0, 1, px);
    else if (edge === 2) ctx.fillRect(0, px - 1, px, 1);
    else ctx.fillRect(0, 0, 1, px);
  }
}

function drawRock(ctx: CanvasRenderingContext2D, season: Season, h: number, px: number): void {
  const pal = ROCK[season];
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, px, px);
  // Fracture crack — one diagonal line of darker pixels
  ctx.fillStyle = pal.crack;
  const steps = Math.max(2, Math.floor(px * 0.7));
  const startX = hashInt(h + 3) % Math.max(1, px - steps);
  const startY = hashInt(h + 7) % Math.max(1, px - steps);
  const dir = (hashInt(h + 11) & 0x1) === 0 ? 1 : -1;
  for (let s = 0; s < steps; s++) {
    ctx.fillRect(startX + s, Math.min(px - 1, Math.max(0, startY + s * dir)), 1, 1);
  }
  // Highlights
  sprinkle(ctx, h, Math.max(2, Math.floor(px * 0.3)), px, pal.hi, 23);
  sprinkle(ctx, h, Math.max(1, Math.floor(px * 0.2)), px, pal.shadow, 51);
}

function drawSoil(ctx: CanvasRenderingContext2D, season: Season, h: number, px: number): void {
  const pal = SOIL[season];
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, px, px);
  // Tilled rows — horizontal stripes
  ctx.fillStyle = pal.shadow;
  const rowSpacing = Math.max(2, Math.floor(px / 4));
  for (let y = 1; y < px; y += rowSpacing) ctx.fillRect(0, y, px, 1);
  ctx.fillStyle = pal.hi;
  for (let y = 0; y < px; y += rowSpacing) ctx.fillRect(0, y, px, 1);
  // Crop specks, season-shifted colour
  if (pal.crop && season !== 'winter') {
    ctx.fillStyle = pal.crop;
    sprinkle(ctx, h, Math.max(2, Math.floor(px * 0.35)), px, pal.crop, 101);
  }
}

function addSnowDusting(ctx: CanvasRenderingContext2D, h: number, px: number): void {
  // A few pixels of snow scattered on top of the tile, a slightly heavier
  // patch in one corner so neighbouring tiles look like drifts.
  ctx.fillStyle = SNOW;
  sprinkle(ctx, h + 0xbeef, Math.max(2, Math.floor(px * 0.25)), px, SNOW, 200);
  // A small drift in one corner
  const corner = h & 0x3;
  const size = Math.max(2, Math.floor(px * 0.35));
  let dx = 0;
  let dy = 0;
  if (corner === 1) dx = px - size;
  else if (corner === 2) dy = px - size;
  else if (corner === 3) { dx = px - size; dy = px - size; }
  ctx.fillStyle = SNOW_SHADOW;
  ctx.fillRect(dx, dy, size, 1);
  ctx.fillRect(dx, dy + 1, size - 1, 1);
  ctx.fillStyle = SNOW;
  ctx.fillRect(dx + 1, dy, size - 1, 1);
}

// =====================================================================
// Building sprites
// =====================================================================

export type BuildingKind = 'house' | 'farm' | 'storage' | 'well' | 'research';

/**
 * Build an offscreen canvas containing the sprite for a building kind at the
 * given pixel size. Buildings span 2 tiles visually — the output canvas is
 * (2*tilePx × 2*tilePx). Caller draws this at the building's world position
 * offset by half a tile so the sprite centres on the tile.
 */
export function buildingSprite(
  kind: BuildingKind,
  season: Season,
  tilePx: number,
): HTMLCanvasElement {
  const size = tilePx * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  switch (kind) {
    case 'house': drawHouseSprite(ctx, size); break;
    case 'farm': drawFarmSprite(ctx, size, season); break;
    case 'storage': drawStorageSprite(ctx, size); break;
    case 'well': drawWellSprite(ctx, size, season); break;
    case 'research': drawResearchSprite(ctx, size); break;
  }
  if (season === 'winter' && kind !== 'well') {
    addRoofSnow(ctx, size, kind);
  }
  return canvas;
}

function drawHouseSprite(ctx: CanvasRenderingContext2D, s: number): void {
  // Thatched cottage. Walls on the bottom 60%, roof on the top 40%.
  const wallY = Math.floor(s * 0.45);
  const wallH = s - wallY - 1;
  // Walls
  ctx.fillStyle = BUILDING.wallWood;
  ctx.fillRect(1, wallY, s - 2, wallH);
  // Wall shadow column on the right
  ctx.fillStyle = BUILDING.wallWoodDark;
  ctx.fillRect(s - 3, wallY, 2, wallH);
  // Horizontal wood plank grain
  const plankRows = Math.max(2, Math.floor(s / 6));
  for (let i = 1; i < plankRows; i++) {
    const y = wallY + Math.floor((wallH * i) / plankRows);
    ctx.fillRect(1, y, s - 2, 1);
  }
  // Door
  const doorW = Math.max(2, Math.floor(s * 0.2));
  const doorH = Math.max(3, Math.floor(wallH * 0.6));
  ctx.fillStyle = BUILDING.door;
  const dx = Math.floor(s / 2) - Math.floor(doorW / 2);
  ctx.fillRect(dx, s - 1 - doorH, doorW, doorH);
  // Doorknob
  ctx.fillStyle = BUILDING.brassHi;
  ctx.fillRect(dx + doorW - 1, s - 1 - Math.floor(doorH / 2), 1, 1);
  // Window
  const winSize = Math.max(2, Math.floor(s / 7));
  ctx.fillStyle = BUILDING.window;
  ctx.fillRect(2, wallY + 2, winSize, winSize);
  ctx.fillStyle = BUILDING.windowDark;
  ctx.fillRect(2 + Math.floor(winSize / 2), wallY + 2, 1, winSize);
  ctx.fillRect(2, wallY + 2 + Math.floor(winSize / 2), winSize, 1);
  // Thatch roof — triangular silhouette stepped down each row
  for (let row = 0; row < wallY; row++) {
    const inset = Math.floor((wallY - row) * 0.8);
    const rowX = Math.max(0, inset);
    const rowW = s - rowX * 2;
    ctx.fillStyle = row < 2 ? BUILDING.thatchHi : BUILDING.thatch;
    ctx.fillRect(rowX, row, rowW, 1);
  }
  // Roof shadow bottom edge
  ctx.fillStyle = BUILDING.thatchDark;
  ctx.fillRect(0, wallY - 1, s, 1);
  // Chimney
  const chimH = Math.max(2, Math.floor(s * 0.18));
  const chimW = Math.max(1, Math.floor(s * 0.12));
  const chimX = Math.floor(s * 0.72);
  ctx.fillStyle = BUILDING.wallStone;
  ctx.fillRect(chimX, 0, chimW, chimH);
  ctx.fillStyle = BUILDING.wallStoneDark;
  ctx.fillRect(chimX + chimW - 1, 0, 1, chimH);
  // Smoke puff
  ctx.fillStyle = 'rgba(232, 221, 199, 0.65)';
  ctx.fillRect(chimX - 1, 0, 1, 1);
  ctx.fillRect(chimX, -1 + 0, chimW, 1);
}

function drawFarmSprite(
  ctx: CanvasRenderingContext2D,
  s: number,
  season: Season,
): void {
  // Fenced plot with visible crop rows, flatter in winter.
  // Soil base
  const soilPal = SOIL[season];
  ctx.fillStyle = soilPal.base;
  ctx.fillRect(1, 1, s - 2, s - 2);
  // Tilled rows
  ctx.fillStyle = soilPal.shadow;
  for (let y = 3; y < s - 1; y += 3) ctx.fillRect(1, y, s - 2, 1);
  // Crop sprouts — not in winter
  if (season !== 'winter' && soilPal.crop) {
    ctx.fillStyle = soilPal.crop;
    for (let y = 2; y < s - 1; y += 3) {
      for (let x = 2; x < s - 1; x += 2) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // Summer-ish tall wheat
    if (season === 'summer') {
      ctx.fillStyle = '#f0c266';
      for (let x = 3; x < s - 1; x += 3) ctx.fillRect(x, 2, 1, 1);
    }
  }
  // Fence posts at corners and midpoints
  ctx.fillStyle = BUILDING.wallWood;
  const posts = [0, Math.floor(s / 2) - 1, s - 1];
  for (const px of posts) {
    ctx.fillRect(px, 0, 1, s);
  }
  for (const py of [0, Math.floor(s / 2) - 1, s - 1]) {
    ctx.fillRect(0, py, s, 1);
  }
}

function drawStorageSprite(ctx: CanvasRenderingContext2D, s: number): void {
  // Barn / silo — red walls, white roof, wider than house.
  const roofH = Math.floor(s * 0.42);
  // Walls
  ctx.fillStyle = BUILDING.barnRed;
  ctx.fillRect(0, roofH, s, s - roofH);
  ctx.fillStyle = BUILDING.barnRedDark;
  ctx.fillRect(s - 2, roofH, 2, s - roofH);
  ctx.fillRect(0, s - 1, s, 1);
  // Big door
  const doorW = Math.max(3, Math.floor(s * 0.4));
  const doorH = Math.max(4, s - roofH - 1);
  const dx = Math.floor(s / 2) - Math.floor(doorW / 2);
  ctx.fillStyle = BUILDING.door;
  ctx.fillRect(dx, roofH + 1, doorW, doorH);
  ctx.fillStyle = BUILDING.wallWood;
  ctx.fillRect(dx + Math.floor(doorW / 2), roofH + 1, 1, doorH);
  // Roof — flat top with slight overhang
  for (let row = 0; row < roofH; row++) {
    const inset = Math.floor(row * 0.4);
    ctx.fillStyle = row < 2 ? '#d8d8d0' : '#a0a090';
    ctx.fillRect(inset, row, s - inset * 2, 1);
  }
  // Hayloft window
  ctx.fillStyle = BUILDING.window;
  ctx.fillRect(Math.floor(s / 2) - 1, Math.floor(roofH * 0.55), 2, 2);
}

function drawWellSprite(
  ctx: CanvasRenderingContext2D,
  s: number,
  season: Season,
): void {
  const cx = Math.floor(s / 2);
  const cy = Math.floor(s * 0.6);
  const rim = Math.floor(s * 0.42);
  // Stone rim — octagon-ish
  ctx.fillStyle = BUILDING.wallStone;
  ctx.fillRect(cx - rim, cy - Math.floor(rim * 0.6), rim * 2, Math.floor(rim * 1.2));
  ctx.fillRect(cx - Math.floor(rim * 0.6), cy - rim, Math.floor(rim * 1.2), rim * 2);
  ctx.fillStyle = BUILDING.wallStoneDark;
  // Rim shadow
  ctx.fillRect(cx - rim, cy + Math.floor(rim * 0.4), rim * 2, 2);
  // Water
  ctx.fillStyle = WATER[season].mid;
  const waterR = Math.floor(rim * 0.5);
  ctx.fillRect(cx - waterR, cy - waterR, waterR * 2, waterR * 2);
  ctx.fillStyle = WATER[season].hi;
  ctx.fillRect(cx - waterR, cy - waterR, 2, 1);
  // Pole + roof
  ctx.fillStyle = BUILDING.wallWood;
  const poleY = cy - rim - 2;
  ctx.fillRect(cx - rim + 1, 2, 1, poleY - 2);
  ctx.fillRect(cx + rim - 2, 2, 1, poleY - 2);
  // Roof
  ctx.fillStyle = BUILDING.thatch;
  const roofW = rim * 2 + 2;
  ctx.fillRect(cx - rim - 1, 1, roofW, 2);
  ctx.fillStyle = BUILDING.thatchDark;
  ctx.fillRect(cx - rim - 1, 3, roofW, 1);
  // Bucket on rope
  ctx.fillStyle = BUILDING.door;
  ctx.fillRect(cx, 4, 1, 3);
  ctx.fillStyle = BUILDING.wallWood;
  ctx.fillRect(cx - 1, 7, 3, 2);
  ctx.fillStyle = BUILDING.thatchDark;
  ctx.fillRect(cx - 1, 7, 3, 1);
}

function drawResearchSprite(ctx: CanvasRenderingContext2D, s: number): void {
  // Observatory — stone tower with domed top, weather vane, window.
  const towerTop = Math.floor(s * 0.35);
  const towerW = Math.floor(s * 0.7);
  const towerX = Math.floor((s - towerW) / 2);
  // Stone tower
  ctx.fillStyle = BUILDING.wallStone;
  ctx.fillRect(towerX, towerTop, towerW, s - towerTop - 1);
  ctx.fillStyle = BUILDING.wallStoneDark;
  ctx.fillRect(towerX + towerW - 2, towerTop, 2, s - towerTop - 1);
  ctx.fillRect(towerX, s - 1, towerW, 1);
  // Stone course marks
  ctx.fillStyle = BUILDING.wallStoneDark;
  for (let y = towerTop + 2; y < s - 2; y += 3) {
    for (let x = towerX + 1; x < towerX + towerW - 1; x += 3) {
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Arched window
  ctx.fillStyle = BUILDING.window;
  const wY = s - Math.floor(s * 0.35);
  const wW = Math.max(2, Math.floor(s / 5));
  ctx.fillRect(Math.floor(s / 2) - Math.floor(wW / 2), wY, wW, wW);
  ctx.fillStyle = BUILDING.windowDark;
  ctx.fillRect(Math.floor(s / 2), wY, 1, wW);
  // Door
  ctx.fillStyle = BUILDING.door;
  const doorW = Math.max(2, Math.floor(s * 0.18));
  ctx.fillRect(Math.floor(s / 2) - Math.floor(doorW / 2), s - Math.floor(s * 0.2), doorW, Math.floor(s * 0.2) - 1);
  // Dome
  const domeCx = Math.floor(s / 2);
  const domeCy = towerTop;
  const domeR = Math.floor(towerW * 0.45);
  // Rough filled semicircle — draw rows of decreasing width
  for (let dy = 0; dy < domeR; dy++) {
    const dw = Math.floor(Math.sqrt(domeR * domeR - dy * dy));
    ctx.fillStyle = dy < 2 ? BUILDING.brassHi : BUILDING.brass;
    ctx.fillRect(domeCx - dw, domeCy - dy, dw * 2, 1);
  }
  // Highlight stripe
  ctx.fillStyle = BUILDING.brassHi;
  ctx.fillRect(domeCx - Math.floor(domeR * 0.55), domeCy - Math.floor(domeR * 0.7), 2, 1);
  // Weather vane — thin rod + pennant
  ctx.fillStyle = BUILDING.wallStoneDark;
  ctx.fillRect(domeCx, 0, 1, domeCy - domeR + 1);
  ctx.fillStyle = BUILDING.flag;
  ctx.fillRect(domeCx + 1, 1, 3, 1);
  ctx.fillRect(domeCx + 1, 2, 2, 1);
}

function addRoofSnow(
  ctx: CanvasRenderingContext2D,
  s: number,
  kind: BuildingKind,
): void {
  // Simple snowline across the top ~30% of the sprite.
  const h = Math.floor(s * 0.25);
  ctx.fillStyle = SNOW;
  // Dusting across upper area
  for (let y = 0; y < h; y++) {
    const gap = 2 + (y & 1);
    for (let x = (y & 1); x < s; x += gap) {
      // Only draw over non-transparent pixels — sample first
      const alpha = ctx.getImageData(x, y, 1, 1).data[3] ?? 0;
      if (alpha > 0) ctx.fillRect(x, y, 1, 1);
    }
  }
  if (kind === 'research') {
    // Extra dusting on the dome
    ctx.fillStyle = SNOW_SHADOW;
    ctx.fillRect(Math.floor(s / 2) - 2, Math.floor(s * 0.28), 4, 1);
  }
}

// =====================================================================
// Villagers
// =====================================================================

/**
 * Generate a tiny humanoid pixel-art villager sprite. Each archetype has a
 * distinct body colour. Two frames per archetype produce a subtle walk cycle.
 *
 * Canvas size: 12 × 16 pixels. Sprite is centred horizontally; feet at the
 * bottom so setOrigin(0.5, 0.85) on the Image aligns the feet to the tile
 * the agent is currently on.
 */
export type ArchetypeKey =
  | 'cautious' | 'explorer' | 'social' | 'industrious' | 'analytical';

export function villagerSprite(
  archetype: ArchetypeKey,
  frame: 0 | 1,
): HTMLCanvasElement {
  const w = 12;
  const h = 16;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const body = ARCHETYPE_BODY[archetype];
  const bodyShadow = shadeColour(body, 0.7);
  const bodyHi = shadeColour(body, 1.2);
  const hair = ARCHETYPE_HAIR[archetype];
  const skin = '#e8c08a';
  const skinShadow = '#c08a5a';
  const darkPx = '#1f1510';
  const shoes = '#3a2818';
  const trousers = '#4a3525';

  const bob = frame === 1 ? 0 : -1; // frame 1 = planted, frame 0 = lifted by 1px

  // Head (rows 1-4). 4 wide.
  ctx.fillStyle = hair;
  ctx.fillRect(4, 1 + bob, 4, 2);   // hair cap
  ctx.fillStyle = skin;
  ctx.fillRect(4, 3 + bob, 4, 3);   // face
  ctx.fillStyle = skinShadow;
  ctx.fillRect(7, 3 + bob, 1, 3);   // face shadow
  ctx.fillStyle = darkPx;
  ctx.fillRect(5, 4 + bob, 1, 1);   // eye L
  ctx.fillRect(6, 4 + bob, 1, 1);   // eye R — close-set for pixel cuteness

  // Neck (1 row)
  ctx.fillStyle = skinShadow;
  ctx.fillRect(5, 6 + bob, 2, 1);

  // Torso (rows 7-10, 6 wide)
  ctx.fillStyle = body;
  ctx.fillRect(3, 7 + bob, 6, 4);
  ctx.fillStyle = bodyShadow;
  ctx.fillRect(7, 7 + bob, 2, 4);   // right-side shadow
  ctx.fillStyle = bodyHi;
  ctx.fillRect(3, 7 + bob, 1, 1);   // small highlight pixel

  // Arms (rows 7-9 at cols 2 and 9)
  ctx.fillStyle = body;
  ctx.fillRect(2, 8 + bob, 1, 2);
  ctx.fillRect(9, 8 + bob, 1, 2);
  ctx.fillStyle = skin;
  ctx.fillRect(2, 10 + bob, 1, 1);  // left hand
  ctx.fillRect(9, 10 + bob, 1, 1);  // right hand

  // Belt — a 1-pixel darker row at the waist
  ctx.fillStyle = darkPx;
  ctx.fillRect(3, 11 + bob, 6, 1);

  // Legs — two separate "trouser" blocks; walk cycle shifts which foot is down
  ctx.fillStyle = trousers;
  if (frame === 0) {
    ctx.fillRect(3, 12, 2, 3);  // left leg forward
    ctx.fillRect(7, 12, 2, 4);  // right leg planted
  } else {
    ctx.fillRect(3, 12, 2, 4);
    ctx.fillRect(7, 12, 2, 3);
  }
  // Shoes — bottom row of each leg
  ctx.fillStyle = shoes;
  if (frame === 0) {
    ctx.fillRect(3, 15, 2, 1);
    ctx.fillRect(7, 15, 3, 1);
  } else {
    ctx.fillRect(3, 15, 3, 1);
    ctx.fillRect(7, 15, 2, 1);
  }

  // Calling accessory — small object held to the right of the body so the
  // archetype's calling reads at a glance: wood bundle for Survivor, walking
  // stick for Pioneer, horn for Communicator, book for Scholar, thermometer
  // for Forecaster.
  drawCallingAccessory(ctx, archetype, bob);

  return canvas;
}

function drawCallingAccessory(
  ctx: CanvasRenderingContext2D,
  archetype: ArchetypeKey,
  bob: number,
): void {
  switch (archetype) {
    case 'cautious': {
      // Wood bundle (Survivor) — small brown block with a darker strap.
      ctx.fillStyle = '#7a4a22';
      ctx.fillRect(10, 9 + bob, 2, 2);
      ctx.fillStyle = '#3a2010';
      ctx.fillRect(10, 10 + bob, 2, 1);
      return;
    }
    case 'explorer': {
      // Walking stick (Pioneer) — tall thin pole.
      ctx.fillStyle = '#5a3a18';
      ctx.fillRect(10, 8 + bob, 1, 6);
      ctx.fillStyle = '#cf9952';
      ctx.fillRect(10, 8 + bob, 1, 1);
      return;
    }
    case 'social': {
      // Horn (Communicator) — brass cone flaring outward.
      ctx.fillStyle = '#d4a256';
      ctx.fillRect(10, 9 + bob, 1, 1);
      ctx.fillRect(10, 10 + bob, 2, 1);
      ctx.fillStyle = '#f0c878';
      ctx.fillRect(11, 10 + bob, 1, 1);
      return;
    }
    case 'industrious': {
      // Book (Scholar) — small rectangle with a coloured spine.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(10, 9 + bob, 2, 2);
      ctx.fillStyle = '#b53a3a';
      ctx.fillRect(10, 9 + bob, 1, 2);
      return;
    }
    case 'analytical': {
      // Thermometer (Forecaster) — silver tube with a red bulb at the tip.
      ctx.fillStyle = '#c5c8d0';
      ctx.fillRect(10, 9 + bob, 1, 4);
      ctx.fillStyle = '#d04040';
      ctx.fillRect(10, 12 + bob, 1, 1);
      return;
    }
  }
}

const ARCHETYPE_BODY: Record<ArchetypeKey, string> = {
  cautious:    '#6dcaff',
  explorer:    '#ffd96d',
  social:      '#ff8fd1',
  industrious: '#b28c59',
  analytical:  '#9d7bff',
};

const ARCHETYPE_HAIR: Record<ArchetypeKey, string> = {
  cautious:    '#2a4a6a',
  explorer:    '#8a5a20',
  social:      '#9a3a6a',
  industrious: '#3a2818',
  analytical:  '#3a2a6a',
};

function shadeColour(hex: string, factor: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const rr = clampByte(r * factor);
  const gg = clampByte(g * factor);
  const bb = clampByte(b * factor);
  return `#${rr.toString(16).padStart(2, '0')}${gg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`;
}
function clampByte(v: number): number {
  return Math.min(255, Math.max(0, Math.round(v)));
}

// =====================================================================
// Title scene — pixel-art hero illustration for the start screen
// =====================================================================

/**
 * Draw a seasonal valley scene onto a canvas. Meant for CSS background
 * use — the caller can `canvas.toDataURL()` and feed it into a
 * `background-image: url(...)` rule. The canvas is 320x180 pixels
 * with `image-rendering: pixelated` scaling expected at display time.
 */
/** Width / height of the start-screen scene canvas. Exported so the cloud
 *  drift layer matches its proportions. */
export const TITLE_SCENE_W = 320;
export const TITLE_SCENE_H = 180;

export function titleSceneCanvas(season: Season): HTMLCanvasElement {
  const W = TITLE_SCENE_W;
  const H = TITLE_SCENE_H;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // ---- Sky gradient ----
  const sky = getSkyForSeason(season);
  for (let y = 0; y < H * 0.7; y++) {
    const t = y / (H * 0.7);
    ctx.fillStyle = lerpColour(sky.top, sky.bottom, t);
    ctx.fillRect(0, y, W, 1);
  }

  // Stars / moon for a twilight feeling (winter) ----
  if (season === 'winter' || season === 'autumn') {
    ctx.fillStyle = '#e8ddc7';
    for (let i = 0; i < 25; i++) {
      const sh = hashInt(0x1111 + i * 17);
      const sx = sh % W;
      const sy = (sh >> 8) % Math.floor(H * 0.4);
      ctx.fillRect(sx, sy, 1, 1);
    }
  }

  // ---- Distant hill line ----
  const hillY = Math.floor(H * 0.55);
  ctx.fillStyle = sky.hillFar;
  for (let x = 0; x < W; x++) {
    const bump = Math.floor(Math.sin(x * 0.04) * 6 + Math.sin(x * 0.01) * 10);
    ctx.fillRect(x, hillY + bump, 1, H - (hillY + bump));
  }

  // ---- Middle hill ----
  ctx.fillStyle = sky.hillMid;
  const midY = Math.floor(H * 0.62);
  for (let x = 0; x < W; x++) {
    const bump = Math.floor(Math.sin(x * 0.05 + 0.7) * 5 + Math.sin(x * 0.02) * 6);
    ctx.fillRect(x, midY + bump, 1, H - (midY + bump));
  }

  // ---- Village silhouette at the midground centre ----
  const vX = Math.floor(W * 0.48);
  const vY = Math.floor(H * 0.66);
  drawDistantVillage(ctx, vX, vY, season, sky);

  // ---- Foreground hills / trees ----
  ctx.fillStyle = sky.hillNear;
  const nearY = Math.floor(H * 0.74);
  for (let x = 0; x < W; x++) {
    const bump = Math.floor(Math.sin(x * 0.06 + 1.3) * 8 + Math.sin(x * 0.015) * 4);
    ctx.fillRect(x, nearY + bump, 1, H - (nearY + bump));
  }

  // Foreground tree silhouettes scattered across the grass band
  drawForegroundTrees(ctx, W, H, season, sky);

  // ---- Hero house + tree pair (foreground, lower-right) ----
  // The "small house and tree with themes" the player sees up close. Each
  // season recolours the foliage, the roof, and the smoke wisps from the
  // chimney. Lives in the lower-right so the panel above the centre of
  // the screen never covers them.
  drawHeroHouseAndTree(ctx, W, H, season);

  // ---- Seasonal particles ----
  drawSeasonalParticles(ctx, W, H, season);

  return canvas;
}

/**
 * Standalone clouds canvas — transparent background, only the cloud shapes.
 * Used by the start screen as a separate animated layer that drifts
 * horizontally while the underlying scene is static. `offsetX` is the
 * current scroll position; pass it in pixels and we wrap modulo W so the
 * clouds loop seamlessly.
 */
export function titleCloudsCanvas(season: Season, offsetX: number): HTMLCanvasElement {
  const W = TITLE_SCENE_W;
  const H = TITLE_SCENE_H;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  drawClouds(ctx, W, H, season, offsetX);
  return canvas;
}

/** Width of the four-season parallax strip in source pixels. */
export const TITLE_STRIP_W = TITLE_SCENE_W * 4;
/** Order of seasons across the strip — left to right. */
export const TITLE_STRIP_SEASONS: readonly Season[] = ['summer', 'autumn', 'winter', 'spring'];

/**
 * Build a wide horizontal strip of all four seasons stitched side by side,
 * with smooth blend zones at each boundary. Used by the start screen as a
 * scrollable parallax background — as the camera pans, the player sees
 * one season fade into the next continuously rather than via discrete
 * crossfade. The leftmost edge of the strip blends from spring (the
 * wrap-around) into summer, matching the rightmost edge so a tile-x
 * repeat loops seamlessly.
 */
export function titleSceneStripCanvas(): HTMLCanvasElement {
  const W = TITLE_SCENE_W;
  const H = TITLE_SCENE_H;
  const slices = TITLE_STRIP_SEASONS.map((s) => titleSceneCanvas(s));
  const strip = document.createElement('canvas');
  strip.width = TITLE_STRIP_W;
  strip.height = H;
  const ctx = strip.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  // Lay each full season at i*W.
  for (let i = 0; i < TITLE_STRIP_SEASONS.length; i++) {
    ctx.drawImage(slices[i]!, i * W, 0);
  }
  // Boundary blend: the leftmost 30% of each slot fades in from the
  // previous season. Implemented by overlaying the previous season's
  // rightmost columns onto the slot's leftmost columns with linearly
  // decreasing alpha.
  const zoneW = Math.floor(W * 0.3);
  for (let i = 0; i < TITLE_STRIP_SEASONS.length; i++) {
    const prev = (i + TITLE_STRIP_SEASONS.length - 1) % TITLE_STRIP_SEASONS.length;
    const slotStart = i * W;
    for (let x = 0; x < zoneW; x++) {
      const t = x / zoneW;          // 0 at slot edge, 1 at end of zone
      const alpha = 1 - t;          // fade out previous season
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        slices[prev]!,
        W - zoneW + x, 0, 1, H,
        slotStart + x, 0, 1, H,
      );
    }
  }
  ctx.globalAlpha = 1;
  return strip;
}

interface SeasonSky {
  top: string;
  bottom: string;
  hillFar: string;
  hillMid: string;
  hillNear: string;
  cloud: string;
}

function getSkyForSeason(season: Season): SeasonSky {
  switch (season) {
    case 'spring':
      return {
        top: '#2a3a6a', bottom: '#6a8ab8',
        hillFar: '#3a5230', hillMid: '#4a6835', hillNear: '#5a7c3a',
        cloud: '#e8ddc7',
      };
    case 'summer':
      return {
        top: '#1f3560', bottom: '#8ab2d4',
        hillFar: '#4a6a2a', hillMid: '#5a7a30', hillNear: '#6a8538',
        cloud: '#f0e4c8',
      };
    case 'autumn':
      return {
        top: '#2a2a4a', bottom: '#a06a40',
        hillFar: '#5a4520', hillMid: '#7a5a28', hillNear: '#8a6030',
        cloud: '#d4a256',
      };
    case 'winter':
      return {
        top: '#121a2a', bottom: '#3a4a6a',
        hillFar: '#383e46', hillMid: '#4a5058', hillNear: '#5a6068',
        cloud: '#b8c0d0',
      };
  }
}

function drawDistantVillage(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  season: Season,
  sky: SeasonSky,
): void {
  // Tiny house silhouettes — four of them with the observatory dome on
  // the right. Season tints just the windows.
  const windowGlow = season === 'winter' ? '#f0c266' : '#e8b460';
  const roof = '#3a2a1a';
  const wall = '#6a4a30';
  // House 1
  ctx.fillStyle = wall;
  ctx.fillRect(x - 18, y - 4, 7, 4);
  ctx.fillStyle = roof;
  ctx.fillRect(x - 19, y - 6, 9, 2);
  ctx.fillStyle = windowGlow;
  ctx.fillRect(x - 16, y - 2, 1, 1);
  // House 2
  ctx.fillStyle = wall;
  ctx.fillRect(x - 9, y - 5, 8, 5);
  ctx.fillStyle = roof;
  ctx.fillRect(x - 10, y - 8, 10, 3);
  ctx.fillStyle = windowGlow;
  ctx.fillRect(x - 6, y - 3, 1, 1);
  // House 3
  ctx.fillStyle = wall;
  ctx.fillRect(x + 1, y - 4, 7, 4);
  ctx.fillStyle = roof;
  ctx.fillRect(x, y - 6, 9, 2);
  ctx.fillStyle = windowGlow;
  ctx.fillRect(x + 3, y - 2, 1, 1);
  // Observatory tower
  ctx.fillStyle = '#6a6a6a';
  ctx.fillRect(x + 12, y - 10, 6, 10);
  ctx.fillStyle = '#d4a256';
  // Dome — 3 rows
  ctx.fillRect(x + 12, y - 11, 6, 1);
  ctx.fillRect(x + 13, y - 13, 4, 2);
  ctx.fillRect(x + 14, y - 14, 2, 1);
  // Weather vane
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(x + 15, y - 16, 1, 2);
  // Chimney smoke for winter
  if (season === 'winter' || season === 'autumn') {
    ctx.fillStyle = 'rgba(232, 221, 199, 0.5)';
    for (let s = 0; s < 4; s++) {
      ctx.fillRect(x - 5 + s, y - 10 - s, 1, 1);
      ctx.fillRect(x + 4 + s, y - 9 - s * 2, 1, 1);
    }
  }
  // Unused-parameter silencer.
  void sky;
}

function drawForegroundTrees(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  season: Season,
  sky: SeasonSky,
): void {
  const treeRow = H - 20;
  const trunk = '#2a1a10';
  const crown = season === 'winter'
    ? '#2a3026'
    : season === 'autumn' ? '#8a5028' : '#3a5020';
  for (let i = 0; i < 8; i++) {
    const h = hashInt(0xfeed + i * 97);
    const tx = (h % W);
    const th = 8 + ((h >> 8) & 0x7);
    // Trunk
    ctx.fillStyle = trunk;
    ctx.fillRect(tx, treeRow - th + 3, 1, th);
    // Winter = bare branches, else leafy crown
    if (season === 'winter') {
      ctx.fillStyle = crown;
      ctx.fillRect(tx - 1, treeRow - th + 1, 1, 2);
      ctx.fillRect(tx + 1, treeRow - th + 2, 1, 2);
    } else {
      ctx.fillStyle = crown;
      ctx.fillRect(tx - 2, treeRow - th, 5, 5);
      ctx.fillRect(tx - 1, treeRow - th - 1, 3, 1);
    }
  }
  void sky;
}

function drawClouds(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  season: Season,
  offsetX = 0,
): void {
  const cloudCol = season === 'winter' ? '#b8c0d0' : '#e8ddc7';
  const cloudPositions = [
    { x: 30, y: 30, w: 28 },
    { x: 110, y: 22, w: 36 },
    { x: 200, y: 40, w: 22 },
    { x: 250, y: 18, w: 30 },
  ];
  // Drift wraps modulo (W + maxCloudW) so a cloud leaving the right edge
  // re-enters from the left — seamless loop without seams.
  const wrapW = W + 64;
  for (const c of cloudPositions) {
    const baseX = ((c.x + offsetX) % wrapW + wrapW) % wrapW - 32;
    // Skip clouds entirely off-screen so we don't pay for invisible draws.
    if (baseX > W || baseX + c.w < 0) continue;
    ctx.fillStyle = cloudCol;
    ctx.fillRect(baseX, c.y, c.w, 4);
    ctx.fillRect(baseX + 4, c.y - 2, c.w - 8, 2);
    ctx.fillRect(baseX + 10, c.y - 3, c.w - 16, 1);
    // Shadow band
    ctx.fillStyle = season === 'winter' ? '#8890a0' : '#b8a890';
    ctx.fillRect(baseX + 2, c.y + 4, c.w - 2, 1);
  }
  void H;
}

/**
 * Hero foreground pair — a small observatory (mirroring the in-game
 * research station: stone tower, brass dome, weather vane, arched
 * window) plus a season-coloured tree. Lower-right of the title scene
 * so they sit below the centre panel. Each season recolours the
 * foliage, the dome highlight, and the ground; the dome itself stays
 * brass year-round (it's the building's identity).
 */
function drawHeroHouseAndTree(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  season: Season,
): void {
  const groundY = H - 12;
  const towerX = Math.floor(W * 0.66);
  const towerY = groundY;
  const treeX = Math.floor(W * 0.86);
  const treeBaseY = groundY;

  // ---- Mini-observatory (research station) ----
  // Tower body — stone column, ~22 px tall × 18 px wide. Mirrors the
  // wallStone/wallStoneDark palette of the in-game research building.
  const towerW = 18;
  const towerH = 22;
  const tx = towerX;
  const ty = towerY - towerH;
  ctx.fillStyle = '#7a7a7a'; // wallStone
  ctx.fillRect(tx, ty, towerW, towerH);
  // Right-side shadow column
  ctx.fillStyle = '#4a4a4a'; // wallStoneDark
  ctx.fillRect(tx + towerW - 2, ty, 2, towerH);
  // Stone-course speckles
  for (let y = ty + 2; y < ty + towerH - 1; y += 3) {
    for (let x = tx + 1; x < tx + towerW - 2; x += 3) {
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Foundation lip
  ctx.fillRect(tx, ty + towerH - 1, towerW, 1);

  // Arched window — warm glow in winter, cooler in summer.
  const windowGlow = season === 'winter' ? '#f0c266'
    : season === 'autumn' ? '#e8b460'
    : season === 'summer' ? '#cae2f0'
    : '#e8d8a0';
  const wx = tx + Math.floor((towerW - 4) / 2);
  const wy = ty + 9;
  ctx.fillStyle = windowGlow;
  ctx.fillRect(wx, wy, 4, 4);
  ctx.fillStyle = '#8a6a3a'; // windowDark
  ctx.fillRect(wx + 2, wy, 1, 4);
  ctx.fillRect(wx, wy + 2, 4, 1);
  // Arch top — round off the upper corners.
  ctx.fillStyle = '#7a7a7a';
  ctx.fillRect(wx, wy, 1, 1);
  ctx.fillRect(wx + 3, wy, 1, 1);

  // Door at the base.
  ctx.fillStyle = '#3a2818';
  const dw = 4;
  const dh = 5;
  const dx = tx + Math.floor((towerW - dw) / 2);
  ctx.fillRect(dx, ty + towerH - dh - 1, dw, dh);
  // Brass knob
  ctx.fillStyle = '#d4a256';
  ctx.fillRect(dx + dw - 1, ty + towerH - 4, 1, 1);

  // ---- Brass dome — semicircle on top of the tower ----
  const domeCx = tx + Math.floor(towerW / 2);
  const domeCy = ty;
  const domeR = Math.floor(towerW * 0.5); // 9
  for (let dy = 0; dy < domeR; dy++) {
    const dwHalf = Math.floor(Math.sqrt(domeR * domeR - dy * dy));
    ctx.fillStyle = dy < 2 ? '#f0c266' : '#d4a256'; // brassHi top, brass body
    ctx.fillRect(domeCx - dwHalf, domeCy - dy, dwHalf * 2, 1);
  }
  // Dome highlight stripe — left flank.
  ctx.fillStyle = '#f0c266';
  ctx.fillRect(domeCx - Math.floor(domeR * 0.6), domeCy - Math.floor(domeR * 0.7), 2, 1);
  // Dome opening slit (telescope shutter) — single dark notch at top.
  ctx.fillStyle = '#5a3a18';
  ctx.fillRect(domeCx - 1, domeCy - domeR + 1, 2, 2);

  // ---- Weather vane — thin rod and pennant above the dome ----
  ctx.fillStyle = '#4a4a4a';
  const vaneTopY = domeCy - domeR - 6;
  ctx.fillRect(domeCx, vaneTopY, 1, 6);
  // Pennant flag — red, slight wind shape.
  ctx.fillStyle = '#d84f4f';
  ctx.fillRect(domeCx + 1, vaneTopY, 3, 1);
  ctx.fillRect(domeCx + 1, vaneTopY + 1, 2, 1);
  // N/S/E/W cross at the foot of the vane.
  ctx.fillStyle = '#d4a256';
  ctx.fillRect(domeCx - 2, vaneTopY + 5, 5, 1);
  ctx.fillRect(domeCx, vaneTopY + 4, 1, 3);

  // Winter — snow dusting on the dome and the foundation.
  if (season === 'winter') {
    ctx.fillStyle = '#e8e8f0';
    // Light snow streak across the upper-left of the dome
    ctx.fillRect(domeCx - Math.floor(domeR * 0.7), domeCy - Math.floor(domeR * 0.4), 4, 1);
    // Snow at the tower's base
    for (let x = 0; x < towerW; x++) {
      if (((x * 31) ^ 7) & 0x1) ctx.fillRect(tx + x, ty + towerH - 2, 1, 1);
    }
  }

  // ---- Tree: trunk + season-shaped crown ----
  const trunkH = 10;
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(treeX, treeBaseY - trunkH, 2, trunkH);
  ctx.fillStyle = '#241510';
  ctx.fillRect(treeX + 1, treeBaseY - trunkH, 1, trunkH);
  if (season === 'winter') {
    // Bare branches — three forks of dark twig.
    ctx.fillStyle = '#2a1f15';
    ctx.fillRect(treeX - 3, treeBaseY - trunkH - 1, 1, 1);
    ctx.fillRect(treeX - 4, treeBaseY - trunkH - 2, 1, 1);
    ctx.fillRect(treeX + 3, treeBaseY - trunkH - 2, 1, 1);
    ctx.fillRect(treeX + 4, treeBaseY - trunkH - 3, 1, 1);
    ctx.fillRect(treeX, treeBaseY - trunkH - 4, 1, 4);
    ctx.fillRect(treeX + 1, treeBaseY - trunkH - 5, 1, 1);
    // Snow caps on the branch tips
    ctx.fillStyle = '#e8e8f0';
    ctx.fillRect(treeX + 4, treeBaseY - trunkH - 4, 1, 1);
    ctx.fillRect(treeX, treeBaseY - trunkH - 5, 1, 1);
  } else {
    // Crown — circular blob in season's colour
    const crownDark = season === 'spring' ? '#345524'
      : season === 'summer' ? '#244a14'
      : '#6a3010';
    const crownMid = season === 'spring' ? '#4a7a30'
      : season === 'summer' ? '#3a6a1a'
      : '#a05028';
    const crownHi = season === 'spring' ? '#7aa84f'
      : season === 'summer' ? '#5a8a30'
      : '#d8753a';
    // Two rows of pixels: dark ring then mid fill then a hi speckle.
    ctx.fillStyle = crownDark;
    ctx.fillRect(treeX - 4, treeBaseY - trunkH - 6, 10, 6);
    ctx.fillRect(treeX - 3, treeBaseY - trunkH - 8, 8, 2);
    ctx.fillStyle = crownMid;
    ctx.fillRect(treeX - 3, treeBaseY - trunkH - 5, 8, 4);
    ctx.fillRect(treeX - 2, treeBaseY - trunkH - 7, 6, 2);
    // Highlight specks
    ctx.fillStyle = crownHi;
    ctx.fillRect(treeX - 1, treeBaseY - trunkH - 5, 1, 1);
    ctx.fillRect(treeX + 2, treeBaseY - trunkH - 4, 1, 1);
    ctx.fillRect(treeX, treeBaseY - trunkH - 7, 1, 1);
    // Spring — a few flower specks at the base
    if (season === 'spring') {
      ctx.fillStyle = '#e8c4d4';
      ctx.fillRect(treeX - 2, treeBaseY - 1, 1, 1);
      ctx.fillRect(treeX + 3, treeBaseY - 1, 1, 1);
      ctx.fillStyle = '#f0d4a8';
      ctx.fillRect(treeX, treeBaseY - 1, 1, 1);
    }
    // Autumn — fallen leaves around the base
    if (season === 'autumn') {
      ctx.fillStyle = '#a05028';
      ctx.fillRect(treeX - 3, treeBaseY - 1, 2, 1);
      ctx.fillRect(treeX + 2, treeBaseY - 1, 2, 1);
    }
  }
}

function drawSeasonalParticles(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  season: Season,
): void {
  switch (season) {
    case 'spring':
      // Blossom specks falling from the tree line
      ctx.fillStyle = '#e8c4d4';
      for (let i = 0; i < 25; i++) {
        const h = hashInt(0xdead + i);
        ctx.fillRect(h % W, (h >> 8) % H, 1, 1);
      }
      break;
    case 'summer':
      // Pollen / warm dust motes
      ctx.fillStyle = '#f0d4a8';
      for (let i = 0; i < 20; i++) {
        const h = hashInt(0xc0de + i);
        ctx.fillRect(h % W, (h >> 8) % H, 1, 1);
      }
      break;
    case 'autumn':
      // Leaves
      ctx.fillStyle = '#d8733a';
      for (let i = 0; i < 30; i++) {
        const h = hashInt(0x1eaf + i);
        ctx.fillRect(h % W, (h >> 8) % H, 2, 1);
      }
      break;
    case 'winter':
      // Snowflakes
      ctx.fillStyle = '#e8e8f0';
      for (let i = 0; i < 40; i++) {
        const h = hashInt(0x5cf1 + i);
        ctx.fillRect(h % W, (h >> 8) % H, 1, 1);
      }
      break;
  }
}

function lerpColour(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  const r = Math.round(pa.r + (pb.r - pa.r) * t);
  const g = Math.round(pa.g + (pb.g - pa.g) * t);
  const bl = Math.round(pa.b + (pb.b - pa.b) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}
function parseHex(hex: string): { r: number; g: number; b: number } {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

// =====================================================================
// World baker
// =====================================================================

export interface TerrainAccessor {
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  terrainAt(x: number, y: number): TerrainType;
}

/**
 * Bake the entire terrain grid to a single offscreen canvas for the current
 * season. Caller hands it to Phaser as a CanvasTexture and draws a single
 * image.
 */
export function bakeTerrainCanvas(
  world: TerrainAccessor,
  season: Season,
  tilePx: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = world.width * tilePx;
  canvas.height = world.height * tilePx;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      const h = tileHash(world.seed, x, y);
      ctx.save();
      ctx.translate(x * tilePx, y * tilePx);
      drawTile(ctx, world.terrainAt(x, y), season, h, tilePx);
      ctx.restore();
    }
  }
  return canvas;
}

// =====================================================================
// Indoor Hub — pixel-art communal interior
// =====================================================================

/** Canvas size of the indoor hub — wide hall proportions. Rendered once
 *  per (season, tier) combination and re-baked only on season change. */
export const INTERIOR_WIDTH = 480;
export const INTERIOR_HEIGHT = 240;

/** Fixed layout: where each station's agents stand/sit, in interior pixels. */
export interface InteriorStationSlot {
  x: number;
  y: number;
  facing: 'left' | 'right';
}

export const INTERIOR_STATIONS: Readonly<Record<
  'research' | 'table' | 'fireplace' | 'bench' | 'notice',
  { label: string; labelX: number; labelY: number; slots: InteriorStationSlot[] }
>> = {
  research: {
    label: 'Study',
    labelX: 66,
    labelY: 70,
    slots: [
      { x: 42, y: 198, facing: 'right' },
      { x: 64, y: 198, facing: 'right' },
      { x: 86, y: 198, facing: 'right' },
    ],
  },
  table: {
    label: 'Table',
    labelX: 170,
    labelY: 140,
    slots: [
      { x: 144, y: 198, facing: 'right' },
      { x: 166, y: 198, facing: 'right' },
      { x: 196, y: 198, facing: 'left' },
      { x: 218, y: 198, facing: 'left' },
    ],
  },
  fireplace: {
    label: 'Hearth',
    labelX: 280,
    labelY: 70,
    slots: [
      { x: 254, y: 198, facing: 'right' },
      { x: 276, y: 198, facing: 'left' },
      { x: 298, y: 198, facing: 'left' },
    ],
  },
  bench: {
    label: 'Bench',
    labelX: 398,
    labelY: 140,
    slots: [
      { x: 358, y: 198, facing: 'right' },
      { x: 380, y: 198, facing: 'right' },
      { x: 408, y: 198, facing: 'left' },
      { x: 432, y: 198, facing: 'left' },
    ],
  },
  notice: {
    // Notice board is wall-mounted — no seats. Label only for reference.
    label: 'Chronicle',
    labelX: 170,
    labelY: 22,
    slots: [],
  },
};

export type InteriorStationKey = keyof typeof INTERIOR_STATIONS;

/** Season-specific window-pane colour (what the window is "showing"). */
const WINDOW_BY_SEASON: Record<Season, { sky: string; trim: string }> = {
  spring: { sky: '#8ea8bc', trim: '#a8cde0' },
  summer: { sky: '#c8a868', trim: '#f0c880' },
  autumn: { sky: '#7a5a3a', trim: '#c48848' },
  winter: { sky: '#4a5a6a', trim: '#7a90a8' },
};

/**
 * Bake the indoor hub background — stone walls, wooden floor, fixed
 * furniture (research desk, food table, fireplace, workbench, notice
 * board, tier board). Dynamic elements (fireplace glow alpha, agents,
 * speech bubbles, tier board text) are drawn by the scene on top.
 */
export function interiorCanvas(season: Season): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = INTERIOR_WIDTH;
  canvas.height = INTERIOR_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // ---- Floor (wooden planks) — bottom band ----
  const floorTop = 180;
  const plankHeight = 12;
  for (let y = floorTop; y < INTERIOR_HEIGHT; y += plankHeight) {
    const shade = (y - floorTop) / plankHeight % 2 === 0 ? '#6a4a2a' : '#7a5a35';
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, INTERIOR_WIDTH, plankHeight);
    // Plank lines — darker grain
    ctx.fillStyle = '#4a3018';
    ctx.fillRect(0, y, INTERIOR_WIDTH, 1);
    // Knots every ~50 px, deterministic from y
    for (let k = (y * 13) % 60; k < INTERIOR_WIDTH; k += 60) {
      ctx.fillRect(k, y + 5, 2, 1);
    }
  }

  // Single strong floor-line shadow under furniture
  const grad = ctx.createLinearGradient(0, floorTop - 10, 0, floorTop + 4);
  grad.addColorStop(0, 'rgba(20, 12, 6, 0)');
  grad.addColorStop(1, 'rgba(20, 12, 6, 0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, floorTop - 10, INTERIOR_WIDTH, 14);

  // ---- Walls (stone blocks) — top 180 rows ----
  // Block pattern: 40×20 px blocks with 1-px mortar
  const blockW = 40;
  const blockH = 20;
  for (let y = 0; y < floorTop; y += blockH) {
    const rowOffset = Math.floor(y / blockH) % 2 === 1 ? blockW / 2 : 0;
    for (let x = -rowOffset; x < INTERIOR_WIDTH; x += blockW) {
      // Block body colour — slight variation per block
      const h = hashInt(x * 7 + y * 13 + 123);
      const shadeN = (h % 6);
      let base = '#5a5548';
      if (shadeN === 0) base = '#62594a';
      else if (shadeN === 1) base = '#54503f';
      else if (shadeN === 2) base = '#5f5645';
      else if (shadeN === 3) base = '#52473c';
      ctx.fillStyle = base;
      ctx.fillRect(x, y, blockW, blockH);
      // Highlight edge
      ctx.fillStyle = '#706650';
      ctx.fillRect(x, y, blockW, 1);
      ctx.fillRect(x, y, 1, blockH);
      // Shadow edge
      ctx.fillStyle = '#3a342a';
      ctx.fillRect(x + blockW - 1, y + 1, 1, blockH - 1);
      ctx.fillRect(x + 1, y + blockH - 1, blockW - 1, 1);
      // Speckle — 1-2 darker pixels for aging
      const sh = hashInt(h + 77);
      ctx.fillStyle = '#3a332a';
      ctx.fillRect(x + (sh % (blockW - 2)) + 1, y + ((sh >> 4) % (blockH - 2)) + 1, 1, 1);
    }
  }

  // Wall-to-floor baseboard
  ctx.fillStyle = '#3a2818';
  ctx.fillRect(0, floorTop - 3, INTERIOR_WIDTH, 3);
  ctx.fillStyle = '#5a4228';
  ctx.fillRect(0, floorTop - 4, INTERIOR_WIDTH, 1);

  // ---- Three arched windows across the top wall ----
  const windowY = 34;
  const windowH = 44;
  const windowW = 36;
  const windowXs = [54, 222, 390];
  const windowPal = WINDOW_BY_SEASON[season];
  for (const wx of windowXs) {
    // Frame (dark wood)
    ctx.fillStyle = '#3a2818';
    ctx.fillRect(wx - 2, windowY - 2, windowW + 4, windowH + 4);
    // Arched top — single-pixel approx
    ctx.fillRect(wx - 4, windowY + 2, 2, windowH - 4);
    ctx.fillRect(wx + windowW + 2, windowY + 2, 2, windowH - 4);
    ctx.fillStyle = '#5a4228';
    ctx.fillRect(wx - 1, windowY - 3, windowW + 2, 2);
    // Sky
    ctx.fillStyle = windowPal.sky;
    ctx.fillRect(wx, windowY, windowW, windowH);
    // Light band near the top
    ctx.fillStyle = windowPal.trim;
    ctx.fillRect(wx, windowY, windowW, 4);
    // Crossbars (mullions)
    ctx.fillStyle = '#3a2818';
    ctx.fillRect(wx + windowW / 2 - 1, windowY, 2, windowH);
    ctx.fillRect(wx, windowY + windowH / 2 - 1, windowW, 2);
    // Window sill
    ctx.fillStyle = '#8a6a4a';
    ctx.fillRect(wx - 3, windowY + windowH + 2, windowW + 6, 3);
    ctx.fillStyle = '#5a4228';
    ctx.fillRect(wx - 3, windowY + windowH + 5, windowW + 6, 1);
  }

  // ---- Ceiling beam (single dark horizontal line near the top) ----
  ctx.fillStyle = '#2a1a10';
  ctx.fillRect(0, 14, INTERIOR_WIDTH, 3);
  ctx.fillStyle = '#3a2818';
  ctx.fillRect(0, 17, INTERIOR_WIDTH, 1);

  // ---- Station 1: Research desk (left) ----
  drawResearchDesk(ctx, 30, 160);

  // ---- Tier board — on wall above research desk ----
  drawTierBoard(ctx, 30, 92);

  // ---- Station 2: Food table + barrels (centre-left) ----
  drawFoodTable(ctx, 130, 170);

  // ---- Notice board — wall above the table ----
  drawNoticeBoard(ctx, 140, 96);

  // ---- Station 3: Fireplace (centre-right, slightly recessed into the wall) ----
  drawFireplace(ctx, 240, 100, season);

  // ---- Station 4: Repair workbench (right) ----
  drawWorkbench(ctx, 340, 168);

  // ---- Station labels painted in brass at their label positions ----
  // These serve as placed decor; the Phaser scene may overlay its own
  // Cormorant-italic text via a DOM/Text object for better typography.
  // We keep pixel glyphs here minimal — just three pixels denoting the label.

  return canvas;
}

function drawTierBoard(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  // Dark pinboard with six tier dots and a corner brass tack
  ctx.fillStyle = '#2a1a10';
  ctx.fillRect(x, y, 92, 38);
  ctx.fillStyle = '#5a4228';
  ctx.fillRect(x, y, 92, 2);
  ctx.fillRect(x, y + 36, 92, 2);
  ctx.fillRect(x, y, 2, 38);
  ctx.fillRect(x + 90, y, 2, 38);
  ctx.fillStyle = '#d4a256';
  ctx.fillRect(x + 2, y + 2, 2, 2);
  ctx.fillRect(x + 88, y + 2, 2, 2);
  ctx.fillRect(x + 2, y + 34, 2, 2);
  ctx.fillRect(x + 88, y + 34, 2, 2);
  // Six circular tier indicator slots (unlit by default; scene paints fill)
  for (let i = 0; i < 6; i++) {
    const cx = x + 10 + i * 13;
    const cy = y + 18;
    // Ring
    ctx.fillStyle = '#6a5a3a';
    ctx.fillRect(cx - 3, cy - 3, 6, 6);
    // Unlit centre
    ctx.fillStyle = '#1a120a';
    ctx.fillRect(cx - 2, cy - 2, 4, 4);
  }
}

function drawNoticeBoard(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  // Cork-textured board with pinned sheets — sheets drawn as off-white rects
  ctx.fillStyle = '#7a5a3a';
  ctx.fillRect(x, y, 80, 30);
  ctx.fillStyle = '#5a4228';
  ctx.fillRect(x, y, 80, 2);
  ctx.fillRect(x, y + 28, 80, 2);
  // Two pinned sheets
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(x + 10, y + 8, 16, 14);
  ctx.fillRect(x + 46, y + 10, 20, 12);
  // Lines on sheets
  ctx.fillStyle = '#8a8072';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(x + 12, y + 10 + i * 3, 12, 1);
    ctx.fillRect(x + 48, y + 12 + i * 3, 16, 1);
  }
  // Brass pins
  ctx.fillStyle = '#f0c266';
  ctx.fillRect(x + 17, y + 7, 1, 1);
  ctx.fillRect(x + 55, y + 9, 1, 1);
}

function drawResearchDesk(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  // Wide desk
  ctx.fillStyle = '#5a3f25';
  ctx.fillRect(x, y, 100, 20);
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(x, y, 100, 3);
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(x, y + 18, 100, 2);
  // Legs
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(x + 2, y + 20, 3, 14);
  ctx.fillRect(x + 95, y + 20, 3, 14);
  // Books stacked (1)
  ctx.fillStyle = '#8a4028';
  ctx.fillRect(x + 12, y - 8, 10, 8);
  ctx.fillStyle = '#5a2818';
  ctx.fillRect(x + 12, y - 1, 10, 1);
  ctx.fillStyle = '#d4a256';
  ctx.fillRect(x + 12, y - 6, 10, 1);
  // Books stacked (2)
  ctx.fillStyle = '#3a4e6a';
  ctx.fillRect(x + 26, y - 6, 8, 6);
  ctx.fillStyle = '#2a3850';
  ctx.fillRect(x + 26, y - 1, 8, 1);
  // Paper sheet / open ledger
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(x + 45, y - 4, 16, 4);
  ctx.fillStyle = '#8a8072';
  for (let i = 0; i < 3; i++) ctx.fillRect(x + 46, y - 3 + i, 14, 1);
  // Quill
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(x + 68, y - 7, 1, 7);
  ctx.fillRect(x + 68, y - 8, 2, 1);
  // Candle
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(x + 84, y - 6, 2, 6);
  ctx.fillStyle = '#f0c266';
  ctx.fillRect(x + 84, y - 9, 2, 3);
  ctx.fillStyle = '#ffd96d';
  ctx.fillRect(x + 84, y - 10, 2, 1);
  // Glow around candle (soft)
  ctx.fillStyle = 'rgba(240, 194, 102, 0.18)';
  ctx.fillRect(x + 80, y - 12, 10, 14);
}

function drawFoodTable(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  // Two barrels on the left
  drawBarrel(ctx, x - 12, y - 24, '#8a5a3a', '#5a3a20');
  drawBarrel(ctx, x, y - 24, '#8a5a3a', '#5a3a20');
  // Long table
  ctx.fillStyle = '#5a3f25';
  ctx.fillRect(x + 24, y - 8, 110, 16);
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(x + 24, y - 8, 110, 3);
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(x + 24, y + 6, 110, 2);
  // Legs
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(x + 26, y + 8, 3, 22);
  ctx.fillRect(x + 131, y + 8, 3, 22);
  // Plates on table
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(x + 40, y - 12, 10, 4);
  ctx.fillStyle = '#c8bda5';
  ctx.fillRect(x + 40, y - 11, 10, 1);
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(x + 68, y - 11, 8, 3);
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(x + 98, y - 12, 10, 4);
  // Bread / fruit (orange pixels)
  ctx.fillStyle = '#d4a256';
  ctx.fillRect(x + 56, y - 10, 4, 2);
  ctx.fillStyle = '#8aa77a';
  ctx.fillRect(x + 85, y - 10, 3, 2);
}

function drawBarrel(ctx: CanvasRenderingContext2D, x: number, y: number, base: string, dark: string): void {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, 12, 18);
  ctx.fillStyle = dark;
  ctx.fillRect(x, y, 12, 2);      // top rim
  ctx.fillRect(x, y + 16, 12, 2); // bottom rim
  ctx.fillRect(x, y + 8, 12, 1);  // middle band
  // Highlight
  ctx.fillStyle = '#a87a4a';
  ctx.fillRect(x + 1, y + 3, 2, 12);
  // Lid texture
  ctx.fillStyle = '#5a3a20';
  ctx.fillRect(x + 5, y + 1, 2, 1);
}

function drawFireplace(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  season: Season,
): void {
  // Stone arch surround — darker stones, more ornate than wall
  const w = 80;
  const h = 80;
  ctx.fillStyle = '#3a342a';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#4a443a';
  // Mantel blocks
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(x + 6 + i * 14, y, 12, 8);
  }
  ctx.fillStyle = '#5a544a';
  ctx.fillRect(x, y, w, 2);
  ctx.fillRect(x, y + h - 4, w, 3);
  // Inner firebox (dark cavity)
  const fx = x + 16;
  const fy = y + 14;
  const fw = w - 32;
  const fh = h - 24;
  ctx.fillStyle = '#0a0a10';
  ctx.fillRect(fx, fy, fw, fh);
  // Arched top of firebox
  ctx.fillStyle = '#3a342a';
  ctx.fillRect(fx, fy, 4, 6);
  ctx.fillRect(fx + fw - 4, fy, 4, 6);
  // Logs — dark brown silhouettes
  ctx.fillStyle = '#3a2818';
  ctx.fillRect(fx + 6, fy + fh - 14, fw - 12, 4);
  ctx.fillStyle = '#5a4228';
  ctx.fillRect(fx + 8, fy + fh - 14, fw - 16, 1);
  // Fire (base — scene paints dynamic glow on top via a translucent overlay)
  const fireBaseCol = season === 'winter' ? '#e68a4a' : '#d4733a';
  ctx.fillStyle = fireBaseCol;
  ctx.fillRect(fx + 10, fy + fh - 22, fw - 20, 10);
  ctx.fillStyle = '#f0c266';
  ctx.fillRect(fx + 14, fy + fh - 20, fw - 28, 4);
  ctx.fillStyle = '#ffd96d';
  ctx.fillRect(fx + 18, fy + fh - 18, fw - 36, 2);
  // Hearth ledge (stone jutting out to the floor)
  ctx.fillStyle = '#5a544a';
  ctx.fillRect(x - 2, y + h - 4, w + 4, 4);
  ctx.fillStyle = '#3a342a';
  ctx.fillRect(x - 2, y + h, w + 4, 2);
  // Logs stacked beside the hearth
  ctx.fillStyle = '#5a3a20';
  ctx.fillRect(x - 10, y + h + 2, 8, 4);
  ctx.fillStyle = '#3a2818';
  ctx.fillRect(x - 10, y + h + 2, 8, 1);
}

function drawWorkbench(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  // Heavy workbench
  ctx.fillStyle = '#4a3525';
  ctx.fillRect(x, y, 100, 16);
  ctx.fillStyle = '#7a5a3a';
  ctx.fillRect(x, y, 100, 3);
  ctx.fillStyle = '#2a1a10';
  ctx.fillRect(x, y + 14, 100, 2);
  // Legs
  ctx.fillStyle = '#2a1a10';
  ctx.fillRect(x + 2, y + 16, 3, 22);
  ctx.fillRect(x + 95, y + 16, 3, 22);
  // Vice (iron)
  ctx.fillStyle = '#5a5a6a';
  ctx.fillRect(x + 70, y - 4, 6, 6);
  ctx.fillStyle = '#7a7a8a';
  ctx.fillRect(x + 71, y - 3, 4, 1);
  ctx.fillStyle = '#2a2a30';
  ctx.fillRect(x + 73, y - 2, 1, 3);
  // Hammer
  ctx.fillStyle = '#5a5a6a';
  ctx.fillRect(x + 14, y - 6, 8, 4);
  ctx.fillStyle = '#3a2818';
  ctx.fillRect(x + 17, y - 2, 2, 12);
  // Saw
  ctx.fillStyle = '#a8a8b0';
  ctx.fillRect(x + 30, y - 5, 16, 3);
  // Teeth — dark 1-pixel saw edge
  ctx.fillStyle = '#2a2a30';
  for (let i = 0; i < 8; i++) ctx.fillRect(x + 30 + i * 2, y - 2, 1, 1);
  // Handle
  ctx.fillStyle = '#5a3f25';
  ctx.fillRect(x + 28, y - 6, 2, 5);
  // Nails / bits
  ctx.fillStyle = '#c8c8d0';
  ctx.fillRect(x + 54, y - 3, 1, 3);
  ctx.fillRect(x + 57, y - 4, 1, 4);
  ctx.fillRect(x + 60, y - 3, 1, 3);
  // Board of hanging tools on the wall above
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(x + 8, y - 28, 84, 12);
  ctx.fillStyle = '#5a3f25';
  ctx.fillRect(x + 8, y - 28, 84, 1);
  // Hanging silhouettes
  ctx.fillStyle = '#5a5a6a';
  ctx.fillRect(x + 20, y - 26, 2, 9);
  ctx.fillRect(x + 19, y - 18, 4, 2);
  ctx.fillStyle = '#8a5a3a';
  ctx.fillRect(x + 40, y - 25, 10, 2);
  ctx.fillRect(x + 42, y - 23, 2, 6);
  ctx.fillStyle = '#a8a8b0';
  ctx.fillRect(x + 66, y - 25, 10, 2);
}

// =====================================================================
// Instruments — top-down pixel-art sprites placed in the world on tier
// unlock. Each is drawn into an 18×18 px canvas; GameScene scales to tile.
// =====================================================================

export type InstrumentArtKind =
  | 'thermometer'
  | 'rain_gauge'
  | 'anemometer'
  | 'wind_vane'
  | 'barometer'
  | 'hygrometer'
  | 'stevenson_screen'
  | 'signal_tower'
  | 'observatory'
  | 'radar';

export function instrumentSprite(kind: InstrumentArtKind, frame: 0 | 1 = 0): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 18;
  c.height = 18;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  switch (kind) {
    case 'thermometer': {
      // Post in the ground with a glass tube and a red bulb.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(8, 12, 2, 6);
      ctx.fillStyle = '#c8c8d0';
      ctx.fillRect(7, 4, 4, 8);
      ctx.fillStyle = '#d84f4f';
      ctx.fillRect(8, 9, 2, 3);
      ctx.fillStyle = '#f0c266';
      ctx.fillRect(7, 3, 4, 1);
      // Tick marks
      ctx.fillStyle = '#2a2a30';
      ctx.fillRect(6, 5, 1, 1);
      ctx.fillRect(6, 7, 1, 1);
      break;
    }
    case 'rain_gauge': {
      // A calibrated vessel on a short stand.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(8, 13, 2, 5);
      ctx.fillStyle = '#a8d4e8';
      ctx.fillRect(5, 5, 8, 8);
      ctx.fillStyle = '#c8c8d0';
      ctx.fillRect(5, 5, 8, 1);
      ctx.fillStyle = '#2a4b7a';
      ctx.fillRect(6, 8, 6, 4);
      // Tick marks on the side
      ctx.fillStyle = '#1a2838';
      ctx.fillRect(12, 7, 1, 1);
      ctx.fillRect(12, 9, 1, 1);
      ctx.fillRect(12, 11, 1, 1);
      break;
    }
    case 'anemometer': {
      // Cup-vane on a tall post. Frame-animated (spin).
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(8, 7, 2, 11);
      ctx.fillStyle = '#c8c8d0';
      // Central hub
      ctx.fillRect(7, 5, 4, 2);
      if (frame === 0) {
        ctx.fillStyle = '#8a8072';
        ctx.fillRect(3, 4, 3, 2);
        ctx.fillRect(12, 4, 3, 2);
        ctx.fillRect(7, 1, 2, 2);
      } else {
        ctx.fillStyle = '#8a8072';
        ctx.fillRect(5, 2, 2, 2);
        ctx.fillRect(11, 2, 2, 2);
        ctx.fillRect(5, 8, 2, 2);
        ctx.fillRect(11, 8, 2, 2);
      }
      // Cup highlights
      ctx.fillStyle = '#e8ddc7';
      ctx.fillRect(frame === 0 ? 3 : 5, frame === 0 ? 4 : 2, 1, 1);
      break;
    }
    case 'wind_vane': {
      // Arrow weathervane — fixed direction, asymmetric.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(8, 9, 2, 9);
      ctx.fillStyle = '#c8c8d0';
      // Arrow shaft
      ctx.fillRect(3, 5, 12, 1);
      // Arrowhead (right)
      ctx.fillRect(13, 3, 2, 1);
      ctx.fillRect(13, 7, 2, 1);
      ctx.fillRect(15, 4, 1, 3);
      // Tail (left)
      ctx.fillRect(3, 3, 2, 1);
      ctx.fillRect(3, 7, 2, 1);
      // Compass mark
      ctx.fillStyle = '#d4a256';
      ctx.fillRect(8, 8, 2, 1);
      break;
    }
    case 'barometer': {
      // Wood-housed mercury column on a short plinth.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(7, 14, 4, 4);
      // Wood housing
      ctx.fillStyle = '#8a5a3a';
      ctx.fillRect(5, 3, 8, 11);
      ctx.fillStyle = '#5a3a20';
      ctx.fillRect(5, 3, 8, 1);
      ctx.fillRect(5, 13, 8, 1);
      // Glass window with mercury column
      ctx.fillStyle = '#1a1210';
      ctx.fillRect(7, 5, 4, 8);
      ctx.fillStyle = '#c8c8d0';
      ctx.fillRect(8, 6, 2, 6);
      ctx.fillStyle = '#d4a256';
      ctx.fillRect(8, 8, 2, 4); // mercury
      // Brass trim
      ctx.fillStyle = '#f0c266';
      ctx.fillRect(5, 3, 1, 1);
      ctx.fillRect(12, 3, 1, 1);
      break;
    }
    case 'hygrometer': {
      // Round dial with a needle.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(8, 13, 2, 5);
      ctx.fillStyle = '#c8bda5';
      ctx.fillRect(4, 3, 10, 10);
      ctx.fillStyle = '#e8ddc7';
      ctx.fillRect(5, 4, 8, 8);
      // Tick marks
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(8, 4, 1, 1);
      ctx.fillRect(12, 8, 1, 1);
      ctx.fillRect(8, 11, 1, 1);
      ctx.fillRect(5, 8, 1, 1);
      // Needle
      ctx.fillStyle = '#d84f4f';
      for (let i = 0; i < 4; i++) ctx.fillRect(9 - i, 8 - i, 1, 1);
      ctx.fillStyle = '#d4a256';
      ctx.fillRect(8, 8, 1, 1);
      break;
    }
    case 'stevenson_screen': {
      // White louvered box on legs.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(5, 15, 2, 3);
      ctx.fillRect(11, 15, 2, 3);
      ctx.fillStyle = '#e8ddc7';
      ctx.fillRect(4, 4, 10, 11);
      // Louvres
      ctx.fillStyle = '#8a8072';
      for (let y = 6; y < 14; y += 2) ctx.fillRect(4, y, 10, 1);
      // Roof peak
      ctx.fillStyle = '#5a3a20';
      ctx.fillRect(3, 3, 12, 2);
      // Brass handle
      ctx.fillStyle = '#d4a256';
      ctx.fillRect(8, 9, 2, 1);
      break;
    }
    case 'signal_tower': {
      // Tall lattice tower with a banner.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(7, 1, 1, 17);
      ctx.fillRect(10, 1, 1, 17);
      // Cross-braces
      ctx.fillStyle = '#5a4228';
      for (let y = 3; y < 17; y += 4) {
        ctx.fillRect(7, y, 4, 1);
      }
      // Flag
      ctx.fillStyle = '#d84f4f';
      ctx.fillRect(11, 2, 5, 3);
      ctx.fillStyle = '#f0c266';
      ctx.fillRect(11, 2, 1, 3);
      // Base
      ctx.fillStyle = '#5a4228';
      ctx.fillRect(6, 17, 6, 1);
      break;
    }
    case 'observatory': {
      // Domed tower.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(5, 16, 8, 2);
      // Tower body
      ctx.fillStyle = '#7a7a7a';
      ctx.fillRect(5, 7, 8, 9);
      ctx.fillStyle = '#5a5a5a';
      ctx.fillRect(5, 7, 8, 1);
      ctx.fillRect(5, 15, 8, 1);
      // Dome
      ctx.fillStyle = '#8a8a8a';
      ctx.fillRect(4, 5, 10, 2);
      ctx.fillRect(5, 4, 8, 1);
      ctx.fillRect(6, 3, 6, 1);
      ctx.fillRect(7, 2, 4, 1);
      // Telescope slit
      ctx.fillStyle = '#1a1210';
      ctx.fillRect(8, 3, 2, 4);
      // Brass finial
      ctx.fillStyle = '#d4a256';
      ctx.fillRect(8, 1, 2, 1);
      // Windows
      ctx.fillStyle = '#f0c266';
      ctx.fillRect(7, 10, 1, 2);
      ctx.fillRect(10, 10, 1, 2);
      break;
    }
    case 'radar': {
      // Dish antenna on a tower.
      ctx.fillStyle = '#3a2818';
      ctx.fillRect(8, 10, 2, 8);
      ctx.fillStyle = '#c8c8d0';
      // Dish curve
      ctx.fillRect(4, 7, 10, 1);
      ctx.fillRect(3, 6, 12, 1);
      ctx.fillRect(3, 5, 12, 1);
      ctx.fillRect(4, 4, 10, 1);
      ctx.fillRect(5, 3, 8, 1);
      // Dish centre (dark)
      ctx.fillStyle = '#5a5a6a';
      ctx.fillRect(8, 4, 2, 3);
      // Antenna boom
      ctx.fillStyle = '#e8ddc7';
      ctx.fillRect(8, 2, 2, 2);
      // Indicator light
      ctx.fillStyle = frame === 0 ? '#d84f4f' : '#8a4028';
      ctx.fillRect(9, 9, 1, 1);
      break;
    }
  }
  return c;
}

/** Larger (2x) villager sprite for the indoor hub — same figure, bigger canvas. */
export function villagerSpriteLarge(
  archetype: ArchetypeKey,
  frame: 0 | 1,
): HTMLCanvasElement {
  const small = villagerSprite(archetype, frame);
  const canvas = document.createElement('canvas');
  canvas.width = small.width * 2;
  canvas.height = small.height * 2;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Small weather-glyph sprite used in indoor hub speech bubbles.
 * Kinds: 'sun', 'cloud', 'rain', 'thermo', 'wind'.
 */
export function weatherGlyph(kind: 'sun' | 'cloud' | 'rain' | 'thermo' | 'wind'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 14;
  canvas.height = 14;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  switch (kind) {
    case 'sun': {
      ctx.fillStyle = '#f0c266';
      ctx.fillRect(5, 3, 4, 1);
      ctx.fillRect(4, 4, 6, 1);
      ctx.fillRect(3, 5, 8, 4);
      ctx.fillRect(4, 9, 6, 1);
      ctx.fillRect(5, 10, 4, 1);
      ctx.fillStyle = '#ffd96d';
      ctx.fillRect(5, 5, 4, 4);
      // Rays
      ctx.fillStyle = '#f0c266';
      ctx.fillRect(7, 0, 1, 2);
      ctx.fillRect(7, 12, 1, 2);
      ctx.fillRect(0, 6, 2, 1);
      ctx.fillRect(12, 6, 2, 1);
      ctx.fillRect(2, 2, 1, 1);
      ctx.fillRect(11, 2, 1, 1);
      ctx.fillRect(2, 11, 1, 1);
      ctx.fillRect(11, 11, 1, 1);
      break;
    }
    case 'cloud': {
      ctx.fillStyle = '#c8bda5';
      ctx.fillRect(4, 5, 6, 1);
      ctx.fillRect(3, 6, 8, 1);
      ctx.fillRect(2, 7, 10, 2);
      ctx.fillRect(3, 9, 8, 1);
      ctx.fillRect(5, 4, 4, 1);
      ctx.fillStyle = '#e8ddc7';
      ctx.fillRect(4, 6, 2, 1);
      ctx.fillRect(3, 7, 2, 1);
      break;
    }
    case 'rain': {
      // Small cloud with drops
      ctx.fillStyle = '#8a8072';
      ctx.fillRect(3, 2, 8, 1);
      ctx.fillRect(2, 3, 10, 2);
      ctx.fillRect(3, 5, 8, 1);
      ctx.fillStyle = '#7db4cd';
      ctx.fillRect(4, 8, 1, 3);
      ctx.fillRect(7, 9, 1, 3);
      ctx.fillRect(10, 8, 1, 3);
      ctx.fillStyle = '#a8d4e8';
      ctx.fillRect(4, 8, 1, 1);
      ctx.fillRect(7, 9, 1, 1);
      ctx.fillRect(10, 8, 1, 1);
      break;
    }
    case 'thermo': {
      // Thermometer silhouette
      ctx.fillStyle = '#c8c8d0';
      ctx.fillRect(6, 2, 2, 8);
      ctx.fillRect(5, 10, 4, 3);
      ctx.fillStyle = '#d84f4f';
      ctx.fillRect(6, 6, 2, 4);
      ctx.fillRect(5, 10, 4, 3);
      ctx.fillStyle = '#e8ddc7';
      ctx.fillRect(6, 2, 1, 1);
      // Tick marks
      ctx.fillStyle = '#8a8072';
      ctx.fillRect(4, 4, 1, 1);
      ctx.fillRect(4, 7, 1, 1);
      break;
    }
    case 'wind': {
      ctx.fillStyle = '#c8bda5';
      ctx.fillRect(2, 4, 7, 1);
      ctx.fillRect(8, 4, 2, 1);
      ctx.fillRect(9, 5, 1, 1);
      ctx.fillRect(8, 6, 2, 1);
      ctx.fillRect(2, 6, 7, 1);
      ctx.fillRect(3, 8, 9, 1);
      ctx.fillRect(11, 8, 1, 1);
      ctx.fillRect(12, 9, 1, 1);
      ctx.fillRect(11, 10, 1, 1);
      ctx.fillRect(3, 10, 9, 1);
      break;
    }
  }
  return canvas;
}
