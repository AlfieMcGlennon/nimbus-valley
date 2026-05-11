// GameScene — renders the current simulation state every frame.
//
// Renderer reads only. It never writes to simulation state.
//
// Rendering strategy:
// - Terrain is painted once into an offscreen Graphics and snapshotted as a
//   single RenderTexture-backed Image.
// - Weather overlay is viewport-culled and split into single-fillStyle passes
//   (warm tint, cool tint, cloud shadow, rain dots) that batch to one draw
//   call each.
// - Buildings are redrawn each frame into a shared Graphics — there are few
//   of them relative to tiles.
// - Agents are drawn as small circles tinted by archetype, with a red ring
//   when any need is critical and a yellow ring when selected. Agents are
//   few so drawing them as Graphics primitives each frame is fine.
// - Camera supports click-drag pan and wheel zoom. Click without drag tries
//   to select the agent nearest the click; off-target clicks clear selection.

import Phaser from 'phaser';

import type { ArchetypeId } from '@/data';
import type { SimulationEngine, Agent, Building, Season, WeatherBlobType } from '@/simulation';
import type { SelectionStore } from '@/ui';

import {
  BLOB_COLOUR_COLD,
  BLOB_COLOUR_HEAT,
  BLOB_COLOUR_RAIN,
  BLOB_COLOUR_STORM,
  CLOUD_SHADOW_COLOUR,
  CRITICAL_RING_COLOUR,
  RAIN_COLOUR,
  SELECTION_RING_COLOUR,
  TEMP_TINT_COOL,
  TEMP_TINT_WARM,
} from './palette';
import { bakeTerrainCanvas, buildingSprite, villagerSprite, instrumentSprite } from './pixelArt';
import type { Instrument } from '@/simulation';

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.15;
/** Pointer movement (in screen pixels) above which a press counts as a drag. */
const DRAG_THRESHOLD_PX = 4;

/**
 * Pictogram glyph for a sighting type — what shows in the outdoor speech
 * bubble when an agent shares a warning. Single visible char per type so
 * the bubble reads cleanly from any zoom level. Falls back to a generic
 * chat bubble for unknown types.
 */
function speechGlyphFor(type: string): string {
  switch (type) {
    case 'storm':        return '⛈';
    case 'rain_band':    return '☂';
    case 'warm_front':   return '☁';
    case 'cold_front':   return '❄';
    case 'cold_pool':    return '❄';
    case 'heatwave':     return '☀';
    case 'drought_dome': return '⌬';
    case 'fog':          return '〰';
    default:             return '…';
  }
}

/**
 * Map a WeatherBlob type to its colour family from the 4-colour palette.
 * Eight blob types collapse to four colours so the player can read the
 * nature of a system at a glance:
 *   blue   rain  — rain_band, warm_front
 *   grey   storm — storm
 *   orange heat  — heatwave, drought_dome
 *   white  cold  — cold_front, cold_pool, fog
 */
function blobColour(type: WeatherBlobType): number {
  switch (type) {
    case 'rain_band':
    case 'warm_front':
      return BLOB_COLOUR_RAIN;
    case 'storm':
      return BLOB_COLOUR_STORM;
    case 'heatwave':
    case 'drought_dome':
      return BLOB_COLOUR_HEAT;
    case 'cold_front':
    case 'cold_pool':
    case 'fog':
      return BLOB_COLOUR_COLD;
  }
}

export class GameScene extends Phaser.Scene {
  private engine!: SimulationEngine;
  private selection!: SelectionStore;
  private tilePx = 8;

  private weatherGraphics!: Phaser.GameObjects.Graphics;
  private blobGraphics!: Phaser.GameObjects.Graphics;
  private windGraphics!: Phaser.GameObjects.Graphics;
  private leafGraphics!: Phaser.GameObjects.Graphics;
  private buildingLayer!: Phaser.GameObjects.Container;
  private agentGraphics!: Phaser.GameObjects.Graphics;

  /** Keyed by building.id — lets us create and destroy sprites with the event
   *  stream instead of rebuilding every frame. */
  private readonly buildingSprites: Map<number, Phaser.GameObjects.Image> = new Map();
  /** Keyed by agent.id — one sprite per living villager. */
  private readonly agentSprites: Map<number, Phaser.GameObjects.Image> = new Map();
  /** Keyed by instrument.id — sprite per placed instrument. */
  private readonly instrumentSprites: Map<number, Phaser.GameObjects.Image> = new Map();
  /** DOM tooltip for hovered instruments. */
  private instrumentTooltip: HTMLDivElement | null = null;
  private hoveredInstrumentId: number | null = null;
  private terrainImage: Phaser.GameObjects.Image | null = null;
  private currentBakedSeason: Season | null = null;

