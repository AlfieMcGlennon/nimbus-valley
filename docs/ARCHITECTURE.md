# ARCHITECTURE.md — Living System Architecture

> **This file is maintained by Claude Code. Update when any class, interface, module, or significant function is added, removed, or restructured.**

---

## Current State: Pre-Development

Architecture not yet implemented. See `docs/SPEC.md` Section 3 for planned architecture.

## Module Map

_To be populated as modules are built. Format:_

```
src/
├── main.ts                    — Entry point, Phaser game config
├── config/
│   ├── GameConfig.ts          — [STATUS] Master configuration interface
│   └── defaults.ts            — [STATUS] Default configuration values
├── simulation/
│   ├── SimulationEngine.ts    — [STATUS] Core tick loop, state management
│   ├── World.ts               — [STATUS] Grid, terrain, buildings, resources
│   ├── Weather.ts             — [STATUS] Weather system (procedural + ERA5 interface)
│   ├── Agent.ts               — [STATUS] Agent entity (needs, traits, inventory)
│   ├── Crops.ts               — [STATUS] Crop planting, growth, harvest logic
│   ├── TechTree.ts            — [STATUS] Research progression, tool unlocking
│   ├── Community.ts           — [STATUS] Settlement grouping, shared resources
│   └── EventBus.ts            — [STATUS] Event emission and subscription
├── brains/
│   ├── BrainInterface.ts      — [STATUS] Shared interface for all brain types
│   ├── RuleBasedBrain.ts      — [STATUS] Hand-coded heuristics
│   ├── QLearningBrain.ts      — [STATUS] Tabular Q-learning
│   ├── PPOBrain.ts            — [STATUS] Proximal policy optimisation (TF.js)
│   ├── NeuralNetBrain.ts      — [STATUS] Supervised prediction NN (TF.js)
│   ├── EvolutionaryBrain.ts   — [STATUS] Evolutionary strategy
│   └── BrainFactory.ts        — [STATUS] Brain instantiation from config
├── scenes/                    — [STATUS] Phaser scenes
├── ui/                        — [STATUS] UI components
├── data/                      — [STATUS] Weather data, archetypes
└── utils/                     — [STATUS] Save, export, helpers
```

_Replace [STATUS] with: NOT STARTED | IN PROGRESS | COMPLETE | NEEDS REFACTOR_

## Key Interfaces

_To be populated as interfaces are defined. Document each interface with its methods and what implements it._

## Data Flow

_To be populated. Describe how data flows through the system each tick:_
1. SimulationEngine.tick()
2. Weather.update()
3. For each agent: observe → decide → act → learn
4. World.update() (crops grow, buildings decay, resources change)
5. EventBus emits events
6. State snapshot available for renderer

## State Management

_To be populated. Describe how game state is structured, how it's serialised for save/load, and how it's passed to the renderer._

## Dependencies Between Modules

_To be populated. Note which modules depend on which, and flag any circular dependencies as problems to resolve._

## Deviations From Spec

_To be populated. If implementation diverges from docs/SPEC.md, document what changed and why, with a cross-reference to the relevant DECISIONS.md entry._

| Spec Section | Deviation | Reason | Decision Ref |
|-------------|-----------|--------|-------------|
| — | — | — | — |
