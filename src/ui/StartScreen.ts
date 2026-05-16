// StartScreen — landing page with three modes (Quick / Scenarios / Custom).
//
// Pixel-art valley scene (generated via scenes/pixelArt.ts) sits behind a
// semi-transparent panel. The selected "Start in" season on the Custom tab
// — or the scenario's season preset — decides which hero scene we paint,
// so the backdrop reflects the choice the player is about to make.

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  PERTURBATION_PROFILE_IDS,
  PERTURBATION_PROFILE_META,
  buildPerturbationProfile,
  type BrainType,
  type GameConfig,
  type PerturbationProfileId,
  type SettlementConfig,
  type WorldSizePreset,
} from '@/config';
import type { Season } from '@/simulation';
import {
  ARCHITECTURE_IDS,
  architecturePalette,
  architectureSigilSVG,
} from '@/data';

import { ensureStyles } from './styles';
import {
  TITLE_SCENE_H,
  TITLE_SCENE_W,
  TITLE_STRIP_SEASONS,
  TITLE_STRIP_W,
  titleCloudsCanvas,
  titleSceneStripCanvas,
} from '@/scenes/pixelArt';

export type StartScreenCallback = (config: GameConfig) => void;

interface StartOptions {
  initial?: GameConfig;
  initialBrainMix?: Partial<Record<BrainType, number>>;
}

export interface StartResult {
  config: GameConfig;
  brainMix: Partial<Record<BrainType, number>>;
  /**
   * Optional scenario id when the run was launched via the Scenarios tab.
   * Drives the on-screen "what to watch for" banner and the end-of-run
   * summary's narrative template. Undefined for Quick Play / Lab / Custom.
   */
  scenarioId?: string;
  /** Total in-game years for the scenario — used by Skip-to-end + summary. */
  totalYears?: number;
  /** When true, the session fast-forwards to the end and opens the summary. */
  skipToEnd?: boolean;
}

export type StartScreenResultCallback = (result: StartResult) => void;

const BRAIN_TYPES: { value: BrainType; label: string; hint: string }[] = [
  { value: 'rule_based', label: 'Rule-based', hint: 'hand-coded baseline' },
  { value: 'q_learning', label: 'Q-learning', hint: 'tabular RL' },
  { value: 'ppo', label: 'PPO', hint: 'actor-critic (MLP)' },
  { value: 'neural_net', label: 'Neural net', hint: 'weather forecaster' },
  { value: 'evolutionary', label: 'Evolutionary', hint: 'linear genome' },
];

const SIZE_OPTIONS: { value: WorldSizePreset; label: string; note: string }[] = [
  { value: 'small', label: 'Small', note: '64×64' },
  { value: 'medium', label: 'Medium', note: '128×128' },
  { value: 'large', label: 'Large', note: '256×256' },
];

const POP_OPTIONS = [6, 10, 16, 24];
const SEASON_LENGTH = [15, 30, 60];
const START_SEASONS: { v: 0 | 1 | 2 | 3; label: string; season: Season }[] = [
  { v: 0, label: 'Spring', season: 'spring' },
  { v: 1, label: 'Summer', season: 'summer' },
  { v: 2, label: 'Autumn', season: 'autumn' },
  { v: 3, label: 'Winter', season: 'winter' },
];

interface ScenarioPreset {
  id: string;
  name: string;
  description: string;
  /** Two or three short bullets describing what makes the scenario distinct. */
  highlights: readonly string[];
  /** One-line "what to watch for" — descriptive, not prescriptive. */
  whatToWatchFor: string;
  /** Total in-game years the scenario runs for (warmup + stress). */
  totalYears: number;
  build(): StartResult;
}

// Standard five-village setup used by every v2 scenario. One village per
// architecture, placed in a ring around the map centre. Population 12 per
// village (60 total) keeps the engine responsive while giving each
// architecture enough samples for survival differences to read clearly.
const FIVE_VILLAGE_LAYOUT: { id: string; brain: BrainType; x: number; y: number }[] = [
  { id: 'v-rule', brain: 'rule_based',   x: 0.25, y: 0.30 },
  { id: 'v-q',    brain: 'q_learning',   x: 0.75, y: 0.30 },
  { id: 'v-nn',   brain: 'neural_net',   x: 0.25, y: 0.70 },
  { id: 'v-ppo',  brain: 'ppo',          x: 0.75, y: 0.70 },
  { id: 'v-evo',  brain: 'evolutionary', x: 0.50, y: 0.50 },
];
const POP_PER_VILLAGE = 12;

/**
 * Build the standard v2 config for a scenario: 5-village layout, mentor
 * warmup, respawn on so evolutionary keeps headcount, perturbation profile
 * baked in, forecast market enabled.
 */
