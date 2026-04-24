// GameScene — renders the current simulation state every frame.
//
// Renderer reads only. It never writes to simulation state.
//
// Phase 1A draws:
// - Terrain as flat coloured squares, one per tile (placeholder palette).
// - A weather overlay: temperature tint, cloud-cover shadow, rain dots,
//   periodic wind arrows, and a discreet halo around tiles with extreme
//   weather active.
//
// Phase 1B will replace the coloured squares with sprites but the per-frame
// read loop stays the same.

import Phaser from 'phaser';

import type { SimulationEngine } from '@/simulation';
import { isFarmable } from '@/simulation';

import { CLOUD_SHADOW_COLOUR, RAIN_COLOUR, TEMP_TINT_COOL, TEMP_TINT_WARM, TERRAIN_COLOURS } from './palette';

export class GameScene extends Phaser.Scene {
  private engine!: SimulationEngine;
  private tilePx = 12;

  private terrainGraphics!: Phaser.GameObjects.Graphics;
  private weatherGraphics!: Phaser.GameObjects.Graphics;
  private windGraphics!: Phaser.GameObjects.Graphics;
  private overlayText!: Phaser.GameObjects.Text;

  private frameCount = 0;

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
    this.cameras.main.centerOn(gridWidthPx / 2, gridHeightPx / 2);

    this.terrainGraphics = this.add.graphics();
    this.weatherGraphics = this.add.graphics();
    this.windGraphics = this.add.graphics();

    this.drawTerrainOnce();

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
    // At 'max' speed the engine processes 1000 ticks per advance(). Rendering
    // one frame per advance() is enough to see what's happening; the panel
    // updates are the important thing.
    this.drawWeatherOverlay();
    this.drawWindOverlay();
    this.frameCount++;
    if (this.frameCount % 10 === 0) this.updateHud();
  }

  private drawTerrainOnce(): void {
    const g = this.terrainGraphics;
    g.clear();
    const world = this.engine.world;
    const px = this.tilePx;
    for (let y = 0; y < world.height; y++) {
      for (let x = 0; x < world.width; x++) {
        const kind = world.terrainAt(x, y);
        g.fillStyle(TERRAIN_COLOURS[kind], 1);
        g.fillRect(x * px, y * px, px, px);
        if (isFarmable(kind) && this.engine.config.render.showWeatherOverlay) {
          // Tiny inner square to hint arable land — helps playtesting spot
          // farmable tiles before agents exist.
          g.fillStyle(0xc48b4f, 0.6);
          g.fillRect(x * px + px * 0.25, y * px + px * 0.25, px * 0.5, px * 0.5);
        }
      }
    }
  }

  private drawWeatherOverlay(): void {
    if (!this.engine.config.render.showWeatherOverlay) {
      this.weatherGraphics.clear();
      return;
    }
    const g = this.weatherGraphics;
    g.clear();
    const world = this.engine.world;
    const weather = this.engine.weather;
    const px = this.tilePx;

    // Temperature tint: blue when cold, red when hot. Only tint strongly at
    // extremes so ordinary days look natural.
    const temperatureView = weather.temperatureView;
    const cloudView = weather.cloudCoverView;
    const precipView = weather.precipitationView;

    for (let y = 0; y < world.height; y++) {
      for (let x = 0; x < world.width; x++) {
        const t = temperatureView.get(x, y);
        // Tint strength grows past ±15°C from 12°C baseline.
        const warmth = Math.max(0, Math.min(1, (t - 22) / 10));
        const chill = Math.max(0, Math.min(1, (6 - t) / 10));
        const cloud = cloudView.get(x, y);
        const precip = precipView.get(x, y);
        if (warmth > 0) {
          g.fillStyle(TEMP_TINT_WARM, warmth * 0.35);
          g.fillRect(x * px, y * px, px, px);
        } else if (chill > 0) {
          g.fillStyle(TEMP_TINT_COOL, chill * 0.35);
          g.fillRect(x * px, y * px, px, px);
        }
        if (cloud > 0.3) {
          g.fillStyle(CLOUD_SHADOW_COLOUR, (cloud - 0.3) * 0.4);
          g.fillRect(x * px, y * px, px, px);
        }
        if (precip > 0.2) {
          g.fillStyle(RAIN_COLOUR, Math.min(0.8, precip));
          const dotSize = Math.max(1, px * 0.15);
          g.fillRect(
            x * px + px * 0.5 - dotSize / 2,
            y * px + px * 0.5 - dotSize / 2,
            dotSize,
            dotSize,
          );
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
    // Sample one arrow every N tiles so the grid does not get overwhelmed.
    const stride = 8;
    g.lineStyle(1, 0xffffff, 0.55);
    for (let y = Math.floor(stride / 2); y < world.height; y += stride) {
      for (let x = Math.floor(stride / 2); x < world.width; x += stride) {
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
        // Arrowhead.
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
    this.overlayText.setText(
      `Tick ${this.engine.tick} • Year ${this.engine.year} • Day ${this.engine.gameDay} • ${season}\n` +
        `T ${r.temperatureC.toFixed(1)}°C  Precip ${r.precipitation.toFixed(2)}  Wind ${r.windSpeed.toFixed(1)} m/s  Humidity ${r.humidity.toFixed(2)}  Cloud ${r.cloudCover.toFixed(2)}  Pressure ${r.pressureAnomalyHpa.toFixed(1)} hPa${activeText}`,
    );
  }
}
