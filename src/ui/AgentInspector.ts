// AgentInspector — DOM panel shown when an agent is selected.
//
// Subscribes to the SelectionStore for the currently-selected agent id, and
// to the engine's EventBus `tick` event to refresh values once per sim tick.
// Reads everything else directly off the Agent and PredictionTracker.
//
// Spec 2.6/2.7 "Detailed Mode" calls for per-agent inspection; this is the
// 1B implementation, tuned to the rule-based brain. Later phases extend the
// "brain detail" section per brain type.

import type { SimulationEngine, Agent, MemoryEntry } from '@/simulation';
import { ROLE_COLOURS, ROLE_DESCRIPTIONS, ROLE_GLYPHS, ROLE_LABELS } from '@/simulation';
import { ARCHETYPES, type ArchetypeId, TRAIT_NAMES, callingDef } from '@/data';

import { ensureStyles } from './styles';
import type { SelectionStore } from './selection';

export function mountAgentInspector(
  root: HTMLElement,
  engine: SimulationEngine,
  selection: SelectionStore,
): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-inspector';
  container.style.display = 'none';

  const close = document.createElement('button');
  close.className = 'nv-close';
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close agent inspector');
  close.addEventListener('click', () => selection.select(null));
  container.appendChild(close);

  const heading = document.createElement('h1');
  const subtitle = document.createElement('div');
  subtitle.className = 'subtitle';
  container.appendChild(heading);
  container.appendChild(subtitle);

  const personalityEl = document.createElement('div');
  personalityEl.className = 'nv-personality';
  container.appendChild(personalityEl);

  const roleEl = document.createElement('div');
  roleEl.className = 'nv-role-block';
  container.appendChild(roleEl);

  const needsSection = document.createElement('div');
  container.appendChild(needsSection);

  const traitsHeading = document.createElement('h2');
  traitsHeading.textContent = 'Traits';
  const traitsGrid = document.createElement('div');
  traitsGrid.className = 'nv-trait-grid';
  container.appendChild(traitsHeading);
  container.appendChild(traitsGrid);

  const brainHeading = document.createElement('h2');
  brainHeading.textContent = 'Brain';
  const brainRow = document.createElement('div');
  brainRow.style.fontSize = '11px';
  container.appendChild(brainHeading);
  container.appendChild(brainRow);

  const skillRow = document.createElement('div');
  skillRow.className = 'nv-skill-row';
  container.appendChild(skillRow);

  const memoryHeading = document.createElement('h2');
  memoryHeading.textContent = 'Recent memory';
  const memoryList = document.createElement('div');
  memoryList.className = 'nv-memory-list';
  container.appendChild(memoryHeading);
  container.appendChild(memoryList);

  root.appendChild(container);

  let currentId: number | null = null;

  const render = (): void => {
    if (currentId === null) {
      container.style.display = 'none';
      return;
    }
    const agent = engine.agents.get(currentId);
    if (!agent) {
      container.style.display = 'none';
      return;
    }
    container.style.display = 'block';

    const archetype = ARCHETYPES[agent.archetype as ArchetypeId];
    const calling = callingDef(agent.archetype);
    const winters = agent.wintersSurvived;
    const winterNote = winters > 0
      ? ` · ${winters} winter${winters === 1 ? '' : 's'} behind them`
      : '';
    const activity = agent.alive && agent.activityNote ? ` — ${agent.activityNote}` : '';
    const generationNote = agent.generation > 0
      ? ` · Gen ${agent.generation}${agent.inheritedFrom ? ` (after ${agent.inheritedFrom})` : ''}`
      : '';
    heading.textContent = `${agent.name}`;
    const callingLabel = `${calling.glyph} ${calling.displayName}`;
    subtitle.textContent = archetype
      ? `${callingLabel}${winterNote}${generationNote}${activity}${agent.alive ? '' : ` — dead (${agent.deathCause})`}`
      : agent.alive
        ? `alive${winterNote}${generationNote}${activity}`
        : `dead (${agent.deathCause})`;

    renderPersonality(personalityEl, agent);
    renderRole(roleEl, agent);

    renderNeeds(needsSection, agent);
    renderTraits(traitsGrid, agent);
    renderBrain(brainRow, agent, engine.tick);
    renderSkill(skillRow, engine, agent);
    renderMemory(memoryList, agent);
  };

  const unsubSel = selection.subscribe((id) => {
    currentId = id;
    render();
  });
  const unsubTick = engine.events.on('tick', () => {
    if (currentId !== null) render();
  });
  const unsubDied = engine.events.on('agent_died', (ev) => {
    if (ev.agentId === currentId) render();
  });

  render();

  return () => {
    unsubSel();
    unsubTick();
    unsubDied();
    container.remove();
  };
}

