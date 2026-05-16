// ScenarioSummary — end-of-scenario overlay with narrative + stats.
//
// Opens when:
//   - the user clicked "Skip to end" on a scenario card (fast-forward then
//     show summary)
//   - the scenario reaches its `totalYears` mark during normal Play
//   - the user clicks "Show summary" from the in-game toolbar
//
// Layout: full-viewport scrim with a card. Two stacked panes:
//   - Top:    a narrative paragraph (2–3 sentences) telling what happened
//   - Bottom: a stats grid with per-village state (alive, skill, food,
//             adaptation Δ, market net)
// Two CTAs at the bottom: "Run again" (re-runs same scenario new seed) and
// "Read the writeup" (opens the research-site essay in a new tab).

import {
  architecturePalette,
  architectureSigilSVG,
} from '@/data';
import type { BrainType } from '@/config';
import type { Community, SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

export interface ScenarioSummaryOptions {
  scenarioId: string;
  scenarioName: string;
  totalYears: number;
  onRunAgain?: () => void;
  onChangeScenario?: () => void;
  /** Research-site URL — when set, "Read the writeup" appears. */
  writeupUrl?: string;
}

interface VillageRow {
  community: Community;
  brain: BrainType | null;
  alive: number;
  total: number;
  finalSkill: number;
  initialSkill: number;
  adaptDelta: number;
  food: number;
}

function dominantBrainType(c: Community): BrainType | null {
  const counts = new Map<BrainType, number>();
  for (const a of c.allAgents()) {
    const t = a.brain.type;
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  let best: BrainType | null = null;
  let bestN = 0;
  for (const [t, n] of counts) {
    if (n > bestN) { best = t; bestN = n; }
  }
  return best;
}

/** Snapshot per-village state at the moment the summary opens. */
function collectVillageRows(engine: SimulationEngine, baselineSkills: Map<string, number>): VillageRow[] {
  const rows: VillageRow[] = [];
  for (const c of engine.communities.values()) {
    const brain = dominantBrainType(c);
    let skillSum = 0;
    let nPred = 0;
    for (const a of c.livingAgents()) {
      const s = engine.predictions.agentSkill(a.id);
      if (s.samples > 0) {
        skillSum += s.composite;
        nPred += 1;
      }
    }
    const finalSkill = nPred > 0 ? skillSum / nPred : 0;
    const initialSkill = baselineSkills.get(c.id) ?? finalSkill;
    rows.push({
      community: c,
      brain,
      alive: c.livingAgents().length,
      total: c.size,
      finalSkill,
      initialSkill,
      adaptDelta: finalSkill - initialSkill,
      food: c.shared.food,
    });
  }
  return rows;
}

/** Order rows so the "best adapter" surfaces first, "worst" last. */
function rankByAdaptation(rows: readonly VillageRow[]): VillageRow[] {
  return [...rows].sort((a, b) => b.adaptDelta - a.adaptDelta);
}

/** Per-scenario narrative — observational language, never prescriptive. */
function narrate(scenarioId: string, rows: readonly VillageRow[], engine: SimulationEngine): string {
  const ranked = rankByAdaptation(rows);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  if (!best || !worst) return 'No villages reported.';
  const bestName = best.brain ? architecturePalette(best.brain).shortName : best.community.name;
  const worstName = worst.brain ? architecturePalette(worst.brain).shortName : worst.community.name;
  const aliveLine = (r: VillageRow) => `${r.alive}/${r.total}`;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const signed = (v: number) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`;

  switch (scenarioId) {
    case 'calm_baseline': {
      const spread = best.finalSkill - worst.finalSkill;
      return [
        `Across five villages and ${engine.year} in-game years of stable weather, the architectures ended in nearly identical states.`,
        `${bestName} reached the highest forecast skill at ${pct(best.finalSkill)}; ${worstName} the lowest at ${pct(worst.finalSkill)} — a spread of just ${pct(spread)}.`,
        `Survival is within a handful across the board. This is what convergence looks like when there's nothing to adapt to.`,
      ].join(' ');
    }
    case 'single_sharp':
      return [
        `Two calm years, then a −5°C shock at year 3. ${bestName} adapted fastest, ending at ${pct(best.finalSkill)} skill — an adaptation Δ of ${signed(best.adaptDelta)}.`,
        `${worstName} adapted slowest at Δ ${signed(worst.adaptDelta)}; its survival held at ${aliveLine(worst)} but its forecasts stayed wrong.`,
        `This scenario rewards recovery speed more than raw survival.`,
      ].join(' ');
    case 'chained_triple':
      return [
        `Three shifts in 2.5 years — cold bias, drought, storm-surge, each before the previous adjustment fully settled.`,
        `${bestName} layered each adjustment, ending at ${pct(best.finalSkill)} (Δ ${signed(best.adaptDelta)}).`,
        `${worstName} adapted to the first shift but stalled on the next; its final state: ${aliveLine(worst)} alive, ${pct(worst.finalSkill)} skill (Δ ${signed(worst.adaptDelta)}).`,
      ].join(' ');
    case 'slow_drift':
      return [
        `A gradual −8°C cooling unfolded across three years — no sharp event, only the climatology baseline drifting.`,
        `${worstName}'s forecast skill moved from ${pct(worst.initialSkill)} to ${pct(worst.finalSkill)} (Δ ${signed(worst.adaptDelta)}) — its fixed prior was now wrong, and it could not update.`,
        `${bestName} re-fit continuously, ending at ${pct(best.finalSkill)} (Δ ${signed(best.adaptDelta)}).`,
      ].join(' ');
    case 'storm_cascade':
      return [
        `Heavy winds and doubled extreme rate for three years.`,
        `${worstName} lost ${worst.total - worst.alive}/${worst.total} villagers; ${bestName} held all ${best.total}.`,
        `The forecast skill range stayed tight (${pct(worst.finalSkill)}–${pct(best.finalSkill)}) but the survival range did not. Under sustained stress, survival is the divergence.`,
      ].join(' ');
    default:
      return [
        `After ${engine.year} in-game years, ${bestName} ended with the highest adaptation Δ (${signed(best.adaptDelta)}); ${worstName} the lowest (${signed(worst.adaptDelta)}).`,
        `Forecasts clustered between ${pct(worst.finalSkill)} and ${pct(best.finalSkill)}; outcomes diverged across survival and resources.`,
      ].join(' ');
  }
}

