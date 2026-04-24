# Nimbus Valley — Game Design & Technical Specification

**Project Name:** Nimbus Valley
**Version:** 0.1 Draft
**Author:** Alfie
**Licence:** MIT
**Status:** Pre-development specification

---

## 1. Project Vision

Nimbus Valley is a browser-based village simulation game where autonomous agents learn to survive, adapt to, and ultimately predict weather. Agents start with nothing — they can feel rain on their face — and through experience, tool-building, and research, they develop increasingly sophisticated weather prediction capabilities.

The game draws heavily from **Mountaincore** (MIT, colony sim mechanics — needs, seasons, production chains, settler AI) for its survival and world systems, and from **Stanford Generative Agents** (Apache 2.0, memory/planning/reflection architecture) for its agent cognition model — but replaces LLM API calls with lightweight, locally-running learning algorithms (RL, evolutionary strategies, neural networks).

### Core Differentiator

No existing project combines:
- A visual, playable village simulation
- Agents with genuine learning capabilities (not scripted behaviour trees)
- Weather as the central environmental driver with real meteorological structure
- An inspectable "under the hood" view of agent decision-making and prediction skill
- Educational and research applications

### Long-Term Potential

- **Education (Climate Playbook):** Kids watch a village learn to predict storms — intuitive, visual, no jargon required
- **Social simulation research:** Feed real data and resource constraints to study community-level climate adaptation
- **Risk/resilience modelling:** Loose-form exploration of how information access affects community outcomes under climate stress

---

## 2. Game Design

### 2.1 World

- **Grid size:** 64×64 tiles
- **Visual style:** Top-down pixel art (Zelda-style), with fallback to simpler abstract tiles if asset creation becomes a bottleneck
- **Terrain types:** Grassland, forest, water/river, rock/mountain, fertile soil (farmland)
- **Structures:** Houses, farms, storage buildings, wells, research buildings, weather stations (unlocked via tech tree)
- **Multi-settlement support:** The 64×64 grid supports multiple distinct villages/communities, enabling cross-settlement comparison and data-sharing dynamics. Settlements can be configured at game start or emerge organically.

### 2.2 Agents

#### Population

- **Starting population:** Configurable — presets for Small (5–10), Medium (15–25), Large (30–50), or Multi-settlement (e.g. 3 villages of 10–15)
- **Population dynamics:** Toggleable — options include:
  - Growth mode (agents reproduce when conditions are met, can die from starvation/exposure)
  - Fixed replacement (agents can die but population stays constant via new spawns)
  - Consequences only (no death, but health/energy penalties reduce effectiveness)
- **Population config is set at game start** and affects difficulty and emergence complexity

#### Archetypes & Traits

Agents are initialised from **pre-set archetypes** with **randomised trait values**. Players can also fully customise individual agents if desired.

**Archetypes** (starting templates — traits are randomised within archetype-appropriate ranges):
- **Cautious:** Higher resilience, lower curiosity — tends to shelter and stockpile
- **Explorer:** Higher curiosity, lower cooperation — ranges further, discovers more
- **Social:** Higher cooperation, lower resilience — shares information, organises groups
- **Industrious:** Higher stamina, balanced other traits — works longer, builds more
- **Analytical:** Higher learning rate, lower stamina — better at pattern recognition, tires faster

**Traits** (numerical values, e.g. 0.0–1.0):

| Trait | Gameplay Effect |
|-------|----------------|
| **Resilience** | Damage absorption from weather exposure, recovery speed |
| **Curiosity** | Exploration radius, willingness to try new actions, tool experimentation |
| **Cooperation** | Likelihood of sharing observations, participating in group research |
| **Stamina** | Number of actions per day, work duration before rest needed |
| **Learning Rate** | Speed of brain weight updates / Q-table convergence |

**Trait modes** (toggleable):
- **Active:** Traits influence agent behaviour and learning (default)
- **Aesthetic only:** Traits are cosmetic — all agents have identical parameters. Useful for pure brain-type comparison experiments.

#### Agent Brains

Five brain types available, assignable per-agent or per-community at game start:

| Brain Type | Description | Inspectability | Client-side Feasible |
|-----------|-------------|---------------|---------------------|
| **Rule-based** | Hand-coded heuristics (if cold → seek shelter, if spring → plant crops). The control group. | Fully transparent — rules are readable | Yes, trivially |
| **Q-Learning** | Tabular RL. State-action table updated via temporal difference learning. | Fully transparent — can read Q-values for any state | Yes, trivially |
| **PPO** | Policy gradient RL with small MLP (64-64 architecture). Trained via proximal policy optimisation. | Partially inspectable — can extract policy probabilities and value estimates | Yes, via TensorFlow.js |
| **Neural Network** | Supervised/predictive. Small MLP trained to predict next-day weather from current observations. Not RL — doesn't choose actions, just forecasts. Actions selected by separate simple policy that uses NN predictions. | Can inspect prediction vs reality, feature importance | Yes, via TensorFlow.js |
| **Evolutionary** | Population of weight vectors. Fittest survive and reproduce with mutation. No gradient computation. | Can inspect fitness landscape, strategy diversity across population | Yes, trivially |

**Brain inputs** (observation vector — expands as tech tree unlocks tools):
- Tier 0 (innate): Current temperature feel (binned), wet/dry, light/dark, season estimate, own health/food/warmth/water/energy levels
- Tier 1 (basic instruments): Precise temperature, precipitation amount, wind speed
- Tier 2 (advanced instruments): Pressure, pressure tendency (rising/falling), humidity, cloud cover
- Tier 3 (data processing): Historical weather statistics, trend analysis, pattern matching outputs
- Tier 4 (communication): Other agents' observations, shared prediction models, upstream settlement data
- Tier 5 (remote sensing): Full grid weather view, z500-type large-scale circulation signal, satellite imagery analogue

**Brain outputs** (action space):
- Movement (8 directions + stay)
- Gather resource (food, wood, stone, water)
- Build/repair structure
- Plant/harvest crops
- Seek shelter
- Rest
- Share observation (requires cooperation threshold or communication tech)
- Conduct research (requires being at research building)
- Use weather tool (requires tool to be built)

**Reward signal** (for RL brains):
- Positive: Food consumed, warmth maintained, health stable/improving, successful crop harvest, accurate weather prediction
- Negative: Health damage, food spoilage from weather, crop failure, energy depletion
- Composite survival score accumulated over time

### 2.3 Weather System

#### Variables

| Variable | Gameplay Effect |
|----------|----------------|
| **Temperature** | Affects warmth needs, crop growth rates, health (extreme heat/cold) |
| **Precipitation** | Water supply, crop irrigation, flooding risk, movement speed penalty |
| **Pressure** | No direct gameplay effect — a predictive signal for agents to learn from |
| **Wind** | Building damage risk in storms, fire spread, movement cost modifier |
| **Humidity** | Crop disease risk, comfort/health modifier |
| **Cloud cover** | Visual indicator, correlates with precipitation probability |
| **z500 analogue** | Large-scale circulation pattern signal. Encodes approaching weather regime changes. Agents can only access this at highest tech tier but it exists in the simulation from the start. Provides genuine dependence structure between variables — mirrors real atmospheric dynamics. |

#### Extreme Events
- **Storms:** High wind + heavy precipitation. Building damage, crop damage, health risk if unsheltered
- **Heatwaves:** Sustained high temperature. Water depletion, crop stress, health damage
- **Frost/cold snaps:** Sudden temperature drop. Crop kill, increased fuel consumption, hypothermia risk
- **Drought:** Extended low precipitation. Water shortage, crop failure, fire risk
- **Compound events:** Heatwave + drought, storm + cold snap. The most dangerous and hardest to predict.

#### Data Source

**Decision deferred** — two approaches under consideration:

**Option A: Procedural generation**
- Algorithmic weather with realistic statistical structure
- Markov chain or AR process for temporal autocorrelation
- Spatial correlation across the 64×64 grid
- Seasonal cycle imposed
- Extreme events as regime shifts
- Pros: No data hosting, infinitely replayable, configurable difficulty
- Cons: Requires careful tuning to be meteorologically realistic, causal structure must be hand-built