/**
 * Convert an agent's traits into a one-line personality description. The
 * strongest and weakest traits pick from phrase banks; the pairing reads
 * naturally most of the time. Only surfaces traits that deviate meaningfully
 * from neutral (0.5) so balanced agents get a quieter sentence.
 */
function personalityBlurb(agent: Agent): string {
  const t = agent.traits;
  const ordered = [
    { key: 'curiosity', v: t.curiosity, hi: 'curious', lo: 'cautious' },
    { key: 'cooperation', v: t.cooperation, hi: 'sociable', lo: 'solitary' },
    { key: 'resilience', v: t.resilience, hi: 'hardy', lo: 'frail' },
    { key: 'stamina', v: t.stamina, hi: 'tireless', lo: 'easily tired' },
    { key: 'learningRate', v: t.learningRate, hi: 'quick-witted', lo: 'slow to learn' },
  ];
  // Pick the two most-deviant traits.
  ordered.sort((a, b) => Math.abs(b.v - 0.5) - Math.abs(a.v - 0.5));
  const top = ordered[0]!;
  const second = ordered[1]!;
  const phraseFor = (entry: typeof top): string =>
    entry.v >= 0.5 ? entry.hi : entry.lo;
  const first = phraseFor(top);
  const also = Math.abs(second.v - 0.5) > 0.12 ? `, ${phraseFor(second)}` : '';
  // Wrap in an in-character sentence.
  return `A ${first}${also} soul who tends to ${verbPhrase(agent)}.`;
}

function verbPhrase(agent: Agent): string {
  // Combine a few trait-driven tendencies into one flavour verb phrase.
  const t = agent.traits;
  if (t.cooperation > 0.7) return 'linger near neighbours';
  if (t.cooperation < 0.35) return 'keep to their own paths';
  if (t.curiosity > 0.7) return 'wander further than most';
  if (t.resilience > 0.7) return 'stay out longer when the weather turns';
  if (t.stamina > 0.7) return 'rarely stop to rest';
  if (t.stamina < 0.4) return 'pause often for breath';
  return 'follow the rhythm of the valley';
}

function renderPersonality(root: HTMLElement, agent: Agent): void {
  root.textContent = personalityBlurb(agent);
}

/**
 * Render the emergent role badge plus the rolling action distribution as
 * a horizontal stacked bar. The role label only "hardens" once the
 * tracker has enough samples — see Roles.ts ROLE_MIN_SAMPLES. Below the
 * badge we draw a tiny stacked bar so the player can see *why* a role
 * was assigned (or why an agent is still a Generalist).
 */
function renderRole(root: HTMLElement, agent: Agent): void {
  root.innerHTML = '';
  const role = agent.currentRole;
  const badge = document.createElement('div');
  badge.className = 'nv-role-badge';
  badge.style.color = ROLE_COLOURS[role];
  badge.innerHTML = `
    <span class="nv-role-glyph">${ROLE_GLYPHS[role]}</span>
    <span class="nv-role-name">${ROLE_LABELS[role]}</span>
  `;
  root.appendChild(badge);

  const desc = document.createElement('div');
  desc.className = 'nv-role-desc';
  desc.textContent = ROLE_DESCRIPTIONS[role];
  root.appendChild(desc);

  // Distribution bar — hidden until the tracker has at least 10 samples
  // (otherwise it'd flicker noisy fragments in the first few ticks).
  if (agent.roles.sampleCount >= 10) {
    const shares = agent.roles.shares();
    const bar = document.createElement('div');
    bar.className = 'nv-role-bar';
    for (const [k, v] of Object.entries(shares)) {
      if (v <= 0) continue;
      const seg = document.createElement('span');
      seg.style.flex = `${v}`;
      seg.style.background = ROLE_COLOURS[k as keyof typeof ROLE_COLOURS];
      seg.title = `${ROLE_LABELS[k as keyof typeof ROLE_LABELS]} — ${Math.round(v * 100)}%`;
      bar.appendChild(seg);
    }
    root.appendChild(bar);
  }
}