function buildV2ScenarioConfig(
  profileId: import('@/config').PerturbationProfileId,
  seed: number,
): { config: GameConfig; brainMix: Partial<Record<BrainType, number>> } {
  const settlements: SettlementConfig[] = FIVE_VILLAGE_LAYOUT.map((slot) => ({
    id: slot.id,
    name: `${slot.brain}-village`,
    location: { x: slot.x, y: slot.y },
    populationSize: POP_PER_VILLAGE,
    brainMix: { [slot.brain]: POP_PER_VILLAGE },
  }));
  const ticksPerYear =
    DEFAULT_GAME_CONFIG.time.ticksPerDay * DEFAULT_GAME_CONFIG.time.daysPerSeason * 4;
  // Perturbations kick in after a 2-year warmup so the brains have time to
  // develop something to be perturbed.
  const profile = buildPerturbationProfile(profileId, ticksPerYear * 2, ticksPerYear);
  const config: GameConfig = {
    ...DEFAULT_GAME_CONFIG,
    world: { ...WORLD_SIZE_PRESETS.medium, seed },
    population: {
      ...DEFAULT_GAME_CONFIG.population,
      startingPopulation: POP_PER_VILLAGE * FIVE_VILLAGE_LAYOUT.length,
      respawn: {
        enabled: true,
        delayTicks: 60,
        requiresFood: 0,
        maxPerCommunity: POP_PER_VILLAGE,
      },
    },
    brains: {
      ...DEFAULT_GAME_CONFIG.brains,
      training: { warmupDays: 60 },
      inheritance: 'full',
    },
    weather: {
      ...DEFAULT_GAME_CONFIG.weather,
      enableExtremeEvents: true,
      extremeEventRateScale: profile.extremeEventRateScale ?? 1,
      regimeShifts: profile.regimeShifts,
    },
    competition: {
      forecastMarket: { enabled: true, k: 100 },
    },
    settlements,
  };
  const brainMix: Partial<Record<BrainType, number>> = {};
  for (const slot of FIVE_VILLAGE_LAYOUT) {
    brainMix[slot.brain] = POP_PER_VILLAGE;
  }
  return { config, brainMix };
}

// Five v2 scenarios — each runs the same 5-village setup (one per
// architecture) under a different perturbation profile. They mirror the
// research-site essay's four-ways-to-break-a-system structure, plus the
// calm baseline as the control. The scenarios ARE the front door — Lab
// tab is the power-user entry, but the average viewer should land here.
export const SCENARIOS: ScenarioPreset[] = [
  {
    id: 'calm_baseline',
    name: 'Calm Baseline',
    description:
      'No shifts, no surprises. Five architectures, one steady sky. The control run — when nothing changes, what do they look like?',
    highlights: [
      'No regime shifts, baseline extreme rate',
      'Five villages, one per architecture',
      'The "no story without change" case',
    ],
    whatToWatchFor: 'Notice how indistinguishable they all are. This is what convergence looks like.',
    totalYears: 5,
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      return buildV2ScenarioConfig('calm_baseline', seed);
    },
  },
  {
    id: 'single_sharp',
    name: 'Single Sharp Shock',
    description:
      'After two years of calm, a sudden cold bias — −5°C overnight. One event. How does each architecture re-learn?',
    highlights: [
      'Step-change −5°C at year 3',
      'Tests acute response and recovery speed',
      'No additional extremes',
    ],
    whatToWatchFor: 'Watch which village adapts the fastest after the shock. The rule-based village will likely not adapt at all.',
    totalYears: 5,
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      return buildV2ScenarioConfig('single_sharp', seed);
    },
  },
  {
    id: 'chained_triple',
    name: 'Chained Triple',
    description:
      'Cold bias → drought → storm-surge, back to back, before any single adjustment fully settles. Compound stress.',
    highlights: [
      'Three shifts in 2.5 years (years 2.5 / 3.5 / 4.5)',
      'Tests whether architectures recover BETWEEN hits',
      'The compound-risk preview',
    ],
    whatToWatchFor: 'Watch how each village layers its adjustments. Some stack adaptations; some forget the previous shift.',
    totalYears: 5,
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      return buildV2ScenarioConfig('chained_triple', seed);
    },
  },
  {
    id: 'slow_drift',
    name: 'Slow Drift',
    description:
      'A gradual −8°C cooling unfolds over three years. No sharp event — only the climatology baseline moves.',
    highlights: [
      '−8°C ramped over years 2-5',
      'Tests whether architectures notice gradual change',
      'Where fixed seasonal priors actively get WRONGER',
    ],
    whatToWatchFor: 'Watch the rule-based village. Its fixed seasonal prior is now wrong, and it cannot update.',
    totalYears: 5,
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      return buildV2ScenarioConfig('slow_drift', seed);
    },
  },
  {
    id: 'storm_cascade',
    name: 'Storm Cascade',
    description:
      'Heavier winds, doubled extreme rate, sustained. Compound tail risk — multiple extremes per season.',
    highlights: [
      'Wind base lifted +4 m/s after year 2',
      'Extreme-event rate doubled',
      'Tests survival under sustained heavy stress',
    ],
    whatToWatchFor: 'Watch the survival bars. Under this much weather, the divergence is not in forecast skill but in who is still alive.',
    totalYears: 5,
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      return buildV2ScenarioConfig('storm_cascade', seed);
    },
  },
];

type Mode = 'quick' | 'scenarios' | 'custom' | 'lab';

