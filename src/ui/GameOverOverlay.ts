// GameOverOverlay — full post-run report.
//
// Subscribes to game_over and, when it fires, opens a centred modal with:
//   - Title + reason + headline stats
//   - Cause breakdown list
//   - Longest-lived agents (biography cards with brain type + prediction skill)
//   - Brain-type comparison table
//   - Deaths-per-day sparkline (SVG bars)
//   - Population-over-time curve (SVG path)
//   - Key milestones list (spring planted, first house built, first forecast resolved, etc.)
//   - Export JSON button — downloads the summary to disk
//   - Restart (same config) and Change setup buttons
//
// The overlay opens on top of the shell — it is the only UI that blocks
// the canvas — and offers a clean return path to the start screen.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

const NODE_LABELS: Readonly<Record<string, string>> = {
  thermometer: 'Thermometer unlocked',
  precipwind: 'Rain gauge & anemometer unlocked',
  barometer: 'Barometer unlocked',
  station: 'Weather station unlocked',
  communication: 'Communication networks unlocked',
  circulation: 'Circulation charts unlocked',
  omniscience: 'Omniscience reached',
};
const TIER_LABELS: Readonly<Record<number, string>> = {
  1: 'Thermometer unlocked',
  2: 'Rain gauge & anemometer unlocked',
  3: 'Barometer unlocked',
  4: 'Weather station unlocked',
  5: 'Tier 5 research unlocked',
  6: 'Omniscience reached',
};

export interface GameOverCallbacks {
  onRestart: () => void;
  onChangeSetup: () => void;
}

interface DeathRow {
  tick: number;
  day: number;
  agentId: number;
  cause: string;
  name: string;
  brainType: string;
}

interface HistorySample {
  day: number;
  population: number;
  meanTemperatureMae: number;
}

