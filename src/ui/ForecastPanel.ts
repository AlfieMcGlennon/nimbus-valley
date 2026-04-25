// ForecastPanel — prominent composite-skill display + per-variable breakdown.
//
// The main dashboard signals section was a tight stack of identical
// sparklines that buried the headline number. v3.x lifts composite skill
// (= forecast skill in the player-facing language) to the top with a big
// percentage. v3.x/2 demoted T-MAE entirely from the headline — the
// support line now shows only the predictor count. T-MAE / Precip-MAE /
// Wind-MAE / Pressure-MAE all live inside the expandable "Per-variable
// accuracy" disclosure underneath, gated by the relevant instrument
// being unlocked anywhere in the valley.

import {
  NODE_META,
  type SimulationEngine,
} from '@/simulation';

import { ensureStyles } from './styles';

export function mountForecastPanel(
  root: HTMLElement,
  engine: SimulationEngine,
): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-forecast-panel';
  root.appendChild(container);

  const headline = document.createElement('div');
  headline.className = 'nv-forecast-headline';
  container.appendChild(headline);

  const composite = document.createElement('div');
  composite.className = 'nv-forecast-composite';
  headline.appendChild(composite);

  const support = document.createElement('div');
  support.className = 'nv-forecast-support';
  headline.appendChild(support);

  const breakdown = document.createElement('details');
  breakdown.className = 'nv-forecast-breakdown';
  const summary = document.createElement('summary');
  summary.textContent = 'Per-variable accuracy';
  breakdown.appendChild(summary);
  const breakdownBody = document.createElement('div');
  breakdownBody.className = 'nv-forecast-breakdown-body';
  breakdown.appendChild(breakdownBody);
  container.appendChild(breakdown);

  const render = (): void => {
    const living = engine.livingAgents();
    let compSum = 0, compN = 0;
    let tmaeSum = 0, tmaeN = 0;
    let precipSum = 0, precipN = 0;
    let windSum = 0, windN = 0;
    let pressureSum = 0, pressureN = 0;
    for (const a of living) {
      const s = engine.predictions.agentSkill(a.id);
      if (s.samples > 0) {
        compSum += s.composite; compN++;
        tmaeSum += s.meanTemperatureError; tmaeN++;
      }
      if (s.samples > 0) { precipSum += s.meanPrecipitationError; precipN++; }
      if (s.windSamples > 0) { windSum += s.meanWindError; windN++; }
      if (s.pressureSamples > 0) { pressureSum += s.meanPressureError; pressureN++; }
    }
    const meanComposite = compN > 0 ? compSum / compN : 0;
    const meanTmae = tmaeN > 0 ? tmaeSum / tmaeN : 0;
    composite.textContent = `${Math.round(meanComposite * 100)}%`;
    support.textContent = compN > 0
      ? `${compN} predictor${compN === 1 ? '' : 's'}`
      : 'No samples yet';
    // Reference meanTmae so it lives — used inside the breakdown body
    // below when the temperature row is rendered. Avoid an unused-var lint.
    void meanTmae;

    // Per-variable rows — gated by which nodes are unlocked anywhere.
    breakdownBody.innerHTML = '';
    let anyCommunityHas: (node: string) => boolean;
    {
      const unlocked = new Set<string>();
      for (const c of engine.communities.values()) {
        for (const n of c.research.unlocked) unlocked.add(n);
      }
      anyCommunityHas = (node: string) => unlocked.has(node);
    }
    const rows: { gate: boolean; label: string; value: string }[] = [
      {
        gate: anyCommunityHas('thermometer'),
        label: 'Temperature',
        value: tmaeN > 0 ? `MAE ${meanTmae.toFixed(2)}°C` : '—',
      },
      {
        gate: anyCommunityHas('precipwind'),
        label: 'Precipitation',
        value: precipN > 0 ? `MAE ${(precipSum / precipN).toFixed(3)}` : '—',
      },
      {
        gate: anyCommunityHas('precipwind') || anyCommunityHas('wind_patterns'),
        label: 'Wind speed',
        value: windN > 0 ? `MAE ${(windSum / windN).toFixed(2)} m/s` : '—',
      },
      {
        gate: anyCommunityHas('barometer'),
        label: 'Pressure',
        value: pressureN > 0 ? `MAE ${(pressureSum / pressureN).toFixed(2)} hPa` : '—',
      },
    ];
    for (const r of rows) {
      if (!r.gate) continue;
      const row = document.createElement('div');
      row.className = 'nv-forecast-row';
      row.innerHTML = `<span class="lbl">${r.label}</span><span class="val">${r.value}</span>`;
      breakdownBody.appendChild(row);
    }
    if (breakdownBody.children.length === 0) {
      const note = document.createElement('div');
      note.className = 'nv-forecast-row';
      note.textContent = 'Unlock the first instrument to see per-variable accuracy.';
      breakdownBody.appendChild(note);
    }
    // Reference NODE_META so it stays imported (used in future enhancements).
    void NODE_META;
  };

  let tickCount = 0;
  const ticksPerDay = Math.max(1, engine.config.time.ticksPerDay);
  const unsubTick = engine.events.on('tick', () => {
    if (tickCount++ % ticksPerDay === 0) render();
  });

  render();

  return () => {
    unsubTick();
    container.remove();
  };
}