function renderNeeds(root: HTMLElement, agent: Agent): void {
  root.innerHTML = '';
  const needs: { label: string; value: number; colour: string }[] = [
    { label: 'Food', value: agent.needs.food, colour: '#ffb35c' },
    { label: 'Water', value: agent.needs.water, colour: '#79c0ff' },
    { label: 'Warmth', value: agent.needs.warmth, colour: '#ff8c7a' },
    { label: 'Energy', value: agent.needs.energy, colour: '#b8ff7a' },
    { label: 'Health', value: agent.needs.health, colour: '#ffffff' },
  ];
  for (const n of needs) {
    const row = document.createElement('div');
    row.className = 'nv-need-row';
    const lbl = document.createElement('span');
    lbl.textContent = n.label;
    const bar = document.createElement('div');
    bar.className = 'bar';
    const fill = document.createElement('div');
    fill.className = 'bar-fill';
    fill.style.width = `${Math.round(n.value * 100)}%`;
    fill.style.background = n.colour;
    bar.appendChild(fill);
    const val = document.createElement('span');
    val.textContent = n.value.toFixed(2);
    row.appendChild(lbl);
    row.appendChild(bar);
    row.appendChild(val);
    root.appendChild(row);
  }
}

function renderTraits(root: HTMLElement, agent: Agent): void {
  root.innerHTML = '';
  for (const trait of TRAIT_NAMES) {
    const lbl = document.createElement('span');
    lbl.className = 'label';
    lbl.textContent = trait;
    const val = document.createElement('span');
    val.textContent = agent.traits[trait].toFixed(2);
    root.appendChild(lbl);
    root.appendChild(val);
  }
}

