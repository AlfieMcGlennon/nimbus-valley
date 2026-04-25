// IndoorHubScene — the valley's communal interior, shown top-down.
//
// A parallel Phaser scene that represents collective indoor life across every
// house. Any agent currently sheltering (anywhere in the village) appears
// here, walking smoothly between activity stations that match their recent
// intent or dominant need. The view reads simulation state only — it never
// mutates the engine.
//
// Rewrite (sweep2): the scene is now a top-down floor plan — walls, wooden
// planks, interactive furniture sprites — so it reads visually consistent
// with the outdoor map. Agents use the standard villager sprites. Stations
// are clickable: clicking the research desk opens the tech tree, the notice
// board shows recent observations, the food store shows stockpile levels,
// and the fireplace shows warmth status. Tier unlocks trigger a pausable
// celebration overlay.

import Phaser from 'phaser';

import type { ArchetypeId } from '@/data';
import type { Agent, SimulationEngine } from '@/simulation';
import { NODE_META, TIER_META, type TechNode } from '@/simulation';
import type { SelectionStore } from '@/ui';

import { instrumentSprite, villagerSprite, weatherGlyph } from './pixelArt';

// -------------------------------------------------------------------------
// Layout — top-down floor plan. After sweep3/5 the canvas is wider so the
// hub fills the map area on typical widescreen viewports and there's less
// dark letterboxing around the room.
// -------------------------------------------------------------------------

const HUB_WIDTH = 560;
const HUB_HEIGHT = 320;
const DISPLAY_SCALE = 2;

/**
 * Every station has:
 *   - a label (brass Cormorant italic text in the scene)
 *   - a bounding rectangle used for click detection
 *   - a centre point where the furniture is drawn
 *   - a set of floor-slots where agents stand/work
 */
interface StationSpec {
  key: StationKey;
  label: string;
  centre: { x: number; y: number };
  hitbox: { x: number; y: number; w: number; h: number };
  slots: { x: number; y: number }[];
}

type StationKey = 'research' | 'notice' | 'workbench' | 'hearth' | 'food' | 'bench';

const STATIONS: readonly StationSpec[] = [
  {
    key: 'research',
    label: 'Study',
    centre: { x: 110, y: 80 },
    hitbox: { x: 60, y: 50, w: 100, h: 68 },
    slots: [
      { x: 80,  y: 122 },
      { x: 110, y: 122 },
      { x: 140, y: 122 },
    ],
  },
  {
    key: 'notice',
    label: 'Chronicle',
    centre: { x: 280, y: 44 },
    hitbox: { x: 232, y: 28, w: 96, h: 34 },
    slots: [
      { x: 262, y: 74 },
      { x: 298, y: 74 },
    ],
  },
  {
    key: 'workbench',
    label: 'Workshop',
    centre: { x: 450, y: 80 },
    hitbox: { x: 400, y: 50, w: 100, h: 68 },
    slots: [
      { x: 420, y: 122 },
      { x: 450, y: 122 },
      { x: 480, y: 122 },
    ],
  },
  {
    key: 'hearth',
    label: 'Hearth',
    centre: { x: 280, y: 172 },
    hitbox: { x: 232, y: 138, w: 96, h: 72 },
    slots: [
      { x: 246, y: 218 },
      { x: 280, y: 222 },
      { x: 314, y: 218 },
    ],
  },
  {
    key: 'food',
    label: 'Stores',
    centre: { x: 110, y: 250 },
    hitbox: { x: 60, y: 220, w: 100, h: 64 },
    slots: [
      { x: 80,  y: 288 },
      { x: 110, y: 288 },
      { x: 140, y: 288 },
    ],
  },
  {
    key: 'bench',
    label: 'Bench',
    centre: { x: 450, y: 250 },
    hitbox: { x: 400, y: 220, w: 100, h: 64 },
    slots: [
      { x: 420, y: 288 },
      { x: 450, y: 288 },
      { x: 480, y: 288 },
    ],
  },
];

// -------------------------------------------------------------------------

interface AgentWalker {
  sprite: Phaser.GameObjects.Image;
  /** Current floor position in hub pixels (pre-scale). */
  x: number;
  y: number;
  /** Target slot coords. */
  tx: number;
  ty: number;
  facing: -1 | 1;
  frameCount: number;
}

/**
 * Real-world history blurbs shown in the celebration overlay's "Learn more"
 * disclosure. Concise — ~50 words each — so they read in a single beat
 * without slowing the player down. These are educational asides, not
 * lecture material.
 */
const HISTORY_FOR_NODE: Readonly<Record<string, string>> = {
  thermometer:
    'The mercury thermometer was perfected by Daniel Gabriel Fahrenheit in 1714. For the first time, temperature could be precisely measured and compared between places — the foundation of scientific meteorology.',
  precipwind:
    'Robert Hooke designed the first practical anemometer in 1664; rain gauges were standardised by Christopher Wren around the same era. Together they made wind and water quantifiable, not just felt.',
  barometer:
    'Evangelista Torricelli built the first barometer in 1643. Within a century, falling pressure was understood as a precursor to storms — the first instrument that could see the weather coming before it arrived.',
  station:
    'The Stevenson screen was invented in the 1860s by Thomas Stevenson — Robert Louis Stevenson\'s father. It shelters instruments from sun and rain so readings reflect the ambient air, not the box.',
  communication:
    'The 1850s telegraph let weather reports travel faster than the storms themselves. Robert FitzRoy used these networks to issue the first storm warnings to ships in 1861 — the birth of forecasting as public service.',
  circulation:
    'In the 1940s upper-air balloons revealed the jet stream and the great circulation of the atmosphere. The Rossby wave model explained why mid-latitude weather moves the way it does.',
  omniscience:
    'Modern numerical weather prediction couples thousands of stations, satellites, and radars into a single physics simulation. The valley\'s instrument network has reached the same coverage that produced the first reliable global forecasts.',
};

/** Which instrument sprites illustrate each node in the celebration. */
const ILLUSTRATION_FOR_NODE: Readonly<Record<string, readonly string[]>> = {
  thermometer: ['thermometer'],
  precipwind: ['rain_gauge', 'anemometer', 'wind_vane'],
  barometer: ['barometer'],
  station: ['stevenson_screen', 'hygrometer'],
  communication: ['signal_tower'],
  circulation: ['observatory', 'radar'],
  omniscience: ['observatory', 'barometer', 'thermometer'],
};

export class IndoorHubScene extends Phaser.Scene {
  private engine!: SimulationEngine;
  private selection!: SelectionStore;

  private backgroundImage: Phaser.GameObjects.Image | null = null;
  private interactiveLayer!: Phaser.GameObjects.Container;
  private agentLayer!: Phaser.GameObjects.Container;
  private overlayGraphics!: Phaser.GameObjects.Graphics;
  private hoverGraphics!: Phaser.GameObjects.Graphics;
  private hearthGlow!: Phaser.GameObjects.Graphics;
  /** Wall instruments — shown as tech nodes unlock. */
  private wallInstrumentLayer!: Phaser.GameObjects.Container;