**Option B: ERA5-derived**
- Pre-process real ERA5 data for a single location (e.g. Reading, UK)
- Reduce to daily values of the core variables
- Normalise to game units
- Real statistical structure comes for free — autocorrelation, seasonality, compound events, z500 dependence
- Pros: Meteorologically authentic, connects to real climate science, z500 structure is genuine
- Cons: Finite data (1950–2024 = ~27,000 days), larger initial download, less configurable

**Option C: Hybrid** — procedural default, ERA5 as an unlockable "real world" mode or importable dataset. Potentially the best of both.

#### Seasons

Configurable:
- 4 seasons, fixed length (e.g. 30 ticks each) — simplest
- 4 seasons, variable length — more realistic
- Continuous smooth cycle — no hard boundaries
- Default: Fixed length for Phase 1, configurable later

### 2.4 Survival Loop

Agents must maintain five needs, all affected by weather:

| Need | Depletion | Replenishment | Weather Interaction |
|------|-----------|--------------|-------------------|
| **Food** | Constant drain, faster when cold or active | Farming (seasonal), foraging (limited) | Crops need rain but fail in frost/drought/storms. Foraging reduced in winter. |
| **Warmth** | Drops in cold/wet conditions, stable indoors | Shelter + fuel (wood), clothing | Temperature and wind chill. Shelter quality matters. |
| **Health** | Damaged by exposure, starvation, extreme weather | Rest, adequate food/warmth/water | Compound effect — cold + wet + hungry = rapid decline |
| **Water** | Constant drain, faster in heat | Wells, rivers, rain collection | Drought depletes sources. Rain refills. |
| **Energy** | Depleted by actions, faster in extreme conditions | Sleep/rest | Limits daily action count. Heat and cold increase drain. |

#### Crops

Simplified farming system (drawn from Mountaincore but stripped down):
- **Planting:** Requires fertile soil tile, appropriate season, agent action
- **Growing:** Time-based, affected by temperature (optimal range), water (needs rain or irrigation), and season
- **Harvesting:** Agent action when mature, yields food resource
- **Failure modes:** Frost kills crops, drought stunts growth, storms damage mature crops, wrong season = no growth
- **Crop types (Phase 1):** One generic crop. Later phases could add types with different climate tolerances.

#### Buildings

- **House:** Provides shelter (warmth, weather protection). Quality affects protection level.
- **Farm plot:** Designates tiles for crop planting
- **Storage:** Preserves food and resources (prevents spoilage)
- **Well:** Water source (depletes in drought, refills with rain)
- **Research building:** Required location for conducting research / unlocking tech tree
- **Weather station:** Houses weather instruments as they're unlocked

### 2.5 Tech Tree

A tiered progression from basic survival to weather omniscience. Each tier requires resources and research time (agent-ticks spent at the research building).

```
Tier 0: Innate Senses (start)
  └── Can feel temperature (hot/cold/mild), detect rain (wet/dry), see daylight
  └── No tools, no data, just embodied experience

Tier 1: Basic Instruments
  ├── Rain gauge → Access to precipitation history (last N days)
  ├── Thermometer → Precise temperature readings
  └── Wind vane → Wind direction and rough speed

Tier 2: Advanced Instruments
  ├── Barometer → Pressure readings + tendency (rising/falling/steady)
  ├── Hygrometer → Humidity readings
  └── Weather station → Combines all Tier 1-2 instruments, centralised data

Tier 3: Data Processing
  ├── Record keeping → Historical weather database accessible to agents
  ├── Statistical tools → Agents can compute averages, detect seasonal patterns
  └── Pattern recognition → Enables brain access to derived features (anomalies, trends)

Tier 4: Communication Networks
  ├── Messenger → Share observations with nearby agents
  ├── Signal network → Share observations across settlement
  └── Inter-settlement link → Share data between communities on the grid

Tier 5: Remote Sensing
  ├── Hilltop observatory → Extended visual range for weather observation
  ├── Radar analogue → Precipitation detection at distance
  └── Satellite → Full grid weather view + z500 circulation pattern access

Tier 6: Omniscience (Endgame)
  └── "All-Seeing" / "Weather Oracle"
  └── Agents achieve near-perfect prediction accuracy
  └── Unlocked by accumulating sufficient prediction skill + all prior tiers
  └── Triggers game completion / endgame summary
```

#### Research Mechanics

How research gets directed is **configurable** (set at game start):
- **Autonomous:** Agents decide what to research based on their brain's assessment of what information would be most valuable
- **Player-directed:** Player sets research priorities, agents execute
- **Community vote:** Agents propose research topics, majority decides (requires cooperation threshold)
- **Hybrid:** Player sets broad priorities, agents choose specifics

Research paths can also be **discovered** — agents may identify new research directions based on their experiences (e.g. an agent that nearly died in a surprise frost might prioritise temperature prediction research).

### 2.6 Player Modes

Three selectable modes:

| Mode | Description | Best For |
|------|-------------|----------|
| **Observe** | Watch agents, inspect brains, view dashboards. No intervention. | Research, education demos, pure emergent behaviour |
| **Nudge** | Set community policies and priorities (research direction, building placement zones, resource allocation ratios). Agents still make individual decisions. | Strategic gameplay, guided experiments |
| **God** | Direct control — place buildings, assign agents to tasks, set weather manually, spawn events. | Testing, sandbox play, scenario design |

### 2.7 Display Modes

**Toggle between two views:**

**Simplified Mode** (kids / students / casual):
- Clean visual UI — village, agents walking, weather effects, seasons changing
- Outcomes-focused: population health bar, food stores, survival streaks
- Guided narrative: text callouts like "The village just survived its first winter!" or "Agent 7 built a rain gauge — crop survival improved 20%"
- Brain details hidden
- Minimal configuration

**Detailed Mode** (students / researchers / enthusiasts):
- Full dashboard panels:
  - Per-agent brain inspection (Q-values, policy distributions, prediction accuracy curves)
  - Weather variable time series
  - Community-level statistics (average prediction skill, resource levels, tech progress)
  - Brain type comparison charts
  - Hive mind / convergence view — do separate communities arrive at the same strategies?
- All configuration exposed
- Scenario export and analysis tools

### 2.8 Hive Mind / Convergence View

A special cross-community dashboard showing:
- Each community's current strategy profile (resource allocation, shelter timing, planting decisions)
- Prediction accuracy by community and by brain type
- Convergence tracking — are independently learning communities arriving at similar conclusions over time?
- Useful for demonstrating how independent scientific discovery works — different methods, same underlying truth

### 2.9 Endgame

The game has a **natural completion condition:** agents collectively achieve "weather omniscience" — near-perfect prediction accuracy across all variables, enabled by researching through the full tech tree to Tier 6.

This creates a narrative arc: from primitive survival to scientific mastery. The endgame summary shows:
- Time taken (in-game years)
- Population history (births, deaths, peak population)
- Key milestones (first tool built, first accurate prediction, first inter-settlement communication)
- Brain type performance comparison
- Most impactful research decisions
- Composite survival × prediction score

The game can also be played as a **pure sandbox** with no endgame trigger — just continuous simulation.

### 2.10 Speed Controls & Time

- **Pause** — freeze simulation, inspect state freely
- **1× speed** — real-time observation (1 tick ≈ 1 second)
- **5× speed** — accelerated, still visually watchable
- **20× speed** — fast-forward through seasons, animations simplified
- **Max speed** — simulation only, no rendering, for rapid experimentation
- **Day length:** Configurable ticks-per-day (default: suggest 10–20 ticks per in-game day, so a season at 1× is ~5–10 minutes)

### 2.11 Save / Load / Export

- **Save state:** Full simulation serialised to JSON — agent brains (weights, Q-tables), world state (buildings, crops, resources, terrain), weather timeline position, tick count, configuration. Saved to browser localStorage + downloadable file.
- **Load state:** Resume from any saved state
- **Scenario export:** JSON/CSV summary of a simulation run — agent performance metrics, weather history, key events timeline, brain comparison data. Designed to be teacher-usable or researcher-analysable.
- **Event log:** Key events logged with timestamps (agent decisions, weather events, deaths, tool unlocks, research completions). Enables narrative reconstruction without full state replay.

---

