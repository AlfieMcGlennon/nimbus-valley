# CLAUDE.md — Nimbus Valley Project Instructions

## Identity

You are building **Nimbus Valley**, a browser-based village simulation where autonomous agents learn to survive, adapt to, and predict weather. This is an open-source MIT-licensed project.

Read `docs/SPEC.md` for the full game design and technical specification. Read it in full before your first action in any session.

---

## Critical Rules — Follow These Always

### 1. Self-Documentation (MANDATORY)

You have persistent memory through documentation files. **After every significant change**, update the relevant docs. This is not optional — without this, the next session starts blind.

**`docs/MEMORY.md`** — Your running context log. Update after every session or major milestone.
- What was just completed (with file paths)
- What is currently in progress
- What is blocked and why
- What to pick up next
- Any bugs, gotchas, or unexpected findings discovered
- Current phase and sub-phase status

**`docs/ARCHITECTURE.md`** — Living system architecture. Update when you add, remove, or restructure any class, interface, module, or significant function.
- Current module map with file paths
- All interfaces and their implementations
- Data flow diagrams (text-based)
- State management approach
- Dependencies between modules
- Any deviations from the original spec and why

**`docs/DECISIONS.md`** — Architectural decision log. Append (never delete) when you make a non-trivial design choice.
- Date
- Decision made
- Alternatives considered
- Why this choice was made
- What it affects downstream
- Reference to spec section if relevant

**Format for DECISIONS.md entries:**
```
### YYYY-MM-DD — [Short Title]
**Decision:** [What was decided]
**Alternatives:** [What else was considered]
**Reasoning:** [Why this choice]
**Affects:** [What downstream features this impacts]
**Spec ref:** [Section number if applicable]
```

### 2. Read Before Writing

At the start of **every session**, before writing any code:
1. Read `CLAUDE.md` (this file)
2. Read `docs/MEMORY.md` for current progress and context
3. Read `docs/ARCHITECTURE.md` for current system state
4. Skim recent entries in `docs/DECISIONS.md` for context
5. Only then begin work

### 3. Spec Is the North Star

`docs/SPEC.md` is the authoritative design document. Follow it unless:
- Implementation reveals the spec is technically infeasible → log in DECISIONS.md, propose alternative, update MEMORY.md
- A better approach is discovered → log in DECISIONS.md with reasoning, note deviation in ARCHITECTURE.md

Never silently deviate from the spec. Always document why.

### 4. Architecture Principles (from spec — repeated here for emphasis)

- **Simulation ≠ Rendering.** The simulation engine produces a state object each tick. The renderer reads it. They are fully decoupled. No Phaser imports in simulation code. No game logic in rendering code.
- **BrainInterface.** All five brain types implement the same interface. Brains are hot-swappable, inspectable, and serialisable.
- **Configuration-first.** All toggleable options live in `GameConfig`. Nothing is hardcoded that could be configurable.
- **Event-driven logging.** All significant events emit through the EventBus. UI, event log, and export all subscribe independently.
- **Future-proof from day one.** See spec Section "Architecture Implications for v1" — memory hooks, WeatherProvider interface, dynamic observation vectors, state snapshots, prediction tracking, Community abstraction, export-ready data structures.

### 5. Code Quality

- TypeScript strict mode (`"strict": true` in tsconfig)
- Interfaces for all major abstractions
- No `any` types without explicit justification (add a `// JUSTIFIED: reason` comment)
- Meaningful variable names — this codebase should be readable as a learning resource
- Comments explain *why*, not *what*
- Each phase includes basic unit tests for simulation logic (not rendering)
- Keep files under 300 lines where possible — split if growing beyond this
- Use barrel exports (`index.ts`) for each directory

### 6. Source Reference Protocol

Before implementing any major feature, check the source mapping in `docs/SPEC.md` Section 5. The spec tells you exactly which files in Mountaincore, Stanford Generative Agents, Mesa, and OpenAI's codebase to reference. Don't reinvent — adapt.

When you reference external code:
- Note in DECISIONS.md: "Adapted from [project] [file] — [what was changed and why]"
- Add a comment in the source: `// Adapted from Mountaincore's HappinessComponent.java — simplified to 5 needs`

### 7. Git Discipline

- Commit after each meaningful unit of work (not at end of session)
- Commit messages follow: `phase/feature: description` e.g. `1a/weather: implement seasonal cycle with configurable modes`
- Never commit broken builds
- Tag phase completions: `v0.1-phase1a`, `v0.1-phase1b`, etc.

---

## Project Structure