  /** Per-agent walker state (position + target). */
  private readonly walkers: Map<number, AgentWalker> = new Map();
  /** Active target station per agent id. */
  private readonly stationOf: Map<number, StationKey> = new Map();
  /** Most recent action for heuristics. */
  private readonly lastAction: Map<number, { action: string; tick: number }> = new Map();
  /** Hovered station key for the tooltip frame. */
  private hoveredStation: StationKey | null = null;

  /** DOM overlay host for info panels + tier-unlock celebration. Attached to
   *  the shell's map host from main.ts via scene.registry. */
  private domOverlayRoot: HTMLElement | null = null;
  private activePanelCleanup: (() => void) | null = null;
  /** True when the tier-unlock celebration has paused the engine. */
  private pauseLatched = false;
  private pauseResumeSpeed: Parameters<SimulationEngine['setSpeed']>[0] = '1x';

  private visible = false;
  private frameCount = 0;

  constructor() {
    super('IndoorHub');
  }

  create(): void {
    const engine = this.game.registry.get('engine') as SimulationEngine | undefined;
    const selection = this.game.registry.get('selection') as SelectionStore | undefined;
    if (!engine || !selection) throw new Error('IndoorHubScene: engine/selection missing');
    this.engine = engine;
    this.selection = selection;

    // Blend letterboxing with the room's stone-wall colour so the hub
    // doesn't float in dark ink when the viewport aspect doesn't match.
    this.cameras.main.setBackgroundColor('#2c2a22');

    this.bakeBackground();
    this.hearthGlow = this.add.graphics().setDepth(2);
    this.overlayGraphics = this.add.graphics().setDepth(3);
    this.wallInstrumentLayer = this.add.container().setDepth(3.5);
    this.interactiveLayer = this.add.container().setDepth(4);
    this.hoverGraphics = this.add.graphics().setDepth(5);
    this.agentLayer = this.add.container().setDepth(6);
    this.rebuildWallInstruments();
    this.engine.events.on('tech_unlocked', () => this.rebuildWallInstruments());

    // Station hit zones. Wall-mounted wooden plaques (drawn directly into
    // the baked canvas) replace the Phaser floating text for most stations.
    // Hearth and Chronicle sit away from walls and keep a small brass
    // label via Phaser text so players can orient quickly.
    const FLOATING_LABEL_STATIONS = new Set(['hearth', 'notice']);
    for (const s of STATIONS) {
      const zone = this.add.zone(
        s.hitbox.x + s.hitbox.w / 2,
        s.hitbox.y + s.hitbox.h / 2,
        s.hitbox.w,
        s.hitbox.h,
      );
      zone.setInteractive();
      zone.on('pointerover', () => (this.hoveredStation = s.key));
      zone.on('pointerout', () => {
        if (this.hoveredStation === s.key) this.hoveredStation = null;
      });
      zone.on('pointerdown', () => this.openStationPanel(s.key));
      this.interactiveLayer.add(zone);
      if (FLOATING_LABEL_STATIONS.has(s.key)) {
        const label = this.add.text(s.centre.x, s.hitbox.y - 14, s.label, {
          fontFamily: '"Cormorant Garamond", Georgia, serif',
          fontStyle: 'italic',
          fontSize: '14px',
          color: '#d4a256',
        });
        label.setOrigin(0.5, 1);
        label.setAlpha(0.8);
        this.interactiveLayer.add(label);
      }
    }

    this.setViewVisible(false);

    // Keep per-agent recent-action map fresh so we can pick stations well.
    this.engine.events.on('agent_action', (ev) => {
      this.lastAction.set(ev.agentId, { action: ev.action, tick: ev.tick });
    });
    // v3.x — celebration overlay is now mounted globally in `main.ts` via
    // `mountTechCelebration` so it fires regardless of which scene the
    // player is in. The `openTierCelebration` method below is retained as
    // dead code for the moment in case a future hub-scoped variant wants
    // to reuse the helpers.
    void this.openTierCelebration;

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.visible) return;
      // Clicking an agent sprite selects them.
      const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      let best: { id: number; d2: number } | null = null;
      for (const [id, w] of this.walkers) {
        const dx = w.sprite.x - world.x;
        const dy = w.sprite.y - world.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 24 * 24 && (!best || d2 < best.d2)) best = { id, d2 };
      }
      if (best) this.selection.select(best.id);
    });

    this.scale.on('resize', () => this.positionCamera());
    this.positionCamera();
  }

  setViewVisible(visible: boolean): void {
    this.visible = visible;
    this.cameras.main.setVisible(visible);
    // If the player leaves the hub with a station panel open, close it.
    if (!visible) this.closeActivePanel();
  }

  update(_time: number, _deltaMs: number): void {
    if (!this.visible) return;
    this.frameCount++;
    this.paintHearthGlow();
    this.paintOverlay();
    this.assignStations();
    this.updateWalkers();
    this.paintHover();
  }

  // --------------------------------------------------------------------
  // Background bake — one top-down floor plan, static.

  private bakeBackground(): void {
    const key = `hub-bg-v2`;
    if (!this.textures.exists(key)) {
      const canvas = createHubCanvas();
      this.textures.addCanvas(key, canvas);
    }
    if (this.backgroundImage) this.backgroundImage.destroy();
    this.backgroundImage = this.add.image(0, 0, key).setOrigin(0, 0).setDepth(0);
  }

  // --------------------------------------------------------------------
  // Live overlays — hearth glow + vignette.

  private paintHearthGlow(): void {
    const g = this.hearthGlow;
    g.clear();
    const warmth = this.communityMeanWarmth();
    const season = this.engine.season;
    const base = season === 'winter' ? 0.55 : 0.35;
    const pulse = 0.1 * Math.sin(this.frameCount * 0.10);
    const alpha = Math.max(0.15, Math.min(0.85, base + warmth * 0.5 + pulse));
    // Hearth centre matches the STATIONS[hearth].centre and the bake above.
    const cx = 280;
    const cy = 172;
    g.fillStyle(0xf08a4a, alpha * 0.35);
    g.fillCircle(cx, cy, 64);
    g.fillStyle(0xf0c266, alpha * 0.55);
    g.fillCircle(cx, cy, 36);
    g.fillStyle(0xffd96d, alpha);
    g.fillCircle(cx, cy, 16);
    // Faint glow pool on the floor in front of the hearth.
    g.fillStyle(0xe68a4a, alpha * 0.3);
    g.fillEllipse(cx, cy + 38, 110, 12);
  }

  private paintOverlay(): void {
    const g = this.overlayGraphics;
    g.clear();
    // Soft corner vignette
    g.fillStyle(0x06070d, 0.3);
    g.fillRect(0, 0, 32, HUB_HEIGHT);
    g.fillRect(HUB_WIDTH - 32, 0, 32, HUB_HEIGHT);
    g.fillStyle(0x06070d, 0.18);
    g.fillRect(0, 0, HUB_WIDTH, 18);
    g.fillRect(0, HUB_HEIGHT - 18, HUB_WIDTH, 18);
  }

  private paintHover(): void {
    const g = this.hoverGraphics;
    g.clear();
    if (!this.hoveredStation) return;
    const s = STATIONS.find((x) => x.key === this.hoveredStation);
    if (!s) return;
    g.lineStyle(1, 0xf0c266, 0.9);
    g.strokeRect(s.hitbox.x, s.hitbox.y, s.hitbox.w, s.hitbox.h);
    g.fillStyle(0xf0c266, 0.08);
    g.fillRect(s.hitbox.x, s.hitbox.y, s.hitbox.w, s.hitbox.h);
  }

  // --------------------------------------------------------------------
  // Station assignment + agent walking.

  /** Decide which station each sheltering agent currently belongs at. */
  private assignStations(): void {
    const living = this.engine.livingAgents();
    const sheltering: Agent[] = [];
    for (const a of living) {
      if (this.engine.buildings.shelterAt(a.x, a.y)) sheltering.push(a);
    }
    // Reset counters.
    const stationFill = new Map<StationKey, number>();
    for (const s of STATIONS) stationFill.set(s.key, 0);

    const seen = new Set<number>();
    for (const agent of sheltering) {
      seen.add(agent.id);
      const key = this.pickStation(agent);
      this.stationOf.set(agent.id, key);
      // Choose a slot within the station — round-robin by arrival order.
      const station = STATIONS.find((s) => s.key === key)!;
      const fillSoFar = stationFill.get(key) ?? 0;
      const slot = station.slots[fillSoFar % station.slots.length]!;
      stationFill.set(key, fillSoFar + 1);
      let w = this.walkers.get(agent.id);
      if (!w) {
        const sprite = this.makeAgentSprite(agent);
        w = {
          sprite,
          x: slot.x, y: slot.y,
          tx: slot.x, ty: slot.y,
          facing: 1,
          frameCount: 0,
        };
        this.walkers.set(agent.id, w);
        this.agentLayer.add(sprite);
      }
      // Nudge the target slightly for overflow agents so they don't overlap.
      const overflow = Math.floor(fillSoFar / station.slots.length);
      w.tx = slot.x + overflow * 8;
      w.ty = slot.y + overflow * 6;
    }
    // Remove walkers for agents no longer sheltering.
    for (const [id, w] of this.walkers) {
      if (!seen.has(id)) {
        w.sprite.destroy();
        this.walkers.delete(id);
        this.stationOf.delete(id);
      }
    }
  }

  private pickStation(agent: Agent): StationKey {
    const recent = this.lastAction.get(agent.id);
    const fresh = recent && this.engine.tick - recent.tick < 10;
    if (fresh) {
      switch (recent.action) {
        case 'research': return 'research';
        case 'eat':
        case 'drink':
          return 'food';
        case 'rest': return 'hearth';
        case 'share_observation': return 'notice';
      }
    }
    if (agent.activityNote === 'studying by the fire') return 'research';
    const n = agent.needs;
    if (n.food < 0.5 || n.water < 0.5) return 'food';
    if (n.warmth < 0.6) return 'hearth';
    if (n.energy < 0.45) return 'bench';
    // Default: spread between workbench and hearth.
    return (agent.id & 1) === 0 ? 'workbench' : 'hearth';
  }

  /** Smooth-interpolate each walker toward its target slot. */
  private updateWalkers(): void {
    const selectedId = this.selection.selectedAgentId;
    for (const [id, w] of this.walkers) {
      const dx = w.tx - w.x;
      const dy = w.ty - w.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.5) {
        const step = Math.min(1.2, dist);
        w.x += (dx / dist) * step;
        w.y += (dy / dist) * step;
        w.facing = dx >= 0 ? 1 : -1;
        w.frameCount++;
      }
      w.sprite.x = w.x;
      // Once a walker has arrived at their station slot, apply a small
      // activity bob that varies by station kind. Reading = gentle head
      // nod (vertical sin). Hammering at the workshop = sharper 2-frame
      // bob. Warming hands at the hearth = slow sway. All amplitudes are
      // ≤ 1.5 px so the sprite still sits on the slot.
      const station = this.stationOf.get(id) ?? 'bench';
      const arrived = dist < 0.8;
      let bob = 0;
      if (arrived) {
        const t = this.frameCount * 0.16 + id;
        switch (station) {
          case 'research': bob = Math.sin(t * 0.7) * 0.6; break;
          case 'workbench': bob = Math.abs(Math.sin(t * 1.2)) * 1.2; break;
          case 'hearth':   bob = Math.sin(t * 0.4) * 0.8; break;
          case 'food':     bob = Math.sin(t * 0.9) * 0.7; break;
          case 'bench':    bob = Math.sin(t * 0.35) * 0.4; break;
          case 'notice':   bob = Math.sin(t * 0.6) * 0.5; break;
        }
      }
      w.sprite.y = w.y + bob;
      w.sprite.setFlipX(w.facing === -1);
      // Walk-cycle swap every 10 frames while moving; arrived agents
      // alternate frames on a slow 24-frame cadence so they look alive.
      const frame = dist > 0.5
        ? ((Math.floor(w.frameCount / 10) + id) & 1)
        : ((Math.floor(this.frameCount / 24) + id) & 1);
      const agent = this.engine.agents.get(id);
      if (agent) {
        const key = `villager-${agent.archetype}-${frame}`;
        if (this.textures.exists(key) && w.sprite.texture.key !== key) {
          w.sprite.setTexture(key);
        }
      }
      // Selection ring.
      w.sprite.setAlpha(id === selectedId ? 1 : 0.96);
    }
  }

  private makeAgentSprite(agent: Agent): Phaser.GameObjects.Image {
    const archetype = agent.archetype as ArchetypeId;
    for (const f of [0, 1] as const) {
      const k = `villager-${archetype}-${f}`;
      if (this.textures.exists(k)) continue;
      this.textures.addCanvas(k, villagerSprite(archetype, f));
    }
    const sprite = this.add.image(0, 0, `villager-${archetype}-0`);
    sprite.setOrigin(0.5, 0.9);
    sprite.setScale(1.6);
    return sprite;
  }

  // --------------------------------------------------------------------
  // Camera + screen placement.

  private positionCamera(): void {
    const vw = this.scale.width || window.innerWidth;
    const vh = this.scale.height || window.innerHeight;
    const contentW = HUB_WIDTH * DISPLAY_SCALE;
    const contentH = HUB_HEIGHT * DISPLAY_SCALE;
    // Cover-fit instead of contain-fit: scale so the hub canvas fills the
    // viewport in BOTH dimensions, even at the cost of a small overscan
    // along whichever axis is "longer". This eliminates the dark
    // letterboxing the player flagged in sweep4 — the camera background
    // colour now barely shows.
    const scale = Math.max(vw / contentW, vh / contentH, 1);
    this.cameras.main.setZoom(scale);
    this.cameras.main.centerOn(HUB_WIDTH / 2, HUB_HEIGHT / 2);
  }

  /**
   * Rebuild the strip of wall-mounted instrument icons along the top of the
   * hub. Each unlocked tech node contributes one or more instrument sprites,
   * arranged in unlock order. The icons are cheaper than full instrument
   * sprites on the map — they're the community's study collection.
   */
  private rebuildWallInstruments(): void {
    this.wallInstrumentLayer.removeAll(true);
    // Walk every community's unlocked nodes (union). Each node maps to one
    // or two indicator instrument kinds.
    const ICON_FOR_NODE: Record<string, readonly ('thermometer' | 'rain_gauge' | 'anemometer' | 'wind_vane' | 'barometer' | 'hygrometer' | 'stevenson_screen' | 'signal_tower' | 'observatory' | 'radar')[]> = {
      innate: [],
      thermometer: ['thermometer'],
      precipwind: ['rain_gauge', 'anemometer'],
      barometer: ['barometer'],
      station: ['stevenson_screen', 'hygrometer'],
      communication: ['signal_tower'],
      circulation: ['observatory'],
      omniscience: ['radar'],
    };
    const unlockedNodes = new Set<string>();
    for (const c of this.engine.communities.values()) {
      for (const node of c.research.unlocked) unlockedNodes.add(node);
    }
    const ORDER: string[] = [
      'thermometer', 'precipwind', 'barometer', 'station',
      'communication', 'circulation', 'omniscience',
    ];
    const picks: string[] = [];
    for (const node of ORDER) {
      if (!unlockedNodes.has(node)) continue;
      for (const kind of ICON_FOR_NODE[node] ?? []) picks.push(kind);
    }
    if (picks.length === 0) return;
    // Arrange along the top wall, avoiding the centre where the Chronicle
    // board sits (columns ~232..328).
    const NORTH_Y = 18;
    const LEFT_START = 200;
    const LEFT_END = 226;     // last left-side icon before the chronicle board
    const RIGHT_START = 334;
    const RIGHT_END = 540;
    const leftSlots: number[] = [];
    for (let x = LEFT_START; x <= LEFT_END; x -= -14) leftSlots.push(x);
    const rightSlots: number[] = [];
    for (let x = RIGHT_START; x <= RIGHT_END; x += 14) rightSlots.push(x);
    type IconKind = Parameters<typeof instrumentSprite>[0];
    for (let i = 0; i < picks.length; i++) {
      const kind = picks[i]! as IconKind;
      const key = `instrument-hub-${kind}`;
      if (!this.textures.exists(key)) {
        this.textures.addCanvas(key, instrumentSprite(kind));
      }
      const slot = i < rightSlots.length ? rightSlots[i]! : leftSlots[i - rightSlots.length] ?? (LEFT_START - 16);
      const sprite = this.add.image(slot, NORTH_Y, key);
      sprite.setOrigin(0.5, 0.5);
      sprite.setScale(0.9);
      sprite.setAlpha(0.95);
      this.wallInstrumentLayer.add(sprite);
    }
  }

  // --------------------------------------------------------------------
  // DOM interaction — station info panels + tier celebration.

  private ensureDomHost(): HTMLElement {
    if (this.domOverlayRoot && document.body.contains(this.domOverlayRoot)) {
      return this.domOverlayRoot;
    }
    const shellMap = document.querySelector('.nv-shell-area-map') as HTMLElement | null;
    const host = shellMap ?? document.body;
    this.domOverlayRoot = host;
    return host;
  }

  private closeActivePanel(): void {
    if (this.activePanelCleanup) {
      this.activePanelCleanup();
      this.activePanelCleanup = null;
    }
  }

  private openStationPanel(key: StationKey): void {
    this.closeActivePanel();
    const host = this.ensureDomHost();
    const scrim = document.createElement('div');
    scrim.className = 'nv-hub-scrim';
    host.appendChild(scrim);

    const panel = document.createElement('div');
    panel.className = 'nv-hub-panel';
    scrim.appendChild(panel);

    const close = document.createElement('button');
    close.className = 'nv-hub-close';
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close');
    panel.appendChild(close);

    const title = document.createElement('h2');
    title.className = 'nv-hub-title';
    panel.appendChild(title);

    const body = document.createElement('div');
    body.className = 'nv-hub-body';
    panel.appendChild(body);

    switch (key) {
      case 'research': this.renderResearchContent(title, body); break;
      case 'notice':   this.renderNoticeContent(title, body);   break;
      case 'food':     this.renderStoresContent(title, body);   break;
      case 'hearth':   this.renderHearthContent(title, body);   break;
      case 'workbench':this.renderWorkbenchContent(title, body);break;
      case 'bench':    this.renderBenchContent(title, body);    break;
    }

    const dismiss = (): void => this.closeActivePanel();
    close.addEventListener('click', dismiss);
    scrim.addEventListener('click', (e) => {
      if (e.target === scrim) dismiss();
    });
    const keyHandler = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', keyHandler);

    this.activePanelCleanup = () => {
      window.removeEventListener('keydown', keyHandler);
      scrim.remove();
    };
  }

  // ----- Panel content renderers -----

  private renderResearchContent(title: HTMLElement, body: HTMLElement): void {
    title.textContent = 'The Study';
    let best = 0;
    let leadName = '';
    for (const c of this.engine.communities.values()) {
      if (c.research.currentTier > best) {
        best = c.research.currentTier;
        leadName = c.name;
      }
    }
    const meta = TIER_META[best as 0 | 1 | 2 | 3 | 4 | 5 | 6];
    const nextMeta = best < 6 ? TIER_META[(best + 1) as 0 | 1 | 2 | 3 | 4 | 5 | 6] : null;

    const current = document.createElement('div');
    current.className = 'nv-hub-lede';
    current.textContent = `Tier ${best} · ${meta.name}. ${meta.grants}`;
    body.appendChild(current);

    if (nextMeta) {
      const next = document.createElement('div');
      next.className = 'nv-hub-next';
      next.innerHTML = `<strong>Next:</strong> ${nextMeta.name} — ${nextMeta.grants}`;
      body.appendChild(next);
    }

    // Per-community progress bars + lifetime RP totals.
    for (const c of this.engine.communities.values()) {
      const row = document.createElement('div');
      row.className = 'nv-hub-row';
      const label = document.createElement('span');
      label.className = 'nv-hub-row-label';
      const lifetime = Math.floor(c.research.lifetimeResearchPoints).toLocaleString();
      label.textContent = `${c.name} — Tier ${c.research.currentTier} · ${lifetime} RP`;
      const bar = document.createElement('div');
      bar.className = 'nv-hub-row-bar';
      const fill = document.createElement('div');
      fill.className = 'nv-hub-row-bar-fill';
      // v3.x — read directly from the ResearchLog so we always reflect the
      // current goal's cost, not a duplicated tier-cost lookup.
      fill.style.width = `${(c.research.progressFraction * 100).toFixed(1)}%`;
      bar.appendChild(fill);
      row.appendChild(label);
      row.appendChild(bar);
      body.appendChild(row);
    }
    if (leadName === '') leadName = 'No community yet';
    const foot = document.createElement('div');
    foot.className = 'nv-hub-foot';
    foot.textContent = `Lead: ${leadName}`;
    body.appendChild(foot);
  }

  private renderNoticeContent(title: HTMLElement, body: HTMLElement): void {
    title.textContent = 'The Notice Board';
    const intro = document.createElement('div');
    intro.className = 'nv-hub-lede';
    intro.textContent = 'Recent moments pinned to the cork — the village\'s memory.';
    body.appendChild(intro);

    // sweep4/7: chronicle entries first (the village's narrative), then
    // shared observations (raw weather readings) below. Both are recent;
    // the chronicle entries put the readings in context.
    const chronicle = (this.game.registry.get('chronicle') as
      | { all: () => readonly { id: number; tick: number; day: number; text: string; severity: string; kind: string }[] }
      | undefined);
    if (chronicle) {
      const recent = [...chronicle.all()].slice(-6).reverse();
      if (recent.length > 0) {
        const heading = document.createElement('div');
        heading.className = 'nv-hub-section-label';
        heading.textContent = 'Recent chronicle';
        body.appendChild(heading);
        const ul = document.createElement('ul');
        ul.className = 'nv-hub-list nv-hub-chronicle-list';
        for (const e of recent) {
          const li = document.createElement('li');
          const day = document.createElement('span');
          day.className = 'nv-hub-chronicle-day';
          day.textContent = `d${e.day}`;
          const text = document.createElement('span');
          text.className = 'nv-hub-chronicle-text';
          text.textContent = e.text;
          li.appendChild(day);
          li.appendChild(text);
          ul.appendChild(li);
        }
        body.appendChild(ul);
      }
    }

    // Shared weather observations — the raw readings that ride alongside
    // the chronicle.
    const c = [...this.engine.communities.values()][0];
    const pool = c?.sharedObservations ?? [];
    const heading = document.createElement('div');
    heading.className = 'nv-hub-section-label';
    heading.textContent = 'Shared readings';
    body.appendChild(heading);
    if (pool.length === 0) {
      const none = document.createElement('div');
      none.className = 'nv-hub-muted';
      none.textContent = 'No observations have been shared yet.';
      body.appendChild(none);
      return;
    }
    const list = document.createElement('ul');
    list.className = 'nv-hub-list';
    for (let i = pool.length - 1; i >= Math.max(0, pool.length - 5); i--) {
      const o = pool[i]!;
      const agent = this.engine.agents.get(o.agentId);
      const li = document.createElement('li');
      li.textContent = `${agent?.name ?? 'Unknown'} — ${o.temperatureC.toFixed(1)}°C, precipitation ${o.precipitation.toFixed(2)}`;
      list.appendChild(li);
    }
    body.appendChild(list);
  }

  private renderStoresContent(title: HTMLElement, body: HTMLElement): void {
    title.textContent = 'The Stores';
    const intro = document.createElement('div');
    intro.className = 'nv-hub-lede';
    intro.textContent = 'Stockpiles carried by the village — food, water, wood, stone.';
    body.appendChild(intro);
    // Aggregate carrying across all living agents.
    let food = 0, water = 0, wood = 0, stone = 0;
    let count = 0;
    for (const a of this.engine.livingAgents()) {
      food += a.inventory.food;
      water += a.inventory.water;
      wood += a.inventory.wood;
      stone += a.inventory.stone;
      count++;
    }
    const rows: [string, number, string][] = [
      ['Food', food, '#ffb35c'],
      ['Water', water, '#79c0ff'],
      ['Wood', wood, '#d4a256'],
      ['Stone', stone, '#c8c8d0'],
    ];
    for (const [label, value, colour] of rows) {
      const row = document.createElement('div');
      row.className = 'nv-hub-row';
      const lbl = document.createElement('span');
      lbl.className = 'nv-hub-row-label';
      lbl.textContent = label;
      const bar = document.createElement('div');
      bar.className = 'nv-hub-row-bar';
      const fill = document.createElement('div');
      fill.className = 'nv-hub-row-bar-fill';
      fill.style.background = colour;
      // Normalised 0–1 against a notional full stockpile of 3 per agent.
      const max = count > 0 ? count * 3 : 1;
      fill.style.width = `${Math.min(100, (value / max) * 100).toFixed(1)}%`;
      bar.appendChild(fill);
      const num = document.createElement('span');
      num.className = 'nv-hub-row-value';
      num.textContent = value.toFixed(1);
      row.appendChild(lbl);
      row.appendChild(bar);
      row.appendChild(num);
      body.appendChild(row);
    }
  }

  private renderHearthContent(title: HTMLElement, body: HTMLElement): void {
    title.textContent = 'The Hearth';
    const warmth = this.communityMeanWarmth();
    const sheltering = this.engine.livingAgents()
      .filter((a) => this.engine.buildings.shelterAt(a.x, a.y)).length;
    const outside = this.engine.livingAgents().length - sheltering;
    const intro = document.createElement('div');
    intro.className = 'nv-hub-lede';
    intro.textContent = `Mean warmth: ${(warmth * 100).toFixed(0)}%. ${sheltering} sheltering, ${outside} abroad.`;
    body.appendChild(intro);
    const houses = this.engine.buildings.byKind('house').length;
    const note = document.createElement('div');
    note.className = 'nv-hub-muted';
    note.textContent = `${houses} house${houses === 1 ? '' : 's'} stand${houses === 1 ? 's' : ''} in the valley.`;
    body.appendChild(note);
  }

  private renderWorkbenchContent(title: HTMLElement, body: HTMLElement): void {
    title.textContent = 'The Workshop';
    const intro = document.createElement('div');
    intro.className = 'nv-hub-lede';
    intro.textContent = 'Tools kept in order; buildings patched between seasons.';
    body.appendChild(intro);
    const list = document.createElement('ul');
    list.className = 'nv-hub-list';
    for (const b of this.engine.buildings.allBuildings()) {
      const li = document.createElement('li');
      const pct = Math.round(b.condition * 100);
      li.textContent = `${b.kind} at (${b.x}, ${b.y}) — ${pct}% condition`;
      if (b.condition < 0.5) li.style.color = '#e68a4a';
      list.appendChild(li);
    }
    body.appendChild(list);
  }

  private renderBenchContent(title: HTMLElement, body: HTMLElement): void {
    title.textContent = 'The Bench';
    const intro = document.createElement('div');
    intro.className = 'nv-hub-lede';
    intro.textContent = 'A place to rest. Energy, for those who sit here.';
    body.appendChild(intro);
    const list = document.createElement('ul');
    list.className = 'nv-hub-list';
    for (const [id, key] of this.stationOf) {
      if (key !== 'bench') continue;
      const agent = this.engine.agents.get(id);
      if (!agent) continue;
      const li = document.createElement('li');
      li.textContent = `${agent.name} — energy ${(agent.needs.energy * 100).toFixed(0)}%`;
      list.appendChild(li);
    }
    if (list.children.length === 0) {
      const none = document.createElement('div');
      none.className = 'nv-hub-muted';
      none.textContent = 'The bench is empty for now.';
      body.appendChild(none);
      return;
    }
    body.appendChild(list);
  }

  // --------------------------------------------------------------------
  // Tier-unlock celebration — pauses the engine until dismissed.

  private openTierCelebration(tier: number, node?: string): void {
    // Prefer node-keyed meta so communication and circulation produce
    // distinct celebrations.
    const nodeMeta = node ? NODE_META[node as TechNode] : undefined;
    const meta = nodeMeta ?? TIER_META[tier as 0 | 1 | 2 | 3 | 4 | 5 | 6];
    if (!meta) return;
    // Pause the engine. Remember the previous speed so we can restore it.
    if (!this.pauseLatched) {
      this.pauseResumeSpeed = this.engine.getSpeed();
      this.engine.setSpeed('paused');
      this.pauseLatched = true;
    }
    this.closeActivePanel();
    const host = this.ensureDomHost();
    const scrim = document.createElement('div');
    scrim.className = 'nv-hub-scrim nv-hub-celebration';
    host.appendChild(scrim);

    const panel = document.createElement('div');
    panel.className = 'nv-hub-panel nv-hub-celebrate-panel';
    scrim.appendChild(panel);

    // Pixel-art instrument illustration. The instrument sprite is rendered
    // at large scale via image-rendering: pixelated.
    const illoNode = nodeMeta?.node ?? null;
    const illustration = this.makeCelebrationIllustration(illoNode);
    if (illustration) panel.appendChild(illustration);

    const eyebrow = document.createElement('div');
    eyebrow.className = 'nv-hub-eyebrow';
    eyebrow.textContent = `Year ${this.engine.year}, Day ${this.engine.gameDay}`;
    panel.appendChild(eyebrow);

    const title = document.createElement('h2');
    title.className = 'nv-hub-title nv-hub-celebrate-title';
    title.textContent = meta.name;
    panel.appendChild(title);

    const line = document.createElement('div');
    line.className = 'nv-hub-lede';
    line.style.fontStyle = 'italic';
    line.textContent = meta.chronicle;
    panel.appendChild(line);

    const sub = document.createElement('div');
    sub.className = 'nv-hub-muted';
    sub.textContent = meta.grants;
    panel.appendChild(sub);

    // Skill estimate — composite before / projected after.
    const composite = this.currentMeanComposite();
    const projection = this.projectedComposite(composite, illoNode);
    if (composite > 0 || projection > 0) {
      const skillRow = document.createElement('div');
      skillRow.className = 'nv-hub-skill-row';
      skillRow.innerHTML =
        `<span class="nv-hub-skill-label">Forecast skill</span>` +
        `<span class="nv-hub-skill-from">${Math.round(composite * 100)}%</span>` +
        `<span class="nv-hub-skill-arrow">→</span>` +
        `<span class="nv-hub-skill-to">~${Math.round(projection * 100)}% with this instrument</span>`;
      panel.appendChild(skillRow);
    }

    // Expandable real-world history.
    const history = HISTORY_FOR_NODE[illoNode ?? ''];
    if (history) {
      const details = document.createElement('details');
      details.className = 'nv-hub-history';
      const summary = document.createElement('summary');
      summary.textContent = 'Learn more — a note from the historians';
      details.appendChild(summary);
      const body = document.createElement('div');
      body.className = 'nv-hub-history-body';
      body.textContent = history;
      details.appendChild(body);
      panel.appendChild(details);
    }

    const resume = document.createElement('button');
    resume.className = 'nv-hub-resume';
    resume.type = 'button';
    resume.textContent = 'Resume the Valley';
    panel.appendChild(resume);

    const cleanup = (): void => {
      scrim.remove();
      if (this.pauseLatched) {
        this.engine.setSpeed(this.pauseResumeSpeed);
        this.pauseLatched = false;
      }
      window.removeEventListener('keydown', keyHandler);
      if (this.activePanelCleanup === cleanup) this.activePanelCleanup = null;
    };
    resume.addEventListener('click', cleanup);
    const keyHandler = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') cleanup();
    };
    window.addEventListener('keydown', keyHandler);
    this.activePanelCleanup = cleanup;
  }

  /** Build the pixel-art illustration for a celebration. Each instrument
   *  node maps to one or two instrument sprites scaled up large. */
  private makeCelebrationIllustration(node: string | null): HTMLElement | null {
    const kinds = ILLUSTRATION_FOR_NODE[node ?? ''];
    if (!kinds || kinds.length === 0) return null;
    const wrap = document.createElement('div');
    wrap.className = 'nv-hub-illustration';
    for (const kind of kinds) {
      const canvas = instrumentSprite(kind as Parameters<typeof instrumentSprite>[0]);
      const img = document.createElement('img');
      img.src = canvas.toDataURL();
      img.className = 'nv-hub-illustration-img';
      img.alt = kind;
      wrap.appendChild(img);
    }
    return wrap;
  }

  /** Mean composite skill across living agents — for the "before" number. */
  private currentMeanComposite(): number {
    let sum = 0;
    let n = 0;
    for (const agent of this.engine.livingAgents()) {
      const s = this.engine.predictions.agentSkill(agent.id);
      if (s.samples >= 5) { sum += s.composite; n++; }
    }
    return n > 0 ? sum / n : 0;
  }

  /** Coarse projection — how much the new instrument typically adds to
   *  composite skill, calibrated against the per-variable accuracy weights
   *  in PredictionTracker. Returns a clamped target in [composite+0.02, 0.95]. */
  private projectedComposite(current: number, node: string | null): number {
    const bumps: Record<string, number> = {
      thermometer: 0.10,
      precipwind: 0.06,
      barometer: 0.10,
      station: 0.05,
      communication: 0.05,
      circulation: 0.06,
      omniscience: 0.08,
    };
    const bump = (node && bumps[node]) || 0.04;
    return Math.max(current + bump * 0.5, Math.min(0.95, current + bump));
  }

  // --------------------------------------------------------------------
  // Engine helpers.

  private communityMeanWarmth(): number {
    const living = this.engine.livingAgents();
    if (living.length === 0) return 0.5;
    let sum = 0;
    for (const a of living) sum += a.needs.warmth;
    return sum / living.length;
  }

}

