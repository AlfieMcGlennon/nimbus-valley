// TechCelebration — full-viewport tier-unlock overlay (v3.x).
//
// Subscribes to engine `tech_unlocked` events and shows a pausable celebration
// regardless of which scene the player is in. (The old per-scene overlay
// in IndoorHubScene only fired while the player was at the hub — meaning
// most unlocks during normal play were silent.)
//
// Display modes (set on the GameConfig.player.display) drive popup depth:
//   simple   — short friendly headline + flavour, "Resume" button.
//   standard — + chronicle line + composite skill before/after.
//   detailed — + history blurb + observation unlocks + per-variable estimates.
// "Learn More" disclosures expand the simple/standard view to the detailed
// content without forcing a setting change.

import type { DisplayMode, GameConfig } from '@/config';
import {
  NODE_META,
  type SimulationEngine,
  type TechNode,
} from '@/simulation';

import { buildGoalPicker } from './GoalPicker';
import { ensureStyles } from './styles';
import { instrumentSprite } from '@/scenes/pixelArt';

/**
 * The instrument sprite(s) shown as the celebration's headline illustration.
 * Concept-only nodes (pattern_analysis, observation_network, etc.) get an
 * empty list — the celebration just shows the title and text.
 */
const ILLUSTRATION_FOR_NODE: Readonly<Record<string, readonly Parameters<typeof instrumentSprite>[0][]>> = Object.freeze({
  innate: [],
  thermometer: ['thermometer'],
  precipwind: ['rain_gauge', 'anemometer'],
  barometer: ['barometer'],
  wind_patterns: ['wind_vane'],
  soil_moisture: [],
  hygrometer: ['hygrometer'],
  pressure_tendency: ['barometer'],
  station: ['stevenson_screen'],
  pattern_analysis: [],
  communication: [],
  signal_tower: ['signal_tower'],
  shared_records: [],
  observation_network: [],
  upper_air: ['observatory'],
  spatial_coverage: [],
  circulation_maps: ['radar'],
  numerical_prediction: [],
  omniscience: ['radar', 'observatory'],
});

/** Resolve the legacy `simplified` alias to `simple`. */
function normaliseMode(m: DisplayMode): 'simple' | 'standard' | 'detailed' {
  if (m === 'simplified') return 'simple';
  return m;
}