## 3. Technical Architecture

### 3.1 Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **Game engine** | Phaser 3 (TypeScript) | Mature 2D game framework, sprite support, tilemaps, built-in physics, huge community |
| **Language** | TypeScript | Type safety for complex simulation state, good tooling, Claude Code handles it well |
| **Agent brains (RL)** | TensorFlow.js (PPO, NN) + custom (Q-learning, Evolutionary, Rule-based) | Client-side ML inference and training, no server needed |
| **State management** | Custom simulation engine (pure TypeScript) | Decoupled from renderer — enables headless mode, save/load, export |
| **Build tool** | Vite | Fast dev server, good TypeScript support, simple config |
| **Hosting** | GitHub Pages | Free, static, no server infrastructure — same as Grid Scenario Tool |
| **Asset pipeline** | Pixel art spritesheets (open-source or generated) | Top-down Zelda style, 16×16 or 32×32 tile size |

### 3.2 Architecture Principles

1. **Simulation ≠ Rendering.** The simulation engine produces a state object each tick. The renderer reads that object. They are fully decoupled. This enables:
   - Headless mode (max speed, no rendering)
   - Save/load (serialise state object)
   - Export (summarise state history)
   - Future Python research backend (same simulation logic, different renderer or no renderer)

2. **Brain interface.** All five brain types implement the same interface:
   ```typescript
   interface AgentBrain {
     type: BrainType;
     observe(state: AgentObservation): void;
     decideAction(availableActions: Action[]): Action;
     learn(reward: number, nextState: AgentObservation): void;
     getInspectionData(): BrainInspectionData;
     serialize(): object;
     static deserialize(data: object): AgentBrain;
   }
   ```
   This makes brain types hot-swappable and ensures all brains are inspectable and serialisable.

3. **Configuration-first.** All toggleable options (population mode, trait mode, player mode, display mode, season type, brain assignments, research mode) are defined in a single `GameConfig` object set at game start and serialised with saves.

4. **Event-driven logging.** Key events emit to an event bus, which the UI, the event log, and the export system all subscribe to independently.

### 3.3 File Structure

```
nimbus-valley/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── public/
│   └── assets/
│       ├── sprites/          # Agent, building, terrain sprites
│       ├── tiles/            # Tilemap assets
│       └── ui/               # UI elements, icons
├── src/
│   ├── main.ts               # Entry point, Phaser game config
│   ├── config/
│   │   ├── GameConfig.ts      # Master configuration interface
│   │   └── defaults.ts        # Default configuration values
│   ├── simulation/
│   │   ├── SimulationEngine.ts    # Core tick loop, state management
│   │   ├── World.ts               # Grid, terrain, buildings, resources
│   │   ├── Weather.ts             # Weather system (procedural + ERA5)
│   │   ├── Agent.ts               # Agent entity (needs, traits, inventory)
│   │   ├── Crops.ts               # Crop planting, growth, harvest logic
│   │   ├── TechTree.ts            # Research progression, tool unlocking
│   │   ├── Community.ts           # Settlement grouping, shared resources
│   │   └── EventBus.ts            # Event emission and subscription
│   ├── brains/
│   │   ├── BrainInterface.ts      # Shared interface for all brain types
│   │   ├── RuleBasedBrain.ts      # Hand-coded heuristics
│   │   ├── QLearningBrain.ts      # Tabular Q-learning
│   │   ├── PPOBrain.ts            # Proximal policy optimisation (TF.js)
│   │   ├── NeuralNetBrain.ts      # Supervised prediction NN (TF.js)
│   │   ├── EvolutionaryBrain.ts   # Evolutionary strategy
│   │   └── BrainFactory.ts        # Brain instantiation from config
│   ├── scenes/
│   │   ├── BootScene.ts           # Asset loading
│   │   ├── MenuScene.ts           # Game start, configuration UI
│   │   ├── GameScene.ts           # Main game rendering
│   │   └── DashboardScene.ts      # Detailed mode overlays and panels
│   ├── ui/
│   │   ├── HUD.ts                 # Simplified mode overlay
│   │   ├── AgentInspector.ts      # Click-on-agent detail panel
│   │   ├── WeatherPanel.ts        # Weather variable display
│   │   ├── BrainVisualiser.ts     # Brain-specific inspection views
│   │   ├── TechTreePanel.ts       # Research progress display
│   │   ├── HiveMindView.ts        # Cross-community convergence dashboard
│   │   └── SpeedControls.ts       # Pause, play, fast-forward
│   ├── data/
│   │   ├── weather/               # Pre-processed ERA5 data (if used)
│   │   └── archetypes.ts          # Agent archetype definitions
│   └── utils/
│       ├── SaveManager.ts         # Serialisation, localStorage, file export
│       ├── EventLogger.ts         # Event log for replay/export
│       ├── ScenarioExporter.ts    # Run summary generation
│       └── helpers.ts             # Math, random, pathfinding utilities
└── README.md
```

### 3.4 Key Technical Decisions

**Pathfinding:** A* on the 64×64 grid. Pre-computed for common routes, recalculated when buildings change terrain.

**Rendering optimisation:** At 50 agents on 64×64, Phaser handles this easily. At max speed, skip rendering entirely — just run simulation ticks in a requestAnimationFrame loop or Web Worker.

**TensorFlow.js models:** PPO and NN brains use small MLPs (2 hidden layers, 64 neurons each). Models are created in-browser, trained in-browser. No server needed. Training happens every N ticks (configurable) to avoid frame drops.

**Q-table size management:** State space must be discretised. With ~10 observation dimensions binned into 3–5 levels each, the table is manageable (< 1M entries). States visited infrequently can be pruned.

**Web Worker option:** If simulation + training causes frame drops, offload the simulation engine to a Web Worker. Renderer stays on main thread, receives state snapshots via postMessage.

---

## 4. Phased Delivery Plan

### Phase 1A: World + Weather
**Goal:** A 64×64 grid world with terrain, weather that moves across it, seasons cycling. No agents yet. Just a living, breathing world.

**Deliverables:**
- Phaser game boots, renders a 64×64 tilemap with terrain types
- Weather system generates temperature, precipitation, pressure, wind, humidity, cloud cover per tile per tick
- Seasonal cycle visible (colour changes, weather pattern shifts)
- Extreme events occur (storms, heatwaves, frost)
- Speed controls work (pause, 1×, 5×, 20×)
- Weather variables displayed in a side panel

**Test criteria:** Can you watch weather move across the map? Do seasons feel different? Do extreme events occur at realistic frequencies?

### Phase 1B: Agents + Survival
**Goal:** Agents appear in the world, wander, and try to survive. No learning yet — rule-based behaviour only.

**Deliverables:**
- Configurable number of agents spawn on the map with archetype-based traits
- Agents have the five needs (food, warmth, health, water, energy) that deplete and replenish
- Agents perform basic actions: move, forage, seek shelter, rest
- Weather affects agent needs (cold drains warmth, rain provides water, etc.)
- Crops can be planted, grow, and harvested (basic farming)
- Buildings can be placed (houses, farms, storage, wells)
- Agents can die (if population dynamics enabled) or suffer penalties
- Agent inspection: click an agent to see their needs, traits, current action

**Test criteria:** Do agents survive longer in mild weather than extreme? Do they naturally cluster near resources? Does the farming cycle work with seasons?

### Phase 1C: Brains + Learning
**Goal:** Replace rule-based behaviour with learning brains. Agents start bad and get better.

**Deliverables:**
- All five brain types implemented behind the BrainInterface
- Brain type assignable per-agent or per-community at game start
- Observation vector constructed from agent's current sensory tier (Tier 0 initially)
- Reward signal computed from need satisfaction and survival
- Q-learning agents show visible Q-value tables in inspector
- PPO agents show policy probability distributions
- NN agents show prediction accuracy over time
- Evolutionary agents show population fitness distribution
- Rule-based agents serve as performance baseline
- Brain comparison panel: side-by-side performance metrics across brain types

**Test criteria:** Do learning agents outperform rule-based agents over time? Can you see Q-values / policies changing in the inspector? Do different brain types develop different strategies?

### Phase 1D: Tech Tree + Tools + Communication
**Goal:** Agents can research, build tools, and share information. The full gameplay loop.

