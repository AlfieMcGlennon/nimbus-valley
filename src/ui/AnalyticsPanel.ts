// AnalyticsPanel — long-running time-series + survival chart.
//
// Sweep4/6: the existing `Analytics` dashboard component shows live
// sparklines on a 80-tick rolling window. That's good for the "what's
// happening right now" view but useless for the "how did the run actually
// go" story. This module owns a separate, full-run history that powers:
//
// - A composite-skill chart with vertical lines at each tech unlock so the
//   player can SEE the step-change at every breakthrough.
// - Per-brain-type survival bars (colour-coded lifespans + cause icons).
// - Per-variable accuracy over time (T-MAE, Precip-MAE, Wind-MAE,
//   Pressure-MAE) — each line fades in when its instrument unlocks.
//
// The recorder is lightweight: one daily sample, a few floats per agent
// type. It mounts independently from `Analytics` (the live sparkline panel)
// so it can be shown in the Dashboard rail AND in the post-game report.

import type { SimulationEngine } from '@/simulation';
import type { BrainType } from '@/config';

import { ensureStyles } from './styles';

interface DailySample {
  day: number;
  composite: number;        // mean composite skill across living agents
  tMae: number;
  precipMae: number;
  windMae: number;
  pressureMae: number;
  population: number;
  perBrain: Partial<Record<BrainType, { composite: number; alive: number }>>;
}

interface TechUnlock {
  day: number;
  node: string;
  tier: number;
}

interface DeathRecord {
  agentId: number;
  agentName: string;
  brainType: BrainType;
  bornDay: number;
  diedDay: number;
  cause: string;
}

// Brain-type colour palette — re-exported from `data/architectures.ts`
// (single source of truth). Kept under the same name for backward
// compatibility with BrainRadar and the per-brain skill chart.
import { ARCHITECTURE_PALETTE } from '@/data';
export const BRAIN_COLOURS: Record<BrainType, string> = {
  rule_based: ARCHITECTURE_PALETTE.rule_based.primary,
  q_learning: ARCHITECTURE_PALETTE.q_learning.primary,
  ppo: ARCHITECTURE_PALETTE.ppo.primary,
  neural_net: ARCHITECTURE_PALETTE.neural_net.primary,
  evolutionary: ARCHITECTURE_PALETTE.evolutionary.primary,
};

const CAUSE_ICONS: Record<string, string> = {
  starvation: '🍞',
  dehydration: '💧',
  exposure: '❄',
  health: '✚',
};

