/* charts.js — research-site v2.
 *
 * Loads the real run data written by tests/research-harness.test.ts and
 * renders:
 *   1. Methodology diagram (hand-rolled SVG)
 *   2. Survival heatmap   — Fig. 01 — brains × tiers × % alive
 *   3. Interactive skill chart with season filter — Fig. 02 — the headline
 *   4. Per-variable MAE bars for the surviving architectures — Fig. 03
 *
 * No synthetic data path remains. If data.json is missing the page renders
 * a single visible error so the broken state is obvious.
 */

const BRAINS = [
  { key: 'rule_based',   label: 'rule-based',   colour: '#4a4a4a' },
  { key: 'q_learning',   label: 'q-learning',   colour: '#3d6a8c' },
  { key: 'neural_net',   label: 'neural net',   colour: '#b06030' },
  { key: 'ppo',          label: 'PPO',          colour: '#8e3a5e' },
  { key: 'evolutionary', label: 'evolutionary', colour: '#4a7a3f' },
];

const BRAIN_LABEL = Object.fromEntries(BRAINS.map((b) => [b.key, b.label]));
const BRAIN_COLOUR = Object.fromEntries(BRAINS.map((b) => [b.key, b.colour]));
const TIER_LABELS = {
  0: 'innate',
  1: 'thermometer',
  2: '+ precip/wind',
  4: '+ barometer + station',
  6: '+ network',
};

// =============================================================================
// Methodology diagram (static SVG)
// =============================================================================

document.getElementById('methodology-diagram').innerHTML = `
<svg viewBox="0 0 680 260" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5"
            markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 Z" fill="#3a3d39"/>
    </marker>
  </defs>

  <g transform="translate(20, 100)">
    <rect class="node-rect" width="130" height="64" rx="1"/>
    <text class="node-text heading" x="65" y="20">PROCEDURAL</text>
    <text class="node-text" x="65" y="40">weather</text>
    <text class="node-text" x="65" y="56">AR(1) + blobs</text>
  </g>

  <g transform="translate(190, 100)">
    <rect class="node-rect" width="120" height="64" rx="1"/>
    <text class="node-text heading" x="60" y="20">SHARED</text>
    <text class="node-text" x="60" y="40">observation</text>
    <text class="node-text" x="60" y="56">vector</text>
  </g>

  <g transform="translate(350, 30)">
    <rect class="node-rect brain" width="160" height="36" rx="1"/>
    <text class="node-text" x="80" y="23">rule-based</text>
  </g>
  <g transform="translate(350, 76)">
    <rect class="node-rect brain" width="160" height="36" rx="1"/>
    <text class="node-text" x="80" y="23">q-learning</text>
  </g>
  <g transform="translate(350, 122)">
    <rect class="node-rect brain" width="160" height="36" rx="1"/>
    <text class="node-text" x="80" y="23">neural net (MLP)</text>
  </g>
  <g transform="translate(350, 168)">
    <rect class="node-rect brain" width="160" height="36" rx="1"/>
    <text class="node-text" x="80" y="23">PPO</text>
  </g>
  <g transform="translate(350, 214)">
    <rect class="node-rect brain" width="160" height="36" rx="1"/>
    <text class="node-text" x="80" y="23">evolutionary</text>
  </g>

  <g transform="translate(550, 100)">
    <rect class="node-rect" width="120" height="64" rx="1"/>
    <text class="node-text heading" x="60" y="20">SCORED</text>
    <text class="node-text" x="60" y="40">composite</text>
    <text class="node-text" x="60" y="56">Brier × 5</text>
  </g>

  <path class="edge" d="M150,132 L190,132"/>
  <path class="edge" d="M310,128 C330,128 340,48 350,48"/>
  <path class="edge" d="M310,130 C330,130 340,94 350,94"/>
  <path class="edge" d="M310,132 L350,140"/>
  <path class="edge" d="M310,134 C330,134 340,186 350,186"/>
  <path class="edge" d="M310,136 C330,136 340,232 350,232"/>
  <path class="edge" d="M510,48 C530,48 540,128 550,128"/>
  <path class="edge" d="M510,94 C530,94 540,130 550,130"/>
  <path class="edge" d="M510,140 L550,132"/>
  <path class="edge" d="M510,186 C530,186 540,134 550,134"/>
  <path class="edge" d="M510,232 C530,232 540,136 550,136"/>
</svg>
`;

