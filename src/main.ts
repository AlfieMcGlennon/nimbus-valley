// Nimbus Valley — entry point.
//
// Flow: Start screen → runtime session (shell + HUD + rails + canvas) →
// game over summary → optional restart or return to start. Each session
// tears down cleanly so restarts don't leak Phaser canvases or listeners.

import Phaser from 'phaser';

import type { BrainType, GameConfig } from '@/config';
import { SimulationEngine } from '@/simulation';
import { BootScene, GameScene, IndoorHubScene, MenuScene } from '@/scenes';
import {
  ChronicleStore,
  SelectionStore,
  attachChronicleDetectors,
  mountChronicleToast,
  mountDashboard,
  mountGameOverOverlay,
  mountHiveMindView,
  mountHud,
  mountRosterSidebar,
  mountScenarioSummary,
  mountShell,
  mountStartScreen,
  mountTechCelebration,
  mountToolbar,
  mountWeatherEffects,
  type StartResult,
} from '@/ui';
import { SCENARIOS } from '@/ui/StartScreen';

let teardownCurrentSession: (() => void) | null = null;

// R3b — Twin-track app shell. The default landing is the research-site
// artefact (loaded via iframe from ./research-site/index.html). The sandbox
// tab hosts the live simulation. State persists in localStorage so the
// player's last-used tab is the one that opens on reload.
type AppTab = 'research' | 'sandbox';
const TAB_STORAGE_KEY = 'nv-app-tab';

function readTabState(): AppTab {
  try {
    const v = localStorage.getItem(TAB_STORAGE_KEY);
    return v === 'sandbox' ? 'sandbox' : 'research';
  } catch {
    return 'research';
  }
}
function writeTabState(t: AppTab): void {
  try { localStorage.setItem(TAB_STORAGE_KEY, t); } catch { /* ignore */ }
}

let appTabState: { switchTo: (t: AppTab) => void } | null = null;

function ensureSandboxRoot(): HTMLElement {
  const root = document.getElementById('sandbox-root');
  if (!root) throw new Error('missing #sandbox-root');
  while (root.firstChild) root.removeChild(root.firstChild);
  return root;
}

function showStart(
  initial?: { config: GameConfig; brainMix?: Partial<Record<BrainType, number>> },
): void {
  teardownCurrentSession?.();
  teardownCurrentSession = null;
  // Make sure we're on the sandbox tab when showing the start screen.
  appTabState?.switchTo('sandbox');
  const root = ensureSandboxRoot();
  mountStartScreen(
    root,
    (result) => startSession(result),
    initial
      ? {
          initial: initial.config,
          ...(initial.brainMix ? { initialBrainMix: initial.brainMix } : {}),
        }
      : {},
  );
}

