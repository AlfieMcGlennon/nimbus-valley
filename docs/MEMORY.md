# MEMORY.md — Running Progress & Context Log

> **This file is maintained by Claude Code. Update after every session or major milestone.**

---

## Current Status

**Phase:** v3.x — playtest fixes (research stalled, no extreme weather impact, visual gaps). 7-commit pass implementing the multi-source RP system, the full TECH_TREE.md branching graph, celebration overlays with display modes, gameplay-impactful storms/heatwaves/frost/drought, repair mechanics, visual fixes, and dashboard improvements.
**Last milestone:** v3.x/6 — Visual fixes (focused). The "flowers on water looking like snow" bug was the spring water foam — single pale-pixel highlight at 25% of tiles read as a flower/petal. Fixed two ways: foam density dropped 25% → 6% per tile, and foam colour pushed from washed-out `#a0c0e0` to a clearly blue `#7ca8d8` (autumn/summer recoloured similarly). Added an INVARIANT comment in `drawWater` so future edits don't reintroduce flower-coloured pixels. Storm visual gains a CSS lightning flash — `nv-weather-effects.storm::after` now runs a 6.7s keyframe with two quick white pulses per cycle (mix-blend-mode: screen above the rain streaks). Snow on building roofs / frozen lake plates / rim were already in place from sweeps3/4 — verified. Drought yellowing and hub hearth flicker deferred (they need terrain-rebake-on-event hooks).

**Last milestone:** v3.x/5 — Repair action + damaged-building roster polish. New `repair_building` action: agent on a damaged building tile (`condition < 1`) with at least 0.5 wood spends 0.5 wood per tick to restore 0.10 condition. RuleBasedBrain prioritises repair *before* research when needs are OK and standing on a damaged building (Rule 2-pre) — closes the storm/repair loop. Buildings already had `condition` (existing storm damage in tickOnce) and a `repair()` method; this commit threads the action layer that lets agents call it. Roster building rows now show a coloured condition pill: green ≥ 75%, brass 25–75%, red < 25% (the existing SHELTER_CONDITION_THRESHOLD where shelter status drops). Hover title shows exact percentage. New 2 tests: availability check + side-effects (wood consumed, condition rises). 195 tests across 33 files green.

**Last milestone:** v3.x/4 — Extreme weather warning loop. New `extreme_weather_warned` event fires when an agent's most-recent prediction matched the start of a storm/heatwave/frost/drought (precip > 0.4 OR wind > 10 for storm; temp > 26 for heatwave; temp < 2 for frost; precip < 0.05 for drought). The engine's `detectExtremeWarnings(kind, t)` runs on every extreme-weather start transition; on match, marks `community.warningsActive.add(kind)` and emits the warning event. Warnings clear on `phase === 'end'`. Storm-warned communities lose only 3% of community.shared food/wood (vs 10% unwarned) — visible material payoff for accurate forecasting. `emergencyOverride` extended with a `stormWarned` flag: warned agents force-shelter as an instinct, ahead of the storm landing. Chronicle subscribes to the warning event and credits the predictor by name with kind-specific flavour ("Bram's forecast warned of the coming storm — the village had time to prepare"). 4 new tests covering event plumbing, initial state, resource-loss difference, and the warning detector path. 193 tests across 32 files green.

**Last milestone:** v3.x/3 — Tier-unlock celebration overlay (global, three depths). New `ui/TechCelebration.ts` mounts on `document.body` from `main.ts` and subscribes to `tech_unlocked` so the overlay fires regardless of which scene the player is in (the previous IndoorHubScene-scoped celebration only triggered while the player was at the hub — explaining why most playtest unlocks felt silent). Overlay pauses the engine, restores the prior speed on dismissal, supports Esc/Enter/Space dismissal, and reads the popup-text variant from `NODE_META[node].popup[mode]`. `DisplayMode` extended from `simplified | detailed` to `simple | standard | detailed | simplified`; the legacy `simplified` value is accepted as an alias for `simple`. Default is `'standard'`. Custom-tab start screen gains an "Educational depth" toggle (Young Explorer / Student / Researcher). Overlay shows: pixel-art instrument illustration, Cormorant-italic title + flavour, body text from the chosen depth, "Forecast skill X% → ~Y%" estimate (standard+ only), and a "Learn more" disclosure expanding to the detailed text (hidden when already in detailed mode). Brass-themed scrollbar inside the panel. The old IndoorHubScene celebration code is left in place but no longer subscribes — the engine emits one celebration globally instead of two competing ones.

**Last milestone:** v3.x/2 — 19-node tech tree expansion. `simulation/TechTree.ts` rewritten to mirror the full branching graph from `docs/TECH_TREE.md`: T0 innate → T1 thermometer → T2 (precipwind || barometer) → T3 specialisations (wind_patterns / soil_moisture / hygrometer / pressure_tendency, optional) → T4 (station + pattern_analysis, both required) → T5 communication → T5 branches (signal_tower / shared_records, both required) → T6 observation_network → T6 branches (upper_air / spatial_coverage, both required) → T7 circulation_maps → T8 numerical_prediction → T9 omniscience. Each node has unique `name`, `instrument`, `chronicle`, plus a three-depth popup (Simple/Standard/Detailed) lifted from the doc. The renamed `circulation` → `upper_air` (T6a) carries the z500 unlock; `circulation_maps` (T7) is a new abstract concept node with no observation field. `INSTRUMENTS_BY_NODE` maps the headline sprites to the instrument-bearing nodes (thermometer / rain gauge cluster / barometer / hygrometer / Stevenson screen / signal tower / observatory / radar). TechTreePanel layout rewritten with row labels (Instruments, Specialisations, Synthesis, Networks, Coverage). Save-restore tolerates old saves that referenced the renamed `circulation` node. Updated 1 branching test + new linear-endgame test confirming omniscience requires the full T6→T7→T8 chain. 189 tests across 31 files green.

**Last milestone:** v3.x/1 — RP system overhaul. Single-source `research.contribute(ticks)` model replaced with eight RP sources: active research (1.0 RP/tick at the bench), instrument reading (0.5 RP/tick with 30-tick per-instrument-per-agent cooldown), indoor thinking (0.1 RP/tick anywhere indoors, 0.2 in winter), exploration tile-firsts (5 RP per first visit), observation sharing (3 RP/share), surviving extreme events (10 RP/agent on event end), accurate predictions (2 RP when T-MAE < 1.5 or precip-MAE < 0.10), painful failures (5 RP when T-MAE > 5 AND warmth/health dropped > 0.08 in the verifying tick). All node costs lifted 10× (T1 = 5000 RP) so the new sources balance to the playtest target. New `Community.firstVisitedTiles` set and `Agent.lastInstrumentReadAt` map; new `ResearchLog.lifetimeResearchPoints` accumulator and `progressFraction`/`currentGoalCost` getters. Critically: `community.research` is now serialized in `CommunitySnapshot` (it never was — explains why save/load looked clean). New `ui/ResearchPanel.ts` shows per-community lifetime RP and progress to next unlock at the top of the dashboard. IndoorHubScene Study area now shows lifetime RP. New `tests/ResearchPointSystem.test.ts` (4 tests) including a target-pace test: 7-agent rule_based community unlocks T1 within 150 in-game days. 188 tests across 31 files green.

**Last milestone:** v2A/6 — Memory-enhanced survival. RuleBasedBrain now reads `obs.retrievedMemories` (already populated by SimulationEngine in v2A/1) and counts cold-lesson reflection entries (note prefix "A bitter cold nearly took me…" — written by Reflection.ts). Each lesson nudges the seasonal shelter threshold up by 0.05, capped at +0.20. So an agent who reflected on a near-miss in winter year 1 will retreat to shelter at warmth 0.80 (instead of 0.60) the following autumn — visibly cautious because of memory. Rule 2b extends the protection: a curious agent normally allowed to wander on a mild winter day is forced home if they carry cold memories (memoryBias ≥ 0.05 cancels the curious-roam exemption). 5 new tests covering with/without memory, memory cap, unrelated reflections, and curious-agent override. 184 tests across 30 files green. Closes the v2A scope: memory stream → reflection → roles → knowledge transfer → scenarios → memory-driven behaviour.

**Last milestone:** v2A/5 — Scenario presets refresh. Scenarios tab on the start screen now offers five curated scenarios: Twin Villages (independent research convergence on a medium map), Brain Battle (4-village brain-type face-off on the largest map), Harsh Winter (mid-winter start, 45-day seasons, 1.4× extreme rate), The Long Game (NEW — generational respawn enabled, knowledge inheritance on, mixed-brain village built to run for decades), Data Desert (NEW — sparse climate, 0.5× extreme rate, 6-villager population so research crawls). Each card now displays 2–3 brass-bulleted highlights in IBM Plex Mono so players can see at a glance what makes the scenario distinct. The "Long Game" preset is the first config to flip `population.respawn.enabled = true` + `brains.inheritance = 'full'` together — it's the showcase for the v2A/4 generational features.

**Last milestone:** v2A/4 — Knowledge transfer + generational learning. New `Community.knowledgeBase` (capped at 50 entries; reflections protected from eviction) accumulates each dying agent's top-5 highest-importance memories. New config blocks: `population.respawn` (enabled, delayTicks, requiresFood, maxPerCommunity) and `brains.inheritance` ('off' | 'full'). When respawn is enabled, agent_died handler queues a respawn after delayTicks; the engine drains pending respawns each tick, gated by community-wide food-on-hand and the per-community population cap. New agents inherit a clone of the highest-skill living agent's brain via the existing serialise/deserialise round-trip, plus a copy of the community knowledge base seeded as starter memory entries. New agent fields: `generation` (0 for fresh, +1 per inheritance), `inheritedFrom` (donor name). AgentInspector subtitle now shows `Gen 3 (after Bram)` once descent kicks in. Chronicle gets a birth detector with two flavour pools (with/without ancestor). 7 new tests. Default config: respawn off, inheritance 'full' — no behavioural change to existing runs; scenarios will turn respawn on. 179 tests across 29 files.