export function mountAnalyticsPanel(host: HTMLElement, engine: SimulationEngine): () => void {
  ensureStyles();

  const root = document.createElement('div');
  root.className = 'nv-analytics-panel';
  host.appendChild(root);

  const samples: DailySample[] = [];
  const unlocks: TechUnlock[] = [];
  const deaths: DeathRecord[] = [];
  let lastSampledDay = -1;

  const sample = (day: number): void => {
    const living = engine.livingAgents();
    let compSum = 0, compN = 0;
    let tSum = 0, tN = 0;
    let pSum = 0, pN = 0;
    let wSum = 0, wN = 0;
    let prSum = 0, prN = 0;
    const perBrain = new Map<BrainType, { compSum: number; compN: number; alive: number }>();
    for (const agent of engine.agents.values()) {
      const skill = engine.predictions.agentSkill(agent.id);
      const bt = agent.brain.type as BrainType;
      let bucket = perBrain.get(bt);
      if (!bucket) { bucket = { compSum: 0, compN: 0, alive: 0 }; perBrain.set(bt, bucket); }
      if (agent.alive) bucket.alive++;
      if (skill.samples > 0) {
        compSum += skill.composite; compN++;
        tSum += skill.meanTemperatureError; tN++;
        if (skill.windSamples > 0) { wSum += skill.meanWindError; wN++; }
        if (skill.pressureSamples > 0) { prSum += skill.meanPressureError; prN++; }
        pSum += skill.meanPrecipitationError; pN++;
        bucket.compSum += skill.composite; bucket.compN++;
      }
    }
    const perBrainOut: DailySample['perBrain'] = {};
    for (const [bt, b] of perBrain) {
      perBrainOut[bt] = {
        composite: b.compN > 0 ? b.compSum / b.compN : 0,
        alive: b.alive,
      };
    }
    samples.push({
      day,
      composite: compN > 0 ? compSum / compN : 0,
      tMae:      tN > 0 ? tSum / tN : 0,
      precipMae: pN > 0 ? pSum / pN : 0,
      windMae:   wN > 0 ? wSum / wN : 0,
      pressureMae: prN > 0 ? prSum / prN : 0,
      population: living.length,
      perBrain: perBrainOut,
    });
  };

  const unsubTick = engine.events.on('tick', (ev) => {
    if (ev.gameDay !== lastSampledDay) {
      lastSampledDay = ev.gameDay;
      sample(ev.gameDay);
      // Throttle re-render to once per 5 days so the chart isn't constantly
      // recomputing while the player watches.
      if (ev.gameDay % 5 === 0) render();
    }
  });
  const unsubTech = engine.events.on('tech_unlocked', (ev) => {
    unlocks.push({
      day: Math.floor(ev.tick / Math.max(1, engine.config.time.ticksPerDay)),
      node: ev.node ?? `tier${ev.tier}`,
      tier: ev.tier,
    });
    render();
  });
  const unsubDied = engine.events.on('agent_died', (ev) => {
    const agent = engine.agents.get(ev.agentId);
    if (!agent) return;
    deaths.push({
      agentId: ev.agentId,
      agentName: agent.name,
      brainType: agent.brain.type as BrainType,
      bornDay: 0, // every agent currently spawns on day 0
      diedDay: Math.floor(ev.tick / Math.max(1, engine.config.time.ticksPerDay)),
      cause: ev.cause,
    });
    render();
  });

  const render = (): void => {
    root.innerHTML = '';

    const header = document.createElement('h2');
    header.className = 'nv-analytics-panel-title';
    header.textContent = 'Forecast skill over time';
    root.appendChild(header);

    if (samples.length < 2) {
      const empty = document.createElement('div');
      empty.className = 'nv-analytics-empty';
      empty.textContent = 'Gathering data — check back in a few days.';
      root.appendChild(empty);
      return;
    }

    root.appendChild(buildSkillChart(samples, unlocks));

    // v3.x/balance/5 — per-brain-type skill chart, one rolling line per
    // brain. Lets the player see when learners overtake rule-based.
    const brainHeader = document.createElement('h2');
    brainHeader.className = 'nv-analytics-panel-title';
    brainHeader.textContent = 'Skill by brain type';
    root.appendChild(brainHeader);
    root.appendChild(buildPerBrainSkillChart(samples, deaths));

    const variableHeader = document.createElement('h2');
    variableHeader.className = 'nv-analytics-panel-title';
    variableHeader.textContent = 'Per-variable error (lower = better)';
    root.appendChild(variableHeader);
    root.appendChild(buildVariableChart(samples, unlocks));

    const survivalHeader = document.createElement('h2');
    survivalHeader.className = 'nv-analytics-panel-title';
    survivalHeader.textContent = 'Survival timeline';
    root.appendChild(survivalHeader);
    root.appendChild(buildSurvivalTimeline(engine, deaths, lastSampledDay));
  };

  render();

  return () => {
    unsubTick();
    unsubTech();
    unsubDied();
    root.remove();
  };
}