  private frameCount = 0;
  private isDragging = false;
  private pointerMoved = 0;
  private dragStart = { x: 0, y: 0, camX: 0, camY: 0 };

  /** Agent id the camera is following on double-click; null = free camera. */
  private followAgentId: number | null = null;

  /** Running per-cause tally displayed in the HUD. Populated from events. */

  constructor() {
    super('Game');
  }

  create(): void {
    const engine = this.game.registry.get('engine') as SimulationEngine | undefined;
    if (!engine) throw new Error('GameScene requires `engine` in the Phaser registry');
    const selection = this.game.registry.get('selection') as SelectionStore | undefined;
    if (!selection) throw new Error('GameScene requires `selection` in the Phaser registry');

    this.engine = engine;
    this.selection = selection;
    this.tilePx = engine.config.render.tilePixelSize;

    const gridWidthPx = this.engine.world.width * this.tilePx;
    const gridHeightPx = this.engine.world.height * this.tilePx;

    this.cameras.main.setBackgroundColor('#080a13');
    this.cameras.main.setBounds(
      -gridWidthPx * 0.2,
      -gridHeightPx * 0.2,
      gridWidthPx * 1.4,
      gridHeightPx * 1.4,
    );
    this.cameras.main.setZoom(this.zoomToFitInitial(gridWidthPx, gridHeightPx));
    this.cameras.main.centerOn(gridWidthPx / 2, gridHeightPx / 2);

    this.bakeTerrain();
    this.weatherGraphics = this.add.graphics();
    this.blobGraphics = this.add.graphics();
    this.windGraphics = this.add.graphics();
    this.leafGraphics = this.add.graphics().setDepth(2);
    this.buildingLayer = this.add.container();
    this.agentGraphics = this.add.graphics();

    // Launch the Indoor Hub alongside this scene. The hub runs in parallel,
    // reads the same engine state, and keeps its camera hidden until the
    // player toggles "Indoors" from the toolbar or Tab key.
    if (!this.scene.isActive('IndoorHub')) this.scene.launch('IndoorHub');

    // Mount existing buildings and instruments.
    for (const b of this.engine.buildings.allBuildings()) this.addBuildingSprite(b);
    for (const i of this.engine.instruments.all()) this.addInstrumentSprite(i);
    this.engine.events.on('instrument_placed', (ev) => {
      const inst = this.engine.instruments.all().find((x) => x.id === ev.instrumentId);
      if (inst) this.addInstrumentSprite(inst);
    });

    // Rebuild when buildings are added / removed / season changes.
    this.engine.events.on('building_placed', (ev) => {
      const b = this.engine.buildings.allBuildings().find((x) => x.id === ev.buildingId);
      if (b) this.addBuildingSprite(b);
    });
    // v3.x/spatial/6 — outdoor speech bubble when agents talk. Brief
    // floating callout over the speaker's head; carries an emoji-like
    // glyph for the sighting type when one is shared. Makes the village
    // visibly chatty when something is happening, and silent in fair
    // weather. Tweens to fade + drift up over ~1.4s.
    this.engine.events.on('observation_shared', (ev) => {
      this.spawnSpeechBubble(ev.fromAgentId, ev.sighting?.type ?? null);
    });

    this.engine.events.on('building_demolished', (ev) => {
      const sprite = this.buildingSprites.get(ev.buildingId);
      if (sprite) {
        sprite.destroy();
        this.buildingSprites.delete(ev.buildingId);
      }
    });
    this.engine.events.on('season_change', (ev) => this.rebakeForSeason(ev.to));

    this.installCameraControls();
  }

  update(_time: number, deltaMs: number): void {
    this.engine.advance(deltaMs);
    this.followUpdate();
    this.drawWeatherOverlay();
    this.drawBlobOverlay();
    this.drawWindOverlay();
    this.drawAgents();
    this.drawAutumnLeaves();
    this.drawWinterBreath();
    this.updateInstrumentTooltip();
    this.frameCount++;
  }

  /**
   * Gently drifting amber leaf particles during autumn. Pure cosmetic;
   * deterministic by slot index so each frame paints the same handful of
   * leaves with an advancing offset. Hidden in other seasons.
   */
  private drawWinterBreath(): void {
    // Small white puffs appearing above outdoor agents in winter. One puff
    // per agent every ~40 frames, fading upward. Hidden in other seasons
    // and suppressed for sheltering agents.
    if (this.engine.season !== 'winter') return;
    const g = this.leafGraphics;
    // leafGraphics is shared — it's already been cleared by drawAutumnLeaves
    // in winter (which returns early). We fill on top.
    const px = this.tilePx;
    for (const agent of this.engine.livingAgents()) {
      const sheltered = this.engine.buildings.shelterAt(agent.x, agent.y);
      if (sheltered) continue;
      // Per-agent phase so puffs don't all appear at the same tick.
      const phase = (this.frameCount + agent.id * 13) % 50;
      if (phase > 14) continue; // puff only visible for 14 frames every 50
      const cx = agent.x * px + px / 2;
      const cy = agent.y * px + px * 0.1;
      const rise = phase * 0.4;
      const alpha = 0.55 * (1 - phase / 14);
      g.fillStyle(0xe8ddc7, alpha);
      g.fillRect(cx - 1, cy - rise, 2, 1);
      if (phase > 4) g.fillRect(cx, cy - rise - 1, 1, 1);
    }
  }

