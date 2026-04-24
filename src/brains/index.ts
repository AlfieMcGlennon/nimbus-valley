// Barrel for src/brains/.
// INVARIANT: brains depend on the BrainInterface and the simulation state types only.
// No imports from Phaser or any renderer.

export * from './BrainInterface';
export * from './RuleBasedBrain';
export * from './actionCanon';
export * from './encoding';
