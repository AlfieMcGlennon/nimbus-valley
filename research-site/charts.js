/* charts.js — vision mock-up of the research-pivot visual layer.
 *
 * Synthetic illustrative data renders the five chart families recommended by
 * the framing research:
 *   1. The unlock-tier step chart (the headline visual)
 *   2. A methodology diagram (hand-rolled SVG)
 *   3. Per-variable skill heatmap
 *   4. Truth-vs-prediction strip plot
 *   5. Pareto: skill vs compute cost
 *
 * Numbers below are plausible-shaped illustrative values, NOT live runs.
 * Each chart carries a `footer-meta` line in the surrounding HTML so the
 * reader knows what's a sim run and what's a mock-up.
 */

const BRAINS = [
  { key: 'rule_based',   label: 'rule-based',  colour: '#6b6a63' },
  { key: 'q_learning',   label: 'q-learning',  colour: '#5a8ca8' },
  { key: 'neural_net',   label: 'neural net',  colour: '#b48a4a' },
  { key: 'ppo',          label: 'PPO',         colour: '#a45a78' },
  { key: 'evolutionary', label: 'evolutionary',colour: '#6f8f5a' },
];

const BRAIN_COLOUR = Object.fromEntries(BRAINS.map((b) => [b.key, b.colour]));

// ============================================================================
// 1. Hero — unlock-tier step chart
// ============================================================================

const TIER_LABELS = {
  0: 'innate',
  1: 'thermometer',
  2: 'precip + wind',
  3: 'barometer',
  4: 'station',
  5: 'comms',
  6: 'network',
  7: 'circulation',
  8: 'numerical',
  9: 'omniscience',
};

// Plausible illustrative skill curves. Captures the finding: rule-based is
// strong at tier 0 and plateaus; RL hugs persistence and creeps up slowly;
// supervised NN ramps up rapidly once instruments arrive.
const TIER_SKILL = {
  rule_based:   [0.45, 0.55, 0.62, 0.68, 0.72, 0.74, 0.76, 0.77, 0.78, 0.79],
  q_learning:   [0.42, 0.48, 0.57, 0.66, 0.72, 0.76, 0.79, 0.81, 0.82, 0.83],
  neural_net:   [0.40, 0.52, 0.65, 0.74, 0.81, 0.85, 0.88, 0.90, 0.91, 0.92],
  ppo:          [0.38, 0.42, 0.48, 0.55, 0.62, 0.66, 0.69, 0.71, 0.72, 0.73],
  evolutionary: [0.36, 0.40, 0.46, 0.52, 0.58, 0.62, 0.66, 0.69, 0.71, 0.72],
};

const heroData = [];
for (const brain of BRAINS) {
  for (let t = 0; t <= 9; t++) {
    heroData.push({
      tier: t,
      brain: brain.label,
      brainKey: brain.key,
      skill: TIER_SKILL[brain.key][t],
    });
  }
}

const INSTRUMENT_TIERS = [
  { tier: 1, label: 'thermometer' },
  { tier: 3, label: 'barometer' },
  { tier: 4, label: 'station' },
  { tier: 6, label: 'network' },
];

const heroChart = Plot.plot({
  width: 700,
  height: 360,
  marginLeft: 56,
  marginRight: 32,
  marginTop: 28,
  marginBottom: 48,
  style: { fontFamily: 'IBM Plex Mono, monospace', background: 'transparent' },
  x: {
    label: 'tech tier (observation richness →)',
    domain: [0, 9],
    ticks: 10,
    tickFormat: (d) => String(d),
  },
  y: {
    label: 'composite skill (1 − Brier)',
    domain: [0.3, 1.0],
    grid: true,
    tickFormat: (d) => d.toFixed(2),
  },
  color: { type: 'categorical', domain: BRAINS.map((b) => b.label), range: BRAINS.map((b) => b.colour) },
  marks: [
    // Vertical dashed guides at instrument unlocks
    Plot.ruleX(INSTRUMENT_TIERS, {
      x: 'tier',
      stroke: '#b48a4a',
      strokeDasharray: '3,3',
      strokeOpacity: 0.45,
    }),
    Plot.text(INSTRUMENT_TIERS, {
      x: 'tier',
      y: 0.98,
      text: 'label',
      fontFamily: 'IBM Plex Mono, monospace',
      fontSize: 9.5,
      fill: '#b48a4a',
      textAnchor: 'start',
      dx: 4,
      dy: 0,
    }),
    // Step lines per brain
    Plot.line(heroData, {
      x: 'tier',
      y: 'skill',
      stroke: 'brain',
      strokeWidth: 1.8,
      curve: 'step-after',
    }),
    Plot.dot(heroData, {
      x: 'tier',
      y: 'skill',
      fill: 'brain',
      r: 2.2,
    }),
  ],
});
document.getElementById('hero-chart').appendChild(heroChart);