function startSession(result: StartResult): void {
  teardownCurrentSession?.();
  appTabState?.switchTo('sandbox');
  const root = ensureSandboxRoot();

  // Build the shell first — the game-root div lives inside it.
  const shell = mountShell(root, {
    rosterTitle: 'Village',
    dashboardTitle: 'Dashboard',
  });

  // Attach the brain mix into the config so the engine spawns accordingly.
  // Real game runs default to player-choice research mode — the player picks
  // each unlock. Tests and headless runs use the autonomous default from
  // GameConfig directly.
  const config: GameConfig = {
    ...result.config,
    brains: {
      ...result.config.brains,
      ...(result.brainMix ? { mix: result.brainMix } : {}),
    },
    research: {
      ...result.config.research,
      mode: result.config.research?.mode === 'autonomous' ? 'player' : result.config.research.mode,
    },
  };

  const engine = new SimulationEngine(config);
  const selection = new SelectionStore();
  const chronicle = new ChronicleStore();

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-root',
    backgroundColor: '#0a0d17',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [BootScene, MenuScene, GameScene, IndoorHubScene],
    render: { antialias: false, pixelArt: true },
    fps: { target: 60, forceSetTimeOut: false },
    callbacks: {
      preBoot: (g) => {
        g.registry.set('engine', engine);
        g.registry.set('selection', selection);
        g.registry.set('chronicle', chronicle);
      },
    },
  });

  // Bridge shell resize → Phaser canvas so the map uses remaining space.
  const unsubResize = shell.onMapResize((rect) => {
    game.scale.resize(rect.width, rect.height);
  });

  const cleanups: (() => void)[] = [];
  cleanups.push(
    mountHud(shell.hud, engine, {
      onEndRun: () => engine.forceEnd('player_request'),
    }),
  );
  cleanups.push(
    mountRosterSidebar(shell.roster, engine, selection, {
      focus: (target) => {
        const scene = game.scene.getScene('Game') as GameScene | null;
        if (scene) scene.focusOnTile(target.x, target.y);
      },
    }),
  );
  cleanups.push(attachChronicleDetectors(chronicle, engine));
  // v2 — village comparison strip is the headline view, mounted permanently
  // above the map. HiveMindView previously lived in the dashboard rail; it
  // now sits in shell.villageStrip so the cross-village divergence is in
  // primary view at all times.
  cleanups.push(mountHiveMindView(shell.villageStrip, engine));
  cleanups.push(mountDashboard(shell.dashboard, engine, selection, chronicle));
  cleanups.push(mountWeatherEffects(shell.mapHost, engine));
  cleanups.push(mountChronicleToast(shell.mapHost, chronicle));
  // v3.x — global tech-unlock celebration. Subscribes to `tech_unlocked`
  // and shows a pausable, three-depth popup regardless of which scene the
  // player is in. Mount into document.body so it floats over Phaser too.
  cleanups.push(mountTechCelebration(document.body, engine, config));
  // "Indoors" toggle — swaps the outdoor map camera with the Indoor Hub
  // scene. The simulation keeps ticking in the outdoor scene regardless.
  let indoorActive = false;
  const setIndoorActive = (active: boolean): void => {
    if (indoorActive === active) return;
    indoorActive = active;
    const gameScene = game.scene.getScene('Game') as GameScene | null;
    const hubScene = game.scene.getScene('IndoorHub') as IndoorHubScene | null;
    if (gameScene) gameScene.setOutdoorVisible(!active);
    if (hubScene) hubScene.setViewVisible(active);
    toolbar.setActive('Indoors', active);
  };
  const toolbar = mountToolbar(shell.mapHost, [
    {
      label: 'Indoors',
      labelActive: 'Outdoors',
      hint: 'Tab',
      onChange: (active) => setIndoorActive(active),
    },
  ]);
  cleanups.push(() => toolbar.dispose());

  // Tab key toggles the hub. Ignored while typing into inputs (start screen,
  // seed field) so it doesn't interfere with text entry elsewhere.
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Tab') return;
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    ev.preventDefault();
    setIndoorActive(!indoorActive);
  };
  window.addEventListener('keydown', onKey);
  cleanups.push(() => window.removeEventListener('keydown', onKey));

  // Status bar — stubbed for now; could surface per-tile hover info later.
  const status = shell.status;
  status.innerHTML = '';
  const hint = document.createElement('span');
  hint.textContent = 'Drag to pan · wheel to zoom · click a villager to inspect · double-click to follow';
  hint.style.color = 'var(--nv-ink-dim)';
  status.appendChild(hint);

  cleanups.push(
    mountGameOverOverlay(document.body, engine, {
      onRestart: () => {
        const nextConfig: GameConfig = {
          ...result.config,
          world: { ...result.config.world, seed: Math.floor(Math.random() * 0x7fff_ffff) },
        };
        startSession({ ...result, config: nextConfig });
      },
      onChangeSetup: () => {
        showStart({ config: result.config, ...(result.brainMix ? { brainMix: result.brainMix } : {}) });
      },
    }),
  );

  // ── Scenario hooks: baseline snapshot + skip-to-end + auto-summary ────
  // Capture per-village baseline skill at end of year 2 (right before the
  // perturbation profile fires). This is the reference point for the
  // adaptation-Δ shown in the summary overlay.
  if (result.scenarioId && result.totalYears) {
    const baselineSkills = new Map<string, number>();
    const ticksPerYear =
      config.time.ticksPerDay * config.time.daysPerSeason * 4;
    const baselineTick = 2 * ticksPerYear;
    const totalTicks = result.totalYears * ticksPerYear;
    const scenario = SCENARIOS.find((s) => s.id === result.scenarioId);
    const scenarioName = scenario?.name ?? result.scenarioId;

    const captureBaseline = (): void => {
      if (baselineSkills.size > 0) return;
      for (const c of engine.communities.values()) {
        let sum = 0;
        let n = 0;
        for (const a of c.livingAgents()) {
          const s = engine.predictions.agentSkill(a.id);
          if (s.samples > 0) { sum += s.composite; n++; }
        }
        baselineSkills.set(c.id, n > 0 ? sum / n : 0);
      }
    };

    let summaryOpened = false;
    const openSummary = (): void => {
      if (summaryOpened) return;
      summaryOpened = true;
      if (baselineSkills.size === 0) captureBaseline();
      cleanups.push(
        mountScenarioSummary(document.body, engine, {
          scenarioId: result.scenarioId!,
          scenarioName,
          totalYears: result.totalYears!,
          onRunAgain: () => {
            const nextConfig: GameConfig = {
              ...result.config,
              world: { ...result.config.world, seed: Math.floor(Math.random() * 0x7fff_ffff) },
            };
            startSession({ ...result, config: nextConfig });
          },
          onChangeScenario: () => showStart(),
        }, baselineSkills),
      );
    };

    // Subscribe once for both the baseline snapshot and the auto-summary at end.
    const tickUnsub = engine.events.on('tick', () => {
      if (engine.tick >= baselineTick && baselineSkills.size === 0) {
        captureBaseline();
      }
      if (engine.tick >= totalTicks && !summaryOpened) {
        engine.setSpeed('paused');
        openSummary();
      }
    });
    cleanups.push(() => tickUnsub());

    // Skip-to-end: fast-forward immediately. We pause the renderer, run
    // engine.stepTicks in chunks so the page stays responsive, and open
    // the summary when we reach the totalTicks mark.
    if (result.skipToEnd) {
      engine.setSpeed('paused');
      const ffScrim = document.createElement('div');
      ffScrim.className = 'nv-ff-scrim';
      ffScrim.innerHTML =
        '<div class="nv-ff-title">Fast-forwarding the run…</div>' +
        '<div class="nv-ff-progress" id="nv-ff-progress">0%</div>';
      document.body.appendChild(ffScrim);
      const progressEl = ffScrim.querySelector('#nv-ff-progress') as HTMLElement | null;
      const chunkTicks = ticksPerYear; // step one game-year at a time
      const stepChunk = (): void => {
        if (engine.tick >= totalTicks) {
          ffScrim.remove();
          openSummary();
          return;
        }
        const remaining = Math.min(chunkTicks, totalTicks - engine.tick);
        engine.stepTicks(remaining);
        if (engine.tick >= baselineTick && baselineSkills.size === 0) {
          captureBaseline();
        }
        if (progressEl) {
          const pct = Math.min(100, Math.round((engine.tick / totalTicks) * 100));
          progressEl.textContent = `${pct}%`;
        }
        // Yield to the event loop so the progress text repaints.
        setTimeout(stepChunk, 0);
      };
      setTimeout(stepChunk, 50);
    }
  }

  // Debug handle on globalThis.
  (globalThis as unknown as {
    nv: {
      engine: SimulationEngine;
      game: Phaser.Game;
      selection: SelectionStore;
      config: GameConfig;
    };
  }).nv = { engine, game, selection, config };

  teardownCurrentSession = () => {
    unsubResize();
    for (const fn of cleanups) {
      try { fn(); } catch { /* swallow */ }
    }
    game.destroy(true);
    shell.destroy();
  };
}