**Last milestone:** v2A/3 — Emergent role specialisation. New `simulation/Roles.ts`: per-agent `RoleTracker` keeps a 200-tick rolling action window. `currentRole()` maps the dominant action category to one of seven roles (Farmer / Builder / Explorer / Scholar / Weather Watcher / Communicator / Generalist) once at least 40 samples land and the dominant share clears 30%. Action-kind → role tag mapping uses `gather.resource` to split wood (Builder) from food (Farmer); `move` carries a half-weight Explorer tag so pure mobility doesn't auto-win. Engine refreshes roles every 50 ticks and emits `agent_role_assigned` on transitions; Chronicle has a detector that announces first crystallisations as narrative beats ("Bram has settled into the rhythm of the fields — a Farmer, by habit"). UI surfaces: roster row gets a coloured glyph + role name pip; AgentInspector adds a brass-bordered role block with description and a 6-segment stacked share bar; Dashboard gains a "Village roles" pie chart panel with a sorted legend showing per-role percentages and approximate agent counts. 8 new tests. 172 green across 28 files.

**Last milestone:** v2A/2 — Reflection system. New `simulation/Reflection.ts` runs a periodic statistical-pattern cycle over each agent's MemoryStream — adapted from Stanford Generative Agents' `reflect.py` but rule-based, no LLM. Three detectors: (1) pressure-drop → rain co-occurrence (low-pressure entries followed by precipitation > 0.2 or isWet=1), (2) cold near-miss (cold-weather outcomes with reward < -0.3), (3) prediction-skill trend (first-half vs second-half mean accuracy in the window). Each match appends a `'reflection'` MemoryEntry at importance 0.8 (or 0.6 for trend). High-importance reflections fire a new `agent_reflected` event on the EventBus. SimulationEngine staggers cycles per agent: `(t + agent.id) % REFLECTION_INTERVAL_TICKS === 0` so the cohort doesn't reflect simultaneously (interval = 120 ticks ≈ 10 in-game days). Chronicle gets a detector that maps the canonical detector notes to flavoured journal lines ("X has noticed a pattern…", "X carries a hard lesson from the cold…"). 7 new tests covering each detector + event emission + memory append. 164 tests green across 27 files.

**Last milestone:** v2A/1 — MemoryStream. Replaces the Phase-1B ring buffer with a Stanford-Generative-Agents-inspired stream: timestamped entries with rule-based importance scoring (survival ≥ 0.9, extreme weather 0.9, tech unlocks 0.9, prediction hits/misses 0.6, routine 0.1), retrieval scored on recency × 0.35 + importance × 0.40 + relevance × 0.25, and rolling compression that folds old low-importance runs into summary entries. New MemoryEntry shape adds `weatherSnapshot`, `outcome`, `predictionAccuracy`, `importance`, `actionTaken`, `predictionMade`. 500-entry cap (was 120). Engine calls `agent.memory.compress(t)` every 100 ticks and attaches the top-5 retrieved memories to each Observation. AgentInspector gains filter chips (Reflections / Predictions / Actions / Outcomes / Talk / Summaries) and a sort toggle (recent vs importance) with brass-pip importance markers per entry. 5 new tests; 157 green.

**Last milestone:** sweep4/8 — UI/UX consistency sweep. Apprentice badge in the AgentInspector now uses `agent.isApprentice(engine.tick)` so it CLEARS the moment the warmup window closes (was lingering forever because the underlying fields stay populated for the snapshot). Brass-themed scrollbars applied globally — every scrollable panel inside the shell, the gameover scrim, the hub scrim, and the start-screen scrim now uses the same hairline brass thumb on a transparent track. Speed buttons (1×/2×/3×/5×/10×/20×/50×) verified — no MAX in the UI; engine-internal `'max'` retained for tests/headless. Research progress numbers floored throughout. Vite build clean; 152 tests green across 25 files.

**Last milestone:** sweep4/7 — Indoor hub polish. Camera switched from contain-fit to cover-fit (`Math.max(vw/contentW, vh/contentH, 1)`) so the hub canvas fills the viewport completely — no more dark-void letterboxing around the room. Notice board panel now leads with the most recent 6 Chronicle entries (Cormorant italic, day-stamped) above the shared weather readings; main.ts hands the ChronicleStore to Phaser's registry so the scene can read it. New CSS for `nv-hub-chronicle-list` and `nv-hub-section-label` keeping the Cormorant + brass language consistent.

**Last milestone:** sweep4/6 — Live analytics dashboard. New `ui/AnalyticsPanel.ts`: long-running daily-sample collector that powers three views: (1) Forecast skill over time chart with brass dashed VERTICAL LINES at each tier unlock + node-name labels — the visual story of breakthroughs. (2) Per-variable error chart (T-MAE, Precip-MAE, Wind-MAE, Pressure-MAE) where each line only renders once its instrument unlocks. (3) Survival timeline — one bar per agent, brain-type colour, transparency on dead agents, cause icon at the death point. Mounted as a "Run analytics" section in the dashboard rail so it's available DURING gameplay, not just at game over. Pure data path — no engine API change, just new event subscriptions.

**Last milestone:** sweep4/5 — Tier unlock celebrations. Celebration overlay rebuilt: large pixel-art instrument illustration (instrumentSprite at 96px with crisp-edges rendering and a brass drop-shadow), node-aware metadata so communication and circulation get distinct overlays, an expandable "Learn more" disclosure with a real-world history blurb per node (mercury thermometer 1714, Torricelli barometer 1643, Stevenson screen 1860s, FitzRoy storm warnings 1861, Rossby waves 1940s, etc.), composite skill before/after estimate ("68% → ~74% with this instrument"), full-viewport `position: fixed` scrim that no longer leaves the rest of the UI bleeding through, custom-styled brass scrollbar replacing system chrome inside the panel.

**Last milestone:** sweep4/4 — Composite skill primary + unique branch labels. Chronicle's tech_unlocked detector switched to `NODE_META[ev.node]` so communication and circulation produce distinct chronicle lines and unique kind keys (instead of both rendering the same tier-5 message). GameOverOverlay milestones use a node-keyed label table — "Communication networks unlocked" vs "Circulation charts unlocked" appear as separate timeline entries. Analytics signals panel now leads with "Forecast skill" (composite as %) ahead of T-MAE °C; the latter remains as a secondary line.

**Last milestone:** sweep4/3 — Aggressive survival instincts. Emergency thresholds raised: food 0.15→0.20, water 0.15→0.20, health 0.20→0.30, warmth 0.12→0.20. New seasonal instinct: winter + warmth < 0.5 outdoors → seek_shelter. New night instinct: idle agent at night (non-summer) with no urgent needs → seek_shelter. New energy instinct: indoors and energy < 0.20 → rest. Override applies to every brain type permanently. activityNote prefix expanded to "instinct:" alongside "emergency:". New test verifies ≥50% survival across q_learning / ppo / evolutionary in a winter scenario.

**Last milestone:** sweep4/2 — Warmup teaches actions, not predictions. Engine code clarified: observation + prediction always go through the agent's REAL brain regardless of warmup state; only `decideAction` is routed through the mentor. Each brain's `predict()` is independent. NN brain's `learn()` no longer trains on tier-gated zero data — it skips supervised updates until the thermometer node unlocks, and only feeds humidity/wind/precip targets when their tiers are unlocked (otherwise echoes its own output to mask the gradient on those slots). New apprenticeship test verifies post-warmup q_learning T-MAE stays > 2.5°C while still at Tier 0.

**Last milestone:** sweep4/1 — Tier-0 prediction floor. `FeelsLikeBin` widened from 4 (-1/0/0.5/1) to 5 integer bins (0=freezing, 1=cold, 2=mild, 3=warm, 4=hot). New `feelsLikeFromTempC` classifier exported for the engine. Bin centres recalibrated against the procedural climatology (-10 / 5 / 7 / 28 / 32) so a 7-day Tier-0 forecast averages ~3-4°C T-MAE — well above the previous 2°C floor. NeuralNetBrain now also forces the bin-centre forecast at Tier 0 instead of using its MLP output (preventing it from cheating before instruments exist). New cross-brain Tier-0 parity test verifies no brain type has more than 2°C advantage over rule-based pre-thermometer. 150 tests green.

**Last milestone:** sweep3/8 — Visual polish pass. Winter outdoor agents now emit a small white breath-puff above their heads every ~50 frames (suppressed when sheltered). Instrument cluster spacing improved — ring-search starts at r=2 (was r=1) and rejects candidates within 1 step of an already-placed instrument, so instruments fan out around the research building instead of stacking adjacent. Spring flower density (1/64), rain overlay (alpha 0.26, 3-in-4 skip), autumn amber palette, building roof snow, TechTreePanel Math.floor on progress ticks — all already in place from earlier sweeps, verified. Vite build clean; 149 tests green.

**Last milestone:** sweep3/7 — Emergency survival overrides. Hardcoded last-resort override applies to every brain type (warmup or not). Fires when (food < 0.15 AND inventory food > 0) → force eat; (water < 0.15 AND inventory water > 0) → force drink; (health < 0.2 AND not sheltering AND seek_shelter available) → force seek_shelter; (warmth < 0.12 AND not sheltering) → force seek_shelter. Tags `activityNote` with "emergency: ..." so the inspector can surface it. Indoor-research note assignment preserves emergency tags. 4 new tests.

**Last milestone:** sweep3/6 — Instrument proliferation. From Tier 4 onwards, each tech unlock scatters 2 additional instrument sprites across the community's territory (6–18 tiles out from the research building, random angles deterministically keyed on seed+tick+communityId). Chooses from the union of already-unlocked kinds, so a post-T4 valley visibly grows a network of thermometers, rain gauges, barometers, and Stevenson screens. Chronicle fires per satellite like any other instrument. Visual-only (no spatial weather modelling).