export function mountGameOverOverlay(
  root: HTMLElement,
  engine: SimulationEngine,
  callbacks: GameOverCallbacks,
): () => void {
  ensureStyles();

  const scrim = document.createElement('div');
  scrim.className = 'nv-gameover-scrim';
  root.appendChild(scrim);

  const deaths: DeathRow[] = [];
  const history: HistorySample[] = [];
  const milestones: { day: number; label: string }[] = [];

  // ---- Data collection ----
  const unsubDied = engine.events.on('agent_died', (ev) => {
    const agent = engine.agents.get(ev.agentId);
    deaths.push({
      tick: ev.tick,
      day: Math.floor(ev.tick / Math.max(1, engine.config.time.ticksPerDay)),
      agentId: ev.agentId,
      cause: ev.cause,
      name: agent?.name ?? `Agent #${ev.agentId}`,
      brainType: agent?.brain.type ?? 'unknown',
    });
  });
  const unsubPlanted = engine.events.on('crop_planted', (ev) => {
    if (!milestones.some((m) => m.label === 'First crop planted')) {
      milestones.push({
        day: Math.floor(ev.tick / Math.max(1, engine.config.time.ticksPerDay)),
        label: 'First crop planted',
      });
    }
  });
  const unsubHarvested = engine.events.on('crop_harvested', (ev) => {
    if (!milestones.some((m) => m.label === 'First harvest')) {
      milestones.push({
        day: Math.floor(ev.tick / Math.max(1, engine.config.time.ticksPerDay)),
        label: 'First harvest',
      });
    }
  });
  const unsubBuilt = engine.events.on('building_placed', (ev) => {
    if (ev.kind !== 'house') return;
    const agentBuilt = ev.tick > 10;
    if (agentBuilt && !milestones.some((m) => m.label === 'First house built by a villager')) {
      milestones.push({
        day: Math.floor(ev.tick / Math.max(1, engine.config.time.ticksPerDay)),
        label: 'First house built by a villager',
      });
    }
  });
  const unsubTech = engine.events.on('tech_unlocked', (ev) => {
    // Prefer the node-specific label so communication and circulation
    // (both numeric tier 5) get distinct timeline entries.
    const label = (ev.node && NODE_LABELS[ev.node])
      ?? TIER_LABELS[ev.tier]
      ?? `Tier ${ev.tier} unlocked`;
    milestones.push({
      day: Math.floor(ev.tick / Math.max(1, engine.config.time.ticksPerDay)),
      label,
    });
  });
  // Sample population + mean prediction skill once per in-game day for the
  // post-mortem curves.
  let lastDay = -1;
  const unsubTick = engine.events.on('tick', (ev) => {
    if (ev.gameDay !== lastDay) {
      lastDay = ev.gameDay;
      const living = engine.livingAgents();
      let tmaeSum = 0;
      let tmaeN = 0;
      for (const a of living) {
        const skill = engine.predictions.agentSkill(a.id);
        if (skill.samples > 0) {
          tmaeSum += skill.meanTemperatureError;
          tmaeN += 1;
        }
      }
      history.push({
        day: ev.gameDay,
        population: living.length,
        meanTemperatureMae: tmaeN > 0 ? tmaeSum / tmaeN : 0,
      });
    }
  });

  const unsub = engine.events.on('game_over', (ev) => {
    renderSummary(ev);
    scrim.classList.add('visible');
  });

  // ---- Rendering ----
  const renderSummary = (ev: {
    reason: 'extinction' | 'player_ended' | 'victory';
    totalDeaths: number;
    gameDay: number;
    year: number;
    deathsByCause: Readonly<Partial<Record<string, number>>>;
  }): void => {
    scrim.innerHTML = '';

    const panel = document.createElement('div');
    panel.className = 'nv-gameover-panel';
    scrim.appendChild(panel);

    const eyebrow = document.createElement('div');
    eyebrow.className = 'nv-gameover-eyebrow';
    eyebrow.textContent =
      ev.reason === 'victory'
        ? 'The sky is known'
        : ev.reason === 'player_ended'
          ? 'Season concluded'
          : 'The village has fallen';
    panel.appendChild(eyebrow);

    const title = document.createElement('h1');
    title.className = 'nv-gameover-title';
    title.textContent =
      ev.reason === 'victory'
        ? 'Weather, measured.'
        : ev.reason === 'player_ended'
          ? 'A report from the field'
          : 'And the sky remained';
    panel.appendChild(title);

    const sub = document.createElement('div');
    sub.className = 'nv-gameover-sub';
    const dur = `Year ${ev.year}, day ${ev.gameDay}`;
    const losses =
      ev.totalDeaths > 0
        ? `${ev.totalDeaths} ${ev.totalDeaths === 1 ? 'soul' : 'souls'} lost · ${dur}`
        : `No one lost · ${dur}`;
    sub.textContent = losses;
    panel.appendChild(sub);

    // ---- Grid of sections ----
    const grid = document.createElement('div');
    grid.className = 'nv-gameover-grid';
    panel.appendChild(grid);

    // Cause breakdown.
    const causes = makeSection('Cause of death');
    const causeList = document.createElement('ul');
    causeList.className = 'nv-gameover-causes';
    const entries = Object.entries(ev.deathsByCause)
      .filter(([, n]) => (n ?? 0) > 0)
      .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
    if (entries.length === 0) {
      const li = document.createElement('li');
      li.textContent = 'None.';
      causeList.appendChild(li);
    } else {
      for (const [cause, n] of entries) {
        const li = document.createElement('li');
        li.textContent = `${n} ${cause}`;
        causeList.appendChild(li);
      }
    }
    causes.appendChild(causeList);
    grid.appendChild(causes);

    // Notable villagers — two lists: longest-lived and best forecasters.
    const bios = makeSection('Notable villagers');
    const bioList = document.createElement('div');
    bioList.className = 'nv-gameover-bio';
    const { longest, forecasters } = notableVillagers(engine, deaths);

    const addHeading = (text: string): void => {
      const h = document.createElement('div');
      h.className = 'nv-gameover-bio-heading';
      h.textContent = text;
      bioList.appendChild(h);
    };

    const addRow = (name: string, meta: string): void => {
      const n = document.createElement('div');
      n.className = 'name';
      n.textContent = name;
      const m = document.createElement('div');
      m.className = 'meta';
      m.textContent = meta;
      bioList.appendChild(n);
      bioList.appendChild(m);
    };

    if (longest.length > 0) {
      addHeading('Longest-lived');
      for (const l of longest) addRow(l.name, l.meta);
    }
    if (forecasters.length > 0) {
      addHeading('Best forecasters');
      for (const f of forecasters) addRow(f.name, f.meta);
    }
    if (longest.length === 0 && forecasters.length === 0) {
      addRow('—', '');
    }
    bios.appendChild(bioList);
    grid.appendChild(bios);

    // Brain comparison table.
    const brainSection = makeSection('Brain-type comparison');
    brainSection.appendChild(renderBrainTable(engine));
    grid.appendChild(brainSection);

    // Milestones.
    const ms = makeSection('Milestones');
    const msList = document.createElement('ul');
    msList.className = 'nv-gameover-milestone';
    const sorted = [...milestones].sort((a, b) => a.day - b.day);
    if (sorted.length === 0) {
      const li = document.createElement('li');
      li.textContent = 'No milestones recorded.';
      msList.appendChild(li);
    } else {
      for (const m of sorted) {
        const li = document.createElement('li');
        li.textContent = `Day ${m.day} · ${m.label}`;
        msList.appendChild(li);
      }
    }
    ms.appendChild(msList);
    grid.appendChild(ms);

    // Deaths-per-day sparkline (full-width).
    if (deaths.length > 0) {
      const full = makeSection('Deaths per day');
      full.classList.add('nv-gameover-full');
      const spark = document.createElement('div');
      spark.className = 'nv-gameover-spark';
      const maxDay = deaths.reduce((m, d) => (d.day > m ? d.day : m), 0);
      const perDay: number[] = new Array(maxDay + 1).fill(0);
      for (const d of deaths) perDay[d.day] = (perDay[d.day] ?? 0) + 1;
      const peak = perDay.reduce((m, n) => (n > m ? n : m), 0) || 1;
      for (let i = 0; i < perDay.length; i++) {
        const bar = document.createElement('span');
        bar.className = 'nv-gameover-bar';
        bar.style.height = `${(perDay[i]! / peak) * 48 + 2}px`;
        bar.title = `Day ${i}: ${perDay[i]}`;
        spark.appendChild(bar);
      }
      full.appendChild(spark);
      grid.appendChild(full);
    }

    // Population / prediction skill curves.
    if (history.length > 1) {
      const full = makeSection('Population & prediction skill over time');
      full.classList.add('nv-gameover-full');
      full.appendChild(renderHistoryChart(history));
      grid.appendChild(full);
    }

    // Buttons.
    const buttons = document.createElement('div');
    buttons.className = 'nv-gameover-buttons';
    const exportJsonBtn = document.createElement('button');
    exportJsonBtn.type = 'button';
    exportJsonBtn.textContent = 'Export JSON';
    exportJsonBtn.addEventListener('click', () =>
      exportReportJson(ev, deaths, history, milestones, engine),
    );
    const exportMdBtn = document.createElement('button');
    exportMdBtn.type = 'button';
    exportMdBtn.textContent = 'Export Chronicle (Markdown)';
    exportMdBtn.addEventListener('click', () =>
      exportReportMarkdown(ev, deaths, history, milestones, engine),
    );
    const change = document.createElement('button');
    change.type = 'button';
    change.textContent = 'Change setup';
    change.addEventListener('click', () => {
      scrim.classList.remove('visible');
      callbacks.onChangeSetup();
    });
    const restart = document.createElement('button');
    restart.type = 'button';
    restart.textContent = 'Play again';
    restart.className = 'primary';
    restart.addEventListener('click', () => {
      scrim.classList.remove('visible');
      callbacks.onRestart();
    });
    buttons.appendChild(exportMdBtn);
    buttons.appendChild(exportJsonBtn);
    buttons.appendChild(change);
    buttons.appendChild(restart);
    panel.appendChild(buttons);
  };

  return () => {
    unsub();
    unsubDied();
    unsubTick();
    unsubPlanted();
    unsubHarvested();
    unsubBuilt();
    unsubTech();
    scrim.remove();
  };
}

