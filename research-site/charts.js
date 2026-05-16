// charts.js — renders the headline figure for the research-note essay.
//
// Loads v2-profile-sweep.json (produced by the v2 profile-sweep harness)
// and draws two side-by-side heatmaps: composite forecast skill vs. survival
// rate. Same five architectures (rows) × five perturbation profiles
// (columns). The point of the figure is the visual contrast — skill cells
// stay tight; survival cells diverge.
//
// Pure DOM + SVG. No d3, no Observable Plot. Keeps the page small and
// fast to load on first paint.

const ARCH_LABELS = {
  rule_based:   'Rule-based',
  q_learning:   'Q-learning',
  neural_net:   'Neural net',
  ppo:          'PPO',
  evolutionary: 'Evolutionary',
};
const PROFILE_LABELS = {
  calm_baseline:   'Calm',
  single_sharp:    'Single shock',
  chained_triple:  'Chained',
  slow_drift:      'Slow drift',
  storm_cascade:   'Storm cascade',
};

(async function init() {
  const target = document.getElementById('headline-chart');
  if (!target) return;
  try {
    const response = await fetch('./v2-profile-sweep.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const sweep = await response.json();
    renderHeadline(target, sweep);
  } catch (err) {
    target.innerHTML = `<div class="chart-error">Couldn't load harness output: ${err.message}. ` +
                       `Run the v2 profile-sweep harness to generate <code>v2-profile-sweep.json</code>.</div>`;
  }
})();

function renderHeadline(host, sweep) {
  const archs = sweep.meta.architectures;
  const profiles = sweep.meta.profiles;
  const pop = sweep.meta.populationPerVillage;

  // Pick the FINAL sample per (profile × architecture).
  const cells = {}; // cells[profile][arch] = { skill, survival }
  for (const p of profiles) cells[p] = {};
  for (const s of sweep.samples) {
    if (!cells[s.profile][s.architecture] ||
        cells[s.profile][s.architecture].year < s.year ||
        (cells[s.profile][s.architecture].year === s.year && s.season === 'winter')) {
      cells[s.profile][s.architecture] = {
        skill: s.meanCompositeSkill,
        survival: s.livingAgents / pop,
        year: s.year,
      };
    }
  }

  const wrap = document.createElement('div');
  wrap.className = 'headline-wrap';

  wrap.appendChild(buildHeatmap({
    title: 'Forecast skill at run end',
    subtitle: 'composite skill, 0 → 1. The cells are tight.',
    profiles, archs, cells,
    valueOf: (c) => c?.skill ?? null,
    colour: 'skill',
    fmt: (v) => v == null ? '' : Math.round(v * 100) + '%',
  }));
  wrap.appendChild(buildHeatmap({
    title: 'Survival at run end',
    subtitle: 'fraction of villagers alive. The cells are not.',
    profiles, archs, cells,
    valueOf: (c) => c?.survival ?? null,
    colour: 'survival',
    fmt: (v) => v == null ? '' : Math.round(v * 100) + '%',
  }));

  host.innerHTML = '';
  host.appendChild(wrap);
}

function buildHeatmap({ title, subtitle, profiles, archs, cells, valueOf, colour, fmt }) {
  const section = document.createElement('div');
  section.className = 'heatmap';
  section.innerHTML = `<h3>${title}</h3><p class="heatmap-sub">${subtitle}</p>`;

  const table = document.createElement('table');
  table.className = 'heatmap-table';

  const head = document.createElement('thead');
  const headRow = document.createElement('tr');
  headRow.appendChild(document.createElement('th'));
  for (const p of profiles) {
    const th = document.createElement('th');
    th.textContent = PROFILE_LABELS[p] ?? p;
    headRow.appendChild(th);
  }
  head.appendChild(headRow);
  table.appendChild(head);

  const body = document.createElement('tbody');
  for (const a of archs) {
    const tr = document.createElement('tr');
    const labelTh = document.createElement('th');
    labelTh.className = 'row-label';
    labelTh.textContent = ARCH_LABELS[a] ?? a;
    tr.appendChild(labelTh);
    for (const p of profiles) {
      const td = document.createElement('td');
      const v = valueOf(cells[p]?.[a]);
      td.style.background = colourFor(colour, v);
      td.style.color = textColourFor(colour, v);
      td.textContent = fmt(v);
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
  table.appendChild(body);

  section.appendChild(table);
  return section;
}

// Heatmap colouring. Skill cells use a brass scale tied to [0.6, 0.95] —
// the empirical range across all sweep cells — so the colour variance
// over the actual span of the data is visible. Survival cells use a
// red → green scale tied to [0, 1].
function colourFor(kind, v) {
  if (v == null) return 'rgba(255,255,255,0.04)';
  if (kind === 'skill') {
    const t = Math.max(0, Math.min(1, (v - 0.6) / 0.35));
    return `rgba(212, 162, 86, ${0.10 + 0.55 * t})`;
  }
  // survival
  const t = Math.max(0, Math.min(1, v));
  const r = Math.round(217 - (217 - 155) * t);
  const g = Math.round(106 + (194 - 106) * t);
  const b = Math.round(106 + (122 - 106) * t);
  return `rgba(${r}, ${g}, ${b}, 0.75)`;
}
function textColourFor(_kind, v) {
  if (v == null) return 'rgba(255,255,255,0.4)';
  return 'rgba(255,255,255,0.95)';
}
