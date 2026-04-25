// SeasonalSkillPanel — historical per-season skill table.
//
// At the end of each in-game season, this panel commits a summary row:
//   Year N <Season> | Composite Skill | Best Variable | Worst Variable
//
// "Best/worst variable" is the skill axis (Temp / Precip / Wind / Pressure)
// with the highest / lowest accuracy for that season. Variables for which
// no instrument has unlocked are excluded from the comparison.
//
// Building this view answers two real questions: (a) is winter actually
// harder to predict? (b) is skill improving year over year?

import type { SimulationEngine } from '@/simulation';
import type { Season } from '@/simulation';

import { ensureStyles } from './styles';

interface SeasonRecord {
  year: number;
  season: Season;
  composite: number;
  bestVar: { name: string; skill: number } | null;
  worstVar: { name: string; skill: number } | null;
}

/** Accumulator running through the current season; reset on season_change. */
interface Accumulator {
  ticks: number;
  composite: number; compN: number;
  tempMae: number; tempN: number;
  precipMae: number; precipN: number;
  windMae: number; windN: number;
  pressureMae: number; pressureN: number;
}

const fresh = (): Accumulator => ({
  ticks: 0,
  composite: 0, compN: 0,
  tempMae: 0, tempN: 0,
  precipMae: 0, precipN: 0,
  windMae: 0, windN: 0,
  pressureMae: 0, pressureN: 0,
});

export function mountSeasonalSkillPanel(
  root: HTMLElement,
  engine: SimulationEngine,
): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-seasonal-panel';
  root.appendChild(container);

  const intro = document.createElement('div');
  intro.className = 'nv-seasonal-intro';
  intro.textContent = 'Per-season skill — committed at each season change.';
  container.appendChild(intro);

  const table = document.createElement('table');
  table.className = 'nv-seasonal-table';
  container.appendChild(table);

  const records: SeasonRecord[] = [];
  let acc = fresh();
  let currentYear = engine.year;
  let currentSeason: Season = engine.season;

  const sample = (): void => {
    acc.ticks++;
    for (const a of engine.livingAgents()) {
      const s = engine.predictions.agentSkill(a.id);
      if (s.samples > 0) {
        acc.composite += s.composite; acc.compN++;
        acc.tempMae += s.meanTemperatureError; acc.tempN++;
        acc.precipMae += s.meanPrecipitationError; acc.precipN++;
      }
      if (s.windSamples > 0) { acc.windMae += s.meanWindError; acc.windN++; }
      if (s.pressureSamples > 0) { acc.pressureMae += s.meanPressureError; acc.pressureN++; }
    }
  };

  const commitSeason = (): void => {
    if (acc.compN === 0) {
      acc = fresh();
      return;
    }
    const tSkill = acc.tempN > 0 ? Math.max(0, 1 - Math.min(1, (acc.tempMae / acc.tempN) / 5)) : -1;
    const pSkill = acc.precipN > 0 ? Math.max(0, 1 - Math.min(1, (acc.precipMae / acc.precipN) / 0.6)) : -1;
    const wSkill = acc.windN > 0 ? Math.max(0, 1 - Math.min(1, (acc.windMae / acc.windN) / 6)) : -1;
    const prSkill = acc.pressureN > 0 ? Math.max(0, 1 - Math.min(1, (acc.pressureMae / acc.pressureN) / 8)) : -1;
    const candidates = [
      { name: 'Temp', skill: tSkill },
      { name: 'Precip', skill: pSkill },
      { name: 'Wind', skill: wSkill },
      { name: 'Pressure', skill: prSkill },
    ].filter((c) => c.skill >= 0);
    let best: { name: string; skill: number } | null = null;
    let worst: { name: string; skill: number } | null = null;
    for (const c of candidates) {
      if (!best || c.skill > best.skill) best = c;
      if (!worst || c.skill < worst.skill) worst = c;
    }
    records.push({
      year: currentYear,
      season: currentSeason,
      composite: acc.composite / acc.compN,
      bestVar: best,
      worstVar: worst,
    });
    acc = fresh();
    render();
  };

  const render = (): void => {
    table.innerHTML = '';
    if (records.length === 0) {
      table.innerHTML = '<tr><td class="empty">No season has finished yet.</td></tr>';
      return;
    }
    const head = document.createElement('tr');
    for (const h of ['Year', 'Season', 'Skill', 'Best', 'Worst']) {
      const th = document.createElement('th');
      th.textContent = h;
      head.appendChild(th);
    }
    table.appendChild(head);
    // Newest at top so the most recent season is visible without scrolling.
    for (const r of [...records].reverse()) {
      const tr = document.createElement('tr');
      const td = (text: string, cls?: string): HTMLElement => {
        const c = document.createElement('td');
        c.textContent = text;
        if (cls) c.className = cls;
        return c;
      };
      tr.appendChild(td(`Y${r.year}`));
      tr.appendChild(td(seasonLabel(r.season)));
      tr.appendChild(td(`${Math.round(r.composite * 100)}%`, 'num'));
      tr.appendChild(td(r.bestVar ? `${r.bestVar.name} (${Math.round(r.bestVar.skill * 100)}%)` : '—'));
      tr.appendChild(td(r.worstVar ? `${r.worstVar.name} (${Math.round(r.worstVar.skill * 100)}%)` : '—'));
      table.appendChild(tr);
    }
  };

  // Sample every 12 ticks (once per in-game day) — cheap.
  let tickN = 0;
  const unsubTick = engine.events.on('tick', (ev) => {
    tickN++;
    if (tickN % 12 === 0) sample();
    // Year tracking (fallback in case season_change doesn't fire on the
    // first tick of the run).
    currentYear = ev.year;
  });
  const unsubSeason = engine.events.on('season_change', (ev) => {
    currentSeason = ev.from; // the just-completed season
    commitSeason();
    currentSeason = ev.to;
    currentYear = ev.year;
  });

  render();

  return () => {
    unsubTick();
    unsubSeason();
    container.remove();
  };
}

function seasonLabel(s: Season): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