export function mountStartScreen(
  root: HTMLElement,
  onStart: StartScreenResultCallback,
  options: StartOptions = {},
): () => void {
  ensureStyles();

  // Fixed-viewport background container — sits *outside* the scrolling
  // scrim so the player can scroll the panel without revealing black
  // beneath the scene. Two real <canvas> elements live inside it: one
  // is the parallax ground strip (4 seasons stitched, scrolls horizontally
  // through them); the second is a transparent cloud layer drifting in
  // the opposite direction.
  const bgRoot = document.createElement('div');
  bgRoot.className = 'nv-start-bg-root';

  const groundLayer = document.createElement('canvas');
  groundLayer.className = 'nv-start-ground';
  const groundCtx = groundLayer.getContext('2d')!;
  groundCtx.imageSmoothingEnabled = false;

  const cloudLayer = document.createElement('canvas');
  cloudLayer.className = 'nv-start-clouds';
  const cloudCtx = cloudLayer.getContext('2d')!;
  cloudCtx.imageSmoothingEnabled = false;

  bgRoot.appendChild(groundLayer);
  bgRoot.appendChild(cloudLayer);

  // Pre-render the wide season strip once. It's reused on every frame.
  const stripCanvas = titleSceneStripCanvas();

  const scrim = document.createElement('div');
  scrim.className = 'nv-start-scrim';

  const panel = document.createElement('div');
  panel.className = 'nv-start-panel';
  scrim.appendChild(panel);

  // Title header
  const eyebrow = document.createElement('div');
  eyebrow.className = 'nv-start-eyebrow';
  eyebrow.textContent = 'A weather-watching village simulation';
  panel.appendChild(eyebrow);
  const title = document.createElement('h1');
  title.className = 'nv-start-title';
  title.textContent = 'Nimbus Valley';
  panel.appendChild(title);
  const lede = document.createElement('p');
  lede.className = 'nv-start-lede';
  lede.textContent =
    'A village of agents wakes in a world of shifting weather. Choose how they begin — and which seasons they must learn to read.';
  panel.appendChild(lede);

  // Mode tabs
  const tabsEl = document.createElement('div');
  tabsEl.className = 'nv-start-tabs';
  panel.appendChild(tabsEl);
  const body = document.createElement('div');
  body.className = 'nv-start-body';
  panel.appendChild(body);

  // Parallax scroll machinery. The ground strip continuously scrolls
  // horizontally so seasons blend into each other as the camera passes
  // through. Clouds drift in the opposite direction at a slower rate.
  /** Ground scroll speed in source-pixels per ms. ~10 px/sec → ~2 min for
   *  one full 4-season cycle (TITLE_STRIP_W = 1280 px). */
  const GROUND_SPEED = 0.010;
  /** Cloud drift speed — slightly faster, opposite direction. */
  const CLOUD_SPEED = 0.014;
  /** True after a manual season pick on Custom tab — disables auto-pan. */
  let manualPause = false;
  /** Source-pixel offset of the ground (positive = scrolled right). */
  let groundOffset = 0;
  /** Cloud-drift offset — independent of ground; opposite sign on draw. */
  let cloudOffset = 0;
  let rafId: number | null = null;
  let stopped = false;
  let lastFrame = performance.now();
  let lastCloudPaintAt = 0;

  /** Compute the dominant on-screen season from the current ground offset.
   *  We sample the centre column of the viewport in source coords and pick
   *  the slot it lands in. Used to colour the cloud layer to match. */
  const dominantSeason = (): Season => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = vh / TITLE_SCENE_H;
    const centerSourceX = (groundOffset + (vw / scale) / 2) % TITLE_STRIP_W;
    const slot = Math.floor(centerSourceX / TITLE_SCENE_W);
    return TITLE_STRIP_SEASONS[
      ((slot % TITLE_STRIP_SEASONS.length) + TITLE_STRIP_SEASONS.length) %
        TITLE_STRIP_SEASONS.length
    ]!;
  };

  /** Resize both canvases to viewport size. Called on init + window resize. */
  const resize = (): void => {
    groundLayer.width = window.innerWidth;
    groundLayer.height = window.innerHeight;
    cloudLayer.width = window.innerWidth;
    cloudLayer.height = window.innerHeight;
    groundCtx.imageSmoothingEnabled = false;
    cloudCtx.imageSmoothingEnabled = false;
  };

  /** Draw the ground strip tiled to cover the viewport, scaled vertically. */
  const drawGround = (): void => {
    const vw = groundLayer.width;
    const vh = groundLayer.height;
    const scale = vh / TITLE_SCENE_H;
    const scaledW = TITLE_STRIP_W * scale;
    let x = -((groundOffset * scale) % scaledW);
    if (x > 0) x -= scaledW;
    groundCtx.clearRect(0, 0, vw, vh);
    while (x < vw) {
      groundCtx.drawImage(stripCanvas, 0, 0, TITLE_STRIP_W, TITLE_SCENE_H,
                          x, 0, scaledW, vh);
      x += scaledW;
    }
  };

  /** Draw the cloud layer at viewport size, season-coloured by the
   *  dominant on-screen ground slot. Cloud canvas is 320×180 native;
   *  we tile it horizontally so it covers the full viewport. */
  const drawCloudLayer = (): void => {
    const vw = cloudLayer.width;
    const vh = cloudLayer.height;
    const scale = vh / TITLE_SCENE_H;
    const scaledW = TITLE_SCENE_W * scale;
    cloudCtx.clearRect(0, 0, vw, vh);
    // The cloud canvas has internal-wrap clouds at its passed offsetX —
    // we render once with the current offset, then tile across viewport.
    const cloudFrame = titleCloudsCanvas(dominantSeason(), cloudOffset);
    let x = 0;
    while (x < vw) {
      cloudCtx.drawImage(cloudFrame, 0, 0, TITLE_SCENE_W, TITLE_SCENE_H,
                         x, 0, scaledW, vh);
      x += scaledW;
    }
  };

  /** Single rAF tick — advances offsets and repaints. Cloud layer
   *  refreshes at ~8 fps because re-rendering it requires building a new
   *  cloud canvas; ground draws every frame because it's just a blit. */
  const tick = (now: number): void => {
    if (stopped) return;
    const dt = Math.min(64, now - lastFrame); // cap at 64ms to dampen tab-resume jumps
    lastFrame = now;
    if (!manualPause) {
      groundOffset += dt * GROUND_SPEED;
      if (groundOffset >= TITLE_STRIP_W) groundOffset -= TITLE_STRIP_W;
      // Cloud sign opposite to ground so the two layers shear apart.
      cloudOffset -= dt * CLOUD_SPEED;
    }
    drawGround();
    if (now - lastCloudPaintAt > 120) {
      drawCloudLayer();
      lastCloudPaintAt = now;
    }
    rafId = window.requestAnimationFrame(tick);
  };

  const setMode = (m: Mode): void => {
    for (const child of Array.from(tabsEl.children)) {
      (child as HTMLElement).classList.toggle('active', (child as HTMLElement).dataset['mode'] === m);
    }
    body.innerHTML = '';
    if (m === 'quick') body.appendChild(renderQuick(onStart));
    else if (m === 'scenarios') body.appendChild(renderScenarios(onStart));
    else if (m === 'lab') body.appendChild(renderLab(onStart));
    else body.appendChild(renderCustom(onStart, options, (s) => {
      // Manual season pick pauses the auto-pan and warps the camera to
      // that season's slot centre so the user's preview matches.
      manualPause = true;
      const idx = Math.max(0, TITLE_STRIP_SEASONS.indexOf(s));
      groundOffset = idx * TITLE_SCENE_W + TITLE_SCENE_W * 0.5;
      drawGround();
      drawCloudLayer();
    }));
  };

  const onResize = (): void => {
    resize();
    drawGround();
    drawCloudLayer();
  };
  window.addEventListener('resize', onResize);

  // Scenarios is the front door — set as default below. Lab + Custom are
  // power-user entries; we keep them but they sit to the right.
  for (const m of ['scenarios', 'quick', 'lab', 'custom'] as const) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.dataset['mode'] = m;
    tab.textContent =
      m === 'quick' ? 'Quick Play'
      : m === 'scenarios' ? 'Scenarios'
      : m === 'lab' ? 'Advanced'
      : 'Custom';
    tab.addEventListener('click', () => setMode(m));
    tabsEl.appendChild(tab);
  }

  resize();
  drawGround();
  drawCloudLayer();
  rafId = window.requestAnimationFrame(tick);
  // Scenarios is now the default landing — it's the v2 front door.
  setMode('scenarios');

  root.appendChild(bgRoot);
  root.appendChild(scrim);
  return () => {
    stopped = true;
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    bgRoot.remove();
    scrim.remove();
  };
}

