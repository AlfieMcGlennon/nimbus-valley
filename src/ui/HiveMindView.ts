// HiveMindView — cross-community snapshot embedded in the dashboard rail.
//
// Renders one card per community in a side-by-side / stacked layout so
// the player can see at a glance how parallel villages diverge under
// independent research paths. This is the petri-dish surface — the
// research artefact for the "twin villages" scenario family.
//
// Each card shows:
//   - Village name + population
//   - Tech tier progress (current / 6) with a fill bar
//   - Composite forecast skill % (the headline number)
//   - 30-sample rolling skill sparkline (one sample per in-game day)
//   - Brain-mix dot string (one dot per agent, coloured by brain type)
//
// The sparkline is what tells the visual story of "Village A diverged
// from Village B at day 80 when the second one unlocked the barometer".

import type { Community, SimulationEngine } from '@/simulation';
import {
  architecturePalette,
  architectureSigilSVG,
  ARCHITECTURE_PALETTE,
} from '@/data';
import type { BrainType } from '@/config';

import { ensureStyles } from './styles';

const SPARK_LENGTH = 30; // ~30 in-game days of history per community

/**
 * Look up a brain type's primary colour from the shared palette. Defaults to
 * a neutral grey when the brain type isn't in the canonical set.
 */
function brainColour(type: string): string {
  return (ARCHITECTURE_PALETTE as Record<string, { primary: string } | undefined>)[type]?.primary
    ?? '#8a8a8a';
}

/**
 * Pick the architecture identity for a community by examining its agents'
 * brain types. Returns the dominant (most-common) brain type — for the
 * v2 framing where each village is one architecture, this is unambiguous.
 */