  private drawAutumnLeaves(): void {
    const g = this.leafGraphics;
    g.clear();
    if (this.engine.season !== 'autumn') return;
    const cam = this.cameras.main.worldView;
    const count = 14;
    const px = this.tilePx;
    // Colours — warm amber + brass + copper, cycled.
    const palette = [0xd48840, 0xe8a050, 0xa06a2a, 0xd8733a];
    for (let i = 0; i < count; i++) {
      // Each leaf has its own wavelength/horizontal drift to avoid a grid.
      const period = 240 + ((i * 37) % 120);
      const t = (this.frameCount + i * 53) % period;
      const lifecycle = t / period; // 0 → 1
      const baseX = cam.x + ((i * 91 + this.frameCount * 0.05) % Math.max(1, cam.width));
      const wobble = Math.sin(this.frameCount * 0.05 + i) * px * 0.8;
      const x = baseX + wobble;
      const y = cam.y - px + lifecycle * (cam.height + px * 3);
      const colour = palette[i % palette.length]!;
      const alpha = 0.65 + 0.25 * Math.sin(this.frameCount * 0.08 + i);
      g.fillStyle(colour, alpha);
      // 2×1 leaf pixel.
      g.fillRect(x, y, 2, 1);
      g.fillRect(x + 1, y + 1, 1, 1);
    }
  }

  /**
   * Hide or show the outdoor view. Engine keeps advancing regardless —
   * `update()` is still called, only the camera is toggled. Called by the
   * Indoor Hub toggle in main.ts.
   */
  setOutdoorVisible(visible: boolean): void {
    this.cameras.main.setVisible(visible);
  }

  /** Centre the camera on the given tile — used by the roster sidebar. */
  focusOnTile(tx: number, ty: number): void {
    const px = this.tilePx;
    this.cameras.main.centerOn(tx * px + px / 2, ty * px + px / 2);
    this.followAgentId = null;
  }

  private followUpdate(): void {
    if (this.followAgentId === null) return;
    const agent = this.engine.agents.get(this.followAgentId);
    if (!agent || !agent.alive) {
      this.followAgentId = null;
      return;
    }
    const px = this.tilePx;
    this.cameras.main.centerOn(agent.x * px + px / 2, agent.y * px + px / 2);
  }

  // --------------------------------------------------------------------
  // Rendering

  /**
   * Bake the terrain to a procedurally-generated pixel-art canvas. Called
   * once at scene start and again whenever the season changes.
   */
  private bakeTerrain(): void {
    const world = this.engine.world;
    const px = this.tilePx;
    const season = this.engine.season;
    this.currentBakedSeason = season;

    const canvas = bakeTerrainCanvas(
      {
        width: world.width,
        height: world.height,
        seed: world.seed,
        terrainAt: (x, y) => world.terrainAt(x, y),
      },
      season,
      px,
    );

    const textureKey = `terrain-${world.seed}-${season}`;
    if (this.textures.exists(textureKey)) this.textures.remove(textureKey);
    this.textures.addCanvas(textureKey, canvas);
    if (this.terrainImage) this.terrainImage.destroy();
    this.terrainImage = this.add.image(0, 0, textureKey).setOrigin(0, 0).setDepth(-1);
  }

  private rebakeForSeason(season: Season): void {
    if (season === this.currentBakedSeason) return;
    this.bakeTerrain();
    // Buildings also swap for the season (snow on roofs, field colour).
    for (const [id, sprite] of this.buildingSprites) {
      const b = this.engine.buildings.allBuildings().find((x) => x.id === id);
      if (!b) continue;
      const key = this.buildingTextureKey(b.kind, season);
      this.ensureBuildingTexture(b.kind, season);
      sprite.setTexture(key);
    }
  }

  private buildingTextureKey(kind: Building['kind'], season: Season): string {
    return `bldg-${kind}-${season}-${this.tilePx}`;
  }

  private ensureBuildingTexture(kind: Building['kind'], season: Season): void {
    const key = this.buildingTextureKey(kind, season);
    if (this.textures.exists(key)) return;
    const canvas = buildingSprite(kind, season, this.tilePx);
    this.textures.addCanvas(key, canvas);
  }