function makeSection(title: string): HTMLElement {
  const el = document.createElement('div');
  const h = document.createElement('h2');
  h.textContent = title;
  el.appendChild(h);
  return el;
}

function renderBrainTable(engine: SimulationEngine): HTMLElement {
  type Row = {
    type: string;
    total: number;
    alive: number;
    tMae: number;
    brier: number;
    composite: number;
    samples: number;
  };
  const rows = new Map<string, Row>();
  for (const agent of engine.agents.values()) {
    const key = agent.brain.type;
    let row = rows.get(key);
    if (!row) {
      row = { type: key, total: 0, alive: 0, tMae: 0, brier: 0, composite: 0, samples: 0 };
      rows.set(key, row);
    }
    row.total++;
    if (agent.alive) row.alive++;
    const skill = engine.predictions.agentSkill(agent.id);
    if (skill.samples > 0) {
      row.tMae += skill.meanTemperatureError * skill.samples;
      row.brier += skill.brierMean * skill.samples;
      row.composite += skill.composite * skill.samples;
      row.samples += skill.samples;
    }
  }
  const table = document.createElement('table');
  table.className = 'nv-compare-table';
  table.style.width = '100%';
  table.style.borderCollapse = 'collapse';
  table.style.fontFamily = 'var(--nv-font-mono)';
  table.style.fontSize = '11px';
  const head = document.createElement('tr');
  for (const h of ['Brain', 'Alive', 'Skill', 'T-MAE', 'Brier']) {
    const th = document.createElement('th');
    th.textContent = h;
    th.style.padding = '4px 8px';
    th.style.textAlign = 'left';
    th.style.color = 'var(--nv-ink-dim)';
    th.style.textTransform = 'uppercase';
    th.style.fontSize = '9.5px';
    th.style.letterSpacing = '0.08em';
    th.style.borderBottom = '1px solid var(--nv-hair)';
    head.appendChild(th);
  }
  table.appendChild(head);
  const sorted = [...rows.values()].sort((a, b) => a.type.localeCompare(b.type));
  for (const row of sorted) {
    const tr = document.createElement('tr');
    const td = (text: string, numeric = false): HTMLElement => {
      const c = document.createElement('td');
      c.textContent = text;
      c.style.padding = '4px 8px';
      c.style.borderBottom = '1px solid var(--nv-hair)';
      if (numeric) {
        c.style.textAlign = 'right';
        c.style.color = 'var(--nv-ink-soft)';
      }
      return c;
    };
    tr.appendChild(td(row.type));
    tr.appendChild(td(`${row.alive}/${row.total}`, true));
    tr.appendChild(td(
      row.samples > 0 ? `${Math.round((row.composite / row.samples) * 100)}%` : '—',
      true,
    ));
    tr.appendChild(td(row.samples > 0 ? (row.tMae / row.samples).toFixed(2) : '—', true));
    tr.appendChild(td(row.samples > 0 ? (row.brier / row.samples).toFixed(3) : '—', true));
    table.appendChild(tr);
  }
  return table;
}