// -------------------------------------------------------------------------
// Procedural top-down hub background — one-shot canvas bake.
// -------------------------------------------------------------------------

function createHubCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = HUB_WIDTH;
  c.height = HUB_HEIGHT;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Wooden plank floor — horizontal bands with subtle variation.
  for (let y = 0; y < HUB_HEIGHT; y += 10) {
    const shade = (Math.floor(y / 10) & 1) === 0 ? '#6a4a2a' : '#7a5535';
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, HUB_WIDTH, 10);
    ctx.fillStyle = '#4a3018';
    ctx.fillRect(0, y, HUB_WIDTH, 1);
    for (let k = (y * 13) % 80; k < HUB_WIDTH; k += 80) {
      ctx.fillRect(k, y + 4, 2, 1);
    }
  }

  // Stone-block border walls — 16px thick.
  const WALL = 16;
  const paintWallBand = (x: number, y: number, w: number, h: number): void => {
    const blockW = 28;
    const blockH = 14;
    for (let by = 0; by < h; by += blockH) {
      const offset = (Math.floor(by / blockH) & 1) === 0 ? 0 : blockW / 2;
      for (let bx = -offset; bx < w; bx += blockW) {
        const shadeN = (bx * 7 + by * 13) & 0x7;
        const base = shadeN < 3 ? '#5e5646' : shadeN < 5 ? '#54503f' : '#625a4a';
        ctx.fillStyle = base;
        ctx.fillRect(x + Math.max(0, bx), y + by, Math.min(blockW, w - bx), blockH);
        ctx.fillStyle = '#706650';
        ctx.fillRect(x + Math.max(0, bx), y + by, Math.min(blockW, w - bx), 1);
        ctx.fillStyle = '#3a332a';
        ctx.fillRect(x + Math.max(0, bx), y + by + blockH - 1, Math.min(blockW, w - bx), 1);
      }
    }
  };
  paintWallBand(0, 0, HUB_WIDTH, WALL);
  paintWallBand(0, HUB_HEIGHT - WALL, HUB_WIDTH, WALL);
  paintWallBand(0, 0, WALL, HUB_HEIGHT);
  paintWallBand(HUB_WIDTH - WALL, 0, WALL, HUB_HEIGHT);
  // Baseboard line where walls meet floor.
  ctx.fillStyle = '#3a2818';
  ctx.fillRect(WALL - 2, WALL, HUB_WIDTH - (WALL - 2) * 2, 2);
  ctx.fillRect(WALL - 2, HUB_HEIGHT - WALL - 2, HUB_WIDTH - (WALL - 2) * 2, 2);
  ctx.fillRect(WALL - 2, WALL, 2, HUB_HEIGHT - WALL * 2);
  ctx.fillRect(HUB_WIDTH - WALL, WALL, 2, HUB_HEIGHT - WALL * 2);

  // Furniture — drawn at each station's centre (matching STATIONS above).
  drawResearchDeskTopDown(ctx, 110, 80);
  drawNoticeBoard(ctx, 280, 44);
  drawWorkbenchTopDown(ctx, 450, 80);
  drawFireplaceTopDown(ctx, 280, 172);
  drawFoodStoresTopDown(ctx, 110, 250);
  drawRestBenchTopDown(ctx, 450, 250);

  // Pixel-art station signs hung on the walls (or floating above stations
  // when there's no adjacent wall). Small wooden plaques with the station
  // name burned in via a darker pixel pattern. These replace the plain
  // Phaser text labels that used to float above each station.
  drawStationSign(ctx, 110, 36, 'STUDY');
  drawStationSign(ctx, 450, 36, 'WORKSHOP');
  drawStationSign(ctx, 110, 300, 'STORES');
  drawStationSign(ctx, 450, 300, 'BENCH');
  // Hearth + chronicle get small brass labels since they sit away from walls.

  return c;
}

