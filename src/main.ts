// Nimbus Valley — entry point.
// Orchestration only: build the SimulationEngine, hand it to Phaser's
// registry for scenes to read, mount the DOM UI.

import Phaser from 'phaser';

import { DEFAULT_GAME_CONFIG } from '@/config';
import { SimulationEngine } from '@/simulation';
import { BootScene, GameScene, MenuScene } from '@/scenes';
import { mountSpeedControls, mountWeatherPanel } from '@/ui';

function boot(): void {
  const engine = new SimulationEngine(DEFAULT_GAME_CONFIG);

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
      },
    },
  });

  const uiRoot = document.getElementById('ui-root');
  if (uiRoot) {
    mountSpeedControls(uiRoot, engine);
    mountWeatherPanel(uiRoot, engine);
  }

  // Debug handle for the browser console. Named property on globalThis.
  (globalThis as unknown as { nv: { engine: SimulationEngine; game: Phaser.Game } }).nv = {
    engine,
    game,
  };
}

boot();