  private addBuildingSprite(b: Building): void {
    const season = this.engine.season;
    this.ensureBuildingTexture(b.kind, season);
    const key = this.buildingTextureKey(b.kind, season);
    const px = this.tilePx;
    // Building sprites are 2×tile wide; centre them on the tile.
    const sprite = this.add.image(
      b.x * px + px / 2,
      b.y * px + px / 2,
      key,
    );
    sprite.setOrigin(0.5, 0.6);
    this.buildingLayer.add(sprite);
    this.buildingSprites.set(b.id, sprite);
  }

  /**
   * Add a physical instrument sprite at its tile. The instrument is hover-
   * interactive — moving the pointer over it surfaces a DOM tooltip with
   * the current reading (if any).
   */
  private addInstrumentSprite(inst: Instrument): void {
    const key = `instrument-${inst.kind}-0`;
    if (!this.textures.exists(key)) {
      this.textures.addCanvas(key, instrumentSprite(inst.kind, 0));
    }
    const px = this.tilePx;
    const sprite = this.add.image(
      inst.x * px + px / 2,
      inst.y * px + px / 2,
      key,
    );
    sprite.setOrigin(0.5, 0.75);
    // Scale so the 18px sprite lands at ~1.6× tile size — instruments read
    // as prominent on the map without crowding the grid.
    const scale = Math.max(0.7, px / 10);
    sprite.setScale(scale);
    sprite.setDepth(0.5);
    sprite.setInteractive({ useHandCursor: true });
    sprite.on('pointerover', () => {
      this.hoveredInstrumentId = inst.id;
    });
    sprite.on('pointerout', () => {
      if (this.hoveredInstrumentId === inst.id) {
        this.hoveredInstrumentId = null;
        this.clearInstrumentTooltip();
      }
    });
    this.instrumentSprites.set(inst.id, sprite);
  }

  /** Render or hide the instrument tooltip each frame based on hover state. */
  private updateInstrumentTooltip(): void {
    if (this.hoveredInstrumentId == null) return;
    const inst = this.engine.instruments.all().find((i) => i.id === this.hoveredInstrumentId);
    if (!inst) return;
    const sprite = this.instrumentSprites.get(inst.id);
    if (!sprite) return;
    const reading = this.readInstrument(inst);
    const tt = this.ensureInstrumentTooltip();
    tt.innerHTML = `<strong>${prettyInstrumentName(inst.kind)}</strong><br>${reading}`;
    // Position in screen space above the sprite.
    const camera = this.cameras.main;
    const screenX = (sprite.x - camera.worldView.x) * camera.zoom;
    const screenY = (sprite.y - camera.worldView.y) * camera.zoom;
    tt.style.left = `${screenX}px`;
    tt.style.top = `${screenY - 48}px`;
    tt.style.display = 'block';
  }

  private ensureInstrumentTooltip(): HTMLDivElement {
    if (this.instrumentTooltip) return this.instrumentTooltip;
    const host = document.querySelector('.nv-shell-area-map') as HTMLElement | null;
    const root = host ?? document.body;
    const tt = document.createElement('div');
    tt.className = 'nv-instrument-tip';
    tt.style.display = 'none';
    root.appendChild(tt);
    this.instrumentTooltip = tt;
    return tt;
  }

  private clearInstrumentTooltip(): void {
    if (this.instrumentTooltip) {
      this.instrumentTooltip.style.display = 'none';
    }
  }

  /** Current reading a villager would see at an instrument. Only returns
   *  meaningful values if the instrument's tier is unlocked for its
   *  community; otherwise reports a qualitative "not yet calibrated". */
  private readInstrument(inst: Instrument): string {
    const community = this.engine.communities.get(inst.communityId);
    const tier = community?.research.currentTier ?? 0;
    if (tier < inst.tier) return '<em>Not yet calibrated.</em>';
    const tile = this.engine.weather.tileAt(inst.x, inst.y);
    const regional = this.engine.weather.regional();
    switch (inst.kind) {
      case 'thermometer':       return `Reads ${tile.temperatureC.toFixed(1)}°C`;
      case 'rain_gauge':        return `Precipitation: ${tile.precipitation.toFixed(2)}`;
      case 'anemometer':        return `Wind: ${Math.hypot(tile.windU, tile.windV).toFixed(1)} m/s`;
      case 'wind_vane':         return `From the ${compassFromRad(Math.atan2(tile.windV, tile.windU))}`;
      case 'barometer':         return `${(1013 + tile.pressureAnomalyHpa).toFixed(0)} hPa (${tile.pressureAnomalyHpa >= 0 ? '+' : ''}${tile.pressureAnomalyHpa.toFixed(1)})`;
      case 'hygrometer':        return `Humidity: ${Math.round(tile.humidity * 100)}%`;
      case 'stevenson_screen':  return `Sheltered: ${tile.temperatureC.toFixed(1)}°C / ${Math.round(tile.humidity * 100)}%`;
      case 'signal_tower':      return `Signals ready — awaiting news from other villages.`;
      case 'observatory':       return `z500 anomaly: ${regional.z500Anomaly.toFixed(2)}`;
      case 'radar':             return `Cloud: ${Math.round(tile.cloudCover * 100)}% · regional rain ${regional.precipitation.toFixed(2)}`;
    }
  }