/**
 * Draw a tiny wooden plaque with pixel lettering. Coordinates refer to the
 * plaque's centre. Letters drawn as 3×5 pixel blocks (minimal glyph set —
 * each character just plots a recognisable shape, not a full typeface).
 */
function drawStationSign(ctx: CanvasRenderingContext2D, cx: number, cy: number, text: string): void {
  const glyphW = 4;
  const glyphGap = 1;
  const padding = 6;
  const width = text.length * (glyphW + glyphGap) - glyphGap + padding * 2;
  const height = 12;
  const x0 = cx - width / 2;
  const y0 = cy - height / 2;
  // Plaque background
  ctx.fillStyle = '#5a3f25';
  ctx.fillRect(x0, y0, width, height);
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(x0, y0, width, 2);
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(x0, y0 + height - 2, width, 2);
  // Brass corners
  ctx.fillStyle = '#d4a256';
  ctx.fillRect(x0 + 1, y0 + 1, 1, 1);
  ctx.fillRect(x0 + width - 2, y0 + 1, 1, 1);
  ctx.fillRect(x0 + 1, y0 + height - 2, 1, 1);
  ctx.fillRect(x0 + width - 2, y0 + height - 2, 1, 1);
  // Glyphs — highly stylised 3x5 per-character "bars" that read as lettering
  // without a full typeface. Burned look = brass-yellow on dark wood.
  ctx.fillStyle = '#f0c266';
  for (let i = 0; i < text.length; i++) {
    const gx = x0 + padding + i * (glyphW + glyphGap);
    const gy = y0 + 3;
    drawSignGlyph(ctx, gx, gy, text.charCodeAt(i));
  }
}

