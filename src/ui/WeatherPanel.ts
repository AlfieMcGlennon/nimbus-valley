// WeatherPanel — current regional conditions and a short history sparkline.
//
// Subscribes to the engine's event bus and renders a compact readout. Updates
// are throttled to every tick but only a slice is redrawn per update — the
// full sparkline is redrawn when the buffer slides.
//
// Spec Section 2.11 notes that the event log enables narrative reconstruction,
// so this panel also surfaces currently-active extreme events.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

const HISTORY_LENGTH = 90;

interface HistoryRow {
  tick: number;
  temperatureC: number;
  precipitation: number;
  windSpeed: number;
}

export function mountWeatherPanel(root: HTMLElement, engine: SimulationEngine): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-panel nv-weather';

  const heading = document.createElement('h2');
  heading.textContent = 'Weather';
  container.appendChild(heading);

  const timeLine = document.createElement('div');
  container.appendChild(timeLine);

  const grid = document.createElement('div');
  grid.className = 'nv-weather-grid';
  container.appendChild(grid);

  const rows: Record<
    'temperature' | 'precipitation' | 'pressure' | 'wind' | 'humidity' | 'cloud' | 'z500',
    HTMLElement
  > = {
    temperature: addRow(grid, 'Temperature'),
    precipitation: addRow(grid, 'Precip'),
    pressure: addRow(grid, 'Pressure'),
    wind: addRow(grid, 'Wind'),
    humidity: addRow(grid, 'Humidity'),
    cloud: addRow(grid, 'Cloud'),
    z500: addRow(grid, 'z500 anom'),
  };

  const sparkSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
  sparkSvg.classList.add('nv-sparkline');
  sparkSvg.setAttribute('viewBox', `0 0 ${HISTORY_LENGTH} 32`);
  sparkSvg.setAttribute('preserveAspectRatio', 'none');
  const tempPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  tempPath.setAttribute('stroke', '#ffb35c');
  tempPath.setAttribute('fill', 'none');
  tempPath.setAttribute('stroke-width', '1.5');
  const precipPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  precipPath.setAttribute('stroke', '#79c0ff');
  precipPath.setAttribute('fill', 'none');
  precipPath.setAttribute('stroke-width', '1.5');
  sparkSvg.appendChild(tempPath);
  sparkSvg.appendChild(precipPath);
  container.appendChild(sparkSvg);

  const extremeList = document.createElement('div');
  extremeList.className = 'nv-extreme-list';
  container.appendChild(extremeList);

  // Active spatial weather systems — a single readable line summarising the
  // WeatherBlob population. Updates per-tick. Players don't need to scan the
  // map to know what's around; this is the "weather radar" textual readout.
  const systemsLine = document.createElement('div');
  systemsLine.className = 'nv-active-systems';
  container.appendChild(systemsLine);

  root.appendChild(container);

  const history: HistoryRow[] = [];
  const extreme = new Set<string>();

  const unsubWeather = engine.events.on('weather_update', (ev) => {
    rows.temperature.textContent = `${ev.regionalMeanTemperature.toFixed(1)}°C`;
    rows.precipitation.textContent = ev.regionalMeanPrecipitation.toFixed(2);
    rows.pressure.textContent = `${ev.regionalMeanPressure.toFixed(1)} hPa anom`;
    rows.wind.textContent = `${ev.regionalMeanWindSpeed.toFixed(1)} m/s`;
    rows.humidity.textContent = ev.regionalMeanHumidity.toFixed(2);
    rows.cloud.textContent = ev.regionalMeanCloudCover.toFixed(2);
    rows.z500.textContent = ev.z500Anomaly.toFixed(2);

    history.push({
      tick: ev.tick,
      temperatureC: ev.regionalMeanTemperature,
      precipitation: ev.regionalMeanPrecipitation,
      windSpeed: ev.regionalMeanWindSpeed,
    });
    while (history.length > HISTORY_LENGTH) history.shift();
    drawSparkline(tempPath, history.map((h) => h.temperatureC), HISTORY_LENGTH);
    drawSparkline(precipPath, history.map((h) => h.precipitation * 40 - 20), HISTORY_LENGTH);
  });

  const unsubTick = engine.events.on('tick', (ev) => {
    timeLine.textContent = `Year ${ev.year} · Day ${ev.gameDay} · ${ev.season} · tick ${ev.tick}`;
    updateActiveSystems(systemsLine, engine);
  });

  const unsubExtreme = engine.events.on('extreme_weather', (ev) => {
    if (ev.phase === 'start') extreme.add(ev.kind);
    else extreme.delete(ev.kind);
    extremeList.textContent = extreme.size ? `⚠ ${[...extreme].join(', ')}` : '';
  });

  return () => {
    unsubWeather();
    unsubTick();
    unsubExtreme();
    container.remove();
  };
}

/**
 * Render the active-systems line for the WeatherPanel. Reads the current
 * WeatherBlob population from the provider and groups it into the four
 * colour-palette families. The output is a single line:
 *   "Active systems: 2 rain · 1 storm · 1 heat"
 * Empty when nothing is around.
 */
function updateActiveSystems(host: HTMLElement, engine: SimulationEngine): void {
  const blobs = engine.weather.activeBlobs();
  if (blobs.length === 0) {
    host.textContent = '';
    return;
  }
  let rain = 0, storm = 0, heat = 0, cold = 0;
  for (const b of blobs) {
    switch (b.type) {
      case 'rain_band':
      case 'warm_front':
        rain += 1;
        break;
      case 'storm':
        storm += 1;
        break;
      case 'heatwave':
      case 'drought_dome':
        heat += 1;
        break;
      case 'cold_front':
      case 'cold_pool':
      case 'fog':
        cold += 1;
        break;
    }
  }
  const parts: string[] = [];
  if (rain) parts.push(`${rain} rain`);
  if (storm) parts.push(`${storm} storm`);
  if (heat) parts.push(`${heat} heat`);
  if (cold) parts.push(`${cold} cold`);
  host.textContent = `Active systems: ${parts.join(' · ')}`;
}

function addRow(grid: HTMLElement, label: string): HTMLElement {
  const lbl = document.createElement('span');
  lbl.className = 'label';
  lbl.textContent = label;
  const value = document.createElement('span');
  value.textContent = '—';
  grid.appendChild(lbl);
  grid.appendChild(value);
  return value;
}

/**
 * Draw a simple min-max-normalised sparkline into an SVG path. `values` is
 * recent-first or oldest-first — either works because we just stretch the
 * domain across [0, HISTORY_LENGTH].
 */
function drawSparkline(
  path: SVGPathElement,
  values: readonly number[],
  targetWidth: number,
): void {
  if (values.length < 2) {
    path.setAttribute('d', '');
    return;
  }
  let min = values[0]!;
  let max = values[0]!;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min || 1;
  const stepX = targetWidth / (values.length - 1);
  const commands: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const x = i * stepX;
    // y is inverted — SVG y grows downward.
    const norm = (values[i]! - min) / span;
    const y = 30 - norm * 28;
    commands.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  path.setAttribute('d', commands.join(' '));
}
