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

import {
  ARCHETYPES,
  type ArchetypeId,
} from '@/data';
import type { SimulationEngine, Agent } from '@/simulation';
import type { SelectionStore } from '@/ui';

import {
  CLOUD_SHADOW_COLOUR,
  CRITICAL_RING_COLOUR,
  RAIN_COLOUR,
  SELECTION_RING_COLOUR,
  TEMP_TINT_COOL,
  TEMP_TINT_WARM,
  TERRAIN_COLOURS,
} from './palette';

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.15;
/** Pointer movement (in screen pixels) above which a press counts as a drag. */
const DRAG_THRESHOLD_PX = 4;

export class GameScene extends Phaser.Scene {
  private engine!: SimulationEngine;
  private selection!: SelectionStore;
  private tilePx = 8;

  private weatherGraphics!: Phaser.GameObjects.Graphics;
  private windGraphics!: Phaser.GameObjects.Graphics;
  private buildingGraphics!: Phaser.GameObjects.Graphics;
  private agentGraphics!: Phaser.GameObjects.Graphics;
  private overlayText!: Phaser.GameObjects.Text;

  private frameCount = 0;
  private isDragging = false;
  private pointerMoved = 0;
  private dragStart = { x: 0, y: 0, camX: 0, camY: 0 };

  /** Agent id the camera is following on double-click; null = free camera. */
  private followAgentId: number | null = null;

  /** Running per-cause tally displayed in the HUD. Populated from events. */
  private readonly deathTally: Partial<Record<string, number>> = {};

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

    this.cameras.main.setBackgroundColor('#0f1220');
    this.cameras.main.setBounds(
      -gridWidthPx * 0.2,
      -gridHeightPx * 0.2,
      gridWidthPx * 1.4,
      gridHeightPx * 1.4,
    );
    this.cameras.main.setZoom(this.zoomToFitInitial(gridWidthPx, gridHeightPx));
    this.cameras.main.centerOn(gridWidthPx / 2, gridHeightPx / 2);

    this.bakeTerrain(gridWidthPx, gridHeightPx);
    this.weatherGraphics = this.add.graphics();
    this.windGraphics = this.add.graphics();
    this.buildingGraphics = this.add.graphics();
    this.agentGraphics = this.add.graphics();

    this.installCameraControls();

    // Mirror engine death events into a scene-local tally for the HUD.
    this.engine.events.on('agent_died', (ev) => {
      this.deathTally[ev.cause] = (this.deathTally[ev.cause] ?? 0) + 1;
    });