function renderBrain(root: HTMLElement, agent: Agent, currentTick: number): void {
  const inspect = agent.brain.getInspectionData();
  const action = inspect.lastAction?.kind ?? agent.lastAction.kind;
  root.innerHTML = '';

  // ---- Vibe layer ----
  // One-sentence brain-voiced summary of what the agent currently expects
  // from the weather, plus a confidence bar. This is the line a non-technical
  // viewer reads first — Foldit's score-bar pattern: one legible signal the
  // player trusts before they understand it. The full detail lives below,
  // gated by disclosures.
  const vibe = buildVibeSentence(agent, inspect);
  if (vibe) {
    const vibeLine = document.createElement('div');
    vibeLine.className = 'nv-brain-vibe';
    vibeLine.innerHTML = vibe.html;
    root.appendChild(vibeLine);
    if (vibe.confidence !== null) {
      const bar = document.createElement('div');
      bar.className = 'nv-brain-confbar';
      const fill = document.createElement('div');
      fill.className = 'nv-brain-confbar-fill';
      fill.style.width = `${Math.round(vibe.confidence * 100)}%`;
      bar.appendChild(fill);
      root.appendChild(bar);
    }
  }

  const summary = document.createElement('div');
  summary.className = 'nv-brain-meta';
  summary.textContent = `${inspect.brainType} · last action: ${action}`;
  root.appendChild(summary);

  // Apprenticeship badge — only while the mentor is actually still in
  // charge. Once the warmup window closes the agent's brain is on its
  // own, even though `apprenticeUntilTick` and `mentor` stay populated
  // for the snapshot.
  if (agent.isApprentice(currentTick)) {
    const apprenticeNote = document.createElement('div');
    apprenticeNote.className = 'nv-apprentice-badge';
    apprenticeNote.textContent = `Apprentice — learning from the valley's elders`;
    root.appendChild(apprenticeNote);
  }

  const detail = inspect.detail;
  if (!detail) return;

  // ---- Behaviour layer ----
  // Rolling 200-tick action share — what is this agent ACTUALLY doing
  // recently? This is the v2 behavioural-drift surface: under stress, an
  // adapter's bars look different from a non-adapter's. The viewer sees
  // the divergence as a shape, not a number.
  renderBehaviour(root, agent);

  // ---- Internals layer ----
  // Q-tables, MLP outputs, policy probabilities, fitness — the raw view.
  // Closed by default; opening this is an opt-in for ML-curious players.
  const internals = document.createElement('details');
  internals.className = 'nv-brain-internals';
  const internalsSummary = document.createElement('summary');
  internalsSummary.textContent = 'Show internals';
  internals.appendChild(internalsSummary);
  const internalsBody = document.createElement('div');
  internalsBody.className = 'nv-brain-internals-body';
  internals.appendChild(internalsBody);
  root.appendChild(internals);
  root = internalsBody; // delegate the existing rendering into the body

  // Q-learning detail: top actions list plus state/epsilon.
  if (inspect.brainType === 'q_learning') {
    const d = detail as {
      stateKey: string;
      statesVisited: number;
      epsilon: number;
      lastDelta: number;
      topActions: { action: string; q: number }[];
    };
    const meta = document.createElement('div');
    meta.className = 'nv-brain-meta';
    meta.textContent = `states ${d.statesVisited} · ε ${d.epsilon} · last δ ${d.lastDelta}`;
    root.appendChild(meta);
    renderScoredList(root, 'Q-values for this state', d.topActions.map((a) => ({ label: a.action, value: a.q })));
    return;
  }

  // PPO detail: state value plus top policy probabilities.
  if (inspect.brainType === 'ppo') {
    const d = detail as {
      stateValue: number;
      bufferSize: number;
      updatesRun: number;
      lastLoss: number;
      topActions: { action: string; prob: number }[];
    };
    const meta = document.createElement('div');
    meta.className = 'nv-brain-meta';
    meta.textContent = `V(s) ${d.stateValue} · rollout ${d.bufferSize} · updates ${d.updatesRun} · loss ${d.lastLoss}`;
    root.appendChild(meta);
    renderScoredList(
      root,
      'Policy π(a|s)',
      d.topActions.map((a) => ({ label: a.action, value: a.prob, barMax: 1 })),
    );
    return;
  }

  // Neural net: forecast preview + loss.
  if (inspect.brainType === 'neural_net') {
    const d = detail as {
      rollingLoss: number;
      trainedSteps: number;
      predictedTempC: number | null;
      predictedPrecip: number | null;
      predictedWindMs: number | null;
    };
    const meta = document.createElement('div');
    meta.className = 'nv-brain-meta';
    meta.textContent = `steps ${d.trainedSteps} · loss ${d.rollingLoss}`;
    root.appendChild(meta);
    const forecast = document.createElement('div');
    forecast.className = 'nv-brain-meta';
    const t = d.predictedTempC !== null ? `${d.predictedTempC}°C` : '—';
    const p = d.predictedPrecip !== null ? d.predictedPrecip : '—';
    const w = d.predictedWindMs !== null ? `${d.predictedWindMs} m/s` : '—';
    forecast.textContent = `forecast T=${t} P=${p} wind=${w}`;
    root.appendChild(forecast);
    return;
  }

  // Evolutionary: fitness + generation + top linear scores.
  if (inspect.brainType === 'evolutionary') {
    const d = detail as {
      generation: number;
      fitness: number;
      temperature: number;
      topScores: { action: string; score: number }[];
    };
    const meta = document.createElement('div');
    meta.className = 'nv-brain-meta';
    meta.textContent = `gen ${d.generation} · fitness ${d.fitness} · T ${d.temperature}`;
    root.appendChild(meta);
    renderScoredList(root, 'Linear scores', d.topScores.map((a) => ({ label: a.action, value: a.score })));
    return;
  }
}

/**
 * Render the agent's rolling action share as horizontal bars per role
 * category. Pulls directly from the RoleTracker's 200-tick window. The
 * v2 framing: behavioural drift is the show. The bars are the show.
 */