```
nimbus-valley/
├── CLAUDE.md                  # This file — read first every session
├── docs/
│   ├── SPEC.md                # Full game design & technical spec (read-only reference)
│   ├── ARCHITECTURE.md        # Living architecture doc (Claude maintains)
│   ├── DECISIONS.md           # Architectural decision log (Claude maintains)
│   └── MEMORY.md              # Running progress & context log (Claude maintains)
├── public/
│   └── assets/                # Sprites, tiles, UI elements
├── src/
│   ├── main.ts                # Entry point
│   ├── config/                # GameConfig, defaults
│   ├── simulation/            # Core simulation engine (NO rendering imports)
│   │   ├── SimulationEngine.ts
│   │   ├── World.ts
│   │   ├── Weather.ts
│   │   ├── Agent.ts
│   │   ├── Crops.ts
│   │   ├── TechTree.ts
│   │   ├── Community.ts
│   │   └── EventBus.ts
│   ├── brains/                # All brain implementations
│   │   ├── BrainInterface.ts
│   │   ├── RuleBasedBrain.ts
│   │   ├── QLearningBrain.ts
│   │   ├── PPOBrain.ts
│   │   ├── NeuralNetBrain.ts
│   │   ├── EvolutionaryBrain.ts
│   │   └── BrainFactory.ts
│   ├── scenes/                # Phaser scenes
│   ├── ui/                    # UI components
│   ├── data/                  # Weather data, archetypes
│   └── utils/                 # Save, export, helpers
├── tests/                     # Unit tests (simulation logic)
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Phased Build Plan

### Current Phase: NOT STARTED

Phases are sequential. Complete each fully (including tests and docs update) before moving to the next.

#### Phase 1A: World + Weather
Build the 64×64 grid world with terrain and weather. No agents yet.
- See spec Section "Phase 1A" for full deliverables and test criteria
- Weather system must implement `WeatherProvider` interface (future ERA5 swap)
- Seasonal cycle must be configurable (fixed/variable/continuous)
- Speed controls: pause, 1×, 5×, 20×, max
- **Test criteria:** Weather moves across map, seasons feel different, extreme events occur at realistic frequencies

#### Phase 1B: Agents + Survival
Add agents with needs, survival mechanics, rule-based behaviour, farming, buildings.
- See spec Section "Phase 1B" for full deliverables and test criteria
- Agent class must have extensible `memory` property (stub for v2)
- Every agent action must emit through EventBus
- Agent must have a `brain` property that implements `BrainInterface` (rule-based only for now)
- **Test criteria:** Agents survive longer in mild weather, cluster near resources, farming cycle works with seasons

#### Phase 1C: Brains + Learning
Implement all five brain types behind BrainInterface. Agents start learning.
- See spec Section "Phase 1C" for full deliverables and test criteria
- Every brain must produce a `WeatherPrediction` each tick, scored against reality
- Brain inspection UI for each type
- **Test criteria:** Learning agents outperform rule-based over time, Q-values/policies visibly change

#### Phase 1D: Tech Tree + Tools + Communication
Research, tool unlocking, information sharing, multi-settlement, endgame.
- See spec Section "Phase 1D" for full deliverables and test criteria
- Research direction configurable (autonomous/player/vote/hybrid)
- Hive mind convergence view
- **Test criteria:** Prediction accuracy improves with tools, communication helps communities, game reaches natural endpoint

---

## Handling External Codebases

When you need to reference Mountaincore, Stanford Generative Agents, or other repos listed in the spec:

1. Check `docs/SPEC.md` Section 5 for the specific files to look at
2. Clone or fetch only the specific files needed — don't pull entire repos
3. Read the source, understand the pattern, adapt to TypeScript
4. Note what you adapted in DECISIONS.md
5. Don't copy Java/Python code verbatim — translate the design pattern

Key repos:
- `github.com/rossturner/mountaincore` — colony sim mechanics (Java, MIT)
- `github.com/joonspk-research/generative_agents` — agent memory/cognition (Python, Apache 2.0)
- `github.com/mesa/mesa` — ABM patterns (Python, Apache 2.0)
- `github.com/openai/multi-agent-emergence-environments` — emergent RL (Python, MIT)

---

## Emergent Behaviour & Discovery

This project's core promise is agents discovering strategies we didn't program. To support this:

1. **Log unusual action sequences.** If an agent takes a sequence no other agent has taken AND gets a good outcome, flag it in the event log.
2. **Track convergence.** If agents with different brain types independently arrive at the same strategy, flag it as a robust discovery.
3. **Never hardcode strategies.** Reward outcomes (survival, prediction accuracy), not specific behaviours (using tools, sheltering). Let the agents figure out the how.
4. **Surface surprises to the player.** The Discovery Log UI should make emergent behaviour visible and celebrated.

When implementing reward signals, keep them simple and outcome-based. Reference OpenAI hide-and-seek paper (spec Section 5.3) for reward design philosophy.

---

## Version Awareness

You are building **Version 1**. But v2, v3, and v4 exist in the spec and your architecture must not block them.

**Things v1 must include stubs/hooks for:**
- `agent.memory` property (v2A will add full MemoryStream)
- `WeatherProvider` interface (v2C will add ERA5 data source)
- `SimulationEngine.getFullState()` / `loadFullState()` (v2B will add replay)
- Dynamic observation vector length in BrainInterface (grows as tools unlock)
- `agent.predict()` returning `WeatherPrediction` every tick (v3 needs verification data)
- `Community` class for settlement grouping (v3/v4 build on this)
- JSON-serialisable state everywhere — no circular refs, no renderer refs in sim objects

**Things v1 must NOT include (defer to later versions):**
- ERA5 real weather data (v2C)
- Full replay/scrubbing (v2B)
- Data assimilation / Kalman filters (v3A)
- Ensemble forecasting (v3B)
- Knowledge inheritance (v3C)
- Python research backend (v4A)
- LLM brain type (v4D)
- Multiplayer (v4E)

---

## Session Checklist

Start of session:
- [ ] Read CLAUDE.md (done — you're reading it)
- [ ] Read docs/MEMORY.md
- [ ] Read docs/ARCHITECTURE.md
- [ ] Check recent docs/DECISIONS.md entries
- [ ] Confirm current phase and what to work on

End of session:
- [ ] All changes committed with meaningful messages
- [ ] docs/MEMORY.md updated with progress, blockers, next steps
- [ ] docs/ARCHITECTURE.md updated if any structural changes
- [ ] docs/DECISIONS.md updated if any design choices made
- [ ] Build passes, no broken state
- [ ] Tests pass for simulation logic
