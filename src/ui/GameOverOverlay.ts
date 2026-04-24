// GameOverOverlay — blocking panel shown when the final agent dies.
//
// Subscribes to the `game_over` event. Displays a summary of the run
// (year, day, death tally by cause) and offers a Restart button that
// reloads the page — the simplest reliable reset given Phaser / engine
// state lives in many places. A future scenario editor may add a
// "reset with same seed" option here.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

export function mountGameOverOverlay(
  root: HTMLElement,
  engine: SimulationEngine,
): () => void {
  ensureStyles();

  const scrim = document.createElement('div');
  scrim.className = 'nv-gameover-scrim';
  scrim.style.display = 'none';

  const panel = document.createElement('div');
  panel.className = 'nv-panel nv-gameover-panel';

  const heading = document.createElement('h1');
  heading.textContent = 'The village has fallen';
  const subtitle = document.createElement('div');
  subtitle.className = 'subtitle';

  const causes = document.createElement('ul');
  causes.className = 'nv-gameover-causes';

  const buttons = document.createElement('div');
  buttons.className = 'nv-gameover-buttons';
  const restart = document.createElement('button');
  restart.type = 'button';
  restart.textContent = 'Restart';
  restart.addEventListener('click', () => window.location.reload());
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = 'Keep watching';
  dismiss.addEventListener('click', () => {
    scrim.style.display = 'none';
  });
  buttons.appendChild(restart);
  buttons.appendChild(dismiss);

  panel.appendChild(heading);
  panel.appendChild(subtitle);
  panel.appendChild(causes);
  panel.appendChild(buttons);
  scrim.appendChild(panel);
  root.appendChild(scrim);

  const unsub = engine.events.on('game_over', (ev) => {
    subtitle.textContent = `Extinction at year ${ev.year}, day ${ev.gameDay}. ${ev.totalDeaths} lost.`;
    causes.innerHTML = '';
    const entries = Object.entries(ev.deathsByCause).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
    for (const [cause, count] of entries) {
      const li = document.createElement('li');
      li.textContent = `${count} ${cause}`;
      causes.appendChild(li);
    }
    scrim.style.display = 'flex';
  });

  return () => {
    unsub();
    scrim.remove();
  };
}