    this.overlayText = this.add
      .text(8, 8, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '12px',
        color: '#e6ecff',
      })
      .setScrollFactor(0);
  }

  update(_time: number, deltaMs: number): void {
    this.engine.advance(deltaMs);
    this.followUpdate();
    this.drawWeatherOverlay();
    this.drawWindOverlay();
    this.drawBuildings();
    this.drawAgents();
    this.frameCount++;
    if (this.frameCount % 10 === 0) this.updateHud();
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

  private bakeTerrain(gridWidthPx: number, gridHeightPx: number): void {
    const world = this.engine.world;
    const px = this.tilePx;

    const baker = this.make.graphics({ x: 0, y: 0 }, false);
    for (let y = 0; y < world.height; y++) {
      for (let x = 0; x < world.width; x++) {
        const kind = world.terrainAt(x, y);
        baker.fillStyle(TERRAIN_COLOURS[kind], 1);
        baker.fillRect(x * px, y * px, px, px);
      }
    }

    const textureKey = `terrain-${world.seed}-${world.width}x${world.height}`;
    if (this.textures.exists(textureKey)) this.textures.remove(textureKey);
    baker.generateTexture(textureKey, gridWidthPx, gridHeightPx);
    baker.destroy();

    this.add.image(0, 0, textureKey).setOrigin(0, 0);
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

    g.fillStyle(RAIN_COLOUR, 0.75);
    const dotSize = Math.max(1, px * 0.25);
    const dotOffset = (px - dotSize) / 2;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (precipView.get(x, y) > 0.25) {
          g.fillRect(x * px + dotOffset, y * px + dotOffset, dotSize, dotSize);
        }
      }
    }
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

  private drawBuildings(): void {
    const g = this.buildingGraphics;
    g.clear();
    const px = this.tilePx;
    const buildings = this.engine.buildings.allBuildings();
    if (buildings.length === 0) return;
    // Draw each building with an iconified silhouette that extends beyond the
    // single-tile footprint. Logical footprint stays 1 tile — this is a pure
    // rendering choice to make buildings read as structures rather than
    // coloured pixels.
    const zoom = this.cameras.main.zoom || 1;
    const stroke = Math.max(1, 1.5 / zoom);
    for (const b of buildings) {
      const cx = b.x * px + px / 2;
      const cy = b.y * px + px / 2;
      const size = px * 2; // Visual footprint twice the tile size.
      switch (b.kind) {
        case 'house':
          this.drawHouseIcon(g, cx, cy, size, stroke);
          break;
        case 'farm':
          this.drawFarmIcon(g, cx, cy, size, stroke);
          break;
        case 'storage':
          this.drawStorageIcon(g, cx, cy, size, stroke);
          break;
        case 'well':
          this.drawWellIcon(g, cx, cy, size, stroke);
          break;
      }
    }
  }

  private drawHouseIcon(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    size: number,
    stroke: number,
  ): void {
    // Wall body.
    const half = size / 2;
    const wallH = size * 0.55;
    const wallTop = cy - size * 0.05;
    g.fillStyle(0xf1d7a9, 0.95);
    g.fillRect(cx - half, wallTop, size, wallH);
    g.lineStyle(stroke, 0x4b3a1f, 1);
    g.strokeRect(cx - half, wallTop, size, wallH);
    // Roof (triangle).
    g.fillStyle(0xb03a2e, 0.95);
    g.beginPath();
    g.moveTo(cx - half - 2, wallTop);
    g.lineTo(cx, cy - size * 0.6);
    g.lineTo(cx + half + 2, wallTop);
    g.closePath();
    g.fillPath();
    g.lineStyle(stroke, 0x4b3a1f, 1);
    g.strokePath();
    // Door.
    g.fillStyle(0x4b3a1f, 1);
    const doorW = size * 0.22;
    const doorH = wallH * 0.6;
    g.fillRect(cx - doorW / 2, wallTop + wallH - doorH, doorW, doorH);
  }

  private drawFarmIcon(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    size: number,
    stroke: number,
  ): void {
    const half = size / 2;
    g.fillStyle(0x7a5432, 0.9);
    g.fillRect(cx - half, cy - half, size, size);
    g.lineStyle(stroke, 0x3d2a18, 1);
    g.strokeRect(cx - half, cy - half, size, size);
    g.lineStyle(Math.max(1, stroke * 0.8), 0xc48b4f, 0.9);
    for (let i = 1; i <= 3; i++) {
      const y = cy - half + (size * i) / 4;
      g.beginPath();
      g.moveTo(cx - half + 2, y);
      g.lineTo(cx + half - 2, y);
      g.strokePath();
    }
  }

  private drawStorageIcon(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    size: number,
    stroke: number,
  ): void {
    const half = size / 2;
    g.fillStyle(0xa0733c, 0.95);
    g.fillRect(cx - half, cy - half, size, size);
    g.lineStyle(stroke, 0x4b3a1f, 1);
    g.strokeRect(cx - half, cy - half, size, size);
    // Cross planks.
    g.beginPath();
    g.moveTo(cx - half, cy - half);
    g.lineTo(cx + half, cy + half);
    g.moveTo(cx + half, cy - half);
    g.lineTo(cx - half, cy + half);
    g.strokePath();
  }

  private drawWellIcon(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    size: number,
    stroke: number,
  ): void {
    const r = size * 0.4;
    g.fillStyle(0x8a8a8a, 0.95);
    g.fillCircle(cx, cy, r);
    g.lineStyle(stroke, 0x3a3a3a, 1);
    g.strokeCircle(cx, cy, r);
    g.fillStyle(0x2f5aa8, 1);
    g.fillCircle(cx, cy, r * 0.55);
    // Small post / roof over it to make it read as a well.
    g.lineStyle(Math.max(1, stroke), 0x4b3a1f, 1);
    g.beginPath();
    g.moveTo(cx - r, cy - r - 2);
    g.lineTo(cx + r, cy - r - 2);
    g.strokePath();
  }

  private drawAgents(): void {
    const g = this.agentGraphics;
    g.clear();
    const px = this.tilePx;
    const zoom = this.cameras.main.zoom || 1;
    // Agents read as characters when their silhouette is distinct and at
    // least a few screen pixels across at every zoom. Keep a minimum
    // screen-space radius, but also a generous world-space baseline so
    // they stand out on larger maps at mid-zoom.
    const baseWorldRadius = Math.max(px * 0.65, 4);
    const minScreenRadius = 6;
    const radius = Math.max(baseWorldRadius, minScreenRadius / zoom);
    const selectedId = this.selection.selectedAgentId;

    for (const agent of this.engine.livingAgents()) {
      const archetype = agent.archetype as ArchetypeId;
      const colour = ARCHETYPES[archetype]?.colour ?? 0xffffff;
      const cx = agent.x * px + px / 2;
      const cy = agent.y * px + px / 2;

      // Outer body — archetype-specific shape.
      g.fillStyle(colour, 1);
      g.lineStyle(Math.max(1, 1.5 / zoom), 0x1a1a1a, 0.9);
      drawArchetypeShape(g, archetype, cx, cy, radius);

      // Health ring — shown as an inner dot whose size scales with health.
      // When any need is critical, swap the colour to a strong warning hue.
      const critical = anyNeedCritical(agent);
      const innerR = radius * 0.35 * Math.max(0.3, agent.needs.health);
      g.fillStyle(critical ? CRITICAL_RING_COLOUR : 0xffffff, 0.9);
      g.fillCircle(cx, cy, innerR);

      if (agent.id === selectedId) {
        g.lineStyle(Math.max(2, 2 / zoom), SELECTION_RING_COLOUR, 0.95);
        g.strokeCircle(cx, cy, radius + 4 / zoom);
      }
    }
  }

  private updateHud(): void {
    const r = this.engine.weather.regional();
    const active = this.engine.weather.activeExtremeEvents();
    const activeText = active.length ? ` • ${active.map((e) => e.kind).join(', ')}` : '';
    const season = this.engine.season;
    const world = this.engine.world;
    const living = this.engine.livingAgents().length;
    const total = this.engine.agents.size;
    const followText = this.followAgentId !== null ? ` • following #${this.followAgentId}` : '';

    const lost = Object.entries(this.deathTally).filter(([, n]) => (n ?? 0) > 0);
    const lostText = lost.length
      ? `\nLost: ${lost.map(([cause, n]) => `${n} ${cause}`).join(', ')}`
      : '';

    this.overlayText.setText(
      `Tick ${this.engine.tick} • Year ${this.engine.year} • Day ${this.engine.gameDay} • ${season} • ${world.width}×${world.height} • pop ${living}/${total}${followText}\n` +
        `T ${r.temperatureC.toFixed(1)}°C  Precip ${r.precipitation.toFixed(2)}  Wind ${r.windSpeed.toFixed(1)} m/s  Humidity ${r.humidity.toFixed(2)}  Cloud ${r.cloudCover.toFixed(2)}  Pressure ${r.pressureAnomalyHpa.toFixed(1)} hPa${activeText}${lostText}`,
    );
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

/**
 * Draw a shape silhouette keyed on the agent's archetype. The colour and
 * stroke are set by the caller via `fillStyle` and `lineStyle` before this
 * function runs. Shapes are sized by `r` and centred on (cx, cy).
 */
function drawArchetypeShape(
  g: Phaser.GameObjects.Graphics,
  archetype: ArchetypeId,
  cx: number,
  cy: number,
  r: number,
): void {
  const poly = (points: { x: number; y: number }[]): void => {
    g.beginPath();
    g.moveTo(points[0]!.x, points[0]!.y);
    for (let i = 1; i < points.length; i++) g.lineTo(points[i]!.x, points[i]!.y);
    g.closePath();
    g.fillPath();
    g.strokePath();
  };
  switch (archetype) {
    case 'cautious':
      // Rounded shield — wide top, tapered bottom.
      poly([
        { x: cx - r, y: cy - r * 0.8 },
        { x: cx + r, y: cy - r * 0.8 },
        { x: cx + r * 0.8, y: cy + r * 0.4 },
        { x: cx, y: cy + r },
        { x: cx - r * 0.8, y: cy + r * 0.4 },
      ]);
      break;
    case 'explorer':
      // Diamond.
      poly([
        { x: cx, y: cy - r },
        { x: cx + r, y: cy },
        { x: cx, y: cy + r },
        { x: cx - r, y: cy },
      ]);
      break;
    case 'social':
      // Hexagon.
      poly([
        { x: cx - r, y: cy - r * 0.55 },
        { x: cx, y: cy - r },
        { x: cx + r, y: cy - r * 0.55 },
        { x: cx + r, y: cy + r * 0.55 },
        { x: cx, y: cy + r },
        { x: cx - r, y: cy + r * 0.55 },
      ]);
      break;
    case 'industrious':
      // Solid square.
      poly([
        { x: cx - r * 0.9, y: cy - r * 0.9 },
        { x: cx + r * 0.9, y: cy - r * 0.9 },
        { x: cx + r * 0.9, y: cy + r * 0.9 },
        { x: cx - r * 0.9, y: cy + r * 0.9 },
      ]);
      break;
    case 'analytical':
      // Triangle pointing up.
      poly([
        { x: cx, y: cy - r },
        { x: cx + r, y: cy + r * 0.75 },
        { x: cx - r, y: cy + r * 0.75 },
      ]);
      break;
  }
}
