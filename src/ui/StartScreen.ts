// StartScreen — blocking DOM overlay shown before the engine is constructed.
//
// Collects world size, population, brain type, season mode, season length,
// and seed. On Start, calls the supplied callback with the finalised
// GameConfig — main.ts builds the engine and mounts the rest of the UI only
// after that callback runs.
//
// The panel is intentionally un-framework — plain createElement and a few
// selects — so it has no hot-reload or bundle cost beyond the source.

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  type BrainType,
  type GameConfig,
  type WorldSizePreset,
} from '@/config';

import { ensureStyles } from './styles';

export type StartScreenCallback = (config: GameConfig) => void;

export function mountStartScreen(
  root: HTMLElement,
  onStart: StartScreenCallback,
): () => void {
  ensureStyles();

  const scrim = document.createElement('div');
  scrim.className = 'nv-gameover-scrim nv-start-scrim';

  const panel = document.createElement('div');
  panel.className = 'nv-panel nv-start-panel';

  const heading = document.createElement('h1');
  heading.textContent = 'Nimbus Valley';
  const subtitle = document.createElement('div');
  subtitle.className = 'subtitle';
  subtitle.textContent =
    'A village that watches the sky. Configure your settlement and start the season.';
  panel.appendChild(heading);
  panel.appendChild(subtitle);

  const form = document.createElement('div');
  form.className = 'nv-start-form';
  panel.appendChild(form);

  const worldSelect = addSelect<WorldSizePreset>(form, 'Map size', [
    { value: 'small', label: 'Small (64×64) — quick iteration' },
    { value: 'medium', label: 'Medium (128×128) — default' },
    { value: 'large', label: 'Large (256×256) — roomy' },
  ], 'medium');

  const popSelect = addSelect<number>(form, 'Population', [
    { value: 6, label: 'Tiny — 6 agents' },
    { value: 10, label: 'Small — 10 agents' },
    { value: 16, label: 'Medium — 16 agents' },
    { value: 24, label: 'Large — 24 agents' },
  ], 10);

  const brainSelect = addSelect<BrainType>(form, 'Brain type', [
    { value: 'rule_based', label: 'Rule-based (baseline)' },
    { value: 'q_learning', label: 'Q-learning (tabular RL)' },
    { value: 'neural_net', label: 'Neural net (forecaster)' },
    { value: 'evolutionary', label: 'Evolutionary (population)' },
    { value: 'ppo', label: 'PPO (actor-critic)' },
  ], 'rule_based');

  const seasonSelect = addSelect<number>(form, 'Season length', [
    { value: 15, label: 'Brisk — 15 days' },
    { value: 30, label: 'Normal — 30 days' },
    { value: 60, label: 'Long — 60 days' },
  ], 30);

  const startSeasonSelect = addSelect<0 | 1 | 2 | 3>(form, 'Starting season', [
    { value: 0, label: 'Spring' },
    { value: 1, label: 'Summer' },
    { value: 2, label: 'Autumn' },
    { value: 3, label: 'Winter — hard start' },
  ], 0);

  const seedWrapper = document.createElement('label');
  seedWrapper.className = 'nv-start-field';
  const seedLabel = document.createElement('span');
  seedLabel.textContent = 'Seed';
  const seedInput = document.createElement('input');
  seedInput.type = 'number';
  seedInput.value = String(Date.now() & 0xffff);
  seedWrapper.appendChild(seedLabel);
  seedWrapper.appendChild(seedInput);
  form.appendChild(seedWrapper);

  const actions = document.createElement('div');
  actions.className = 'nv-start-actions';
  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.textContent = 'Start Game';
  startBtn.className = 'nv-primary';
  const randomBtn = document.createElement('button');
  randomBtn.type = 'button';
  randomBtn.textContent = 'Random seed';
  randomBtn.addEventListener('click', () => {
    seedInput.value = String(Math.floor(Math.random() * 0x7fff_ffff));
  });
  actions.appendChild(randomBtn);
  actions.appendChild(startBtn);
  panel.appendChild(actions);

  scrim.appendChild(panel);
  root.appendChild(scrim);

  const handleStart = (): void => {
    const preset = worldSelect.value;
    const size = WORLD_SIZE_PRESETS[preset];
    const seed = Number(seedInput.value) | 0 || DEFAULT_GAME_CONFIG.world.seed;
    const config: GameConfig = {
      ...DEFAULT_GAME_CONFIG,
      world: { width: size.width, height: size.height, seed },
      time: {
        ...DEFAULT_GAME_CONFIG.time,
        daysPerSeason: popSelect.value > 0 ? seasonSelect.value : DEFAULT_GAME_CONFIG.time.daysPerSeason,
      },
      seasons: {
        ...DEFAULT_GAME_CONFIG.seasons,
        startSeasonIndex: startSeasonSelect.value,
      },
      population: {
        ...DEFAULT_GAME_CONFIG.population,
        startingPopulation: popSelect.value,
      },
      brains: {
        ...DEFAULT_GAME_CONFIG.brains,
        defaultBrainType: brainSelect.value,
      },
    };
    scrim.remove();
    onStart(config);
  };
  startBtn.addEventListener('click', handleStart);

  return () => {
    scrim.remove();
  };
}

interface TypedSelect<T> {
  readonly element: HTMLSelectElement;
  get value(): T;
}

function addSelect<T extends string | number>(
  root: HTMLElement,
  label: string,
  options: { value: T; label: string }[],
  initial: T,
): TypedSelect<T> {
  const wrapper = document.createElement('label');
  wrapper.className = 'nv-start-field';
  const span = document.createElement('span');
  span.textContent = label;
  const select = document.createElement('select');
  for (const opt of options) {
    const el = document.createElement('option');
    el.value = String(opt.value);
    el.textContent = opt.label;
    if (opt.value === initial) el.selected = true;
    select.appendChild(el);
  }
  wrapper.appendChild(span);
  wrapper.appendChild(select);
  root.appendChild(wrapper);
  return {
    element: select,
    get value(): T {
      const raw = select.value;
      if (typeof initial === 'number') return Number(raw) as T;
      return raw as T;
    },
  };
}