// =============================================================================
// Load real run data
// =============================================================================

let RUN = null;

async function loadData() {
  try {
    const res = await fetch('./data.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
    RUN = await res.json();
  } catch (err) {
    showError(err);
    throw err;
  }
}

function showError(err) {
  const panels = ['survival-chart', 'skill-chart', 'variables-chart'];
  for (const id of panels) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.innerHTML = `
      <div style="padding: 24px; font-family: var(--font-mono); font-size: 12px; color: var(--warn);">
        data.json not found — run the harness to regenerate:<br><br>
        <code style="background: var(--bg-deep); padding: 4px 8px;">RESEARCH_HARNESS=1 npx vitest run tests/research-harness.test.ts</code>
        <br><br>error: ${err && err.message ? err.message : err}
      </div>
    `;
  }
}

// =============================================================================
// Fig. 01 — Survival heatmap
// =============================================================================

function renderSurvival() {
  if (!RUN) return;
  const samples = RUN.samples;
  const POP = RUN.meta.population;
  const tiers = RUN.meta.tierSetups.map((s) => s.tier);

  // For each (brain, tier) take the LAST sample's livingAtSampleEnd and divide
  // by population to get the final survival fraction.
  const finals = [];
  for (const brain of BRAINS) {
    for (const tier of tiers) {
      const matching = samples.filter((s) => s.brain === brain.key && s.tier === tier);
      if (matching.length === 0) continue;
      // Take the final sample (highest year+season ordinal).
      const final = matching[matching.length - 1];
      finals.push({
        brainKey: brain.key,
        brain: brain.label,
        tier,
        survival: final.livingAtSampleEnd / POP,
        livingAtSampleEnd: final.livingAtSampleEnd,
      });
    }
  }

  const host = document.getElementById('survival-chart');
  host.innerHTML = '';
  const chart = Plot.plot({
    width: 720,
    height: 240,
    marginLeft: 110,
    marginRight: 28,
    marginTop: 30,
    marginBottom: 60,
    style: { fontFamily: 'JetBrains Mono, monospace', background: 'transparent' },
    x: { label: null, domain: tiers.map(String), tickFormat: (d) => `T${d}`, tickRotate: 0 },
    y: { label: null, domain: BRAINS.map((b) => b.label) },
    color: {
      type: 'linear',
      domain: [0, 1],
      range: ['#cc7755', '#4a7a3f'],
      label: 'fraction alive after 2 yr',
      legend: true,
      width: 260,
    },
    marks: [
      Plot.cell(finals, {
        x: (d) => String(d.tier),
        y: 'brain',
        fill: 'survival',
        stroke: '#ece8db',
        strokeWidth: 2,
      }),
      Plot.text(finals, {
        x: (d) => String(d.tier),
        y: 'brain',
        text: (d) => `${d.livingAtSampleEnd}/${POP}`,
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 12,
        fontWeight: 600,
        fill: (d) => (d.survival > 0.5 ? 'white' : '#1c1d1a'),
      }),
    ],
  });
  host.appendChild(chart);

  document.getElementById('survival-meta').textContent =
    `seed=${RUN.meta.seedBase} · ${RUN.meta.yearsPerRun} yr sim · pop=${POP} · ` +
    `harness took ${Math.round(RUN.meta.elapsedSeconds / 6) / 10} min`;
}

// =============================================================================
// Fig. 02 — Interactive forecast-skill chart with season filter
// =============================================================================