// Legend
const heroLegend = Plot.legend({
  color: {
    type: 'categorical',
    domain: BRAINS.map((b) => b.label),
    range: BRAINS.map((b) => b.colour),
  },
  style: { fontFamily: 'IBM Plex Mono, monospace', fontSize: 11, background: 'transparent' },
});
document.getElementById('hero-chart').appendChild(heroLegend);

// ============================================================================
// 2. Methodology diagram — hand-rolled SVG
// ============================================================================

const methodologyDiv = document.getElementById('methodology-diagram');
methodologyDiv.innerHTML = `
<svg viewBox="0 0 660 240" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 Z" fill="#3a3b38"/>
    </marker>
  </defs>

  <!-- Weather generator -->
  <g transform="translate(20, 90)">
    <rect class="node-rect" width="120" height="60" rx="2"/>
    <text class="node-text label" x="60" y="20">SIM</text>
    <text class="node-text" x="60" y="38">procedural</text>
    <text class="node-text" x="60" y="52">weather</text>
  </g>

  <!-- Observation -->
  <g transform="translate(180, 90)">
    <rect class="node-rect" width="110" height="60" rx="2"/>
    <text class="node-text label" x="55" y="20">SHARED</text>
    <text class="node-text" x="55" y="38">observation</text>
    <text class="node-text" x="55" y="52">vector</text>
  </g>

  <!-- Five brains stack -->
  <g transform="translate(330, 30)">
    <rect class="node-rect brain" width="140" height="34" rx="2"/>
    <text class="node-text" x="70" y="22">rule-based</text>
  </g>
  <g transform="translate(330, 72)">
    <rect class="node-rect brain" width="140" height="34" rx="2"/>
    <text class="node-text" x="70" y="22">q-learning</text>
  </g>
  <g transform="translate(330, 114)">
    <rect class="node-rect brain" width="140" height="34" rx="2"/>
    <text class="node-text" x="70" y="22">neural net (MLP)</text>
  </g>
  <g transform="translate(330, 156)">
    <rect class="node-rect brain" width="140" height="34" rx="2"/>
    <text class="node-text" x="70" y="22">PPO</text>
  </g>
  <g transform="translate(330, 198)">
    <rect class="node-rect brain" width="140" height="34" rx="2"/>
    <text class="node-text" x="70" y="22">evolutionary</text>
  </g>

  <!-- Score -->
  <g transform="translate(510, 90)">
    <rect class="node-rect" width="130" height="60" rx="2"/>
    <text class="node-text label" x="65" y="20">SCORE</text>
    <text class="node-text" x="65" y="38">Brier × 5</text>
    <text class="node-text" x="65" y="52">→ composite</text>
  </g>

  <!-- Edges -->
  <path class="edge" d="M140,120 L180,120"/>
  <path class="edge" d="M290,118 C310,118 320,47 330,47"/>
  <path class="edge" d="M290,120 C310,120 320,89 330,89"/>
  <path class="edge" d="M290,120 L330,131"/>
  <path class="edge" d="M290,122 C310,122 320,173 330,173"/>
  <path class="edge" d="M290,123 C310,123 320,215 330,215"/>
  <path class="edge" d="M470,47 C490,47 500,118 510,118"/>
  <path class="edge" d="M470,89 C490,89 500,120 510,120"/>
  <path class="edge" d="M470,131 L510,122"/>
  <path class="edge" d="M470,173 C490,173 500,122 510,122"/>
  <path class="edge" d="M470,215 C490,215 500,124 510,124"/>
</svg>
`;

// ============================================================================
// 3. Per-variable skill heatmap
// ============================================================================

const VARIABLES = ['temperature', 'precipitation', 'wind', 'pressure', 'humidity'];