**Deliverables:**
- Research building constructable, agents can spend time researching
- Tech tree progression: Tier 0 → Tier 1 → ... → Tier 6
- Each tier unlocks new observation dimensions for agent brains
- Research direction determined by configured mode (autonomous / player / vote / hybrid)
- Communication mechanics: agents share observations when cooperation threshold met + tech unlocked
- Multi-settlement support: communities with separate tech progress and optional inter-settlement links
- Hive mind / convergence view dashboard
- Endgame trigger when prediction accuracy threshold reached with full tech tree
- Endgame summary report

**Test criteria:** Does prediction accuracy measurably improve as agents unlock new tools? Does inter-settlement communication improve both communities? Does the game reach a natural endpoint?

---

## Version 2: Data, Memory & Replay — "The Agents Remember"

**Theme:** Agents gain persistent memory, the player gains full observability over what happened, and the weather system becomes real.

### 2A: Agent Data Logging & Memory System

**Goal:** Every agent maintains a structured log of their experiences, and the game provides full historical visibility.

**Agent Memory Stream:**
Each agent records events in a structured memory log (inspired by Stanford Generative Agents, but lightweight — no LLM, just structured data):

```typescript
interface MemoryEntry {
  tick: number;
  type: 'observation' | 'action' | 'outcome' | 'prediction' | 'communication';
  data: {
    weatherObserved?: WeatherSnapshot;      // what they sensed
    actionTaken?: Action;                    // what they did
    outcome?: OutcomeResult;                // what happened (reward, need changes)
    predictionMade?: WeatherPrediction;     // what they predicted
    predictionAccuracy?: number;            // how right they were (scored next tick)
    communicationWith?: AgentId;            // who they talked to
    informationShared?: SharedObservation;  // what they exchanged
  };
  importance: number;  // computed relevance score — recent, surprising, or high-impact events score higher
}
```

**Memory retrieval:** When an agent needs to make a decision, it retrieves the most relevant memories (by recency, importance, and similarity to current state). This feeds into the brain as additional context — Q-learners get state augmentation, NN brains get historical features, PPO gets an extended observation vector.

**Memory decay:** Old, low-importance memories are compressed or pruned to keep memory bounded. High-importance memories (survived a deadly storm, discovered a successful crop timing) persist permanently. This mirrors human memory — you don't remember every Tuesday, but you remember the flood.

**Deliverables:**
- MemoryStream class with append, retrieve, compress, and serialise methods
- Per-agent memory inspector in UI — scroll through an agent's life history
- Memory-augmented observation vector for all brain types
- "What does this agent know?" summary panel — key learnings, most impactful memories
- Memory affects agent behaviour: an agent that remembers a spring frost will plant later next year

### 2B: Simulation Replay & Timeline

**Goal:** Full ability to look back through a simulation's history, not just the current moment.

**Event Timeline System:**
Every significant event is logged to a global timeline:

```typescript
interface TimelineEvent {
  tick: number;
  gameDay: number;
  season: Season;
  year: number;
  category: 'weather' | 'agent' | 'community' | 'research' | 'milestone';
  severity: 'info' | 'warning' | 'critical';
  description: string;          // human-readable: "Agent 7 built the first rain gauge"
  data: object;                 // structured data for analysis
  agentIds?: AgentId[];         // involved agents
  communityId?: CommunityId;   // involved community
}
```

**Timeline UI:**
- Scrollable timeline bar at the bottom of the screen
- Filter by category (weather events only, research milestones only, etc.)
- Click any event to see the world state at that tick (requires state snapshots — see below)
- "Story mode" — auto-narrated playback of key events: "In Year 3, the village survived its worst storm. Agent 12's barometer prediction saved 4 lives."

**State Snapshots:**
- Full world state saved every N ticks (configurable, default every in-game day)
- Snapshots stored in memory during play, exportable as part of save file
- Enables scrubbing backward through simulation history
- Compressed via delta encoding — only store what changed between snapshots

**Replay Controls:**
- Scrub bar: drag to any point in simulation history
- Playback from any snapshot (read-only, no divergence)
- Side-by-side: compare two points in time (e.g. "village in Year 1 vs Year 10")
- Bookmarks: player can mark interesting moments for later review

**Deliverables:**
- TimelineEvent system with global event bus integration
- State snapshot system with delta compression
- Timeline UI component with filtering and scrubbing
- Replay mode (read-only playback from any snapshot)
- Export timeline as JSON/CSV for external analysis

### 2C: ERA5 Real Weather Integration

**Goal:** Replace procedural weather with real meteorological data, giving agents genuine atmospheric structure to learn from.

**Data Pipeline:**
- Pre-process ERA5 data for a configurable location (default: Reading, UK — 51.45°N, 0.97°W)
- Extract daily values: 2m temperature, total precipitation, mean sea level pressure, 10m wind speed, relative humidity, total cloud cover, z500 geopotential height
- Normalise to game units (0–1 scale per variable)
- Package as a compact JSON/binary file (~2–5 MB for 75 years of daily data)
- Support multiple locations as downloadable "weather packs" (Reading, Sahel, Mumbai, Arctic, etc.)

**ERA5-to-Game Mapping:**

| ERA5 Variable | Game Variable | Mapping |
|--------------|---------------|---------|
| 2m temperature (K) | Temperature | Linear rescale to 0–1 (location-specific min/max) |
| Total precipitation (m) | Precipitation | Log-transform, rescale |
| MSLP (Pa) | Pressure | Anomaly from seasonal mean, rescale |
| 10m wind speed (m/s) | Wind | Linear rescale |
| Relative humidity (%) | Humidity | Direct percentage / 100 |
| Total cloud cover (0–1) | Cloud cover | Direct |
| z500 (m) | z500 analogue | Anomaly from climatology, captures regime transitions |

**Spatial handling on 64×64 grid:**
- Single ERA5 grid point provides the "regional weather" — all tiles on the grid experience the same large-scale conditions
- Local variation added procedurally (microclimate): tiles near water are cooler, elevation affects temperature, sheltered tiles have less wind
- This keeps ERA5 data small (single time series) while maintaining spatial gameplay interest

**Extreme event detection:**
- Automatically detected from ERA5 data using threshold exceedances
- Storms: wind > 95th percentile + precipitation > 90th percentile
- Heatwaves: temperature > 95th percentile for 3+ consecutive days
- Frost: temperature < 5th percentile
- Drought: precipitation < 10th percentile for 10+ consecutive days
- Compound events: co-occurrence flagged

**Weather mode selector at game start:**
- Procedural (infinite, configurable difficulty)
- ERA5 Historical (play through real weather history, year by year)
- ERA5 Shuffle (random years from ERA5 record, infinite play with real statistics)
- Custom (import your own weather dataset — CSV with the required columns)

**Deliverables:**
- ERA5 pre-processing script (Python, run offline, outputs game-ready JSON)
- Weather data loader in game that accepts procedural or ERA5 source
- Location selector with 3–5 pre-packaged weather packs
- Custom weather import (CSV upload)
- Weather mode selector in game config UI

### 2D: Scenario Editor & Export

**Goal:** Players can design, save, share, and analyse simulation scenarios.

**Scenario Editor:**
- Map painter: draw terrain on the 64×64 grid
- Settlement placer: define community locations and starting populations
- Agent configurator: set brain types, trait profiles, population rules per settlement
- Weather configurator: choose weather mode, difficulty parameters, or specific ERA5 period
- Starting conditions: initial resources, pre-built structures, tech tree starting point
- Save as shareable scenario file (JSON)

**Scenario Library:**
- Built-in preset scenarios:
  - "Tutorial Island" — small, mild, guided learning
  - "Harsh Winter" — cold climate, high mortality, survival-focused
  - "Twin Villages" — two settlements, compare strategies
  - "Climate Shift" — weather regime changes mid-game (e.g. gradual warming)
  - "Data Desert" — no tech tree progression allowed, agents must learn from raw senses only
- Community-shared scenarios (if hosted) or downloadable JSON files

