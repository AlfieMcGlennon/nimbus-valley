// RolesPanel — community role distribution as a pie chart + legend.
//
// Aggregates each living agent's RoleTracker share into a per-community
// distribution. Refreshes once per in-game day (every ticksPerDay ticks)
// since role labels move slowly. Renders SVG so it scales cleanly inside
// the dashboard's brass-trim section.

import {
  ROLE_COLOURS,
  ROLE_GLYPHS,
  ROLE_LABELS,
  ROLES,
  aggregateRoleShares,
  type Role,
  type SimulationEngine,
} from '@/simulation';

import { ensureStyles } from './styles';

const SIZE = 140; // pie diameter
const RADIUS = SIZE / 2;
const CENTRE = SIZE / 2;

export function mountRolesPanel(
  root: HTMLElement,
  engine: SimulationEngine,
): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-roles-panel';
  root.appendChild(container);

  const note = document.createElement('div');
  note.className = 'nv-roles-note';
  container.appendChild(note);

  const layout = document.createElement('div');
  layout.className = 'nv-roles-layout';
  container.appendChild(layout);

  const pie = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  pie.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
  pie.setAttribute('width', `${SIZE}`);
  pie.setAttribute('height', `${SIZE}`);
  pie.classList.add('nv-roles-pie');
  layout.appendChild(pie);

  const legend = document.createElement('div');
  legend.className = 'nv-roles-legend';
  layout.appendChild(legend);

  const render = (): void => {
    const living = engine.livingAgents();
    if (living.length === 0) {
      note.textContent = 'The valley is empty.';
      pie.innerHTML = '';
      legend.innerHTML = '';
      return;
    }
    const trackers = living.map((a) => a.roles);
    const shares = aggregateRoleShares(trackers);
    const total = Object.values(shares).reduce((s, v) => s + v, 0);
    if (total <= 0) {
      note.textContent = 'No actions recorded yet.';
      pie.innerHTML = '';
      legend.innerHTML = '';
      return;
    }
    note.textContent = `Across ${living.length} living villager${living.length === 1 ? '' : 's'}.`;
    drawPie(pie, shares);
    drawLegend(legend, shares, living.length);
  };

  // Refresh once a day — slow cadence keeps it cheap and legible.
  let tickCount = 0;
  const ticksPerDay = Math.max(1, engine.config.time.ticksPerDay);
  const unsubTick = engine.events.on('tick', () => {
    if (tickCount++ % ticksPerDay === 0) render();
  });
  // Also refresh whenever a role transition is announced — keeps the pie
  // honest after a crystallisation moment without waiting for the day flip.
  const unsubRole = engine.events.on('agent_role_assigned', () => render());

  render();

  return () => {
    unsubTick();
    unsubRole();
    container.remove();
  };
}

function drawPie(svg: SVGSVGElement, shares: Record<Role, number>): void {
  svg.innerHTML = '';
  // Background ring so a pie at 0% reads as an empty circle, not a void.
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  bg.setAttribute('cx', `${CENTRE}`);
  bg.setAttribute('cy', `${CENTRE}`);
  bg.setAttribute('r', `${RADIUS - 1}`);
  bg.setAttribute('fill', 'rgba(212, 162, 86, 0.08)');
  bg.setAttribute('stroke', 'rgba(212, 162, 86, 0.4)');
  bg.setAttribute('stroke-width', '0.8');
  svg.appendChild(bg);

  let angle = -Math.PI / 2; // start at 12 o'clock
  for (const role of ROLES) {
    const share = shares[role];
    if (share <= 0) continue;
    const sweep = share * Math.PI * 2;
    const path = pieSlice(CENTRE, CENTRE, RADIUS - 2, angle, angle + sweep);
    const slice = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    slice.setAttribute('d', path);
    slice.setAttribute('fill', ROLE_COLOURS[role]);
    slice.setAttribute('stroke', '#1a1612');
    slice.setAttribute('stroke-width', '0.8');
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = `${ROLE_LABELS[role]} — ${Math.round(share * 100)}%`;
    slice.appendChild(title);
    svg.appendChild(slice);
    angle += sweep;
  }
}

function drawLegend(
  root: HTMLElement,
  shares: Record<Role, number>,
  agentCount: number,
): void {
  root.innerHTML = '';
  // Sort biggest share first so the eye lands on the dominant roles. Skip
  // any role with no representation so the legend stays compact.
  const ordered = [...ROLES].sort((a, b) => shares[b] - shares[a]);
  for (const role of ordered) {
    const share = shares[role];
    if (share <= 0.005) continue;
    const row = document.createElement('div');
    row.className = 'nv-roles-legend-row';
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = ROLE_COLOURS[role];
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = `${ROLE_GLYPHS[role]} ${ROLE_LABELS[role]}`;
    const pct = document.createElement('span');
    pct.className = 'pct';
    pct.textContent = `${Math.round(share * 100)}%`;
    // Approximate per-role agent count for the title hint.
    const approx = Math.round(share * agentCount);
    row.title = `~${approx} ${approx === 1 ? 'villager' : 'villagers'}`;
    row.appendChild(swatch);
    row.appendChild(label);
    row.appendChild(pct);
    root.appendChild(row);
  }
}

function pieSlice(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const sx = cx + Math.cos(startAngle) * r;
  const sy = cy + Math.sin(startAngle) * r;
  const ex = cx + Math.cos(endAngle) * r;
  const ey = cy + Math.sin(endAngle) * r;
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  // Full-circle case — draw a complete circle as a closed arc rather than
  // letting the SVG path collapse on itself.
  if (Math.abs(endAngle - startAngle - Math.PI * 2) < 1e-3) {
    return `M ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} Z`;
  }
  return `M ${cx} ${cy} L ${sx} ${sy} A ${r} ${r} 0 ${largeArc} 1 ${ex} ${ey} Z`;
}