  private visibleTileRange(): { x0: number; y0: number; x1: number; y1: number } {
    const cam = this.cameras.main.worldView;
    const px = this.tilePx;
    const world = this.engine.world;
    const x0 = Math.max(0, Math.floor(cam.x / px) - 1);
    const y0 = Math.max(0, Math.floor(cam.y / px) - 1);
    const x1 = Math.min(world.width - 1, Math.ceil((cam.x + cam.width) / px) + 1);
    const y1 = Math.min(world.height - 1, Math.ceil((cam.y + cam.height) / px) + 1);
    return { x0, y0, x1, y1 };
  }

  private drawWeatherOverlay(): void {
    const g = this.weatherGraphics;
    g.clear();
    if (!this.engine.config.render.showWeatherOverlay) return;

    const weather = this.engine.weather;
    const temperatureView = weather.temperatureView;
    const cloudView = weather.cloudCoverView;
    const precipView = weather.precipitationView;
    const { x0, y0, x1, y1 } = this.visibleTileRange();
    const px = this.tilePx;

    g.fillStyle(TEMP_TINT_WARM, 0.35);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (temperatureView.get(x, y) > 22) g.fillRect(x * px, y * px, px, px);
      }
    }

    g.fillStyle(TEMP_TINT_COOL, 0.35);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (temperatureView.get(x, y) < 6) g.fillRect(x * px, y * px, px, px);
      }
    }

    g.fillStyle(CLOUD_SHADOW_COLOUR, 0.3);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (cloudView.get(x, y) > 0.45) g.fillRect(x * px, y * px, px, px);
      }
    }

    // Rain dots — kept thin and atmospheric. Further reduced after
    // playtest: alpha 0.38 → 0.26, dotSize scaled to 0.15 of tile, and a
    // 3-in-4 skip on tiles (hash pattern) so rain is a sparse speckle
    // rather than a curtain. Heavy rain (precip > 0.55) still paints
    // every eligible tile so downpours read as distinct events.
    g.fillStyle(RAIN_COLOUR, 0.26);
    const dotSize = Math.max(1, px * 0.15);
    const dotOffset = (px - dotSize) / 2;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const p = precipView.get(x, y);
        if (p <= 0.25) continue;
        // 3-in-4 skip at drizzle strength; full coverage above 0.55.
        if (p < 0.55 && ((x * 7 + y * 13) & 0x3) !== 0) continue;
        g.fillRect(x * px + dotOffset, y * px + dotOffset, dotSize, dotSize);
      }
    }

    // Dry-soil tile wash — tan tint on tiles where soil moisture has
    // dropped below a threshold. Visible indicator for drought conditions.
    const moistureView = this.engine.weather.soilMoistureView;
    g.fillStyle(0xc8a266, 0.18);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (moistureView.get(x, y) < 0.25) g.fillRect(x * px, y * px, px, px);
      }
    }
  }

  /**
   * Render active WeatherBlobs as soft Gaussian-fade halos on the world.
   * Each blob is identified by colour from the 4-colour palette (rain /
   * storm / heat / cold). The halo is the *system identifier* — the
   * underlying weather effects (rain dots, temperature tints) are drawn
   * by drawWeatherOverlay underneath and still show through.
   *
   * The halo is intentionally low-alpha so it does not drown the village.
   * A small velocity arrow at the centre tells the player where the
   * system is going, which is what makes the upstream-prediction story
   * legible: "that storm is moving east, the western village will see
   * it first".
   */
  private drawBlobOverlay(): void {
    const g = this.blobGraphics;
    g.clear();
    if (!this.engine.config.render.showWeatherOverlay) return;
    const blobs = this.engine.weather.activeBlobs();
    if (blobs.length === 0) return;

    const px = this.tilePx;
    for (const blob of blobs) {
      const cx = blob.x * px;
      const cy = blob.y * px;
      const r = blob.radius * px;
      const colour = blobColour(blob.type);
      const lifeFrac = Math.max(0, blob.lifetime / Math.max(1, blob.maxLifetime));
      const fade = blob.intensity * (0.4 + 0.6 * lifeFrac);

      // Concentric rings approximating a Gaussian falloff. Outer is the
      // most transparent so the world reads through cleanly; centre is
      // the strongest. Four rings give a softer falloff than two.
      const rings: { scale: number; alpha: number }[] = [
        { scale: 1.0,  alpha: 0.05 * fade },
        { scale: 0.75, alpha: 0.10 * fade },
        { scale: 0.50, alpha: 0.18 * fade },
        { scale: 0.25, alpha: 0.28 * fade },
      ];
      for (const ring of rings) {
        g.fillStyle(colour, ring.alpha);
        g.fillCircle(cx, cy, r * ring.scale);
      }

      // Thin outline at the influence boundary — picks the blob out
      // against terrain. Alpha is also lifetime-scaled so dissipating
      // blobs softly vanish.
      g.lineStyle(1, colour, 0.35 * fade);
      g.strokeCircle(cx, cy, r);

      // Velocity arrow at the centre. Skip if the blob is essentially
      // stalled (blocked-regime drought domes barely move).
      const speed = Math.hypot(blob.vx, blob.vy);
      if (speed > 0.05) {
        const arrowLen = Math.min(r * 0.6, 6 + speed * 8);
        const dx = (blob.vx / speed) * arrowLen;
        const dy = (blob.vy / speed) * arrowLen;
        g.lineStyle(2, colour, 0.75 * fade);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + dx, cy + dy);
        g.strokePath();
        const headLen = arrowLen * 0.35;
        const ang = Math.atan2(dy, dx);
        g.beginPath();
        g.moveTo(cx + dx, cy + dy);
        g.lineTo(
          cx + dx - Math.cos(ang - 0.5) * headLen,
          cy + dy - Math.sin(ang - 0.5) * headLen,
        );
        g.moveTo(cx + dx, cy + dy);
        g.lineTo(
          cx + dx - Math.cos(ang + 0.5) * headLen,
          cy + dy - Math.sin(ang + 0.5) * headLen,
        );
        g.strokePath();
      }
    }
  }

  /**
   * Brief floating callout over an agent's head when they share a sighting.
   * The glyph is keyed on the sighting type so the player can see at a
   * glance "Bram is warning someone about a storm" without reading text.
   * No sighting = a plain chat bubble. Tweens to fade + drift up over
   * ~1.4s and destroys itself.
   */
  private spawnSpeechBubble(agentId: number, sightingType: string | null): void {
    const agent = this.engine.agents.get(agentId);
    if (!agent) return;
    const sprite = this.agentSprites.get(agentId);
    if (!sprite) return;
    const px = this.tilePx;
    const x = sprite.x;
    const y = sprite.y - px * 0.8;
    const glyph = sightingType ? speechGlyphFor(sightingType) : '…';
    const text = this.add.text(x, y, glyph, {
      fontFamily: 'sans-serif',
      fontSize: '14px',
      color: '#fff8e8',
      stroke: '#1a1a1a',
      strokeThickness: 3,
    });
    text.setOrigin(0.5, 0.5);
    text.setDepth(3);
    this.tweens.add({
      targets: text,
      y: y - px * 0.6,
      alpha: 0,
      duration: 1400,
      ease: 'Sine.easeOut',
      onComplete: () => text.destroy(),
    });
  }

  private drawWindOverlay(): void {
    const g = this.windGraphics;
    g.clear();
    if (!this.engine.config.render.showWeatherOverlay) return;
    const weather = this.engine.weather;
    const world = this.engine.world;
    const px = this.tilePx;
    const stride = Math.max(6, Math.floor(Math.max(world.width, world.height) / 16));
    const { x0, y0, x1, y1 } = this.visibleTileRange();
    g.lineStyle(1, 0xffffff, 0.55);
    for (let y = Math.ceil(y0 / stride) * stride; y <= y1; y += stride) {
      for (let x = Math.ceil(x0 / stride) * stride; x <= x1; x += stride) {
        const u = weather.windUView.get(x, y);
        const v = weather.windVView.get(x, y);
        const speed = Math.hypot(u, v);
        if (speed < 0.1) continue;
        const length = Math.min(px * stride * 0.45, 2 + speed * 1.5);
        const cx = x * px + px / 2;
        const cy = y * px + px / 2;
        const dx = (u / speed) * length;
        const dy = (v / speed) * length;
        g.beginPath();
        g.moveTo(cx - dx / 2, cy - dy / 2);
        g.lineTo(cx + dx / 2, cy + dy / 2);
        g.strokePath();
        const headLen = length * 0.3;
        const angle = Math.atan2(dy, dx);
        g.beginPath();
        g.moveTo(cx + dx / 2, cy + dy / 2);
        g.lineTo(
          cx + dx / 2 - Math.cos(angle - 0.4) * headLen,
          cy + dy / 2 - Math.sin(angle - 0.4) * headLen,
        );
        g.moveTo(cx + dx / 2, cy + dy / 2);
        g.lineTo(
          cx + dx / 2 - Math.cos(angle + 0.4) * headLen,
          cy + dy / 2 - Math.sin(angle + 0.4) * headLen,
        );
        g.strokePath();
      }
    }
  }

  private drawAgents(): void {
    const g = this.agentGraphics;
    g.clear();
    const px = this.tilePx;
    const zoom = this.cameras.main.zoom || 1;
    const selectedId = this.selection.selectedAgentId;

    // Sync sprite instances with current living agents.
    const livingIds = new Set<number>();
    for (const agent of this.engine.livingAgents()) {
      livingIds.add(agent.id);
      let sprite = this.agentSprites.get(agent.id);
      if (!sprite) {
        sprite = this.createAgentSprite(agent);
        this.agentSprites.set(agent.id, sprite);
      }
      // Scale the sprite so it reads at the current tile size. Villager
      // sprites are authored at 12×16px; scale up/down to match tilePx.
      const scale = Math.max(0.6, (px / 10));
      sprite.setScale(scale);
      sprite.x = agent.x * px + px / 2;
      sprite.y = agent.y * px + px * 0.9;
      // Walk cycle swap — slow enough to read at 1x, faster feels manic.
      const frame = (Math.floor(this.frameCount / 16) + agent.id) & 1;
      const key = `villager-${agent.archetype}-${frame}`;
      if (sprite.texture.key !== key && this.textures.exists(key)) {
        sprite.setTexture(key);
      }

      // Overlays — critical-need halo and selection ring — still drawn via
      // Graphics because they're cheap and don't need a texture.
      const cx = agent.x * px + px / 2;
      const cy = agent.y * px + px / 2;
      if (anyNeedCritical(agent)) {
        const pulse = 0.5 + 0.35 * Math.sin(this.frameCount * 0.15);
        g.lineStyle(Math.max(1, 1.5 / zoom), CRITICAL_RING_COLOUR, pulse);
        g.strokeCircle(cx, cy - px * 0.35, px * 0.45);
      }
      // Apprentice marker — a small brass pip above the head while the
      // learning agent is in its imitation-warmup window. Disappears the
      // moment the brain takes over its own action selection.
      if (agent.isApprentice(this.engine.tick)) {
        const markX = cx;
        const markY = cy - px * 1.25;
        const r = Math.max(1.8, px * 0.22);
        g.fillStyle(0xd4a256, 0.9);
        g.fillCircle(markX, markY, r);
        g.fillStyle(0x0a0d17, 1);
        g.fillCircle(markX, markY, r * 0.45);
      }
      if (agent.id === selectedId) {
        g.lineStyle(Math.max(2, 2 / zoom), SELECTION_RING_COLOUR, 0.95);
        g.strokeCircle(cx, cy - px * 0.1, Math.max(px * 0.7, 8 / zoom));
      }
    }

    // Destroy sprites for agents that died or were removed.
    for (const [id, sprite] of this.agentSprites) {
      if (!livingIds.has(id)) {
        sprite.destroy();
        this.agentSprites.delete(id);
      }
    }
  }

  private createAgentSprite(agent: Agent): Phaser.GameObjects.Image {
    const archetype = agent.archetype as ArchetypeId;
    // Lazy-register two frames per archetype.
    for (const frame of [0, 1] as const) {
      const key = `villager-${archetype}-${frame}`;
      if (this.textures.exists(key)) continue;
      const canvas = villagerSprite(archetype, frame);
      this.textures.addCanvas(key, canvas);
    }
    const sprite = this.add.image(0, 0, `villager-${archetype}-0`);
    sprite.setOrigin(0.5, 0.95); // feet align to the tile
    // Place agents above buildings so you can see them outside their houses,
    // but below weather effects (which live in the shell, not the canvas).
    sprite.setDepth(1);
    return sprite;
  }

  // --------------------------------------------------------------------
  // Camera / selection input

  private installCameraControls(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.isDragging = true;
      this.pointerMoved = 0;
      this.dragStart = {
        x: pointer.x,
        y: pointer.y,
        camX: this.cameras.main.scrollX,
        camY: this.cameras.main.scrollY,
      };
    });
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const wasDrag = this.pointerMoved > DRAG_THRESHOLD_PX;
      this.isDragging = false;
      if (!wasDrag) this.handleClickSelect(pointer);
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.isDragging) return;
      const moved = Math.hypot(pointer.x - this.dragStart.x, pointer.y - this.dragStart.y);
      this.pointerMoved = moved;
      if (moved > DRAG_THRESHOLD_PX) {
        // Manual pan cancels follow mode.
        this.followAgentId = null;
        const zoom = this.cameras.main.zoom;
        this.cameras.main.scrollX = this.dragStart.camX - (pointer.x - this.dragStart.x) / zoom;
        this.cameras.main.scrollY = this.dragStart.camY - (pointer.y - this.dragStart.y) / zoom;
      }
    });
    this.input.on('wheel', (
      _pointer: Phaser.Input.Pointer,
      _over: unknown,
      _dx: number,
      dy: number,
    ) => {
      const cam = this.cameras.main;
      const next = Phaser.Math.Clamp(
        cam.zoom + (dy > 0 ? -ZOOM_STEP : ZOOM_STEP),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      cam.setZoom(next);
    });

    // Double-click on an agent to follow it. Phaser's Pointer.event is the
    // underlying DOM event, which exposes detail===2 for a double-click.
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const native = pointer.event as MouseEvent | undefined;
      if (native && native.detail >= 2) {
        const picked = this.pickAgentNear(pointer);
        if (picked) {
          this.followAgentId = picked.id;
          this.selection.select(picked.id);
        }
      }
    });

    // Escape clears selection and stops following.
    this.input.keyboard?.on('keydown-ESC', () => {
      this.followAgentId = null;
      this.selection.select(null);
    });
  }

  private pickAgentNear(pointer: Phaser.Input.Pointer): Agent | null {
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const px = this.tilePx;
    let best: { agent: Agent; d2: number } | null = null;
    const selectionRadiusPx = Math.max(10, px * 0.8);
    const selectionR2 = selectionRadiusPx * selectionRadiusPx;
    for (const agent of this.engine.livingAgents()) {
      const cx = agent.x * px + px / 2;
      const cy = agent.y * px + px / 2;
      const d2 = (cx - world.x) ** 2 + (cy - world.y) ** 2;
      if (d2 > selectionR2) continue;
      if (!best || d2 < best.d2) best = { agent, d2 };
    }
    return best?.agent ?? null;
  }

  private handleClickSelect(pointer: Phaser.Input.Pointer): void {
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const px = this.tilePx;
    let best: { agent: Agent; d2: number } | null = null;
    const selectionRadiusPx = Math.max(10, px * 0.6);
    const selectionR2 = selectionRadiusPx * selectionRadiusPx;
    for (const agent of this.engine.livingAgents()) {
      const cx = agent.x * px + px / 2;
      const cy = agent.y * px + px / 2;
      const d2 = (cx - world.x) ** 2 + (cy - world.y) ** 2;
      if (d2 > selectionR2) continue;
      if (!best || d2 < best.d2) best = { agent, d2 };
    }
    this.selection.select(best ? best.agent.id : null);
  }

  private zoomToFitInitial(gridWidthPx: number, gridHeightPx: number): number {
    const vw = this.scale.width || window.innerWidth;
    const vh = this.scale.height || window.innerHeight;
    const zx = (vw * 0.95) / gridWidthPx;
    const zy = (vh * 0.95) / gridHeightPx;
    return Phaser.Math.Clamp(Math.min(zx, zy), MIN_ZOOM, MAX_ZOOM);
  }
}