// ---------------------------------------------------------------------
// Quick play
// ---------------------------------------------------------------------

function renderQuick(onStart: StartScreenResultCallback): HTMLElement {
  const el = document.createElement('div');
  el.className = 'nv-start-quick';
  const pitch = document.createElement('div');
  pitch.className = 'nv-start-quick-pitch';
  pitch.textContent = 'Step into the valley. We\'ll roll a random map, population, and season for you.';
  el.appendChild(pitch);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nv-start-quick-btn';
  button.innerHTML = `
    <span class="nv-start-quick-btn-label">Begin</span>
    <span class="nv-start-quick-btn-sub">a new Nimbus Valley</span>
  `;
  button.addEventListener('click', () => {
    const presets: WorldSizePreset[] = ['small', 'medium'];
    const preset = presets[Math.floor(Math.random() * presets.length)]!;
    const pop = POP_OPTIONS[Math.floor(Math.random() * POP_OPTIONS.length)]!;
    const startSeason = Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3;
    const size = WORLD_SIZE_PRESETS[preset];
    // Quick Play is all about letting players see every brain type in a
    // single run. Distribute the population roughly evenly across all five
    // brain types (shuffled), with remainder going to whichever type the
    // shuffle lands on first.
    const brainList = BRAIN_TYPES.map((b) => b.value);
    const shuffled = [...brainList].sort(() => Math.random() - 0.5);
    const mix: Partial<Record<BrainType, number>> = {};
    for (let i = 0; i < pop; i++) {
      const kind = shuffled[i % shuffled.length]!;
      mix[kind] = (mix[kind] ?? 0) + 1;
    }
    const config: GameConfig = {
      ...DEFAULT_GAME_CONFIG,
      world: { width: size.width, height: size.height, seed: Math.floor(Math.random() * 0x7fff_ffff) },
      seasons: { ...DEFAULT_GAME_CONFIG.seasons, startSeasonIndex: startSeason },
      population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: pop },
      // Default brain = rule_based so any unfilled slots fall back sensibly,
      // and the mix itself is the true assignment.
      brains: { ...DEFAULT_GAME_CONFIG.brains, defaultBrainType: 'rule_based' },
    };
    onStart({ config, brainMix: mix });
  });
  el.appendChild(button);
  return el;
}

// ---------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------

function renderScenarios(onStart: StartScreenResultCallback): HTMLElement {
  const el = document.createElement('div');
  el.className = 'nv-start-scenarios';
  for (const s of SCENARIOS) {
    const card = document.createElement('div');
    card.className = 'nv-scenario-card';
    const name = document.createElement('div');
    name.className = 'nv-scenario-name';
    name.textContent = s.name;
    const desc = document.createElement('div');
    desc.className = 'nv-scenario-desc';
    desc.textContent = s.description;
    card.appendChild(name);
    card.appendChild(desc);
    if (s.highlights.length > 0) {
      const highlights = document.createElement('ul');
      highlights.className = 'nv-scenario-highlights';
      for (const h of s.highlights) {
        const li = document.createElement('li');
        li.textContent = h;
        highlights.appendChild(li);
      }
      card.appendChild(highlights);
    }
    // What-to-watch-for line — descriptive, not prescriptive. Sits between
    // the highlights and the launch buttons.
    if (s.whatToWatchFor) {
      const watch = document.createElement('div');
      watch.className = 'nv-scenario-watch';
      const lbl = document.createElement('span');
      lbl.className = 'nv-scenario-watch-label';
      lbl.textContent = 'Watch:';
      const txt = document.createElement('span');
      txt.className = 'nv-scenario-watch-text';
      txt.textContent = s.whatToWatchFor;
      watch.appendChild(lbl);
      watch.appendChild(txt);
      card.appendChild(watch);
    }
    // Two launch options: Play (live, watch unfold) + Skip to end
    // (fast-forward to summary). Skip-to-end signals via a query-param the
    // session reads to auto-fast-forward and show the summary overlay.
    const btnRow = document.createElement('div');
    btnRow.className = 'nv-scenario-btn-row';
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.textContent = 'Play';
    playBtn.className = 'nv-scenario-btn';
    playBtn.addEventListener('click', () => onStart({ ...s.build(), scenarioId: s.id, totalYears: s.totalYears }));
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.textContent = 'Skip to end';
    skipBtn.className = 'nv-scenario-btn nv-scenario-btn-skip';
    skipBtn.title = 'Fast-forward to the end of the run and see the summary.';
    skipBtn.addEventListener('click', () =>
      onStart({ ...s.build(), scenarioId: s.id, totalYears: s.totalYears, skipToEnd: true }),
    );
    btnRow.appendChild(playBtn);
    btnRow.appendChild(skipBtn);
    card.appendChild(btnRow);
    el.appendChild(card);
  }
  return el;
}

