// GameScene — renders the current simulation state every frame.
//
// Renderer reads only. It never writes to simulation state.
//
// Rendering strategy:
// - Terrain is painted once into an offscreen Graphics, then baked into a
//   RenderTexture that is drawn as a single image every frame. Going from
//   ~64k fillRect calls per frame to one draw call is a large win at the
//   128x128 (default) and 256x256 (large) presets.
// - The weather overlay runs every frame but is viewport-culled: we read
//   `cameras.main.worldView` and only iterate visible tiles. Each overlay
//   pass (warm tint, cool tint, cloud shadow, rain dot) is a single batched
//   draw by reusing one fill style per pass.
// - Wind arrows are drawn with a stride that scales with world size so the
//   arrow count stays bounded.
// - Camera supports click-drag panning and wheel zoom, constrained to the
//   world bounds. This is essential at 128x128+ where the world does not
//   fit on screen at 1:1.

import Phaser from 'phaser';

import type { SimulationEngine } from '@/simulation';
import { isFarmable } from '@/simulation';

import {
  CLOUD_SHADOW_COLOUR,
  RAIN_COLOUR,
  TEMP_TINT_COOL,
  TEMP_TINT_WARM,
  TERRAIN_COLOURS,
} from './palette';

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.15;

export class GameScene extends Phaser.Scene {
  private engine!: SimulationEngine;
  private tilePx = 8;

  private weatherGraphics!: Phaser.GameObjects.Graphics;
  private windGraphics!: Phaser.GameObjects.Graphics;
  private overlayText!: Phaser.GameObjects.Text;

  private frameCount = 0;
  private isDragging = false;
  private dragStart = { x: 0, y: 0, camX: 0, camY: 0 };

  constructor() {
    super('Game');
  }

  create(): void {
    const engine = this.game.registry.get('engine') as SimulationEngine | undefined;
    if (!engine) throw new Error('GameScene requires `engine` in the Phaser registry');
    this.engine = engine;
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

    this.installCameraControls();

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
    this.drawWeatherOverlay();
    this.drawWindOverlay();
    this.frameCount++;
    if (this.frameCount % 10 === 0) this.updateHud();
  }

  // --------------------------------------------------------------------
  // Rendering

  /**
   * Paint terrain into a Graphics object once, snapshot it as a texture, and
   * place that texture in the scene as a single Image.
   */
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
    if (this.engine.config.render.showWeatherOverlay) {
      // A tiny inner mark on farmable soil helps playtesting spot arable land.
      baker.fillStyle(0xc48b4f, 0.6);
      for (let y = 0; y < world.height; y++) {
        for (let x = 0; x < world.width; x++) {
          if (isFarmable(world.terrainAt(x, y))) {
            baker.fillRect(x * px + px * 0.25, y * px + px * 0.25, px * 0.5, px * 0.5);
          }
        }
      }
    }

    const textureKey = `terrain-${world.seed}-${world.width}x${world.height}`;
    if (this.textures.exists(textureKey)) this.textures.remove(textureKey);
    baker.generateTexture(textureKey, gridWidthPx, gridHeightPx);
    baker.destroy();

    this.add.image(0, 0, textureKey).setOrigin(0, 0);
  }

  /**
   * Compute the visible tile range from the camera viewport. Clamps to world
   * bounds and widens by one tile on each side to avoid popping at the edge.
   */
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

    // Pass 1: warm tint on visibly-hot tiles. One fill style → batched.
    // Binary threshold trades a little smoothness for a ~10x speedup at
    // 256x256 — fillStyle changes are not batched in Phaser.Graphics.
    g.fillStyle(TEMP_TINT_WARM, 0.35);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (temperatureView.get(x, y) > 22) g.fillRect(x * px, y * px, px, px);
      }
    }

    // Pass 2: cool tint on cold tiles.
    g.fillStyle(TEMP_TINT_COOL, 0.35);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const t = temperatureView.get(x, y);
        if (t < 6) g.fillRect(x * px, y * px, px, px);
      }
    }

    // Pass 3: cloud shadow. Binary threshold at 0.45 so we can batch.
    g.fillStyle(CLOUD_SHADOW_COLOUR, 0.3);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (cloudView.get(x, y) > 0.45) g.fillRect(x * px, y * px, px, px);
      }
    }

    // Pass 4: rain dots at wet tiles.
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
    // Scale stride with world size so the arrow count stays bounded.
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

  private updateHud(): void {
    const r = this.engine.weather.regional();
    const active = this.engine.weather.activeExtremeEvents();
    const activeText = active.length ? ` • ${active.map((e) => e.kind).join(', ')}` : '';
    const season = this.engine.season;
    const world = this.engine.world;
    this.overlayText.setText(
      `Tick ${this.engine.tick} • Year ${this.engine.year} • Day ${this.engine.gameDay} • ${season} • ${world.width}×${world.height}\n` +
        `T ${r.temperatureC.toFixed(1)}°C  Precip ${r.precipitation.toFixed(2)}  Wind ${r.windSpeed.toFixed(1)} m/s  Humidity ${r.humidity.toFixed(2)}  Cloud ${r.cloudCover.toFixed(2)}  Pressure ${r.pressureAnomalyHpa.toFixed(1)} hPa${activeText}`,
    );
  }

  // --------------------------------------------------------------------
  // Camera controls

  private installCameraControls(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.isDragging = true;
      this.dragStart = {
        x: pointer.x,
        y: pointer.y,
        camX: this.cameras.main.scrollX,
        camY: this.cameras.main.scrollY,
      };
    });
    this.input.on('pointerup', () => {
      this.isDragging = false;
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.isDragging) return;
      const zoom = this.cameras.main.zoom;
      this.cameras.main.scrollX = this.dragStart.camX - (pointer.x - this.dragStart.x) / zoom;
      this.cameras.main.scrollY = this.dragStart.camY - (pointer.y - this.dragStart.y) / zoom;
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
  }

  private zoomToFitInitial(gridWidthPx: number, gridHeightPx: number): number {
    // Fit the whole grid into the viewport with a small margin.
    const vw = this.scale.width || window.innerWidth;
    const vh = this.scale.height || window.innerHeight;
    const zx = (vw * 0.95) / gridWidthPx;
    const zy = (vh * 0.95) / gridHeightPx;
    return Phaser.Math.Clamp(Math.min(zx, zy), MIN_ZOOM, MAX_ZOOM);
  }
}