let currentSeason = 'all';

function renderSkill() {
  if (!RUN) return;
  const samples = RUN.samples;
  const tiers = RUN.meta.tierSetups.map((s) => s.tier);

  // Aggregate by (brain, tier). When season filter is "all" we average across
  // the seasons; when a specific season is selected we average across years
  // for just that season.
  const points = [];
  for (const brain of BRAINS) {
    for (const tier of tiers) {
      const matching = samples.filter((s) =>
        s.brain === brain.key &&
        s.tier === tier &&
        (currentSeason === 'all' || s.season === currentSeason),
      );
      if (matching.length === 0) {
        points.push({ brain: brain.label, brainKey: brain.key, tier, skill: 0, predictors: 0, alive: 0 });
        continue;
      }
      // Average where there were predictors; if all zero (collapsed runs), keep 0.
      let skillSum = 0;
      let predSum = 0;
      let aliveSum = 0;
      let n = 0;
      for (const m of matching) {
        if (m.samples > 0) {
          skillSum += m.compositeSkill;
          n += 1;
        }
        predSum += m.samples;
        aliveSum += m.livingAtSampleEnd;
      }
      points.push({
        brain: brain.label,
        brainKey: brain.key,
        tier,
        skill: n > 0 ? skillSum / n : 0,
        predictors: predSum / matching.length,
        alive: aliveSum / matching.length,
      });
    }
  }

  const host = document.getElementById('skill-chart');
  host.innerHTML = '';

  const chart = Plot.plot({
    width: 720,
    height: 380,
    marginLeft: 64,
    marginRight: 28,
    marginTop: 28,
    marginBottom: 54,
    style: { fontFamily: 'JetBrains Mono, monospace', background: 'transparent' },
    x: {
      label: 'tier (observation richness →)',
      domain: [-0.3, Math.max(...tiers) + 0.3],
      ticks: tiers,
      tickFormat: (d) => `T${d}`,
    },
    y: {
      label: 'composite skill (1 − Brier)',
      domain: [0, 1],
      grid: true,
      tickFormat: (d) => d.toFixed(1),
    },
    color: {
      type: 'categorical',
      domain: BRAINS.map((b) => b.label),
      range: BRAINS.map((b) => b.colour),
      legend: true,
    },
    marks: [
      // Vertical guides at instrument-unlock tiers (T1, T2, T4, T6).
      Plot.ruleX([1, 2, 4, 6], { stroke: '#1f3f5e', strokeDasharray: '2,4', strokeOpacity: 0.25 }),
      Plot.text(
        [
          { tier: 1, label: 'thermometer' },
          { tier: 2, label: 'precip / wind' },
          { tier: 4, label: 'station' },
          { tier: 6, label: 'network' },
        ],
        {
          x: 'tier',
          y: 0.97,
          text: 'label',
          fontSize: 9,
          fill: '#1f3f5e',
          fontFamily: 'JetBrains Mono, monospace',
          textAnchor: 'start',
          dx: 4,
        },
      ),
      // Per-brain line. Skip points with zero skill (population collapsed).
      Plot.line(points.filter((p) => p.skill > 0), {
        x: 'tier',
        y: 'skill',
        stroke: 'brain',
        strokeWidth: 1.8,
        curve: 'linear',
      }),
      Plot.dot(points, {
        x: 'tier',
        y: 'skill',
        fill: 'brain',
        r: (d) => 3 + Math.min(6, d.alive),
        stroke: '#ece8db',
        strokeWidth: 1.4,
      }),
      // Mark zero-skill points (population collapse) with an open circle so
      // they read as "no data" not "actually zero skill."
      Plot.dot(points.filter((p) => p.skill === 0), {
        x: 'tier',
        y: 0.02,
        fill: 'white',
        stroke: (d) => BRAIN_COLOUR[d.brainKey],
        strokeWidth: 1.4,
        r: 4,
        symbol: 'times',
      }),
    ],
  });
  host.appendChild(chart);

  // Subtitle with the active filter.
  const sub = document.createElement('div');
  sub.style.cssText =
    'font-family: var(--font-mono); font-size: 10.5px; color: var(--ink-dim);' +
    'letter-spacing: 0.06em; margin: 6px 0 0;';
  const seasonLabel = currentSeason === 'all' ? 'all four seasons' : currentSeason;
  sub.innerHTML =
    `Showing <span style="color: var(--accent);">${seasonLabel}</span> · ` +
    `× = condition where population collapsed before producing predictions`;
  host.appendChild(sub);

  document.getElementById('skill-meta').textContent =
    `seed=${RUN.meta.seedBase} · ${RUN.meta.yearsPerRun} yr sim · pop=${RUN.meta.population} · ` +
    `${RUN.samples.length} samples across the grid`;
}

