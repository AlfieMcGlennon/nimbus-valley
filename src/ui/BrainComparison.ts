// BrainComparison — side-by-side performance metrics across brain types.
//
// For each distinct brain type active in the sim the panel shows:
//   - number of living agents
//   - survival rate across all agents of that type
//   - average prediction skill (T-MAE, Brier) across agents
//   - total deaths split by cause (optional)
//
// Updates on every tick event. Hidden when fewer than 2 brain types are
// present to keep the screen uncluttered in Phase 1B-style single-brain runs.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

export interface BrainComparisonHandle {
  destroy: () => void;
  setVisible: (visible: boolean) => void;
  isVisible: () => boolean;
}

export function mountBrainComparison(
  root: HTMLElement,
  engine: SimulationEngine,
): BrainComparisonHandle {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-panel nv-compare';
  container.style.display = 'none';
  let forceVisible = false;

  // NB: no heading here — the Dashboard wraps this in a section with its
  // own "Brain comparison" h2. A duplicate header was the playtest bug.
  const table = document.createElement('table');
  container.appendChild(table);

  root.appendChild(container);

  const render = (): void => {
    type Row = {
      type: string;
      alive: number;
      total: number;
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
        row = { type: key, alive: 0, total: 0, tMae: 0, brier: 0, composite: 0, samples: 0 };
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

    if (rows.size < 2 && !forceVisible) {
      container.style.display = 'none';
      return;
    }
    container.style.display = 'block';

    table.innerHTML = '';
    const thead = document.createElement('tr');
    for (const h of ['Brain', 'Alive', 'Skill', 'T-MAE', 'Brier']) {
      const th = document.createElement('th');
      th.textContent = h;
      thead.appendChild(th);
    }
    table.appendChild(thead);

    const sorted = [...rows.values()].sort((a, b) => a.type.localeCompare(b.type));
    for (const row of sorted) {
      const tr = document.createElement('tr');
      const tType = document.createElement('td');
      tType.textContent = row.type;
      const tAlive = document.createElement('td');
      tAlive.className = 'num';
      tAlive.textContent = `${row.alive}/${row.total}`;
      const tComposite = document.createElement('td');
      tComposite.className = 'num';
      tComposite.textContent =
        row.samples > 0 ? ((row.composite / row.samples) * 100).toFixed(0) + '%' : '—';
      const tMae = document.createElement('td');
      tMae.className = 'num';
      tMae.textContent =
        row.samples > 0 ? (row.tMae / row.samples).toFixed(2) : '—';
      const tBrier = document.createElement('td');
      tBrier.className = 'num';
      tBrier.textContent =
        row.samples > 0 ? (row.brier / row.samples).toFixed(3) : '—';
      tr.appendChild(tType);
      tr.appendChild(tAlive);
      tr.appendChild(tComposite);
      tr.appendChild(tMae);
      tr.appendChild(tBrier);
      table.appendChild(tr);
    }
  };

  // Throttle to once per 20 ticks — the comparison is slow-moving.
  let tickCount = 0;
  const unsub = engine.events.on('tick', () => {
    if (tickCount++ % 20 === 0) render();
  });
  render();

  return {
    destroy: () => {
      unsub();
      container.remove();
    },
    setVisible: (visible: boolean) => {
      forceVisible = visible;
      render();
    },
    isVisible: () => container.style.display === 'block',
  };
}
