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
  mountHud,
  mountRosterSidebar,
  mountShell,
  mountStartScreen,
  mountTechCelebration,
  mountToolbar,
  mountWeatherEffects,
  type StartResult,
} from '@/ui';

let teardownCurrentSession: (() => void) | null = null;

function ensureAppShell(): HTMLElement {
  const root = document.getElementById('app-shell');
  if (!root) throw new Error('missing #app-shell');
  while (root.firstChild) root.removeChild(root.firstChild);
  return root;
}

function showStart(
  initial?: { config: GameConfig; brainMix?: Partial<Record<BrainType, number>> },
): void {
  teardownCurrentSession?.();
  teardownCurrentSession = null;
  const root = ensureAppShell();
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
  const root = ensureAppShell();

  // Build the shell first — the game-root div lives inside it.
  const shell = mountShell(root, {
    rosterTitle: 'Village',
    dashboardTitle: 'Dashboard',
  });

  // Attach the brain mix into the config so the engine spawns accordingly.
  const config: GameConfig = {
    ...result.config,
    brains: {
      ...result.config.brains,
      ...(result.brainMix ? { mix: result.brainMix } : {}),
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

// Boot.
showStart();
