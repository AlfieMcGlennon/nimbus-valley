// RosterSidebar — left rail, Agents + Buildings tabs.
//
// Agents tab: each row shows an archetype glyph, name, brain + current
// action, and a compact skill/health meta on the right. Sortable by name,
// health, or prediction skill. Dead agents dim out with their death cause.
//
// Buildings tab: each row shows a kind icon and coordinates. Click to
// centre the camera via the focus callback.

import type { Agent, Building, SimulationEngine } from '@/simulation';
import { ROLE_COLOURS, ROLE_GLYPHS, ROLE_LABELS } from '@/simulation';
import { ARCHETYPES, type ArchetypeId } from '@/data';

import { ensureStyles } from './styles';
import type { SelectionStore } from './selection';

export interface RosterCallbacks {
  focus: (target: { x: number; y: number }) => void;
}

type AgentSort = 'name' | 'health' | 'skill';

export function mountRosterSidebar(
  root: HTMLElement,
  engine: SimulationEngine,
  selection: SelectionStore,
  callbacks: RosterCallbacks,
): () => void {
  ensureStyles();

  let activeTab: 'agents' | 'buildings' = 'agents';
  let sort: AgentSort = 'name';

  const tabs = document.createElement('div');
  tabs.className = 'nv-roster-tabs';
  const agentsTab = tabButton('Villagers', true);
  const buildingsTab = tabButton('Buildings', false);
  tabs.appendChild(agentsTab);
  tabs.appendChild(buildingsTab);
  root.appendChild(tabs);

  const controls = document.createElement('div');
  controls.className = 'nv-roster-controls';
  const sortButtons: HTMLButtonElement[] = [];
  for (const [key, label] of [
    ['name', 'A–Z'],
    ['health', 'Health'],
    ['skill', 'Skill'],
  ] as const) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nv-roster-sort';
    btn.textContent = label;
    if (key === sort) btn.classList.add('active');
    btn.addEventListener('click', () => {
      sort = key;
      for (const b of sortButtons) b.classList.remove('active');
      btn.classList.add('active');
      render();
    });
    sortButtons.push(btn);
    controls.appendChild(btn);
  }
  root.appendChild(controls);

  const list = document.createElement('div');
  list.className = 'nv-roster-list';
  root.appendChild(list);

  const renderAgents = (): void => {
    list.innerHTML = '';
    const agents = [...engine.agents.values()];
    agents.sort((a, b) => compareAgents(a, b, sort, engine));
    if (agents.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'nv-roster-empty';
      empty.textContent = 'The valley is empty.';
      list.appendChild(empty);
      return;
    }
    for (const agent of agents) {
      list.appendChild(renderAgentRow(agent, selection, callbacks, engine));
    }
  };

  const renderBuildings = (): void => {
    list.innerHTML = '';
    const buildings = engine.buildings.allBuildings();
    if (buildings.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'nv-roster-empty';
      empty.textContent = 'No structures yet.';
      list.appendChild(empty);
      return;
    }
    const sorted = [...buildings].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind.localeCompare(b.kind);
      return a.id - b.id;
    });
    for (const b of sorted) list.appendChild(renderBuildingRow(b, callbacks));
  };

  const render = (): void => {
    controls.style.display = activeTab === 'agents' ? 'flex' : 'none';
    if (activeTab === 'agents') renderAgents();
    else renderBuildings();
  };

  agentsTab.addEventListener('click', () => {
    activeTab = 'agents';
    agentsTab.classList.add('active');
    buildingsTab.classList.remove('active');
    render();
  });
  buildingsTab.addEventListener('click', () => {
    activeTab = 'buildings';
    buildingsTab.classList.add('active');
    agentsTab.classList.remove('active');
    render();
  });

  // Live refresh — keep things cheap.
  let tickCount = 0;
  const unsubTick = engine.events.on('tick', () => {
    if (tickCount++ % 12 === 0) render();
  });
  const unsubDied = engine.events.on('agent_died', () => render());
  const unsubBuilt = engine.events.on('building_placed', () => render());
  const unsubSel = selection.subscribe(() => render());

  render();

  return () => {
    unsubTick();
    unsubDied();
    unsubBuilt();
    unsubSel();
  };
}

function tabButton(label: string, active: boolean): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (active) b.classList.add('active');
  return b;
}

