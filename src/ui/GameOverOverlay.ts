// GameOverOverlay — end-of-run summary.
//
// Subscribes to the `game_over` event and blocks the screen until the player
// decides to restart. The old "Keep watching" option left the simulation in
// a paused dead state; this version offers:
//   - Restart — same config, fresh seed-less run (uses a new random seed)
//   - Change setup — return to the start screen with defaults
//   - Dismiss — close the overlay without restart (sim stays paused)
//
// The summary shows totals, a cause breakdown, a death-by-day timeline, and
// a top-3 longest-lived agents list with their brain type and prediction
// skill at death.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

export interface GameOverCallbacks {
  onRestart: () => void;
  onChangeSetup: () => void;
}

export function mountGameOverOverlay(
  root: HTMLElement,
  engine: SimulationEngine,
  callbacks: GameOverCallbacks,
): () => void {
  ensureStyles();

  const scrim = document.createElement('div');
  scrim.className = 'nv-gameover-scrim';
  scrim.style.display = 'none';

  const panel = document.createElement('div');
  panel.className = 'nv-panel nv-gameover-panel nv-gameover-wide';
  scrim.appendChild(panel);
  root.appendChild(scrim);

  // Track all deaths across the run — we can replay them in the summary.
  type DeathRow = { tick: number; day: number; agentId: number; cause: string; name: string };
  const deaths: DeathRow[] = [];
  const unsubDied = engine.events.on('agent_died', (ev) => {
    const agent = engine.agents.get(ev.agentId);
    deaths.push({
      tick: ev.tick,
      day: Math.floor(ev.tick / Math.max(1, engine.config.time.ticksPerDay)),
      agentId: ev.agentId,
      cause: ev.cause,
      name: agent?.name ?? `Agent #${ev.agentId}`,
    });
  });

  const render = (ev: { totalDeaths: number; gameDay: number; year: number }): void => {
    panel.innerHTML = '';

    const heading = document.createElement('h1');
    heading.textContent = 'The village has fallen';
    panel.appendChild(heading);

    const subtitle = document.createElement('div');
    subtitle.className = 'subtitle';
    subtitle.textContent =
      `Extinction at year ${ev.year}, day ${ev.gameDay}. ${ev.totalDeaths} lost.`;
    panel.appendChild(subtitle);

    const sections = document.createElement('div');
    sections.className = 'nv-gameover-grid';
    panel.appendChild(sections);

    // Cause breakdown.
    const causes = document.createElement('div');
    const causeTitle = document.createElement('h2');
    causeTitle.textContent = 'By cause';
    causes.appendChild(causeTitle);
    const tally: Record<string, number> = {};
    for (const d of deaths) tally[d.cause] = (tally[d.cause] ?? 0) + 1;
    const causeList = document.createElement('ul');
    causeList.className = 'nv-gameover-causes';
    for (const [cause, n] of Object.entries(tally).sort((a, b) => b[1] - a[1])) {
      const li = document.createElement('li');
      li.textContent = `${n} ${cause}`;
      causeList.appendChild(li);
    }
    causes.appendChild(causeList);
    sections.appendChild(causes);

    // Longest-lived — rank by death tick descending.
    const timeline = document.createElement('div');
    const tlTitle = document.createElement('h2');
    tlTitle.textContent = 'Longest lived';
    timeline.appendChild(tlTitle);
    const tlList = document.createElement('ul');
    tlList.className = 'nv-gameover-causes';
    const longest = [...deaths].sort((a, b) => b.tick - a.tick).slice(0, 5);
    for (const d of longest) {
      const li = document.createElement('li');
      const agent = engine.agents.get(d.agentId);
      const brain = agent?.brain.type ?? '—';
      const skill = agent ? engine.predictions.agentSkill(d.agentId) : null;
      const tMae = skill && skill.samples > 0 ? skill.meanTemperatureError.toFixed(2) : '—';
      li.textContent = `${d.name} — day ${d.day} · ${brain} · T-MAE ${tMae}`;
      tlList.appendChild(li);
    }
    timeline.appendChild(tlList);
    sections.appendChild(timeline);

    // Death timeline by day (simple ASCII sparkline).
    const tl2 = document.createElement('div');
    const tl2Title = document.createElement('h2');
    tl2Title.textContent = 'Deaths per day';
    tl2.appendChild(tl2Title);
    const spark = document.createElement('div');
    spark.className = 'nv-gameover-spark';
    const maxDay = deaths.reduce((m, d) => (d.day > m ? d.day : m), 0);
    const perDay: number[] = new Array(maxDay + 1).fill(0);
    for (const d of deaths) perDay[d.day] = (perDay[d.day] ?? 0) + 1;
    const peak = perDay.reduce((m, n) => (n > m ? n : m), 0) || 1;
    for (let i = 0; i < perDay.length; i++) {
      const bar = document.createElement('span');
      bar.className = 'nv-gameover-bar';
      bar.style.height = `${(perDay[i]! / peak) * 36}px`;
      bar.title = `Day ${i}: ${perDay[i]}`;
      spark.appendChild(bar);
    }
    tl2.appendChild(spark);
    sections.appendChild(tl2);

    const buttons = document.createElement('div');
    buttons.className = 'nv-gameover-buttons';
    const restart = document.createElement('button');
    restart.type = 'button';
    restart.textContent = 'Restart (same setup)';
    restart.className = 'nv-primary';
    restart.addEventListener('click', () => {
      scrim.style.display = 'none';
      callbacks.onRestart();
    });
    const change = document.createElement('button');
    change.type = 'button';
    change.textContent = 'Change setup';
    change.addEventListener('click', () => {
      scrim.style.display = 'none';
      callbacks.onChangeSetup();
    });
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.textContent = 'Dismiss';
    dismiss.addEventListener('click', () => {
      scrim.style.display = 'none';
    });
    buttons.appendChild(restart);
    buttons.appendChild(change);
    buttons.appendChild(dismiss);
    panel.appendChild(buttons);
  };

  const unsub = engine.events.on('game_over', (ev) => {
    render(ev);
    scrim.style.display = 'flex';
  });

  return () => {
    unsub();
    unsubDied();
    scrim.remove();
  };
}
