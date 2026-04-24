// Nimbus Valley — entry point.
//
// Flow:
//   1. Mount the StartScreen.
//   2. When the player clicks Start, build the engine, a Phaser game, and
//      all runtime UI panels.
//   3. GameOver offers Restart-with-same-config (rebuilds engine with a new
//      random seed) or Change setup (returns to the start screen).
//   4. A "session" closure encapsulates all the cleanup so restart / change
//      setup can tear down cleanly without leaking listeners or DOM nodes.

import Phaser from 'phaser';

import { DEFAULT_GAME_CONFIG, type GameConfig } from '@/config';
import { SimulationEngine } from '@/simulation';
import { BootScene, GameScene, MenuScene } from '@/scenes';
import {
  SelectionStore,
  mountAgentInspector,
  mountAnalytics,
  mountBrainComparison,
  mountGameOverOverlay,
  mountHud,
  mountRosterSidebar,
  mountSpeedControls,
  mountStartScreen,
  mountToolbar,
  mountWeatherPanel,
  type BrainComparisonHandle,
} from '@/ui';

let teardownCurrentSession: (() => void) | null = null;

function showStart(): void {
  const uiRoot = document.getElementById('ui-root');
  if (!uiRoot) throw new Error('missing #ui-root');
  mountStartScreen(uiRoot, (config) => startSession(config));
}

function startSession(config: GameConfig): void {
  const uiRoot = document.getElementById('ui-root');
  const gameRoot = document.getElementById('game-root');
  if (!uiRoot || !gameRoot) throw new Error('missing #ui-root or #game-root');
  // Tear down any prior session before building a new one.
  teardownCurrentSession?.();

  // Wipe children of game-root so we never stack multiple canvases.
  while (gameRoot.firstChild) gameRoot.removeChild(gameRoot.firstChild);

  const engine = new SimulationEngine(config);
  const selection = new SelectionStore();

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-root',
    backgroundColor: '#0f1220',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [BootScene, MenuScene, GameScene],
    render: { antialias: false, pixelArt: true },
    fps: { target: 60, forceSetTimeOut: false },
    callbacks: {
      preBoot: (g) => {
        g.registry.set('engine', engine);
        g.registry.set('selection', selection);
      },
    },
  });

  // Clean up every panel / listener so Restart doesn't leak.
  const cleanups: (() => void)[] = [];
  const hudCleanup = mountHud(uiRoot, engine);
  cleanups.push(hudCleanup);
  cleanups.push(mountSpeedControls(uiRoot, engine));
  cleanups.push(mountWeatherPanel(uiRoot, engine));
  cleanups.push(mountAgentInspector(uiRoot, engine, selection));
  cleanups.push(
    mountRosterSidebar(uiRoot, engine, selection, {
      focus: (target) => {
        const scene = game.scene.getScene('Game') as GameScene | null;
        if (scene) scene.focusOnTile(target.x, target.y);
      },
    }),
  );

  const brainHandle: BrainComparisonHandle = mountBrainComparison(uiRoot, engine);
  const analyticsHandle = mountAnalytics(uiRoot);
  let analyticsAttach: (() => void) | null = null;

  const toolbarCleanup = mountToolbar(uiRoot, [
    {
      label: 'Brains',
      onChange: (active) => brainHandle.setVisible(active),
    },
    {
      label: 'Analytics',
      onChange: (active) => {
        if (active) analyticsAttach = analyticsHandle.attach(engine);
        else {
          analyticsAttach?.();
          analyticsAttach = null;
        }
      },
    },
  ]);
  cleanups.push(toolbarCleanup);
  cleanups.push(() => brainHandle.destroy());
  cleanups.push(() => {
    analyticsAttach?.();
    analyticsHandle.destroy();
  });

  cleanups.push(
    mountGameOverOverlay(uiRoot, engine, {
      onRestart: () => {
        // Fresh run with the same config shape but a new random seed so the
        // village tries a different map.
        const next: GameConfig = {
          ...config,
          world: { ...config.world, seed: Math.floor(Math.random() * 0x7fff_ffff) },
        };
        startSession(next);
      },
      onChangeSetup: () => {
        teardownCurrentSession?.();
        showStart();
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
    for (const fn of cleanups) {
      try { fn(); } catch { /* ignore */ }
    }
    game.destroy(true);
  };
}

// Boot into the start screen. If the player has already configured a
// session we skip directly there — but on fresh load, they always land on
// the setup panel so they can pick map / pop / brains etc.
showStart();

// Fallback sanity: if something breaks and the start screen does not
// dispatch for any reason, pressing F2 starts a default session.
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'F2') startSession(DEFAULT_GAME_CONFIG);
});