/** Minimal 3×5 pixel-art glyph renderer for station signs — just enough
 *  character silhouettes that words read at a glance. */
function drawSignGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, code: number): void {
  // Each glyph is encoded as 5 rows of 3 bits (MSB = leftmost pixel).
  const GLYPHS: Record<number, number[]> = {
    65: [0b010, 0b101, 0b111, 0b101, 0b101], // A
    66: [0b110, 0b101, 0b110, 0b101, 0b110], // B
    67: [0b011, 0b100, 0b100, 0b100, 0b011], // C
    68: [0b110, 0b101, 0b101, 0b101, 0b110], // D
    69: [0b111, 0b100, 0b110, 0b100, 0b111], // E
    70: [0b111, 0b100, 0b110, 0b100, 0b100], // F
    71: [0b011, 0b100, 0b101, 0b101, 0b011], // G
    72: [0b101, 0b101, 0b111, 0b101, 0b101], // H
    73: [0b111, 0b010, 0b010, 0b010, 0b111], // I
    74: [0b111, 0b001, 0b001, 0b101, 0b010], // J
    75: [0b101, 0b110, 0b100, 0b110, 0b101], // K
    76: [0b100, 0b100, 0b100, 0b100, 0b111], // L
    77: [0b101, 0b111, 0b111, 0b101, 0b101], // M
    78: [0b101, 0b111, 0b111, 0b111, 0b101], // N
    79: [0b010, 0b101, 0b101, 0b101, 0b010], // O
    80: [0b110, 0b101, 0b110, 0b100, 0b100], // P
    81: [0b010, 0b101, 0b101, 0b111, 0b011], // Q
    82: [0b110, 0b101, 0b110, 0b101, 0b101], // R
    83: [0b011, 0b100, 0b010, 0b001, 0b110], // S
    84: [0b111, 0b010, 0b010, 0b010, 0b010], // T
    85: [0b101, 0b101, 0b101, 0b101, 0b010], // U
    86: [0b101, 0b101, 0b101, 0b010, 0b010], // V
    87: [0b101, 0b101, 0b111, 0b111, 0b101], // W
    88: [0b101, 0b010, 0b010, 0b010, 0b101], // X
    89: [0b101, 0b101, 0b010, 0b010, 0b010], // Y
    90: [0b111, 0b001, 0b010, 0b100, 0b111], // Z
  };
  const rows = GLYPHS[code] ?? [0b111, 0b111, 0b111, 0b111, 0b111];
  for (let row = 0; row < 5; row++) {
    const bits = rows[row]!;
    if (bits & 0b100) ctx.fillRect(x, y + row, 1, 1);
    if (bits & 0b010) ctx.fillRect(x + 1, y + row, 1, 1);
    if (bits & 0b001) ctx.fillRect(x + 2, y + row, 1, 1);
  }
}