// Boot — install the tab shell first, then the default tab lands.
mountAppTabs();

function mountAppTabs(): void {
  const shellRoot = document.getElementById('app-shell');
  if (!shellRoot) throw new Error('missing #app-shell');
  while (shellRoot.firstChild) shellRoot.removeChild(shellRoot.firstChild);

  // ── Tab bar ──────────────────────────────────────────────────────────
  const tabBar = document.createElement('div');
  tabBar.className = 'nv-app-tabs';

  const researchTab = document.createElement('button');
  researchTab.type = 'button';
  researchTab.className = 'nv-app-tab';
  researchTab.innerHTML = '<span class="nv-app-tab-eyebrow">Research note 01</span><span class="nv-app-tab-name">Five architectures, one signal</span>';
  tabBar.appendChild(researchTab);

  const sandboxTab = document.createElement('button');
  sandboxTab.type = 'button';
  sandboxTab.className = 'nv-app-tab';
  sandboxTab.innerHTML = '<span class="nv-app-tab-eyebrow">Sandbox</span><span class="nv-app-tab-name">Run the valley yourself</span>';
  tabBar.appendChild(sandboxTab);

  shellRoot.appendChild(tabBar);

  // ── Tab content panes ────────────────────────────────────────────────
  const tabContent = document.createElement('div');
  tabContent.className = 'nv-app-tabbody';
  shellRoot.appendChild(tabContent);

  const researchPane = document.createElement('div');
  researchPane.className = 'nv-app-pane';
  researchPane.id = 'research-pane';
  const iframe = document.createElement('iframe');
  iframe.src = './research-site/index.html';
  iframe.title = 'Nimbus Valley — research note';
  iframe.className = 'nv-app-iframe';
  researchPane.appendChild(iframe);
  tabContent.appendChild(researchPane);

  const sandboxPane = document.createElement('div');
  sandboxPane.className = 'nv-app-pane';
  sandboxPane.id = 'sandbox-pane';
  const sandboxRoot = document.createElement('div');
  sandboxRoot.id = 'sandbox-root';
  sandboxPane.appendChild(sandboxRoot);
  tabContent.appendChild(sandboxPane);

  // ── Tab switching ────────────────────────────────────────────────────
  let current: AppTab = readTabState();
  let sandboxBooted = false;

  const switchTo = (to: AppTab): void => {
    current = to;
    writeTabState(to);
    if (to === 'research') {
      researchPane.classList.add('active');
      sandboxPane.classList.remove('active');
      researchTab.setAttribute('data-active', 'true');
      sandboxTab.setAttribute('data-active', 'false');
    } else {
      researchPane.classList.remove('active');
      sandboxPane.classList.add('active');
      researchTab.setAttribute('data-active', 'false');
      sandboxTab.setAttribute('data-active', 'true');
      if (!sandboxBooted) {
        sandboxBooted = true;
        showStart();
      }
    }
  };
  appTabState = { switchTo };

  researchTab.addEventListener('click', () => switchTo('research'));
  sandboxTab.addEventListener('click', () => switchTo('sandbox'));

  switchTo(current);
}
