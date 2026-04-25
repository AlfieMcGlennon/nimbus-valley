// StartScreen — landing page with three modes (Quick / Scenarios / Custom).
//
// Pixel-art valley scene (generated via scenes/pixelArt.ts) sits behind a
// semi-transparent panel. The selected "Start in" season on the Custom tab
// — or the scenario's season preset — decides which hero scene we paint,
// so the backdrop reflects the choice the player is about to make.

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  type BrainType,
  type GameConfig,
  type SettlementConfig,
  type WorldSizePreset,
} from '@/config';
import type { Season } from '@/simulation';

import { ensureStyles } from './styles';
import { TITLE_SCENE_H, TITLE_SCENE_W, titleCloudsCanvas, titleSceneCanvas } from '@/scenes/pixelArt';

export type StartScreenCallback = (config: GameConfig) => void;

interface StartOptions {
  initial?: GameConfig;
  initialBrainMix?: Partial<Record<BrainType, number>>;
}

export interface StartResult {
  config: GameConfig;
  brainMix: Partial<Record<BrainType, number>>;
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
  build(): StartResult;
}

const SCENARIOS: ScenarioPreset[] = [
  {
    id: 'twin-villages',
    name: 'Twin Villages',
    description:
      'Two settlements on opposite ridges of the valley share a sky but research independently. Will their tech trees converge?',
    highlights: [
      'Two communities, identical starting conditions',
      'Independent research paths and instruments',
      'Side-by-side comparison via Hive Mind view',
    ],
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      const settlements: SettlementConfig[] = [
        { id: 'c-north', name: 'Northlea',  location: { x: 0.3, y: 0.3 }, populationSize: 8, brainMix: { rule_based: 8 } },
        { id: 'c-south', name: 'Southfold', location: { x: 0.7, y: 0.7 }, populationSize: 8, brainMix: { rule_based: 8 } },
      ];
      const config: GameConfig = {
        ...DEFAULT_GAME_CONFIG,
        world: { ...WORLD_SIZE_PRESETS.medium, seed },
        settlements,
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 16 },
      };
      return { config, brainMix: { rule_based: 16 } };
    },
  },
  {
    id: 'brain-battle',
    name: 'Brain Battle',
    description:
      'Four villages, four brain types — Q-learning, PPO, neural net, evolutionary. Whose learners discover the weather first?',
    highlights: [
      'Four communities, one brain type each',
      '32 villagers across the largest map',
      'Live skill-over-time analytics',
    ],
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      const settlements: SettlementConfig[] = [
        { id: 'c-ne', name: 'Northtower (Q)',  location: { x: 0.25, y: 0.25 }, populationSize: 8, brainMix: { q_learning: 8 } },
        { id: 'c-nw', name: 'Westbank (PPO)',  location: { x: 0.75, y: 0.25 }, populationSize: 8, brainMix: { ppo: 8 } },
        { id: 'c-se', name: 'Eastfield (NN)',  location: { x: 0.25, y: 0.75 }, populationSize: 8, brainMix: { neural_net: 8 } },
        { id: 'c-sw', name: 'Southwood (Evo)', location: { x: 0.75, y: 0.75 }, populationSize: 8, brainMix: { evolutionary: 8 } },
      ];
      const config: GameConfig = {
        ...DEFAULT_GAME_CONFIG,
        world: { ...WORLD_SIZE_PRESETS.large, seed },
        settlements,
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 32 },
      };
      return { config, brainMix: { q_learning: 8, ppo: 8, neural_net: 8, evolutionary: 8 } };
    },
  },
  {
    id: 'harsh-winter',
    name: 'Harsh Winter',
    description:
      'A small village begins in winter on a frozen valley. Every choice matters; every storm bites harder.',
    highlights: [
      'Begins mid-winter on a small frozen map',
      'Extended 45-day seasons stretch the cold',
      'Extreme-event rate dialled up 40%',
    ],
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      const config: GameConfig = {
        ...DEFAULT_GAME_CONFIG,
        world: { ...WORLD_SIZE_PRESETS.small, seed },
        population: { ...DEFAULT_GAME_CONFIG.population, startingPopulation: 8 },
        seasons: { ...DEFAULT_GAME_CONFIG.seasons, startSeasonIndex: 3 },
        time: { ...DEFAULT_GAME_CONFIG.time, daysPerSeason: 45 },
        weather: { ...DEFAULT_GAME_CONFIG.weather, extremeEventRateScale: 1.4 },
      };
      return { config, brainMix: { rule_based: 8 } };
    },
  },
  {
    id: 'long-game',
    name: 'The Long Game',
    description:
      'Generations rise and fall. Lessons of the dead pass to the living. The village outlasts any one mind.',
    highlights: [
      'Generational respawn enabled — births replace deaths',
      'Knowledge inheritance: brains clone from the best ancestor',
      'A mixed-brain village built to run for decades',
    ],
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      const config: GameConfig = {
        ...DEFAULT_GAME_CONFIG,
        world: { ...WORLD_SIZE_PRESETS.medium, seed },
        population: {
          ...DEFAULT_GAME_CONFIG.population,
          startingPopulation: 12,
          respawn: {
            enabled: true,
            delayTicks: 240,
            requiresFood: 4,
            maxPerCommunity: 16,
          },
        },
        brains: {
          ...DEFAULT_GAME_CONFIG.brains,
          defaultBrainType: 'rule_based',
          inheritance: 'full',
        },
      };
      return {
        config,
        brainMix: { rule_based: 6, q_learning: 3, evolutionary: 3 },
      };
    },
  },
  {
    id: 'data-desert',
    name: 'Data Desert',
    description:
      'A small village in a sparse climate. Few extremes, slow research, and a long road to the first instrument.',
    highlights: [
      'Tiny population — research progresses slowly',
      'Half the usual extreme-event rate',
      'Forecasting must lean on observation, not data',
    ],
    build() {
      const seed = Math.floor(Math.random() * 0x7fff_ffff);
      const config: GameConfig = {
        ...DEFAULT_GAME_CONFIG,
        world: { ...WORLD_SIZE_PRESETS.medium, seed },
        population: {
          ...DEFAULT_GAME_CONFIG.population,
          startingPopulation: 6,
        },
        weather: {
          ...DEFAULT_GAME_CONFIG.weather,
          extremeEventRateScale: 0.5,
        },
        seasons: { ...DEFAULT_GAME_CONFIG.seasons, startSeasonIndex: 0 },
      };
      return { config, brainMix: { rule_based: 6 } };
    },
  },
];

