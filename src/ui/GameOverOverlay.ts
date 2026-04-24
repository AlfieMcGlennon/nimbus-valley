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

    // Longest-lived biographies.
    const bios = makeSection('Notable villagers');
    const bioList = document.createElement('div');
    bioList.className = 'nv-gameover-bio';
    const longestDead = [...deaths].sort((a, b) => b.tick - a.tick).slice(0, 4);
    const longestAlive = engine
      .livingAgents()
      .map((a) => ({ a, tick: engine.tick, skill: engine.predictions.agentSkill(a.id) }))
      .slice(0, 4);
    const rows: { name: string; brain: string; meta: string }[] = [];
    for (const l of longestAlive) {
      rows.push({
        name: `${l.a.name} — still breathing`,
        brain: l.a.brain.type,
        meta:
          l.skill.samples > 0
            ? `T-MAE ${l.skill.meanTemperatureError.toFixed(2)}°C · Brier ${l.skill.brierMean.toFixed(2)}`
            : 'No predictions scored',
      });
    }
    for (const d of longestDead) {
      const a = engine.agents.get(d.agentId);
      const skill = a ? engine.predictions.agentSkill(d.agentId) : null;
      rows.push({
        name: `${d.name} — day ${d.day}`,
        brain: d.brainType,
        meta:
          skill && skill.samples > 0
            ? `T-MAE ${skill.meanTemperatureError.toFixed(2)}°C · ${d.cause}`
            : `${d.cause}`,
      });
    }
    for (const r of rows) {
      const n = document.createElement('div');
      n.className = 'name';
      n.textContent = r.name;
      const m = document.createElement('div');
      m.className = 'meta';
      m.textContent = `${r.brain} · ${r.meta}`;
      bioList.appendChild(n);
      bioList.appendChild(m);
    }
    if (rows.length === 0) {
      const empty = document.createElement('div');
      empty.textContent = '—';
      bioList.appendChild(empty);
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
    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.textContent = 'Export report';
    exportBtn.addEventListener('click', () =>
      exportReport(ev, deaths, history, milestones, engine),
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
    buttons.appendChild(exportBtn);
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
    samples: number;
  };
  const rows = new Map<string, Row>();
  for (const agent of engine.agents.values()) {
    const key = agent.brain.type;
    let row = rows.get(key);
    if (!row) {
      row = { type: key, total: 0, alive: 0, tMae: 0, brier: 0, samples: 0 };
      rows.set(key, row);
    }
    row.total++;
    if (agent.alive) row.alive++;
    const skill = engine.predictions.agentSkill(agent.id);
    if (skill.samples > 0) {
      row.tMae += skill.meanTemperatureError * skill.samples;
      row.brier += skill.brierMean * skill.samples;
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
  for (const h of ['Brain', 'Alive', 'T-MAE', 'Brier']) {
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

function exportReport(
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
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nimbus-valley-report-y${ev.year}-d${ev.gameDay}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
