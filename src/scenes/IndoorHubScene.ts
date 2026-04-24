// IndoorHubScene — a single universal interior representing collective
// indoor life. Any agent currently sheltering inside a house (anywhere in
// the valley) appears here, seated at an activity station determined by
// their most recent action and current needs.
//
// This is a *view* — the scene reads simulation state each frame and never
// mutates it. The outdoor GameScene keeps ticking the engine; this scene
// is toggled visible by the toolbar or Tab key. When hidden it still runs
// `update()` but the early-return in render keeps cost to near-zero.
//
// Layout: a wide 480×240-pixel interior baked once per season via
// `interiorCanvas`, then dynamic overlays painted each frame:
//   - seasonal window tint (already in the bake, but we pulse a daylight
//     curve on top)
//   - fireplace glow intensity based on community mean warmth
//   - tier board fill based on community tech tier
//   - agents seated at stations with walk-cycle swap
//   - speech bubbles with weather glyphs on `observation_shared` events
//
// Station assignment is sticky per-agent by hashing id→slot so villagers
// don't frame-jitter between stations.

import Phaser from 'phaser';

import type { ArchetypeId } from '@/data';
import type { Agent, SimulationEngine, Season } from '@/simulation';
import type { SelectionStore } from '@/ui';

import {
  INTERIOR_HEIGHT,
  INTERIOR_STATIONS,
  INTERIOR_WIDTH,
  interiorCanvas,
  villagerSpriteLarge,
  weatherGlyph,
  type InteriorStationKey,
} from './pixelArt';

type StationKey = InteriorStationKey;

interface ActivityLog {
  action: string;
  tick: number;
}

interface SpeechBubble {
  agentId: number;
  glyph: Phaser.GameObjects.Image;
  bubble: Phaser.GameObjects.Graphics;
  spawnedAt: number;
}

/** Screen scale — the interior canvas is baked at 1×; we display at 2× (or
 *  more if the viewport is very large) so pixel art reads well. */
const INTERIOR_DISPLAY_SCALE = 2;

/** Ticks a speech bubble remains visible. */
const SPEECH_BUBBLE_TICKS = 40;

export class IndoorHubScene extends Phaser.Scene {
  private engine!: SimulationEngine;
  private selection!: SelectionStore;

  private backgroundImage: Phaser.GameObjects.Image | null = null;
  private currentBakedSeason: Season | null = null;

  /** Dark vignette + window light band painted each frame. */
  private overlayGraphics!: Phaser.GameObjects.Graphics;
  /** Tier board tick lights — sit on top of baked board background. */
  private tierLightGraphics!: Phaser.GameObjects.Graphics;
  /** Fireplace glow disc painted each frame with a pulsing alpha. */
  private fireplaceGlow!: Phaser.GameObjects.Graphics;

  /** Agent sprites in hub coordinates. Keyed by agent.id. */
  private readonly agentSprites: Map<number, Phaser.GameObjects.Image> = new Map();
  /** Empty-seat ghost outlines when no agent occupies a slot. */
  private emptySeatGraphics!: Phaser.GameObjects.Graphics;
  /** Brass pip above apprentice agents. */
  private apprenticeGraphics!: Phaser.GameObjects.Graphics;

  private readonly lastAction: Map<number, ActivityLog> = new Map();
  private readonly bubbles: SpeechBubble[] = [];

  private frameCount = 0;
  private visible = false;

  /** Station labels (Cormorant italic via Phaser text). */
  private readonly labels: Map<string, Phaser.GameObjects.Text> = new Map();

  /** Caption line at top reading e.g. "Inside · six sheltering · four abroad". */
  private captionText!: Phaser.GameObjects.Text;

  constructor() {
    super('IndoorHub');
  }