function anyNeedCritical(agent: Agent): boolean {
  const n = agent.needs;
  return n.food < 0.25 || n.water < 0.25 || n.warmth < 0.25 || n.health < 0.4;
}

function prettyInstrumentName(kind: Instrument['kind']): string {
  switch (kind) {
    case 'thermometer':      return 'Thermometer';
    case 'rain_gauge':       return 'Rain gauge';
    case 'anemometer':       return 'Anemometer';
    case 'wind_vane':        return 'Wind vane';
    case 'barometer':        return 'Barometer';
    case 'hygrometer':       return 'Hygrometer';
    case 'stevenson_screen': return 'Stevenson screen';
    case 'signal_tower':     return 'Signal tower';
    case 'observatory':      return 'Observatory';
    case 'radar':            return 'Radar dish';
  }
}

function compassFromRad(rad: number): string {
  // 0 = east, pi/2 = north. Convert to an 8-way compass name.
  const deg = (rad * 180) / Math.PI;
  // Normalise to [0, 360) where 0 = north.
  let compass = (90 - deg + 360) % 360;
  if (compass < 22.5 || compass >= 337.5) return 'north';
  if (compass < 67.5) return 'north-east';
  if (compass < 112.5) return 'east';
  if (compass < 157.5) return 'south-east';
  if (compass < 202.5) return 'south';
  if (compass < 247.5) return 'south-west';
  if (compass < 292.5) return 'west';
  return 'north-west';
}