type Mode = 'quick' | 'scenarios' | 'custom';

export function mountStartScreen(
  root: HTMLElement,
  onStart: StartScreenResultCallback,
  options: StartOptions = {},
): () => void {
  ensureStyles();

  // Fixed-viewport background container — sits *outside* the scrolling
  // scrim so the player can scroll the panel without revealing black
  // beneath the scene. Two stacked layers crossfade between seasons; a
  // third layer drifts clouds horizontally for ambient motion.
  const bgRoot = document.createElement('div');
  bgRoot.className = 'nv-start-bg-root';
  const bgA = document.createElement('div');
  bgA.className = 'nv-start-bg nv-start-bg-a';
  const bgB = document.createElement('div');
  bgB.className = 'nv-start-bg nv-start-bg-b';
  // Cloud layer is a real <canvas> rather than a backgroundImage div so we
  // can blit directly each frame without paying for a PNG re-encode.
  const cloudLayer = document.createElement('canvas');
  cloudLayer.className = 'nv-start-clouds';
  cloudLayer.width = TITLE_SCENE_W;
  cloudLayer.height = TITLE_SCENE_H;
  const cloudCtx = cloudLayer.getContext('2d')!;
  cloudCtx.imageSmoothingEnabled = false;
  bgRoot.appendChild(bgA);
  bgRoot.appendChild(bgB);
  bgRoot.appendChild(cloudLayer);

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

  // Crossfade machinery — two layers, swap which is active each season.
  const SEASON_CYCLE: readonly Season[] = ['summer', 'autumn', 'winter', 'spring'];
  let cycleIndex = 0;
  /** Which layer (A or B) currently shows the active season. */
  let activeLayer: 'a' | 'b' = 'a';
  /** Set when the user manually picks a season on the Custom tab — pauses the cycle. */
  let manualPause = false;
  let cycleTimer: ReturnType<typeof setTimeout> | null = null;
  let cloudRafId: number | null = null;
  let cloudTimeoutId: ReturnType<typeof setTimeout> | null = null;
  let cloudStopped = false;
  let cloudOffset = 0;
  let lastCloudFrame = performance.now();

  const paintLayer = (layer: HTMLElement, season: Season): void => {
    const canvas = titleSceneCanvas(season);
    layer.style.backgroundImage = `url(${canvas.toDataURL()})`;
  };

  /** Paint both layers with the same season at startup; later transitions
   *  paint the *next* season onto the inactive layer and crossfade. */
  const initBackground = (season: Season): void => {
    paintLayer(bgA, season);
    paintLayer(bgB, season);
    bgA.classList.add('visible');
    bgB.classList.remove('visible');
    activeLayer = 'a';
  };

  const transitionTo = (next: Season): void => {
    const incoming = activeLayer === 'a' ? bgB : bgA;
    const outgoing = activeLayer === 'a' ? bgA : bgB;
    paintLayer(incoming, next);
    // Force a reflow so the opacity transition fires from 0 → 1 cleanly.
    void incoming.offsetWidth;
    incoming.classList.add('visible');
    outgoing.classList.remove('visible');
    activeLayer = activeLayer === 'a' ? 'b' : 'a';
  };

  /** Schedule the next season step. ~30s per season → ~2 minute cycle. */
  const SEASON_HOLD_MS = 30000;
  const advance = (): void => {
    if (manualPause) return;
    cycleIndex = (cycleIndex + 1) % SEASON_CYCLE.length;
    transitionTo(SEASON_CYCLE[cycleIndex]!);
    cycleTimer = setTimeout(advance, SEASON_HOLD_MS);
  };

  /** Cloud drift — ~12 px/sec, redrawn at ~8 fps for cheap motion. */
  const cloudTick = (now: number): void => {
    if (cloudStopped) return;
    const dt = now - lastCloudFrame;
    lastCloudFrame = now;
    cloudOffset += dt * 0.012; // px/ms = 12 px/sec
    const season = SEASON_CYCLE[cycleIndex]!;
    const c = titleCloudsCanvas(season, cloudOffset);
    // Direct blit — no PNG encoding.
    cloudCtx.clearRect(0, 0, TITLE_SCENE_W, TITLE_SCENE_H);
    cloudCtx.drawImage(c, 0, 0);
    cloudTimeoutId = setTimeout(() => {
      cloudTimeoutId = null;
      cloudRafId = window.requestAnimationFrame(cloudTick);
    }, 120);
  };

  const setMode = (m: Mode): void => {
    for (const child of Array.from(tabsEl.children)) {
      (child as HTMLElement).classList.toggle('active', (child as HTMLElement).dataset['mode'] === m);
    }
    body.innerHTML = '';
    if (m === 'quick') body.appendChild(renderQuick(onStart));
    else if (m === 'scenarios') body.appendChild(renderScenarios(onStart));
    else body.appendChild(renderCustom(onStart, options, (s) => {
      // Manual season pick pauses the auto-cycle so the user's preview
      // doesn't morph mid-form.
      manualPause = true;
      if (cycleTimer) { clearTimeout(cycleTimer); cycleTimer = null; }
      cycleIndex = SEASON_CYCLE.indexOf(s);
      if (cycleIndex < 0) cycleIndex = 0;
      transitionTo(s);
    }));
  };

  for (const m of ['quick', 'scenarios', 'custom'] as const) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.dataset['mode'] = m;
    tab.textContent = m === 'quick' ? 'Quick Play' : m === 'scenarios' ? 'Scenarios' : 'Custom';
    tab.addEventListener('click', () => setMode(m));
    tabsEl.appendChild(tab);
  }

  initBackground(SEASON_CYCLE[0]!);
  cycleTimer = setTimeout(advance, SEASON_HOLD_MS);
  cloudRafId = window.requestAnimationFrame(cloudTick);
  setMode('quick');

  root.appendChild(bgRoot);
  root.appendChild(scrim);
  return () => {
    if (cycleTimer) clearTimeout(cycleTimer);
    cloudStopped = true;
    if (cloudRafId !== null) window.cancelAnimationFrame(cloudRafId);
    if (cloudTimeoutId !== null) clearTimeout(cloudTimeoutId);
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
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Begin';
    btn.className = 'nv-scenario-btn';
    btn.addEventListener('click', () => onStart(s.build()));
    card.appendChild(btn);
    el.appendChild(card);
  }
  return el;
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