function renderBehaviour(root: HTMLElement, agent: Agent): void {
  const shares = agent.roles.shares();
  const sampleCount = agent.roles.sampleCount;
  const wrapper = document.createElement('div');
  wrapper.className = 'nv-brain-behaviour';
  const header = document.createElement('div');
  header.className = 'nv-brain-behaviour-header';
  header.innerHTML =
    `<span>Recent actions</span>` +
    `<span class="nv-brain-behaviour-meta">${sampleCount} tick${sampleCount === 1 ? '' : 's'} of history</span>`;
  wrapper.appendChild(header);

  const ROLE_LABEL_BARS: { role: keyof typeof shares; label: string }[] = [
    { role: 'farmer',          label: 'Tending fields' },
    { role: 'builder',         label: 'Building / wood' },
    { role: 'explorer',        label: 'Moving / exploring' },
    { role: 'scholar',         label: 'Researching' },
    { role: 'weather_watcher', label: 'Reading instruments' },
    { role: 'communicator',    label: 'Sharing observations' },
    { role: 'generalist',      label: 'Other / idle' },
  ];
  const list = document.createElement('div');
  list.className = 'nv-brain-behaviour-bars';
  for (const row of ROLE_LABEL_BARS) {
    const share = shares[row.role] ?? 0;
    if (share <= 0 && row.role !== 'generalist') continue; // skip zero rows except idle
    const lineEl = document.createElement('div');
    lineEl.className = 'nv-brain-behaviour-row';
    const labelEl = document.createElement('span');
    labelEl.className = 'nv-brain-behaviour-label';
    labelEl.textContent = row.label;
    const barEl = document.createElement('div');
    barEl.className = 'nv-brain-behaviour-bar';
    const fillEl = document.createElement('div');
    fillEl.className = 'nv-brain-behaviour-fill';
    fillEl.style.width = `${Math.round(share * 100)}%`;
    barEl.appendChild(fillEl);
    const pctEl = document.createElement('span');
    pctEl.className = 'nv-brain-behaviour-pct';
    pctEl.textContent = `${Math.round(share * 100)}%`;
    lineEl.appendChild(labelEl);
    lineEl.appendChild(barEl);
    lineEl.appendChild(pctEl);
    list.appendChild(lineEl);
  }
  wrapper.appendChild(list);
  root.appendChild(wrapper);
}

function renderScoredList(
  root: HTMLElement,
  title: string,
  items: { label: string; value: number; barMax?: number }[],
): void {
  const h = document.createElement('div');
  h.className = 'nv-brain-meta';
  h.textContent = title;
  root.appendChild(h);
  const list = document.createElement('div');
  list.className = 'nv-brain-list';
  // Normalise bar widths. If caller supplied barMax (e.g. 1 for probabilities)
  // use it directly; otherwise stretch the largest absolute value across the bar.
  let maxAbs = 0;
  for (const it of items) if (Math.abs(it.value) > maxAbs) maxAbs = Math.abs(it.value);
  for (const it of items) {
    const row = document.createElement('div');
    row.className = 'nv-brain-row';
    const label = document.createElement('span');
    label.textContent = it.label;
    const bar = document.createElement('div');
    bar.className = 'bar';
    const fill = document.createElement('div');
    fill.className = 'bar-fill';
    const normBase = it.barMax ?? (maxAbs || 1);
    const pct = Math.min(100, Math.max(0, (Math.abs(it.value) / normBase) * 100));
    fill.style.width = `${pct}%`;
    fill.style.background = it.value >= 0 ? '#8fd17a' : '#ff8c7a';
    bar.appendChild(fill);
    const val = document.createElement('span');
    val.textContent = it.value.toFixed(2);
    row.appendChild(label);
    row.appendChild(bar);
    row.appendChild(val);
    list.appendChild(row);
  }
  root.appendChild(list);
}

/**
 * Build the one-line brain-voiced summary that opens the brain panel:
 *
 *   "Marn's reading says rain by evening — 73%"
 *
 * Returns null when the brain has no prediction yet. Brain type colours
 * the verb so a player gradually recognises rule-based vs Q-learning vs
 * NN by tone, matching the chronicle dialogue style.
 */
function buildVibeSentence(
  agent: Agent,
  inspect: ReturnType<Agent['brain']['getInspectionData']>,
): { html: string; confidence: number | null } | null {
  const pred = inspect.lastPrediction;
  if (!pred) return null;
  const conf = pred.confidence ?? 0;
  const what = vibeForecastNoun(pred);
  const sentence = vibeSentence(inspect.brainType, agent.name, what);
  const confPct = Math.round(conf * 100);
  const html =
    `<em>${sentence}.</em>` +
    ` <span class="nv-brain-conf">${confPct}%</span>`;
  return { html, confidence: conf };
}

