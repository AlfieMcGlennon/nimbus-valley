// BootScene — loads preflight assets and hands off to the game scene.
//
// Phase 1A ships no sprite assets, so this scene is essentially a splash
// that immediately switches to GameScene. Phase 1B introduces a spritesheet
// load here (agents, tiles, UI icons).

import Phaser from 'phaser';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    this.scene.start('Game');
  }
}