**Last milestone:** sweep3/5 — Indoor hub improvements. Canvas widened 400×260 → 560×320 so the hub fills typical viewports and the camera letterbox blends (scene background swapped from dark ink to stone wall `#2c2a22`). Stations shuffled to new centres. Replaced most plain Phaser text labels with pixel-art wooden plaques baked into the interior canvas with a 3×5 glyph renderer (STUDY / WORKSHOP / STORES / BENCH hang on walls; Hearth + Chronicle still use floating Cormorant labels since they sit away from walls). Stationary agents at their slots bob with station-specific rhythms (reading / hammering / warming hands / resting / stirring / observing). Wall instrument icons appear along the top wall as tech nodes unlock — thermometer after T1, barometer after T3, observatory after circulation, etc. DOM hub panel styling already uses Cormorant + brass observatory theme.

**Last milestone:** sweep3/4 — Branching tech tree. `TechTree` rewritten to a node graph: `innate → thermometer → (precipwind || barometer) → station → (communication || circulation) → omniscience`. AND-prerequisites, so station needs both precipwind AND barometer, omniscience needs both communication AND circulation. `ResearchLog` stores `unlocked: Set<TechNode>` + `currentGoal: TechNode | null` + `progressTicks`. Legacy `currentTier` becomes a getter. `tech_unlocked` event carries `node` identifier; `INSTRUMENTS_BY_NODE` lets placement distinguish signal_tower (communication) from observatory+radar (circulation). Observation tier gating is node-keyed — a community that researched barometer first has pressure numerical but not precipitation. `share_observation` now gated by `communication` node, not tier 4. TechTreePanel rewritten to render branch rows with Y-junction markers. 8 new tests. 145 green.

**Last milestone:** sweep3/3 — Research pathways. Indoor research (passive contribution while sheltering) is year-round now at 0.15/tick, bumped to 0.3/tick in winter (was winter-only 0.2). Activity note reads "poring over notes indoors" outside winter, "studying by the fire" in winter. New `read_instrument` action: when an agent is standing on one of their community's instruments, they can take a reading that contributes 0.3 research ticks. Rule-based brain picks `read_instrument` after `research` in the safe-needs rule. `research` + `read_instrument` kept out of CANONICAL_ACTIONS to preserve Q-table indices; mentor-driven learning brains still trigger it during warmup.

**Last milestone:** sweep3/2 — Multi-metric forecast verification. `WeatherPrediction` grows optional `windSpeed?`, `pressureAnomalyHpa?`, `humidity?`. `PredictionTracker.resolve` now scores every variable the brain predicted (with sample counts per metric) and produces a composite skill in [0, 1]. `AgentSkill` adds per-variable errors + composite. `tierAwarePersistenceForecast` populates each optional field at its tier gate (wind T2, pressure T3, humidity T4). RuleBasedBrain emits matching tier-gated optional predictions; NN brain maps its existing MLP wind/humidity outputs into the prediction. BrainComparison + HiveMind + Markdown export + AgentInspector surface composite ("Skill %") alongside T-MAE. Engine victory predicate moved from brier < 0.1 to composite ≥ 0.80. 137 tests green.

**Last milestone:** sweep3/1 — Rule-based prediction parity. New `brains/tierAwarePredict.ts` centralises the feelsLike bin-centre fallback; Q-learning, PPO, and Evolutionary brains switched to it so at Tier 0 every non-NN brain produces the same persistence forecast. Rule-based no longer dominates on prediction accuracy (Q-learning T-MAE at Tier 0 now within 2°C of rule-based). Rule-based's precision advantage at higher tiers comes from its tier-gated decision rules, not from reading different fields. 135 tests green.

**Last milestone:** Commit 8 — Physical instruments in the world. New `simulation/Instruments.ts` (`InstrumentLayer`) places tier-appropriate sprites near each community's research building on `tech_unlocked` (T1 thermometer+rain_gauge, T2 anemometer+wind_vane, T3 barometer+hygrometer, T4 Stevenson_screen+signal_tower, T5 observatory+radar). New `instrument_placed` engine event. Top-down pixel-art sprite per kind in `pixelArt.ts`. `GameScene` renders them and shows a brass DOM tooltip on hover with the live reading (temp / precip / wind / pressure / humidity / z500 etc) — or "Not yet calibrated" if the community's tier hasn't caught up yet. Chronicle gets a unique line per kind. Snapshot/restore preserves the full instrument list.

**Last milestone:** Commit 7 — Indoor hub redesign as top-down floor plan. 400×260 hub canvas with wooden-plank floor + stone-block border walls + six clickable activity stations (Study, Chronicle board, Workshop, Hearth, Stores, Bench). Station furniture redrawn top-down. Agents now walk smoothly between assigned slots instead of snapping. Station hover shows brass outline; click opens a DOM info panel with live data (tech tree progression, recent shared observations, aggregate inventories, warmth/shelter stats, building conditions, resting agents). Tech-tree unlocks trigger a pausable celebration overlay — engine pauses, player reads tier name + instrument + grants + chronicle line, clicks "Resume the valley" (or Esc/Enter) to resume at the prior speed.

**Last milestone:** Commit 6 — Rail scroll fix. `.nv-rail` switched to `position: absolute; inset: 0` so it fills the grid area with a bounded height. That gives `.nv-rail-body`'s `flex: 1 + overflow-y: auto` the height it needs to actually scroll. Roster and dashboard now scroll independently within their containers; game canvas remains unaffected.

**Last milestone:** Commit 5 — Seasonal visual polish. Spring flowers further reduced (1-in-32 → 1-in-64 tiles). Rain overlay reduced again (alpha 0.38→0.26, dotSize 0.18→0.15, 3-in-4 hash skip at drizzle strength, full coverage only above precip > 0.55). Winter forest trees gain bare-branch skeletons (horizontal + diagonal twigs + single-pixel snow-tips) so they read as trees from above rather than brown blobs. Winter water tiles get broader ice coverage — scattered plates, top-edge rime, and a shore crust edge band chosen by hash — turning frozen lakes into a distinct visual. Autumn palette verified (already amber/orange, rebake-on-season-change wired).

**Last milestone:** Commit 4 — Weather variability + extreme frequency. AR persistences lowered (temp 0.85→0.72, pressure 0.88→0.80, humidity 0.80→0.68); innovation sigmas raised (pressure 0.14→0.35). Season climate widened (summer 20→23°C, winter 2→0°C; amplitude 10→13°C). Dry-regime filter added (DRY_BIAS=0.32; rain suppressed entirely when rainDrive ≤ 0, ramps in linearly to 0.15). Precip power-shaped (p^1.25) so intensity varies. Storm threshold 10→8.5 m/s + 0.65→0.55; heatwave 27°C / 3d → 26°C / 2d; frost trigger 0.5°C; drought 0.08→0.10. Pressure target × -8→-12; sigma multiplier 6→10 — stddev ≈ 6 hPa. New `tests/WeatherVariability.test.ts` with 4 assertions (30% dry days, 18°C annual range, 5 hPa pressure stddev, 6+ extreme events over 3 years).

**Last milestone:** Commit 3 — Apprenticeship warmup extended. Default warmupDays 30→60. Evolutionary warmup 240→480 ticks (two generations). New `Agent.drainTaperUntilTick`: during warmup drain is 0.7× baseline; from warmup end through +30 days the multiplier lerps 0.7→1.0 (gradual independence). New test: ≥50% q_learning agents survive first winter with 60-day warmup. 127 tests green.

**Last milestone:** Commit 2 — Tech tree cost rebalance. Playtest had Tier 1 at Day 932 (effective research rate only ~2/day); full game hundreds of in-game years. New costs: T1 500 / T2 400 / T3 900 / T4 1000 / T5 1400 / T6 1600 (total 5800 research ticks ≈ 23 years at observed rate). Targets per spec brief: T1 ~250 days, T3 ~900 days (mid-game barometer breakthrough), T6 ~2800 days. Phase1D test adjusted for the new T1 cost.
**Date:** 2026-04-24
**Build state:** green; 125 unit tests across 21 files; Vite build clean.

---

## Phase 1D Implementation Plan

### Goal

Research, tool unlocks, inter-agent communication, multi-settlement support, HiveMind convergence view, and an endgame trigger. The player should see independent communities converge (or not) on similar prediction strategies as they progress the tech tree.

### Test criteria (spec)

1. Prediction accuracy measurably improves as agents unlock new tools.
2. Inter-settlement communication improves both communities.
3. The game reaches a natural endpoint (victory via omniscience).

### Architectural invariants (new to 1D)

- **`TechTree` is per-community.** 1D introduces multiple communities; each has its own tier progress. The shared knowledge base of v3C is deliberately deferred.
- **Dynamic Observation.** The `Observation` shape already has `unlockedTiers` and an `extensions` bag. 1D fills these in so learning brains (especially PPO and NN, which use the flat encoder) actually consume new senses. The encoder grows a few dims per tier but stays deterministic given the set of unlocked tiers.
- **Community as spawn unit.** `SimulationEngine` already iterates `this.communities`. Multi-settlement = just more Community instances at construction. Per-community brain-mix is a config extension that the engine maps to the existing spawn path.
- **Endgame is an engine concern.** Victory fires the existing `game_over` event with a new `reason: 'victory'`. The summary UI paints it with a different headline.

### Execution order

1. `Research.ts` — TechTree model and `ResearchLog` (per-community tier + tier-progress map). Pure data + per-tick progress accumulator. Tests.
2. Engine integration: research action side-effect (requires being on a research-building tile OR a new "camp" for early tiers) accrues progress; on threshold → tier unlock + event.
3. Tier → Observation widening: `encodeObservation` varies output length by agent's community's unlocked tiers; a `communityOf(agent)` helper lives on the engine.
4. `share_observation` action. ObservationRelay at community level. Tier 4 unlock enables it.
5. Multi-settlement: `GameConfig` grows `settlements: SettlementConfig[]` (optional; if absent, 1 default community). Engine iterates and spawns each with its own brain mix + centre.
6. HiveMindView: dashboard section rendering per-community skill curves + tech tier + strategy snapshot.
7. Endgame: victory predicate = every community has Tier 6 + brier-mean ≤ threshold. Fires game_over.
8. Tests, docs, tag `v0.1-phase1d`.

