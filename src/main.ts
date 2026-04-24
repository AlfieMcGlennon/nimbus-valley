// Nimbus Valley — entry point.
// Phase 1A progressively wires up the simulation engine, the Phaser renderer,
// and the DOM-based UI. Intentionally tiny: orchestration only, no game logic.

import Phaser from 'phaser';

function boot(): void {
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-root',
    backgroundColor: '#0f1220',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [],
    render: { antialias: false, pixelArt: true },
    fps: { target: 60, forceSetTimeOut: false },
  });
}

boot();
