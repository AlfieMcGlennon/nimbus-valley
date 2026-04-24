// Hud — mounts into the shell's `hud` area. Brand + season clock + pop +
// weather digest + extreme event badge + death tally + docked speed buttons.
//
// Seasonal accent strip under the HUD reflects the current season; we
// toggle a data-season attribute so the CSS can paint it appropriately.

import type { SimulationEngine, Season } from '@/simulation';
import type { SimulationSpeed } from '@/config';

import { ensureStyles } from './styles';

const SEASON_LABEL: Record<Season, string> = {
  spring: 'spring',
  summer: 'summer',
  autumn: 'autumn',
  winter: 'winter',
};

const SEASON_COLOUR: Record<Season, string> = {
  spring: 'var(--nv-leaf)',
  summer: 'var(--nv-heat)',
  autumn: 'var(--nv-copper)',
  winter: 'var(--nv-frost)',
};

export interface HudOptions {
  /**
   * If provided, adds an "End & Summarise" button alongside the speed
   * controls. Clicking it force-ends the run and opens the summary overlay.
   */
  onEndRun?: () => void;
}

export function mountHud(host: HTMLElement, engine: SimulationEngine, options: HudOptions = {}): () => void {
  ensureStyles();

  host.innerHTML = '';

  const brand = document.createElement('div');
  brand.className = 'nv-hud-brand';
  brand.textContent = 'Nimbus Valley';
  host.appendChild(brand);

  const clock = document.createElement('div');
  clock.className = 'nv-hud-clock';
  host.appendChild(clock);

  const pop = document.createElement('div');
  pop.className = 'nv-hud-pop';
  host.appendChild(pop);

  const weather = document.createElement('div');
  weather.className = 'nv-hud-weather';
  host.appendChild(weather);

  const extreme = document.createElement('div');
  extreme.className = 'nv-hud-extreme';
  extreme.style.display = 'none';
  host.appendChild(extreme);

  const tally = document.createElement('div');
  tally.className = 'nv-hud-tally';
  host.appendChild(tally);

  // Speed controls live inside the HUD, to the right of the tally.
  const speed = mountSpeedButtons(host, engine);

  // "End & Summarise" sits alongside the speed controls. Moved here from the
  // floating in-map toolbar so it's at the top of the UI, not over the map.
  let endCleanup: () => void = () => {};
  if (options.onEndRun) {
    const endBtn = document.createElement('button');
    endBtn.type = 'button';
    endBtn.textContent = 'End & Summarise';
    endBtn.className = 'nv-hud-end';
    endBtn.addEventListener('click', options.onEndRun);
    host.appendChild(endBtn);
    endCleanup = () => endBtn.remove();
  }

  const seasonStrip = document.createElement('div');
  seasonStrip.className = 'nv-hud-season-strip';
  host.appendChild(seasonStrip);

  const deaths: Partial<Record<string, number>> = {};
  const activeExtreme = new Set<string>();

  const render = (): void => {
    const season = engine.season;
    const r = engine.weather.regional();
    host.setAttribute('data-season', season);
    seasonStrip.style.background = SEASON_COLOUR[season];
    clock.innerHTML = `<span class="nv-hud-season-pip" style="background:${SEASON_COLOUR[season]}"></span>Year ${engine.year} · Day ${engine.gameDay} · ${SEASON_LABEL[season]}`;
    const living = engine.livingAgents().length;
    const total = engine.agents.size;
    pop.innerHTML = `<strong>${living}</strong> <span style="color:var(--nv-ink-mute);">/</span> ${total}`;
    weather.textContent = `${r.temperatureC.toFixed(1)}°C · rain ${r.precipitation.toFixed(2)} · wind ${r.windSpeed.toFixed(1)} m/s`;
    if (activeExtreme.size > 0) {
      extreme.style.display = '';
      extreme.textContent = [...activeExtreme].join(' · ');
    } else {
      extreme.style.display = 'none';
    }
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
  const unsubExtreme = engine.events.on('extreme_weather', (ev) => {
    if (ev.phase === 'start') activeExtreme.add(ev.kind);
    else activeExtreme.delete(ev.kind);
    render();
  });

  render();

  return () => {
    unsubTick();
    unsubDied();
    unsubExtreme();
    speed();
    endCleanup();
  };
}

const SPEED_SPECS: { label: string; value: SimulationSpeed }[] = [
  { label: '⏸',   value: 'paused' },
  { label: '1×',  value: '1x' },
  { label: '2×',  value: '2x' },
  { label: '3×',  value: '3x' },
  { label: '5×',  value: '5x' },
  { label: '10×', value: '10x' },
  { label: '20×', value: '20x' },
  { label: '50×', value: '50x' },
];

function mountSpeedButtons(host: HTMLElement, engine: SimulationEngine): () => void {
  const row = document.createElement('div');
  row.className = 'nv-speed';
  host.appendChild(row);
  const buttons = new Map<SimulationSpeed, HTMLButtonElement>();
  for (const spec of SPEED_SPECS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = spec.label;
    btn.title = spec.value;
    btn.addEventListener('click', () => engine.setSpeed(spec.value));
    buttons.set(spec.value, btn);
    row.appendChild(btn);
  }
  const sync = (speed: SimulationSpeed): void => {
    for (const [value, btn] of buttons) btn.classList.toggle('active', value === speed);
  };
  sync(engine.getSpeed());
  const unsub = engine.events.on('speed_change', (ev) => sync(ev.to as SimulationSpeed));
  return () => {
    unsub();
    row.remove();
  };
}