// Skill against climatology baseline. 0.0 = climatology, 1.0 = perfect.
// Captures finding: NN wins on smooth signals; rule-based wins on wind
// (mechanical); RL flat across the board.
const VARIABLE_SKILL = {
  rule_based:   [0.30, 0.22, 0.42, 0.18, 0.20],
  q_learning:   [0.32, 0.28, 0.31, 0.28, 0.22],
  neural_net:   [0.42, 0.38, 0.36, 0.40, 0.34],
  ppo:          [0.22, 0.20, 0.20, 0.22, 0.18],
  evolutionary: [0.26, 0.18, 0.24, 0.20, 0.16],
};

const heatmapData = [];
for (const brain of BRAINS) {
  VARIABLES.forEach((v, i) => {
    heatmapData.push({
      brain: brain.label,
      variable: v,
      skill: VARIABLE_SKILL[brain.key][i],
    });
  });
}

const heatmapChart = Plot.plot({
  width: 700,
  height: 240,
  marginLeft: 110,
  marginRight: 32,
  marginTop: 32,
  marginBottom: 48,
  style: { fontFamily: 'IBM Plex Mono, monospace', background: 'transparent' },
  x: { label: null, domain: VARIABLES, tickRotate: 0 },
  y: { label: null, domain: BRAINS.map((b) => b.label) },
  color: {
    type: 'linear',
    domain: [0, 0.4],
    range: ['#ece8dc', '#b48a4a'],
    label: 'skill vs climatology',
    legend: true,
    width: 240,
  },
  marks: [
    Plot.cell(heatmapData, {
      x: 'variable',
      y: 'brain',
      fill: 'skill',
      stroke: 'white',
      strokeWidth: 1,
    }),
    Plot.text(heatmapData, {
      x: 'variable',
      y: 'brain',
      text: (d) => d.skill.toFixed(2),
      fontFamily: 'IBM Plex Mono, monospace',
      fontSize: 11,
      fill: (d) => (d.skill > 0.28 ? 'white' : '#3a3b38'),
    }),
  ],
});
document.getElementById('heatmap-chart').appendChild(heatmapChart);

// ============================================================================
// 4. Truth-vs-prediction strip plot
// ============================================================================

const PRECIP_BINS = ['dry', 'light', 'moderate', 'heavy'];
const PRECIP_COLOURS = {
  dry:      '#ece8dc',
  light:    '#cdc0a8',
  moderate: '#8aa6b4',
  heavy:    '#3a5566',
};

// Deterministic pseudo-random year of binned precipitation.
function pseudoYear(seed) {
  const out = [];
  let s = seed | 0;
  for (let d = 0; d < 360; d++) {
    s = ((s * 1664525) + 1013904223) | 0;
    const r = ((s >>> 0) % 1000) / 1000;
    // Seasonal modulation — wetter in winter/spring (days 0–90, 270–360).
    const season = Math.sin((d / 360) * 2 * Math.PI + 1.0);
    const wetness = 0.35 + season * 0.18;
    if (r < wetness * 0.55) out.push('dry');
    else if (r < wetness * 0.80) out.push('light');
    else if (r < wetness * 0.95) out.push('moderate');
    else out.push('heavy');
  }
  return out;
}

const truth = pseudoYear(42);

// Each brain's predictions match truth N% of the time, plus a brain-typed
// error pattern (rule-based gets persistence-style errors; RL collapses to
// 'dry' a lot; NN gets occasional misses but high overall match rate).
function makePredictions(truth, brainKey) {
  const match = {
    rule_based:   0.72,
    q_learning:   0.70,
    neural_net:   0.82,
    ppo:          0.62, // collapsed-to-persistence pattern
    evolutionary: 0.66,
  }[brainKey];
  let s = brainKey.length * 1000 + 17;
  const out = [];
  for (let d = 0; d < truth.length; d++) {
    s = ((s * 1103515245) + 12345) | 0;
    const r = ((s >>> 0) % 1000) / 1000;
    if (r < match) {
      out.push(truth[d]);
    } else if (brainKey === 'ppo') {
      // PPO collapses to dry/light a lot.
      out.push(r < match + 0.13 ? 'dry' : 'light');
    } else if (brainKey === 'rule_based') {
      // Rule-based makes persistence-style errors — predicts yesterday.
      out.push(truth[Math.max(0, d - 1)]);
    } else {
      out.push(PRECIP_BINS[(s >>> 8) % 4]);
    }
  }
  return out;
}

const stripRows = [
  { brain: 'truth',        key: 'truth',        series: truth },
  ...BRAINS.map((b) => ({
    brain: b.label,
    key: b.key,
    series: makePredictions(truth, b.key),
  })),
];

