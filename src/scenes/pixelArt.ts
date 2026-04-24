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
  autumn: { shadow: '#6a5e28', base: '#8a7a38', hi: '#a89450', flourish: '#d8733a', flourishB: '#e8a050' },
  winter: { shadow: '#4a5040', base: '#6a705a', hi: '#8a907a', flourish: '#e8e8f0', flourishB: '#c8d0d8' },
};

const FOREST: Record<Season, { trunk: string; dark: string; mid: string; hi: string }> = {
  spring: { trunk: '#4a3525', dark: '#1f3818', mid: '#345524', hi: '#4a7030' },
  summer: { trunk: '#4a3525', dark: '#24401a', mid: '#3a5d28', hi: '#55803a' },
  autumn: { trunk: '#4a3525', dark: '#6a3a1a', mid: '#a05a28', hi: '#d8853a' },
  winter: { trunk: '#3a2818', dark: '#2a3530', mid: '#4a4a4a', hi: '#7a7a7a' },
};

const WATER: Record<Season, { deep: string; mid: string; hi: string; foam: string; ice?: string }> = {
  spring: { deep: '#1a335c', mid: '#2f5aa8', hi: '#5a8cc8', foam: '#a0c0e0' },
  summer: { deep: '#1e3a6a', mid: '#3566b8', hi: '#6a9cd0', foam: '#b0d0e8' },
  autumn: { deep: '#1a2e52', mid: '#2a4e94', hi: '#4a78b0', foam: '#8cb4d0' },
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
  // Flower tile, 1 in 8, not in winter
  if ((h & 0x7) === 0 && season !== 'winter' && pal.flourish) {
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
  // Winter: bare trunk — clear most of the crown
  if (season === 'winter') {
    ctx.fillStyle = GRASS[season].base;
    ctx.fillRect(cx - crownR, cy - crownR, crownR * 2, crownR * 2 - 1);
    ctx.fillStyle = pal.trunk;
    ctx.fillRect(cx - Math.floor(trunkW / 2), cy - crownR, trunkW, trunkH + crownR);
    // Sparse bare branches
    sprinkle(ctx, hashInt(h + 101), 3, px, pal.mid, 0);
  }
}

function drawWater(ctx: CanvasRenderingContext2D, season: Season, h: number, px: number): void {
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
  // Foam occasional single pixel
  ctx.fillStyle = pal.foam;
  const fh = hashInt(h + 41);
  if ((fh & 0x3) === 0) {
    ctx.fillRect(fh % px, (fh >> 4) % px, 1, 1);
  }
  // Winter: ice crust on the surface
  if (season === 'winter' && pal.ice) {
    ctx.fillStyle = pal.ice;
    const ih = hashInt(h + 77);
    if ((ih & 0x1) === 0) {
      ctx.fillRect(ih % px, (ih >> 4) % px, 2, 1);
    }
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
  return canvas;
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
export function titleSceneCanvas(season: Season): HTMLCanvasElement {
  const W = 320;
  const H = 180;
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

  // ---- Drifting clouds — flat layer above the hills ----
  drawClouds(ctx, W, H, season);

  // ---- Seasonal particles ----
  drawSeasonalParticles(ctx, W, H, season);

  return canvas;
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
  _W: number,
  H: number,
  season: Season,
): void {
  const cloudCol = season === 'winter' ? '#b8c0d0' : '#e8ddc7';
  const cloudPositions = [
    { x: 30, y: 30, w: 28 },
    { x: 110, y: 22, w: 36 },
    { x: 200, y: 40, w: 22 },
    { x: 250, y: 18, w: 30 },
  ];
  for (const c of cloudPositions) {
    ctx.fillStyle = cloudCol;
    ctx.fillRect(c.x, c.y, c.w, 4);
    ctx.fillRect(c.x + 4, c.y - 2, c.w - 8, 2);
    ctx.fillRect(c.x + 10, c.y - 3, c.w - 16, 1);
    // Shadow band
    ctx.fillStyle = season === 'winter' ? '#8890a0' : '#b8a890';
    ctx.fillRect(c.x + 2, c.y + 4, c.w - 2, 1);
  }
  void H;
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