/**
 * Compose a single brain-voiced sentence about the agent's current
 * forecast. Five brain types produce five distinct readings of the same
 * underlying prediction:
 *   rule_based   — "Marn expects rain by evening"
 *   q_learning   — "Marn recognises a pattern: rain by evening"
 *   neural_net   — "Marn's reading points to rain by evening"
 *   evolutionary — "Marn's instinct says rain by evening"
 *   ppo          — "Marn judges rain by evening likely"
 */
function vibeSentence(brainType: string, name: string, forecast: string): string {
  switch (brainType) {
    case 'q_learning':
      return `${name} recognises a pattern: ${forecast}`;
    case 'neural_net':
      return `${name}'s reading points to ${forecast}`;
    case 'evolutionary':
      return `${name}'s instinct says ${forecast}`;
    case 'ppo':
      return `${name} judges ${forecast} likely`;
    case 'rule_based':
    default:
      return `${name} expects ${forecast}`;
  }
}

function vibeForecastNoun(
  pred: { temperatureC?: number; precipitation?: number; windSpeed?: number },
): string {
  // Precipitation drives the headline if it's meaningful — rain is the
  // most actionable thing the player cares about.
  if ((pred.precipitation ?? 0) >= 0.35) return 'heavy rain by evening';
  if ((pred.precipitation ?? 0) >= 0.12) return 'rain on the way';
  const t = pred.temperatureC;
  if (t !== undefined) {
    if (t < 0) return 'a hard frost';
    if (t < 6) return 'a cold day';
    if (t > 28) return 'a hot day';
    if (t > 22) return 'a warm day';
  }
  return 'fair weather to hold';
}

function renderSkill(root: HTMLElement, engine: SimulationEngine, agent: Agent): void {
  const skill = engine.predictions.agentSkill(agent.id);
  root.innerHTML = '';
  if (skill.samples === 0) {
    root.textContent = 'Prediction skill: no samples yet';
    return;
  }
  // v3.x/2 — Composite is the headline number; per-variable breakdown
  // moves into an expandable "Forecast detail" section underneath. T-MAE
  // is no longer shown in the headline anywhere.
  const compositePct = Math.round(skill.composite * 100);
  const headline = document.createElement('div');
  headline.innerHTML =
    `<strong>Forecast skill ${compositePct}%</strong>` +
    ` <span style="color:var(--nv-ink-dim);font-family:var(--nv-font-mono);font-size:10px;">— ${skill.samples} samples · Brier ${skill.brierMean.toFixed(3)}</span>`;
  root.appendChild(headline);

  const details = document.createElement('details');
  details.className = 'nv-skill-detail';
  const summary = document.createElement('summary');
  summary.textContent = 'Forecast detail';
  details.appendChild(summary);
  const body = document.createElement('div');
  body.className = 'nv-skill-detail-body';
  const lines: string[] = [];
  lines.push(`Temperature MAE ${skill.meanTemperatureError.toFixed(2)}°C`);
  lines.push(`Precipitation MAE ${skill.meanPrecipitationError.toFixed(3)}`);
  if (skill.windSamples > 0) lines.push(`Wind MAE ${skill.meanWindError.toFixed(2)} m/s`);
  if (skill.pressureSamples > 0) lines.push(`Pressure MAE ${skill.meanPressureError.toFixed(2)} hPa`);
  if (skill.humiditySamples > 0) lines.push(`Humidity MAE ${skill.meanHumidityError.toFixed(3)}`);
  body.innerHTML = lines.map((l) => `<div>${l}</div>`).join('');
  details.appendChild(body);
  root.appendChild(details);
}

// v2A: per-inspector filter + sort state, persists across re-renders.
let memoryFilter: string = 'all';
let memorySort: 'time' | 'importance' = 'time';

