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

### 2026-04-24 — Procedural weather for v1, ERA5 deferred to v2C
**Decision:** Ship v1 with procedural weather only. ERA5 integration becomes a drop-in alternate `WeatherProvider` implementation in v2C.
**Alternatives:** (A) Ship ERA5 from day one — guaranteed realistic structure. (B) Hybrid with procedural default and ERA5 as unlockable mode.
**Reasoning:** The `WeatherProvider` interface lets us swap sources without touching consumers, so there is no architectural cost to deferring ERA5. Procedural lets us playtest v1 mechanics without a data pipeline, and the spec's Open Question 1 explicitly leaves this choice open.
**Affects:** src/simulation/WeatherProvider.ts contract is stable; Era5WeatherProvider slots in as a new implementation in v2C.
**Spec ref:** Section 2.3 (Data Source), Section 6 (Open Questions #1)

### 2026-04-24 — Weather split into three files instead of one `Weather.ts`
**Decision:** Split into `WeatherTypes.ts` (shared data shapes), `WeatherProvider.ts` (interface + helpers), `ProceduralWeatherProvider.ts` (implementation). Spec 3.3 listed a single file.
**Alternatives:** Keep one file; split only into interface and implementation.
**Reasoning:** Shared types are needed by EventBus (ExtremeEventKind) and later by brains. Putting them in their own file avoids a cycle and keeps the interface file import-light. Future providers (ERA5, custom) add their own files next to ProceduralWeatherProvider rather than inflating a monolith.
**Affects:** File layout; all `import from '@/simulation'` calls are unchanged because the barrel re-exports everything.
**Spec ref:** Section 3.3 (file structure)

### 2026-04-24 — AR(1) with z500 coupling for procedural weather
**Decision:** Regional climate is a vector of AR(1) processes (z500 anomaly, temperature anomaly, humidity, pressure anomaly), with seasonal means varying by season. z500 drives temperature push and pressure inversely. Per-tile fields are regional + advecting fBm anomaly.
**Alternatives:** Pure Markov chain on weather regimes; random weather draws per day; copying from a small real weather record.
**Reasoning:** AR(1) is the simplest process that matches key observables — day-to-day autocorrelation, seasonal means, and slow regime drift. Coupling temperature to z500 gives agents a genuine predictive signal at Tier 5 without faking it. Advecting the per-tile anomaly via integrated regional wind satisfies the "weather moves across the grid" test criterion visually.
**Affects:** ProceduralWeatherProvider thresholds, test calibration targets. Tuning the AR persistences and innovation stddevs is a knob for playtesting.
**Spec ref:** Section 2.3, Section 5.6 ("Weather — Original, no direct source")

### 2026-04-24 — Emergent extreme events, not scripted
**Decision:** Storms, heatwaves, frost, and drought are detected from the regional weather state against thresholds scaled by `config.weather.extremeEventRateScale`. No dice-roll "spawn a storm this tick" logic.
**Alternatives:** Scripted events (roll each day for each kind); mixed (threshold + occasional forced spawn).
**Reasoning:** Events that emerge from the same physics the agent senses are the things the agent can learn to predict. Adding scripted spawns would break the learning-from-signal promise. Rate scaling keeps the rarity playable even with a faithful AR(1) process.
**Affects:** 1A weather calibration and 1C reward design (prediction accuracy comes from reading the same signals humans would).
**Spec ref:** Section 2.3, Section 5.3 (OpenAI hide-and-seek reward philosophy)

### 2026-04-24 — Terrain v1 uses elevation + moisture only; rivers deferred
**Decision:** Phase 1A classifies tiles from two fBm fields (elevation and moisture) with fixed thresholds. No river-carving algorithm.
**Alternatives:** Implement descent-based river carves from high-moisture peaks to sea.
**Reasoning:** The lake-like water bodies that emerge naturally at sub-sea-level elevations are enough to demonstrate weather moving over water. Rivers add code and failure modes (stuck descent, island/endorheic edge cases) for limited 1A value. Can land in 1B without any architectural change because terrain is regenerated, not migrated.
**Affects:** Visual map variety; agent foraging in 1B will still have water access via lakes.
**Spec ref:** Section 2.1

### 2026-04-24 — DOM-based UI overlay, not Phaser UI
**Decision:** SpeedControls and WeatherPanel are plain DOM elements layered over the Phaser canvas via `position: absolute`.
**Alternatives:** Phaser-based UI with DOM text; full UI framework (React, Preact, Svelte).
**Reasoning:** DOM gives us accessibility (native focus, copy/paste, keyboard shortcuts handled by the browser), free font/colour theming via CSS, and zero asset pipeline. Phaser UI is strongest for in-world elements (HUD bars on agents), not system panels. A framework is premature — UI is light in 1A.
**Affects:** src/ui/* lives in DOM; Phaser scenes only touch the canvas and the HUD text.
**Spec ref:** Section 2.6/2.7 (player and display modes)

### 2026-04-24 — 12 ticks per in-game day as default
**Decision:** `DEFAULT_GAME_CONFIG.time.ticksPerDay = 12`; `daysPerSeason = 30`.
**Alternatives:** 10, 20, 24 ticks per day.
**Reasoning:** Middle of the spec's suggested 10–20 range. 12 divides cleanly by 2/3/4/6 — convenient for sub-daily cycles (dawn/midday/dusk/night in future phases) without fractional arithmetic. 30 days per season gives a 120-day year, a round figure for weekly review.
**Affects:** Weather extreme-event streak thresholds (heatwave = 3 days, drought = 10 days) are scaled by `ticksPerDay` at runtime so this number can be changed without retuning them.
**Spec ref:** Section 2.10, Section 6 (Open Questions #4)

### 2026-04-24 — Grid size is configurable; medium (128×128) is the new default
**Decision:** `GameConfig.world.size` replaced by `world.width` and `world.height`. `WORLD_SIZE_PRESETS` exports small (64×64), medium (128×128), large (256×256). Default moves from 64 to 128. `World` accepts non-square dims.
**Alternatives:** Keep 64×64 as per original spec; support only square presets.
**Reasoning:** 64×64 is cramped for multi-settlement scenarios (spec Section 2.1) and limits scenario editor scope (v2D). 128×128 still fits a 1024-px-wide render at 8 px/tile on most viewports. 256×256 proves the renderer can scale. Non-square dims are a cheap degree of freedom future scenario authors may want for landscape-shaped maps.
**Affects:** Spec deviation — original mandated 64×64. Terrain generator feature scale (1/16) is absolute, so larger worlds have more variety, not bigger features. `render.tilePixelSize` default moved from 12 to 8 so the medium preset fits the viewport.
**Spec ref:** Section 2.1 (World). Deviation logged in ARCHITECTURE.md.

### 2026-04-24 — Terrain baked once to RenderTexture; overlay draws viewport-culled batched passes
**Decision:** The renderer paints terrain into a single Graphics, snapshots it as a texture via `generateTexture`, and displays it as one `Image`. The per-frame weather overlay reads `camera.worldView`, iterates only visible tiles, and splits the work into four passes (warm tint, cool tint, cloud shadow, rain dots) — each pass uses one `fillStyle` so every pass batches to a single draw call. Wind arrow stride scales with world size. Camera supports drag-pan and wheel-zoom.
**Alternatives:** (A) Redraw every tile every frame (does not scale past ~64k tiles). (B) One `Rectangle` GameObject per tile (65k objects is too many). (C) Canvas-backed texture uploaded per frame (more complex, only wins at 256×256+).
**Reasoning:** `Graphics.fillStyle` changes break Phaser's internal batching, so the cheapest win is to group tiles by style. RenderTexture for immutable terrain is free: we pay the 65k-rect cost once at scene start rather than every frame. Viewport culling is the other must-have for 256×256 since it keeps per-frame work proportional to screen pixels, not world size.
**Affects:** A few visual regressions accepted: the warm/cool tints are now binary-threshold rather than smoothly modulated by distance from a baseline, and cloud shadows are threshold-based too. Can be smoothed later with a shader or a per-tile texture. Camera pan/zoom is essential UX at 128×128+.
**Spec ref:** Section 2.10 (speed controls context; "max speed skips rendering" is still honored via the engine's early-out).

### 2026-04-24 — Staged agent activation (Mesa style)
**Decision:** Per tick, all agents observe, record predictions, and compute their Observation before any one of them applies an action. Then in a second pass each agent decides, applies, side-effects, and ticks passively.
**Alternatives:** Random activation (one agent fully processes, then next — state mutates between observations); simultaneous (observe + decide + apply all at once, requires move-resolution logic).
**Reasoning:** Staged activation keeps observations mutually consistent. Agent A does not observe a world that already reflects B's action earlier in the same tick. This matches Mesa's StagedActivation pattern and keeps the brain comparison studies in 1C fair — ordering differences do not create artefacts in skill measurements.
**Affects:** SimulationEngine.tickOnce shape; brain learning may eventually want per-agent reward that accounts for collective outcomes.
**Spec ref:** Section 5.4 (Mesa scheduler reference)

### 2026-04-24 — Brain interface stable from 1B, learning brains in 1C
**Decision:** Ship `BrainInterface` in 1B with the full method set (observe/predict/decideAction/learn/getInspectionData/serialize), and only one implementation (RuleBasedBrain). 1C adds QLearning/PPO/NN/Evolutionary behind the same interface.
**Alternatives:** Define the interface lazily when the second brain arrives; design the interface to only support what RuleBasedBrain needs and widen it later.
**Reasoning:** Interface churn between 1B and 1C would force a second pass over Agent, SimulationEngine, and the inspector UI. Pinning the shape early — including the predict-every-tick contract from "Architecture Implications for v1" item 6 — means 1C becomes pure implementation work. The RuleBasedBrain exists partly as a contract check: if it could not be written against this interface, the interface was wrong.
**Affects:** `learn` is a no-op on rule-based. `BrainInspectionData.detail` is free-form per type.
**Spec ref:** Section 3.2.2, "Architecture Implications for v1"

### 2026-04-24 — Agents as learners, not GOAP planners
**Decision:** Phase 1B's rule brain is a priority list (first match wins), not a goal planner. 1C's learning brains will still not plan — they select actions from `availableActions`.
**Alternatives:** Port Mountaincore's GOAP (goal/precondition/effect planner) for 1B, put learned brains on top in 1C.
**Reasoning:** The project's learning promise is that good behaviour emerges from learning over outcomes, not from hand-engineered plans. A planner muddies that story: every plan the designer hand-crafts is one the learner is not forced to discover. Mountaincore's GOAP is referenced as a mental model (goals → actions → effects), not copied as code.
**Affects:** Agent action space is flat; availableActions gates per-tile legality. Future tech tree unlocks expand the action set rather than adding plans.
**Spec ref:** Sections 2.2, 5.1, 5.3 (OpenAI reward-shape philosophy)

### 2026-04-25 — Multi-source research-point system (v3.x/1)
**Decision:** Replace the single-source research-tick accumulator (`research.contribute(ticks)` called only by the `research` action and a small indoor-shelter trickle) with eight named RP sources: active research (1.0 RP/tick), instrument reading (0.5 RP/tick with 30-tick per-(agent×instrument) cooldown), indoor thinking (0.1 RP/tick, 0.2 in winter), exploration tile-firsts (5 RP per first community visit), observation sharing (3 RP/share), surviving an extreme event (10 RP/agent on event end), accurate predictions (2 RP, gate: T-MAE<1.5 OR precip-MAE<0.10), and painful failures (5 RP, gate: T-MAE>5 AND warmth/health dropped >0.08 in the verifying tick). All NODE_COST_TICKS multiplied by 10× (T1 = 5000 RP). New `community.firstVisitedTiles: Set<string>`, `agent.lastInstrumentReadAt: Map<instrumentId, lastTick>`, `researchLog.lifetimeResearchPoints`. CommunitySnapshot now carries the research log (it never did before — major bug fix).
**Alternatives:** (A) Globally raise the single-source rate (e.g. 5× the active-research contribution) — would unlock things faster but doesn't reward the player's broader engagement with the village. (B) Tie research to wall-clock days only — turns the tree into a timer, not a system. (C) Keep "ticks" as the canonical unit and add multipliers per source — confuses the metric.
**Reasoning:** Two playtests showed zero tech unlocks across 3-5 in-game years because research only flowed when an agent stood at the bench. Most ticks didn't contribute anything. The multi-source system makes the village's *whole life* — exploration, conversation, weathering storms, getting it wrong — feed into the tree. Each source's rate was tuned so a 7-agent rule-based community hits T1 at ~120 in-game days (test asserts < 150). The cooldown on instrument reading is essential — without it a single thermometer becomes a free RP fountain. The painful-failure source (5 RP > 2 RP for accuracy) deliberately echoes how human meteorology has actually progressed: bad forecasts followed by suffering produced more learning than steady accuracy.
**Affects:** `simulation/TechTree.ts` (10× cost lift, lifetimeResearchPoints, progressFraction, currentGoalCost), `simulation/Community.ts` (firstVisitedTiles, research in snapshot), `simulation/Agent.ts` (lastInstrumentReadAt cooldown map), `simulation/SimulationEngine.ts` (eight contribution paths in tickOnce + the agent_prediction_scored handler), `ui/ResearchPanel.ts` (new dashboard panel), `ui/Dashboard.ts` (mounts it), `scenes/IndoorHubScene.ts` (Study area shows lifetime RP). 4 new tests including a target-pace assertion.
**Spec ref:** `docs/TECH_TREE.md` § "Research point system".

### 2026-04-25 — Memory bias on the rule-based shelter threshold (v2A/6)
**Decision:** RuleBasedBrain reads `obs.retrievedMemories` and counts entries that match the canonical cold-lesson reflection note (`"bitter cold"` substring). Each match nudges the seasonal shelter threshold up by 0.05 (capped at +0.20). The bias also cancels the curious-agent mild-winter wandering exemption when present. The cold-lesson reflection is written by `Reflection.ts` whenever a cold near-miss outcome is detected — meaning the loop is closed: agent suffers cold → reflection cycle catches the near-miss → memory survives compression at importance 0.8 → next winter the brain retrieves it → shelter threshold rises → agent retreats sooner. Year-over-year survival improvement falls out of the existing memory + reflection plumbing.
**Alternatives:** (A) Wire memory consumption into a learning brain (Q-learning / NN) instead of the rule-based — the bias would emerge through reward shaping. Real, but invisible to the player and harder to verify. (B) Store a numeric "cold trauma" counter on Agent rather than going through MemoryStream — couples shelter behaviour to a side-channel and bypasses the rest of the v2A architecture. (C) Bias more rules (food caching, autumn build, water gathering) at the same time — broader but each rule becomes harder to reason about.
**Reasoning:** The point of v2A/6 is to close the loop — reflection is a write into memory, retrieval is the read out, and the rule-based brain finally consumes the read. Targeting only the shelter threshold makes the change easy to test (one observation knob → one action decision) and produces a behaviour the player can see (an experienced agent shelters earlier than a fresh one in identical weather). The 0.05-per-lesson dose was tuned so a single reflection produces a small but real shift; a stack of four (the cap) produces a strong pull. Cap exists so a long-lived agent doesn't become permanently shelter-anxious.
**Affects:** `src/brains/RuleBasedBrain.ts` (Rule 2 threshold + Rule 2b curious flag + new `countColdLessons` helper). 5 new tests in `tests/MemoryEnhancedSurvival.test.ts`. No engine API change.
**Spec ref:** Section 2A (memory-driven behaviour), Section 5.3 (survival reward feedback loop).

### 2026-04-25 — Brain inheritance reuses the existing save/load round-trip (v3C)
**Decision:** When the engine spawns a respawn into a community with `brains.inheritance = 'full'`, the new brain is constructed via `deserializeBrain(donor.brain.serialize(), rng)` — the same path used by snapshot/restore. The donor is the highest composite-skill living agent in the community (falls back to highest-health if no skill samples have accumulated). The new agent gets a fresh apprenticeship window so a learning brain re-stabilises before going solo. Knowledge inheritance is separate: dying agents push their top-5 highest-importance memories into `Community.knowledgeBase` (capped at 50, reflections protected from eviction), and respawns receive a copy as starter memory entries.
**Alternatives:** (A) Build a separate `inheritFrom(brain, rng, perturbation)` API on each brain type — duplicates serialize/deserialize logic and forces five new methods. (B) Keep brain weights but reset the optimizer state — works for NN/PPO but is meaningless for Q-tables and rule-based brains. (C) Implement a partial-inheritance mode that perturbs floats with Gaussian noise — adds brain-specific perturbation logic without a corresponding gameplay payoff in v1.
**Reasoning:** The save/load path already round-trips every brain type's full state. Reusing it for inheritance is one line of code per spawn. Knowledge transfer via `Community.knowledgeBase` is orthogonal — it works regardless of brain type and lets even rule-based communities pass down "wisdom" (high-importance memories that survive a death). The food gate on respawn (`requiresFood`) and per-community cap keep the feature from spiralling into infinite growth in scenarios that enable it.
**Affects:** `config/GameConfig.ts` (new `population.respawn` + `brains.inheritance`), `config/defaults.ts` (respawn off; inheritance 'full' no-op until respawn enabled), `simulation/Community.ts` (knowledgeBase + generationsPassed + addToKnowledge + snapshot fields), `simulation/Agent.ts` (generation + inheritedFrom + snapshot fields), `simulation/SimulationEngine.ts` (agent_died handler harvests knowledge + queues respawns; tickOnce drains pending respawns; spawnReplacementAgent helper), `ui/AgentInspector.ts` (Gen N subtitle), `ui/Chronicle.ts` (birth detector with ancestor variant). 7 new tests.
**Spec ref:** Section 3C (knowledge inheritance), Section 5.3 (community memory).

### 2026-04-25 — Roles are emergent from action distributions, not assigned (v3D)
**Decision:** Each agent owns a `RoleTracker` (rolling 200-tick action window). `currentRole()` maps the dominant action-tag share to one of seven labels: Farmer, Builder, Explorer, Scholar, Weather Watcher, Communicator, Generalist. A role is awarded only once the tracker has at least 40 samples AND the leading category clears a 30% dominance share against the full window mass. The engine refreshes labels every 50 ticks and emits `agent_role_assigned` on transitions. Chronicle surfaces first crystallisations.
**Alternatives:** (A) Assign a role at spawn from the agent's `archetype` — flips the design; archetype is a trait set, not a profession. (B) Force-bind a role from `traits.curiosity > 0.7 → Explorer` — same problem; traits influence *behaviour*, the role is the *outcome*. (C) Use the brain type as a proxy — but a Q-learning brain can be a Farmer or a Scholar depending on what its policy converges on.
**Reasoning:** Roles in this project should be a *consequence* of behaviour, not an input — that's the whole point of "emergent" specialisation. The rolling-window approach lets a role drift naturally as the agent's habits change (winter-shelterer becomes spring-farmer becomes summer-scholar). Tagging via `Action.kind` keeps the classifier deterministic and trivially testable. The 30% floor was chosen empirically — at 25% multiple roles competed in mid-game, at 40% almost everyone stayed Generalist. Splitting `gather` by `resource` was the only cross-action subtlety needed; `move` gets a half-weight Explorer tag because every brain moves a lot.
**Affects:** `simulation/Roles.ts` (new), `Agent.ts` (RoleTracker field + role recording in applyAction + currentRole cache), `EventBus.ts` (`AgentRoleAssignedEvent`), `SimulationEngine.tickOnce` (50-tick refresh), `ui/RosterSidebar.ts` (role pip), `ui/AgentInspector.ts` (role block + share bar), `ui/RolesPanel.ts` (new — Dashboard pie chart panel), `ui/Chronicle.ts` (first-crystallisation detector). 8 new tests.
**Spec ref:** Section 3D (emergent role specialisation), Section 5.4 (emergence philosophy).

### 2026-04-25 — Reflection cycle is rule-based, not LLM-based (v2A)
**Decision:** Periodic reflection runs as `reflectAgent(agent, tick, events)` in `simulation/Reflection.ts`. Three statistical detectors (pressure-drop → rain co-occurrence, cold near-miss, prediction-skill trend) read the agent's recent MemoryStream window (80 entries) and append `'reflection'` MemoryEntry items at importance 0.6 / 0.8. High-importance reflections fire a new typed `agent_reflected` event on the EventBus. SimulationEngine triggers the cycle every `REFLECTION_INTERVAL_TICKS = 120` ticks (~10 in-game days) staggered per agent: `(t + agent.id) % 120 === 0` so the cohort doesn't reflect simultaneously. A new Chronicle subscriber maps the canonical detector notes to flavoured journal lines.
**Alternatives:** (A) Stanford's original LLM-based reflection — requires an external API call per cycle, breaks the no-network promise. (B) A learned salience model trained on memory traces — adds a whole training pipeline before the simulation can produce reflections. (C) Fold reflection into the importance scoring on `append` — couples two concepts; importance is per-entry, reflection is cross-entry pattern detection.
**Reasoning:** Spec Section 2A points at `reflect.py` from `joonspk-research/generative_agents` as the conceptual reference, but our project is offline-first and explicitly avoids LLM dependencies. Statistical detectors over a structured `MemoryEntry` log are cheap, deterministic, and produce the same observable outcomes (an agent "noticing a pattern", a Chronicle line, a high-importance memory that survives compression). Adding `agent_reflected` as a first-class event type — rather than overloading `agent_action` with a `reflected:` prefix — keeps the EventBus discriminated union clean and gives Chronicle a real handle to subscribe through.
**Affects:** `simulation/Reflection.ts` (new), `EventBus.ts` (`AgentReflectedEvent` + union member), `SimulationEngine.tickOnce` (per-agent staggered call), `ui/Chronicle.ts` (new detector with four flavoured note-mapped lines). New `tests/Reflection.test.ts` (7 tests).
**Spec ref:** Section 2A (reflection), Section 5.2 (Stanford `reflect.py` reference).

### 2026-04-25 — MemoryStream replaces ring buffer (v2A)
**Decision:** Upgrade the Phase-1B `MemoryStore` from a bounded ring buffer to a full Stanford-Generative-Agents-style memory stream. Each entry now carries a rule-based importance score, an optional `weatherSnapshot`, and an optional `outcome`. New `retrieve(currentTick, snapshot, k)` ranks entries by recency × 0.35 + importance × 0.40 + relevance × 0.25 and returns the top-K. New `compress(tick)` folds runs of old low-importance entries into single 'summary' memories. Capacity raised from 120 to 500. The engine attaches the top-5 retrieved memories to every Observation so brains can read context-relevant past experiences.
**Alternatives:** (A) Keep the ring buffer and bolt importance on as a metadata side-table — fragments the data model. (B) Use embedding-based retrieval — would require an LLM or vector store, neither of which we want.
**Reasoning:** The Phase-1B stub said "v2A replaces the implementation in-place, keeping the same public API." That promise held: existing callers (`memory.append`, `memory.recent`, `memory.toSnapshot`) still work; new callers (`retrieve`, `compress`) layer on top. Rule-based importance avoids LLM dependency while capturing the salient moments the spec calls out. Snapshot compatibility: legacy entries without `importance` are scored on restore.
**Affects:** Every brain has access to retrieved memories via `Observation.retrievedMemories` (later commits will let rule-based / Q-learning / PPO actually consume them). AgentInspector gains a filterable Memory tab. Snapshot serialised entries are larger but JSON-safe. No engine API change.
**Spec ref:** Section 2A (memory), Section 5.2 (Stanford reference).

### 2026-04-24 — Memory as a bounded ring buffer in 1B
**Decision:** `MemoryStore` is a capped array of `MemoryEntry`. v2A replaces the implementation with the Stanford-inspired importance-scored retrieval store, keeping the same public API (`append`, `recent`, snapshot/restore).
**Alternatives:** Ship importance scoring and similarity retrieval in 1B; skip memory entirely until 2A.
**Reasoning:** "Architecture Implications for v1" item 1 requires the property to exist even if trivial. A ring buffer is the cheapest shape that makes Agent carry a memory slot from day one — replacing it is a one-file change. Skipping it would force Agent mutations in 2A.
**Affects:** Agent has a `memory` property used by the inspector; v2A will add reflection/importance.
**Spec ref:** Section 2A, "Architecture Implications for v1" item 1

### 2026-04-24 — Buildings as a separate layer over immutable terrain
**Decision:** `BuildingLayer` tracks placed structures indexed by tile. Terrain grid stays immutable. Placement rules live in the layer (farm → fertile_soil only; well → must be adjacent to water).
**Alternatives:** Mutate terrain when a building is placed; model buildings as per-tile metadata on the World grid.
**Reasoning:** Immutable terrain simplifies save/load (terrain state is implicit in the seed), determinism (no path-dependent mutations), and the renderer (terrain texture can be baked once per scene). Buildings change frequently; splitting them into their own layer keeps the hot write path narrow.
**Affects:** `shelterAt(x, y)` is the lookup agents use. Rendering draws buildings on top of the baked terrain texture each frame.
**Spec ref:** Section 2.4

### 2026-04-24 — Every agent predicts every tick; PredictionTracker scores on the next tick
**Decision:** Each agent calls `brain.predict(t+1)` every tick. The engine forwards predictions to `PredictionTracker.record`. On the next tick the tracker resolves any predictions with `forTick == t` against the regional truth and emits `agent_prediction_scored`.
**Alternatives:** Predict on demand (e.g. only when the player opens the inspector); skip prediction in 1B and add in v3 when verification metrics are needed.
**Reasoning:** "Architecture Implications for v1" item 6 is explicit: this data feeds v3's verification system. Building the plumbing now means the ensemble-and-reliability dashboards in 1D/v3 just subscribe to the existing event stream.
**Affects:** Small per-tick cost (one predict call per agent). PredictionTracker's skill history is a bounded ring of 60 samples per agent — enough for the inspector; v3 keeps full history.
**Spec ref:** "Architecture Implications for v1" item 6; Section 3B

### 2026-04-24 — Default population set to 12; rule-based brain default
**Decision:** `DEFAULT_GAME_CONFIG.population.startingPopulation = 12` (spec "Small" preset lower bound); default brain type = rule_based.
**Alternatives:** 0 (keep the world empty by default, force menu selection to opt in); 5 (smaller community, faster loops for tests).
**Reasoning:** 12 agents is enough to see archetype diversity (one of each archetype appears twice cycling through), enough to absorb some deaths without hitting zero, and small enough that per-tick work at 128×128 stays smooth. Rule-based remains the default until the player explicitly picks a learning brain — keeps the baseline visible from tick 0.
**Affects:** The `loadFullState` path rejects agent round-trip until the BrainFactory lands in 1C; the 1B engine test uses a zero-pop config to isolate non-agent round-trip.
**Spec ref:** Section 2.2

### 2026-04-24 — Click-to-select via SelectionStore observable, not EventBus
**Decision:** A tiny `SelectionStore` (subscribe + select) is constructed in main.ts and handed to both GameScene (writes) and AgentInspector (reads). It is NOT an EventBus event.
**Alternatives:** Add an `agent_selected` event to the simulation EventBus. Put selection in Phaser's registry without an observer. Use a global signal.
**Reasoning:** Selection is a UI-only concern — saving a game should not restore "which agent was selected", and the simulation must not branch on it. Keeping it outside the simulation EventBus keeps that bus a clean feed of simulation events (spec 3.2.4). A dedicated store observable is the smallest fix.
**Affects:** main.ts wiring; no simulation-layer coupling to the UI.
**Spec ref:** Sections 2.6, 2.7

### 2026-04-24 — Agent drain rates tuned so the rule-based baseline survives mild seasons
**Decision:** Base need drain lowered from 0.006/tick to 0.0035/tick; starting inventory raised from 1 to 3 per consumable resource.
**Alternatives:** Make the rule brain smarter (goal-seek toward water/food when low); add a BrainFactory hook so agents can start with different stockpiles per brain type.
**Reasoning:** The rule-based brain only *opportunistically* gathers when a gather action is on the current tile — it does not plan paths to resources. Without tuning, the agents starve or dehydrate before the foraging cycle catches up. Lower drain and a larger starting buffer let the baseline survive long enough to be a meaningful benchmark for 1C's learning brains. Learning brains are free to pick different stockpiles later.
**Affects:** Agent.ts constants. The 1B integration test verifies that harsh winter kills at least as many agents as mild spring, which is the real spec criterion.
**Spec ref:** Section 2.4

### 2026-04-24 — Gameplay tuning: resource hints in Observation, starter buildings
**Decision:** Add `Observation.nearby` carrying direction hints to the nearest visible food / water / shelter / wood / fertile_soil tile within a Tier-0 10-tile radius. Seed every new community with two houses, a storage, and a well. Soften cold-weather warmth drain. Lower base need drain from 0.006 to 0.0035 and raise starting inventory to 3.
**Alternatives:** Ship a full pathfinding planner for the rule-based brain; leave agents exposed on spawn and rely on a brain that can build houses.
**Reasoning:** The rule-based brain is meant to be dumb but functional. Without visible resource direction it cannot recover once its first crisis arrives. With resource hints it can step toward food/water on its own; with a couple of starter buildings it has shelter to seek. These three changes together get the 1B+ baseline from "dies in 10 days" to "survives 30+ days in mild spring", which is the floor the 1C learning brains need to beat.
**Affects:** Observation grows by one nested object — all brain consumers already accept extra fields. Engine constructs a small BuildingLayer at startup per community. 1C reward design can stay survival-focused without fighting a brain that cannot survive.
**Spec ref:** Sections 2.2, 2.4

### 2026-04-24 — game_over event and engine pause on extinction
**Decision:** Extinction triggers a one-shot `game_over` event carrying reason, totalDeaths, deathsByCause, and the in-game date. The engine sets `gameOver = true` and pauses itself so the UI can show a restart overlay without racing the tick loop.
**Alternatives:** Keep ticking forever on an empty world; expose a `paused_by_runtime` flag on the engine; require the UI to poll `livingAgents().length`.
**Reasoning:** The event matches the existing discriminated union shape and lets UI, exporter, and future teacher dashboards subscribe uniformly. Pausing inside the engine keeps the timing guarantee that `game_over` fires exactly once.
**Affects:** UI adds a restart overlay; the 1B engine test suite has a zero-pop path that avoids this entirely.
**Spec ref:** Section 2.11 (event log)

### 2026-04-24 — Hand-rolled MLP instead of TensorFlow.js for PPO and NN
**Decision:** Implement `Mlp` as ~200 lines of TypeScript (xavier init, tanh hidden, linear output, SGD with MSE or arbitrary output-gradient backward). Use it directly for PPOBrain and NeuralNetBrain. Do not bundle `@tensorflow/tfjs`.
**Alternatives:** Bundle TF.js (spec 3.1 explicitly mentions it) — about 1 MB gzipped and ~5 MB minified. Lazy-load TF.js via dynamic import so only runs using PPO/NN pay the cost.
**Reasoning:** The architecture spec calls for is an MLP at (input, 64, 64, output) — modest. The forward and backward pass are straightforward matrix ops and one page of code. Bundling TF.js adds a very large dep for features we implement anyway. The hand-rolled version round-trips through plain number arrays so save/load is trivial, and its `backwardFromOutputGrad` hook is the natural primitive PPO's clipped surrogate needs. If we ever need GPU training or a serious autodiff graph (v3+ ensembles, v4A Python port), swapping in TF.js behind the Mlp class is a contained change.
**Affects:** Deviation from spec 3.1 logged in ARCHITECTURE.md. Mlp stays in src/brains/nn/ so it can be replaced as one module.
**Spec ref:** Section 3.1 (stack)

### 2026-04-24 — Canonical action list + available-gated selection
**Decision:** `CANONICAL_ACTIONS` is a stable 17-entry ordered list. Q-learning, PPO, and Evolutionary all score actions by canonical index, then mask/fallback against the `available` list handed in at decision time. Changing the list invalidates Q-tables and PPO policies — treat as a savefile-breaking change.
**Alternatives:** Make brains learn "which actions are legal" from experience; vary the action space per brain.
**Reasoning:** A fixed action dimension is a hard requirement for MLP policy outputs and tabular Q. Policies in real RL do not "learn" action legality, they operate on a fixed action space and the environment filters. The engine's `availableActions` is that filter; the canonical list is the fixed space.
**Affects:** When 1D adds `build` actions, they become new canonical entries appended to the list; old Q-tables stay valid for the original indices. Brains that try to pick an unavailable canonical action fall through to `pickBestAvailable`.
**Spec ref:** Section 2.2

### 2026-04-24 — Community-level evolutionary population, per-agent genome
**Decision:** Each `EvolutionaryBrain` holds its own genome and uses it for action sampling. An `EvolutionaryPopulation` manager per community runs a generation step every N ticks (default 240 = ~2 in-game days): ranks agents by accumulated fitness, keeps the top half, replaces the bottom half's genomes (via in-place `replaceGenome`) with Gaussian-mutated copies of a tournament-selected parent from the top.
**Alternatives:** Keep a micro-population inside each brain (weird and mostly useless); make evolution a separate `Agent` subclass; run evolution across whole game sessions only.
**Reasoning:** The spec calls evolutionary brains "a population of weight vectors". In this architecture the natural population is the community of same-brain-type agents. Keeping genomes per-agent means the Agent/Brain ownership pattern stays consistent, and replacing the weight slab in place means the Agent's `brain` reference never changes — the rest of the engine doesn't need to know a generation step happened.
**Affects:** `EvolutionaryPopulation` is constructed when a community's default brain type is evolutionary. `brain_generation` event fires on every generation step for the UI.
**Spec ref:** Section 2.2

### 2026-04-24 — Reward shaping is survival-outcome focused (not behaviour)
**Decision:** `computeReward` credits weighted need deltas, a small per-tick alive bonus, a small 1 − Brier prediction-accuracy bonus, and a −1 death penalty. No direct reward for "used a tool", "built a house", or "sheltered".
**Alternatives:** Shape rewards for specific behaviours to speed up learning.
**Reasoning:** Spec 5.3 (OpenAI hide-and-seek) explicitly warns against behaviour-shaped rewards: they short-circuit emergent discovery, which is the whole point of the project. By rewarding outcomes only, tool use must emerge because it improves outcomes — which is also how we detect novel strategies in later phases.
**Affects:** Learning may be slow at first; the 1C tests use toy-world setups to validate learning mechanics rather than timing dependent convergence on the full sim.
**Spec ref:** Section 5.3

### 2026-04-24 — UX pass: start → game → end flow; persistent HUD; roster sidebar
**Decision:** Front the simulation with a start-screen config panel (world size, population, brain type, season length, starting season, seed), a persistent HUD bar, a left-side roster with Agents/Buildings tabs, a toggleable analytics panel and brain-comparison dashboard, and a proper game-over summary with restart-with-same-config, change-setup, and dismiss buttons. main.ts owns a "session" closure that tears down the Phaser game and every DOM panel on restart so nothing leaks.
**Alternatives:** Keep the one-shot boot and rely on page reload for restart (loses camera, confuses test workflows); put configuration behind a hamburger menu (hides it — players actually want a deliberate setup ritual); build the UI as a React app (overkill for these panels).
**Reasoning:** The simulation is now complex enough that players need framing — a start screen teaches them the dials exist; a persistent HUD keeps essential state visible; a roster gives them manager-view of agents they cannot see on the canvas. The session-teardown pattern keeps main.ts readable and means Change Setup actually resets the whole runtime.
**Affects:** main.ts, src/ui/* (five new panels: StartScreen, Hud, RosterSidebar, Analytics, Toolbar), GameScene gains focusOnTile hook. Two styled CSS blocks.
**Spec ref:** Sections 2.6, 2.7 (player + display modes), 2.11 (event log)

### 2026-04-24 — Seasonal awareness in RuleBasedBrain (autumn shelter prep, winter drift-home)
**Decision:** Rule-based brain grows two season-specific rules. In autumn or when summer-warmth dips, if no house is within SHELTER_GAP_TILES, either build a new one with stockpiled wood or head for the nearest forest. In winter, always seek shelter (regardless of warmth) when outdoors. The seek-shelter warmth threshold also becomes season-aware: 0.75 in winter, 0.6 in autumn, 0.4 otherwise.
**Alternatives:** Keep a single warmth threshold and rely on building-from-inventory to emerge; pre-seed every community with enough houses to avoid building at all.
**Reasoning:** In playtests all 12 agents died in their second winter — far from shelter when weather turned. Seasonal awareness lets the baseline actually weather winters. The 2-year survival test (seed 2024, 10 agents) now passes, giving the 1C+ baseline a measurable floor for 1D's learning brains to beat.
**Affects:** src/brains/RuleBasedBrain.ts, availableActions gains build:house, SimulationEngine applies the build side-effect with wood cost.
**Spec ref:** Sections 2.2, 2.4, 2.10

### 2026-04-24 — Building visuals extend past logical footprint
**Decision:** Buildings remain 1 logical tile. The renderer draws them at 2×tile size with kind-specific iconography (house = wall + pitched roof + door, farm = tilled rows, storage = crossed planks, well = grey rim + blue disc).
**Alternatives:** Change BuildingLayer to support multi-tile footprints (touches placement, path-finding, and save format); render a single-pixel rectangle per building (unreadable).
**Reasoning:** The visual distinction the player needs does not require expanding the data model. Extending the icon past the tile keeps placement logic simple, keeps the renderer cheap, and lets future pixel-art sprites swap in without touching the simulation.
**Affects:** src/scenes/GameScene.ts draws building icons; src/scenes/palette.ts retains kind colours as reference.
**Spec ref:** Section 2.4

### 2026-04-24 — Agents render as archetype polygons
**Decision:** Each agent is drawn as a shape keyed on archetype — cautious = shield, explorer = diamond, social = hexagon, industrious = square, analytical = triangle. Base radius bumped to `max(tile*0.65, 4)` with a screen-space floor so they remain readable at low zoom.
**Alternatives:** Circles with archetype-coloured borders (the 1B approach — too homogeneous); emoji / icon sprites (pulls in assets and breaks without the font).
**Reasoning:** Players' first UX complaint was that agents were indistinguishable coloured dots. Distinct silhouettes let the eye track individuals during play without a legend.
**Affects:** src/scenes/GameScene.ts drawAgents + drawArchetypeShape helper.
**Spec ref:** Section 2.2

### 2026-04-24 — Full UX redesign: dock shell, observatory aesthetic
**Decision:** Rewrite the UI as a CSS-Grid dock layout (HUD top, roster rail left, map centre, dashboard rail right, status bar bottom) with collapsible rails; commit to a "19th-century observatory at night" aesthetic (Cormorant Garamond italic display, Manrope body, IBM Plex Mono data; deep ink backgrounds + brass accents + cool frost counter-accent; hairline borders, square corners, subtle grain overlay, slow drifting atmosphere on the start screen, weather screen-effects on the map). A ResizeObserver on the map cell bridges panel resize → Phaser canvas resize, so the canvas always fills remaining space.
**Alternatives:** Keep absolute-positioned overlays (they covered the map); use a component framework like React (overkill for these panels).
**Reasoning:** The overlay layout was the #1 playability complaint — panels blocked the canvas. A proper dock fixes that structurally. Committing to a cohesive design system (Cormorant / Manrope / IBM Plex Mono + brass/ink palette) avoids generic "AI slop" aesthetics and gives the project a distinctive feel suitable for an educational/research artifact.
**Affects:** index.html loads Google Fonts; styles.ts is the full design system; every UI panel was rewritten or retargeted to the dock layout. GameScene lost its Phaser HUD text (the DOM HUD owns that now) and tuned agent/building sizes down to avoid overlap.
**Spec ref:** Sections 2.6, 2.7 (player + display modes), 2.11 (event log)

### 2026-04-24 — Brain-type mix config + engine.forceEnd()
**Decision:** `GameConfig.brains.mix` accepts an optional per-kind agent allocation. The engine builds a shuffled, deterministic queue from the mix on spawn and falls back to `defaultBrainType` for any remainder. The StartScreen exposes this as five sliders. Engine gains `forceEnd(reason)` for the "End & Summarise" button.
**Alternatives:** Keep the single-brain model and add mixing in 1D (deferred the research angle); trigger game_over externally by calling a private method.
**Reasoning:** The original UX feedback called for brain diversity visible from tick 0, not a single homogeneous village. A mix-based config makes that immediate and shows why the brain-comparison dashboard matters. `forceEnd` is the right primitive — it goes through the same game_over path as extinction so the summary screen works uniformly.
**Affects:** SimulationEngine.spawnInitialCommunity; EventBus GameOverEvent union widens to include 'player_ended'; tests still pass (agent round-trip covers both).
**Spec ref:** Section 2.2 (brain types), Section 2.11 (endgame / export)

### 2026-04-24 — Weather screen effects + narrative banners
**Decision:** A DOM overlay layer above the Phaser canvas reacts to `extreme_weather` events — amber wash for heatwaves, cool vignette for frost, animated diagonal rain streaks with a darker vignette for storms, desaturated/yellowed tone for droughts — plus a transient Cormorant-italic banner announcing the event ("A storm breaks across the valley.").
**Alternatives:** Render all effects inside Phaser (works but means rewriting the atmospheric styling every commit); skip visual indication (the spec calls for "visible" extremes).
**Reasoning:** The visual impact of extreme weather is what ties the player to the prediction task. DOM overlays give us fast CSS tricks (animated rain, blend modes) that are cheap and trivially theme-able. Banners provide the narrative beat the spec's "story mode" (v2B) will eventually live in.
**Affects:** WeatherEffects mounts in shell.mapHost; styles.ts ships the effect class rules and animations.
**Spec ref:** Sections 2.3 (extreme events), 2.11 (narrative / event log)

### 2026-04-24 — Phase 1D — tech tree, communication, multi-settlement, endgame
**Decision:** Introduce `ResearchLog` per Community with linear tier costs; wire the existing `research` action to contribute one research-tick per agent-tick spent on a research-building tile; tier unlocks widen the agent's `Observation.unlockedTiers`, z500 anomaly becomes visible at Tier 5, and a shared-observation pool populates Observation.extensions at Tier 4. `GameConfig.settlements` is optional; when present the engine spawns one Community per settlement with its own centre and brainMix. Victory = every community at Tier 6 + population mean Brier ≤ 0.1.
**Alternatives:** Research as a free-standing 'research points per tick' global counter (loses per-community signal); tech-tree mutates simulation state (breaks the immutable-terrain principle).
**Reasoning:** The spec calls for per-community tech trees and a HiveMind convergence view. Keeping ResearchLog on each Community object makes both natural; the engine simply iterates communities and lets each progress independently. Observations remain a plain record — we extend them via the reserved `extensions` bag and `unlockedTiers`, so learning brains can start reading the new signals without an interface churn.
**Affects:** simulation/TechTree.ts, Community now carries a ResearchLog and a sharedObservations pool, BuildingLayer gains 'research' kind, EventBus gets tech_unlocked + observation_shared + victory reason.
**Spec ref:** Sections 2.5 (tech tree), 2.8 (hive mind), 2.9 (endgame), "Architecture Implications for v1" items 5 and 7.

### 2026-04-24 — Pixel-art world via procedural CanvasTexture (no asset pipeline)
**Decision:** All world imagery — terrain tiles, building sprites, villager sprites, and the start-screen hero scene — is drawn at boot via Canvas 2D into offscreen canvases and handed to Phaser as CanvasTextures. No PNG/sprite-sheet assets. Generation is deterministic from (worldSeed, tile-x, tile-y) so the same seed reproduces the same village.
**Alternatives:** Ship hand-drawn pixel-art sprite sheets (introduces an asset pipeline, slows iteration, locks visual style). Use a tile-sprite plugin for Phaser with a physical tileset (same downside).
**Reasoning:** The project's simulation values are deterministic seeding and zero external deps — both fit naturally with procedural art. A 22-colour palette with per-terrain shadow/mid/highlight shades keeps visual cohesion without curating sprite sheets. Seasonal tile variants and building roof-snow overlays ship as palette shifts + additive passes, not as separate asset files.
**Affects:** scenes/pixelArt.ts owns all drawing primitives. GameScene bakes the world canvas once per season (rebakes on season_change) and maintains per-building + per-agent Phaser Image instances keyed by id. The Graphics-based building/agent drawing path is gone.
**Spec ref:** Section 3.1 (stack), Section 2.1 (world).

### 2026-04-24 — Building.condition and storm structural damage
**Decision:** Every building carries a condition field in [0, 1]. New structures start at 1; storms grind it down; houses below SHELTER_CONDITION_THRESHOLD (0.25) stop granting shelter; buildings at 0 are demolished. Storms also sap exposed agents' health and warmth. Heatwaves and droughts drain water from every agent (sheltered or not), making water management a whole-community concern rather than a solved problem.
**Alternatives:** Keep buildings indestructible (cheapens storms). Only damage on direct "hits" with flagged tiles (breaks the emergent-simulation principle).
**Reasoning:** Weather must actually pose a survival threat for the game's forecasting loop to matter. Building condition gives players a visible signal (houses degrade in storms, shelter can fail) and creates a repair loop to layer on in a later pass. Heatwave/drought water drain makes those two extremes mechanically distinct rather than identical narrative flavour.
**Affects:** Buildings.ts (Building.condition, damageAll, repair, shelterAt threshold). SimulationEngine extreme-weather pass.
**Spec ref:** Section 2.3 (extreme events).

### 2026-04-24 — Narrative events live in a UI store, not the sim EventBus
**Decision:** The Valley Chronicle is a `ChronicleStore` living in the UI layer. Detectors subscribe to engine events and convert a curated subset into narrative lines. Global 20-tick throttle plus per-kind 60-tick cooldown prevent spam. Rendered two ways: a transient Cormorant-italic toast above the map and a scrollable log in the dashboard rail.
**Alternatives:** Emit narrative events as first-class engine events (couples narrative copy to the simulation, forces savefile to carry UX strings). Render narratives only on end screen (loses the in-play flavour).
**Reasoning:** Narrative copy is a UI concern — different UIs (teacher dashboard, researcher export) may want different wording. Keeping the store UI-side lets us rewrite copy without re-running the simulation. Detectors read the engine's existing EventBus so no coupling is added.
**Affects:** ui/Chronicle.ts + ChronicleToast + ChronicleLog. main.ts constructs a store per session; Dashboard consumes it.
**Spec ref:** Sections 2.11 (event log), 4B (climate playbook).

### 2026-04-24 — Indoor Hub as a parallel Phaser scene, one universal interior
**Decision:** The hub is a separate `IndoorHubScene` launched alongside `GameScene`. Both scenes run `update()` every frame; only the camera toggles per view. Engine ticks live in `GameScene.update` (unchanged). The hub shows ONE shared interior with named stations — not per-building interiors — so the valley's collective indoor life reads at a glance.
**Alternatives:** (A) Per-building interior, entering one house at a time (more realistic but hides the social fabric, and the village has 4 starter houses — most of them would be empty). (B) A DOM overlay with 2D-canvas instead of a Phaser scene (works, but loses texture caching and conflicts with the existing pixel-art pipeline). (C) Stop the outdoor scene while indoor is active (breaks the "simulation keeps running while you're inside" invariant).
**Reasoning:** One universal interior gives the player a single lens onto "what's happening inside" regardless of house distribution. Sheltering agents are bucketed onto stations by recent action + needs so the placement feels meaningful, not random. Running both scenes in parallel and toggling cameras keeps the engine ticking in one place (GameScene) and matches how Phaser expects multi-scene apps to work.
**Affects:** `IndoorHubScene`, `GameScene.setOutdoorVisible`, `scene.launch('IndoorHub')` on GameScene.create. Toolbar grows a `labelActive`/`setActive` pairing so hotkeys can sync the button state.
**Spec ref:** Sections 2.4 (buildings), 2.7 (display modes).

### 2026-04-24 — Physical instruments appear on tier unlock; hover shows reading
**Decision:** Add `InstrumentLayer` to the simulation. On `tech_unlocked`, engine places tier-mapped instrument sprites (thermometer + rain gauge at T1, anemometer + wind vane at T2, barometer + hygrometer at T3, Stevenson screen + signal tower at T4, observatory + radar at T5) near the community's research building. `GameScene` renders them and exposes hover tooltips with the live reading drawn from the weather provider (or a "Not yet calibrated" message if the community's tier hasn't caught up). Chronicle gets a unique line per instrument kind.
**Alternatives:** (A) Embed the instrument sprites inside the research building's 2×-tile sprite — requires baking multiple variants and lacks individual hover targets. (B) Defer the physical instruments entirely and rely only on the tier gate in observations — loses the diegetic feedback.
**Reasoning:** Playtest asked for physical agents walking to instruments to read them. Full walking/read-instrument gameplay requires a new action kind and path logic; shipping the visual layer now gives the player the diegetic feedback (they can SEE the thermometer go up after the thermometer tier unlocks) while leaving room for agents-actually-walk-to-read as a future commit. Hover tooltips use the same tier gate as Observations — instruments that exist physically but whose community hasn't unlocked the underlying tier yet show "Not yet calibrated" rather than leak the reading.
**Affects:** New `simulation/Instruments.ts`, new `instrument_placed` event, new `InstrumentKind` union, snapshot gains optional `instruments` field, `pixelArt.instrumentSprite`, `GameScene.addInstrumentSprite` + tooltip. Chronicle detector expanded.
**Spec ref:** Section 2.5 (tech tree), 2.1 (world structures), 2.11 (event log).

### 2026-04-24 — Tier 0 observations are qualitative bins, not numerical weather
**Decision:** Split the Observation's perceived weather into two channels: `tier0Sense` (always available, qualitative — feelsLike bin / isWet / isDay / seasonQuarter) and `localWeather` (numerical, tier-gated — fields zeroed in the engine until their instrument tier unlocks). Rule-based `predict()` at Tier 0 uses a deliberately-offset feelsLike bin centre (-3/8/17/30°C) so real continuous temperatures produce 2-5°C errors. Q-learning's `stateKeyOf` falls back to feelsLike bins when numerical temperature is unavailable. Encoder grows 3 slots for the qualitative senses (OBS_DIM 22→25).
**Alternatives:** (A) Leave raw numerical weather always exposed and rely on the brains to "choose" not to use it — but learning brains can't reliably ignore a strong signal. (B) Per-field `null` instead of zero sentinel — would ripple nullability through every brain. (C) Random noise added to Tier-0 temperature — breaks determinism and doesn't capture the "no instrument means qualitative bins" principle.
**Reasoning:** Playtest showed T-MAE of ~1°C by Day 15 with zero instruments — the tech tree had no prediction-skill gradient. The spec explicitly says Tier 0 is "temperature feel (binned)" not "temperature in °C". Zeroing the numerical fields in the engine enforces the rule at the source; brains that would cheat by reading `localWeather.temperatureC` at Tier 0 simply see zero. The offset bin centres ensure the "correct bin + continuous within-bin real value" still produces a measurable error.
**Affects:** `Observation.tier0Sense` new field (required — test fixtures updated). `SimulationEngine.buildObservation` zeros tier-gated fields. `RuleBasedBrain.predict` + `decideAction` (mildWinter) + `QLearningBrain.stateKeyOf` consult tier0Sense at Tier 0. `encoding.ts` OBS_DIM 22→25.
**Spec ref:** Section 2.2 (Tier 0 brain inputs).

### 2026-04-24 — Speed controls widened to 1x/2x/3x/5x/10x/20x/50x; "Max" retained internally
**Decision:** UI speed buttons become 1×/2×/3×/5×/10×/20×/50×. The `SimulationSpeed` type still includes `'max'` so tests and headless runs can drive the engine uncapped, but the HUD no longer surfaces it. `TICKS_PER_SECOND` widens to cover the new values at clean integer multiples (2, 4, 6, 10, 20, 40, 100 ticks/sec).
**Alternatives:** Keep the small 1x/5x/20x/Max set (playtest says it felt arbitrary); or go fully continuous via a slider (loses the snappy preset feel).
**Reasoning:** Clean integer multiples match player expectations and let researchers pick a pace that matches their attention span. Keeping `max` as an internal option avoids breaking existing tests that rely on it.
**Affects:** GameConfig.SimulationSpeed, SimulationEngine.TICKS_PER_SECOND, Hud.SPEED_SPECS, SpeedControls.SPEED_BUTTONS.
**Spec ref:** Section 2.10.

### 2026-04-24 — End & Summarise lives in the HUD, not a floating toolbar
**Decision:** The "End & Summarise" button moves from the map-corner floating toolbar into the HUD alongside the speed controls. The toolbar now hosts only the "Indoors/Outdoors" toggle. Hud gains an optional `onEndRun` callback.
**Alternatives:** Keep the toolbar button; add a keyboard shortcut instead.
**Reasoning:** Playtest note was that the toolbar floats on the map and occludes the scene. Putting meta-controls (pace, end-run) in the HUD where the rest of the top-bar system UI already lives is the consistent placement.
**Affects:** ui/Hud.ts (grew optional HudOptions), ui/Toolbar.ts (unchanged; still used for Indoors toggle), main.ts wiring.
**Spec ref:** Sections 2.6, 2.7.

### 2026-04-24 — Start-screen Quick Play distributes population across all 5 brain types
**Decision:** The Quick Play "Begin" button now assigns the rolled population evenly across all five brain types via a shuffled round-robin, instead of picking one brain for all agents. `defaultBrainType` falls back to `rule_based` for any unfilled slot.
**Alternatives:** Keep single-brain Quick Play and rely on Custom mode for mixes; or always use a fixed "fair" distribution (3 per brain for 15 agents).
**Reasoning:** The existing Quick Play picked one brain at random, producing a homogeneous run that hides the comparative nature of the project. Shuffled round-robin guarantees every type appears and varies which gets the remainder each run.
**Affects:** ui/StartScreen.ts (renderQuick — mix builder).
**Spec ref:** Section 2.2.

### 2026-04-24 — Visual tuning pass: autumn palette, spring flower density, rain overlay
**Decision:** Autumn grass palette shifted from olive to amber/orange. Spring flower tile spacing reduced from 1-in-8 to 1-in-32 tiles. Rain overlay alpha dropped 0.75 → 0.38, dot size reduced, and a checkerboard skip halves the number of tiles rendering rain. Added autumn falling-leaf particles in `GameScene.drawAutumnLeaves()`. Added a dry-soil tan wash on tiles where `soilMoisture < 0.25`.
**Alternatives:** Rebake terrain per-moisture-state (too expensive); skip leaves (playtest asks for them).
**Reasoning:** Playtest feedback. The palette, density, and alpha numbers are all tuned to named bugs from the session.
**Affects:** scenes/pixelArt.ts GRASS/drawGrass, scenes/GameScene.ts (leaf layer + drawAutumnLeaves + dry-soil wash in drawWeatherOverlay).
**Spec ref:** Section 2.3 (weather visualisation), 2.1 (terrain).

### 2026-04-24 — Markdown Chronicle export alongside JSON at game over
**Decision:** End-game overlay exports in two formats side-by-side. JSON keeps the full structured data for analysis (as before). New Markdown export is a narrative report: "The Valley of {seed}: A Chronicle" title, summary paragraph, fallen list with death-day + T-MAE, brain comparison table with an analysis sentence (e.g. "rule_based proved the most resilient while evolutionary showed the strongest raw prediction skill"), notable villagers split into top-3 longest-lived + top-3 best forecasters, key milestones timeline including tech-tree unlocks, and a one-paragraph prediction-skill evolution narrative.
**Alternatives:** (A) Replace JSON with Markdown — loses machine-readability for researchers. (B) Build the Markdown server-side or via pandoc — no server. (C) HTML export — less portable for notebooks and documentation.
**Reasoning:** Playtest feedback: JSON was "not human-readable" and the Notable Villagers section on the overlay was empty. Markdown gives a polished, share-ready chronicle that reads like a story rather than raw data; a Jupyter notebook, a blog post, or a README can drop it in verbatim. Both formats download from a single click each, so researchers keep their structured data and casual players get the narrative.
**Affects:** `GameOverOverlay` — two buttons instead of one; new `buildMarkdownReport()`, `notableVillagers()`, `summariseBrains()` helpers; bio section reformatted with sub-headings. Tech-tree unlocks added to milestones.
**Spec ref:** Sections 2.11 (event log / export), 4B (Climate Playbook — shareable chronicles).

### 2026-04-24 — Chronicle entries gain a category; detectors pick deterministic variants
**Decision:** Add `category: 'weather' | 'survival' | 'research' | 'social' | 'daily'` to `ChronicleEntry` so the log UI can filter by type. Each detector for a repeating kind of event ships with 3–4 text variants; the picker uses a tick-hash so repeat events read fresh but determinism is preserved for tests and snapshots. Add new detectors: per-agent weather-discovery (prediction skill thresholds, one-shot per agent per threshold), exploration records (new furthest-from-centre tile per community), coldest-winter-so-far with survivor count.
**Alternatives:** (A) Random variant picker — loses determinism, tests would need mocks. (B) Separate feeds per category instead of a single log with filters — splits the reading surface and hides things the player might want to see side-by-side. (C) No variants, accept repetition — playtest feedback was that "A crop is harvested" four times in a row was the most obvious immersion-break.
**Reasoning:** Playtesting showed only 3 milestones over 242 days — the Chronicle felt empty of events. Expanding the detector set (weather discovery, exploration, cold-winter milestones) plus variants pulls the log from "announcements" toward "narrative". Categorising + filtering turns the log into a useful reading tool rather than a firehose. Deterministic variants via tick hash keeps snapshot tests stable.
**Affects:** `ChronicleEntry.category` (new required field — tests don't check Chronicle internals, so no breakage). Chronicle store capacity raised 200→300 since new detectors add volume. `ChronicleLog` adds filter-chip strip.
**Spec ref:** Sections 2.11 (event log), 4B (Climate Playbook narrative).

### 2026-04-24 — Exponential tech tree costs; per-tier flavour + behaviour shift
**Decision:** Replace linear tier costs (60, 120, ... 600) with an exponential curve (1800, 2700, 4000, 6000, 9000, 14000). Add a `TIER_META` record with name, instrument, grants, and chronicle line per tier. Lower passive winter research from 0.5 to 0.2 per sheltering agent per tick so winter can't fast-track late tiers. Update `RuleBasedBrain.predict()` to use the signals the observation already carries at each tier (pressure tendency at Tier 3, humidity at Tier 4, z500 anomaly at Tier 5), so prediction skill measurably improves as research advances.
**Alternatives:** (A) Keep linear costs and raise the base only — still plateaus too fast. (B) Make the tier cost a function of community size — complicates determinism and testing. (C) Pure confidence bump per tier without using the signals — spec calls for measurable behaviour change, confidence alone isn't behaviour.
**Reasoning:** Playtesting reached Tier 6 by Year 2 Day 242 — the tech tree was over before most players could see it progress. Exponential costs target ~25 in-game years to Tier 6, within the spec's "15-30+ year full game" brief. Flavour per tier gives the Chronicle meaningful unlock text ("A thermometer is fashioned from glass and mercury — the air has a number now"). Tier-aware predict() makes the unlock *feel* like a breakthrough — the barometer tier in particular produces an observable T-MAE and Brier improvement.
**Affects:** TIER_COST_TICKS, TIER_META, SimulationEngine winter research rate, RuleBasedBrain.predict, Chronicle tier-unlock detector, new TechTreePanel UI, WeatherProvider.soilMoistureView (derived variable needed for drought mechanics and dry-soil tile variant in commit 6). Tests that used the old cost values were updated to match.
**Spec ref:** Sections 2.5 (tech tree), 2.9 (endgame), 3B (verification — prediction skill).

### 2026-04-24 — Imitation-learning warmup via per-agent rule-based mentor
**Decision:** Every learning-brain agent (q_learning / neural_net / ppo / evolutionary) spawns with a rule-based mentor brain and an `apprenticeUntilTick` window. During that window the engine routes action selection to the mentor while the real brain still observes, predicts, and learns. Non-evolutionary learners use `config.brains.training.warmupDays * ticksPerDay` (default 30 days). Evolutionary agents use a fixed 240 ticks so the first generation tracks fitness under rule-based actions before evolving a policy.
**Alternatives:** (A) Reward-shape the learning brains to survive longer on random policy — short-circuits emergent discovery. (B) Wrap each learning brain in a decorator that internally switches between mentor and self — heavier code, harder to reason about for save/load. (C) Pre-train brains offline before the game starts — breaks determinism-from-seed and adds an offline pipeline.
**Reasoning:** Playtesting showed 10/12 learning-brain agents dying before they'd accumulated enough reward samples to outperform rule-based. Imitation learning from a mentor is the standard cold-start fix; the real brain still sees every observation and reward, so it learns via behavioural cloning while the mentor keeps the agent alive. Keeping the mentor as a distinct `BrainInterface` instance on the Agent (not hidden inside a decorator) means the engine's tick loop stays obvious and save/load only needs the mentor seed — the mentor is a pure RNG-seeded RuleBasedBrain that restores identically.
**Affects:** `Agent.mentor`, `Agent.apprenticeUntilTick`, `Agent.isApprentice(tick)`, `SimulationEngine.setupApprenticeship()`, engine tick loop action dispatch. UI: brass pip over apprentice agents in both scenes, Cormorant-italic badge in the inspector. Snapshot adds optional `apprenticeUntilTick` + `wintersSurvived` fields (backwards-compatible).
**Spec ref:** Sections 2.2 (agent brains), 5.3 (reward-shape philosophy).

### 2026-04-24 — Hub art is procedural Canvas 2D (same pipeline as terrain)
**Decision:** The interior background is baked at boot via `interiorCanvas(season)` into a 480×240 canvas. Furniture is drawn as fixed pixel art (study desk, food table, fireplace, workbench, notice board, tier board). Dynamic overlays (fireplace glow alpha, tier-light pips, empty-seat outlines, speech bubbles) are painted each frame with Phaser `Graphics`.
**Alternatives:** Hand-draw an interior sprite sheet (introduces an asset pipeline for one view); use DOM + CSS for the hub (breaks pixel-art cohesion).
**Reasoning:** The project's existing determinism-from-seed + no-asset-pipeline promise applies as much to indoor art as outdoor. Seasonal window tints ship as palette shifts in the same generator. Dynamic bits that change per-tick (fireplace glow strength, tier-board fill) stay out of the bake and get painted in the scene each frame — cheap and lets them animate smoothly.
**Affects:** `scenes/pixelArt.ts` grows `interiorCanvas`, `villagerSpriteLarge`, `weatherGlyph`, and an `INTERIOR_STATIONS` layout record.
**Spec ref:** Section 3.1 (stack).

### 2026-04-24 — TypeScript strict mode + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`
**Decision:** Enable both stricter-than-default flags in tsconfig.
**Alternatives:** Plain `"strict": true` only.
**Reasoning:** `noUncheckedIndexedAccess` forces `arr[i]` to be `T | undefined`, catching real bugs in grid accesses. `exactOptionalPropertyTypes` prevents the implicit-undefined footgun in optional properties. The per-access `!` we add becomes a visible marker for "this lookup is in-bounds by construction" — useful docs for future readers.
**Affects:** Every grid access in `Grid<T>` / `FloatGrid` uses `![]` after bounds reasoning. Minor cost, significant safety.
**Spec ref:** CLAUDE.md Section 4 (code quality)

### 2026-04-25 — Spatial weather via semi-Lagrangian blob advection (not grid-based fluid dynamics)
**Decision:** Layer a population of moving `WeatherBlob` perturbations on top of the existing AR(1) regional state. Each blob is a parametric Gaussian-falloff disturbance with its own type, position, velocity, radius, intensity, and lifetime. Per-tile weather is `baseState + sum(blob.influence at tile)` clamped to physical limits. Blobs spawn at map edges, are advected by the z500 steering regime, and dissipate by lifetime / off-map / intensity floor.
**Alternatives:** (A) Full grid-based shallow-water or atmospheric primitive equations — physically faithful but absurdly expensive in JS and overkill for a 64–128 cell game grid. (B) Multi-cell automaton (rules over neighbouring cells) — still per-cell-per-tick work, no clean way to model a discrete "storm" identity. (C) Pre-baked weather track playback — kills emergence and prediction interest. (D) Stay with the AR(1) regional + advecting noise we had — fails the "watch a storm approach from the west" experience the spatial gameplay needs.
**Reasoning:** Semi-Lagrangian advection of discrete features is the right scale for this game: a typical run has 5–15 active blobs, each touching at most a 60×60 patch (largest radius × 2). The math is parametric — Gaussian weights at distance — so per-tile cost stays under 5k ops per tick. Each blob is a first-class identity the renderer can outline, the chronicle can name, and the upstream-observation system can flag as approaching. The base AR(1) climate keeps the day-night/seasonal rhythm stable while blobs give the player something visible and trackable to forecast against.
**Affects:** New `src/simulation/WeatherBlob.ts` (data + helpers); `ProceduralWeatherProvider` grows blob storage + `advanceBlobs()` + `applyBlobsToTileFields()`; snapshot/restore round-trips blobs; downstream renderer (commit 3), per-tile observations (commit 4), upstream warning system (commit 5).
**Spec ref:** Section 2.3 (Weather subsystem); v3 Open Question — "how do storms move".

### 2026-05-11 — Rework R1: Callings + player-choice tech tree
**Decision:** Promote the existing 5 archetypes to functional "callings" with per-archetype reward weights and mechanical perks, and convert the per-community tech tree from auto-progressing to player-choice. The player's primary verb in the sandbox tab is now choosing what each village researches next; agent diversity is enforced at the reward layer rather than emerging from same-reward heuristics.
**Alternatives:** (A) Introduce a parallel `Calling` axis alongside the existing archetype — flexible but redundant, two systems doing the same job. (B) Keep archetypes cosmetic and add new differentiation only through brain-mix per village — leaves the within-village uniformity untouched. (C) Make the tech tree branching wider (e.g. loosen AND-prereqs to OR-prereqs) — useful but doesn't restore player agency. (D) Auto-pick goal but show a "veto" prompt — half-measure that adds friction without giving the player real ownership.
**Reasoning:** The "agents don't diverge" complaint is fundamentally about reward shape — five brain types under a single reward function will converge on the same behaviour regardless of brain implementation. Promoting archetype to functional calling overlays a reward + perk profile per agent without adding a new identity axis. Player-choice tech tree closes the agency gap because the village's strategic path is no longer scripted: the same seed with the same brain mix produces different villages depending on player picks (the divergence engine Twin Petri will showcase in R2). Keeping `autoPickOnUnlock` as an opt-in flag preserves every existing test and headless integration path with zero changes — the new behaviour is mode-gated, not a global flip.
**Affects:** Drives R2 (scenarios) and R3 (twin-track UI). `src/data/callings.ts` is now a load-bearing reference for `Agent.tick`, four RP grant sites in `SimulationEngine`, `computeReward`, `buildObservation` (visibility), and the sprite + inspector UI surfaces. Tech-tree player-choice gates the `currentGoal = null` halt + UI prompt — `main.ts` flips `research.mode` from autonomous → player at session start so the new flow is the user-facing default while every existing test fixture keeps the autonomous path.
**Spec ref:** Spec Section 2.2 (agent archetypes), Section 3.2 principle 3 (configuration-first); not previously specified — this is the rework documented in this conversation.

### 2026-05-11 — Rework R2: Curate scenarios down to three divergence showcases
**Decision:** Replace the five existing scenarios (Twin Villages / Brain Battle / Harsh Winter / Long Game / Data Desert) with three designed-for-divergence scenarios: Stable Vale (low extremes, memory-light brain mix), Storm Coast (high extremes, adaptive brain mix), Twin Petri (two villages, same seed, opposing brain mixes). Twin Petri leans on the R1 player-choice tech tree as the A/B laboratory's primary variable.
**Alternatives:** (A) Keep all five and add three more — wider menu but no scenario is *the* showcase for anything; player picks the one closest to what they already want to see. (B) Build a single "research mode" parameterised scenario — flexible but loses the named-experiment storytelling. (C) Pure data-driven scenario generator — too abstract for the user's "see the divergence" goal.
**Reasoning:** The user's complaint was "agents don't diversify enough". Three opinionated scenarios force the engine into regimes where divergence is the story: Stable Vale is the control (low signal, low adaptive value); Storm Coast is the stress test (high signal, high adaptive value); Twin Petri is the explicit comparison (same external signal, different internal architectures). Cutting five → three is a cost — we lose Harsh Winter's frozen-start premise and Long Game's generational arc — but those features remain in the engine and can resurface as scenarios later if the rework lands.
**Affects:** `src/ui/StartScreen.ts`. Future R2 follow-ups could include scenario-specific UI affordances (e.g. Twin Petri overlay the petri-dish HiveMindView by default; Storm Coast show an extra Active Systems readout).
**Spec ref:** Spec Section 2.5 (curated scenarios).

### 2026-05-11 — Rework R3a + R3b: Twin-track app shell + sandbox simplification
**Decision:** Top-level tab nav inside `#app-shell` with two tabs — **Research note 01** (default, iframes the standalone `research-site/index.html`) and **Sandbox** (the live simulation). Sandbox dashboard stripped to four essentials (Chronicle, Research progress, Forecast skill, Inspect); eight power-user panels (Signals / Run analytics / Seasonal skill / Brain comparison / Tech tree graph / Hive mind / Village roles) gated behind a per-session-persistent "Researcher view" toggle.
**Alternatives:** (A) Make research-site the index.html and link to sandbox from a button — fewer abstractions but no easy way to A/B between artefact and sandbox in one session. (B) Re-render the research-site content natively in the shell (drop the iframe) — would deduplicate the d3+plot toolchain but blocks the rework on a substantial port. (C) Skip the tab nav, ship sandbox simplification alone — fastest but doesn't address the legibility problem that prompted the rework. (D) Tear down old dashboard panels entirely instead of gating — loses the research-mode story that justifies their existence.
**Reasoning:** The iframe is the cheapest way to make the existing research-site artefact the front door. It already has its own typography (Newsreader serif), its own data (research-harness output), its own narrative — wrapping it in a tab nav gives it pride of place without re-bundling. Sandbox simplification matters because the *default* experience needs to be readable; researcher-view-on restores the full panel set for power-users with one click. localStorage persistence on both the tab choice and the researcher-view toggle means returning visitors land where they left off.
**Affects:** `index.html` (tab bar CSS + container restructure), `src/main.ts` (refactored entry + `mountAppTabs` + `ensureSandboxRoot`), `src/ui/Dashboard.ts` (gating + toggle), `src/ui/styles.ts` (toggle CSS). Downstream: `mountStartScreen` still receives a root container, just `#sandbox-root` instead of `#app-shell`. Phaser canvas lives inside the shell which lives inside `#sandbox-root` — display:none on the sandbox pane hides everything correctly.
**Spec ref:** Not in spec — this is the rework documented in this conversation.
