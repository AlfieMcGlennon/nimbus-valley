// Analytics — live sparklines for population, mean needs, prediction skill.
//
// Collects a per-day sample so the series length stays bounded and readable
// over long runs. Toggleable via a small button in the top toolbar.

import type { SimulationEngine } from '@/simulation';

import { ensureStyles } from './styles';

const MAX_SAMPLES = 80;

export function mountAnalytics(
  root: HTMLElement,
): {
  destroy: () => void;
  attach: (engine: SimulationEngine) => () => void;
} {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-panel nv-analytics';
  container.style.display = 'none';

  const heading = document.createElement('h2');
  heading.textContent = 'Analytics';
  container.appendChild(heading);

  const popSvg = createSparkline();
  const needsSvg = createSparkline();
  const skillSvg = createSparkline();

  container.appendChild(makeRow('Population', popSvg.el));
  container.appendChild(makeRow('Mean needs', needsSvg.el));
  container.appendChild(makeRow('Pred. T-MAE', skillSvg.el));

  root.appendChild(container);

  let attachedCleanup: (() => void) | null = null;

  const attach = (engine: SimulationEngine): (() => void) => {
    const population: number[] = [];
    const meanNeeds: number[] = [];
    const meanTmae: number[] = [];

    const sample = (): void => {
      const living = engine.livingAgents();
      population.push(living.length);
      if (living.length === 0) {
        meanNeeds.push(0);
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
        for (const a of living) {
          const skill = engine.predictions.agentSkill(a.id);
          if (skill.samples > 0) {
            tmaeSum += skill.meanTemperatureError;
            tmaeN += 1;
          }
        }
        meanTmae.push(tmaeN > 0 ? tmaeSum / tmaeN : 0);
      }
      while (population.length > MAX_SAMPLES) population.shift();
      while (meanNeeds.length > MAX_SAMPLES) meanNeeds.shift();
      while (meanTmae.length > MAX_SAMPLES) meanTmae.shift();
      popSvg.draw(population, `${population[population.length - 1]}`);
      needsSvg.draw(meanNeeds, meanNeeds[meanNeeds.length - 1]!.toFixed(2));
      skillSvg.draw(meanTmae, meanTmae[meanTmae.length - 1]!.toFixed(2));
    };

    // Sample once per in-game day.
    let lastDay = -1;
    const unsubTick = engine.events.on('tick', (ev) => {
      if (ev.gameDay !== lastDay) {
        lastDay = ev.gameDay;
        sample();
      }
    });

    return () => {
      unsubTick();
    };
  };

  const toggle = (visible: boolean, engine: SimulationEngine): void => {
    container.style.display = visible ? 'block' : 'none';
    if (visible && !attachedCleanup) attachedCleanup = attach(engine);
  };

  // The returned object lets main.ts attach the engine when it exists.
  return {
    destroy: () => {
      attachedCleanup?.();
      container.remove();
    },
    attach: (engine) => {
      if (attachedCleanup) attachedCleanup();
      attachedCleanup = attach(engine);
      toggle(true, engine);
      return () => {
        attachedCleanup?.();
        attachedCleanup = null;
        toggle(false, engine);
      };
    },
  };
}

function makeRow(label: string, svg: SVGSVGElement): HTMLElement {
  const row = document.createElement('div');
  row.className = 'nv-analytics-row';
  const lbl = document.createElement('div');
  lbl.className = 'nv-analytics-label';
  lbl.textContent = label;
  row.appendChild(lbl);
  row.appendChild(svg);
  return row;
}

interface Sparkline {
  el: SVGSVGElement;
  draw: (values: readonly number[], valueLabel: string) => void;
}

function createSparkline(): Sparkline {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
  svg.classList.add('nv-sparkline');
  svg.setAttribute('viewBox', `0 0 ${MAX_SAMPLES} 24`);
  svg.setAttribute('preserveAspectRatio', 'none');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('stroke', '#79c0ff');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke-width', '1.2');
  svg.appendChild(path);

  const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  label.setAttribute('x', `${MAX_SAMPLES - 2}`);
  label.setAttribute('y', '10');
  label.setAttribute('text-anchor', 'end');
  label.setAttribute('font-size', '8');
  label.setAttribute('fill', '#c9d4ff');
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
        const y = 22 - ((values[i]! - min) / span) * 20;
        cmds.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
      }
      path.setAttribute('d', cmds.join(' '));
    },
  };
}
