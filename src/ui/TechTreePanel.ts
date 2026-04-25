// TechTreePanel — branched tech tree visualisation.
//
// After sweep3/4 the tree is no longer a straight ladder. Paths split after
// Tier 1 (precipwind || barometer, both → station) and again after station
// (communication || circulation, both → omniscience). This panel renders the
// actual graph so the player can see which branch their village is on, which
// is up next, and where the joins are.

import type { Community, SimulationEngine } from '@/simulation';
import { NODE_COST_TICKS, NODE_META, type TechNode } from '@/simulation';

import { ensureStyles } from './styles';

/** Layout rows — roughly follow the graph top-down. */
interface RowSpec {
  label?: string;
  nodes: TechNode[];
}

// v3.x — tree layout for the 19-node graph from `docs/TECH_TREE.md`. The
// optional T3 specialisations are rendered in their own row so the player
// can see the branch costs at a glance even though they're not gating T4.
const LAYOUT: readonly RowSpec[] = [
  { nodes: ['innate'] },
  { nodes: ['thermometer'] },
  { label: 'Instruments', nodes: ['precipwind', 'barometer'] },
  { label: 'Specialisations', nodes: ['wind_patterns', 'soil_moisture', 'hygrometer', 'pressure_tendency'] },
  { label: 'Synthesis', nodes: ['station', 'pattern_analysis'] },
  { nodes: ['communication'] },
  { label: 'Networks', nodes: ['signal_tower', 'shared_records'] },
  { nodes: ['observation_network'] },
  { label: 'Coverage', nodes: ['upper_air', 'spatial_coverage'] },
  { nodes: ['circulation_maps'] },
  { nodes: ['numerical_prediction'] },
  { nodes: ['omniscience'] },
];

export function mountTechTreePanel(host: HTMLElement, engine: SimulationEngine): () => void {
  ensureStyles();

  const root = document.createElement('div');
  root.className = 'nv-techtree';
  host.appendChild(root);

  const nodeElements = new Map<TechNode, {
    li: HTMLElement;
    pip: HTMLElement;
    bar: HTMLElement;
    barFill: HTMLElement;
    pct: HTMLElement;
  }>();

  for (const row of LAYOUT) {
    const rowEl = document.createElement('div');
    rowEl.className = row.nodes.length > 1 ? 'nv-techtree-branch-row' : 'nv-techtree-linear-row';
    for (const node of row.nodes) {
      const li = document.createElement('div');
      li.className = 'nv-techtree-row';
      li.dataset['node'] = node;

      const pip = document.createElement('span');
      pip.className = 'nv-techtree-pip';
      li.appendChild(pip);

      const body = document.createElement('div');
      body.className = 'nv-techtree-body';

      const nameRow = document.createElement('div');
      nameRow.className = 'nv-techtree-name-row';
      const name = document.createElement('span');
      name.className = 'nv-techtree-name';
      name.textContent = NODE_META[node].name;
      const tierTag = document.createElement('span');
      tierTag.className = 'nv-techtree-tag';
      tierTag.textContent = `T${NODE_META[node].tier}`;
      nameRow.appendChild(tierTag);
      nameRow.appendChild(name);
      body.appendChild(nameRow);

      const desc = document.createElement('div');
      desc.className = 'nv-techtree-desc';
      desc.textContent = NODE_META[node].grants;
      body.appendChild(desc);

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
      rowEl.appendChild(li);
      nodeElements.set(node, { li, pip, bar, barFill, pct });
    }
    root.appendChild(rowEl);
  }

  const leadCommunity = (): Community | null => {
    let best: Community | null = null;
    for (const c of engine.communities.values()) {
      if (
        !best ||
        c.research.unlocked.size > best.research.unlocked.size ||
        (c.research.unlocked.size === best.research.unlocked.size &&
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
    const unlocked = c.research.unlocked;
    const goal = c.research.currentGoal;
    const progress = Math.floor(c.research.progressTicks);

    for (const [node, el] of nodeElements) {
      const isUnlocked = unlocked.has(node);
      const isCurrent = !isUnlocked && node === goal;
      const isLocked = !isUnlocked && !isCurrent;
      el.li.classList.toggle('unlocked', isUnlocked);
      el.li.classList.toggle('current', isCurrent);
      el.li.classList.toggle('locked', isLocked);

      if (isCurrent) {
        const cost = NODE_COST_TICKS[node];
        const ratio = Math.min(1, progress / Math.max(1, cost));
        el.bar.style.display = '';
        el.pct.style.display = '';
        el.barFill.style.width = `${(ratio * 100).toFixed(1)}%`;
        el.pct.textContent = `${Math.floor(ratio * 100)}% · ${progress} / ${cost}`;
      } else {
        el.bar.style.display = 'none';
        el.pct.style.display = 'none';
      }
    }
  };

  render();
  let accumulator = 0;
  const unsub = engine.events.on('tick', () => {
    accumulator++;
    if (accumulator >= 12) {
      accumulator = 0;
      render();
    }
  });
  const unsubTech = engine.events.on('tech_unlocked', render);

  return () => {
    unsub();
    unsubTech();
    root.remove();
  };
}