// ---------------------------------------------------------------------
// Lab — v2 experimental configurator.
//
// Pretrain → stress is the v2 framing. The viewer picks: which architectures
// to spawn (one village each), population per village, and a perturbation
// profile. The configurator builds a multi-settlement config with the
// chosen profile's regimeShifts. Mentor-driven pretraining + forecast
// market are on by default — they're the load-bearing v2 mechanics.
// ---------------------------------------------------------------------

function renderLab(onStart: StartScreenResultCallback): HTMLElement {
  const root = document.createElement('div');
  root.className = 'nv-lab';

  // Lab state — bag of pickers the viewer drives.
  const enabled = new Set<BrainType>(['rule_based', 'q_learning', 'neural_net', 'ppo', 'evolutionary']);
  let popPerVillage = 12;
  let profileId: PerturbationProfileId = 'chained_triple';
  let worldPreset: WorldSizePreset = 'medium';
  let seed = Math.floor(Math.random() * 0x7fff_ffff);

  // Intro
  const intro = document.createElement('div');
  intro.className = 'nv-lab-intro';
  intro.innerHTML =
    '<div class="nv-lab-eyebrow">Experimental lab</div>' +
    '<div class="nv-lab-lede">Pick which architectures to spawn, which stress to apply, and watch how each one breaks.</div>';
  root.appendChild(intro);

  // ── Architecture selector ──────────────────────────────────────────
  const archSection = document.createElement('section');
  archSection.className = 'nv-lab-section';
  const archHeader = document.createElement('h3');
  archHeader.className = 'nv-lab-section-header';
  archHeader.textContent = '1. Architectures';
  archSection.appendChild(archHeader);
  const archSub = document.createElement('p');
  archSub.className = 'nv-lab-section-sub';
  archSub.textContent = 'Each enabled architecture spawns its own village.';
  archSection.appendChild(archSub);
  const archGrid = document.createElement('div');
  archGrid.className = 'nv-lab-arch-grid';
  for (const id of ARCHITECTURE_IDS) {
    const palette = architecturePalette(id);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'nv-lab-arch-card';
    card.style.borderLeft = `3px solid ${palette.accent}`;
    card.dataset['arch'] = id;
    card.dataset['enabled'] = 'true';
    card.style.background = palette.tintBg;
    card.innerHTML =
      `<span class="nv-lab-arch-sigil">${architectureSigilSVG(id, 28)}</span>` +
      `<span class="nv-lab-arch-text">` +
        `<span class="nv-lab-arch-name">${palette.shortName}</span>` +
        `<span class="nv-lab-arch-tag">${palette.tagline}</span>` +
      `</span>`;
    card.addEventListener('click', () => {
      if (enabled.has(id)) enabled.delete(id);
      else enabled.add(id);
      card.dataset['enabled'] = enabled.has(id) ? 'true' : 'false';
    });
    archGrid.appendChild(card);
  }
  archSection.appendChild(archGrid);
  root.appendChild(archSection);

  // ── Population slider ──────────────────────────────────────────────
  const popSection = document.createElement('section');
  popSection.className = 'nv-lab-section';
  const popHeader = document.createElement('h3');
  popHeader.className = 'nv-lab-section-header';
  popHeader.textContent = '2. Population';
  popSection.appendChild(popHeader);
  const popRow = document.createElement('div');
  popRow.className = 'nv-lab-pop-row';
  const popLabel = document.createElement('span');
  popLabel.className = 'nv-lab-pop-label';
  const updatePopLabel = (): void => {
    popLabel.textContent = `${popPerVillage} per village`;
  };
  updatePopLabel();
  const popInput = document.createElement('input');
  popInput.type = 'range';
  popInput.min = '4';
  popInput.max = '24';
  popInput.step = '2';
  popInput.value = String(popPerVillage);
  popInput.className = 'nv-lab-pop-slider';
  popInput.addEventListener('input', () => {
    popPerVillage = parseInt(popInput.value, 10);
    updatePopLabel();
  });
  popRow.appendChild(popInput);
  popRow.appendChild(popLabel);
  popSection.appendChild(popRow);
  root.appendChild(popSection);

  // ── Perturbation profile selector ─────────────────────────────────
  const profileSection = document.createElement('section');
  profileSection.className = 'nv-lab-section';
  const profileHeader = document.createElement('h3');
  profileHeader.className = 'nv-lab-section-header';
  profileHeader.textContent = '3. Stress profile';
  profileSection.appendChild(profileHeader);
  const profileSub = document.createElement('p');
  profileSub.className = 'nv-lab-section-sub';
  profileSub.textContent = 'Each profile stresses the village along a different axis.';
  profileSection.appendChild(profileSub);
  const profileGrid = document.createElement('div');
  profileGrid.className = 'nv-lab-profile-grid';
  for (const id of PERTURBATION_PROFILE_IDS) {
    const meta = PERTURBATION_PROFILE_META[id];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'nv-lab-profile-card';
    card.dataset['profile'] = id;
    if (id === profileId) card.classList.add('active');
    const intensityDots = '●'.repeat(meta.intensity) + '○'.repeat(5 - meta.intensity);
    card.innerHTML =
      `<div class="nv-lab-profile-head">` +
        `<span class="nv-lab-profile-name">${meta.name}</span>` +
        `<span class="nv-lab-profile-intensity" title="Intensity ${meta.intensity}/5">${intensityDots}</span>` +
      `</div>` +
      `<div class="nv-lab-profile-blurb">${meta.blurb}</div>` +
      `<ul class="nv-lab-profile-highlights">${meta.highlights.map((h) => `<li>${h}</li>`).join('')}</ul>`;
    card.addEventListener('click', () => {
      profileId = id;
      for (const ch of Array.from(profileGrid.children)) {
        ch.classList.toggle('active', (ch as HTMLElement).dataset['profile'] === id);
      }
    });
    profileGrid.appendChild(card);
  }
  profileSection.appendChild(profileGrid);
  root.appendChild(profileSection);

  // ── Run button ─────────────────────────────────────────────────────
  const runRow = document.createElement('div');
  runRow.className = 'nv-lab-run-row';

  const seedNote = document.createElement('span');
  seedNote.className = 'nv-lab-seed-note';
  const updateSeedNote = (): void => {
    seedNote.textContent = `seed ${seed}`;
  };
  updateSeedNote();
  const reseedBtn = document.createElement('button');
  reseedBtn.type = 'button';
  reseedBtn.className = 'nv-lab-reseed-btn';
  reseedBtn.textContent = '↻ new seed';
  reseedBtn.addEventListener('click', () => {
    seed = Math.floor(Math.random() * 0x7fff_ffff);
    updateSeedNote();
  });
  runRow.appendChild(seedNote);
  runRow.appendChild(reseedBtn);

  const runBtn = document.createElement('button');
  runBtn.type = 'button';
  runBtn.className = 'nv-lab-run-btn';
  runBtn.textContent = 'Run experiment';
  runBtn.addEventListener('click', () => {
    if (enabled.size === 0) {
      alert('Enable at least one architecture before running.');
      return;
    }
    const settlements: SettlementConfig[] = [];
    const archList = ARCHITECTURE_IDS.filter((a) => enabled.has(a));
    // Lay villages out around the map centre.
    const ringRadius = 0.30;
    archList.forEach((id, i) => {
      const angle = (i / archList.length) * Math.PI * 2;
      const x = 0.5 + Math.cos(angle) * ringRadius;
      const y = 0.5 + Math.sin(angle) * ringRadius;
      settlements.push({
        id,
        name: architecturePalette(id).shortName,
        location: { x, y },
        populationSize: popPerVillage,
        brainMix: { [id]: popPerVillage },
      });
    });

    const size = WORLD_SIZE_PRESETS[worldPreset];
    const ticksPerYear =
      DEFAULT_GAME_CONFIG.time.ticksPerDay * DEFAULT_GAME_CONFIG.time.daysPerSeason * 4;
    const profileResult = buildPerturbationProfile(profileId, ticksPerYear, ticksPerYear);

    const config: GameConfig = {
      ...DEFAULT_GAME_CONFIG,
      world: { width: size.width, height: size.height, seed },
      population: {
        ...DEFAULT_GAME_CONFIG.population,
        startingPopulation: popPerVillage * archList.length,
        respawn: {
          enabled: true,
          delayTicks: 60,
          requiresFood: 0,
          maxPerCommunity: popPerVillage,
        },
      },
      brains: {
        ...DEFAULT_GAME_CONFIG.brains,
        training: { warmupDays: 60 },
        inheritance: 'full',
      },
      weather: {
        ...DEFAULT_GAME_CONFIG.weather,
        enableExtremeEvents: true,
        extremeEventRateScale: profileResult.extremeEventRateScale ?? 1,
        regimeShifts: profileResult.regimeShifts,
      },
      competition: {
        forecastMarket: { enabled: true, k: 100 },
      },
      settlements,
    };
    // Aggregate brainMix is the total across all settlements.
    const brainMix: Partial<Record<BrainType, number>> = {};
    for (const arch of archList) brainMix[arch] = popPerVillage;
    onStart({ config, brainMix });
  });
  runRow.appendChild(runBtn);
  root.appendChild(runRow);

  // World preset selector — tucked under the run row, less prominent.
  const worldRow = document.createElement('div');
  worldRow.className = 'nv-lab-world-row';
  worldRow.innerHTML = `<span class="nv-lab-world-label">Map size:</span>`;
  for (const preset of ['small', 'medium', 'large'] as const) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nv-lab-world-btn';
    if (preset === worldPreset) btn.classList.add('active');
    btn.textContent = preset[0]!.toUpperCase() + preset.slice(1);
    btn.dataset['preset'] = preset;
    btn.addEventListener('click', () => {
      worldPreset = preset;
      for (const ch of Array.from(worldRow.querySelectorAll('button'))) {
        ch.classList.toggle('active', (ch as HTMLButtonElement).dataset['preset'] === preset);
      }
    });
    worldRow.appendChild(btn);
  }
  root.appendChild(worldRow);

  return root;
}

