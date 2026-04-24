// StartScreen — atmospheric landing page + rich configuration.
//
// Dark animated sky background with drifting cloud-wash gradients. The
// panel uses Cormorant italic for the title and lede, Manrope for the
// form, IBM Plex Mono for numeric/mono readouts. Instead of a single
// brain-type dropdown, the configuration lets you allocate your
// population across the five brain types via sliders — the total is
// clamped to the chosen population size.
//
// The design target is "observational field kit" — square panel, brass
// corner ticks, noise overlay supplied by the app shell's grain layer.

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  type BrainType,
  type GameConfig,
  type WorldSizePreset,
} from '@/config';

import { ensureStyles } from './styles';

export type StartScreenCallback = (config: GameConfig) => void;

interface StartOptions {
  /** Optional previous config — pre-fills the form when restarting. */
  initial?: GameConfig;
  /** Brain-type mix used as initial slider values. */
  initialBrainMix?: Partial<Record<BrainType, number>>;
}

export interface StartResult {
  config: GameConfig;
  /** Optional brain-type allocation map — the caller assigns this when spawning agents. */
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
const START_SEASONS: { v: 0 | 1 | 2 | 3; label: string }[] = [
  { v: 0, label: 'Spring' },
  { v: 1, label: 'Summer' },
  { v: 2, label: 'Autumn' },
  { v: 3, label: 'Winter' },
];

export function mountStartScreen(
  root: HTMLElement,
  onStart: StartScreenResultCallback,
  options: StartOptions = {},
): () => void {
  ensureStyles();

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
    mix: normalizeMix(options.initialBrainMix ?? { rule_based: init.population.startingPopulation || 10 }, init.population.startingPopulation || 10),
  };

  const scrim = document.createElement('div');
  scrim.className = 'nv-start-scrim';

  const panel = document.createElement('div');
  panel.className = 'nv-start-panel';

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
    'A village of agents wakes in a world of shifting weather. They gather, shelter, plant — and, if you give them eyes for the sky, they will learn to forecast the storms that threaten them.';
  panel.appendChild(lede);

  // Two-column grid: essentials on the left, brain mix + seed on the right.
  const grid = document.createElement('div');
  grid.className = 'nv-start-form-grid';
  panel.appendChild(grid);

  const leftCol = document.createElement('div');
  const rightCol = document.createElement('div');
  grid.appendChild(leftCol);
  grid.appendChild(rightCol);

  // -------- LEFT: Map --------
  const sizeSection = section('Map');
  const sizeRow = choiceRow<WorldSizePreset>(
    SIZE_OPTIONS.map((o) => ({ value: o.value, label: `${o.label} · ${o.note}` })),
    state.preset,
    (v) => { state.preset = v; },
  );
  sizeSection.appendChild(sizeRow);
  leftCol.appendChild(sizeSection);

  // -------- LEFT: Population --------
  const popSection = section('Population');
  const popRow = choiceRow<number>(
    POP_OPTIONS.map((n) => ({ value: n, label: `${n} souls` })),
    state.population,
    (v) => {
      state.population = v;
      rebalanceMix();
      renderMix();
    },
  );
  popSection.appendChild(popRow);
  leftCol.appendChild(popSection);

  // -------- RIGHT: Brain mix --------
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

  // -------- LEFT: Season length + starting season --------
  const seasonSection = section('Seasons');
  const seasonLenRow = choiceRow<number>(
    SEASON_LENGTH.map((n) => ({ value: n, label: `${n}-day seasons` })),
    state.seasonLength,
    (v) => { state.seasonLength = v; },
  );
  seasonSection.appendChild(seasonLenRow);
  const startRow = choiceRow<0 | 1 | 2 | 3>(
    START_SEASONS.map((s) => ({ value: s.v, label: `Begin in ${s.label.toLowerCase()}` })),
    state.startSeason,
    (v) => { state.startSeason = v; },
  );
  startRow.style.marginTop = '6px';
  seasonSection.appendChild(startRow);
  leftCol.appendChild(seasonSection);

  // -------- RIGHT: Seed --------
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
  randBtn.className = '';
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

  // -------- Footer --------
  const footer = document.createElement('div');
  footer.className = 'nv-start-footer';
  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.textContent = 'Begin season';
  startBtn.className = 'primary';
  startBtn.addEventListener('click', () => {
    // Ensure mix sums exactly to population (clamp + pad the last).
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
    };
    scrim.remove();
    onStart({ config, brainMix: { ...state.mix } });
  });
  footer.appendChild(startBtn);
  panel.appendChild(footer);

  scrim.appendChild(panel);
  root.appendChild(scrim);

  function setMix(kind: BrainType, n: number): void {
    state.mix[kind] = Math.max(0, Math.min(state.population, Math.floor(n)));
    const other = BRAIN_TYPES
      .filter((t) => t.value !== kind)
      .reduce((s, t) => s + (state.mix[t.value] ?? 0), 0);
    const overshoot = (state.mix[kind] ?? 0) + other - state.population;
    if (overshoot > 0) {
      // Trim from the other bins in order.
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
      // Put diff onto rule_based for simplicity.
      state.mix.rule_based = Math.max(0, (state.mix.rule_based ?? 0) + diff);
    }
  }

  return () => {
    scrim.remove();
  };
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
