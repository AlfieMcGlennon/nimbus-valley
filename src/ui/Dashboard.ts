// Dashboard — right rail composition.
//
// Rework R3a — the default view is now stripped to the four panels a player
// actually needs to follow what's happening (Chronicle, Research progress,
// Forecast skill, and the contextual Inspect block when an agent is
// selected). All eight dense / power-user panels (Signals, Run analytics,
// Seasonal skill, Brain comparison, Tech tree graph, Hive mind, Village
// roles) sit behind a "Researcher view" toggle at the top, hidden until
// the player opts in. The toggle state persists across sessions via
// localStorage so power-users don't re-flip every reload.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';
import { mountAgentInspector } from './AgentInspector';
import { mountAnalytics } from './Analytics';
import { mountAnalyticsPanel } from './AnalyticsPanel';
import { mountBrainComparison } from './BrainComparison';
import { mountHiveMindView } from './HiveMindView';
import { mountChronicleLog } from './ChronicleLog';
import { mountTechTreePanel } from './TechTreePanel';
import { mountRolesPanel } from './RolesPanel';
import { mountResearchPanel } from './ResearchPanel';
import { mountForecastPanel } from './ForecastPanel';
import { mountBrainRadar } from './BrainRadar';
import { mountSeasonalSkillPanel } from './SeasonalSkillPanel';
import type { ChronicleStore } from './Chronicle';
import type { SelectionStore } from './selection';

const RESEARCHER_STORAGE_KEY = 'nv-researcher-view';

export function mountDashboard(
  host: HTMLElement,
  engine: SimulationEngine,
  selection: SelectionStore,
  chronicle: ChronicleStore,
): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-dashboard';
  host.appendChild(container);

  // Researcher-view toggle. Lives at the top of the rail so the curious
  // player can flip it open without scrolling.
  const toggleRow = document.createElement('div');
  toggleRow.className = 'nv-researcher-toggle-row';
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'nv-researcher-toggle';
  const stored = readResearcherState();
  let researcherOn = stored;
  applyResearcherState();
  toggleBtn.addEventListener('click', () => {
    researcherOn = !researcherOn;
    writeResearcherState(researcherOn);
    applyResearcherState();
  });
  toggleRow.appendChild(toggleBtn);
  container.appendChild(toggleRow);

  // ── Essentials (always visible) ──────────────────────────────────────
  const chronicleSection = section('Valley Chronicle');
  const chronicleCleanup = mountChronicleLog(chronicleSection, chronicle);
  container.appendChild(chronicleSection);

  const researchSection = section('Research progress');
  const researchCleanup = mountResearchPanel(researchSection, engine);
  container.appendChild(researchSection);

  const forecastSection = section('Forecast skill');
  const forecastCleanup = mountForecastPanel(forecastSection, engine);
  container.appendChild(forecastSection);

  const inspectorSection = section('Inspect');
  inspectorSection.style.display = 'none';
  const inspectorCleanup = mountAgentInspector(inspectorSection, engine, selection);
  container.appendChild(inspectorSection);
  const inspectorSelectionUnsub = selection.subscribe((id) => {
    inspectorSection.style.display = id === null ? 'none' : '';
  });

  // ── Researcher panels (toggle-gated) ─────────────────────────────────
  const divider = document.createElement('div');
  divider.className = 'nv-researcher-divider nv-researcher-only';
  divider.textContent = 'Researcher panels';
  container.appendChild(divider);

  const analyticsSection = section('Signals', true);
  const analyticsHandle = mountAnalytics(analyticsSection);
  const analyticsDetach = analyticsHandle.attach(engine);
  container.appendChild(analyticsSection);

  const analyticsLongSection = section('Run analytics', true);
  const analyticsLongCleanup = mountAnalyticsPanel(analyticsLongSection, engine);
  container.appendChild(analyticsLongSection);

  const seasonalSection = section('Seasonal skill', true);
  const seasonalCleanup = mountSeasonalSkillPanel(seasonalSection, engine);
  container.appendChild(seasonalSection);

  const compareSection = section('Brain comparison', true);
  const radarCleanup = mountBrainRadar(compareSection, engine);
  const compareHandle = mountBrainComparison(compareSection, engine);
  compareHandle.setVisible(true);
  container.appendChild(compareSection);

  const techSection = section('Tech tree', true);
  const techCleanup = mountTechTreePanel(techSection, engine);
  container.appendChild(techSection);

  // v2 — HiveMindView no longer lives in the dashboard. It's mounted
  // permanently into the villageStrip above the map by main.ts so the
  // cross-village comparison stays in primary view at all times.
  // Stub cleanup kept here so the destructor signature is unchanged.
  const hiveCleanup = (): void => {};
  void mountHiveMindView; // intentionally unused — see main.ts mounting

  const rolesSection = section('Village roles', true);
  const rolesCleanup = mountRolesPanel(rolesSection, engine);
  container.appendChild(rolesSection);

  return () => {
    analyticsDetach();
    analyticsHandle.destroy();
    analyticsLongCleanup();
    inspectorCleanup();
    inspectorSelectionUnsub();
    compareHandle.destroy();
    hiveCleanup();
    techCleanup();
    chronicleCleanup();
    rolesCleanup();
    researchCleanup();
    forecastCleanup();
    radarCleanup();
    seasonalCleanup();
    container.remove();
  };

  function applyResearcherState(): void {
    if (researcherOn) {
      container.classList.add('nv-researcher-on');
      toggleBtn.textContent = 'Researcher view — on';
      toggleBtn.setAttribute('data-state', 'on');
    } else {
      container.classList.remove('nv-researcher-on');
      toggleBtn.textContent = 'Researcher view — off';
      toggleBtn.setAttribute('data-state', 'off');
    }
  }
}

function section(title: string, researcherOnly = false): HTMLElement {
  const el = document.createElement('div');
  el.className = 'nv-dashboard-section';
  if (researcherOnly) el.classList.add('nv-researcher-only');
  const h = document.createElement('h2');
  h.textContent = title;
  el.appendChild(h);
  return el;
}

function readResearcherState(): boolean {
  try {
    return localStorage.getItem(RESEARCHER_STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}
function writeResearcherState(on: boolean): void {
  try {
    localStorage.setItem(RESEARCHER_STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    /* private mode / quota — fail silently */
  }
}