// ---------------------------------------------------------------------
// Custom (existing config form, wrapped)
// ---------------------------------------------------------------------

function renderCustom(
  onStart: StartScreenResultCallback,
  options: StartOptions,
  onSeasonChange: (season: Season) => void,
): HTMLElement {
  const init = options.initial ?? DEFAULT_GAME_CONFIG;
  const preset: WorldSizePreset =
    init.world.width === WORLD_SIZE_PRESETS.small.width ? 'small' :
    init.world.width === WORLD_SIZE_PRESETS.large.width ? 'large' : 'medium';

  const state = {
    preset,
    population: init.population.startingPopulation || 10,
    seasonLength: init.time.daysPerSeason,
    startSeason: init.seasons.startSeasonIndex,
    seed: init.world.seed,
    display: (init.player.display === 'simplified' ? 'simple' : init.player.display) as 'simple' | 'standard' | 'detailed',
    mix: normalizeMix(options.initialBrainMix ?? { rule_based: init.population.startingPopulation || 10 }, init.population.startingPopulation || 10),
  };

  const wrapper = document.createElement('div');
  const grid = document.createElement('div');
  grid.className = 'nv-start-form-grid';
  wrapper.appendChild(grid);

  const leftCol = document.createElement('div');
  const rightCol = document.createElement('div');
  grid.appendChild(leftCol);
  grid.appendChild(rightCol);

  // Map size
  const sizeSection = section('Map');
  sizeSection.appendChild(choiceRow<WorldSizePreset>(
    SIZE_OPTIONS.map((o) => ({ value: o.value, label: `${o.label} · ${o.note}` })),
    state.preset,
    (v) => { state.preset = v; },
  ));
  leftCol.appendChild(sizeSection);

  // Population
  const popSection = section('Population');
  popSection.appendChild(choiceRow<number>(
    POP_OPTIONS.map((n) => ({ value: n, label: `${n} souls` })),
    state.population,
    (v) => {
      state.population = v;
      rebalanceMix();
      renderMix();
    },
  ));
  leftCol.appendChild(popSection);

  // Starting season
  const seasonSection = section('Seasons');
  seasonSection.appendChild(choiceRow<number>(
    SEASON_LENGTH.map((n) => ({ value: n, label: `${n}-day seasons` })),
    state.seasonLength,
    (v) => { state.seasonLength = v; },
  ));
  const startRow = choiceRow<0 | 1 | 2 | 3>(
    START_SEASONS.map((s) => ({ value: s.v, label: `Begin in ${s.label.toLowerCase()}` })),
    state.startSeason,
    (v) => {
      state.startSeason = v;
      const season = START_SEASONS.find((s) => s.v === v)?.season ?? 'spring';
      onSeasonChange(season);
    },
  );
  startRow.style.marginTop = '6px';
  seasonSection.appendChild(startRow);
  leftCol.appendChild(seasonSection);

  // Brain mix
  const mixSection = section('Brain mix');
  const mixTotal = document.createElement('div');
  mixTotal.className = 'nv-mix-sub';
  mixTotal.style.marginBottom = '6px';
  mixSection.appendChild(mixTotal);
  const mixGrid = document.createElement('div');
  mixGrid.className = 'nv-mix-grid';
  mixSection.appendChild(mixGrid);

  const renderMix = (): void => {
    mixGrid.innerHTML = '';
    let total = 0;
    for (const t of BRAIN_TYPES) total += state.mix[t.value] ?? 0;
    mixTotal.textContent = `${total} of ${state.population} assigned`;
    for (const t of BRAIN_TYPES) {
      const label = document.createElement('div');
      label.className = 'nv-mix-label';
      label.innerHTML = `${t.label} <span class="nv-mix-sub">· ${t.hint}</span>`;
      const range = document.createElement('input');
      range.type = 'range';
      range.className = 'nv-mix-range';
      range.min = '0';
      range.max = String(state.population);
      range.value = String(state.mix[t.value] ?? 0);
      range.addEventListener('input', () => {
        setMix(t.value, Number(range.value));
        renderMix();
      });
      const count = document.createElement('div');
      count.className = 'nv-mix-count';
      count.textContent = String(state.mix[t.value] ?? 0);
      mixGrid.appendChild(label);
      mixGrid.appendChild(range);
      mixGrid.appendChild(count);
    }
  };
  rightCol.appendChild(mixSection);
  renderMix();

  // Seed
  const seedSection = section('Seed');
  const seedRow = document.createElement('div');
  seedRow.className = 'nv-start-seed';
  const seedInput = document.createElement('input');
  seedInput.type = 'number';
  seedInput.value = String(state.seed);
  seedInput.addEventListener('change', () => {
    state.seed = Number(seedInput.value) | 0;
  });
  const randBtn = document.createElement('button');
  randBtn.type = 'button';
  randBtn.textContent = 'Randomise';
  randBtn.style.background = 'transparent';
  randBtn.style.border = '1px solid var(--nv-hair)';
  randBtn.style.color = 'var(--nv-ink-soft)';
  randBtn.style.padding = '7px 12px';
  randBtn.style.fontFamily = 'var(--nv-font-body)';
  randBtn.style.fontSize = '11px';
  randBtn.style.letterSpacing = '0.05em';
  randBtn.style.cursor = 'pointer';
  randBtn.style.borderRadius = '2px';
  randBtn.addEventListener('click', () => {
    state.seed = Math.floor(Math.random() * 0x7fff_ffff);
    seedInput.value = String(state.seed);
  });
  seedRow.appendChild(seedInput);
  seedRow.appendChild(randBtn);
  seedSection.appendChild(seedRow);
  rightCol.appendChild(seedSection);

  // v3.x — Display mode (Simple / Standard / Detailed). Affects only the
  // tier-unlock celebration popup depth, not gameplay.
  const displaySection = section('Educational depth');
  displaySection.appendChild(choiceRow<'simple' | 'standard' | 'detailed'>(
    [
      { value: 'simple', label: 'Young Explorer' },
      { value: 'standard', label: 'Student' },
      { value: 'detailed', label: 'Researcher' },
    ],
    state.display,
    (v) => { state.display = v; },
  ));
  const displayHint = document.createElement('div');
  displayHint.className = 'nv-mix-sub';
  displayHint.style.marginTop = '4px';
  displayHint.textContent = 'How deep should the tech-tree popups go? Affects educational text only.';
  displaySection.appendChild(displayHint);
  rightCol.appendChild(displaySection);

  // Footer — Randomise all + Begin
  const footer = document.createElement('div');
  footer.className = 'nv-start-footer';
  const randAll = document.createElement('button');
  randAll.type = 'button';
  randAll.textContent = 'Randomise all';
  randAll.addEventListener('click', () => {
    state.preset = (['small', 'medium', 'large'] as WorldSizePreset[])[Math.floor(Math.random() * 3)]!;
    state.population = POP_OPTIONS[Math.floor(Math.random() * POP_OPTIONS.length)]!;
    state.startSeason = Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3;
    state.seed = Math.floor(Math.random() * 0x7fff_ffff);
    seedInput.value = String(state.seed);
    // Random mix
    const chosen = BRAIN_TYPES[Math.floor(Math.random() * BRAIN_TYPES.length)]!.value;
    state.mix = { rule_based: 0, q_learning: 0, ppo: 0, neural_net: 0, evolutionary: 0 };
    state.mix[chosen] = state.population;
    renderMix();
    onSeasonChange(START_SEASONS[state.startSeason]!.season);
    // Re-render the tab so choice rows visually reflect the new state.
    // Simpler approach: reload the custom body by re-calling setMode, but we
    // don't have a handle here. Accept the small visual mismatch on the
    // choice rows; the underlying state is correct.
  });
  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.textContent = 'Begin season';
  startBtn.className = 'primary';
  startBtn.addEventListener('click', () => {
    rebalanceMix();
    const size = WORLD_SIZE_PRESETS[state.preset];
    const config: GameConfig = {
      ...DEFAULT_GAME_CONFIG,
      world: { width: size.width, height: size.height, seed: state.seed || 1 },
      time: { ...DEFAULT_GAME_CONFIG.time, daysPerSeason: state.seasonLength },
      seasons: { ...DEFAULT_GAME_CONFIG.seasons, startSeasonIndex: state.startSeason },
      population: {
        ...DEFAULT_GAME_CONFIG.population,
        startingPopulation: state.population,
      },
      brains: {
        ...DEFAULT_GAME_CONFIG.brains,
        defaultBrainType: dominantBrain(state.mix),
      },
      player: {
        ...DEFAULT_GAME_CONFIG.player,
        display: state.display,
      },
    };
    onStart({ config, brainMix: { ...state.mix } });
  });
  footer.appendChild(randAll);
  footer.appendChild(startBtn);
  wrapper.appendChild(footer);

  function setMix(kind: BrainType, n: number): void {
    state.mix[kind] = Math.max(0, Math.min(state.population, Math.floor(n)));
    const other = BRAIN_TYPES
      .filter((t) => t.value !== kind)
      .reduce((s, t) => s + (state.mix[t.value] ?? 0), 0);
    const overshoot = (state.mix[kind] ?? 0) + other - state.population;
    if (overshoot > 0) {
      let remaining = overshoot;
      for (const t of BRAIN_TYPES) {
        if (t.value === kind || remaining <= 0) continue;
        const v = state.mix[t.value] ?? 0;
        const take = Math.min(v, remaining);
        state.mix[t.value] = v - take;
        remaining -= take;
      }
    }
  }
  function rebalanceMix(): void {
    let total = 0;
    for (const t of BRAIN_TYPES) {
      const v = Math.min(state.population, state.mix[t.value] ?? 0);
      state.mix[t.value] = v;
      total += v;
    }
    if (total === 0) {
      state.mix.rule_based = state.population;
      return;
    }
    if (total !== state.population) {
      const diff = state.population - total;
      state.mix.rule_based = Math.max(0, (state.mix.rule_based ?? 0) + diff);
    }
  }

  // Notify parent of the current starting season so the backdrop matches.
  onSeasonChange(START_SEASONS[state.startSeason]!.season);

  return wrapper;
}