function drawResearchDeskTopDown(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  // Desk slab
  ctx.fillStyle = '#5a3f25';
  ctx.fillRect(cx - 30, cy - 12, 60, 24);
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(cx - 30, cy - 12, 60, 2);
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(cx - 30, cy + 10, 60, 2);
  // Stack of books (red)
  ctx.fillStyle = '#8a4028';
  ctx.fillRect(cx - 24, cy - 8, 12, 8);
  ctx.fillStyle = '#d4a256';
  ctx.fillRect(cx - 24, cy - 5, 12, 1);
  // Open ledger / papers
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(cx - 6, cy - 6, 18, 12);
  ctx.fillStyle = '#8a8072';
  for (let i = 0; i < 3; i++) ctx.fillRect(cx - 5, cy - 4 + i * 3, 16, 1);
  // Candle
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(cx + 18, cy - 4, 2, 8);
  ctx.fillStyle = '#f0c266';
  ctx.fillRect(cx + 18, cy - 6, 2, 2);
  // Ink pot
  ctx.fillStyle = '#2a1a10';
  ctx.fillRect(cx - 28, cy + 2, 4, 4);
}

function drawNoticeBoard(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  // Wall-mounted board, top-down view
  ctx.fillStyle = '#7a5a3a';
  ctx.fillRect(cx - 26, cy - 6, 52, 14);
  ctx.fillStyle = '#5a4228';
  ctx.fillRect(cx - 26, cy - 6, 52, 2);
  ctx.fillRect(cx - 26, cy + 6, 52, 2);
  // Pinned papers
  ctx.fillStyle = '#e8ddc7';
  ctx.fillRect(cx - 20, cy - 4, 10, 10);
  ctx.fillRect(cx - 4, cy - 3, 8, 10);
  ctx.fillRect(cx + 10, cy - 4, 10, 10);
  ctx.fillStyle = '#8a8072';
  for (let i = 0; i < 2; i++) {
    ctx.fillRect(cx - 19, cy - 2 + i * 3, 8, 1);
    ctx.fillRect(cx - 3, cy - 1 + i * 3, 6, 1);
    ctx.fillRect(cx + 11, cy - 2 + i * 3, 8, 1);
  }
  // Brass pins
  ctx.fillStyle = '#f0c266';
  ctx.fillRect(cx - 15, cy - 4, 1, 1);
  ctx.fillRect(cx, cy - 3, 1, 1);
  ctx.fillRect(cx + 15, cy - 4, 1, 1);
}

