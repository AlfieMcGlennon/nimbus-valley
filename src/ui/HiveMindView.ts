// HiveMindView — cross-community snapshot embedded in the dashboard rail.
//
// Shows, per community, the current tech tier, alive/total, mean
// prediction skill (T-MAE and Brier), and whether independent villages
// are converging on similar skill curves.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

export function mountHiveMindView(host: HTMLElement, engine: SimulationEngine): () => void {
  ensureStyles();

  const section = document.createElement('div');
  section.className = 'nv-hivemind';
  host.appendChild(section);

  const table = document.createElement('table');
  table.style.width = '100%';
  table.style.borderCollapse = 'collapse';
  table.style.fontFamily = 'var(--nv-font-mono)';
  table.style.fontSize = '10.5px';
  section.appendChild(table);

  const render = (): void => {
    // Only show when there's more than one community.
    if (engine.communities.size < 2) {
      section.style.display = 'none';
      return;
    }
    section.style.display = '';
    table.innerHTML = '';
    const head = document.createElement('tr');
    for (const h of ['Village', 'Pop', 'Tier', 'Skill', 'T-MAE']) {
      const th = document.createElement('th');
      th.textContent = h;
      th.style.padding = '4px 6px';
      th.style.textAlign = 'left';
      th.style.color = 'var(--nv-ink-dim)';
      th.style.textTransform = 'uppercase';
      th.style.fontSize = '9.5px';
      th.style.letterSpacing = '0.08em';
      th.style.borderBottom = '1px solid var(--nv-hair)';
      head.appendChild(th);
    }
    table.appendChild(head);
    for (const c of engine.communities.values()) {
      const tr = document.createElement('tr');
      const living = c.livingAgents();
      let tmaeSum = 0;
      let compSum = 0;
      let n = 0;
      for (const a of living) {
        const s = engine.predictions.agentSkill(a.id);
        if (s.samples > 0) {
          tmaeSum += s.meanTemperatureError;
          compSum += s.composite;
          n++;
        }
      }
      const tMae = n > 0 ? (tmaeSum / n).toFixed(2) : '—';
      const skill = n > 0 ? `${Math.round((compSum / n) * 100)}%` : '—';
      const td = (text: string): HTMLElement => {
        const c = document.createElement('td');
        c.textContent = text;
        c.style.padding = '4px 6px';
        c.style.borderBottom = '1px solid var(--nv-hair)';
        c.style.color = 'var(--nv-ink-soft)';
        return c;
      };
      tr.appendChild(td(c.name));
      tr.appendChild(td(`${living.length}/${c.size}`));
      tr.appendChild(td(String(c.research.currentTier)));
      tr.appendChild(td(skill));
      tr.appendChild(td(tMae));
      table.appendChild(tr);
    }
  };

  let tickCount = 0;
  const unsub = engine.events.on('tick', () => {
    if (tickCount++ % 40 === 0) render();
  });
  render();

  return () => {
    unsub();
    section.remove();
  };
}
