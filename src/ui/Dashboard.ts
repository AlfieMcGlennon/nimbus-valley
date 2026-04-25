// Dashboard — right rail composition. Stacks live analytics, the agent
// inspector (when an agent is selected), and the brain comparison table
// under a shared column with section headers.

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

  const chronicleSection = section('Valley Chronicle');
  const chronicleCleanup = mountChronicleLog(chronicleSection, chronicle);
  container.appendChild(chronicleSection);

  const researchSection = section('Research progress');
  const researchCleanup = mountResearchPanel(researchSection, engine);
  container.appendChild(researchSection);

  const forecastSection = section('Forecast skill');
  const forecastCleanup = mountForecastPanel(forecastSection, engine);
  container.appendChild(forecastSection);

  const analyticsSection = section('Signals');
  const analyticsHandle = mountAnalytics(analyticsSection);
  const analyticsDetach = analyticsHandle.attach(engine);
  container.appendChild(analyticsSection);

  // Long-running analytics — composite-skill-over-time chart with vertical
  // tier-unlock markers, per-variable breakdown, survival timeline. Lives in
  // its own dashboard section so it's available during play, not just at
  // game over.
  const analyticsLongSection = section('Run analytics');
  const analyticsLongCleanup = mountAnalyticsPanel(analyticsLongSection, engine);
  container.appendChild(analyticsLongSection);

  const seasonalSection = section('Seasonal skill');
  const seasonalCleanup = mountSeasonalSkillPanel(seasonalSection, engine);
  container.appendChild(seasonalSection);

  const inspectorSection = section('Inspect');
  inspectorSection.style.display = 'none';
  const inspectorCleanup = mountAgentInspector(inspectorSection, engine, selection);
  container.appendChild(inspectorSection);
  // Show the whole section only when an agent is selected — avoids the
  // empty "Inspect" header leaving a gap in the dashboard.
  const inspectorSelectionUnsub = selection.subscribe((id) => {
    inspectorSection.style.display = id === null ? 'none' : '';
  });

  const compareSection = section('Brain comparison');
  const radarCleanup = mountBrainRadar(compareSection, engine);
  const compareHandle = mountBrainComparison(compareSection, engine);
  compareHandle.setVisible(true);
  container.appendChild(compareSection);

  const techSection = section('Tech tree');
  const techCleanup = mountTechTreePanel(techSection, engine);
  container.appendChild(techSection);

  const hiveSection = section('Hive mind');
  const hiveCleanup = mountHiveMindView(hiveSection, engine);
  container.appendChild(hiveSection);

  const rolesSection = section('Village roles');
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
}

function section(title: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'nv-dashboard-section';
  const h = document.createElement('h2');
  h.textContent = title;
  el.appendChild(h);
  return el;
}