// =============================================================================
// Fig. 03 — Per-variable MAE bars (rule_based + neural_net only)
// =============================================================================

function renderVariables() {
  if (!RUN) return;
  const samples = RUN.samples;
  const SURVIVING = ['rule_based', 'neural_net'];
  const tiers = RUN.meta.tierSetups.map((s) => s.tier);

  // For each (surviving brain, tier), average tempMae and precipMae across the
  // run.
  const rows = [];
  for (const brainKey of SURVIVING) {
    for (const tier of tiers) {
      const matching = samples.filter((s) =>
        s.brain === brainKey && s.tier === tier && s.samples > 0,
      );
      if (matching.length === 0) continue;
      const tempMae = matching.reduce((a, b) => a + b.meanTemperatureMae, 0) / matching.length;
      const precipMae = matching.reduce((a, b) => a + b.meanPrecipitationMae, 0) / matching.length;
      rows.push({ brain: BRAIN_LABEL[brainKey], brainKey, tier, variable: 'temperature', mae: tempMae });
      rows.push({ brain: BRAIN_LABEL[brainKey], brainKey, tier, variable: 'precipitation', mae: precipMae });
    }
  }

  const host = document.getElementById('variables-chart');
  host.innerHTML = '';
  const chart = Plot.plot({
    width: 720,
    height: 300,
    marginLeft: 70,
    marginRight: 24,
    marginTop: 30,
    marginBottom: 64,
    style: { fontFamily: 'JetBrains Mono, monospace', background: 'transparent' },
    x: {
      label: 'tier →',
      domain: tiers.map(String),
      tickFormat: (d) => `T${d}`,
    },
    y: { label: 'mean abs error (lower is better)', grid: true },
    fx: { label: null, domain: ['temperature', 'precipitation'] },
    color: {
      type: 'categorical',
      domain: SURVIVING.map((k) => BRAIN_LABEL[k]),
      range: SURVIVING.map((k) => BRAIN_COLOUR[k]),
      legend: true,
    },
    marks: [
      Plot.barY(rows, {
        x: (d) => String(d.tier),
        y: 'mae',
        fill: 'brain',
        fx: 'variable',
        insetLeft: 1,
        insetRight: 1,
      }),
    ],
  });
  host.appendChild(chart);

  document.getElementById('variables-meta').textContent =
    `seed=${RUN.meta.seedBase} · rule-based + neural-net only — the two architectures that survived every condition`;
}

// =============================================================================
// Wire season filter pills
// =============================================================================

function wirePills() {
  const pills = document.querySelectorAll('.pill[data-season]');
  pills.forEach((p) => {
    p.addEventListener('click', () => {
      pills.forEach((other) => other.classList.remove('active'));
      p.classList.add('active');
      currentSeason = p.getAttribute('data-season');
      renderSkill();
    });
  });
}

// =============================================================================
// Boot
// =============================================================================

(async () => {
  await loadData();
  renderSurvival();
  renderSkill();
  renderVariables();
  wirePills();
})();
