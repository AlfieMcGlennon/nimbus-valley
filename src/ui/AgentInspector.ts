// AgentInspector — DOM panel shown when an agent is selected.
//
// Subscribes to the SelectionStore for the currently-selected agent id, and
// to the engine's EventBus `tick` event to refresh values once per sim tick.
// Reads everything else directly off the Agent and PredictionTracker.
//
// Spec 2.6/2.7 "Detailed Mode" calls for per-agent inspection; this is the
// 1B implementation, tuned to the rule-based brain. Later phases extend the
// "brain detail" section per brain type.

import type { SimulationEngine, Agent, MemoryEntry } from '@/simulation';
import { ARCHETYPES, type ArchetypeId, TRAIT_NAMES } from '@/data';

import { ensureStyles } from './styles';
import type { SelectionStore } from './selection';

export function mountAgentInspector(
  root: HTMLElement,
  engine: SimulationEngine,
  selection: SelectionStore,
): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-panel nv-inspector';
  container.style.display = 'none';

  const close = document.createElement('button');
  close.className = 'nv-close';
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close agent inspector');
  close.addEventListener('click', () => selection.select(null));
  container.appendChild(close);

  const heading = document.createElement('h1');
  const subtitle = document.createElement('div');
  subtitle.className = 'subtitle';
  container.appendChild(heading);
  container.appendChild(subtitle);

  const needsSection = document.createElement('div');
  container.appendChild(needsSection);

  const traitsHeading = document.createElement('h2');
  traitsHeading.textContent = 'Traits';
  const traitsGrid = document.createElement('div');
  traitsGrid.className = 'nv-trait-grid';
  container.appendChild(traitsHeading);
  container.appendChild(traitsGrid);

  const brainHeading = document.createElement('h2');
  brainHeading.textContent = 'Brain';
  const brainRow = document.createElement('div');
  brainRow.style.fontSize = '11px';
  container.appendChild(brainHeading);
  container.appendChild(brainRow);

  const skillRow = document.createElement('div');
  skillRow.className = 'nv-skill-row';
  container.appendChild(skillRow);

  const memoryHeading = document.createElement('h2');
  memoryHeading.textContent = 'Recent memory';
  const memoryList = document.createElement('div');
  memoryList.className = 'nv-memory-list';
  container.appendChild(memoryHeading);
  container.appendChild(memoryList);

  root.appendChild(container);

  let currentId: number | null = null;

  const render = (): void => {
    if (currentId === null) {
      container.style.display = 'none';
      return;
    }
    const agent = engine.agents.get(currentId);
    if (!agent) {
      container.style.display = 'none';
      return;
    }
    container.style.display = 'block';

    const archetype = ARCHETYPES[agent.archetype as ArchetypeId];
    heading.textContent = `${archetype?.displayName ?? agent.archetype} · #${agent.id}`;
    subtitle.textContent = archetype
      ? `${archetype.description} — ${agent.alive ? 'alive' : `dead (${agent.deathCause})`}`
      : agent.alive
        ? 'alive'
        : `dead (${agent.deathCause})`;

    renderNeeds(needsSection, agent);
    renderTraits(traitsGrid, agent);
    renderBrain(brainRow, agent);
    renderSkill(skillRow, engine, agent);
    renderMemory(memoryList, agent);
  };

  const unsubSel = selection.subscribe((id) => {
    currentId = id;
    render();
  });
  const unsubTick = engine.events.on('tick', () => {
    if (currentId !== null) render();
  });
  const unsubDied = engine.events.on('agent_died', (ev) => {
    if (ev.agentId === currentId) render();
  });

  render();

  return () => {
    unsubSel();
    unsubTick();
    unsubDied();
    container.remove();
  };
}