function drawWorkbenchTopDown(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  // Bench slab (darker wood)
  ctx.fillStyle = '#4a3525';
  ctx.fillRect(cx - 30, cy - 12, 60, 24);
  ctx.fillStyle = '#7a5a3a';
  ctx.fillRect(cx - 30, cy - 12, 60, 2);
  ctx.fillStyle = '#2a1a10';
  ctx.fillRect(cx - 30, cy + 10, 60, 2);
  // Vice (iron)
  ctx.fillStyle = '#5a5a6a';
  ctx.fillRect(cx + 20, cy - 4, 8, 8);
  ctx.fillStyle = '#7a7a8a';
  ctx.fillRect(cx + 22, cy - 3, 4, 2);
  // Hammer
  ctx.fillStyle = '#5a5a6a';
  ctx.fillRect(cx - 24, cy - 7, 10, 5);
  ctx.fillStyle = '#3a2818';
  ctx.fillRect(cx - 22, cy - 2, 2, 8);
  // Saw
  ctx.fillStyle = '#a8a8b0';
  ctx.fillRect(cx - 10, cy - 6, 20, 3);
  ctx.fillStyle = '#2a2a30';
  for (let i = 0; i < 10; i++) ctx.fillRect(cx - 10 + i * 2, cy - 3, 1, 1);
  ctx.fillStyle = '#5a3f25';
  ctx.fillRect(cx - 12, cy - 7, 2, 5);
  // Bits and nails
  ctx.fillStyle = '#c8c8d0';
  ctx.fillRect(cx + 4, cy + 2, 1, 3);
  ctx.fillRect(cx + 7, cy + 1, 1, 4);
}