function buildSkillChart(samples: DailySample[], unlocks: readonly TechUnlock[]): SVGSVGElement {
  const W = 320;
  const H = 110;
  const padX = 8;
  const padTop = 6;
  const padBot = 18;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'nv-analytics-chart' });
  svg.setAttribute('preserveAspectRatio', 'none');

  const minDay = samples[0]!.day;
  const maxDay = samples[samples.length - 1]!.day;
  const xSpan = Math.max(1, maxDay - minDay);
  const xAt = (d: number): number => padX + ((d - minDay) / xSpan) * (W - padX * 2);
  const yAt = (frac: number): number => padTop + (1 - frac) * (H - padTop - padBot);

  // Vertical lines at each tier unlock — the money chart.
  for (const u of unlocks) {
    const x = xAt(u.day);
    svg.appendChild(svgEl('line', {
      x1: x, x2: x, y1: padTop, y2: H - padBot,
      stroke: 'var(--nv-brass)',
      'stroke-dasharray': '2 3',
      'stroke-width': '0.8',
      opacity: '0.7',
    }));
    svg.appendChild(svgEl('text', {
      x: x + 2, y: padTop + 8,
      'font-family': 'IBM Plex Mono, monospace', 'font-size': '6',
      fill: 'var(--nv-brass-bright)',
    }, u.node.slice(0, 4)));
  }

  // v3.x/balance/4 — Composite skill smoothed via a 10-sample (≈10-day,
  // since one sample is one in-game day) rolling average. Daily samples
  // are noisy because individual prediction scores swing widely; the
  // smoothed line is the version players can actually read.
  const SMOOTH_WIN = 10;
  const smoothed = samples.map((s, i) => {
    const lo = Math.max(0, i - SMOOTH_WIN + 1);
    const slice = samples.slice(lo, i + 1);
    const avg = slice.reduce((sum, x) => sum + x.composite, 0) / slice.length;
    return { day: s.day, composite: avg };
  });
  const compPath = smoothed.map((s, i) =>
    `${i === 0 ? 'M' : 'L'}${xAt(s.day).toFixed(1)} ${yAt(s.composite).toFixed(1)}`,
  ).join(' ');
  // Filled area under the curve for emphasis.
  const fillPath = compPath +
    ` L${xAt(smoothed[smoothed.length - 1]!.day).toFixed(1)} ${(H - padBot).toFixed(1)}` +
    ` L${xAt(smoothed[0]!.day).toFixed(1)} ${(H - padBot).toFixed(1)} Z`;
  svg.appendChild(svgEl('path', {
    d: fillPath, fill: 'rgba(212, 162, 86, 0.18)', stroke: 'none',
  }));
  svg.appendChild(svgEl('path', {
    d: compPath, fill: 'none', stroke: 'var(--nv-brass-bright)', 'stroke-width': '1.4',
  }));

  // Y-axis labels — 0%, 50%, 100%.
  for (const frac of [0, 0.5, 1]) {
    svg.appendChild(svgEl('text', {
      x: 2, y: yAt(frac) + 2,
      'font-family': 'IBM Plex Mono, monospace', 'font-size': '6',
      fill: 'var(--nv-ink-dim)',
    }, `${Math.round(frac * 100)}%`));
  }

  // X-axis day labels at start and end.
  svg.appendChild(svgEl('text', {
    x: padX, y: H - 4,
    'font-family': 'IBM Plex Mono, monospace', 'font-size': '6',
    fill: 'var(--nv-ink-dim)',
  }, `Day ${minDay}`));
  svg.appendChild(svgEl('text', {
    x: W - padX, y: H - 4,
    'text-anchor': 'end',
    'font-family': 'IBM Plex Mono, monospace', 'font-size': '6',
    fill: 'var(--nv-ink-dim)',
  }, `Day ${maxDay}`));

  return svg;
}