function renderMemory(root: HTMLElement, agent: Agent): void {
  root.innerHTML = '';

  // Filter chips
  const chips = document.createElement('div');
  chips.className = 'nv-memory-chips';
  const FILTERS: { key: string; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'reflection', label: 'Reflections' },
    { key: 'prediction', label: 'Predictions' },
    { key: 'action', label: 'Actions' },
    { key: 'outcome', label: 'Outcomes' },
    { key: 'communication', label: 'Talk' },
    { key: 'summary', label: 'Summaries' },
  ];
  for (const f of FILTERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nv-memory-chip';
    btn.textContent = f.label;
    btn.classList.toggle('active', memoryFilter === f.key);
    btn.addEventListener('click', () => {
      memoryFilter = f.key;
      renderMemory(root, agent);
    });
    chips.appendChild(btn);
  }
  // Sort toggle
  const sortBtn = document.createElement('button');
  sortBtn.type = 'button';
  sortBtn.className = 'nv-memory-chip nv-memory-sort';
  sortBtn.textContent = memorySort === 'importance' ? '☆ importance' : '↻ recent';
  sortBtn.addEventListener('click', () => {
    memorySort = memorySort === 'importance' ? 'time' : 'importance';
    renderMemory(root, agent);
  });
  chips.appendChild(sortBtn);
  root.appendChild(chips);

  let entries = [...agent.memory.recent()];
  if (memoryFilter !== 'all') entries = entries.filter((e) => e.type === memoryFilter);
  if (memorySort === 'importance') {
    entries.sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0));
  } else {
    entries.reverse(); // newest first
  }
  // Cap at 20 rendered entries to keep the panel tractable.
  entries = entries.slice(0, 20);

  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'entry';
    empty.textContent = 'No memories matching this filter yet.';
    root.appendChild(empty);
    return;
  }
  for (const e of entries) {
    const div = document.createElement('div');
    div.className = 'entry nv-memory-entry';
    div.dataset['type'] = e.type;
    const imp = e.importance ?? 0;
    const importancePip = document.createElement('span');
    importancePip.className = 'nv-memory-pip';
    importancePip.style.opacity = `${Math.max(0.2, imp).toFixed(2)}`;
    importancePip.title = `Importance ${imp.toFixed(2)}`;
    const text = document.createElement('span');
    text.className = 'nv-memory-text';
    text.textContent = describe(e);
    div.appendChild(importancePip);
    div.appendChild(text);
    root.appendChild(div);
  }
}

function describe(entry: MemoryEntry): string {
  const t = `t${entry.tick}`;
  // The new MemoryStream writes actionTaken; the legacy ring buffer wrote
  // action. Read both for backwards-compatibility on saved games.
  const action = entry.actionTaken ?? entry.action;
  if (entry.type === 'action' && action) {
    const a = action;
    if (a.kind === 'move') return `${t}  move (${a.dx}, ${a.dy})`;
    if (a.kind === 'gather') return `${t}  gather ${a.resource}`;
    if (a.kind === 'build') return `${t}  build ${a.building}`;
    return `${t}  ${a.kind}`;
  }
  const prediction = entry.predictionMade ?? entry.prediction;
  if (entry.type === 'prediction' && prediction) {
    return `${t}  predict T=${prediction.temperatureC.toFixed(1)}°C precip=${prediction.precipitation.toFixed(2)}`;
  }
  if (entry.type === 'observation') {
    const w = entry.weatherSnapshot;
    if (w?.temperatureC !== undefined) return `${t}  observed ${w.temperatureC.toFixed(1)}°C`;
    return `${t}  observed`;
  }
  const needDelta = entry.outcome?.needDeltas ?? entry.needDelta;
  if (entry.type === 'outcome' && needDelta) {
    const delta = Object.entries(needDelta)
      .map(([k, v]) => `${k}${v! >= 0 ? '+' : ''}${v!.toFixed(2)}`)
      .join(' ');
    return `${t}  outcome ${delta}`;
  }
  if (entry.type === 'reflection') return `${t}  ${entry.note ?? 'reflection'}`;
  if (entry.type === 'summary') return `${t}  ${entry.note ?? 'summary'}`;
  if (entry.type === 'communication') {
    const peer = entry.communicationWith ?? '?';
    return `${t}  shared with #${peer}`;
  }
  return `${t}  ${entry.type}`;
}