function renderHistoryChart(history: HistorySample[]): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
  svg.classList.add('nv-gameover-chart');
  svg.setAttribute('viewBox', '0 0 100 30');
  svg.setAttribute('preserveAspectRatio', 'none');

  const maxPop = history.reduce((m, h) => (h.population > m ? h.population : m), 1);
  const maxMae = history.reduce((m, h) => (h.meanTemperatureMae > m ? h.meanTemperatureMae : m), 1);
  const step = 100 / Math.max(1, history.length - 1);

  const popPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  let popD = '';
  for (let i = 0; i < history.length; i++) {
    const x = i * step;
    const y = 28 - (history[i]!.population / maxPop) * 24;
    popD += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)} `;
  }
  popPath.setAttribute('d', popD);
  popPath.setAttribute('stroke', 'var(--nv-brass-bright)');
  popPath.setAttribute('fill', 'none');
  popPath.setAttribute('stroke-width', '1');

  const maePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  let maeD = '';
  for (let i = 0; i < history.length; i++) {
    const x = i * step;
    const y = 28 - (history[i]!.meanTemperatureMae / Math.max(1, maxMae)) * 24;
    maeD += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)} `;
  }
  maePath.setAttribute('d', maeD);
  maePath.setAttribute('stroke', 'var(--nv-frost)');
  maePath.setAttribute('fill', 'none');
  maePath.setAttribute('stroke-width', '0.8');
  maePath.setAttribute('stroke-dasharray', '1.5 1.5');

  svg.appendChild(popPath);
  svg.appendChild(maePath);
  return svg;
}