function buildVariableChart(samples: DailySample[], unlocks: readonly TechUnlock[]): SVGSVGElement {
  const W = 320;
  const H = 110;
  const padX = 8;
  const padTop = 6;
  const padBot = 18;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'nv-analytics-chart' });
  svg.setAttribute('preserveAspectRatio', 'none');

  const minDay = samples[0]!.day;
  const maxDay = samples[samples.length - 1]!.day;
  const xSpan = Math.max(1, maxDay - minDay);
  const xAt = (d: number): number => padX + ((d - minDay) / xSpan) * (W - padX * 2);

  // Each line is normalised against its own scale: T-MAE 0..10°C,
  // precip 0..0.5, wind 0..10 m/s, pressure 0..15 hPa.
  const series: { label: string; colour: string; values: number[]; scale: number; threshold?: number }[] = [
    { label: 'T-MAE',    colour: 'var(--nv-frost)',  values: samples.map((s) => s.tMae),     scale: 10 },
    { label: 'Precip',   colour: 'var(--nv-leaf)',   values: samples.map((s) => s.precipMae), scale: 0.5 },
    { label: 'Wind',     colour: '#e68a4a',          values: samples.map((s) => s.windMae),  scale: 10, threshold: 0.001 },
    { label: 'Pressure', colour: '#9d7bff',          values: samples.map((s) => s.pressureMae), scale: 15, threshold: 0.001 },
  ];

  // Vertical unlock lines (faint).
  for (const u of unlocks) {
    const x = xAt(u.day);
    svg.appendChild(svgEl('line', {
      x1: x, x2: x, y1: padTop, y2: H - padBot,
      stroke: 'var(--nv-brass)',
      'stroke-dasharray': '2 3',
      'stroke-width': '0.6',
      opacity: '0.45',
    }));
  }

  for (const s of series) {
    // Skip series that never has data.
    const maxVal = s.values.reduce((m, v) => (v > m ? v : m), 0);
    if (maxVal <= (s.threshold ?? 0)) continue;
    const pts: string[] = [];
    let started = false;
    for (let i = 0; i < samples.length; i++) {
      const v = s.values[i]!;
      if (v <= (s.threshold ?? 0)) { started = false; continue; }
      const x = xAt(samples[i]!.day);
      const y = padTop + (1 - Math.min(1, v / s.scale)) * (H - padTop - padBot);
      pts.push(`${started ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`);
      started = true;
    }
    if (pts.length > 0) {
      svg.appendChild(svgEl('path', {
        d: pts.join(' '), fill: 'none', stroke: s.colour, 'stroke-width': '1.2', opacity: '0.85',
      }));
    }
  }

  // Mini legend at the bottom.
  let lx = padX;
  const ly = H - 4;
  for (const s of series) {
    svg.appendChild(svgEl('rect', { x: lx, y: ly - 4, width: 6, height: 3, fill: s.colour }));
    svg.appendChild(svgEl('text', {
      x: lx + 8, y: ly - 1,
      'font-family': 'IBM Plex Mono, monospace', 'font-size': '6',
      fill: 'var(--nv-ink-dim)',
    }, s.label));
    lx += 56;
  }

  return svg;
}

/**
 * v3.x/balance/5 — Skill over time per brain type. One smoothed line per
 * brain in the same colours as the radar / survival timeline. Each line
 * stops at the last day a sample was recorded for that brain (typically
 * the day the last agent of that type died); a small ✕ marker is dropped
 * at that point. Annotates if a brain crosses rule_based.
 */
function buildPerBrainSkillChart(
  samples: DailySample[],
  deaths: readonly DeathRecord[],
): SVGSVGElement {
  const W = 320;
  const H = 60;
  const padX = 22;
  const padTop = 6;
  const padBot = 14;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'nv-analytics-chart' });
  svg.setAttribute('preserveAspectRatio', 'none');

  const minDay = samples[0]!.day;
  const maxDay = samples[samples.length - 1]!.day;
  const xSpan = Math.max(1, maxDay - minDay);
  const xAt = (d: number): number => padX + ((d - minDay) / xSpan) * (W - padX * 2);
  const yAt = (frac: number): number => padTop + (1 - frac) * (H - padTop - padBot);

  // Y guides at 0/50/100% so the player can read the axis at a glance.
  for (const frac of [0, 0.5, 1]) {
    svg.appendChild(svgEl('line', {
      x1: padX, x2: W - padX, y1: yAt(frac), y2: yAt(frac),
      stroke: 'rgba(212, 162, 86, 0.10)',
      'stroke-width': '0.4',
    }));
    svg.appendChild(svgEl('text', {
      x: 2, y: yAt(frac) + 2,
      'font-family': 'IBM Plex Mono, monospace', 'font-size': '6',
      fill: 'var(--nv-ink-dim)',
    }, `${Math.round(frac * 100)}%`));
  }

  // Group brain types that appeared in any sample.
  const brainsSeen = new Set<BrainType>();
  for (const s of samples) {
    for (const k of Object.keys(s.perBrain) as BrainType[]) brainsSeen.add(k);
  }
  // Last-death day per brain — used to mark the ✕ marker.
  const lastDeathDay = new Map<BrainType, number>();
  for (const d of deaths) {
    const prev = lastDeathDay.get(d.brainType) ?? 0;
    if (d.diedDay > prev) lastDeathDay.set(d.brainType, d.diedDay);
  }

  const SMOOTH_WIN = 10;
  for (const brain of brainsSeen) {
    // Build a rolling-average series for this brain. Skip days where the
    // brain has zero living agents (sample.perBrain[brain] absent or
    // alive===0) to avoid drawing a synthetic 0% across dead periods.
    const points: { day: number; comp: number }[] = [];
    for (let i = 0; i < samples.length; i++) {
      const lo = Math.max(0, i - SMOOTH_WIN + 1);
      let sum = 0; let n = 0;
      for (let j = lo; j <= i; j++) {
        const slot = samples[j]!.perBrain[brain];
        if (slot && slot.alive > 0) { sum += slot.composite; n++; }
      }
      if (n > 0) points.push({ day: samples[i]!.day, comp: sum / n });
    }
    if (points.length < 2) continue;

    const colour = BRAIN_COLOURS[brain] ?? '#888';
    const path = points.map((p, i) =>
      `${i === 0 ? 'M' : 'L'}${xAt(p.day).toFixed(1)} ${yAt(p.comp).toFixed(1)}`,
    ).join(' ');
    svg.appendChild(svgEl('path', {
      d: path, fill: 'none', stroke: colour, 'stroke-width': '1.2', opacity: '0.85',
    }));
    // Drop a marker if the brain went extinct before the run ended.
    const endDay = points[points.length - 1]!.day;
    const totalAlive = (samples[samples.length - 1]!.perBrain[brain]?.alive ?? 0);
    if (totalAlive === 0 && endDay < maxDay) {
      const x = xAt(endDay); const y = yAt(points[points.length - 1]!.comp);
      svg.appendChild(svgEl('text', {
        x: x + 1, y: y + 2,
        'font-family': 'IBM Plex Mono, monospace', 'font-size': '7',
        'font-weight': 'bold', fill: colour,
      }, '✕'));
    }
  }

  // Brain-type legend along the bottom — same colour as lines.
  let lx = padX;
  const ly = H - 2;
  for (const brain of brainsSeen) {
    const colour = BRAIN_COLOURS[brain] ?? '#888';
    svg.appendChild(svgEl('rect', { x: lx, y: ly - 4, width: 6, height: 3, fill: colour }));
    svg.appendChild(svgEl('text', {
      x: lx + 8, y: ly - 1,
      'font-family': 'IBM Plex Mono, monospace', 'font-size': '6',
      fill: 'var(--nv-ink-dim)',
    }, brain));
    lx += 60;
  }

  return svg;
}