  create(): void {
    const engine = this.game.registry.get('engine') as SimulationEngine | undefined;
    const selection = this.game.registry.get('selection') as SelectionStore | undefined;
    if (!engine || !selection) {
      throw new Error('IndoorHubScene requires engine + selection in the registry');
    }
    this.engine = engine;
    this.selection = selection;

    // Camera centred on the interior canvas.
    this.cameras.main.setBackgroundColor('#06070d');

    this.bakeBackground();
    this.overlayGraphics = this.add.graphics().setDepth(3);
    this.emptySeatGraphics = this.add.graphics().setDepth(4);
    this.tierLightGraphics = this.add.graphics().setDepth(5);
    this.fireplaceGlow = this.add.graphics().setDepth(6);
    this.apprenticeGraphics = this.add.graphics().setDepth(9);

    this.mountStationLabels();
    this.mountCaption();

    // Hub starts hidden — outdoor scene is the default view.
    this.setViewVisible(false);

    // Track agent action history — we use this to place agents at the
    // right station. `activityNote` covers winter studying but most actions
    // need the event stream.
    this.engine.events.on('agent_action', (ev) => {
      this.lastAction.set(ev.agentId, { action: ev.action, tick: ev.tick });
    });

    // Observation sharing — pop a speech bubble with a weather glyph.
    this.engine.events.on('observation_shared', (ev) => {
      this.spawnSpeechBubble(ev.fromAgentId, ev.temperatureC, ev.precipitation);
    });

    // Rebake interior on season change so windows retint.
    this.engine.events.on('season_change', (ev) => {
      if (ev.to !== this.currentBakedSeason) this.bakeBackground();
    });

    // Click-select: route to the shared SelectionStore so the inspector works
    // identically regardless of which view is active.
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.visible) return;
      const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      let best: { id: number; d2: number } | null = null;
      for (const [id, sprite] of this.agentSprites) {
        const dx = sprite.x - world.x;
        const dy = sprite.y - world.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 28 * 28 && (!best || d2 < best.d2)) best = { id, d2 };
      }
      this.selection.select(best ? best.id : null);
    });

    this.scale.on('resize', () => this.positionCamera());
    this.positionCamera();
  }

  /**
   * Toggle hub visibility. Called from main.ts via a shared state object.
   * When hidden the scene's render is short-circuited via visibility flags
   * rather than stopping/restarting, which keeps engine subscriptions live.
   */
  setViewVisible(visible: boolean): void {
    this.visible = visible;
    this.cameras.main.setVisible(visible);
  }

  update(_time: number, _deltaMs: number): void {
    // Engine ticks live in GameScene. The hub only renders — and only
    // when visible, to keep hidden-frame cost nil.
    if (!this.visible) return;
    this.frameCount++;
    this.repaintOverlay();
    this.placeAgents();
    this.refreshBubbles();
    this.refreshCaption();
  }

  // --------------------------------------------------------------------
  // Bakes

  private bakeBackground(): void {
    const season = this.engine.season;
    this.currentBakedSeason = season;
    const key = `interior-${season}`;
    if (!this.textures.exists(key)) {
      const canvas = interiorCanvas(season);
      this.textures.addCanvas(key, canvas);
    }
    if (this.backgroundImage) this.backgroundImage.destroy();
    this.backgroundImage = this.add
      .image(0, 0, key)
      .setOrigin(0, 0)
      .setScale(INTERIOR_DISPLAY_SCALE)
      .setDepth(0);
  }

  // --------------------------------------------------------------------
  // Labels + caption

  private mountStationLabels(): void {
    const scale = INTERIOR_DISPLAY_SCALE;
    for (const [key, spec] of Object.entries(INTERIOR_STATIONS)) {
      const text = this.add.text(spec.labelX * scale, spec.labelY * scale, spec.label, {
        fontFamily: '"Cormorant Garamond", Georgia, serif',
        fontSize: '22px',
        fontStyle: 'italic',
        color: '#d4a256',
      });
      text.setOrigin(0.5, 0.5);
      text.setDepth(7);
      text.setAlpha(0.85);
      this.labels.set(key, text);
    }
  }

  private mountCaption(): void {
    this.captionText = this.add.text(INTERIOR_WIDTH * INTERIOR_DISPLAY_SCALE / 2, 8, '', {
      fontFamily: '"Cormorant Garamond", Georgia, serif',
      fontSize: '18px',
      fontStyle: 'italic',
      color: '#e8ddc7',
    });
    this.captionText.setOrigin(0.5, 0);
    this.captionText.setDepth(9);
    this.captionText.setAlpha(0.78);
  }

  // --------------------------------------------------------------------
  // Camera positioning — keep the interior centred in the viewport.

  private positionCamera(): void {
    const vw = this.scale.width || window.innerWidth;
    const vh = this.scale.height || window.innerHeight;
    const contentW = INTERIOR_WIDTH * INTERIOR_DISPLAY_SCALE;
    const contentH = INTERIOR_HEIGHT * INTERIOR_DISPLAY_SCALE + 44; // + caption space
    // Fit-to-screen but never shrink below 1×.
    const scale = Math.max(1, Math.min(vw / contentW, vh / contentH));
    this.cameras.main.setZoom(scale);
    this.cameras.main.centerOn(contentW / 2, contentH / 2);
  }

  // --------------------------------------------------------------------
  // Per-frame painting

  private repaintOverlay(): void {
    const g = this.overlayGraphics;
    g.clear();
    const scale = INTERIOR_DISPLAY_SCALE;

    // Vignette at the edges — heavier in winter for the cozy-indoors feel.
    const season = this.engine.season;
    const vignetteAlpha = season === 'winter' ? 0.5 : season === 'autumn' ? 0.38 : 0.28;
    const w = INTERIOR_WIDTH * scale;
    const h = INTERIOR_HEIGHT * scale;
    g.fillStyle(0x06070d, vignetteAlpha);
    const vw = 60 * scale;
    g.fillRect(0, 0, vw, h);
    g.fillRect(w - vw, 0, vw, h);
    g.fillStyle(0x06070d, vignetteAlpha * 0.8);
    g.fillRect(0, 0, w, 20 * scale);
    g.fillRect(0, h - 16 * scale, w, 16 * scale);

    // Tier board lights.
    this.paintTierLights();

    // Fireplace glow — pulse slowly; intensity tied to community mean warmth.
    this.paintFireplaceGlow();
  }

  private paintTierLights(): void {
    const g = this.tierLightGraphics;
    g.clear();
    const scale = INTERIOR_DISPLAY_SCALE;
    const tier = this.dominantTier();
    const x = 30 * scale;
    const y = 92 * scale;
    for (let i = 0; i < 6; i++) {
      const cx = x + (10 + i * 13) * scale;
      const cy = y + 18 * scale;
      const lit = i < tier;
      // Centre 4×4 fill
      const fill = lit ? 0xf0c266 : 0x1a120a;
      g.fillStyle(fill, 1);
      g.fillRect(cx - 2 * scale, cy - 2 * scale, 4 * scale, 4 * scale);
      if (lit) {
        // Warm halo
        g.fillStyle(0xf0c266, 0.25);
        g.fillCircle(cx, cy, 6 * scale);
      }
    }
  }

  private paintFireplaceGlow(): void {
    const g = this.fireplaceGlow;
    g.clear();
    const scale = INTERIOR_DISPLAY_SCALE;
    const warmth = this.communityMeanWarmth();
    const season = this.engine.season;
    const base = season === 'winter' ? 0.55 : season === 'autumn' ? 0.42 : 0.3;
    const pulse = 0.08 * Math.sin(this.frameCount * 0.11);
    const alpha = Math.max(0.15, Math.min(0.9, base * (0.6 + warmth * 0.7) + pulse));
    // Centre of firebox
    const fcx = (240 + 40) * scale;
    const fcy = (100 + 40) * scale;
    // Outer soft halo
    g.fillStyle(0xf08a4a, alpha * 0.35);
    g.fillCircle(fcx, fcy, 80 * scale);
    g.fillStyle(0xf0c266, alpha * 0.65);
    g.fillCircle(fcx, fcy, 46 * scale);
    g.fillStyle(0xffd96d, alpha);
    g.fillCircle(fcx, fcy, 20 * scale);
    // Floor glow puddle in front of the hearth
    g.fillStyle(0xe68a4a, alpha * 0.45);
    g.fillEllipse(fcx, (180 + 18) * scale, 160 * scale, 14 * scale);
  }

  // --------------------------------------------------------------------
  // Agent placement

  private placeAgents(): void {
    const scale = INTERIOR_DISPLAY_SCALE;
    const sheltering = this.shelteringAgents();

    // 1. Bucket agents into stations based on their recent activity.
    const buckets: Record<StationKey, Agent[]> = {
      research: [],
      table: [],
      fireplace: [],
      bench: [],
      notice: [],
    };
    for (const agent of sheltering) {
      buckets[this.stationFor(agent)].push(agent);
    }

    // 2. Assign each agent to a slot deterministically; overflow wanders.
    const seen = new Set<number>();
    for (const [stationKey, agents] of Object.entries(buckets) as [StationKey, Agent[]][]) {
      const spec = INTERIOR_STATIONS[stationKey];
      const slots = spec.slots;
      if (slots.length === 0) continue;
      agents.sort((a, b) => a.id - b.id); // stable
      for (let i = 0; i < agents.length; i++) {
        const agent = agents[i]!;
        const slot = slots[i % slots.length]!;
        // Crowd overflow: fan out behind the seat
        const overflow = Math.floor(i / slots.length);
        const ox = overflow * 6;
        this.placeAgentAt(agent, slot.x * scale + ox * scale, slot.y * scale, slot.facing);
        seen.add(agent.id);
      }
    }

    // 3. Destroy sprites for agents no longer sheltering (or dead).
    for (const [id, sprite] of this.agentSprites) {
      if (!seen.has(id)) {
        sprite.destroy();
        this.agentSprites.delete(id);
      }
    }

    // 4. Paint ghost outlines for empty seats so the player can feel who's absent.
    this.paintEmptySeats(buckets);

    // 5. Paint apprentice pips for learning agents still in warmup.
    this.paintApprenticeMarks();
  }

  private paintApprenticeMarks(): void {
    const g = this.apprenticeGraphics;
    g.clear();
    const scale = INTERIOR_DISPLAY_SCALE;
    const t = this.engine.tick;
    for (const agent of this.engine.livingAgents()) {
      if (!agent.isApprentice(t)) continue;
      const sprite = this.agentSprites.get(agent.id);
      if (!sprite) continue;
      const r = 2.2 * scale;
      const mx = sprite.x;
      const my = sprite.y - 32 * scale;
      g.fillStyle(0xd4a256, 0.95);
      g.fillCircle(mx, my, r);
      g.fillStyle(0x0a0d17, 1);
      g.fillCircle(mx, my, r * 0.45);
    }
  }

  private placeAgentAt(
    agent: Agent,
    x: number,
    y: number,
    facing: 'left' | 'right',
  ): void {
    let sprite = this.agentSprites.get(agent.id);
    if (!sprite) {
      sprite = this.createAgentSprite(agent);
      this.agentSprites.set(agent.id, sprite);
    }
    sprite.x = x;
    sprite.y = y;
    sprite.setFlipX(facing === 'left');
    // Slow walk-cycle bob so the interior feels alive, staggered by agent id.
    const frame = (Math.floor(this.frameCount / 24) + agent.id) & 1;
    const key = `villager-hub-${agent.archetype}-${frame}`;
    if (sprite.texture.key !== key && this.textures.exists(key)) {
      sprite.setTexture(key);
    }
    sprite.setAlpha(agent.id === this.selection.selectedAgentId ? 1 : 0.95);
    // Subtle highlight ring when selected.
    if (agent.id === this.selection.selectedAgentId) {
      sprite.setTint(0xffffff);
    } else {
      sprite.clearTint();
    }
  }

  private createAgentSprite(agent: Agent): Phaser.GameObjects.Image {
    const archetype = agent.archetype as ArchetypeId;
    for (const frame of [0, 1] as const) {
      const key = `villager-hub-${archetype}-${frame}`;
      if (this.textures.exists(key)) continue;
      const canvas = villagerSpriteLarge(archetype, frame);
      this.textures.addCanvas(key, canvas);
    }
    const sprite = this.add.image(0, 0, `villager-hub-${archetype}-0`);
    sprite.setOrigin(0.5, 1);
    sprite.setDepth(8);
    return sprite;
  }

  private paintEmptySeats(buckets: Record<StationKey, Agent[]>): void {
    const g = this.emptySeatGraphics;
    g.clear();
    const scale = INTERIOR_DISPLAY_SCALE;
    g.lineStyle(1 * scale, 0xd4a256, 0.3);
    for (const [stationKey, agents] of Object.entries(buckets) as [StationKey, Agent[]][]) {
      const spec = INTERIOR_STATIONS[stationKey];
      const slots = spec.slots;
      for (let i = agents.length; i < slots.length; i++) {
        const slot = slots[i]!;
        const x = slot.x * scale;
        const y = slot.y * scale;
        // Dashed outline of a vacant figure
        g.strokeRect(x - 8 * scale, y - 28 * scale, 16 * scale, 28 * scale);
      }
    }
  }

  // --------------------------------------------------------------------
  // Speech bubbles (observation_shared)

  private spawnSpeechBubble(agentId: number, tempC: number, precipitation: number): void {
    // Choose glyph from observation values.
    const glyphKind = precipitation > 0.4
      ? 'rain'
      : tempC >= 24
      ? 'sun'
      : tempC <= 4
      ? 'thermo'
      : 'cloud';
    const key = `glyph-${glyphKind}`;
    if (!this.textures.exists(key)) {
      this.textures.addCanvas(key, weatherGlyph(glyphKind));
    }
    const glyph = this.add.image(0, 0, key).setDepth(12).setScale(INTERIOR_DISPLAY_SCALE);
    glyph.setOrigin(0.5, 1);
    const bubble = this.add.graphics().setDepth(11);
    this.bubbles.push({ agentId, glyph, bubble, spawnedAt: this.frameCount });
  }

  private refreshBubbles(): void {
    const scale = INTERIOR_DISPLAY_SCALE;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i]!;
      const age = this.frameCount - b.spawnedAt;
      if (age > SPEECH_BUBBLE_TICKS) {
        b.glyph.destroy();
        b.bubble.destroy();
        this.bubbles.splice(i, 1);
        continue;
      }
      const sprite = this.agentSprites.get(b.agentId);
      if (!sprite) {
        b.glyph.destroy();
        b.bubble.destroy();
        this.bubbles.splice(i, 1);
        continue;
      }
      const alpha = Math.min(1, 1 - age / SPEECH_BUBBLE_TICKS);
      const rise = age * 0.4;
      const bx = sprite.x;
      const by = sprite.y - 40 * scale - rise;
      b.glyph.x = bx;
      b.glyph.y = by;
      b.glyph.setAlpha(alpha);
      // Bubble background
      b.bubble.clear();
      b.bubble.fillStyle(0x0a0d17, alpha * 0.88);
      b.bubble.lineStyle(1, 0xd4a256, alpha * 0.7);
      const bw = 22 * scale;
      const bh = 20 * scale;
      b.bubble.fillRect(bx - bw / 2, by - bh, bw, bh);
      b.bubble.strokeRect(bx - bw / 2, by - bh, bw, bh);
      // Tail
      b.bubble.fillStyle(0x0a0d17, alpha * 0.88);
      b.bubble.fillTriangle(
        bx - 3 * scale, by,
        bx + 3 * scale, by,
        bx, by + 4 * scale,
      );
    }
  }

  // --------------------------------------------------------------------
  // Station assignment heuristics

  private stationFor(agent: Agent): StationKey {
    const recent = this.lastAction.get(agent.id);
    const recentIsFresh = recent !== undefined && this.engine.tick - recent.tick < 8;
    if (recentIsFresh) {
      switch (recent.action) {
        case 'research': return 'research';
        case 'eat': return 'table';
        case 'rest': return 'fireplace';
        case 'share_observation': return 'notice';
      }
    }
    // Winter studying — engine sets this note when sheltering contributes research.
    if (agent.activityNote === 'studying by the fire') return 'research';
    // Fall back to need-driven inference.
    const n = agent.needs;
    if (n.food < 0.5 || n.water < 0.5) return 'table';
    if (n.warmth < 0.55) return 'fireplace';
    if (n.energy < 0.4) return 'fireplace';
    // Repair bench when relatively fine — agents tinker on a spare tool.
    return 'bench';
  }

  // --------------------------------------------------------------------
  // Caption line at the top

  private refreshCaption(): void {
    const living = this.engine.livingAgents();
    const indoor = this.shelteringAgents().length;
    const outdoor = living.length - indoor;
    const season = this.engine.season;
    const seasonWord = season.charAt(0).toUpperCase() + season.slice(1);
    const hearth = this.communityMeanWarmth();
    const hearthWord =
      hearth > 0.75 ? 'blazing' :
      hearth > 0.55 ? 'steady' :
      hearth > 0.35 ? 'low' : 'guttering';
    this.captionText.setText(
      `Inside the valley — ${seasonWord}, hearth ${hearthWord}  ·  ${indoor} sheltering  ·  ${outdoor} abroad`,
    );
  }

  // --------------------------------------------------------------------
  // State queries

  private shelteringAgents(): Agent[] {
    const out: Agent[] = [];
    for (const agent of this.engine.livingAgents()) {
      if (this.engine.buildings.shelterAt(agent.x, agent.y)) out.push(agent);
    }
    return out;
  }

  private communityMeanWarmth(): number {
    const living = this.engine.livingAgents();
    if (living.length === 0) return 0.5;
    let sum = 0;
    for (const a of living) sum += a.needs.warmth;
    return sum / living.length;
  }

  /** Highest tier across all communities — the board shows the valley's best. */
  private dominantTier(): number {
    let best = 0;
    for (const c of this.engine.communities.values()) {
      if (c.research.currentTier > best) best = c.research.currentTier;
    }
    return best;
  }
}