export function mountScenarioSummary(
  host: HTMLElement,
  engine: SimulationEngine,
  options: ScenarioSummaryOptions,
  baselineSkills: Map<string, number>,
): () => void {
  ensureStyles();
  const rows = collectVillageRows(engine, baselineSkills);
  const narrative = narrate(options.scenarioId, rows, engine);

  const scrim = document.createElement('div');
  scrim.className = 'nv-summary-scrim';

  const panel = document.createElement('div');
  panel.className = 'nv-summary-panel';
  scrim.appendChild(panel);

  // Eyebrow / scenario name
  const eyebrow = document.createElement('div');
  eyebrow.className = 'nv-summary-eyebrow';
  eyebrow.textContent = `End of run · ${options.scenarioName}`;
  panel.appendChild(eyebrow);

  const title = document.createElement('h2');
  title.className = 'nv-summary-title';
  title.textContent = 'What happened';
  panel.appendChild(title);

  // ── Narrative pane ─────────────────────────────────────────────────
  const narrativeEl = document.createElement('p');
  narrativeEl.className = 'nv-summary-narrative';
  narrativeEl.textContent = narrative;
  panel.appendChild(narrativeEl);

  // ── Stats pane ─────────────────────────────────────────────────────
  const statsHeader = document.createElement('div');
  statsHeader.className = 'nv-summary-stats-header';
  statsHeader.textContent = 'Per-village state at run end';
  panel.appendChild(statsHeader);

  const table = document.createElement('table');
  table.className = 'nv-summary-stats';
  const thead = document.createElement('thead');
  thead.innerHTML =
    '<tr>' +
      '<th></th>' +
      '<th>Architecture</th>' +
      '<th>Alive</th>' +
      '<th>Skill</th>' +
      '<th>Adapt Δ</th>' +
      '<th>Food</th>' +
    '</tr>';
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  for (const row of rankByAdaptation(rows)) {
    const tr = document.createElement('tr');
    const sigilCell = document.createElement('td');
    sigilCell.className = 'nv-summary-stat-sigil';
    if (row.brain) sigilCell.innerHTML = architectureSigilSVG(row.brain, 20);
    const archCell = document.createElement('td');
    archCell.className = 'nv-summary-stat-arch';
    archCell.textContent = row.brain ? architecturePalette(row.brain).shortName : '?';
    const aliveCell = document.createElement('td');
    aliveCell.textContent = `${row.alive}/${row.total}`;
    const skillCell = document.createElement('td');
    skillCell.textContent = `${Math.round(row.finalSkill * 100)}%`;
    const deltaCell = document.createElement('td');
    const dPct = row.adaptDelta * 100;
    deltaCell.textContent = `${dPct >= 0 ? '+' : ''}${dPct.toFixed(1)}%`;
    deltaCell.className =
      dPct > 0.5 ? 'nv-summary-delta-up'
      : dPct < -0.5 ? 'nv-summary-delta-down'
      : 'nv-summary-delta-flat';
    const foodCell = document.createElement('td');
    foodCell.textContent = row.food.toFixed(1);
    tr.appendChild(sigilCell);
    tr.appendChild(archCell);
    tr.appendChild(aliveCell);
    tr.appendChild(skillCell);
    tr.appendChild(deltaCell);
    tr.appendChild(foodCell);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  panel.appendChild(table);

  // ── Action row ─────────────────────────────────────────────────────
  const actions = document.createElement('div');
  actions.className = 'nv-summary-actions';
  if (options.onRunAgain) {
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'nv-summary-btn';
    again.textContent = 'Run again';
    again.addEventListener('click', () => {
      cleanup();
      options.onRunAgain?.();
    });
    actions.appendChild(again);
  }
  if (options.onChangeScenario) {
    const change = document.createElement('button');
    change.type = 'button';
    change.className = 'nv-summary-btn';
    change.textContent = 'Change scenario';
    change.addEventListener('click', () => {
      cleanup();
      options.onChangeScenario?.();
    });
    actions.appendChild(change);
  }
  if (options.writeupUrl) {
    const writeup = document.createElement('a');
    writeup.href = options.writeupUrl;
    writeup.target = '_blank';
    writeup.rel = 'noopener noreferrer';
    writeup.className = 'nv-summary-btn nv-summary-btn-primary';
    writeup.textContent = 'Read the writeup →';
    actions.appendChild(writeup);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'nv-summary-btn nv-summary-btn-quiet';
  close.textContent = 'Close';
  close.addEventListener('click', () => cleanup());
  actions.appendChild(close);
  panel.appendChild(actions);

  host.appendChild(scrim);

  const cleanup = (): void => {
    scrim.remove();
  };

  return cleanup;
}
