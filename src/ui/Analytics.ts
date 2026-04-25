// Analytics — live sparklines embedded in the dashboard rail.
//
// Mounts into whatever container is passed in. Records a sample once per
// in-game day for three series: population, mean-of-needs, mean T-MAE.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

const MAX_SAMPLES = 80;

interface AnalyticsHandle {
  destroy: () => void;
  attach: (engine: SimulationEngine) => () => void;
}

export function mountAnalytics(host: HTMLElement): AnalyticsHandle {
  ensureStyles();

  const popSvg = createSparkline('var(--nv-brass-bright)');
  const needsSvg = createSparkline('var(--nv-leaf)');
  const skillSvg = createSparkline('var(--nv-brass)');
  const tmaeSvg = createSparkline('var(--nv-frost)');

  host.appendChild(row('Population', popSvg.el));
  host.appendChild(row('Needs (mean)', needsSvg.el));
  host.appendChild(row('Forecast skill', skillSvg.el));
  host.appendChild(row('T-MAE °C', tmaeSvg.el));

  let attachedCleanup: (() => void) | null = null;

  const attach = (engine: SimulationEngine): (() => void) => {
    const population: number[] = [];
    const meanNeeds: number[] = [];
    const meanComposite: number[] = [];
    const meanTmae: number[] = [];

    const sample = (): void => {
      const living = engine.livingAgents();
      population.push(living.length);
      if (living.length === 0) {
        meanNeeds.push(0);
        meanComposite.push(0);
        meanTmae.push(0);
      } else {
        let sum = 0;
        for (const a of living) {
          sum +=
            (a.needs.food + a.needs.water + a.needs.warmth + a.needs.health + a.needs.energy) / 5;
        }
        meanNeeds.push(sum / living.length);
        let tmaeSum = 0;
        let tmaeN = 0;
        let compSum = 0;
        let compN = 0;
        for (const a of living) {
          const skill = engine.predictions.agentSkill(a.id);
          if (skill.samples > 0) {
            tmaeSum += skill.meanTemperatureError;
            tmaeN += 1;
            compSum += skill.composite;
            compN += 1;
          }
        }
        meanTmae.push(tmaeN > 0 ? tmaeSum / tmaeN : 0);
        meanComposite.push(compN > 0 ? compSum / compN : 0);
      }
      while (population.length > MAX_SAMPLES) population.shift();
      while (meanNeeds.length > MAX_SAMPLES) meanNeeds.shift();
      while (meanComposite.length > MAX_SAMPLES) meanComposite.shift();
      while (meanTmae.length > MAX_SAMPLES) meanTmae.shift();
      popSvg.draw(population, `${population[population.length - 1]}`);
      needsSvg.draw(meanNeeds, meanNeeds[meanNeeds.length - 1]!.toFixed(2));
      skillSvg.draw(
        meanComposite,
        `${Math.round((meanComposite[meanComposite.length - 1]! ?? 0) * 100)}%`,
      );
      tmaeSvg.draw(meanTmae, meanTmae[meanTmae.length - 1]!.toFixed(2));
    };

    let lastDay = -1;
    const unsubTick = engine.events.on('tick', (ev) => {
      if (ev.gameDay !== lastDay) {
        lastDay = ev.gameDay;
        sample();
      }
    });
    sample();

    return () => {
      unsubTick();
    };
  };

  return {
    destroy: () => {
      attachedCleanup?.();
      // Host likely removed by the dashboard — children will be GCed.
    },
    attach: (engine) => {
      if (attachedCleanup) attachedCleanup();
      attachedCleanup = attach(engine);
      return () => {
        attachedCleanup?.();
        attachedCleanup = null;
      };
    },
  };
}

function row(label: string, svg: SVGSVGElement): HTMLElement {
  const el = document.createElement('div');
  el.className = 'nv-analytics-row';
  const lbl = document.createElement('div');
  lbl.className = 'nv-analytics-label';
  lbl.textContent = label;
  el.appendChild(lbl);
  el.appendChild(svg);
  return el;
}

interface Sparkline {
  el: SVGSVGElement;
  draw: (values: readonly number[], valueLabel: string) => void;
}

function createSparkline(stroke: string): Sparkline {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
  svg.classList.add('nv-sparkline');
  svg.setAttribute('viewBox', `0 0 ${MAX_SAMPLES} 26`);
  svg.setAttribute('preserveAspectRatio', 'none');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('stroke', stroke);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke-width', '1.2');
  svg.appendChild(path);

  const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  label.setAttribute('x', `${MAX_SAMPLES - 2}`);
  label.setAttribute('y', '9');
  label.setAttribute('text-anchor', 'end');
  label.setAttribute('font-size', '7');
  label.setAttribute('font-family', 'IBM Plex Mono, monospace');
  label.setAttribute('fill', 'var(--nv-ink-soft)');
  svg.appendChild(label);

  return {
    el: svg,
    draw(values, valueLabel) {
      label.textContent = valueLabel;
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
      const step = MAX_SAMPLES / Math.max(1, values.length - 1);
      const cmds: string[] = [];
      for (let i = 0; i < values.length; i++) {
        const x = i * step;
        const y = 24 - ((values[i]! - min) / span) * 20;
        cmds.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
      }
      path.setAttribute('d', cmds.join(' '));
    },
  };
}
