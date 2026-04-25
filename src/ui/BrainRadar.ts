// BrainRadar — pentagon SVG comparing brain types across 5 axes.
//
// Axes (clockwise from top): Temperature skill, Precipitation skill,
// Wind skill, Pressure skill, Survival rate. Each axis is normalised
// to [0, 1] so 100% sits at the pentagon's outer ring. Per-axis values:
//
//   Temperature   = 1 - clamp(meanT-MAE / 5°C, 0, 1)
//   Precipitation = 1 - clamp(meanPrecipMAE / 0.6, 0, 1)
//   Wind          = 1 - clamp(meanWindMAE / 6 m/s, 0, 1)
//   Pressure      = 1 - clamp(meanPressureMAE / 8 hPa, 0, 1)
//   Survival      = alive / total agents of that brain
//
// Each brain type with at least one agent gets one polygon overlay,
// coloured to match the rest of the dashboard. The chart refreshes on
// a 60-tick cadence — fast enough to track learning, slow enough that
// the polygons morph smoothly via CSS transitions rather than jumping.

import type { SimulationEngine } from '@/simulation';
import type { BrainType } from '@/config';

import { BRAIN_COLOURS } from './AnalyticsPanel';
import { ensureStyles } from './styles';

const AXES: readonly { key: 'temperature' | 'precipitation' | 'wind' | 'pressure' | 'survival'; label: string }[] = [
  { key: 'temperature',   label: 'Temp' },
  { key: 'precipitation', label: 'Precip' },
  { key: 'wind',          label: 'Wind' },
  { key: 'pressure',      label: 'Pres' },
  { key: 'survival',      label: 'Survival' },
];

const SIZE = 200;
const CENTRE = SIZE / 2;
const RADIUS = SIZE * 0.42;
/** SVG circles rendered at fixed fractions of RADIUS as the radial guides. */
const RING_FRACTIONS = [0.25, 0.5, 0.75, 1];
/** Refresh cadence — every N ticks. Polygons morph via CSS transition. */
const REFRESH_TICKS = 60;

export function mountBrainRadar(
  root: HTMLElement,
  engine: SimulationEngine,
): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-brain-radar';
  root.appendChild(container);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
  svg.setAttribute('width', `${SIZE}`);
  svg.setAttribute('height', `${SIZE}`);
  svg.classList.add('nv-radar-svg');
  container.appendChild(svg);

  const legend = document.createElement('div');
  legend.className = 'nv-radar-legend';
  container.appendChild(legend);

  // Static guides — pentagon rings + spokes + axis labels.
  drawGuides(svg);

  /** Per-brain polygon elements, kept by brain type so we can mutate
   *  attribute `points` without rebuilding the DOM. CSS transition on
   *  `points` would not animate; we transition `fill-opacity` instead and
   *  let the points jump (60-tick cadence is gentle enough). */
  const polygons = new Map<BrainType, SVGPolygonElement>();

  const render = (): void => {
    const data = computeAxes(engine);
    legend.innerHTML = '';
    // Sort by survival descending so the legend order tells a story.
    const sorted = [...data.entries()].sort((a, b) => b[1].survival - a[1].survival);
    for (const [brain, axes] of sorted) {
      let poly = polygons.get(brain);
      if (!poly) {
        poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        poly.setAttribute('stroke', BRAIN_COLOURS[brain]);
        poly.setAttribute('stroke-width', '1.5');
        poly.setAttribute('fill', BRAIN_COLOURS[brain]);
        poly.setAttribute('fill-opacity', '0.18');
        poly.classList.add('nv-radar-polygon');
        svg.appendChild(poly);
        polygons.set(brain, poly);
      }
      const pts: string[] = [];
      for (let i = 0; i < AXES.length; i++) {
        const value = axes[AXES[i]!.key];
        const angle = -Math.PI / 2 + (i / AXES.length) * Math.PI * 2;
        const r = value * RADIUS;
        const x = CENTRE + Math.cos(angle) * r;
        const y = CENTRE + Math.sin(angle) * r;
        pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      }
      poly.setAttribute('points', pts.join(' '));

      // Legend row.
      const row = document.createElement('div');
      row.className = 'nv-radar-legend-row';
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = BRAIN_COLOURS[brain];
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = brain;
      const meta = document.createElement('span');
      meta.className = 'meta';
      const survPct = Math.round(axes.survival * 100);
      meta.textContent = `${survPct}% alive`;
      row.appendChild(swatch);
      row.appendChild(label);
      row.appendChild(meta);
      legend.appendChild(row);
    }
    // Hide stale polygons (brain types no longer present, e.g. all dead +
    // no respawn).
    for (const [brain, poly] of polygons) {
      if (!data.has(brain)) poly.setAttribute('points', '');
    }
  };

  let tickCount = 0;
  const unsubTick = engine.events.on('tick', () => {
    if (tickCount++ % REFRESH_TICKS === 0) render();
  });

  render();

  return () => {
    unsubTick();
    container.remove();
  };
}