**Analysis Export (enhanced from v1):**
- Full simulation report (PDF or markdown):
  - Configuration summary
  - Population curves, survival rates
  - Per-brain-type performance comparison with charts
  - Prediction accuracy over time (Brier score or similar)
  - Key milestone timeline
  - Weather summary and extreme event log
  - Agent "biographies" — top 5 most interesting agents and what they learned
- Raw data export (CSV) for research analysis:
  - Per-agent per-tick: state, action, reward, prediction, accuracy
  - Per-tick: weather variables, community resources
  - Event log

**Deliverables:**
- Scenario editor UI (map painter, config panels)
- Scenario save/load (JSON files)
- 5+ built-in preset scenarios
- Enhanced analysis export (PDF report + CSV raw data)

---

## Version 3: Intelligence & Adaptation — "The Agents Think"

**Theme:** Agents develop sophisticated cognitive capabilities — data assimilation, ensemble predictions, knowledge transfer, and genuine scientific reasoning analogues.

### 3A: Data Assimilation (Simplified)

**Goal:** Agents don't just record data — they actively combine multiple information sources to improve predictions, mirroring real meteorological data assimilation.

**What this means in-game:**
Real weather forecasting uses data assimilation (combining observations with model predictions to produce the best estimate of current conditions). We implement a simplified version:

**Agent-level assimilation:**
Each agent maintains a "belief state" — their current best estimate of weather conditions. This gets updated via a simplified Kalman-filter-like process:

```
belief_new = belief_old + gain × (observation - belief_old)
```

- `gain` depends on observation quality (Tier 0 senses = low gain, Tier 2 barometer = high gain) and agent learning rate trait
- Multiple observations (own + communicated from other agents) are fused
- Belief uncertainty is tracked — agents "know what they don't know"
- Agents with more/better tools have tighter uncertainty bounds

**Community-level assimilation:**
When agents share observations (via Tier 4 communication):
- Observations are weighted by instrument quality and observer reliability (tracked over time — agents learn who gives good info)
- Community produces a "consensus forecast" that is typically better than any individual
- This naturally demonstrates ensemble forecasting and the value of observation networks

**Inspection UI:**
- Per-agent: belief state vs reality, uncertainty cone, observation sources
- Per-community: consensus forecast vs individual forecasts, spread as confidence measure
- Historical accuracy comparison: assimilation ON vs OFF

**Deliverables:**
- BeliefState class with update, uncertainty tracking, and multi-source fusion
- Observation quality weighting based on tool tier
- Community consensus forecast from shared observations
- Agent reliability tracking (learn which neighbours give accurate observations)
- Assimilation toggle (on/off) for controlled comparison
- Belief inspection panels in UI

### 3B: Ensemble Brains & Model Comparison

**Goal:** Within a single community, agents naturally form an "ensemble" of different prediction methods, and the community can learn to weight them.

**Ensemble mechanics:**
- In a community with mixed brain types, each agent produces its own weather prediction
- The community can compute an ensemble mean and spread
- Spread = confidence measure (if all brains agree, high confidence; if they disagree, uncertainty)
- Over time, the community learns optimal weighting (better-performing brains get more influence) — this is simplified model output statistics (MOS)

**Model comparison dashboard:**
- Real-time performance table: each brain type's current prediction skill (RMSE, Brier score, bias)
- Reliability diagrams: when a brain predicts 70% rain chance, does it rain 70% of the time?
- Skill evolution over time: learning curves per brain type
- Beat-the-baseline tracker: which brains have surpassed rule-based and by how much?
- Decomposed skill: does the agent predict the right trend but wrong magnitude? Right timing but wrong intensity?

**Deliverables:**
- EnsembleForecaster class that aggregates predictions across brain types
- Adaptive weighting of ensemble members based on recent performance
- Comprehensive forecast verification metrics (RMSE, Brier, reliability, skill score)
- Model comparison dashboard UI
- Ensemble spread as visual uncertainty indicator on weather panel

### 3C: Knowledge Transfer & Generational Learning

**Goal:** When agents reproduce (growth mode), offspring inherit some of their parent's learned knowledge. When agents die, their discoveries aren't fully lost.

**Knowledge inheritance:**
- **Q-learning:** Offspring initialised with a noisy copy of parent's Q-table (imperfect knowledge transfer)
- **PPO/NN:** Offspring initialised with parent's weights + small random perturbation (transfer learning)
- **Evolutionary:** Natural — offspring are mutated copies of fit parents (already built-in)
- **Rule-based:** Offspring get parent's rule set (unchanged)

**Community knowledge base:**
- Research discoveries are permanent community knowledge — even if the discovering agent dies, the tech tree progress persists
- Shared observation databases survive individual agents
- "Institutional memory" — the community's collective experience, stored in the research building
- New agents can "study" at the research building to rapidly absorb community knowledge (accelerated early training using community data as a replay buffer)

**Teaching mechanic:**
- Experienced agents can "mentor" new agents (if cooperation trait is high enough)
- Mentored agents learn faster (higher effective learning rate for first N ticks)
- Creates natural specialisation: veteran weatherwatcher mentors analytical newcomers

**Deliverables:**
- Knowledge inheritance system for each brain type
- Community knowledge base (persistent tech + observation database)
- Mentoring mechanic (agent-to-agent knowledge transfer)
- Generational tracking: family trees, knowledge lineage visualisation
- "Standing on shoulders" metric: how much faster does generation N learn compared to generation 1?

### 3D: Emergent Roles & Specialisation

**Goal:** Agents naturally develop specialised roles without being assigned them — some become dedicated farmers, some become weather watchers, some become builders.

**Mechanic:**
- Not explicitly programmed — emerges from brain learning
- An agent that discovers weather-watching (using tools, sharing forecasts) gets rewarded when their predictions help the community
- Over time, their brain reinforces this behaviour, and they spend more time at weather stations
- Other agents learn to rely on them, freeing themselves to farm or build

**Role detection & display:**
- System analyses each agent's action distribution and assigns descriptive labels
- Labels are emergent, not prescriptive: "Weather Watcher" (>50% time at weather station), "Farmer" (>50% time on crops), "Builder" (>40% time building), "Scout" (high movement, high exploration), "Communicator" (high sharing frequency)
- Agent nameplate shows emergent role
- Community role distribution chart: healthy vs. unhealthy specialisation balance

**Deliverables:**
- Role detection system based on action history analysis
- Emergent role labels and icons
- Community role distribution dashboard
- "What if" experiments: what happens if you remove the community's best weather watcher?

---

## Version 4: Research Platform & Real-World Connection — "The Agents Matter"

**Theme:** Nimbus Valley becomes a genuine research and education tool, not just a game.

### 4A: Python Research Backend

**Goal:** A headless version of the simulation engine for batch experiments, parameter sweeps, and serious analysis.

**Architecture:**
- Port core simulation logic to Python (or run the TypeScript engine via Node.js headless)
- No rendering — pure simulation at maximum speed
- Batch runner: run 100 simulations with varied parameters, collect statistics
- Integration with standard Python analysis stack: pandas, matplotlib, scipy
- Notebook-ready: run simulations from Jupyter, analyse inline

**Research experiments enabled:**
- "Does brain type X outperform Y across 1000 random weather scenarios?"
- "What's the minimum tech tree depth needed to survive a 1-in-100-year event?"
- "How does community size affect prediction accuracy convergence rate?"
- "Does information sharing always help, or can it spread bad predictions?"
- Parameter sensitivity analysis: which trait matters most for survival?

**Deliverables:**
- Headless simulation runner (Python or Node.js)
- Batch experiment config (YAML/JSON) with parameter sweep support
- Results output to pandas-compatible CSV/Parquet
- Example Jupyter notebooks for common analyses
- Statistical comparison framework (confidence intervals, significance tests)

### 4B: Climate Playbook Integration

**Goal:** Turn Nimbus Valley into a structured educational tool for KS3–5 students.

**Lesson Plans:**
- **Lesson 1: "Why Does Weather Matter?"** — Students observe a village with no weather prediction vs. one with basic tools. Discuss outcomes.
- **Lesson 2: "Building a Weather Station"** — Students play in nudge mode, guiding research priorities. Track when prediction accuracy improves.
- **Lesson 3: "Data Networks"** — Multi-settlement scenario. Students compare isolated vs. connected villages. Discuss real-world observation networks.
- **Lesson 4: "Extreme Weather & Resilience"** — Students observe community response to storms/heatwaves. Discuss preparation, adaptation, climate change.
- **Lesson 5: "How Machines Learn"** — Detailed mode. Students compare brain types. Introduction to AI concepts through observable behaviour rather than theory.