function section(title: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'nv-start-section';
  const h = document.createElement('div');
  h.className = 'nv-start-section-title';
  h.textContent = title;
  el.appendChild(h);
  return el;
}

function choiceRow<T extends string | number>(
  options: { value: T; label: string }[],
  initial: T,
  onChange: (v: T) => void,
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'nv-choice-row';
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = opt.label;
    if (opt.value === initial) btn.classList.add('active');
    btn.addEventListener('click', () => {
      current = opt.value;
      for (const b of buttons) b.classList.remove('active');
      btn.classList.add('active');
      onChange(current);
    });
    buttons.push(btn);
    row.appendChild(btn);
  }
  return row;
}

function dominantBrain(mix: Partial<Record<BrainType, number>>): BrainType {
  let best: BrainType = 'rule_based';
  let bestN = -1;
  for (const t of BRAIN_TYPES) {
    const n = mix[t.value] ?? 0;
    if (n > bestN) {
      bestN = n;
      best = t.value;
    }
  }
  return best;
}

function normalizeMix(
  input: Partial<Record<BrainType, number>>,
  population: number,
): Partial<Record<BrainType, number>> {
  const out: Partial<Record<BrainType, number>> = {
    rule_based: 0,
    q_learning: 0,
    ppo: 0,
    neural_net: 0,
    evolutionary: 0,
  };
  let total = 0;
  for (const k of Object.keys(out) as BrainType[]) {
    const v = Math.max(0, Math.min(population, Math.floor(input[k] ?? 0)));
    out[k] = v;
    total += v;
  }
  if (total === 0) out.rule_based = population;
  else if (total !== population) {
    out.rule_based = (out.rule_based ?? 0) + (population - total);
  }
  return out;
}
