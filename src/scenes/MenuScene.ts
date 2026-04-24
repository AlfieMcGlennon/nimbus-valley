// MenuScene — placeholder start screen.
//
// Phase 1A keeps this empty: main.ts boots BootScene which jumps straight to
// GameScene using default config. The menu lands in a later phase when the
// player needs to configure seeds, brains, population, and scenarios.
// It is exported so the scene list stays complete.

import Phaser from 'phaser';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create(): void {
    this.scene.start('Game');
  }
}