**Teacher Dashboard:**
- Pre-configured scenarios per lesson
- Class progress tracking (if hosted version)
- Discussion prompts auto-generated from simulation outcomes
- Simplified results export for student worksheets
- Guided tour mode: UI highlights and tooltips explaining what's happening

**Student Mode Enhancements:**
- Age-appropriate language and UI
- Achievement badges ("Your village survived 10 winters!", "First weather prediction!")
- Journal: students write observations about what they notice — embedded text field
- Hypothesis testing: "I think the village with the barometer will survive better" → test it → record results

**Deliverables:**
- 5 structured lesson plans (PDF + in-game scenario files)
- Teacher dashboard UI
- Student journal feature
- Achievement/badge system
- Guided tour mode for simplified view
- Hypothesis testing framework

### 4C: Real Data Scenarios & Climate Change

**Goal:** Connect the game to real climate science — play through actual historical events or projected future scenarios.

**Historical scenarios:**
- "European Heatwave 2003" — ERA5 data for that summer, watch communities adapt (or fail)
- "UK Winter 2010" — extreme cold, supply chain disruption
- "Sahel Drought 1970s–80s" — long-duration stress on agricultural communities
- Each scenario comes with real-world context notes explaining what actually happened

**Climate change mode:**
- Gradual warming trend applied to weather generation
- Increased extreme event frequency over time
- Shifting seasonal patterns (earlier springs, longer summers)
- Agents must adapt to non-stationary statistics — their historical experience becomes less reliable
- This is the hardest challenge: can agents detect and adapt to a changing climate?

**Climate projection integration (stretch):**
- Import CMIP6 projection data for a location
- Run the village under SSP2-4.5 vs SSP5-8.5 scenarios
- Compare community outcomes under different warming pathways
- "What does 2°C vs 4°C mean for a community like this?"

**Deliverables:**
- 3–5 historical event scenarios with real ERA5 data and context notes
- Climate change mode with configurable warming rate
- Non-stationary weather detection challenge for agents
- CMIP6 integration (stretch goal) with scenario comparison

### 4D: Local LLM Agent Brain (Experimental)

**Goal:** Add an LLM-powered brain type for agents — runs locally via Ollama or similar, not in browser.

**Architecture:**
- Server-side component (Python FastAPI or similar) running a small local LLM (Phi-3, TinyLlama, Qwen 2.5)
- Game sends agent's memory stream + current observation as natural language prompt
- LLM returns action decision + reasoning in structured format
- Reasoning is displayed in agent inspector — you can read what the agent is "thinking"