export function mountTechCelebration(
  host: HTMLElement,
  engine: SimulationEngine,
  config: GameConfig,
): () => void {
  ensureStyles();

  let pauseLatched = false;
  let resumeSpeed = engine.getSpeed();
  let activeCleanup: (() => void) | null = null;

  const open = (node: TechNode, communityId?: string): void => {
    const meta = NODE_META[node];
    if (!meta) return;
    // Pause the engine until the player dismisses.
    if (!pauseLatched) {
      resumeSpeed = engine.getSpeed();
      engine.setSpeed('paused');
      pauseLatched = true;
    }
    // Replace any in-flight overlay before opening a new one.
    if (activeCleanup) activeCleanup();
    const community = communityId ? engine.communities.get(communityId) : undefined;
    const playerMode = config.research?.mode === 'player';

    const scrim = document.createElement('div');
    scrim.className = 'nv-tech-celebration-scrim';
    host.appendChild(scrim);

    const panel = document.createElement('div');
    panel.className = 'nv-tech-celebration-panel';
    scrim.appendChild(panel);

    // Eyebrow: when in the calendar.
    const eyebrow = document.createElement('div');
    eyebrow.className = 'nv-tech-celebration-eyebrow';
    eyebrow.textContent = `Year ${engine.year}, Day ${engine.gameDay} — Tier ${meta.tier} unlocked`;
    panel.appendChild(eyebrow);

    // Illustration row.
    const illoKinds = ILLUSTRATION_FOR_NODE[node] ?? [];
    if (illoKinds.length > 0) {
      const illo = document.createElement('div');
      illo.className = 'nv-tech-celebration-illustration';
      for (const kind of illoKinds) {
        const canvas = instrumentSprite(kind);
        const img = document.createElement('img');
        img.src = canvas.toDataURL();
        img.alt = kind;
        img.className = 'nv-tech-celebration-illustration-img';
        illo.appendChild(img);
      }
      panel.appendChild(illo);
    }

    // Title + flavour.
    const title = document.createElement('h2');
    title.className = 'nv-tech-celebration-title';
    title.textContent = meta.name;
    panel.appendChild(title);

    const flavour = document.createElement('div');
    flavour.className = 'nv-tech-celebration-flavour';
    flavour.textContent = meta.grants;
    panel.appendChild(flavour);

    // Display-mode body.
    const mode = normaliseMode(config.player.display);
    const body = document.createElement('div');
    body.className = 'nv-tech-celebration-body';
    body.textContent = meta.popup[mode];
    panel.appendChild(body);

    // Skill estimate (standard + detailed).
    if (mode !== 'simple') {
      const composite = currentMeanComposite(engine);
      if (composite > 0) {
        const skillRow = document.createElement('div');
        skillRow.className = 'nv-tech-celebration-skill';
        const projected = projectedComposite(composite, node);
        skillRow.innerHTML =
          `<span class="lbl">Forecast skill</span>` +
          `<span class="from">${Math.round(composite * 100)}%</span>` +
          `<span class="arr">→</span>` +
          `<span class="to">~${Math.round(projected * 100)}% with this unlock</span>`;
        panel.appendChild(skillRow);
      }
    }

    // Learn More — only in simple/standard. Detailed already shows it all.
    if (mode !== 'detailed') {
      const details = document.createElement('details');
      details.className = 'nv-tech-celebration-learnmore';
      const summary = document.createElement('summary');
      summary.textContent = 'Learn more — a note from the historians';
      details.appendChild(summary);
      const inner = document.createElement('div');
      inner.className = 'nv-tech-celebration-learnmore-body';
      inner.textContent = meta.popup.detailed;
      details.appendChild(inner);
      panel.appendChild(details);
    }

    const cleanup = (): void => {
      scrim.remove();
      if (pauseLatched) {
        engine.setSpeed(resumeSpeed);
        pauseLatched = false;
      }
      window.removeEventListener('keydown', keyHandler);
      if (activeCleanup === cleanup) activeCleanup = null;
    };
    activeCleanup = cleanup;

    // In player-choice mode, embed the goal picker so the player chooses
    // what to pursue next BEFORE the engine resumes. The picker calls
    // cleanup() once a choice is made.
    if (playerMode && community) {
      const picker = buildGoalPicker(community, {
        title: 'What shall the village pursue next?',
        subtitle: 'Pick a focus — RP banks here until you decide.',
        hideDefer: false,
        onPick: () => cleanup(),
        onDefer: () => cleanup(),
      });
      panel.appendChild(picker);
    }

    const resume = document.createElement('button');
    resume.className = 'nv-tech-celebration-resume';
    resume.type = 'button';
    resume.textContent = playerMode ? 'Close (decide later)' : 'Resume the Valley';
    panel.appendChild(resume);
    resume.addEventListener('click', cleanup);
    const keyHandler = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        cleanup();
      }
    };
    window.addEventListener('keydown', keyHandler);
  };

  const unsub = engine.events.on('tech_unlocked', (ev) => {
    if (ev.node) open(ev.node as TechNode, ev.communityId);
  });

  return () => {
    unsub();
    if (activeCleanup) activeCleanup();
  };
}

/** Mean composite skill across living predictors with at least 10 samples. */
function currentMeanComposite(engine: SimulationEngine): number {
  let sum = 0;
  let n = 0;
  for (const a of engine.livingAgents()) {
    const s = engine.predictions.agentSkill(a.id);
    if (s.samples >= 10) {
      sum += s.composite;
      n++;
    }
  }
  return n > 0 ? sum / n : 0;
}

/** Estimated composite skill *after* this node is integrated. Rough — we
 *  bump by a per-tier factor so the player can see the curve climb. */
function projectedComposite(current: number, node: TechNode): number {
  const meta = NODE_META[node];
  const tier = meta?.tier ?? 0;
  const bump = [0.0, 0.07, 0.06, 0.10, 0.06, 0.05, 0.06][tier] ?? 0.04;
  return Math.min(0.95, current + bump);
}