function drawFireplaceTopDown(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  // Stone hearth ring — a raised outline in darker stone
  ctx.fillStyle = '#3a342a';
  ctx.fillRect(cx - 28, cy - 24, 56, 48);
  ctx.fillStyle = '#54493c';
  ctx.fillRect(cx - 26, cy - 22, 52, 44);
  // Inner firebox (dark)
  ctx.fillStyle = '#0a0a10';
  ctx.fillRect(cx - 18, cy - 14, 36, 28);
  // Logs (brown)
  ctx.fillStyle = '#3a2818';
  ctx.fillRect(cx - 14, cy + 4, 28, 6);
  ctx.fillStyle = '#5a4228';
  ctx.fillRect(cx - 12, cy + 4, 24, 1);
  ctx.fillRect(cx - 12, cy + 9, 24, 1);
  // Fire base (dynamic glow painted on top by scene)
  ctx.fillStyle = '#e68a4a';
  ctx.fillRect(cx - 12, cy - 6, 24, 12);
  ctx.fillStyle = '#f0c266';
  ctx.fillRect(cx - 8, cy - 4, 16, 6);
  // Mantel accent — brass ring
  ctx.fillStyle = '#d4a256';
  ctx.fillRect(cx - 28, cy - 24, 56, 1);
  ctx.fillRect(cx - 28, cy + 23, 56, 1);
}

function drawFoodStoresTopDown(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  // Three barrels in a row, top-down (circle tops)
  for (let i = 0; i < 3; i++) {
    const bx = cx - 24 + i * 16;
    ctx.fillStyle = '#8a5a3a';
    ctx.fillRect(bx, cy - 10, 12, 20);
    ctx.fillStyle = '#5a3a20';
    ctx.fillRect(bx, cy - 10, 12, 2);
    ctx.fillRect(bx, cy + 8, 12, 2);
    ctx.fillRect(bx, cy - 1, 12, 1);
    ctx.fillStyle = '#a87a4a';
    ctx.fillRect(bx + 1, cy - 7, 2, 14);
    // A circular lid dot for top-down feel
    ctx.fillStyle = '#5a3a20';
    ctx.fillRect(bx + 5, cy - 9, 2, 1);
  }
  // Sacks beside barrels
  ctx.fillStyle = '#c8a266';
  ctx.fillRect(cx + 16, cy - 4, 10, 10);
  ctx.fillStyle = '#8a6a3a';
  ctx.fillRect(cx + 16, cy - 4, 10, 2);
  ctx.fillRect(cx + 16, cy + 4, 10, 2);
}

function drawRestBenchTopDown(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  // Long wooden bench, top-down
  ctx.fillStyle = '#5a3f25';
  ctx.fillRect(cx - 30, cy - 6, 60, 12);
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(cx - 30, cy - 6, 60, 2);
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(cx - 30, cy + 4, 60, 2);
  // Legs (dark)
  ctx.fillStyle = '#3a2515';
  ctx.fillRect(cx - 28, cy + 6, 4, 4);
  ctx.fillRect(cx + 24, cy + 6, 4, 4);
  // Folded blanket at one end
  ctx.fillStyle = '#8aa77a';
  ctx.fillRect(cx - 28, cy - 4, 14, 8);
  ctx.fillStyle = '#6a8a5a';
  ctx.fillRect(cx - 28, cy - 4, 14, 2);
}

// Re-export weatherGlyph so other modules picking up our barrel still see it.
export { weatherGlyph };
