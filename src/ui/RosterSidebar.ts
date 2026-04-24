// RosterSidebar — persistent left sidebar with Agents / Buildings tabs.
//
// The Agents tab lists every agent (alive or dead) with name, archetype,
// alive/dead, and current action. Clicking an entry selects the agent and
// centres the camera on them (we just select and let GameScene's follow
// kick in on subsequent double-clicks; single-click centres via the
// follow-on-select callback wired below).
//
// The Buildings tab lists every placed structure, their type, coordinates,
// and whether shelter is available there. Clicking an entry emits a
// 'camera_target' signal via a small callback so the renderer can centre
// on it.

import type { SimulationEngine, Agent, Building } from '@/simulation';
import { ARCHETYPES, type ArchetypeId } from '@/data';

import { ensureStyles } from './styles';
import type { SelectionStore } from './selection';

export interface RosterCallbacks {
  focus: (target: { x: number; y: number }) => void;
}

export function mountRosterSidebar(
  root: HTMLElement,
  engine: SimulationEngine,
  selection: SelectionStore,
  callbacks: RosterCallbacks,
): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-panel nv-roster';

  const tabs = document.createElement('div');
  tabs.className = 'nv-roster-tabs';
  const agentsTab = document.createElement('button');
  const buildingsTab = document.createElement('button');
  agentsTab.type = 'button';
  buildingsTab.type = 'button';
  agentsTab.textContent = 'Agents';
  buildingsTab.textContent = 'Buildings';
  agentsTab.className = 'active';
  tabs.appendChild(agentsTab);
  tabs.appendChild(buildingsTab);
  container.appendChild(tabs);

  const list = document.createElement('div');
  list.className = 'nv-roster-list';
  container.appendChild(list);

  root.appendChild(container);

  let activeTab: 'agents' | 'buildings' = 'agents';

  const renderAgents = (): void => {
    list.innerHTML = '';
    const agents = [...engine.agents.values()].sort((a, b) => a.id - b.id);
    for (const agent of agents) {
      list.appendChild(renderAgentRow(agent, selection, callbacks));
    }
  };

  const renderBuildings = (): void => {
    list.innerHTML = '';
    const buildings = engine.buildings.allBuildings();
    if (buildings.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'nv-roster-empty';
      empty.textContent = 'No buildings yet.';
      list.appendChild(empty);
      return;
    }
    for (const b of buildings) list.appendChild(renderBuildingRow(b, callbacks));
  };

  const render = (): void => {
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

  // Refresh once every ~20 ticks — roster content only changes on births,
  // deaths, action changes, and building placements.
  let tickCount = 0;
  const unsubTick = engine.events.on('tick', () => {
    if (tickCount++ % 20 === 0) render();
  });
  const unsubDied = engine.events.on('agent_died', () => render());
  const unsubBuilt = engine.events.on('building_placed', () => render());
  const unsubDemo = engine.events.on('building_demolished', () => render());
  const unsubSel = selection.subscribe(() => render());

  render();

  return () => {
    unsubTick();
    unsubDied();
    unsubBuilt();
    unsubDemo();
    unsubSel();
    container.remove();
  };
}

function renderAgentRow(
  agent: Agent,
  selection: SelectionStore,
  callbacks: RosterCallbacks,
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'nv-roster-row';
  if (!agent.alive) row.classList.add('dead');
  if (agent.id === selection.selectedAgentId) row.classList.add('selected');

  const swatch = document.createElement('span');
  swatch.className = 'nv-roster-swatch';
  const colour = ARCHETYPES[agent.archetype as ArchetypeId]?.colour ?? 0xffffff;
  swatch.style.background = `#${colour.toString(16).padStart(6, '0')}`;
  row.appendChild(swatch);

  const body = document.createElement('div');
  body.className = 'nv-roster-body';
  const title = document.createElement('div');
  title.className = 'nv-roster-title';
  title.textContent = agent.name;
  const sub = document.createElement('div');
  sub.className = 'nv-roster-sub';
  if (agent.alive) {
    sub.textContent = `${agent.archetype} · ${agent.lastAction.kind}`;
  } else {
    sub.textContent = `${agent.archetype} · dead (${agent.deathCause ?? 'unknown'})`;
  }
  body.appendChild(title);
  body.appendChild(sub);
  row.appendChild(body);

  row.addEventListener('click', () => {
    selection.select(agent.id);
    callbacks.focus({ x: agent.x, y: agent.y });
  });

  return row;
}

function renderBuildingRow(b: Building, callbacks: RosterCallbacks): HTMLElement {
  const row = document.createElement('div');
  row.className = 'nv-roster-row';

  const swatch = document.createElement('span');
  swatch.className = 'nv-roster-swatch';
  const swatchColour = ({
    house: '#f1d7a9',
    farm: '#c48b4f',
    storage: '#a0733c',
    well: '#79c0ff',
  } as const)[b.kind];
  swatch.style.background = swatchColour;
  row.appendChild(swatch);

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

  row.addEventListener('click', () => callbacks.focus({ x: b.x, y: b.y }));
  return row;
}