function compareAgents(a: Agent, b: Agent, sort: AgentSort, engine: SimulationEngine): number {
  // Alive first.
  if (a.alive !== b.alive) return a.alive ? -1 : 1;
  if (sort === 'name') return a.name.localeCompare(b.name);
  if (sort === 'health') return b.needs.health - a.needs.health;
  // skill: lower T-MAE is better (closer forecast). Unscored agents sink.
  const sa = engine.predictions.agentSkill(a.id);
  const sb = engine.predictions.agentSkill(b.id);
  const aScore = sa.samples > 0 ? -sa.meanTemperatureError : -Infinity;
  const bScore = sb.samples > 0 ? -sb.meanTemperatureError : -Infinity;
  return bScore - aScore;
}

function renderAgentRow(
  agent: Agent,
  selection: SelectionStore,
  callbacks: RosterCallbacks,
  engine: SimulationEngine,
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'nv-roster-row';
  if (!agent.alive) row.classList.add('dead');
  if (agent.id === selection.selectedAgentId) row.classList.add('selected');

  const icon = document.createElement('div');
  icon.className = 'nv-roster-icon';
  if (agent.alive) icon.classList.add('alive');
  icon.style.color = `#${ARCHETYPES[agent.archetype as ArchetypeId]?.colour.toString(16).padStart(6, '0') ?? 'ffffff'}`;
  icon.innerHTML = archetypeGlyph(agent.archetype as ArchetypeId);
  row.appendChild(icon);

  const body = document.createElement('div');
  body.className = 'nv-roster-body';
  const title = document.createElement('div');
  title.className = 'nv-roster-title';
  title.textContent = agent.name;
  const sub = document.createElement('div');
  sub.className = 'nv-roster-sub';
  if (agent.alive) {
    sub.textContent = `${agent.brain.type} · ${agent.lastAction.kind}`;
  } else {
    sub.textContent = `${agent.brain.type} · † ${agent.deathCause ?? 'unknown'}`;
  }
  body.appendChild(title);
  body.appendChild(sub);
  // Role pip — small brass chip with the role glyph + label. Hidden for
  // agents without enough samples (currentRole stays 'generalist' until
  // the rolling action window crystallises).
  if (agent.alive && agent.currentRole !== 'generalist') {
    const role = document.createElement('div');
    role.className = 'nv-roster-role';
    role.style.color = ROLE_COLOURS[agent.currentRole];
    role.title = ROLE_LABELS[agent.currentRole];
    role.textContent = `${ROLE_GLYPHS[agent.currentRole]} ${ROLE_LABELS[agent.currentRole]}`;
    body.appendChild(role);
  }
  row.appendChild(body);

  const meta = document.createElement('div');
  meta.className = 'nv-roster-meta';
  const skill = engine.predictions.agentSkill(agent.id);
  if (agent.alive) {
    meta.innerHTML = `<div>${Math.round(agent.needs.health * 100)}%</div>`;
    if (skill.samples > 0) {
      meta.innerHTML += `<div style="opacity:0.6;">${skill.meanTemperatureError.toFixed(1)}°</div>`;
    }
  } else {
    meta.textContent = '—';
  }
  row.appendChild(meta);

  row.addEventListener('click', () => {
    selection.select(agent.id);
    callbacks.focus({ x: agent.x, y: agent.y });
  });
  return row;
}

function renderBuildingRow(b: Building, callbacks: RosterCallbacks): HTMLElement {
  const row = document.createElement('div');
  row.className = 'nv-roster-row';

  const icon = document.createElement('div');
  icon.className = 'nv-roster-icon';
  icon.innerHTML = buildingGlyph(b.kind);
  row.appendChild(icon);

  const body = document.createElement('div');
  body.className = 'nv-roster-body';
  const title = document.createElement('div');
  title.className = 'nv-roster-title';
  title.textContent = `${b.kind[0]!.toUpperCase() + b.kind.slice(1)} #${b.id}`;
  const sub = document.createElement('div');
  sub.className = 'nv-roster-sub';
  sub.textContent = `at (${b.x}, ${b.y})`;
  body.appendChild(title);
  body.appendChild(sub);
  row.appendChild(body);

  // v3.x — building condition. Coloured pill: green ≥ 75%, brass 25–75%,
  // red < 25% (the SHELTER_CONDITION_THRESHOLD). Title attribute shows
  // exact percentage on hover.
  const meta = document.createElement('div');
  meta.className = 'nv-roster-meta';
  const conditionPct = Math.round(b.condition * 100);
  const tone = b.condition >= 0.75 ? 'good'
    : b.condition >= 0.25 ? 'fair'
    : 'bad';
  meta.innerHTML = `<div class="nv-building-condition nv-cond-${tone}">${conditionPct}%</div>`;
  row.title = `Condition: ${conditionPct}%`;
  row.appendChild(meta);

  row.addEventListener('click', () => callbacks.focus({ x: b.x, y: b.y }));
  return row;
}