function exportReportJson(
  ev: { reason: string; totalDeaths: number; gameDay: number; year: number; deathsByCause: Readonly<Partial<Record<string, number>>> },
  deaths: readonly DeathRow[],
  history: readonly HistorySample[],
  milestones: readonly { day: number; label: string }[],
  engine: SimulationEngine,
): void {
  const report = {
    summary: {
      reason: ev.reason,
      totalDeaths: ev.totalDeaths,
      endGameDay: ev.gameDay,
      endYear: ev.year,
      deathsByCause: ev.deathsByCause,
    },
    deaths,
    history,
    milestones,
    brains: [...engine.agents.values()].map((a) => ({
      id: a.id,
      name: a.name,
      archetype: a.archetype,
      brainType: a.brain.type,
      alive: a.alive,
      skill: engine.predictions.agentSkill(a.id),
    })),
    config: engine.config,
  };
  downloadBlob(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
    `nimbus-valley-report-y${ev.year}-d${ev.gameDay}.json`,
  );
}

function exportReportMarkdown(
  ev: { reason: string; totalDeaths: number; gameDay: number; year: number; deathsByCause: Readonly<Partial<Record<string, number>>> },
  deaths: readonly DeathRow[],
  history: readonly HistorySample[],
  milestones: readonly { day: number; label: string }[],
  engine: SimulationEngine,
): void {
  const md = buildMarkdownReport(ev, deaths, history, milestones, engine);
  downloadBlob(
    new Blob([md], { type: 'text/markdown;charset=utf-8' }),
    `nimbus-valley-chronicle-y${ev.year}-d${ev.gameDay}.md`,
  );
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Builds a human-readable Markdown "Chronicle of the Valley" — the narrative
 * counterpart to the JSON export. Structured for a reader who never saw the
 * simulation: headline, summary, fallen, brain comparison, notable villagers,
 * milestones, and a one-paragraph skill-evolution narrative.
 */
function buildMarkdownReport(
  ev: { reason: string; totalDeaths: number; gameDay: number; year: number; deathsByCause: Readonly<Partial<Record<string, number>>> },
  deaths: readonly DeathRow[],
  history: readonly HistorySample[],
  milestones: readonly { day: number; label: string }[],
  engine: SimulationEngine,
): string {
  const lines: string[] = [];
  const seed = engine.config.world.seed;
  const totalAgents = engine.agents.size;
  const aliveAgents = engine.livingAgents().length;

  // ---- Header ----
  lines.push(`# The Valley of ${seed}: A Chronicle`);
  lines.push('');
  const reasonLine =
    ev.reason === 'victory'
      ? `*Year ${ev.year}, Day ${ev.gameDay}. The valley has mastered the sky.*`
      : ev.reason === 'player_ended'
      ? `*Year ${ev.year}, Day ${ev.gameDay}. The watchers set down their instruments.*`
      : `*Year ${ev.year}, Day ${ev.gameDay}. The valley has fallen silent.*`;
  lines.push(reasonLine);
  lines.push('');

  // ---- Summary paragraph ----
  const winters = Math.max(0, ev.year - 1);
  const harvestCount = milestones.filter((m) => m.label === 'First harvest').length;
  lines.push('## Summary');
  lines.push('');
  lines.push(
    `Over ${prettyYears(ev.year, ev.gameDay, engine.config.time.daysPerSeason)}, the village of ${totalAgents} souls faced ${winters} winter${winters === 1 ? '' : 's'}. ${ev.totalDeaths} were lost${harvestCount > 0 ? `, ${harvestCount > 1 ? 'many' : 'one'} harvest${harvestCount > 1 ? 's' : ''} brought in` : ''}, and ${aliveAgents} remain breathing at the close.`,
  );
  lines.push('');

  // ---- The Fallen ----
  if (deaths.length > 0) {
    lines.push('## The Fallen');
    lines.push('');
    const sortedDeaths = [...deaths].sort((a, b) => a.tick - b.tick);
    for (const d of sortedDeaths) {
      const agent = engine.agents.get(d.agentId);
      const skill = agent ? engine.predictions.agentSkill(d.agentId) : null;
      const brainTag = d.brainType !== 'rule_based' ? ` (${d.brainType})` : '';
      const skillTag =
        skill && skill.samples > 8
          ? ` Their forecasts carried a T-MAE of ${skill.meanTemperatureError.toFixed(2)}°C over ${skill.samples} readings.`
          : '';
      lines.push(
        `- **${d.name}**${brainTag} — lost to ${d.cause} on Day ${d.day}. Survived ${d.day} days.${skillTag}`,
      );
    }
    lines.push('');
  }

  // ---- Brain comparison ----
  const brainSummary = summariseBrains(engine);
  if (brainSummary.rows.length > 0) {
    lines.push('## Brain-type comparison');
    lines.push('');
    lines.push('| Brain | Alive | Skill | T-MAE (°C) | Brier | Samples |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
    for (const r of brainSummary.rows) {
      const tMae = r.samples > 0 ? (r.tMae / r.samples).toFixed(2) : '—';
      const brier = r.samples > 0 ? (r.brier / r.samples).toFixed(3) : '—';
      const skill = r.samples > 0 ? `${Math.round((r.composite / r.samples) * 100)}%` : '—';
      lines.push(`| ${r.type} | ${r.alive}/${r.total} | ${skill} | ${tMae} | ${brier} | ${r.samples} |`);
    }
    lines.push('');
    if (brainSummary.analysis) {
      lines.push(`**Analysis.** ${brainSummary.analysis}`);
      lines.push('');
    }
  }

  // ---- Notable villagers ----
  const { longest, forecasters } = notableVillagers(engine, deaths);
  if (longest.length > 0 || forecasters.length > 0) {
    lines.push('## Notable villagers');
    lines.push('');
    if (longest.length > 0) {
      lines.push('### Longest-lived');
      for (const l of longest) lines.push(`- **${l.name}** — ${l.meta}`);
      lines.push('');
    }
    if (forecasters.length > 0) {
      lines.push('### Best forecasters');
      for (const f of forecasters) lines.push(`- **${f.name}** — ${f.meta}`);
      lines.push('');
    }
  }

  // ---- Milestones ----
  const milestonesSorted = [...milestones].sort((a, b) => a.day - b.day);
  if (milestonesSorted.length > 0) {
    lines.push('## Key milestones');
    lines.push('');
    for (const m of milestonesSorted) {
      lines.push(`- **Day ${m.day}** — ${m.label}.`);
    }
    lines.push('');
  }

  // ---- Prediction-skill evolution narrative ----
  if (history.length > 2) {
    const withSkill = history.filter((h) => h.meanTemperatureMae > 0);
    if (withSkill.length >= 2) {
      const first = withSkill[0]!;
      const last = withSkill[withSkill.length - 1]!;
      const improved = last.meanTemperatureMae < first.meanTemperatureMae;
      lines.push('## Prediction skill over time');
      lines.push('');
      if (improved) {
        lines.push(
          `The village's mean temperature error fell from ${first.meanTemperatureMae.toFixed(2)}°C around Day ${first.day} to ${last.meanTemperatureMae.toFixed(2)}°C by the end — a quiet, steady sharpening of the sky's reading.`,
        );
      } else {
        lines.push(
          `The village's mean temperature error sat around ${avgMae(withSkill).toFixed(2)}°C across the run — forecasts did not converge before the chronicle closed.`,
        );
      }
      lines.push('');
    }
  }

  // ---- Footer ----
  lines.push('---');
  lines.push('*Exported from Nimbus Valley.*');
  return lines.join('\n');
}

function prettyYears(year: number, gameDay: number, daysPerSeason: number): string {
  const daysPerYear = Math.max(1, daysPerSeason * 4);
  const totalDays = (year - 1) * daysPerYear + (gameDay % daysPerYear);
  if (totalDays < daysPerYear) return `${totalDays} days`;
  const years = totalDays / daysPerYear;
  if (years < 2) return `a little over a year`;
  return `${years.toFixed(1)} years`;
}

function avgMae(history: readonly HistorySample[]): number {
  let sum = 0;
  let n = 0;
  for (const h of history) {
    if (h.meanTemperatureMae > 0) {
      sum += h.meanTemperatureMae;
      n++;
    }
  }
  return n > 0 ? sum / n : 0;
}

interface BrainRow {
  type: string;
  total: number;
  alive: number;
  tMae: number;
  brier: number;
  composite: number;
  samples: number;
}

function summariseBrains(engine: SimulationEngine): {
  rows: BrainRow[];
  analysis: string;
} {
  const rows = new Map<string, BrainRow>();
  for (const agent of engine.agents.values()) {
    const key = agent.brain.type;
    let row = rows.get(key);
    if (!row) {
      row = { type: key, total: 0, alive: 0, tMae: 0, brier: 0, composite: 0, samples: 0 };
      rows.set(key, row);
    }
    row.total++;
    if (agent.alive) row.alive++;
    const skill = engine.predictions.agentSkill(agent.id);
    if (skill.samples > 0) {
      row.tMae += skill.meanTemperatureError * skill.samples;
      row.brier += skill.brierMean * skill.samples;
      row.composite += skill.composite * skill.samples;
      row.samples += skill.samples;
    }
  }
  const list = [...rows.values()].sort((a, b) => a.type.localeCompare(b.type));
  // ---- One-sentence analysis comparing types ----
  const hasMultiple = list.length > 1;
  let analysis = '';
  if (hasMultiple) {
    // Most resilient — highest alive/total ratio.
    const resilient = [...list].sort((a, b) => (b.alive / Math.max(1, b.total)) - (a.alive / Math.max(1, a.total)))[0]!;
    // Best forecaster — highest composite skill with meaningful samples.
    const withSamples = list.filter((r) => r.samples > 10);
    const bestForecaster = withSamples.length > 0
      ? [...withSamples].sort((a, b) => (b.composite / Math.max(1, b.samples)) - (a.composite / Math.max(1, a.samples)))[0]!
      : null;
    const resPct = Math.round((resilient.alive / Math.max(1, resilient.total)) * 100);
    const bestSkill = bestForecaster
      ? Math.round((bestForecaster.composite / Math.max(1, bestForecaster.samples)) * 100)
      : null;
    if (bestForecaster && bestForecaster.type !== resilient.type) {
      analysis = `${resilient.type} agents proved the most resilient (${resPct}% survived), while ${bestForecaster.type} agents showed the strongest composite forecast skill (${bestSkill}%).`;
    } else if (bestForecaster) {
      analysis = `${resilient.type} agents dominated both survival (${resPct}% alive) and forecasting (skill ${bestSkill}%).`;
    } else {
      analysis = `${resilient.type} agents dominated survival (${resPct}% alive); no brain type accumulated enough forecasts for a skill verdict.`;
    }
  }
  return { rows: list, analysis };
}

/** Top-3 longest-lived + top-3 best forecasters. Both are returned ready for UI rendering. */
function notableVillagers(
  engine: SimulationEngine,
  deaths: readonly DeathRow[],
): {
  longest: { name: string; meta: string }[];
  forecasters: { name: string; meta: string }[];
} {
  // Longest-lived: alive count as (current game day); dead count as (death day).
  const daysNow = Math.floor(engine.tick / Math.max(1, engine.config.time.ticksPerDay));
  const candidates: { agentId: number; days: number; alive: boolean }[] = [];
  for (const a of engine.agents.values()) {
    if (a.alive) candidates.push({ agentId: a.id, days: daysNow, alive: true });
  }
  for (const d of deaths) {
    candidates.push({ agentId: d.agentId, days: d.day, alive: false });
  }
  candidates.sort((a, b) => b.days - a.days);
  const longest = candidates.slice(0, 3).map((c) => {
    const a = engine.agents.get(c.agentId);
    const name = a?.name ?? `Agent #${c.agentId}`;
    const brain = a?.brain.type ?? 'unknown';
    const meta = c.alive
      ? `still breathing at Day ${c.days} · ${brain}`
      : `survived ${c.days} days · ${brain}`;
    return { name, meta };
  });

  // Best forecasters: any agent alive or dead, min 10 samples, ranked by lowest T-MAE.
  type ForecastRow = { id: number; name: string; mae: number; samples: number; brain: string; alive: boolean };
  const forecastRows: ForecastRow[] = [];
  for (const a of engine.agents.values()) {
    const skill = engine.predictions.agentSkill(a.id);
    if (skill.samples >= 10) {
      forecastRows.push({
        id: a.id,
        name: a.name,
        mae: skill.meanTemperatureError,
        samples: skill.samples,
        brain: a.brain.type,
        alive: a.alive,
      });
    }
  }
  forecastRows.sort((a, b) => a.mae - b.mae);
  const forecasters = forecastRows.slice(0, 3).map((r) => ({
    name: r.name,
    meta: `T-MAE ${r.mae.toFixed(2)}°C over ${r.samples} forecasts · ${r.brain}${r.alive ? '' : ' (fallen)'}`,
  }));

  return { longest, forecasters };
}
