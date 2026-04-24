# DECISIONS.md — Architectural Decision Log

> **This file is maintained by Claude Code. Append new entries when making non-trivial design choices. Never delete or modify existing entries.**

---

### 2026-04-24 — Project Stack Selection
**Decision:** TypeScript + Vite + Phaser 3 for game engine, TensorFlow.js for ML brains, GitHub Pages for hosting.
**Alternatives:** Python + Pygame (Alfie's primary language but no browser deployment), Unity/Godot (heavyweight, not web-native), React + Canvas without game engine (missing physics, sprites, tilemaps).
**Reasoning:** Browser-based deployment with zero infrastructure cost is essential for educational use. Phaser 3 is mature, MIT-licensed, handles sprites/tilemaps/physics, and has extensive documentation. TypeScript provides type safety for complex simulation state. TensorFlow.js enables in-browser ML training and inference. Vite is the modern standard for fast TypeScript builds.
**Affects:** All implementation. Language choice is foundational.
**Spec ref:** Section 3.1

### 2026-04-24 — Five Brain Types at Launch
**Decision:** Include Q-Learning, PPO, Neural Network (supervised), Evolutionary, and Rule-based brains from v1.
**Alternatives:** Start with just Q-Learning + Rule-based (simpler), add others in v2. Or start with 3 (Q-Learning, PPO, Rule-based).
**Reasoning:** The educational and experimental value of the project depends on comparing brain types side-by-side. Five types is feasible because Q-Learning, Evolutionary, and Rule-based are trivial to implement, and PPO + NN use TensorFlow.js with small architectures. Building all five behind the BrainInterface from the start also validates the interface design early.
**Affects:** Phase 1C scope, BrainInterface design, brain comparison UI.
**Spec ref:** Section 2.2 (Agent Brains)

### 2026-04-24 — MIT Licence
**Decision:** MIT licence for the project.
**Alternatives:** Apache 2.0 (adds patent protection), GPL (copyleft).
**Reasoning:** All dependencies are MIT or Apache 2.0 compatible. MIT is simplest, maximally permissive, and matches Mountaincore (primary reference codebase). Educational and Climate Playbook use cases benefit from no restrictions.
**Affects:** Licence file, README, any contributor guidelines.
**Spec ref:** Section header

### 2026-04-24 — Self-Documenting Architecture with Living Docs
**Decision:** Claude Code maintains MEMORY.md, ARCHITECTURE.md, and DECISIONS.md as persistent context across sessions.
**Alternatives:** Rely on code comments only (loses high-level context), use a wiki (external tooling), rely on context window (loses info between sessions).
**Reasoning:** Claude Code's context window resets between sessions. Without persistent documentation, each session starts blind to prior architectural decisions and progress. Living docs that are updated after every session provide continuity. CLAUDE.md enforces the update discipline.
**Affects:** Every session's workflow. Adds overhead but prevents costly re-exploration of solved problems.
**Spec ref:** N/A (operational decision)