const stripData = [];
for (const row of stripRows) {
  for (let d = 0; d < row.series.length; d++) {
    const v = row.series[d];
    const match = row.key === 'truth' || v === truth[d];
    stripData.push({
      brain: row.brain,
      day: d,
      bin: v,
      match,
    });
  }
}

const stripChart = Plot.plot({
  width: 700,
  height: 200,
  marginLeft: 110,
  marginRight: 16,
  marginTop: 12,
  marginBottom: 36,
  style: { fontFamily: 'IBM Plex Mono, monospace', background: 'transparent' },
  x: { label: 'day of year', domain: [0, 360], ticks: 6 },
  y: {
    label: null,
    domain: ['truth', 'rule-based', 'q-learning', 'neural net', 'PPO', 'evolutionary'],
  },
  color: {
    type: 'categorical',
    domain: PRECIP_BINS,
    range: PRECIP_BINS.map((b) => PRECIP_COLOURS[b]),
  },
  marks: [
    Plot.cell(stripData, {
      x: 'day',
      y: 'brain',
      fill: (d) => (d.match ? PRECIP_COLOURS[d.bin] : '#a45a78'),
      stroke: null,
      inset: 0,
    }),
  ],
});
document.getElementById('strip-chart').appendChild(stripChart);

const stripLegend = document.createElement('div');
stripLegend.style.cssText =
  'font-family: IBM Plex Mono, monospace; font-size: 11px; color: #6b6a63;' +
  'display: flex; gap: 18px; margin-top: 6px; flex-wrap: wrap; align-items: center;';
stripLegend.innerHTML = `
  <span style="display:inline-flex;align-items:center;gap:6px;">
    <span style="width:12px;height:12px;background:${PRECIP_COLOURS.dry};display:inline-block;"></span>dry</span>
  <span style="display:inline-flex;align-items:center;gap:6px;">
    <span style="width:12px;height:12px;background:${PRECIP_COLOURS.light};display:inline-block;"></span>light</span>
  <span style="display:inline-flex;align-items:center;gap:6px;">
    <span style="width:12px;height:12px;background:${PRECIP_COLOURS.moderate};display:inline-block;"></span>moderate</span>
  <span style="display:inline-flex;align-items:center;gap:6px;">
    <span style="width:12px;height:12px;background:${PRECIP_COLOURS.heavy};display:inline-block;"></span>heavy</span>
  <span style="display:inline-flex;align-items:center;gap:6px;margin-left:18px;">
    <span style="width:12px;height:12px;background:#a45a78;display:inline-block;"></span>mismatch with truth</span>
`;
document.getElementById('strip-chart').appendChild(stripLegend);

// ============================================================================
// 5. Pareto: skill vs compute cost
// ============================================================================

const PARETO = [
  { brain: 'rule-based',  key: 'rule_based',   compute:  0.8, skill: 0.79 },
  { brain: 'q-learning',  key: 'q_learning',   compute:  3.4, skill: 0.83 },
  { brain: 'neural net',  key: 'neural_net',   compute: 18.0, skill: 0.92 },
  { brain: 'PPO',         key: 'ppo',          compute: 24.0, skill: 0.73 },
  { brain: 'evolutionary',key: 'evolutionary', compute: 11.0, skill: 0.72 },
];

const paretoChart = Plot.plot({
  width: 700,
  height: 320,
  marginLeft: 56,
  marginRight: 56,
  marginTop: 28,
  marginBottom: 56,
  style: { fontFamily: 'IBM Plex Mono, monospace', background: 'transparent' },
  x: { label: 'compute (CPU tick-seconds per evaluation →)', type: 'log', domain: [0.5, 40], grid: true },
  y: { label: 'final composite skill (1 − Brier)', domain: [0.65, 1.0], grid: true },
  marks: [
    Plot.dot(PARETO, {
      x: 'compute',
      y: 'skill',
      r: 8,
      fill: (d) => BRAIN_COLOUR[d.key],
      stroke: 'white',
      strokeWidth: 1.5,
    }),
    Plot.text(PARETO, {
      x: 'compute',
      y: 'skill',
      text: 'brain',
      dy: -16,
      fontFamily: 'IBM Plex Mono, monospace',
      fontSize: 11,
      fill: (d) => BRAIN_COLOUR[d.key],
    }),
  ],
});
document.getElementById('pareto-chart').appendChild(paretoChart);
