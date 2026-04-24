// Hud — always-on top banner with year / day / season / population / extremes.
//
// Lives as a fixed-position strip at the top of the viewport. Subscribes to
// the engine's tick event and refreshes at a throttled cadence. Shows the
// running death tally and any active extreme events prominently so the
// player can read the room at a glance.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

const SEASON_ICON: Record<string, string> = {
  spring: '🌱',
  summer: '☀',
  autumn: '🍂',
  winter: '❄',
};

export function mountHud(root: HTMLElement, engine: SimulationEngine): () => void {
  ensureStyles();

  const bar = document.createElement('div');
  bar.className = 'nv-hud';
  const clock = document.createElement('div');
  clock.className = 'nv-hud-clock';
  const pop = document.createElement('div');
  pop.className = 'nv-hud-pop';
  const weather = document.createElement('div');
  weather.className = 'nv-hud-weather';
  const extreme = document.createElement('div');
  extreme.className = 'nv-hud-extreme';
  const tally = document.createElement('div');
  tally.className = 'nv-hud-tally';

  bar.appendChild(clock);
  bar.appendChild(pop);
  bar.appendChild(weather);
  bar.appendChild(extreme);
  bar.appendChild(tally);
  root.appendChild(bar);

  const deaths: Partial<Record<string, number>> = {};

  const render = (): void => {
    const r = engine.weather.regional();
    const season = engine.season;
    const icon = SEASON_ICON[season] ?? '';
    clock.textContent = `Year ${engine.year} · Day ${engine.gameDay} · ${icon} ${season}`;
    const living = engine.livingAgents().length;
    const total = engine.agents.size;
    pop.textContent = `Pop ${living}/${total}`;
    weather.textContent =
      `${r.temperatureC.toFixed(1)}°C · rain ${r.precipitation.toFixed(2)} · wind ${r.windSpeed.toFixed(1)} m/s`;
    const active = engine.weather.activeExtremeEvents();
    extreme.textContent = active.length ? `⚠ ${active.map((e) => e.kind).join(', ')}` : '';
    const lost = Object.entries(deaths).filter(([, n]) => (n ?? 0) > 0);
    tally.textContent = lost.length
      ? `Lost: ${lost.map(([cause, n]) => `${n} ${cause}`).join(' · ')}`
      : '';
  };

  let tickCount = 0;
  const unsubTick = engine.events.on('tick', () => {
    if (tickCount++ % 4 === 0) render();
  });
  const unsubDied = engine.events.on('agent_died', (ev) => {
    deaths[ev.cause] = (deaths[ev.cause] ?? 0) + 1;
    render();
  });
  render();

  return () => {
    unsubTick();
    unsubDied();
    bar.remove();
  };
}