**Why this is interesting:**
- LLM agents can explain their decisions in natural language
- Compare LLM reasoning to RL policy — does the LLM identify the same patterns?
- LLM agents can potentially transfer knowledge through natural language (teach other agents by describing what they've learned)
- Educational: students can read agent reasoning and evaluate if it makes sense

**Constraints:**
- Only available in local/self-hosted mode (not GitHub Pages deployment)
- Significantly slower than RL brains — one LLM call per agent per tick
- Experimental flag — clearly marked as non-standard
- Fallback to rule-based if server unavailable

**Deliverables:**
- LLM brain type implementing BrainInterface
- Server component with Ollama integration
- Natural language reasoning display in agent inspector
- Performance comparison: LLM vs RL vs rule-based
- Setup guide for local LLM deployment

### 4E: Multiplayer & Shared Worlds

**Goal:** Multiple users observe or interact with the same simulation simultaneously.

**Architecture:**
- Lightweight server (Node.js + WebSocket) hosts the simulation engine
- Clients connect and receive state snapshots
- In observe mode: multiple viewers, no conflict
- In nudge mode: each player controls a different settlement
- In god mode: turn-based or designated controller

**Use cases:**
- Classroom: teacher runs simulation on projector, students observe on their devices
- Competition: teams each manage a settlement, compete on survival/prediction score
- Research: multiple researchers observe and annotate the same run

**Deliverables:**
- WebSocket server for simulation state broadcasting
- Multi-client viewer
- Per-settlement player assignment
- Shared annotation system (mark interesting moments, visible to all viewers)

---

## Version Roadmap Summary

| Version | Theme | Key Additions | Depends On |
|---------|-------|--------------|------------|
| **v1** | "The Agents Live" | World, weather, survival, 5 brain types, tech tree, save/load, simplified + detailed views | Nothing |
| **v2** | "The Agents Remember" | Memory streams, timeline/replay, ERA5 real weather, scenario editor, analysis export | v1 complete |
| **v3** | "The Agents Think" | Data assimilation, ensemble forecasting, knowledge transfer, emergent specialisation | v2 memory + ERA5 |
| **v4** | "The Agents Matter" | Python research backend, Climate Playbook lessons, climate change scenarios, local LLM brain, multiplayer | v3 intelligence layer |

### Architecture Implications for v1

**Claude Code must build v1 with these future requirements in mind:**

1. **Memory-ready agents:** Agent class must have an extensible `memory` property from day one, even if v1 only stores last N observations. The MemoryStream of v2 replaces this in-place.

2. **Event bus from the start:** All significant events must emit through the EventBus, even if v1 only uses it for the event log. v2's timeline system subscribes to the same bus.

3. **Weather provider interface:** The weather system must implement a `WeatherProvider` interface so ERA5 data (v2C) can be swapped in without touching game logic.

4. **State snapshot hooks:** The simulation engine must expose `getFullState()` and `loadFullState()` from day one. v1 uses this for save/load. v2 uses it for replay snapshots.

5. **Brain observation vector must be dynamic:** The observation vector length changes as tools are unlocked (v1) and as memory augmentation is added (v2). Brains must handle variable-length inputs from the start.

6. **Prediction tracking:** Even in v1, every brain should produce a `WeatherPrediction` (even if crude) each tick, and the system should score it against reality. This data feeds v3's verification metrics.

7. **Community abstraction:** The Community class must exist in v1 for multi-settlement support. v3's ensemble forecasting and v4's multiplayer settlement control build on this.

8. **Export-ready data structures:** All game state should be serialisable to JSON. No circular references, no renderer references in simulation objects. This enables v4's Python research backend to consume the same data.

---

## 5. Reference Material — Detailed Source Mapping

**This section tells Claude Code exactly where to find existing implementations for every major feature.** Don't guess — read these files first.

### 5.1 Mountaincore (Java/LibGDX) — Colony Sim Mechanics
**Repo:** `github.com/rossturner/mountaincore` (MIT)
**Language:** Java 17, LibGDX. Code must be translated to TypeScript — use as design reference, not direct port.
**DeepWiki documentation:** `deepwiki.com/rossturner/mountaincore` — read this for architecture overview before diving into source.

| Nimbus Valley Feature | Mountaincore Source Files | What to Extract |
|----------------------|--------------------------|-----------------|
| **Needs system** (food, warmth, health, water, energy) | `core/src/main/java/technology/rocketjump/mountaincore/entities/components/creature/HappinessComponent.java` — settler happiness/needs tracking. Also look at `StatusComponent`, `HungerComponent`, `BodyComponent` in the same `creature/` package. `core/assets/ai/goals.json` — defines need-driven goal priorities. | How needs deplete over time, how they interact (hunger affects happiness), how needs drive AI goal selection. Simplify from Mountaincore's ~10 needs to our 5. |
| **AI goal selection & planning** | `core/src/main/java/technology/rocketjump/mountaincore/entities/ai/goap/` — entire GOAP (Goal-Oriented Action Planning) directory. Key files: `actions/SelectJobAction.java`, `actions/IdleAction.java`. `core/assets/ai/goals.json` — goal definitions with preconditions and effects. | GOAP architecture pattern: goals have preconditions, actions have effects, planner finds action sequences. We replace the planner with learned brains but keep the goal/action structure. |
| **Settler behaviours** | `core/src/main/java/technology/rocketjump/mountaincore/entities/behaviour/creature/` — all settler behaviour classes. | How settlers transition between activities (working, eating, sleeping, idling). Adapt the state machine pattern for our agent action loop. |
| **Terrain & map generation** | `core/src/main/java/technology/rocketjump/mountaincore/mapping/factories/TiledMapFactory.java` — procedural map generation. `CreaturePopulator.java` — placing settlers on the map. | Terrain generation algorithms, how tiles are typed, how entities are placed on generated maps. |
| **Seasons & weather effects** | Search for `Season`, `Weather`, `DailyWeather` classes in `core/src/main/java/`. Mountaincore's weather is simpler than ours but the season→gameplay effect pipeline is useful. | How seasons affect crop growth, how weather events trigger gameplay effects, seasonal cycle timing. |
| **Building placement** | `core/assets/definitions/types/furnitureTypes.json`, `roomTypes.json` — data-driven building definitions. `core/src/main/java/technology/rocketjump/mountaincore/rooms/` — room/building system. | Data-driven approach to defining buildings, placement validation, how buildings provide shelter/functionality. |
| **Crafting & production chains** | `core/assets/definitions/types/itemTypes.json` — item definitions with ingredients. `core/src/main/java/technology/rocketjump/mountaincore/entities/behaviour/furniture/CraftingStationBehaviour.java` | How resources are consumed to produce items. Simplify heavily — we only need wood→shelter, seeds→crops→food, etc. |
| **Save/load system** | `core/src/main/java/technology/rocketjump/mountaincore/persistence/SavedGameInfo.java` and the `persistence/` package. | Serialisation patterns for complex game state, what needs to be saved, save file structure. |
| **Entity Component System** | `core/src/main/java/technology/rocketjump/mountaincore/entities/components/` — all component classes. `core/assets/definitions/entityAssets/` — entity asset definitions. | ECS architecture: entities are bags of components, systems operate on component groups. Consider this pattern for agents (HealthComponent, BrainComponent, NeedsComponent, etc.). |
| **Job system** | `core/src/main/java/technology/rocketjump/mountaincore/entities/ai/goap/actions/` — job-related actions. `core/assets/definitions/types/` — job type definitions. | How tasks are created, assigned, and executed. Adapt for our simpler action system. |

### 5.2 Stanford Generative Agents (Python) — Memory & Cognition
**Repo:** `github.com/joonspk-research/generative_agents` (Apache 2.0)
**Language:** Python. Architecture concepts transfer; LLM dependency does not.
**Key paper sections:** Section 4 (Architecture) of the UIST '23 paper — read this before the code.

| Nimbus Valley Feature | Stanford Source Files | What to Extract | How to Adapt |
|----------------------|---------------------|-----------------|-------------|
| **Memory stream** (v2A) | `reverie/backend_server/persona/memory_structures/associative_memory.py` — core memory storage. `agent_history_init_n25.csv` — example memory initialisation format (semicolon-separated memory records per agent). | Memory as a timestamped stream of observations, actions, and reflections. Importance scoring. Retrieval by recency, relevance, and importance. | Replace LLM-computed importance scores with rule-based scoring (e.g. survival events = high importance, routine actions = low). Replace embedding-based retrieval with feature-vector similarity. |
| **Reflection / higher-level learning** (v2A) | `reverie/backend_server/persona/cognitive_modules/reflect.py` — reflection generation. When accumulated importance exceeds threshold, agent generates higher-level insights from recent memories. | The concept of periodic reflection: agents don't just remember events, they synthesise patterns. "I've noticed that when pressure drops, it rains the next day." | Replace LLM reflection with statistical summarisation: agent's brain periodically computes correlations from its memory stream and stores them as "learned patterns." |
| **Planning & daily schedules** (v1B) | `reverie/backend_server/persona/cognitive_modules/plan.py` — daily plan generation. Agents create hour-by-hour plans based on their identity and goals. | Hierarchical planning: high-level plan → decomposed into steps → executed sequentially. Replanning when unexpected events occur. | Replace LLM planning with brain-driven action selection. Keep the concept of plans being disrupted by weather events (agent planned to farm but storm hits → replan to shelter). |
| **Observation & perception** (v1B) | `reverie/backend_server/persona/cognitive_modules/perceive.py` — what agents notice in their environment. Spatial awareness, attention filtering. | Attention mechanism: agents don't perceive everything, they notice things based on proximity and relevance. | Map to our tiered observation system: Tier 0 = immediate surroundings only, higher tiers = wider perception through tools. |
| **Agent-to-agent interaction** (v1D) | `reverie/backend_server/persona/cognitive_modules/converse.py` — conversation generation between agents. | When and why agents interact: proximity triggers, shared interests, information needs. Conversation affects memory and relationships. | Replace LLM conversation with structured information exchange: agents share weather observations, tool discoveries, resource locations. Communication quality affected by cooperation trait. |
| **World environment** (v1A) | `environment/frontend_server/` — Django-based game environment. `static_dirs/assets/the_ville/` — Smallville map and asset definitions. | How the game world is structured as a tree (town → buildings → rooms → objects). Agent movement and spatial interactions. | Adapt the hierarchical world structure for our grid: world → settlements → buildings → tiles. |
| **Sandbox game engine** (v1A) | `reverie/backend_server/reverie.py` — main simulation loop orchestration. | How the simulation tick works: perceive → retrieve memories → plan → act → update world. | Use this observe → decide → act → learn loop as our core agent tick, but with learned brains instead of LLM calls. |

### 5.3 OpenAI Multi-Agent Emergence (Python) — Emergent Behaviour & RL
**Repo:** `github.com/openai/multi-agent-emergence-environments` (MIT)
**Language:** Python, uses OpenAI's internal infrastructure. Reference for design, not code reuse.
**Key paper:** Baker et al. (2019) "Emergent Tool Use From Multi-Agent Autocurricula"

| Nimbus Valley Feature | What to Reference | Key Design Insight |
|----------------------|------------------|-------------------|
| **Reward design** (v1C) | Paper Section 3: reward structure for hide-and-seek. Team-based reward, no explicit incentives for tool interaction. | Keep rewards simple and survival-focused. Don't reward specific behaviours (using tools, building shelter) — reward outcomes (being alive, being fed, being warm). Let tool use emerge because it improves outcomes. |
| **Emergent tool use** (v1D, v3D) | Paper Section 4: progressive strategy emergence. Agents discovered 6 distinct strategies without being told they existed. | Our tech tree tools should be discoverable, not prescribed. Agents should learn that barometers are useful because they improve prediction accuracy, not because a reward signal says "use barometer = +1". |
| **Multi-agent dynamics** (v1D, v3) | Paper Section 5: autocurriculum — agents create learning challenges for each other through competition. | In our cooperative setting, the "autocurriculum" comes from weather: progressively harder weather events push agents to develop better prediction. Also, agents with different brain types create implicit curriculum — a Q-learner that discovers a pattern sets a benchmark for the NN to match. |
| **Entity-centric observation** (v1C) | Paper architecture: permutation-invariant observation using masked self-attention over objects. | Our agents should observe entities (other agents, buildings, weather tools) as a set, not a fixed vector. This handles variable numbers of nearby agents and tools gracefully. Consider this for v2+ observation enhancements. |
| **Unintended discovery** | The paper's most cited finding: agents discovered strategies (box surfing, ramp exploitation) that the researchers didn't design or expect. | This is the core promise of Nimbus Valley. Build the environment with rich enough interactions that agents can discover strategies we didn't anticipate. Log and flag when agents take unusual action sequences — these may be genuine discoveries. Implement an "anomaly detector" that identifies novel agent behaviours and surfaces them to the player. |

### 5.4 Mesa (Python) — ABM Architecture Patterns
**Repo:** `github.com/mesa/mesa` (Apache 2.0)
**Language:** Python. Use as architecture reference for simulation design.

| Nimbus Valley Feature | Mesa Reference | What to Extract |
|----------------------|---------------|-----------------|
| **Grid world** (v1A) | `mesa/spaces/grid.py` — grid implementations (SingleGrid, MultiGrid). | Spatial agent placement, neighbourhood queries, movement mechanics. |
| **Scheduler** (v1A) | `mesa/time.py` — various activation schedules (simultaneous, random, staged). | How to order agent actions each tick. Consider staged activation: all agents observe → all decide → all act → all learn. |
| **Data collection** (v1, v2) | `mesa/datacollection.py` — `DataCollector` class for recording model and agent-level data each step. | Pattern for collecting per-tick metrics without coupling to simulation logic. Direct inspiration for our EventBus + data export. |
| **Batch runner** (v4A) | `mesa/batchrunner.py` — run parameter sweeps across multiple simulation instances. | Architecture for headless batch experiments. Direct reference for Python research backend. |
| **Sugarscape example** (v1) | `mesa/examples/sugarscape/` — agents forage resources on a grid, trade, reproduce. | Closest existing Mesa model to our concept. Study how agent-resource interaction, vision range, metabolism, and movement are implemented. |

### 5.5 Emergent Discovery & Anomaly Detection

**This is the "finding stuff we didn't intend" capability. It's not a single source — it's a design pattern built from several references:**

**Implementation approach for v1 onwards:**

```typescript
interface EmergentBehaviourDetector {
  // Track action sequence frequencies across all agents
  recordActionSequence(agentId: AgentId, sequence: Action[]): void;

  // Flag when an agent takes a sequence no other agent has taken
  detectNovelSequence(agentId: AgentId, sequence: Action[]): NoveltyFlag | null;

  // Flag when an agent achieves an unusually good outcome from unusual actions
  detectSurprisingOutcome(agentId: AgentId, actions: Action[], outcome: number): SurpriseFlag | null;

  // Track when agents independently converge on the same novel strategy
  detectConvergence(agentIds: AgentId[]): ConvergenceEvent | null;

  // Surface discoveries to the player with explanations
  getDiscoveryLog(): Discovery[];
}
```

**What counts as a "discovery":**
- An agent takes an action sequence that no agent has taken before AND gets a top-10% outcome → flagged as potential discovery
- Two agents with different brain types independently converge on the same unusual strategy → flagged as robust discovery
- An agent's prediction accuracy suddenly jumps after a specific action (e.g. moved to a hilltop before checking weather) → flagged as environmental discovery
- An agent develops a daily routine that significantly outperforms the rule-based baseline → flagged as emergent strategy

**Player-facing "Discovery Log" UI:**
- Chronological list of flagged discoveries
- Each entry: what happened, which agent(s), what outcome, how unusual
- "Verified" tag if the discovery was reproduced by other agents
- Exportable as part of scenario analysis

**Source references for implementation:**
- OpenAI hide-and-seek paper, Section 4: strategy detection methodology
- Novelty search literature (Lehman & Stanley, 2011): rewarding behavioural novelty rather than just fitness
- Intrinsic motivation / curiosity-driven exploration (Pathak et al., 2017): agents that seek novel states

### 5.6 Feature-to-Source Quick Reference

**For Claude Code: when building a feature, check these sources FIRST before writing from scratch.**

| Feature | Check First | Then | Notes |
|---------|------------|------|-------|
| Agent needs & survival | Mountaincore `creature/` components | Mesa Sugarscape metabolism | Simplify Mountaincore's ~10 needs to our 5 |
| Grid world & terrain | Mesa `spaces/grid.py` | Mountaincore `TiledMapFactory` | Mesa for API patterns, Mountaincore for terrain generation |
| Agent movement & pathfinding | Mountaincore GOAP actions | Phaser built-in pathfinding | A* is standard, use Phaser's grid-based approach |
| Weather system | **Original — no direct source** | ERA5 documentation for variable definitions | Our weather system is novel. Use AR(1) process with seasonal forcing for procedural mode. |
| Brain interface & RL | TensorFlow.js examples for PPO | OpenAI baselines for reward shaping | Q-learning is trivial to implement from scratch. PPO follow TF.js actor-critic examples. |
| Memory stream | Stanford `associative_memory.py` | Stanford paper Section 4.1 | Strip LLM dependency, keep timestamped stream + importance scoring + retrieval |
| Reflection & pattern learning | Stanford `reflect.py` | — | Replace LLM with statistical correlation detection over memory entries |
| Agent communication | Stanford `converse.py` | — | Replace dialogue with structured data exchange (weather obs, tool locations) |
| Data collection & export | Mesa `DataCollector` | — | Adapt pattern for TypeScript EventBus |
| Save/load | Mountaincore `persistence/` package | — | JSON serialisation of full game state |
| Scenario batch runs | Mesa `batchrunner.py` | — | Direct reference for v4A Python backend |
| Emergent discovery detection | OpenAI hide-and-seek paper | Novelty search literature | Build anomaly detector from action sequence analysis |
| Tech tree / research | Mountaincore crafting system (simplified) | — | Adapt item→recipe→craft pattern for tool→research→unlock |
| Data assimilation (v3) | **Original — your domain expertise** | Kalman filter textbooks | Simplified Kalman update. You know this from your climate background. |
| Ensemble forecasting (v3) | **Original — your domain expertise** | WMO ensemble guidance docs | MOS-style weighting of multi-brain predictions |
| Climate change scenarios (v4) | ERA5 + CMIP6 documentation | Your MTMCC coursework | Non-stationary weather generation from projection data |

### Key Research Papers

- Park et al. (2023) "Generative Agents: Interactive Simulacra of Human Behavior" — agent architecture
- Baker et al. (2019) "Emergent Tool Use From Multi-Agent Autocurricula" (OpenAI hide-and-seek) — emergent behaviour through RL
- Epstein & Axtell (1996) "Growing Artificial Societies" (Sugarscape) — foundational agent-based modelling

---

## 6. Claude Code Instructions

### How to Use This Spec

This document is the north star for the project. When building each phase:

1. **Read the full spec first** — understand the overall architecture and how your current phase fits
2. **Build to the phase deliverables** — don't over-build or under-build
3. **Follow the architecture principles** — especially simulation ≠ rendering decoupling and the BrainInterface
4. **Test against the test criteria** — each phase has explicit "does this work?" checks
5. **Keep configuration-first** — every toggleable option should be in GameConfig, not hardcoded

### Phase 1A Starting Instructions

```
1. Initialise a TypeScript + Vite + Phaser 3 project
2. Create the 64×64 tilemap with procedurally generated terrain (grassland, forest, water, rock, fertile soil)
3. Implement the Weather system:
   - Per-tile weather state (temperature, precipitation, pressure, wind, humidity, cloud cover)
   - Spatial correlation (weather systems span multiple tiles and move across the grid)
   - Temporal autocorrelation (today's weather depends on yesterday's)
   - Seasonal cycle (configurable: fixed/variable/continuous)
   - Extreme event generation (storms, heatwaves, frost, drought)
   - z500-analogue signal that drives large-scale weather regime changes
4. Implement speed controls (pause, 1×, 5×, 20×, max)
5. Render weather visually on the tilemap (rain particles, colour temperature shifts, cloud shadows, wind indicators)
6. Add a weather panel showing current conditions and recent history
7. Ensure the simulation engine is fully decoupled from the renderer
```

### Code Quality Expectations

- TypeScript strict mode
- Interfaces for all major abstractions (BrainInterface, WeatherProvider, AgentAction, etc.)
- No any types without explicit justification
- Meaningful variable names — this codebase should be readable as a learning resource
- Comments explaining *why*, not *what* — the code should be self-documenting for the *what*
- Each phase should include basic unit tests for simulation logic (not rendering)

---

## 7. Open Questions

- [ ] Weather data source: Procedural vs ERA5 vs Hybrid — decision needed before Phase 1A implementation. Affects data pipeline, download size, and replayability.
- [ ] Sprite assets: Source open-source pixel art tileset or generate custom? Budget for asset creation if needed.
- [ ] Project name: Working title "Nimbus Valley" — final name TBD.
- [ ] Tick-to-time mapping: How many ticks per in-game day? Affects learning speed and playability. Needs playtesting.
- [ ] Q-table state discretisation: How many bins per observation dimension? Too few = agents can't learn fine-grained patterns. Too many = table too sparse. Needs experimentation.
- [ ] Web Worker architecture: Implement from the start or add when performance requires it? Starting with main-thread simulation is simpler but may need refactoring later.