## What Has Been Completed

### Docs & repo hygiene
- [x] Docs relocated into `docs/` to match CLAUDE.md
- [x] `.claude/settings.local.json` ignored
- [x] Phase 1A plan recorded in MEMORY.md (this section now reflects completion)

### Scaffold
- [x] `package.json`, `tsconfig.json` (strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`), `vite.config.ts`, `vitest.config.ts`, `index.html`, `src/main.ts`
- [x] Dependencies installed: `phaser`, `typescript`, `vite`, `vitest`, `@types/node`
- [x] `src/{config,simulation,brains,scenes,ui,data,utils}/` with barrel exports
- [x] `tests/`, `public/assets/` created
- [x] `@/*` path alias resolved in Vite, Vitest, and tsc

### Simulation (no Phaser imports)
- [x] `config/GameConfig.ts` + `defaults.ts` — full configuration surface with reserved fields for later phases
- [x] `simulation/EventBus.ts` — typed discriminated-union pub/sub, error-isolated dispatch, mid-dispatch unsubscribe safe
- [x] `simulation/Season.ts` — seasonAtTick / yearAtTick / yearFraction / gameDayAtTick
- [x] `simulation/Terrain.ts` — TerrainType + helpers
- [x] `simulation/World.ts` — 64×64 grid with fBm elevation + moisture classified into 5 terrain types
- [x] `simulation/WeatherTypes.ts` — shared shapes (TileWeather, RegionalWeather, ExtremeEventKind, WeatherPrediction stub)
- [x] `simulation/WeatherProvider.ts` — swap-in interface (ERA5 lands here in v2C)
- [x] `simulation/ProceduralWeatherProvider.ts` — AR(1) regional state (z500, temp, humidity, pressure) + advecting fBm local anomaly + emergent extreme events
- [x] `simulation/SimulationEngine.ts` — tick loop, real-time and stepTicks modes, speed control, JSON snapshot, event emission order (tick → season_change → weather_update → extreme_weather)

### Utils
- [x] `utils/prng.ts` — Mulberry32, combineSeeds, hashInt, forkable streams
- [x] `utils/math.ts` — clamp / lerp / smoothstep / remap / mean / stddev / percentile
- [x] `utils/noise.ts` — 2D value noise + fBm
- [x] `utils/grid.ts` — `Grid<T>`, `FloatGrid`, `ReadonlyGrid<T>` view

### Renderer
- [x] `scenes/BootScene.ts`, `MenuScene.ts` (both forward to GameScene in 1A)
- [x] `scenes/GameScene.ts` — terrain painted once, per-frame weather overlay (warm/cool tint, cloud shadow, rain dots, wind-arrow field), HUD text
- [x] `scenes/palette.ts` — placeholder colour palette

### UI
- [x] `ui/styles.ts` — shared panel CSS, injected once
- [x] `ui/SpeedControls.ts` — Pause / 1× / 5× / 20× / Max; subscribes to `speed_change`
- [x] `ui/WeatherPanel.ts` — live regional readout + SVG sparkline (temperature + precipitation) + active extreme-event list

### Tests (44 passing)
- [x] `tests/prng.test.ts` — determinism, bounds, Gaussian moments, fork independence, combineSeeds
- [x] `tests/Season.test.ts` — calendar wrapping, rollover, yearFraction monotonicity
- [x] `tests/EventBus.test.ts` — typed dispatch, unsubscribe, onAny, error isolation, mid-dispatch unsubscribe
- [x] `tests/World.test.ts` — deterministic generation, terrain distribution sanity, bounds, non-square rejection
- [x] `tests/ProceduralWeatherProvider.test.ts` — summer > winter, day-to-day AR(1) autocorrelation > 0.5, seed determinism, tick-to-tick change, extreme events occur, rate=0 disables them, tile/view consistency
- [x] `tests/SimulationEngine.test.ts` — start state, pause, stepTicks, event emission, full-year rollover, determinism, speed timing, capped max, speed_change events, JSON snapshot round-trip, seed-mismatch rejection, mode rejection

### Living docs
- [x] `docs/ARCHITECTURE.md` populated with real module map, interfaces, data flow, deps, deviations
- [x] `docs/DECISIONS.md` extended with procedural-vs-ERA5, weather file split, AR(1) rationale, emergent extreme events, terrain v1 scope, DOM UI, tick cadence, strict tsconfig
- [x] `docs/MEMORY.md` updated (this file)

## What Is In Progress

_Nothing — UX pass complete and tagged. Phase 1D is paused until the user resumes._

## What Is Blocked

_Nothing._

## What To Pick Up Next (Phase 1D preview)

Per spec "Phase 1D":
1. TechTree module with tier progression and per-tier observation widening.
2. Research building + research actions.
3. Multi-settlement support via multiple Community instances.
4. Agent-to-agent communication (tier 4): structured observation exchange.
5. HiveMindView dashboard — cross-community convergence.
6. Endgame detection and summary screen.
7. Tool unlocks that genuinely widen the Observation vector (barometer, hygrometer, etc.) — exercising the "dynamic observation length" invariant.

---

## Phase 1C Implementation Plan

### Goal

Replace the rule-based baseline with five brain types running side by side, all behind the already-stable `BrainInterface`. Agents start out worse than the rule baseline and improve over time. Every brain produces a prediction every tick. The player can compare brain performance live.

### Test criteria (spec)

1. Learning agents outperform the rule-based baseline over time (lower T-MAE, lower Brier, higher survival).
2. Q-values / policy distributions visibly change in the inspector as agents learn.
3. Different brain types develop different strategies.

### Architectural invariants (new to 1C)

- **`BrainFactory`** is the only constructor call site for brains outside tests. It dispatches on `config.brains.defaultBrainType` for fresh agents and on `BrainSerialisedState.kind` for load-from-save. This unblocks the agent round-trip path in `SimulationEngine.loadFullState`.
- **Tensor library.** PPO and NN use a small hand-rolled MLP implementation in `brains/nn/Mlp.ts` — deterministic, seed-controlled, pure TS, no tfjs dependency in the bundle. Architecture stays MLP(obs → 64 → 64 → out). Rationale in DECISIONS.md.
- **Observation encoding.** Every learning brain shares a single `encodeObservation(obs)` that produces a fixed-length `Float32Array`. The length is the observation-vector dimension; it is stable for 1C and widens in 1D as tech tiers unlock. All learning code references this single encoder.
- **Action canon.** A fixed-order list of "canonical actions" drives the action-dim for policy outputs and Q-tables. At decision time the brain selects among the canonical actions but must clip to the `available` set passed in. A canonical action not in `available` is selected in fallback priority order.
- **Reward function.** Lives in `simulation/Reward.ts` (extracted from SimulationEngine.computeReward). Survival-outcome focused per spec 5.3: +need deltas weighted, +prediction accuracy, -death. Shared by every learning brain so cross-brain comparisons are fair.
- **Training cadence.** Per-agent brains train every tick (Q, NN supervised) or every N ticks (PPO rollout, evolutionary generation). Exact N configurable via `config.brains.training`.
- **Safety of tfjs-free PPO/NN.** An MLP at 64-64 hidden is ~10k params, forward+backward is a handful of matrix ops — trivially hand-written in TS. Avoids a 1 MB bundle bump.

### New config surface

```
brains: {
  defaultBrainType: BrainType;
  perCommunity?: Readonly<Record<string, BrainType>>;
  training: {
    ppoRolloutTicks: number;       // default 32
    ppoBatchEpochs: number;         // default 4
    evolutionaryGenerationTicks: number; // default 240
    nnTrainEveryNTicks: number;     // default 1
  };
}
```

### New events

- `brain_learned` `{ agentId, brainType, lossOrDelta }` — optional, emitted when a brain's internals change non-trivially. Inspector uses this to flash learning indicators.
- `brain_generation` `{ communityId, brainType, generation, bestFitness }` — Evolutionary only, on generation boundaries.

### Execution order (committed incrementally)

1. **Reward module + `encodeObservation` helper** — `simulation/Reward.ts` and `brains/encoding.ts`. Pure functions; unit-tested. Commit: `1c/brains: reward + observation encoder`.
2. **Mlp module** — `brains/nn/Mlp.ts` with `Mlp.forward(x)`, `Mlp.backwardSgd(target, x, activations, lr)`, init from seed. No TF.js. Tested: forward shape, gradient descent reduces MSE on a toy problem. Commit: `1c/brains: hand-rolled MLP`.
3. **BrainFactory** — `brains/BrainFactory.ts` with `createBrain(type, rng, config)` and `deserializeBrain(snapshot, rng, config)`. SimulationEngine switches over to this for both construction and restore. Unblocks agent round-trip. Commit: `1c/brains: BrainFactory and engine agent round-trip`.
4. **QLearningBrain** — tabular Q with discretised state, epsilon-greedy, per-tick Bellman update. Inspection: sample Q-value rows for the current state. Commit: `1c/brains: tabular Q-learning`.
5. **NeuralNetBrain** — NN supervised forecaster (predicts next-tick weather), actions chosen by a rule-based policy that consults the prediction for shelter timing and planting decisions. Commit: `1c/brains: supervised weather NN`.
6. **EvolutionaryBrain + EvolutionaryPopulation** — per-agent genome (linear policy, obs_dim × action_dim). `EvolutionaryPopulation` at the community level runs generation steps (tournament + Gaussian mutation) every N ticks. Commit: `1c/brains: evolutionary policies`.
7. **PPOBrain** — actor-critic MLP with clipped surrogate objective. Buffer rollouts for N ticks, then do K mini-epochs of PPO updates. Commit: `1c/brains: PPO actor-critic`.
8. **Inspector detail panels** — per-brain detail rendering inside `AgentInspector`. Q-table slice for Q-learning, policy probability bars for PPO, prediction-vs-actual time series for NN, fitness / genome summary for Evolutionary. Commit: `1c/ui: per-brain inspector panels`.
9. **Brain comparison dashboard** — DOM panel listing each brain type active in the sim with running skill (T-MAE, Brier), survival rate, recent mean reward. Subscribes to the EventBus. Commit: `1c/ui: brain comparison dashboard`.
10. **Tests** — Q-learning converges on a toy 2-state world; MLP gradient descent reduces loss; NN beats persistence on a synthetic weather sequence after enough training; evolutionary population improves fitness over generations; BrainFactory round-trips every type. Commit: `1c/tests: learning brain coverage`.
11. **Docs sweep + `v0.1-phase1c` tag.** Commit: `1c/docs: end-of-phase sweep`.

### Reward shaping (spec 5.3)

Do not reward specific behaviours (using tools, sheltering). Reward outcomes:
- +weighted need deltas (food, water, warmth — strong; energy — lighter; health — strongest)
- +small per-tick survival bonus
- +prediction-accuracy bonus (1 − Brier) scaled small so it does not dominate survival
- -1 on death

### Brain-type goals (1C)

- **Q-learning:** tabular, inspectable. Should learn clear state-action preferences (e.g. "food critical on grassland → eat").
- **Neural net:** forecasting accuracy. Actions chosen by a thin rule wrapper so predictions translate to decisions.
- **Evolutionary:** population-level learning with no gradient. Good contrast to PPO.
- **PPO:** the heavyweight. Should eventually dominate but takes longer to converge.
- **Rule-based:** unchanged; the baseline everyone is measured against.

---

## Phase 1B Implementation Plan

### Goal

Living agents survive on the terrain and react to weather. Rule-based brains only (the baseline). Every agent predicts next-tick weather and is scored against reality. Every action emits on the EventBus. Crops, buildings, and communities have working abstractions — even if only one of each exists to start.

### Test criteria (spec)

1. Agents survive longer in mild weather than extreme.
2. Agents cluster near resources (water tiles, forest, fertile soil, houses).
3. Farming cycle works — plant in spring, grow through summer, harvest in autumn; frost in winter destroys unharvested crops.

### Architectural invariants (new to 1B)

- **Brains are swap-in.** `BrainInterface` is stable from 1B onward. 1C adds Q-learning/PPO/NN/Evolutionary behind the same interface.
- **`predict()` every tick.** Even the rule-based brain emits a `WeatherPrediction` for the next tick. A `PredictionTracker` scores it against reality one tick later and records the result. This is the v3 verification seedbed.
- **Agent action emission.** Every time an agent commits to an action, it emits `agent_action` through the EventBus. Downstream (event log, inspector, exporter) subscribe — the agent does not know who listens.
- **Memory stub.** `Agent.memory` is a typed reference to a `MemoryStore` with `append(entry)` and `recent(n)`. v1 uses a bounded ring buffer; v2A replaces the implementation in-place.
- **Community as owner.** Agents belong to a `Community`. 1D's multi-settlement support drops in by adding more Community instances. For 1B there is exactly one.
- **Buildings as a separate layer.** `BuildingLayer` tracks placement over the `World` grid; terrain is still immutable. Agents query the layer for shelter, wells, farms.
- **Population knob.** `config.population.startingPopulation` drives Agent spawn at SimulationEngine construction. Default moves from 0 to 12 (spec's "Small" preset lower bound).

### New events

- `agent_spawned` `{ agentId, communityId, archetype, brainType, x, y }`
- `agent_action` `{ agentId, action, x, y }` — every tick
- `agent_need_crossed` `{ agentId, need, direction: 'critical' | 'recovered' }`
- `agent_died` `{ agentId, cause: 'starvation' | 'exposure' | 'dehydration' | 'health' }`
- `agent_prediction_scored` `{ agentId, forTick, error, brierComponent }`
- `crop_planted` / `crop_harvested` / `crop_lost` with reason
- `building_placed` / `building_demolished`

### Execution order (committed incrementally)

1. **Data: archetypes** — `src/data/archetypes.ts` with the five archetypes and per-trait numeric ranges. Pure data; testable. Commit: `1b/data: archetype presets`.
2. **BrainInterface + shared types** — `src/brains/BrainInterface.ts` defining `BrainInterface`, `Observation`, `Action`, `BrainInspectionData`, `BrainType` (already in config), `WeatherPrediction` re-export from simulation. Commit: `1b/brains: brain interface and shared types`.
3. **PredictionTracker** — `src/simulation/PredictionTracker.ts` — holds pending predictions keyed by (agentId, forTick), matches them against regional reality one tick later, emits `agent_prediction_scored`. Commit: `1b/sim: prediction tracker`.
4. **Agent** — `src/simulation/Agent.ts` with five needs (food, warmth, health, water, energy in [0,1]), archetype-derived traits, memory stub, brain property. Per-tick update: depletion based on weather and activity, replenishment from actions, crossed-threshold events, death. Commit: `1b/sim: agent with five needs and memory stub`.
5. **Community** — `src/simulation/Community.ts` — id, agents list, shared resource pool (wood, food, water), spawn location. Commit: `1b/sim: community abstraction`.
6. **BuildingLayer** — `src/simulation/Buildings.ts` with `Building` union (house, farm, storage, well), placement rules (farm only on fertile soil, well only near water), capacity, serialisation. Commit: `1b/sim: buildings layer`.
7. **Crops** — `src/simulation/Crops.ts` — one generic crop, growth stages tied to season + temperature band + water access, yield on harvest, kill conditions (frost, drought, storm). Commit: `1b/sim: crop planting and growth`.
8. **RuleBasedBrain** — `src/brains/RuleBasedBrain.ts` implementing `BrainInterface`. Action priorities: critical-need actions > shelter in storms > plant/harvest in season > gather > wander. `predict()`: "tomorrow looks like today" Markov baseline, adjusted by z500 sign if visible. Commit: `1b/brains: rule-based baseline brain`.
9. **SimulationEngine integration** — spawn agents from config into the single default community at construction, run the per-agent tick sequence (observe → predict → decide → act → learn → deplete), include agents in `getFullState()`. Commit: `1b/sim: engine runs agents`.
10. **Renderer** — draw agents as small coloured circles (colour = archetype, ring = critical-need warning), buildings as outlined squares. Click-to-select on agents; selected agent highlighted. Commit: `1b/render: agents and buildings sprites`.
11. **AgentInspector UI** — DOM panel that appears when an agent is selected: needs bars, trait values, archetype, brain type, current action, most recent 10 memory entries, recent prediction accuracy. Commit: `1b/ui: agent inspector`.
12. **Tests** — Vitest:
    - Archetype trait ranges respected
    - Agent need depletion/replenishment arithmetic
    - Agent death conditions
    - Community construction and agent membership
    - Crop full lifecycle, frost kill, drought kill
    - Building placement rules
    - PredictionTracker scoring
    - RuleBasedBrain acts plausibly (e.g. seeks shelter when warmth critical)
    - SimulationEngine: agents actually tick, emit events, die under sustained extreme weather, survive in mild weather
    Commit: `1b/tests: 1B coverage`.
13. **Docs sweep + tag `v0.1-phase1b`** — ARCHITECTURE, DECISIONS, MEMORY. Commit: `1b/docs: end-of-phase sweep`.

### Sprite strategy

Placeholders: small filled circles per agent (archetype colour + health ring). Outlined squares for buildings. All drawn as Phaser `Graphics` and (for agents) baked to per-archetype textures so each agent is a single `Image` draw. Real sprites arrive when someone picks an asset pack or generates them.

### Reference mapping (spec Section 5)

- Needs/health: Mountaincore `HappinessComponent`, `HungerComponent`, `BodyComponent` — simplify from ~10 to 5 needs.
- Action selection: Mountaincore GOAP as a mental model, but we implement a priority-queue rule brain rather than a planner. Planners arrive in 1C as the learned brains.
- Settler behaviour state machine: Mountaincore `entities/behaviour/creature/` — state transitions (working / resting / sheltering / moving).
- Farming: Mountaincore crop system, stripped to one crop with growth/yield/kill rules.
- Building placement: Mountaincore `rooms/` — placement validation, but no rooms (just tiles).
- Perception: Stanford `perceive.py` — Tier-0 senses (nearby tiles + own body) only; tiers unlock in 1D.


## Bugs, Gotchas & Unexpected Findings

- **Season rollover timing:** a full year at `ticksPerDay * daysPerSeason * 4` ticks does *not* include the winter→spring transition — that fires on the *next* tick. Tests should advance N+1 when validating all four transitions.
- **TypeScript class gotcha:** a method and field with the same name (`regional` as both field and method) is a compile error, not a shadow.
- **Operator precedence bug:** `clamp01(a + b + c < 0 ? x : 0)` is the ternary inside the clamp, not what I meant. Broke out into a named variable.
- **Passive health recovery masks direct death injection.** Setting `agent.needs.health = 0` then calling `tick()` in mild weather does *not* kill the agent — the passive tick adds +0.01 recovery before the death check runs. Use `needs.food = 0` instead (clamp01 keeps it there under the baseline drain). Fixed in Community.test.ts.
- **Rule-based baseline does not goal-seek.** The 1B brain only opportunistically gathers when a gather action is on the current tile, so agents can starve even in mild weather if they do not wander onto a food tile in time. Mitigated by lowering drain rates and raising starting inventory; proper fix is learned brains in 1C.
- **Default config now spawns agents.** `loadFullState` rejects snapshots containing agents until 1C's BrainFactory lands. Tests that exercise loadFullState should use a zero-pop config.
- **Dev-only vulnerabilities:** `npm audit` flags 5 moderate severities in esbuild's dev-server CORS handling. Fix requires vitest 4.x breaking upgrade. Not blocking. Revisit before public deploy.
- **Weather tests are slow (~30s total):** 1–3 years of simulation at 32×32 tiles per test. Needed for statistical properties.
- **Rule-based brain needs resource hints to survive.** Without `Observation.nearby`, agents only gather when a gather action is on the current tile. They starve or dehydrate within ~10 in-game days because their random-walk never targets water. The 1C+ engine computes hints via an expanding-ring BFS up to 10 tiles.
- **Starter buildings are mandatory.** If a community spawns with no houses, agents can't seek_shelter and die of exposure under typical spring weather. The engine now seeds every new community with two houses, a storage, and a well.
- **MLP shadow buffers.** `Mlp.backwardFromOutputGrad` reads `h1` and `h2` set by the most recent `forward()`. Always `forward(x)` immediately before calling `backwardFromOutputGrad(x, ...)` — otherwise the gradients are wrong for the sample you think you're training on. PPO's inner loop re-runs forward per-sample for this reason.
- **`agent_action` firing rate.** Every living agent emits one `agent_action` per tick. At 12 agents × 20 ticks/sec at 20x speed that's 240 events/sec. Handlers should be light; expensive work (e.g. per-action statistics) belongs on throttled subscribers or aggregate tick handlers.

## Session Log

| Date | Phase | Summary | Key Files Changed |
|------|-------|---------|-------------------|
| — | Pre-dev | Spec and docs created | SPEC.md, CLAUDE.md, MEMORY.md, ARCHITECTURE.md, DECISIONS.md |
| 2026-04-24 | 1A | Docs into `docs/`, scaffold, config, EventBus, Season, utils, World, weather, engine, renderer, UI, tests, docs sweep | ~30 files; 44 tests green; build clean |
| 2026-04-24 | refactor | Configurable grid size (small/medium/large presets) + viewport culling + RenderTexture terrain + camera pan/zoom | GameConfig, defaults, World, GameScene; 47 tests green |
| 2026-04-24 | 1B | Archetypes, BrainInterface, PredictionTracker, Agent + Memory, Community, Buildings, Crops, RuleBasedBrain, engine integration, agents + buildings rendering, click-select, AgentInspector, tuning, tests, docs | ~25 new files; 91 tests green; v0.1-phase1b tag |
| 2026-04-24 | gameplay | Resource hints, starter buildings, warmth softening, game_over event, restart overlay, agent visibility, death tally | Observation, SimulationEngine, Agent, EventBus, GameScene, GameOverOverlay; 93 tests green |
| 2026-04-24 | 1C | Reward + encoder + action canon + MLP + Q-learning + NN + Evolutionary + PPO + BrainFactory + agent round-trip + inspector detail + BrainComparison | ~13 new files; 105 tests green; v0.1-phase1c tag |
| 2026-04-24 | UX pass | Start screen + persistent HUD + roster sidebar + analytics + toolbar + improved game-over. Seasonal rule brain with autumn build + winter drift-home. Bigger buildings with kind-specific icons; archetype-shaped agents. Agent names. 4 starter houses. | ~8 new UI modules; 106 tests green; v0.1-ux-pass tag |
| 2026-04-24 | UX 2 | Full design redesign: dock-grid shell with collapsible rails + Phaser canvas resize bridge. Observatory aesthetic (Cormorant / Manrope / IBM Plex Mono, brass/ink palette). Atmospheric start screen with drifting clouds + brain-mix sliders. Rich game-over report with biographies, brain table, population & skill curves, JSON export. Weather screen effects (rain streaks, heatwave wash, frost vignette) + narrative banners. Sortable compact roster with archetype glyphs. `engine.forceEnd()` + End & Summarise toolbar button. Brain-mix allocation supported at engine spawn. | ~6 new/rewritten UI modules; styles.ts fully rewritten; 106 tests still green; v0.1-ux2 tag |
| 2026-04-24 | 1D | TechTree per-community with linear tier costs; research action + research building; dynamic Observation tiers + z500 unlock; Tier-4 shared-observation pool via extensions; multi-settlement support via `config.settlements`; HiveMindView dashboard section; victory condition (all communities Tier 6 + low Brier). | simulation/TechTree.ts, HiveMindView, engine wiring; 115 tests; v0.1-phase1d tag |
| 2026-04-24 | pixel/feel pass | Seven commits on top of the start-screen fix: (1) pixel-art terrain tiles + 2x-footprint building sprites + seasonal variants generated via CanvasTexture; (2) tiny humanoid villager sprites with two-frame walk and archetype body colour; (3) winter depth — wintersSurvived cold-tolerance bonus, indoor research while sheltering, curious-agent mild-day exception; (4) extreme weather impact — Building.condition, storm structural damage, heatwave/drought water drain, outdoor storm health hit, compound detection; (5) Valley Chronicle narrative system with toasts + dashboard log; (6) personality in behaviour — ResourceHints.peer, trait-tuned shelter threshold / drift / rest, inspector blurb; (7) start screen redesigned as Quick Play / Scenarios / Custom tabs with pixel-art valley hero scene per season. | scenes/pixelArt.ts + 8 new/rewritten UI modules; 115 tests; tags n/a (incremental on top of v0.1-phase1d) |
| 2026-04-25 | v2A commit 1 | MemoryStream. New `MemoryEntry` shape (weatherSnapshot, outcome, predictionAccuracy, importance, actionTaken, predictionMade, summary type). `MemoryStore.append` auto-fills importance via rule-based `scoreImportance` (survival/extreme weather/tech-unlocks → 0.9+; routine → 0.1). New `retrieve(currentTick, snapshot, k)` returns top-K by recency+importance+relevance. New `compress(tick)` folds old low-importance runs into 'summary' entries. 500-entry cap (was 120). Engine calls compress every 100 ticks and attaches top-5 retrieved memories to Observation. Inspector Memory tab gains filter chips + sort toggle + per-entry importance pip. 5 new tests. | simulation/Memory.ts (rewrite), brains/BrainInterface.ts (Observation.retrievedMemories), simulation/SimulationEngine.ts, ui/AgentInspector.ts, ui/styles.ts, tests/MemoryStream.test.ts (new); 157 tests green |
| 2026-04-25 | sweep4 commit 8 | UI/UX consistency sweep. AgentInspector apprentice badge now gates on `isApprentice(currentTick)` so it disappears when warmup ends (no more "Apprentice" sticking around at step 13k). Brass scrollbar styling applied broadly via `.nv-shell *`, `.nv-gameover-scrim *`, `.nv-hub-scrim *`, `.nv-start-scrim *` — every scrollable panel is observatory-themed, no system chrome anywhere. Speed buttons (1×/2×/3×/5×/10×/20×/50×) verified clean. Research progress display floored throughout (TechTreePanel + IndoorHubScene). | ui/AgentInspector.ts (renderBrain takes currentTick, badge gated on isApprentice), ui/styles.ts (global brass scrollbars); 152 tests green; Vite build clean |
| 2026-04-25 | sweep4 commit 7 | Indoor hub polish. Camera switched to cover-fit (`Math.max` instead of `Math.min`) so the hub fills the full viewport without dark letterboxing. Notice board popup leads with 6 most-recent Chronicle entries (day-stamped, Cormorant italic) followed by the shared weather readings. main.ts registers `chronicle` in Phaser registry so IndoorHubScene can read it. CSS additions for `nv-hub-chronicle-list` + `nv-hub-section-label`. | scenes/IndoorHubScene.ts (positionCamera + renderNoticeContent), main.ts, ui/styles.ts; 152 tests green |
| 2026-04-25 | sweep4 commit 6 | Live analytics dashboard. New `AnalyticsPanel.ts` collects daily samples and renders three SVG views: composite skill over time with vertical tier-unlock markers (brass dashed) + node labels; per-variable error overlay (T-MAE/Precip/Wind/Pressure) with each line fading in only once its instrument unlocks; survival timeline (one bar per agent, brain-type colour, cause icon). Mounted in the Dashboard rail as "Run analytics" — accessible during gameplay. Brass-themed CSS (`nv-analytics-*`). | ui/AnalyticsPanel.ts (new), ui/Dashboard.ts, ui/index.ts, ui/styles.ts; 152 tests green |
| 2026-04-25 | sweep4 commit 5 | Tier unlock celebrations rebuilt. Pixel-art instrument illustration (instrumentSprite scaled 96px, image-rendering: pixelated, brass drop-shadow). Node-aware overlay metadata. Expandable Learn more disclosure with history blurb per node (HISTORY_FOR_NODE table). Composite skill before/after estimate via projectedComposite() heuristic. Full-viewport `position: fixed` scrim so nothing bleeds through. Brass-themed custom scrollbar on .nv-hub-panel replaces system chrome. | scenes/IndoorHubScene.ts (illustration, history, projection helpers, node-aware open), ui/styles.ts (.nv-hub-celebration fixed pos, .nv-hub-illustration, .nv-hub-skill-row, .nv-hub-history, custom scrollbars); 152 tests green |
| 2026-04-25 | sweep4 commit 4 | Composite skill primary + unique branch labels. Chronicle's tech_unlocked detector reads `NODE_META[ev.node]` so communication and circulation render distinct lines (was both pulling tier-5 = circulation). GameOverOverlay milestones use a node-keyed label table — "Communication networks unlocked" vs "Circulation charts unlocked". Analytics dashboard now shows Forecast skill (composite %) above T-MAE °C as the primary headline metric. | ui/Chronicle.ts, ui/GameOverOverlay.ts, ui/Analytics.ts; 152 tests green |
| 2026-04-25 | sweep4 commit 3 | Aggressive survival instincts. Emergency thresholds raised (food/water 0.15→0.20, health 0.20→0.30, warmth 0.12→0.20). New seasonal instinct: winter + warmth<0.5 outdoors forces seek_shelter. New night instinct: non-summer night, no urgent needs, outdoors → seek_shelter. New energy instinct: indoors and energy<0.20 → rest. Override applies permanently to all brain types. activityNote tags "instinct:" alongside "emergency:" — research-note-setter preserves both. New survival test asserts ≥50% survival for q_learning/ppo/evolutionary through a winter scenario. | simulation/SimulationEngine.ts (`emergencyOverride` rewrite + season passthrough), tests/Apprenticeship.test.ts; 152 tests green |
| 2026-04-25 | sweep4 commit 2 | Warmup teaches actions, not predictions. Engine clarified: observe + predict always run on the real brain even mid-warmup; only `decideAction` goes through the mentor. NN brain's `learn()` gates supervised MLP training on the same tier set the engine uses for observations — no more training-against-zero at Tier 0; humidity/wind/precip targets only feed in when their tiers are unlocked. New `Apprenticeship` test asserts post-warmup q_learning T-MAE > 2.5°C while still at Tier 0. | simulation/SimulationEngine.ts, brains/NeuralNetBrain.ts, tests/Apprenticeship.test.ts; 151 tests green |
| 2026-04-25 | sweep4 commit 1 | Tier-0 prediction floor. `FeelsLikeBin` widened to 5 integer bins (freezing/cold/mild/warm/hot, 0..4). New `feelsLikeFromTempC` classifier in tierAwarePredict. Bin centres recalibrated (-10/5/7/28/32) so a 7-day Tier-0 forecast averages ~3-4°C T-MAE — above the previous 2°C floor. NeuralNetBrain now forces bin-centre forecast at Tier 0 instead of using its MLP output. New cross-brain Tier-0 parity test asserts no brain has more than 2°C advantage over rule-based pre-thermometer. RuleBasedBrain mildWinter check + QLearning state-bucketing updated for new bin scheme. | brains/BrainInterface.ts, brains/tierAwarePredict.ts, brains/RuleBasedBrain.ts, brains/QLearningBrain.ts, brains/NeuralNetBrain.ts, brains/encoding.ts, brains/index.ts, simulation/SimulationEngine.ts, tests/Tier0Gating.test.ts, tests/RuleBasedBrain.test.ts, tests/QLearningBrain.test.ts, tests/BrainFactory.test.ts; 150 tests green |
| 2026-04-24 | sweep3 commit 8 | Visual polish. New `GameScene.drawWinterBreath()` paints small white puffs above outdoor agents in winter (sheltered agents suppressed, phase per agent id so they don't all puff at once). `Instruments.findFreeTileNear` starts ring search at r=2 (was r=1), MAX_R 5→7, rejects tiles within 1 step of an already-placed instrument in the same pass → instruments fan out with breathing room. Earlier passes verified: spring flowers 1/64, rain alpha 0.26 + 3-in-4 skip, autumn amber palette, building roof snow in winter, TechTreePanel Math.floor on progress ticks. | scenes/GameScene.ts, simulation/Instruments.ts; 149 tests green; Vite build clean |
| 2026-04-24 | sweep3 commit 7 | Emergency survival overrides. New `emergencyOverride(agent, available, obs)` helper in SimulationEngine — runs after brain/mentor chooses an action, replaces it if the agent is on the brink of a preventable death (food<0.15 with food in hand, water<0.15 with water in hand, health<0.2 with shelter reachable, warmth<0.12 with shelter reachable). Tags `activityNote` with "emergency: ..." for the inspector. Indoor-research note-setter preserves emergency tags. | simulation/SimulationEngine.ts, tests/EmergencyOverride.test.ts (new); 149 tests green |
| 2026-04-24 | sweep3 commit 6 | Instrument proliferation. New `InstrumentLayer.placeSatellites(seed, tick, communityId, unlockedKinds, count)` — picks deterministic random angles+radii around the research building and drops extra copies of already-unlocked kinds. Engine wires it into the tech_unlocked listener for T4+ (2 satellites per unlock). Chronicle fires per satellite. | simulation/Instruments.ts, simulation/SimulationEngine.ts; 145 tests green |
| 2026-04-24 | sweep3 commit 5 | Indoor hub improvements. Canvas 400×260→560×320; camera background #2c2a22 (stone) instead of deep ink to blend letterboxing. Station centres/slots resized to fit. Baked-in wooden plaques with a 3×5 pixel-glyph renderer replace most Phaser floating text (Study / Workshop / Stores / Bench). Stationary-station activity bobs — per-station amplitudes/frequencies (reading nod, hammering bob, warming-hands sway, etc.). New `wallInstrumentLayer` paints unlocked instruments along the top wall as tech nodes unlock. Chronicle ticker deferred. | scenes/IndoorHubScene.ts; 145 tests green |
| 2026-04-24 | sweep3 commit 4 | Branching tech tree. Nodes replace linear tiers; `ResearchLog` stores `unlocked: Set<TechNode>`, `currentGoal`, `progressTicks`. Node graph enforces AND-prereqs (station=precipwind+barometer, omniscience=communication+circulation). Legacy `currentTier` is a getter over the highest contiguous-tier node. `tech_unlocked` event carries `node`. `INSTRUMENTS_BY_NODE` separates communication's signal tower from circulation's observatory+radar. Observation tier gating is now node-keyed per-field. `share_observation` gated by `communication` node, not tier 4. Victory requires `omniscience` unlocked. TechTreePanel rewritten with branch rows + Y-junction styling. | simulation/TechTree.ts (rewrite), simulation/Instruments.ts, simulation/SimulationEngine.ts, simulation/EventBus.ts, ui/TechTreePanel.ts (rewrite), ui/styles.ts, tests/TechTreeBranching.test.ts (new), tests/Phase1D.test.ts, tests/Tier0Gating.test.ts; 145 tests green |
| 2026-04-24 | sweep3 commit 3 | Research pathways. Indoor passive research is year-round (0.15 tick, 0.3 in winter). New `read_instrument` action (side-effect 0.3 research) — available when on an instrument tile. Rule-based brain grows Rule 2c′ to take readings when safe. Action type widened; Agent.applyAction records intent; side-effects fire in SimulationEngine. | config/GameConfig (none), simulation/SimulationEngine.ts, simulation/Agent.ts, brains/BrainInterface.ts, brains/RuleBasedBrain.ts; 137 tests green |
| 2026-04-24 | sweep3 commit 2 | Multi-metric forecast verification. `WeatherPrediction` grows optional wind/pressure/humidity fields. `PredictionTracker` scores every predicted variable with per-metric sample counts and emits a composite skill (normalised accuracies averaged across components the brain actually forecast). `tierAwarePersistenceForecast` populates each optional field at its tier gate. RuleBasedBrain returns matching tier-gated fields. NN brain plumbs its MLP wind/humidity outputs into WeatherPrediction. BrainComparison + HiveMindView + Markdown export + AgentInspector now surface "Skill %" (composite) alongside the per-variable errors. Engine victory predicate switched from `brier < 0.1` to `composite ≥ 0.80`. New tracker tests for wind/pressure/humidity scoring + sparse-component composite. | simulation/WeatherTypes.ts, simulation/PredictionTracker.ts, simulation/SimulationEngine.ts, brains/tierAwarePredict.ts, brains/RuleBasedBrain.ts, brains/NeuralNetBrain.ts, ui/BrainComparison.ts, ui/AgentInspector.ts, ui/HiveMindView.ts, ui/Chronicle.ts, ui/GameOverOverlay.ts, tests/PredictionTracker.test.ts; 137 tests green |
| 2026-04-24 | sweep3 commit 1 | Rule-based prediction parity. New `brains/tierAwarePredict.ts` exports `feelsLikeCentre` + `tierAwarePersistenceForecast`. Q-learning, PPO, Evolutionary brains all use the helper — at Tier 0 their forecasts fall back to the feelsLike bin centre instead of reading the zeroed numerical slot. RuleBasedBrain imports the shared `feelsLikeCentre` (removes its inline duplicate). New Tier0Gating test: rule-based and q_learning T-MAE within 2°C after 60 ticks at Tier 0. | brains/tierAwarePredict.ts (new), brains/QLearningBrain.ts, brains/PPOBrain.ts, brains/EvolutionaryBrain.ts, brains/RuleBasedBrain.ts, tests/Tier0Gating.test.ts; 135 tests green |
| 2026-04-24 | sweep2 commit 8 | Physical instruments. New `simulation/Instruments.ts` (InstrumentLayer), `instrument_placed` EventBus event. Engine subscribes to `tech_unlocked` and places tier-appropriate sprites near the community's research building: T1 thermometer+rain_gauge, T2 anemometer(spin)+wind_vane, T3 barometer+hygrometer, T4 Stevenson_screen+signal_tower, T5 observatory+radar. `pixelArt.ts` grows `instrumentSprite(kind, frame)` (18×18 per kind). GameScene tracks hovered instrument id and paints a DOM tooltip (`.nv-instrument-tip`) showing live reading or "Not yet calibrated" when tier < instrument.tier. Chronicle detector adds a unique line per instrument kind. Snapshot grows optional `instruments` field; loadFullState restores. 3 new tests. | simulation/Instruments.ts (new), simulation/SimulationEngine.ts, simulation/EventBus.ts, simulation/index.ts, scenes/pixelArt.ts, scenes/GameScene.ts, ui/Chronicle.ts, ui/styles.ts, tests/Instruments.test.ts; 134 tests green |
| 2026-04-24 | sweep2 commit 7 | Indoor hub top-down redesign. Full rewrite of IndoorHubScene with 400×260 floor plan (wooden planks + stone walls), 6 clickable stations (Study / Chronicle / Workshop / Hearth / Stores / Bench), top-down furniture sprites, agents walking smoothly between slots via interpolation. Hover highlight + DOM info panels (tech tree + progress, shared obs, inventories, warmth, building conditions, resting roster). `tech_unlocked` fires a pausable celebration overlay that sets engine speed=paused, waits for resume (click / Enter / Esc), restores prior speed. `IndoorHubScene` loses old side-view baked canvas code; `weatherGlyph` / `villagerSpriteLarge` / `INTERIOR_STATIONS` still exported but the hub uses its own layout. | scenes/IndoorHubScene.ts (rewrite), ui/styles.ts (nv-hub-* panel styles + celebration); 131 tests green |
| 2026-04-24 | sweep2 commit 6 | `.nv-rail` → `position: absolute; inset: 0;` so the rail fills its grid area and `.nv-rail-body { flex: 1; overflow-y: auto; }` finally gets a bounded height. Roster (left) and Dashboard (right) now scroll independently; the canvas stays unaffected. Inspector section already hides when no agent selected (previous commit) and has `position: relative` for the close button. | ui/styles.ts; 131 tests green |
| 2026-04-24 | sweep2 commit 5 | Seasonal visual polish. Spring flower density 1/32→1/64 tiles. Rain alpha 0.38→0.26, dotSize 0.18→0.15, 3-in-4 hash skip for light precip, full coverage only > 0.55. Winter forest gains bare-branch cross + diagonal twigs + snow-tips so trees read from above. Winter water tiles gain broader ice (scattered plates + top rime + shore crust edge band). | scenes/pixelArt.ts drawGrass flower, drawForest winter, drawWater winter; scenes/GameScene.ts drawWeatherOverlay rain; 131 tests green |
| 2026-04-24 | sweep2 commit 4 | Weather variability retune. Lower AR persistences, larger innovations (esp. pressure). Wider seasonal range (summer 23°C, winter 0°C, amplitude 13°C). Dry-regime filter: `DRY_BIAS = 0.32` shifts rainDrive down so dry days clamp precipitation to 0 entirely. p^1.25 shaping for intensity variation. Extreme thresholds loosened (storm 8.5 m/s + 0.55 precip, heatwave 26°C/2d, frost 0.5°C). Pressure target × -12 + sigma × 10 → stddev ~6 hPa. Tests verify 30% dry days, 18°C annual range, 5 hPa pressure stddev, 6 events / 3 years. | simulation/ProceduralWeatherProvider.ts, tests/WeatherVariability.test.ts (new); 131 tests green |
| 2026-04-24 | sweep2 commit 3 | Apprenticeship warmup extended. `defaults.brains.training.warmupDays` 30→60. Evolutionary constant 240→480 (2 generations). New `Agent.drainTaperUntilTick` adds a 30-day linear taper of the 0.7× drain multiplier (full-strength drain only after warmup + 30d). Tests verify the taper boundary and first-winter survival ≥50%. | config/defaults.ts, simulation/Agent.ts, simulation/SimulationEngine.ts, tests/Apprenticeship.test.ts; 127 tests green |
| 2026-04-24 | sweep2 commit 2 | Tech tree cost rebalance from playtest (T1 1800→500, T2 2700→400, T3 4000→900, T4 6000→1000, T5 9000→1400, T6 14000→1600). Targets ~250/450/900/1400/2000/2800 days cumulative. Phase1D test uses 550 research ticks to cross T1. | simulation/TechTree.ts, tests/Phase1D.test.ts; 125 tests green |
| 2026-04-24 | sweep2 commit 1 | Tier 0 observation gating — no numerical weather without instruments. `Observation.tier0Sense` added (feelsLike/isWet/isDay/seasonQuarter). Engine zeroes `localWeather.temperatureC` at Tier 0, precipitation+windSpeed at Tier 1, pressure at Tier 2, humidity at Tier 3, z500 at Tier 4 → values gate exactly where their instruments land on the tech tree. RuleBasedBrain.predict maps feelsLike to offset bin centres (-3/8/17/30°C) producing 2-5°C errors at Tier 0. Winter drift-home check uses tier0Sense. Q-learning stateKeyOf uses feelsLike bins at Tier 0. Encoding slots 22..24 added for qualitative senses (OBS_DIM 22→25). Tests: tier0 prediction centres, Tier 1 continuous, Tier 0 T-MAE > 2°C, persistence forecast updated, all BrainFactory / QLearning / RuleBased test fixtures carry tier0Sense. | brains/BrainInterface.ts, brains/encoding.ts, brains/QLearningBrain.ts, brains/RuleBasedBrain.ts, simulation/Agent.ts, simulation/SimulationEngine.ts, tests/Tier0Gating.test.ts (new), tests/RuleBasedBrain.test.ts, tests/BrainFactory.test.ts, tests/QLearningBrain.test.ts; 125 tests green |
| 2026-04-24 | polish commit 6 | Visual + UI sweep. (1) Autumn GRASS palette shifted amber/orange; (2) drawGrass flower density 1-in-8 → 1-in-32 (−75%); (3) rain alpha 0.75→0.38, dotSize 0.25→0.18, checkerboard skip (−50% tiles); (4) dry-soil tan overlay on `soilMoisture < 0.25`; (5) autumn leaf particle layer in GameScene; (6) `.nv-inspector` gains position relative so close button anchors; Dashboard hides inspector section entirely when no agent selected; (7) End & Summarise moved to HUD with a `onEndRun` callback (removed from floating toolbar); (8) BrainComparison inner h2 removed (was duplicating section title); (9) SimulationSpeed widened to 1x/2x/3x/5x/10x/20x/50x (+ paused + internal max); (10) shell areas and map host get `overflow: hidden` to prevent stray scrollbars; (11) Start-screen Quick Play distributes pop evenly across all 5 brain types via a shuffled round-robin. | src/config/GameConfig.ts, src/simulation/SimulationEngine.ts, src/simulation/ProceduralWeatherProvider.ts (soil moisture already in commit 3), src/scenes/pixelArt.ts, src/scenes/GameScene.ts, src/ui/SpeedControls.ts, src/ui/Hud.ts, src/ui/Dashboard.ts, src/ui/BrainComparison.ts, src/ui/StartScreen.ts, src/ui/styles.ts, src/main.ts; 121 tests green; Vite build clean |
| 2026-04-24 | polish commit 5 | Markdown Chronicle export. `GameOverOverlay` gains two export buttons side by side: Markdown (new — "The Valley of {seed}: A Chronicle" with summary paragraph, fallen with death day + skill, brain comparison table + analysis sentence, notable villagers split into longest-lived / best forecasters, milestones including tech tree unlocks, skill-evolution narrative paragraph) and JSON (unchanged). Notable villagers section now populated with top-3 longest-lived + top-3 best forecasters. Tech unlocks added to milestone stream. `notableVillagers()` + `summariseBrains()` helpers centralise the data. | ui/GameOverOverlay.ts (rewrite export functions + new sections), ui/styles.ts (section headings); 121 tests green |
| 2026-04-24 | polish commit 4 | Valley Chronicle overhaul. Each entry gains a `category` (weather / survival / research / social / daily). New detectors: weather-discovery (per-agent skill threshold; one-shot per agent per threshold), exploration records (new furthest-from-centre tile per community), coldest-winter-so-far with survivor count on winter→spring. Existing detectors gained 3–4 text variants picked deterministically from tick hash. observation_shared now names both agents ("Bram shares a reading with Kai…"). ChronicleLog gains filter chips (All / Weather / Survival / Research / Social / Daily). Capacity 200→300. | ui/Chronicle.ts (rewrite), ui/ChronicleLog.ts (filter chips), ui/styles.ts; 121 tests green |
| 2026-04-24 | polish commit 3 | Tech tree overhaul. TIER_COST_TICKS went exponential (1800/2700/4000/6000/9000/14000). Added `TIER_META` with name + instrument + grants + chronicle line per tier. Halved passive winter research rate (0.5→0.2). RuleBasedBrain.predict() now uses pressure at Tier 3, humidity at Tier 4, z500 at Tier 5 — visible skill jumps at unlocks. `soilMoistureView` added to WeatherProvider interface and implemented in ProceduralWeatherProvider as a bucket model (precipitation gains, temperature-driven evaporation loss). `TechTreePanel.ts` renders a vertical ladder of 6 tiers with lit pips + a breathing current-tier pip + progress bar. Chronicle picks up tier-unlock flavour from TIER_META. | simulation/TechTree.ts, simulation/WeatherProvider.ts, simulation/ProceduralWeatherProvider.ts, simulation/SimulationEngine.ts, brains/RuleBasedBrain.ts, ui/Chronicle.ts, ui/TechTreePanel.ts (new), ui/Dashboard.ts, ui/styles.ts, tests/Crops.test.ts, tests/Phase1D.test.ts; 121 tests green |
| 2026-04-24 | polish commit 2 | Imitation-learning warmup. `GameConfig.brains.training.warmupDays` (default 30). Each learning agent gets a `mentor: RuleBasedBrain` + `apprenticeUntilTick`. Engine uses mentor's decideAction during warmup while the real brain still observes, predicts, and trains. Evolutionary agents use 240 ticks (first-generation). Apprentice pip rendered in GameScene + IndoorHubScene; Cormorant-italic badge in inspector. Snapshot round-trip preserves apprenticeship state + wintersSurvived. | config/GameConfig.ts, config/defaults.ts, simulation/Agent.ts, simulation/SimulationEngine.ts, scenes/GameScene.ts, scenes/IndoorHubScene.ts, ui/AgentInspector.ts, ui/styles.ts, tests/Apprenticeship.test.ts (new); 121 tests green |
| 2026-04-24 | polish commit 1 | Indoor Hub View: parallel Phaser scene representing collective indoor life. Stone-wall+plank-floor interior with three arched windows, station-specific furniture (study desk with books+quill+candle, long dining table with plates+barrels, fireplace with logs+hearth ledge, repair workbench with hammer+saw+vice+tool board, cork notice board, 6-pip tier board). Sheltering agents placed at stations by recent action + needs; empty seats drawn as brass outlines. Fireplace glow pulses with community mean warmth; windows retint per season; tier-board lights fill per dominant community tier. Speech bubbles with weather glyphs (sun/cloud/rain/thermometer) fire on observation_shared events. Toolbar toggle "Indoors/Outdoors" + Tab key. Camera visibility swaps; engine keeps ticking in GameScene. | scenes/pixelArt.ts (interior + villagerSpriteLarge + weatherGlyph), scenes/IndoorHubScene.ts (new), scenes/GameScene.ts (setOutdoorVisible + scene.launch), main.ts (toolbar + Tab key), ui/Toolbar.ts (labelActive support + setActive handle); 115 tests green; build green |