/** Compute per-brain values across all five axes. Returns one row per
 *  brain type that has at least one agent (alive or dead). */
function computeAxes(engine: SimulationEngine): Map<BrainType, Record<typeof AXES[number]['key'], number>> {
  type Acc = {
    samples: number;
    tSum: number;
    pSum: number;
    wSum: number; wN: number;
    prSum: number; prN: number;
    alive: number;
    total: number;
  };
  const accs = new Map<BrainType, Acc>();
  for (const a of engine.agents.values()) {
    const k = a.brain.type as BrainType;
    let acc = accs.get(k);
    if (!acc) {
      acc = { samples: 0, tSum: 0, pSum: 0, wSum: 0, wN: 0, prSum: 0, prN: 0, alive: 0, total: 0 };
      accs.set(k, acc);
    }
    acc.total++;
    if (a.alive) acc.alive++;
    const skill = engine.predictions.agentSkill(a.id);
    if (skill.samples > 0) {
      acc.samples += skill.samples;
      acc.tSum += skill.meanTemperatureError * skill.samples;
      acc.pSum += skill.meanPrecipitationError * skill.samples;
    }
    if (skill.windSamples > 0) {
      acc.wSum += skill.meanWindError * skill.windSamples;
      acc.wN += skill.windSamples;
    }
    if (skill.pressureSamples > 0) {
      acc.prSum += skill.meanPressureError * skill.pressureSamples;
      acc.prN += skill.pressureSamples;
    }
  }
  const out = new Map<BrainType, Record<typeof AXES[number]['key'], number>>();
  for (const [brain, acc] of accs) {
    const tMae = acc.samples > 0 ? acc.tSum / acc.samples : 0;
    const pMae = acc.samples > 0 ? acc.pSum / acc.samples : 0;
    const wMae = acc.wN > 0 ? acc.wSum / acc.wN : -1;
    const prMae = acc.prN > 0 ? acc.prSum / acc.prN : -1;
    out.set(brain, {
      temperature:   acc.samples > 0 ? Math.max(0, 1 - Math.min(1, tMae / 5)) : 0,
      precipitation: acc.samples > 0 ? Math.max(0, 1 - Math.min(1, pMae / 0.6)) : 0,
      // Wind/pressure axes show 0 if the instrument hasn't unlocked yet
      // (no samples) — gives a visible "missing" notch on the radar.
      wind:          wMae < 0 ? 0 : Math.max(0, 1 - Math.min(1, wMae / 6)),
      pressure:      prMae < 0 ? 0 : Math.max(0, 1 - Math.min(1, prMae / 8)),
      survival:      acc.total > 0 ? acc.alive / acc.total : 0,
    });
  }
  return out;
}

/** Static pentagon rings, spokes, and axis labels. */
function drawGuides(svg: SVGSVGElement): void {
  // Concentric pentagon rings.
  for (const f of RING_FRACTIONS) {
    const pts: string[] = [];
    for (let i = 0; i < AXES.length; i++) {
      const angle = -Math.PI / 2 + (i / AXES.length) * Math.PI * 2;
      const x = CENTRE + Math.cos(angle) * RADIUS * f;
      const y = CENTRE + Math.sin(angle) * RADIUS * f;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    ring.setAttribute('points', pts.join(' '));
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', 'rgba(212, 162, 86, 0.18)');
    ring.setAttribute('stroke-width', '0.5');
    svg.appendChild(ring);
  }
  // Spokes + axis labels.
  for (let i = 0; i < AXES.length; i++) {
    const angle = -Math.PI / 2 + (i / AXES.length) * Math.PI * 2;
    const x = CENTRE + Math.cos(angle) * RADIUS;
    const y = CENTRE + Math.sin(angle) * RADIUS;
    const spoke = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    spoke.setAttribute('x1', `${CENTRE}`);
    spoke.setAttribute('y1', `${CENTRE}`);
    spoke.setAttribute('x2', `${x}`);
    spoke.setAttribute('y2', `${y}`);
    spoke.setAttribute('stroke', 'rgba(212, 162, 86, 0.18)');
    spoke.setAttribute('stroke-width', '0.5');
    svg.appendChild(spoke);
    // Label sits just outside the ring.
    const lx = CENTRE + Math.cos(angle) * (RADIUS + 14);
    const ly = CENTRE + Math.sin(angle) * (RADIUS + 14) + 3;
    const lbl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    lbl.setAttribute('x', `${lx}`);
    lbl.setAttribute('y', `${ly}`);
    lbl.setAttribute('text-anchor', 'middle');
    lbl.setAttribute('font-size', '8.5');
    lbl.setAttribute('font-family', 'IBM Plex Mono, monospace');
    lbl.setAttribute('fill', 'var(--nv-ink-dim)');
    lbl.textContent = AXES[i]!.label;
    svg.appendChild(lbl);
  }
}