function dominantBrainType(c: Community): BrainType | null {
  const counts = new Map<BrainType, number>();
  for (const a of c.allAgents()) {
    const t = a.brain.type;
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  let best: BrainType | null = null;
  let bestN = 0;
  for (const [t, n] of counts) {
    if (n > bestN) { best = t; bestN = n; }
  }
  return best;
}

export function mountHiveMindView(host: HTMLElement, engine: SimulationEngine): () => void {
  ensureStyles();

  const section = document.createElement('div');
  section.className = 'nv-hivemind';
  host.appendChild(section);

  // Per-community rolling skill history. Keyed by community id; each
  // entry is an oldest-first array of composite-skill samples in [0, 1].
  const histories: Map<string, number[]> = new Map();
  let lastDay = -1;

  const render = (): void => {
    // Petri-dish view is only meaningful with two or more communities.
    if (engine.communities.size < 2) {
      section.style.display = 'none';
      return;
    }
    section.style.display = '';
    section.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'nv-hivemind-header';
    header.textContent = 'Village comparison';
    section.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'nv-hivemind-grid';
    section.appendChild(grid);

    for (const c of engine.communities.values()) {
      grid.appendChild(buildCommunityCard(engine, c, histories.get(c.id) ?? []));
    }
  };

  // Sample once per in-game day so the sparkline buffer represents a
  // consistent time axis rather than tick-frequency noise.
  const sample = (): void => {
    const ticksPerDay = engine.config.time.ticksPerDay;
    const day = Math.floor(engine.tick / Math.max(1, ticksPerDay));
    if (day === lastDay) return;
    lastDay = day;
    for (const c of engine.communities.values()) {
      const history = histories.get(c.id) ?? [];
      const living = c.livingAgents();
      let compSum = 0;
      let n = 0;
      for (const a of living) {
        const s = engine.predictions.agentSkill(a.id);
        if (s.samples > 0) {
          compSum += s.composite;
          n++;
        }
      }
      history.push(n > 0 ? compSum / n : 0);
      while (history.length > SPARK_LENGTH) history.shift();
      histories.set(c.id, history);
    }
  };

  let tickCount = 0;
  const unsub = engine.events.on('tick', () => {
    sample();
    // Re-render less often than every tick — the sparkline only changes
    // once per day, brain mix changes on death/respawn.
    if (tickCount++ % 40 === 0) render();
  });
  render();

  return () => {
    unsub();
    section.remove();
  };
}

/**
 * Build one community card showing the petri-dish-relevant metrics for
 * a single village. Composed of header (name + pop), tier progress bar,
 * skill headline + sparkline, brain-mix dot string.
 */
function buildCommunityCard(
  engine: SimulationEngine,
  c: Community,
  history: readonly number[],
): HTMLElement {
  const card = document.createElement('div');
  card.className = 'nv-hivemind-card';

  // v2 — tint the card by the dominant architecture's palette so villages
  // are visually distinct at a glance, matching the Civ-VI radar / Northgard
  // colour-identity pattern.
  const dom = dominantBrainType(c);
  if (dom) {
    const palette = architecturePalette(dom);
    card.style.borderLeft = `3px solid ${palette.accent}`;
    card.style.background = palette.tintBg;
  }

  // Header row: sigil + village name + architecture name + population
  const header = document.createElement('div');
  header.className = 'nv-hivemind-card-header';
  if (dom) {
    const sigil = document.createElement('span');
    sigil.className = 'nv-hivemind-card-sigil';
    sigil.innerHTML = architectureSigilSVG(dom, 22);
    header.appendChild(sigil);
  }
  const name = document.createElement('span');
  name.className = 'nv-hivemind-card-name';
  name.textContent = c.name;
  const pop = document.createElement('span');
  pop.className = 'nv-hivemind-card-pop';
  pop.textContent = `Pop ${c.livingAgents().length}/${c.size}`;
  header.appendChild(name);
  header.appendChild(pop);
  card.appendChild(header);

  // Architecture subtitle (e.g. "Rule-based — A fixed seasonal prior...")
  if (dom) {
    const palette = architecturePalette(dom);
    const subtitle = document.createElement('div');
    subtitle.className = 'nv-hivemind-card-arch';
    subtitle.textContent = `${palette.shortName} — ${palette.tagline}`;
    card.appendChild(subtitle);
  }

  // Tier progress
  const tierLine = document.createElement('div');
  tierLine.className = 'nv-hivemind-tier';
  const tier = c.research.currentTier;
  const tierLabel = document.createElement('span');
  tierLabel.textContent = `Tier ${tier} / 6`;
  const tierBar = document.createElement('div');
  tierBar.className = 'nv-hivemind-tier-bar';
  const tierFill = document.createElement('div');
  tierFill.className = 'nv-hivemind-tier-bar-fill';
  tierFill.style.width = `${Math.round((tier / 6) * 100)}%`;
  tierBar.appendChild(tierFill);
  tierLine.appendChild(tierLabel);
  tierLine.appendChild(tierBar);
  card.appendChild(tierLine);

  // Adaptation Δ headline — change in skill over the last 30 days of
  // history. This is the v2 framing: "how fast are they changing" matters
  // more than "where are they". Skill is shown as a smaller secondary metric.
  const living = c.livingAgents();
  let compSum = 0;
  let n = 0;
  for (const a of living) {
    const s = engine.predictions.agentSkill(a.id);
    if (s.samples > 0) {
      compSum += s.composite;
      n++;
    }
  }
  const skill = n > 0 ? compSum / n : 0;
  const earliest = history.length > 0 ? history[0]! : skill;
  const latest = history.length > 0 ? history[history.length - 1]! : skill;
  const delta = latest - earliest;
  const adaptClass =
    delta > 0.005 ? 'nv-hivemind-adapt up'
    : delta < -0.005 ? 'nv-hivemind-adapt down'
    : 'nv-hivemind-adapt flat';

  const adaptLine = document.createElement('div');
  adaptLine.className = 'nv-hivemind-adaptline';
  const sign = delta >= 0 ? '+' : '';
  adaptLine.innerHTML =
    `<span class="${adaptClass}">${sign}${(delta * 100).toFixed(1)}%</span>` +
    `<span class="nv-hivemind-adapt-sub">adaptation Δ over last ${history.length || 0} days</span>`;
  card.appendChild(adaptLine);

  const skillLine = document.createElement('div');
  skillLine.className = 'nv-hivemind-skill';
  skillLine.innerHTML =
    `<span class="nv-hivemind-skill-secondary">Current skill ${Math.round(skill * 100)}%</span>` +
    (n > 0 ? `<span class="nv-hivemind-skill-sub">${n} predictors</span>` : '');
  card.appendChild(skillLine);

  const sparkSvg = buildSparkline(history);
  card.appendChild(sparkSvg);

  // Brain mix dot string
  if (living.length > 0) {
    const brainRow = document.createElement('div');
    brainRow.className = 'nv-hivemind-brains';
    for (const a of living) {
      const dot = document.createElement('span');
      dot.className = 'nv-hivemind-brain-dot';
      dot.style.background = brainColour(a.brain.type);
      dot.title = a.brain.type;
      brainRow.appendChild(dot);
    }
    card.appendChild(brainRow);
  }

  return card;
}

/**
 * Compose a thin SVG sparkline from a rolling skill history. Y axis is
 * fixed [0, 1] so the visual height encodes skill directly rather than
 * being normalised — players can compare across cards by eye.
 */
function buildSparkline(history: readonly number[]): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('nv-hivemind-spark');
  svg.setAttribute('viewBox', `0 0 ${SPARK_LENGTH} 24`);
  svg.setAttribute('preserveAspectRatio', 'none');
  if (history.length < 2) return svg;
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'var(--nv-brass)');
  path.setAttribute('stroke-width', '1.5');
  const stepX = SPARK_LENGTH / (history.length - 1);
  const commands: string[] = [];
  for (let i = 0; i < history.length; i++) {
    const x = i * stepX;
    const y = 22 - history[i]! * 20;
    commands.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  path.setAttribute('d', commands.join(' '));
  svg.appendChild(path);
  return svg;
}
