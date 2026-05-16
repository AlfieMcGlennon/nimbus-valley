// ResearchPanel — community RP totals + progress to next unlock.
//
// v3.x replaced the single-source research-tick model with a multi-source
// RP system. The dashboard panel surfaces the totals so the player can see
// progress between major unlocks (which can otherwise feel sparse).

import {
  NODE_COST_TICKS,
  NODE_META,
  type SimulationEngine,
  type TechNode,
} from '@/simulation';

import { buildGoalPicker } from './GoalPicker';
import { ensureStyles } from './styles';

export function mountResearchPanel(
  root: HTMLElement,
  engine: SimulationEngine,
): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-research-panel';
  root.appendChild(container);

  const render = (): void => {
    container.innerHTML = '';
    const communities = [...engine.communities.values()];
    if (communities.length === 0) {
      container.textContent = 'No community to research.';
      return;
    }
    for (const c of communities) {
      const log = c.research;
      const goal = log.currentGoal;
      const cost = log.currentGoalCost;
      const progress = log.progressTicks;
      const fraction = log.progressFraction;
      const meta = goal ? NODE_META[goal as TechNode] : null;

      const block = document.createElement('div');
      block.className = 'nv-research-block';

      // Header: community name + lifetime RP
      const head = document.createElement('div');
      head.className = 'nv-research-head';
      const name = document.createElement('span');
      name.className = 'nv-research-name';
      name.textContent = c.name;
      const total = document.createElement('span');
      total.className = 'nv-research-total';
      total.textContent = `${Math.floor(log.lifetimeResearchPoints).toLocaleString()} RP earned`;
      head.appendChild(name);
      head.appendChild(total);
      block.appendChild(head);

      // Goal line + progress bar — or a goal-picker when the player hasn't
      // committed yet. In player-choice mode the picker is the village's
      // primary verb; in autonomous mode currentGoal is always set so this
      // branch never renders.
      if (goal && meta) {
        const goalLine = document.createElement('div');
        goalLine.className = 'nv-research-goal';
        goalLine.textContent = `Researching: ${meta.name}`;
        block.appendChild(goalLine);

        const bar = document.createElement('div');
        bar.className = 'nv-research-bar';
        const fill = document.createElement('div');
        fill.className = 'nv-research-bar-fill';
        fill.style.width = `${Math.round(fraction * 100)}%`;
        bar.appendChild(fill);
        block.appendChild(bar);

        const num = document.createElement('div');
        num.className = 'nv-research-num';
        num.textContent = `${Math.floor(progress).toLocaleString()} / ${cost.toLocaleString()} RP`;
        block.appendChild(num);
      } else if (log.availableChoices().length > 0) {
        // No goal selected and choices exist — the player hasn't picked yet
        // (game start) or just dismissed the celebration without choosing.
        // The picker calls setGoal() on click and we re-render via the
        // event subscription below.
        const banked = Math.floor(progress);
        const subtitle = banked > 0
          ? `${banked.toLocaleString()} RP banked — waiting on your decision.`
          : 'Pick the village’s focus to begin accruing research points.';
        const picker = buildGoalPicker(c, {
          title: 'Pick the village’s focus',
          subtitle,
          hideDefer: true,
          onPick: () => render(),
        });
        block.appendChild(picker);
      } else {
        const done = document.createElement('div');
        done.className = 'nv-research-goal';
        done.textContent = 'Tree complete — every node unlocked.';
        block.appendChild(done);
      }
      // Reference unused import to satisfy no-unused-vars in dev environments.
      void NODE_COST_TICKS;
      container.appendChild(block);
    }
  };

  // Refresh on every research-relevant event + once a day.
  let tickCount = 0;
  const ticksPerDay = Math.max(1, engine.config.time.ticksPerDay);
  const unsubTick = engine.events.on('tick', () => {
    if (tickCount++ % ticksPerDay === 0) render();
  });
  const unsubUnlock = engine.events.on('tech_unlocked', () => render());

  render();

  return () => {
    unsubTick();
    unsubUnlock();
    container.remove();
  };
}