function archetypeGlyph(kind: ArchetypeId): string {
  // Each glyph matches the agent shape drawn on the map canvas so a player
  // can connect the roster to the scene.
  const c = 'currentColor';
  switch (kind) {
    case 'cautious':
      return `<svg width="14" height="14" viewBox="-7 -7 14 14"><path d="M-6,-5 L6,-5 L5,3 L0,6 L-5,3 Z" fill="${c}" stroke="rgba(0,0,0,0.4)" stroke-width="0.8"/></svg>`;
    case 'explorer':
      return `<svg width="14" height="14" viewBox="-7 -7 14 14"><path d="M0,-6 L6,0 L0,6 L-6,0 Z" fill="${c}" stroke="rgba(0,0,0,0.4)" stroke-width="0.8"/></svg>`;
    case 'social':
      return `<svg width="14" height="14" viewBox="-7 -7 14 14"><path d="M-6,-3 L0,-6 L6,-3 L6,3 L0,6 L-6,3 Z" fill="${c}" stroke="rgba(0,0,0,0.4)" stroke-width="0.8"/></svg>`;
    case 'industrious':
      return `<svg width="14" height="14" viewBox="-7 -7 14 14"><rect x="-5.5" y="-5.5" width="11" height="11" fill="${c}" stroke="rgba(0,0,0,0.4)" stroke-width="0.8"/></svg>`;
    case 'analytical':
      return `<svg width="14" height="14" viewBox="-7 -7 14 14"><path d="M0,-6 L6,5 L-6,5 Z" fill="${c}" stroke="rgba(0,0,0,0.4)" stroke-width="0.8"/></svg>`;
  }
}

function buildingGlyph(kind: Building['kind']): string {
  switch (kind) {
    case 'house':
      return `<svg width="14" height="14" viewBox="0 0 14 14"><path d="M7,2 L13,7 L13,13 L1,13 L1,7 Z" fill="#f1d7a9" stroke="#4b3a1f" stroke-width="0.8"/></svg>`;
    case 'farm':
      return `<svg width="14" height="14" viewBox="0 0 14 14"><rect x="1" y="1" width="12" height="12" fill="#7a5432" stroke="#3d2a18" stroke-width="0.8"/><line x1="1" y1="5" x2="13" y2="5" stroke="#c48b4f"/><line x1="1" y1="9" x2="13" y2="9" stroke="#c48b4f"/></svg>`;
    case 'storage':
      return `<svg width="14" height="14" viewBox="0 0 14 14"><rect x="1.5" y="1.5" width="11" height="11" fill="#a0733c" stroke="#4b3a1f" stroke-width="0.8"/><line x1="1.5" y1="1.5" x2="12.5" y2="12.5" stroke="#4b3a1f" stroke-width="0.8"/><line x1="12.5" y1="1.5" x2="1.5" y2="12.5" stroke="#4b3a1f" stroke-width="0.8"/></svg>`;
    case 'well':
      return `<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="8" r="4.5" fill="#8a8a8a" stroke="#3a3a3a" stroke-width="0.8"/><circle cx="7" cy="8" r="2.4" fill="#2f5aa8"/><line x1="2" y1="3" x2="12" y2="3" stroke="#4b3a1f" stroke-width="0.8"/></svg>`;
    case 'research':
      return `<svg width="14" height="14" viewBox="0 0 14 14"><rect x="1" y="4" width="12" height="9" fill="#2a3550" stroke="#d4a256" stroke-width="0.8"/><path d="M5,4 L7,1 L9,4 Z" fill="#d4a256"/><circle cx="7" cy="9" r="2" fill="#f0c266"/></svg>`;
  }
}
