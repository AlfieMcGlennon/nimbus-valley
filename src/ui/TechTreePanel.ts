// TechTreePanel — visual ladder of the six research tiers in the dashboard.
//
// Shows each tier with its name, instrument, grant, a pip that fills as the
// community unlocks it, and a progress bar on the next-to-unlock tier.
// When multiple communities exist, the panel shows the "lead" community
// (highest tier, tiebreak on progress); HiveMindView handles cross-community
// comparison.

import type { Community, SimulationEngine } from '@/simulation';
import { TIER_COST_TICKS, TIER_META, type TechTier } from '@/simulation';

import { ensureStyles } from './styles';

export function mountTechTreePanel(host: HTMLElement, engine: SimulationEngine): () => void {
  ensureStyles();

  const root = document.createElement('div');
  root.className = 'nv-techtree';
  host.appendChild(root);

  const ladder = document.createElement('ol');
  ladder.className = 'nv-techtree-ladder';
  root.appendChild(ladder);

  // Cache row elements so per-tick updates are cheap.
  const rows: Array<{
    li: HTMLElement;
    pip: HTMLElement;
    bar: HTMLElement;
    barFill: HTMLElement;
    pct: HTMLElement;
  }> = [];
  for (let t = 0 as TechTier; t <= 6; t = (t + 1) as TechTier) {
    const meta = TIER_META[t];
    const li = document.createElement('li');
    li.className = 'nv-techtree-row';
    li.dataset.tier = String(t);

    const pip = document.createElement('span');
    pip.className = 'nv-techtree-pip';
    li.appendChild(pip);

    const body = document.createElement('div');
    body.className = 'nv-techtree-body';

    const nameRow = document.createElement('div');
    nameRow.className = 'nv-techtree-name-row';
    const name = document.createElement('span');
    name.className = 'nv-techtree-name';
    name.textContent = meta.name;
    const tierTag = document.createElement('span');
    tierTag.className = 'nv-techtree-tag';
    tierTag.textContent = `T${t}`;
    nameRow.appendChild(tierTag);
    nameRow.appendChild(name);
    body.appendChild(nameRow);

    const desc = document.createElement('div');
    desc.className = 'nv-techtree-desc';
    desc.textContent = meta.grants;
    body.appendChild(desc);

    // Progress bar — only rendered on the currently-accruing tier.
    const bar = document.createElement('div');
    bar.className = 'nv-techtree-bar';
    bar.style.display = 'none';
    const barFill = document.createElement('div');
    barFill.className = 'nv-techtree-bar-fill';
    bar.appendChild(barFill);
    body.appendChild(bar);

    const pct = document.createElement('div');
    pct.className = 'nv-techtree-pct';
    pct.style.display = 'none';
    body.appendChild(pct);

    li.appendChild(body);
    ladder.appendChild(li);
    rows.push({ li, pip, bar, barFill, pct });
  }

  const leadCommunity = (): Community | null => {
    let best: Community | null = null;
    for (const c of engine.communities.values()) {
      if (
        !best ||
        c.research.currentTier > best.research.currentTier ||
        (c.research.currentTier === best.research.currentTier &&
          c.research.progressTicks > best.research.progressTicks)
      ) {
        best = c;
      }
    }
    return best;
  };

  const render = (): void => {
    const c = leadCommunity();
    if (!c) return;
    const tier = c.research.currentTier;
    const progress = c.research.progressTicks;

    for (let t = 0 as TechTier; t <= 6; t = (t + 1) as TechTier) {
      const row = rows[t]!;
      row.li.classList.toggle('unlocked', t <= tier);
      row.li.classList.toggle('current', t === tier + 1);
      row.li.classList.toggle('locked', t > tier + 1);

      const isCurrent = t === tier + 1;
      if (isCurrent) {
        const cost = TIER_COST_TICKS[t];
        const ratio = Math.min(1, progress / Math.max(1, cost));
        row.bar.style.display = '';
        row.pct.style.display = '';
        row.barFill.style.width = `${(ratio * 100).toFixed(1)}%`;
        const pctText = Math.floor(ratio * 100);
        row.pct.textContent = `${pctText}% · ${progress} / ${cost}`;
      } else {
        row.bar.style.display = 'none';
        row.pct.style.display = 'none';
      }
    }
  };

  render();
  // Update once per sim-day (12 ticks). Per-frame updates aren't needed.
  let accumulator = 0;
  const unsub = engine.events.on('tick', () => {
    accumulator++;
    if (accumulator >= 12) {
      accumulator = 0;
      render();
    }
  });
  // Always update on tech unlocks so the UI reflects the new state instantly.
  const unsubTech = engine.events.on('tech_unlocked', render);

  return () => {
    unsub();
    unsubTech();
    root.remove();
  };
}