function buildSurvivalTimeline(
  engine: SimulationEngine,
  deaths: readonly DeathRecord[],
  lastDay: number,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'nv-analytics-timeline';
  const allAgents = [...engine.agents.values()];
  if (allAgents.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'nv-analytics-empty';
    empty.textContent = 'No agents yet.';
    wrap.appendChild(empty);
    return wrap;
  }
  const maxDay = Math.max(lastDay, 1);
  for (const agent of allAgents) {
    const death = deaths.find((d) => d.agentId === agent.id);
    const endDay = death ? death.diedDay : lastDay;
    const widthPct = (endDay / maxDay) * 100;
    const bt = agent.brain.type as BrainType;
    const colour = BRAIN_COLOURS[bt] ?? '#888';
    const row = document.createElement('div');
    row.className = 'nv-analytics-timeline-row';
    const label = document.createElement('span');
    label.className = 'nv-analytics-timeline-name';
    label.textContent = agent.name;
    const bar = document.createElement('div');
    bar.className = 'nv-analytics-timeline-bar';
    const fill = document.createElement('div');
    fill.className = 'nv-analytics-timeline-fill';
    fill.style.width = `${widthPct}%`;
    fill.style.background = colour;
    if (!agent.alive) fill.style.opacity = '0.55';
    bar.appendChild(fill);
    if (death) {
      const icon = document.createElement('span');
      icon.className = 'nv-analytics-timeline-cause';
      icon.style.left = `${widthPct}%`;
      icon.title = `${death.cause} on day ${death.diedDay}`;
      icon.textContent = CAUSE_ICONS[death.cause] ?? '✱';
      bar.appendChild(icon);
    }
    const meta = document.createElement('span');
    meta.className = 'nv-analytics-timeline-meta';
    meta.textContent = `${agent.alive ? 'alive' : death?.cause ?? 'gone'} · ${bt.replace('_', ' ')}`;
    row.appendChild(label);
    row.appendChild(bar);
    row.appendChild(meta);
    wrap.appendChild(row);
  }
  return wrap;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number>,
  text?: string,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name) as SVGElementTagNameMap[K];
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}
