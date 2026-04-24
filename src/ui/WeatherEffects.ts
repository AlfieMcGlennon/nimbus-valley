// WeatherEffects — DOM overlay above the Phaser canvas that reacts to
// extreme weather events. Subscribes to the EventBus and toggles CSS
// classes that drive the visual wash / streaks / vignette defined in
// styles.ts. Also fans a transient banner announcing the event.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

export function mountWeatherEffects(
  mapHost: HTMLElement,
  engine: SimulationEngine,
): () => void {
  ensureStyles();

  const layer = document.createElement('div');
  layer.className = 'nv-weather-effects';
  mapHost.appendChild(layer);

  const banner = document.createElement('div');
  banner.className = 'nv-weather-banner';
  mapHost.appendChild(banner);

  let bannerTimer: ReturnType<typeof setTimeout> | null = null;
  const showBanner = (text: string): void => {
    banner.textContent = text;
    banner.classList.add('visible');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => banner.classList.remove('visible'), 3500);
  };

  const unsub = engine.events.on('extreme_weather', (ev) => {
    if (ev.phase === 'start') {
      layer.classList.add(ev.kind);
      const narrative: Record<string, string> = {
        storm: 'A storm breaks across the valley.',
        heatwave: 'A heatwave settles over the fields.',
        frost: 'Frost takes the ground.',
        drought: 'The rains have stopped.',
      };
      showBanner(narrative[ev.kind] ?? ev.kind);
    } else {
      layer.classList.remove(ev.kind);
      const lifting: Record<string, string> = {
        storm: 'The storm passes.',
        heatwave: 'The heat breaks.',
        frost: 'The frost lifts.',
        drought: 'Rain returns.',
      };
      showBanner(lifting[ev.kind] ?? `${ev.kind} ends`);
    }
  });

  return () => {
    unsub();
    if (bannerTimer) clearTimeout(bannerTimer);
    layer.remove();
    banner.remove();
  };
}