function renderNeeds(root: HTMLElement, agent: Agent): void {
  root.innerHTML = '';
  const needs: { label: string; value: number; colour: string }[] = [
    { label: 'Food', value: agent.needs.food, colour: '#ffb35c' },
    { label: 'Water', value: agent.needs.water, colour: '#79c0ff' },
    { label: 'Warmth', value: agent.needs.warmth, colour: '#ff8c7a' },
    { label: 'Energy', value: agent.needs.energy, colour: '#b8ff7a' },
    { label: 'Health', value: agent.needs.health, colour: '#ffffff' },
  ];
  for (const n of needs) {
    const row = document.createElement('div');
    row.className = 'nv-need-row';
    const lbl = document.createElement('span');
    lbl.textContent = n.label;
    const bar = document.createElement('div');
    bar.className = 'bar';
    const fill = document.createElement('div');
    fill.className = 'bar-fill';
    fill.style.width = `${Math.round(n.value * 100)}%`;
    fill.style.background = n.colour;
    bar.appendChild(fill);
    const val = document.createElement('span');
    val.textContent = n.value.toFixed(2);
    row.appendChild(lbl);
    row.appendChild(bar);
    row.appendChild(val);
    root.appendChild(row);
  }
}

function renderTraits(root: HTMLElement, agent: Agent): void {
  root.innerHTML = '';
  for (const trait of TRAIT_NAMES) {
    const lbl = document.createElement('span');
    lbl.className = 'label';
    lbl.textContent = trait;
    const val = document.createElement('span');
    val.textContent = agent.traits[trait].toFixed(2);
    root.appendChild(lbl);
    root.appendChild(val);
  }
}

function renderBrain(root: HTMLElement, agent: Agent): void {
  const inspect = agent.brain.getInspectionData();
  const action = inspect.lastAction?.kind ?? agent.lastAction.kind;
  root.textContent = `${inspect.brainType} · last action: ${action}`;
}

function renderSkill(root: HTMLElement, engine: SimulationEngine, agent: Agent): void {
  const skill = engine.predictions.agentSkill(agent.id);
  if (skill.samples === 0) {
    root.textContent = 'Prediction skill: no samples yet';
    return;
  }
  root.textContent =
    `Prediction skill — ${skill.samples} samples · ` +
    `T-MAE ${skill.meanTemperatureError.toFixed(2)}°C · ` +
    `P-MAE ${skill.meanPrecipitationError.toFixed(2)} · ` +
    `Brier ${skill.brierMean.toFixed(3)}`;
}

function renderMemory(root: HTMLElement, agent: Agent): void {
  root.innerHTML = '';
  const entries = agent.memory.recent(10);
  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'entry';
    empty.textContent = '—';
    root.appendChild(empty);
    return;
  }
  for (const e of entries) {
    const div = document.createElement('div');
    div.className = 'entry';
    div.textContent = describe(e);
    root.appendChild(div);
  }
}

function describe(entry: MemoryEntry): string {
  const t = `t${entry.tick}`;
  if (entry.type === 'action' && entry.action) {
    const a = entry.action;
    if (a.kind === 'move') return `${t}  move (${a.dx}, ${a.dy})`;
    if (a.kind === 'gather') return `${t}  gather ${a.resource}`;
    if (a.kind === 'build') return `${t}  build ${a.building}`;
    return `${t}  ${a.kind}`;
  }
  if (entry.type === 'prediction' && entry.prediction) {
    const p = entry.prediction;
    return `${t}  predict T=${p.temperatureC.toFixed(1)}°C precip=${p.precipitation.toFixed(2)}`;
  }
  if (entry.type === 'observation') {
    return `${t}  observed`;
  }
  if (entry.type === 'outcome' && entry.needDelta) {
    const delta = Object.entries(entry.needDelta)
      .map(([k, v]) => `${k}${v! >= 0 ? '+' : ''}${v!.toFixed(2)}`)
      .join(' ');
    return `${t}  outcome ${delta}`;
  }
  return `${t}  ${entry.type}`;
}
