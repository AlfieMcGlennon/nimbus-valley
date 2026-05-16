// SimulationEngine — the tick loop and state owner.
//
// Spec references:
// - Section 3.2 principles 1, 2, 4: simulation/renderer decoupling, brain
//   interface, event-driven logging.
// - "Architecture Implications for v1" items 4, 6, 7, 8: save/load + replay
//   hooks; every brain predicts each tick (tracked here); Community must
//   exist from day one; state is JSON-safe.
//
// Phase 1B adds:
// - Community spawned at construction from config.population.startingPopulation.
// - BuildingLayer and CropField layered over the immutable terrain.
// - PredictionTracker scoring brain predictions one tick after they were made.
// - Per-tick agent sequence: observe → predict → decideAction → applyAction →
//   (crop effects) → passive tick (needs/weather).
// - Per-tick order end-to-end:
//     weather.step → emit tick → emit season_change (if crossed) →
//     emit weather_update → emit extreme_weather transitions →
//     CropField.tick (weather-driven growth/failure) →
//     for each living agent: observe / predict (tracker.record) / decide /
//     apply (also applies plant+harvest side effects) / passive tick →
//     PredictionTracker.resolve(t) to score predictions whose forTick == t

import { DEFAULT_GAME_CONFIG, type GameConfig } from '@/config';

import {
  EventBus,
  type ExtremeWeatherEvent,
  type SeasonChangeEvent,
  type TickEvent,
  type WeatherUpdateEvent,
  type SpeedChangeEvent,
} from './EventBus';
import {
  gameDayAtTick,
  seasonAtTick,
  yearAtTick,
  yearFraction,
  type Season,
} from './Season';
import { World, type WorldStateSnapshot } from './World';
import type { WeatherProvider, WeatherProviderSnapshot } from './WeatherProvider';
import { ProceduralWeatherProvider } from './ProceduralWeatherProvider';
import { Agent, type AgentSnapshot } from './Agent';
import { Community, type CommunitySnapshot } from './Community';
import { BuildingLayer, type BuildingsSnapshot } from './Buildings';
import { CropField, type CropsSnapshot } from './Crops';
import {
  PredictionTracker,
  type PredictionTrackerSnapshot,
} from './PredictionTracker';
import {
  InstrumentLayer,
  INSTRUMENTS_BY_NODE,
  type InstrumentsSnapshot,
} from './Instruments';
import { runForecastMarketRound } from './ForecastMarket';
import type { InstrumentKind } from './EventBus';
import { NODE_TO_TIER, type TechNode } from './TechTree';
import { blobVisibilityRadius, pickThreateningSighting, sightingPhrase } from './Visibility';
import type { SharedObservation } from './Community';
import { reflectAgent, REFLECTION_INTERVAL_TICKS } from './Reflection';
import {
  EvolutionaryPopulation,
  createBrain,
  deserializeBrain,
  feelsLikeFromTempC,
} from '@/brains';
import type {
  Action,
  BrainSerialisedState,
  NearbyBlob,
  Observation,
} from '@/brains';
import type { SimulationSpeed } from '@/config';
import { combineSeeds, mulberry32, type Rng } from '@/utils';
import {
  ARCHETYPES,
  ARCHETYPE_IDS,
  callingActionBonus,
  callingDef,
  neutralTraits,
  pickName,
  rollTraits,
  type ArchetypeId,
  type Traits,
} from '@/data';

/** How many ticks per real-time second each speed represents. */
const TICKS_PER_SECOND: Record<SimulationSpeed, number> = {
  paused: 0,
  '1x': 2,
  '2x': 4,
  '3x': 6,
  '5x': 10,
  '10x': 20,
  '20x': 40,
  '50x': 100,
  max: Number.POSITIVE_INFINITY,
};

const MAX_TICKS_PER_ADVANCE = 1000;

/** Shared empty list to avoid per-tick allocation when no blobs are in range. */
const EMPTY_NEARBY_BLOBS: readonly NearbyBlob[] = Object.freeze([]);

/** Seed salt used so agent-spawn RNG does not share a stream with weather. */
const AGENT_SPAWN_SEED_SALT = 0xa6e7_5ba8;
/** Seed salt for the per-agent brain RNG stream. */
const AGENT_BRAIN_SEED_SALT = 0x420b_a101;
/** Seed salt for each agent's apprenticeship mentor RNG. */
const AGENT_MENTOR_SEED_SALT = 0x5afe_1337;

/** Wood inventory required for an agent to build a house. */
const HOUSE_WOOD_COST = 2;
/** Wood spent per tick on a repair_building action. */
const REPAIR_WOOD_COST = 0.5;
/** Condition restored per repair tick. */
const REPAIR_CONDITION_PER_TICK = 0.10;

/**
 * Research-point rates and amounts. Multi-source RP system (v3.x) replaces
 * the single-tick research accumulator. See `docs/TECH_TREE.md` for the
 * underlying design and balance targets.
 */
const RP_ACTIVE_RESEARCH = 1.0;          // RP per tick at a research building
const RP_INSTRUMENT_READ = 0.5;           // RP per cooldown-eligible read
const RP_INSTRUMENT_COOLDOWN = 30;        // ticks per (agent × instrument)
const RP_INDOOR_THINKING = 0.1;           // RP per tick sheltering anywhere
const RP_INDOOR_THINKING_WINTER = 0.2;    // boosted when snowed in
const RP_EXPLORATION = 5;                 // flat per first-visit (community)
const RP_OBSERVATION_SHARE = 3;           // flat per share_observation event
const RP_SURVIVED_EXTREME = 10;           // flat per (agent × extreme event end)
const RP_ACCURATE_PREDICTION = 2;         // flat per prediction with err < threshold
const RP_PAINFUL_FAILURE = 5;             // flat per wrong prediction with suffering

/** T-MAE below this counts as an "accurate prediction" for RP purposes. */
const RP_TEMP_ACCURATE_THRESHOLD = 1.5;
/** Precip-MAE below this counts as an accurate-precip prediction. */
const RP_PRECIP_ACCURATE_THRESHOLD = 0.10;
/** Warmth/health drop in the verifying tick large enough to mark "suffered". */
const RP_SUFFERING_DELTA = 0.08;

/** Ticks before an evolutionary population runs its first generation step.
 *  Matches the literal used in EvolutionaryPopulation construction below. */
const EVOLUTIONARY_FIRST_GEN_TICKS = 240;

/** Evolutionary warmup = two full generations (was one). Playtest: first
 *  generation rarely produces a competent genome, so agents died before
 *  selection had anything to work with. */
const EVOLUTIONARY_WARMUP_TICKS = EVOLUTIONARY_FIRST_GEN_TICKS * 2;

/** Post-warmup drain taper — 30 in-game days (at 12 ticks/day). */
const DRAIN_TAPER_DAYS = 30;

export interface EngineSnapshot {
  version: 2;
  tick: number;
  gameDay: number;
  year: number;
  season: Season;
  speed: SimulationSpeed;
  config: GameConfig;
  world: WorldStateSnapshot;
  weather: WeatherProviderSnapshot;
  agents: AgentSnapshot[];
  communities: CommunitySnapshot[];
  buildings: BuildingsSnapshot;
  crops: CropsSnapshot;
  predictions: PredictionTrackerSnapshot;
  instruments?: InstrumentsSnapshot;
}

export class SimulationEngine {
  readonly config: GameConfig;
  readonly events: EventBus;
  readonly world: World;
  readonly weather: WeatherProvider;
  readonly buildings: BuildingLayer;
  readonly crops: CropField;
  readonly predictions: PredictionTracker;
  readonly instruments: InstrumentLayer;

  readonly communities: Map<string, Community> = new Map();
  readonly agents: Map<number, Agent> = new Map();
  /** One evolutionary-population manager per community that has any evolutionary brains. */
  private readonly evolutionaryPops: Map<string, EvolutionaryPopulation> = new Map();

  private currentTick = 0;
  private currentSeason: Season;
  private speed: SimulationSpeed;
  private timeDebtSeconds = 0;
  private readonly rng: Rng;
  private nextAgentId = 1;

  /** Running tally of deaths by cause. Emitted with the game_over event. */
  readonly deathsByCause: Partial<Record<'starvation' | 'exposure' | 'dehydration' | 'health', number>> = {};
  /** True once `game_over` has fired. The engine stays paused after this. */
  gameOver = false;
  /** Tracks whether we were in compound extreme weather last tick (two+ actives). */
  private compoundLastTick = false;

  /**
   * v3C — pending respawns. Filled by the `agent_died` handler when
   * `population.respawn.enabled`; drained by `tickOnce` once the delay has
   * elapsed and the village has the food to support a new arrival.
   */
  private readonly pendingRespawns: { communityId: string; readyAtTick: number }[] = [];

  /**
   * v3.x RP plumbing — agent needs from the previous tick, used to detect
   * suffering when a prediction is scored. Map from agentId → previous-tick
   * snapshot of warmth/health so painful-failure RP can be granted.
   */
  private readonly prevAgentNeeds: Map<number, { warmth: number; health: number }> = new Map();

  /**
   * v3.x RP plumbing — agents observed alive during an active extreme event.
   * On event end (`extreme_weather` phase 'end'), every recorded agent gets
   * RP_SURVIVED_EXTREME RP. Keyed by extreme event kind so compound events
   * grant once per kind.
   */
  private readonly extremeEventSurvivors: Map<string, Set<number>> = new Map();

  constructor(config: GameConfig = DEFAULT_GAME_CONFIG) {
    this.config = config;
    this.events = new EventBus();

    this.world = new World({
      width: config.world.width,
      height: config.world.height,
      seed: config.world.seed,
    });

    if (config.weather.mode !== 'procedural') {
      throw new Error(
        `Weather mode '${config.weather.mode}' is not yet implemented — v2C will add it.`,
      );
    }
    this.weather = new ProceduralWeatherProvider({
      width: config.world.width,
      height: config.world.height,
      seed: config.world.seed,
      extremeEventRateScale: config.weather.extremeEventRateScale,
      ticksPerDay: config.time.ticksPerDay,
      ...(config.weather.regimeShifts ? { regimeShifts: config.weather.regimeShifts } : {}),
    });

    this.buildings = new BuildingLayer(
      config.world.width,
      config.world.height,
      this.world.terrainView,
      this.events,
    );
    this.crops = new CropField(config.world.width, config.world.height, this.events);
    this.predictions = new PredictionTracker(this.events);
    this.instruments = new InstrumentLayer(
      config.world.width,
      config.world.height,
      this.world.terrainView,
      this.buildings,
      this.events,
    );

    // Place the physical instruments for each tech unlock. Prefer the
    // node-aware placement when the event carries a node identifier (post
    // sweep3/4 branching tree); fall back to the tier-based map otherwise.
    // Also scatter "satellite" instruments across the territory from T4+ so
    // the village's observational coverage visibly grows.
    this.events.on('tech_unlocked', (ev) => {
      if (ev.node) {
        this.instruments.placeForNode(ev.node, ev.tier, ev.communityId, ev.tick);
      } else {
        this.instruments.placeForTier(ev.tier, ev.communityId, ev.tick);
      }
      // Satellite spread — only from Tier 4 onwards so the early game stays
      // visually tidy. Each later unlock drops 2 copies of randomly-chosen
      // already-unlocked kinds around the territory.
      if (ev.tier >= 4) {
        const unlockedKinds = this.unlockedInstrumentKinds(ev.communityId);
        this.instruments.placeSatellites(
          this.config.world.seed,
          ev.tick,
          ev.communityId,
          unlockedKinds,
          2,
        );
      }
    });

    this.speed = config.time.initialSpeed;
    this.currentSeason = seasonAtTick(
      0,
      config.time.ticksPerDay,
      config.time.daysPerSeason,
      config.seasons.startSeasonIndex,
    );

    this.rng = mulberry32(combineSeeds(config.world.seed, AGENT_SPAWN_SEED_SALT));

    // v3.x — Prediction-driven RP. Each scored forecast contributes RP to
    // the predictor's community: accurate forecasts grant 2 RP; wrong
    // forecasts that coincided with the predictor *suffering* (warmth/health
    // dropped meaningfully in the verifying tick) grant 5 RP. Failure
    // teaches more than success — a deliberate design echo of how human
    // forecasting traditions have actually progressed.
    this.events.on('agent_prediction_scored', (ev) => {
      const agent = this.agents.get(ev.agentId);
      if (!agent || !agent.alive) return;
      const community = this.communities.get(agent.communityId);
      if (!community || community.research.currentTier >= 6) return;

      const accurateTemp = ev.temperatureError < RP_TEMP_ACCURATE_THRESHOLD;
      const accuratePrecip = ev.precipitationError < RP_PRECIP_ACCURATE_THRESHOLD;
      if (accurateTemp || accuratePrecip) {
        const mult = callingDef(agent.archetype).predictionRpMultiplier;
        community.research.contribute(RP_ACCURATE_PREDICTION * mult, this.events, ev.tick);
        return;
      }
      // Painful failure: forecast was poor AND the agent's needs dropped.
      const prev = this.prevAgentNeeds.get(agent.id);
      if (!prev) return;
      const warmthDelta = agent.needs.warmth - prev.warmth;
      const healthDelta = agent.needs.health - prev.health;
      if (warmthDelta <= -RP_SUFFERING_DELTA || healthDelta <= -RP_SUFFERING_DELTA) {
        if (ev.temperatureError > 5 || ev.precipitationError > 0.4) {
          community.research.contribute(RP_PAINFUL_FAILURE, this.events, ev.tick);
        }
      }
    });

    // Track death causes through the run so we can summarise on game_over.
    this.events.on('agent_died', (ev) => {
      this.deathsByCause[ev.cause] = (this.deathsByCause[ev.cause] ?? 0) + 1;
      // v3C: harvest the agent's most-important memories into the community
      // knowledge base so the next generation inherits something. Schedule a
      // respawn if the config asks for it and the community needs the body.
      const agent = this.agents.get(ev.agentId);
      if (!agent) return;
      const community = this.communities.get(agent.communityId);
      if (!community) return;

      const top = [...agent.memory.recent()]
        .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0))
        .slice(0, 5);
      if (top.length > 0) community.addToKnowledge(top);

      const respawn = this.config.population.respawn;
      if (respawn?.enabled) {
        this.pendingRespawns.push({
          communityId: community.id,
          readyAtTick: ev.tick + respawn.delayTicks,
        });
      }
    });

    this.spawnInitialCommunity();
  }

  // --------------------------------------------------------------------
  // Public API

  get tick(): number {
    return this.currentTick;
  }

  get season(): Season {
    return this.currentSeason;
  }

  get gameDay(): number {
    return gameDayAtTick(this.currentTick, this.config.time.ticksPerDay);
  }

  get year(): number {
    return yearAtTick(
      this.currentTick,
      this.config.time.ticksPerDay,
      this.config.time.daysPerSeason,
    );
  }

  getSpeed(): SimulationSpeed {
    return this.speed;
  }

  setSpeed(next: SimulationSpeed): void {
    if (next === this.speed) return;
    const from = this.speed;
    this.speed = next;
    this.timeDebtSeconds = 0;
    const event: SpeedChangeEvent = {
      type: 'speed_change',
      tick: this.currentTick,
      from,
      to: next,
    };
    this.events.emit(event);
  }

  advance(deltaMs: number): number {
    if (this.speed === 'paused') return 0;
    if (this.speed === 'max') {
      let processed = 0;
      while (processed < MAX_TICKS_PER_ADVANCE) {
        this.tickOnce();
        processed++;
      }
      return processed;
    }
    const ticksPerSecond = TICKS_PER_SECOND[this.speed];
    this.timeDebtSeconds += Math.max(0, deltaMs) / 1000;
    const owed = this.timeDebtSeconds * ticksPerSecond;
    const toRun = Math.min(Math.floor(owed), MAX_TICKS_PER_ADVANCE);
    if (toRun <= 0) return 0;
    this.timeDebtSeconds -= toRun / ticksPerSecond;
    for (let i = 0; i < toRun; i++) this.tickOnce();
    return toRun;
  }

  stepTicks(count: number): void {
    for (let i = 0; i < count; i++) this.tickOnce();
  }

  /**
   * Force the run to end gracefully with a game_over event. Used by the
   * "End & Summarise" button so a player running a stable village can get
   * to the post-run report without waiting for extinction.
   */
  forceEnd(reason: 'player_request' | 'extinction' = 'player_request'): void {
    if (this.gameOver) return;
    this.gameOver = true;
    let total = 0;
    for (const v of Object.values(this.deathsByCause)) total += v ?? 0;
    this.events.emit({
      type: 'game_over',
      tick: this.currentTick,
      reason: reason === 'player_request' ? 'player_ended' : 'extinction',
      deathsByCause: { ...this.deathsByCause },
      totalDeaths: total,
      gameDay: gameDayAtTick(this.currentTick, this.config.time.ticksPerDay),
      year: yearAtTick(this.currentTick, this.config.time.ticksPerDay, this.config.time.daysPerSeason),
    });
    this.setSpeed('paused');
  }

  livingAgents(): readonly Agent[] {
    const out: Agent[] = [];
    for (const a of this.agents.values()) if (a.alive) out.push(a);
    return out;
  }

  // --------------------------------------------------------------------
  // Internals

  private tickOnce(): void {
    const prevSeason = this.currentSeason;
    const t = this.currentTick;

    const season = seasonAtTick(
      t,
      this.config.time.ticksPerDay,
      this.config.time.daysPerSeason,
      this.config.seasons.startSeasonIndex,
    );
    const yf = yearFraction(
      t,
      this.config.time.ticksPerDay,
      this.config.time.daysPerSeason,
      this.config.seasons.startSeasonIndex,
    );

    this.weather.step(t, season, yf);

    const tickEvent: TickEvent = {
      type: 'tick',
      tick: t,
      gameDay: gameDayAtTick(t, this.config.time.ticksPerDay),
      year: yearAtTick(t, this.config.time.ticksPerDay, this.config.time.daysPerSeason),
      season,
    };
    this.events.emit(tickEvent);

    if (season !== prevSeason) {
      const seasonChange: SeasonChangeEvent = {
        type: 'season_change',
        tick: t,
        from: prevSeason,
        to: season,
        year: tickEvent.year,
      };
      this.events.emit(seasonChange);
      this.currentSeason = season;
      // Winter → spring: every living agent earns a winters-survived tick,
      // which feeds their cold-tolerance bonus next winter.
      if (prevSeason === 'winter' && season === 'spring') {
        for (const agent of this.livingAgents()) agent.wintersSurvived += 1;
      }
      // Rework v1 — forecast market round. Each village's mean prediction
      // skill is settled against the rest; payouts in food are zero-sum.
      // Opt-in so existing tests + single-village runs don't see transfers.
      const marketCfg = this.config.competition?.forecastMarket;
      if (marketCfg?.enabled && this.communities.size >= 2) {
        runForecastMarketRound(
          this.communities,
          this.predictions,
          t,
          this.events,
          marketCfg,
        );
      }
    }

    const regional = this.weather.regional();
    const weatherEvent: WeatherUpdateEvent = {
      type: 'weather_update',
      tick: t,
      regionalMeanTemperature: regional.temperatureC,
      regionalMeanPrecipitation: regional.precipitation,
      regionalMeanPressure: regional.pressureAnomalyHpa,
      regionalMeanWindSpeed: regional.windSpeed,
      regionalMeanHumidity: regional.humidity,
      regionalMeanCloudCover: regional.cloudCover,
      z500Anomaly: regional.z500Anomaly,
    };
    this.events.emit(weatherEvent);

    // Rework v1 — drain regime-shift transitions and emit `regime_shift`
    // events for the chronicle / UI. Each shift fires exactly once.
    const drainShifts = this.weather.drainRegimeShiftTransitions;
    if (drainShifts) {
      for (const shift of drainShifts.call(this.weather)) {
        this.events.emit({
          type: 'regime_shift',
          tick: t,
          label: shift.label,
          description: shift.description,
        });
      }
    }

    for (const transition of this.weather.drainExtremeEventTransitions()) {
      const ev: ExtremeWeatherEvent = {
        type: 'extreme_weather',
        tick: t,
        kind: transition.kind,
        phase: transition.phase,
        intensity: transition.intensity,
      };
      this.events.emit(ev);
      // v3.x — warning detection. On event start, check each living agent's
      // most recent prediction; if any predicted the relevant variable
      // accurately, mark their community as warned and announce.
      if (transition.phase === 'start') {
        this.detectExtremeWarnings(transition.kind, t);
        // Resource scatter on storm start — community.shared loses 10% of
        // each commodity. The damage represents wind-spread food/wood, not
        // a building destruction (those are handled by Buildings.damageAll).
        if (transition.kind === 'storm') {
          for (const c of this.communities.values()) {
            const isWarned = c.warningsActive.has('storm');
            const lossFactor = isWarned ? 0.03 : 0.10;
            c.shared.food = Math.max(0, c.shared.food * (1 - lossFactor));
            c.shared.wood = Math.max(0, c.shared.wood * (1 - lossFactor));
          }
        }
      } else if (transition.phase === 'end') {
        // Snapshot the warned-state into a transient single-slot flag the
        // HUD can read for its post-event "forecast value" banner, then
        // clear the active set.
        for (const c of this.communities.values()) {
          c.lastWarnedKindOnEnd = c.warningsActive.has(transition.kind)
            ? transition.kind
            : null;
          c.warningsActive.delete(transition.kind);
        }
      }
    }

    // Extreme-weather impact pass. Each active event degrades the world in
    // proportion to its intensity — storms grind down building condition
    // and hurt exposed agents, heatwaves drain wells, drought compounds.
    const active = this.weather.activeExtremeEvents();
    if (active.length > 0) {
      for (const ev of active) {
        switch (ev.kind) {
          case 'storm': {
            // All buildings take structural damage; houses and storage are
            // toughest, wells and research stone towers less so.
            this.buildings.damageAll(0.003 * (0.4 + ev.intensity), t);
            break;
          }
          case 'heatwave':
            // Heatwave drains water need from every agent even if sheltering.
            for (const a of this.livingAgents()) {
              a.needs.water = Math.max(0, a.needs.water - 0.004 * ev.intensity);
            }
            break;
          case 'drought':
            // Slow compounding water drain.
            for (const a of this.livingAgents()) {
              a.needs.water = Math.max(0, a.needs.water - 0.002 * ev.intensity);
            }
            break;
          case 'frost':
            // Handled by CropField already — no extra engine pass.
            break;
        }
      }

      // Any agent outside during a storm takes a health hit from debris and
      // exposure — this turns being caught outside into a real threat.
      const storming = active.some((e) => e.kind === 'storm');
      if (storming) {
        for (const a of this.livingAgents()) {
          if (!this.buildings.shelterAt(a.x, a.y)) {
            a.needs.health = Math.max(0, a.needs.health - 0.01);
            a.needs.warmth = Math.max(0, a.needs.warmth - 0.01);
          }
        }
      }

      // Compound event — two or more actives at once. Emit once per
      // (tick, pair) so the Chronicle and HUD can surface it.
      if (active.length >= 2 && !this.compoundLastTick) {
        this.events.emit({
          type: 'extreme_weather',
          tick: t,
          kind: active[0]!.kind,
          phase: 'start',
          intensity: Math.max(...active.map((e) => e.intensity)) * 1.5,
        });
      }
      this.compoundLastTick = active.length >= 2;
    } else {
      this.compoundLastTick = false;
    }

    // Crops progress once per tick. Day boundaries advance drought streaks.
    const isDayBoundary = t % this.config.time.ticksPerDay === 0;
    this.crops.tick(t, season, isDayBoundary, this.weather);

    // Evolutionary populations run a generation step on their own cadence.
    for (const [communityId, pop] of this.evolutionaryPops) {
      const community = this.communities.get(communityId);
      if (community) pop.tick(t, community);
    }

    // v3.x — Snapshot per-agent needs BEFORE the per-agent passive tick so
    // the prediction-scored handler can detect "agent suffered this tick"
    // by comparing prev → current. The snapshot is read in the
    // agent_prediction_scored subscriber installed in the constructor.
    this.prevAgentNeeds.clear();
    for (const a of this.livingAgents()) {
      this.prevAgentNeeds.set(a.id, { warmth: a.needs.warmth, health: a.needs.health });
    }

    // Per-agent sequence. Staged: observe → predict → decide → apply → passive.
    // This matches Mesa's staged activation pattern — all observations happen
    // on the same world state before any actions mutate it.
    const living = this.livingAgents();
    const observations = new Map<number, Observation>();
    for (const agent of living) {
      const obs = this.buildObservation(agent, t, season);
      observations.set(agent.id, obs);
      // Observation + prediction always go through the agent's REAL brain,
      // never the mentor. The warmup decouples action policy from prediction
      // skill: a learning brain mid-warmup may take mentor-chosen actions
      // but its forecast is its own — it has to earn prediction skill from
      // experience just like a non-warmed brain would.
      agent.brain.observe(obs);
      const prediction = agent.brain.predict(t + 1);
      this.predictions.record(agent.id, prediction);
      agent.memory.append({
        tick: t,
        type: 'prediction',
        prediction,
      });
    }

    for (const agent of living) {
      const obs = observations.get(agent.id)!;
      const available = this.availableActions(agent);
      // Imitation-learning warmup: if this agent is still an apprentice,
      // route action selection through the rule-based mentor. The real
      // brain already observed and predicted above, and will learn from
      // the mentor-chosen action below — classic imitation-learning setup.
      let action: Action;
      if (agent.isApprentice(t) && agent.mentor) {
        agent.mentor.observe(obs);
        action = agent.mentor.decideAction(available);
        // Rework v2 — let off-policy learners (Q-learning, PPO) train from
        // the mentor's choice. Behaviour cloning for PPO, off-policy Q for
        // Q-learning. Brains that don't need it (NN, evo, rule-based) leave
        // the optional method undefined and this is a no-op.
        agent.brain.recordExternalAction?.(action, obs);
      } else {
        action = agent.brain.decideAction(available);
      }
      // Survival instincts — applies to every brain type permanently.
      // Includes both brink-of-death emergencies and seasonal/night
      // instincts that should fire well before the brain notices.
      const community = this.communities.get(agent.communityId);
      const stormWarned = community?.warningsActive.has('storm') ?? false;
      const emergency = emergencyOverride(agent, available, obs, season, stormWarned);
      if (emergency) {
        action = emergency.action;
        agent.activityNote = emergency.note;
      }
      agent.applyAction(action, t, this.world.width, this.world.height);
      this.applyActionSideEffects(agent, action, t, season, obs);
      // Passive tick — weather and activity drain. Uses the *tile weather at
      // the agent's post-action position* so moving into shelter matters.
      const tile = this.weather.tileAt(agent.x, agent.y);
      const inShelter = this.buildings.shelterAt(agent.x, agent.y);
      const windSpeed = Math.hypot(tile.windU, tile.windV);
      agent.tick(t, tile.temperatureC, tile.precipitation, windSpeed, inShelter);
      // v3.x — Indoor thinking: sheltering agents passively contribute RP
      // to their community whenever they're inside any building. Doubles in
      // winter when there's nothing else to do.
      //
      // Preserve any emergency- or instinct-override note set upstream —
      // those are the player's cue that something noteworthy happened.
      const overrideTag =
        agent.activityNote &&
        (agent.activityNote.startsWith('emergency') || agent.activityNote.startsWith('instinct'));
      if (overrideTag) {
        // keep as-is
      } else if (inShelter && community && community.research.currentTier < 6) {
        const baseRate = season === 'winter' ? RP_INDOOR_THINKING_WINTER : RP_INDOOR_THINKING;
        const indoorRate = baseRate * callingDef(agent.archetype).indoorResearchMultiplier;
        community.research.contribute(indoorRate, this.events, t);
        if (this.buildings.byKind('research').length > 0) {
          agent.activityNote = season === 'winter'
            ? 'studying by the fire'
            : 'poring over notes indoors';
        } else {
          agent.activityNote = 'tending to stores';
        }
      } else {
        agent.activityNote = null;
      }
      // v3.x — Exploration RP: first time the community visits this tile
      // grants 5 RP. Curious archetypes naturally accumulate this faster
      // because they wander further from the village centre.
      if (community && community.research.currentTier < 6) {
        const tileKey = `${agent.x},${agent.y}`;
        if (!community.firstVisitedTiles.has(tileKey)) {
          community.firstVisitedTiles.add(tileKey);
          const mult = callingDef(agent.archetype).tileFirstRpMultiplier;
          community.research.contribute(RP_EXPLORATION * mult, this.events, t);
        }
      }
      // Learning hook — no-op for RuleBasedBrain, real work in 1C.
      const reward = this.computeReward(agent, obs);
      agent.brain.learn(reward, this.buildObservation(agent, t, season));
    }

    // Score any predictions whose forTick equals the tick *just completed*,
    // against regional reality at this tick. Predictions for t are recorded
    // at tick t-1, so resolve here.
    this.predictions.resolve(t, regional);

    // v3.x — Survived extreme events. For every active extreme this tick,
    // record every living agent in the affected community as a survivor.
    // RP is granted on event end so a single tick of activeness doesn't
    // reward a transient gust.
    if (active.length > 0) {
      for (const ev of active) {
        const set = this.extremeEventSurvivors.get(ev.kind) ?? new Set<number>();
        for (const a of this.livingAgents()) set.add(a.id);
        this.extremeEventSurvivors.set(ev.kind, set);
      }
    }
    // Drain end-of-extreme transitions and grant survival RP. A second
    // drainExtremeEventTransitions later in the tick won't double-fire —
    // the provider clears its buffer on read.
    // Note: we already drained transitions above for the chronicle event;
    // this set is filled while the event is *active*, then granted here on
    // every transition labelled 'end' that we've recorded survivors for.
    for (const [kind, survivors] of [...this.extremeEventSurvivors]) {
      const stillActive = active.some((e) => e.kind === kind);
      if (stillActive) continue;
      // Event has ended this tick (or earlier and we're catching up). Grant
      // RP per surviving agent and clear.
      for (const id of survivors) {
        const agent = this.agents.get(id);
        if (!agent || !agent.alive) continue;
        const community = this.communities.get(agent.communityId);
        if (!community) continue;
        community.research.contribute(RP_SURVIVED_EXTREME, this.events, t);
      }
      this.extremeEventSurvivors.delete(kind);
    }

    // v2A: periodic memory compression. Every 100 ticks (~8 in-game days)
    // each living agent collapses old low-importance entries into summary
    // memories. Keeps the stream bounded without losing the salient bits.
    if (t % 100 === 0 && t > 0) {
      for (const agent of this.livingAgents()) agent.memory.compress(t);
    }

    // v2A: per-agent reflection cycle. Each agent reflects every
    // REFLECTION_INTERVAL_TICKS ticks staggered by their id so the cohort
    // doesn't all reflect on the same tick. Cheap statistical pattern
    // detection over their own memory stream — see Reflection.ts.
    if (t > 0) {
      for (const agent of this.livingAgents()) {
        if ((t + agent.id) % REFLECTION_INTERVAL_TICKS === 0) {
          reflectAgent(agent, t, this.events);
        }
      }
    }

    // v3D: emergent role refresh. Roles are derived from a rolling action
    // distribution; recompute on a slow cadence (every 50 ticks ≈ 4 in-game
    // days) and emit `agent_role_assigned` on transitions so Chronicle can
    // pick up first crystallisations.
    if (t > 0 && t % 50 === 0) {
      for (const agent of this.livingAgents()) {
        const next = agent.roles.currentRole();
        if (next !== agent.currentRole) {
          const from = agent.currentRole;
          agent.currentRole = next;
          this.events.emit({
            type: 'agent_role_assigned',
            tick: t,
            agentId: agent.id,
            fromRole: from,
            toRole: next,
          });
        }
      }
    }

    // v3C: drain pending respawns that have come of age. A respawn fires
    // when (a) the delay has elapsed, (b) the village has the food the
    // config requires, and (c) the population cap isn't already met.
    if (this.pendingRespawns.length > 0) this.processPendingRespawns(t);

    // Victory check — fires when every community has Tier 6 AND mean Brier
    // over the living population is low enough (rough proxy for "accurate
    // predictions across the board").
    if (!this.gameOver && this.communities.size > 0 && this.livingAgents().length > 0) {
      let allOmniscient = true;
      for (const c of this.communities.values()) {
        if (!c.research.unlocked.has('omniscience')) { allOmniscient = false; break; }
      }
      if (allOmniscient) {
        // Victory bar: mean composite skill over predictors with enough
        // samples must clear 0.80. Composite covers every variable the
        // community has an instrument for, so at Tier 6 this captures the
        // whole forecasting picture (not just precipitation via Brier).
        let compSum = 0;
        let compN = 0;
        for (const a of this.livingAgents()) {
          const s = this.predictions.agentSkill(a.id);
          if (s.samples >= 10) {
            compSum += s.composite;
            compN++;
          }
        }
        if (compN > 0 && compSum / compN >= 0.80) {
          this.gameOver = true;
          let total = 0;
          for (const v of Object.values(this.deathsByCause)) total += v ?? 0;
          this.events.emit({
            type: 'game_over',
            tick: t,
            reason: 'victory',
            deathsByCause: { ...this.deathsByCause },
            totalDeaths: total,
            gameDay: gameDayAtTick(t, this.config.time.ticksPerDay),
            year: yearAtTick(t, this.config.time.ticksPerDay, this.config.time.daysPerSeason),
          });
          this.setSpeed('paused');
        }
      }
    }

    // Extinction check — only if this run ever had living agents.
    if (!this.gameOver && this.agents.size > 0 && this.livingAgents().length === 0) {
      this.gameOver = true;
      let total = 0;
      for (const v of Object.values(this.deathsByCause)) total += v ?? 0;
      this.events.emit({
        type: 'game_over',
        tick: t,
        reason: 'extinction',
        deathsByCause: { ...this.deathsByCause },
        totalDeaths: total,
        gameDay: gameDayAtTick(t, this.config.time.ticksPerDay),
        year: yearAtTick(t, this.config.time.ticksPerDay, this.config.time.daysPerSeason),
      });
      this.setSpeed('paused');
    }

    this.currentTick = t + 1;
  }

  private buildObservation(agent: Agent, t: number, season: Season): Observation {
    const tile = this.weather.tileAt(agent.x, agent.y);
    const terrain = this.world.terrainAt(agent.x, agent.y);
    const inShelter = this.buildings.shelterAt(agent.x, agent.y);
    const nearby = this.computeNearbyResources(agent.x, agent.y, agent);
    const community = this.communities.get(agent.communityId);
    const unlockedNodes = community?.research.unlocked ?? new Set<string>();
    const has = (node: string): boolean => unlockedNodes.has(node);

    // --- Qualitative Tier-0 senses — always available. 5 wide bins so an
    // agent predicting the bin centre has 3–5°C unavoidable error. ---
    const feelsLike = feelsLikeFromTempC(tile.temperatureC);
    const isDay = (t % this.config.time.ticksPerDay) < this.config.time.ticksPerDay / 2 ? 1 : 0;
    const tier0Sense = {
      feelsLike,
      isWet: (tile.precipitation > 0.08 ? 1 : 0) as 0 | 1,
      isDay: isDay as 0 | 1,
      seasonQuarter: (season === 'spring' ? 0 : season === 'summer' ? 1 : season === 'autumn' ? 2 : 3) as 0 | 1 | 2 | 3,
    };

    // --- Node-gated numerical fields. ---
    // With the branching tech tree in place, each field is gated by the
    // specific node that unlocks it — so a community that took Path B first
    // has pressure available but not precipitation. Fields the eye can
    // always see (cloud cover, wind direction) stay populated at Tier 0.
    const windSpeed = Math.hypot(tile.windU, tile.windV);
    const localWeather = {
      temperatureC: has('thermometer') ? tile.temperatureC : 0,
      precipitation: has('precipwind') ? tile.precipitation : 0,
      windSpeed:     has('precipwind') ? windSpeed         : 0,
      pressureAnomalyHpa: has('barometer') ? tile.pressureAnomalyHpa : 0,
      humidity:      (has('hygrometer') || has('station')) ? tile.humidity : 0,
      z500Anomaly:   has('upper_air') ? this.weather.regional().z500Anomaly : 0,
      // Always available senses.
      windDirection: Math.atan2(tile.windV, tile.windU),
      cloudCover:    tile.cloudCover,
    };

    const obs = agent.toObservation(t, season, terrain, localWeather, inShelter, nearby, tier0Sense);

    // v2A: attach the top-5 retrieved memories so brains can consult them
    // when deciding actions or producing predictions. Cheap call — the
    // store iterates its bounded array once.
    const memorySnapshot = {
      temperatureC: localWeather.temperatureC,
      precipitation: localWeather.precipitation,
      pressureAnomalyHpa: localWeather.pressureAnomalyHpa,
      windSpeed: localWeather.windSpeed,
      humidity: localWeather.humidity,
      feelsLike: tier0Sense.feelsLike,
      isWet: tier0Sense.isWet,
      season,
    };
    const retrieved = agent.memory.retrieve(t, memorySnapshot, 5);
    (obs as { retrievedMemories?: readonly import('./Memory').MemoryEntry[] }).retrievedMemories = retrieved;
    // Dynamic tiers — non-contiguous set derived from the unlocked nodes.
    const tiers = new Set<number>([0]);
    for (const node of unlockedNodes) {
      const tierNum = NODE_TO_TIER[node as TechNode];
      if (tierNum !== undefined) tiers.add(tierNum);
    }
    (obs as { unlockedTiers: readonly number[] }).unlockedTiers = [...tiers].sort((a, b) => a - b);
    // Spatial weather sightings — gated by the community's tech tree. A
    // Tier 0 community sees almost nothing beyond their own tile; an
    // instrumented community sees a few tiles out; a network / satellite
    // tier community sees the whole map. This is the perceptual half of
    // the spatial gameplay — the comms tier is what lets them *share* it.
    const visibility =
      blobVisibilityRadius(unlockedNodes) + callingDef(agent.archetype).visibilityBonus;
    const nearbyBlobs = this.computeNearbyBlobs(agent.x, agent.y, visibility);
    if (nearbyBlobs.length > 0) {
      (obs as { nearbyBlobs?: readonly NearbyBlob[] }).nearbyBlobs = nearbyBlobs;
    }
    // With the `communication` node unlocked, share the community observation
    // pool through the reserved extensions bag. Brains that know to look for
    // these keys get a rudimentary ensemble signal.
    if (has('communication') && community && community.sharedObservations.length > 0) {
      let tempSum = 0;
      let precipSum = 0;
      for (const s of community.sharedObservations) {
        tempSum += s.temperatureC;
        precipSum += s.precipitation;
      }
      const n = community.sharedObservations.length;
      (obs as { extensions?: Readonly<Record<string, number>> }).extensions = {
        communityMeanTempC: tempSum / n,
        communityMeanPrecip: precipSum / n,
        communitySharedCount: n,
      };
    }
    return obs;
  }

  /**
   * Tier-0 sense radius: agents can see resources within this many tiles.
   * Expansions arrive with tech tree unlocks (Phase 1D).
   */
  private static readonly SENSE_RADIUS = 10;

  /**
   * Find every active WeatherBlob whose centre is within the visibility
   * radius of (ax, ay). Sorted by distance ascending so the closest is
   * first. Empty array when no blobs are in range or the provider has
   * none. Called every tick per agent — kept cheap by short-circuiting
   * on the cheap squared distance test.
   */
  private computeNearbyBlobs(ax: number, ay: number, radius: number): readonly NearbyBlob[] {
    const blobs = this.weather.activeBlobs();
    if (blobs.length === 0) return EMPTY_NEARBY_BLOBS;
    const rSq = radius * radius;
    const out: NearbyBlob[] = [];
    for (const b of blobs) {
      const dx = b.x - ax;
      const dy = b.y - ay;
      const distSq = dx * dx + dy * dy;
      if (distSq > rSq) continue;
      out.push({
        type: b.type,
        dx,
        dy,
        distance: Math.sqrt(distSq),
        vx: b.vx,
        vy: b.vy,
        radius: b.radius,
        intensity: b.intensity,
      });
    }
    out.sort((a, b) => a.distance - b.distance);
    return out;
  }

  /**
   * BFS outward from (x, y) and return, for each resource kind, the direction
   * and distance to the nearest tile that satisfies it. Water/food/wood are
   * terrain-derived; shelter is a building query.
   *
   * The search caps at SENSE_RADIUS tiles. For a 12-agent community on a
   * 128×128 world this is a few thousand tile checks per agent per tick in
   * the worst case — cheap enough to leave uncached.
   */
  private computeNearbyResources(
    sx: number,
    sy: number,
    selfAgent?: Agent,
  ): import('@/brains').ResourceHints {
    const R = SimulationEngine.SENSE_RADIUS;
    const world = this.world;
    const hints: import('@/brains').ResourceHints = {
      food: null,
      water: null,
      shelter: null,
      wood: null,
      fertileSoil: null,
      peer: null,
    };
    // Find nearest living peer in the same community — used by cooperation
    // rules in learning and rule-based brains.
    if (selfAgent) {
      let best: { dx: number; dy: number; distance: number } | null = null;
      for (const other of this.agents.values()) {
        if (other.id === selfAgent.id || !other.alive) continue;
        if (other.communityId !== selfAgent.communityId) continue;
        const dx = other.x - sx;
        const dy = other.y - sy;
        const d = Math.hypot(dx, dy);
        if (d > R) continue;
        if (!best || d < best.distance) best = { dx, dy, distance: d };
      }
      if (best) hints.peer = best;
    }
    // Expand in rings of increasing radius so the first match per kind is
    // guaranteed to be the closest.
    for (let r = 0; r <= R; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          // Only touch the outer ring each pass — tiles inside have already been scanned.
          if (r > 0 && Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = sx + dx;
          const y = sy + dy;
          if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
          const kind = world.terrainAt(x, y);
          const distance = Math.hypot(dx, dy);

          if (!hints.water && (kind === 'water' || this.buildings.wellAt(x, y))) {
            hints.water = { dx, dy, distance };
          }
          if (!hints.food && (kind === 'forest' || kind === 'grassland')) {
            hints.food = { dx, dy, distance };
          }
          if (!hints.wood && kind === 'forest') {
            hints.wood = { dx, dy, distance };
          }
          if (!hints.fertileSoil && kind === 'fertile_soil') {
            hints.fertileSoil = { dx, dy, distance };
          }
          if (!hints.shelter && this.buildings.shelterAt(x, y)) {
            hints.shelter = { dx, dy, distance };
          }
          if (
            hints.water &&
            hints.food &&
            hints.wood &&
            hints.fertileSoil &&
            hints.shelter
          ) return hints;
        }
      }
    }
    return hints;
  }

  private availableActions(agent: Agent): readonly Action[] {
    const actions: Action[] = [
      { kind: 'rest' },
      { kind: 'eat' },
      { kind: 'drink' },
    ];
    // Movement into any of the 8 neighbours (stay counted as rest).
    const moves: Action[] = [
      { kind: 'move', dx: 1, dy: 0 },
      { kind: 'move', dx: -1, dy: 0 },
      { kind: 'move', dx: 0, dy: 1 },
      { kind: 'move', dx: 0, dy: -1 },
      { kind: 'move', dx: 1, dy: 1 },
      { kind: 'move', dx: -1, dy: -1 },
      { kind: 'move', dx: 1, dy: -1 },
      { kind: 'move', dx: -1, dy: 1 },
    ];
    actions.push(...moves);

    const terrain = this.world.terrainAt(agent.x, agent.y);
    // Gather food from forest or grassland (foraging). Water on water-adjacent
    // tiles or at a well. Stone from rock (not passable — need neighbour
    // access later). 1B keeps this simple.
    if (terrain === 'forest' || terrain === 'grassland') {
      actions.push({ kind: 'gather', resource: 'food' });
    }
    if (this.isAdjacentToWater(agent.x, agent.y) || this.buildings.wellAt(agent.x, agent.y)) {
      actions.push({ kind: 'gather', resource: 'water' });
    }
    if (terrain === 'forest') {
      actions.push({ kind: 'gather', resource: 'wood' });
    }

    // Plant on fertile_soil; harvest if a mature crop is here.
    if (terrain === 'fertile_soil') actions.push({ kind: 'plant' });
    if (this.crops.at(agent.x, agent.y)?.stage === 'mature') {
      actions.push({ kind: 'harvest' });
    }

    // Seek shelter is always intent; it is resolved by moving toward nearest
    // house in side-effect logic. For now it simply acts as an alias the
    // brain can pick; the action effect is applied via a best-direction move.
    if (this.buildings.byKind('house').length > 0) {
      actions.push({ kind: 'seek_shelter' });
    }

    // Build a house — available when the tile is clear, passable, and the
    // agent is carrying enough wood. Houses are the only build kind agents
    // can put up in Phase 1B/1C; farms/storage/wells remain engine-seeded.
    if (
      agent.inventory.wood >= HOUSE_WOOD_COST &&
      (terrain === 'grassland' || terrain === 'fertile_soil') &&
      !this.buildings.at(agent.x, agent.y) &&
      !this.crops.at(agent.x, agent.y)
    ) {
      actions.push({ kind: 'build', building: 'house' });
    }

    // Research — available when standing at a research building (tier < 6).
    const research = this.buildings.researchAt(agent.x, agent.y);
    const community = this.communities.get(agent.communityId);
    if (research && community && community.research.currentTier < 6) {
      actions.push({ kind: 'research' });
    }

    // Reading an instrument — available when standing on an instrument tile
    // owned by this community. The act of taking a reading contributes a
    // small amount of research (using the tool teaches you about it).
    const onInstrument = this.instruments
      .forCommunity(agent.communityId)
      .some((i) => i.x === agent.x && i.y === agent.y);
    if (onInstrument && community && community.research.currentTier < 6) {
      actions.push({ kind: 'read_instrument' });
    }

    // Share observation — available once the community has unlocked the
    // `communication` node (one of the two Tier-5 branches).
    if (community && community.research.unlocked.has('communication')) {
      actions.push({ kind: 'share_observation', targetAgentId: 0 });
    }

    // v3.x — Repair building: agent stands on a damaged building tile and
    // carries enough wood. Restores 10% per tick — see applyActionSideEffects.
    const here = this.buildings.at(agent.x, agent.y);
    if (here && here.condition < 1 && agent.inventory.wood >= REPAIR_WOOD_COST) {
      actions.push({ kind: 'repair_building' });
    }

    return actions;
  }

  private applyActionSideEffects(
    agent: Agent,
    action: Action,
    t: number,
    season: Season,
    obs: Observation,
  ): void {
    switch (action.kind) {
      case 'plant': {
        const planted = this.crops.plant(agent.x, agent.y, t, season, agent.id);
        if (!planted) return;
        break;
      }
      case 'harvest': {
        const yieldAmount = this.crops.harvest(agent.x, agent.y, t, agent.id);
        if (yieldAmount > 0) agent.inventory.food += yieldAmount;
        break;
      }
      case 'seek_shelter': {
        // Nudge the agent one step toward the nearest house. We do not
        // teleport — moving toward shelter under stress is its own micro
        // decision that may fail if the storm outruns them.
        this.stepTowardNearestShelter(agent);
        break;
      }
      case 'gather': {
        // Inventory bump already applied in Agent.applyAction. Here we could
        // deplete the tile — 1B leaves tiles inexhaustible for simplicity.
        break;
      }
      case 'build': {
        if (action.building !== 'house') break;
        if (agent.inventory.wood < HOUSE_WOOD_COST) break;
        const res = this.buildings.place(
          'house',
          agent.x,
          agent.y,
          agent.communityId,
          t,
        );
        if (res.ok) {
          agent.inventory.wood -= HOUSE_WOOD_COST;
        }
        break;
      }
      case 'research': {
        const community = this.communities.get(agent.communityId);
        if (!community) break;
        if (!this.buildings.researchAt(agent.x, agent.y)) break;
        // v3.x — Active research at the bench: 1.0 RP per tick.
        community.research.contribute(RP_ACTIVE_RESEARCH, this.events, t);
        break;
      }
      case 'read_instrument': {
        const community = this.communities.get(agent.communityId);
        if (!community) break;
        const inst = this.instruments
          .forCommunity(agent.communityId)
          .find((i) => i.x === agent.x && i.y === agent.y);
        if (!inst) break;
        // v3.x — 30-tick cooldown per (agent × instrument). Stops a single
        // thermometer being farmed for free RP.
        const lastRead = agent.lastInstrumentReadAt.get(inst.id) ?? -Infinity;
        if (t - lastRead < RP_INSTRUMENT_COOLDOWN) break;
        agent.lastInstrumentReadAt.set(inst.id, t);
        community.research.contribute(RP_INSTRUMENT_READ, this.events, t);
        break;
      }
      case 'repair_building': {
        const here = this.buildings.at(agent.x, agent.y);
        if (!here || here.condition >= 1) break;
        if (agent.inventory.wood < REPAIR_WOOD_COST) break;
        agent.inventory.wood -= REPAIR_WOOD_COST;
        this.buildings.repair(here.id, REPAIR_CONDITION_PER_TICK);
        agent.activityNote = `repairing the ${here.kind}`;
        break;
      }
      case 'share_observation': {
        const community = this.communities.get(agent.communityId);
        if (!community || !community.research.unlocked.has('communication')) break;
        const tile = this.weather.tileAt(agent.x, agent.y);

        // If the speaker had a threatening blob in their nearbyBlobs at
        // the moment of speaking, carry the most-threatening sighting
        // alongside the readings. This is what makes the share genuinely
        // valuable — upstream observers warn downstream agents.
        const sighting = pickThreateningSighting(obs.nearbyBlobs);

        const sharedEntry: SharedObservation = {
          agentId: agent.id,
          agentName: agent.name,
          temperatureC: tile.temperatureC,
          precipitation: tile.precipitation,
          tick: t,
          ...(sighting ? { sighting } : {}),
        };
        community.sharedObservations.push(sharedEntry);
        // Bound the pool so it doesn't grow forever — keep last 32 observations.
        while (community.sharedObservations.length > 32) {
          community.sharedObservations.shift();
        }
        this.events.emit({
          type: 'observation_shared',
          tick: t,
          fromAgentId: agent.id,
          fromAgentName: agent.name,
          communityId: community.id,
          temperatureC: tile.temperatureC,
          precipitation: tile.precipitation,
          ...(sighting ? { sighting } : {}),
        });
        // v3.x — Sharing is knowledge-bearing — 3 RP per share event.
        // A share that carries a real spatial sighting earns double — the
        // village just got actionable forecast information, not a tile
        // reading they could have collected themselves.
        const shareMult = callingDef(agent.archetype).shareRpMultiplier;
        community.research.contribute(
          (sighting ? RP_OBSERVATION_SHARE * 2 : RP_OBSERVATION_SHARE) * shareMult,
          this.events,
          t,
        );
        // Drop a journal entry on the speaker so reflection can pick up
        // the sharing behaviour as a habit and grade them on it later.
        agent.memory.append({
          tick: t,
          type: 'communication',
          note: sighting
            ? `Told the village about a ${sightingPhrase(sighting)}.`
            : 'Shared the day\'s readings with the village.',
          importance: sighting ? 0.7 : 0.3,
        });
        break;
      }
      default:
        break;
    }
  }

  /**
   * Wire a community's `ResearchLog` to the current research mode. In
   * player-choice mode (`config.research.mode === 'player'`) the log keeps
   * `autoPickOnUnlock=false` so each unlock halts at a UI prompt. In every
   * other mode (autonomous / vote / hybrid — defaults that pre-date the
   * player-choice rework) we restore the old "next goal picks itself"
   * behaviour and seed an initial goal if none is set, so existing tests
   * and headless runs continue to progress unattended.
   */
  private applyResearchModeDefaults(community: Community): void {
    const mode = this.config.research?.mode ?? 'autonomous';
    const log = community.research;
    if (mode === 'player') {
      log.autoPickOnUnlock = false;
      return;
    }
    log.autoPickOnUnlock = true;
    if (log.currentGoal === null) {
      log.setGoal(log.autoPickGoal());
    }
  }

  private computeReward(agent: Agent, prev: Observation): number {
    // Survival-focused outcome reward (spec 2.2). Positive for rising needs,
    // strong negative for death. Used by learning brains in 1C; RuleBased
    // ignores it.
    if (!agent.alive) return -1;
    let delta = 0;
    const prevNeeds = prev.self.needs;
    const nowNeeds = agent.needs;
    delta += (nowNeeds.food - prevNeeds.food) * 0.5;
    delta += (nowNeeds.water - prevNeeds.water) * 0.5;
    delta += (nowNeeds.warmth - prevNeeds.warmth) * 0.5;
    delta += (nowNeeds.energy - prevNeeds.energy) * 0.2;
    delta += (nowNeeds.health - prevNeeds.health) * 0.8;
    // Calling-specific action bonus — incentivises calling-aligned behaviour
    // for learning brains without touching the base survival reward.
    delta += callingActionBonus(agent.archetype, agent.lastAction.kind);
    return delta;
  }

  private isAdjacentToWater(x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= this.world.width || ny >= this.world.height) continue;
        if (this.world.terrainAt(nx, ny) === 'water') return true;
      }
    }
    return false;
  }

  private stepTowardNearestShelter(agent: Agent): void {
    let nearest: { x: number; y: number; d2: number } | null = null;
    for (const b of this.buildings.byKind('house')) {
      const d2 = (b.x - agent.x) ** 2 + (b.y - agent.y) ** 2;
      if (!nearest || d2 < nearest.d2) nearest = { x: b.x, y: b.y, d2 };
    }
    if (!nearest) return;
    const dx = Math.sign(nearest.x - agent.x) as -1 | 0 | 1;
    const dy = Math.sign(nearest.y - agent.y) as -1 | 0 | 1;
    const nx = Math.max(0, Math.min(this.world.width - 1, agent.x + dx));
    const ny = Math.max(0, Math.min(this.world.height - 1, agent.y + dy));
    agent.x = nx;
    agent.y = ny;
  }

  /**
   * v3.x — when an extreme event starts, mark each community as warned if
   * any of its agents had an accurate forecast for the relevant variable.
   * The brain's `getInspectionData().lastPrediction` carries the most-recent
   * prediction; we accept it as a warning when:
   *   storm    — predicted precipitation > 0.4 OR windSpeed > 10
   *   heatwave — predicted temperature > 26
   *   frost    — predicted temperature < 2
   *   drought  — predicted precipitation < 0.05 over the run-up
   * Only one warning per (community × kind × event); subsequent ticks of
   * the same event won't re-fire.
   */
  private detectExtremeWarnings(kind: import('./WeatherTypes').ExtremeEventKind, t: number): void {
    for (const community of this.communities.values()) {
      if (community.warningsActive.has(kind)) continue;
      const livingHere = community.livingAgents();
      let predictor: import('./Agent').Agent | null = null;
      for (const a of livingHere) {
        const insp = a.brain.getInspectionData();
        const pred = insp.lastPrediction;
        if (!pred) continue;
        let matched = false;
        if (kind === 'storm') {
          matched = (pred.precipitation > 0.4) || ((pred.windSpeed ?? 0) > 10);
        } else if (kind === 'heatwave') {
          matched = pred.temperatureC > 26;
        } else if (kind === 'frost') {
          matched = pred.temperatureC < 2;
        } else if (kind === 'drought') {
          // For drought, accept any agent whose prediction agreed that
          // precipitation would stay low (< 0.05). Ongoing dry spells get
          // forecast right by persistence forecasters.
          matched = pred.precipitation < 0.05;
        }
        if (matched) { predictor = a; break; }
      }
      if (predictor) {
        community.warningsActive.add(kind);
        this.events.emit({
          type: 'extreme_weather_warned',
          tick: t,
          kind,
          communityId: community.id,
          predictedBy: predictor.id,
        });
      }
    }
  }

  // --------------------------------------------------------------------
  // Spawn

  /**
   * v3C — drain the pending-respawns queue. Each entry is checked once: if
   * the delay has elapsed AND the community has the food + headroom to
   * support a new arrival, the agent is spawned with an inherited brain.
   * Otherwise the entry is left in place to retry next tick.
   */
  private processPendingRespawns(t: number): void {
    const respawn = this.config.population.respawn;
    if (!respawn?.enabled) {
      this.pendingRespawns.length = 0;
      return;
    }
    const remaining: { communityId: string; readyAtTick: number }[] = [];
    for (const pending of this.pendingRespawns) {
      if (t < pending.readyAtTick) {
        remaining.push(pending);
        continue;
      }
      const community = this.communities.get(pending.communityId);
      if (!community) continue; // community gone — drop silently
      const livingHere = community.livingAgents();
      if (livingHere.length >= respawn.maxPerCommunity) {
        // Cap reached — drop quietly.
        continue;
      }
      // Sum food across living inventories + community storage so famine
      // gates the birth.
      let foodOnHand = community.shared.food;
      for (const a of livingHere) foodOnHand += a.inventory.food;
      if (foodOnHand < respawn.requiresFood) {
        // Try again later — push back with a small delay.
        remaining.push({
          communityId: pending.communityId,
          readyAtTick: t + this.config.time.ticksPerDay,
        });
        continue;
      }
      this.spawnReplacementAgent(community, t);
    }
    this.pendingRespawns.length = 0;
    for (const r of remaining) this.pendingRespawns.push(r);
  }

  /**
   * v3C — spawn one replacement agent into a community. Uses brain
   * inheritance per `config.brains.inheritance`: 'full' clones the
   * highest-skill living agent's brain (preserving the learned policy);
   * 'off' starts the new brain fresh. The new agent inherits a copy of
   * the community's knowledge base as starter memory entries so accumulated
   * wisdom survives across generations.
   */
  private spawnReplacementAgent(community: Community, t: number): void {
    const startingPop = this.config.population.startingPopulation;
    const archetype =
      ARCHETYPE_IDS[(community.generationsPassed + community.size) % ARCHETYPE_IDS.length]!;
    const traits =
      this.config.population.traitMode === 'active'
        ? rollTraits(archetype, this.rng)
        : neutralTraits();
    const spawn = this.findNearestPassable(
      community.centre.x + this.rng.nextInt(-3, 3),
      community.centre.y + this.rng.nextInt(-3, 3),
    ) ?? { x: community.centre.x, y: community.centre.y };
    // Names — keep distinct from existing villagers.
    const taken = new Set<string>();
    for (const a of this.agents.values()) taken.add(a.name);
    const name = pickName(this.rng, taken);

    // Pick a donor — highest composite-skill living agent in the community.
    // Falls back to the highest-health agent if no skill samples have
    // accumulated yet (early game).
    const candidates = community.livingAgents();
    let donor: Agent | null = null;
    let bestScore = -Infinity;
    for (const a of candidates) {
      const skill = this.predictions.agentSkill(a.id);
      const score = skill.samples > 5 ? skill.composite : a.needs.health * 0.1;
      if (score > bestScore) {
        bestScore = score;
        donor = a;
      }
    }

    const inheritanceMode = this.config.brains.inheritance ?? 'full';
    const agentId = this.nextAgentId++;
    const agentSeed = combineSeeds(this.config.world.seed, AGENT_BRAIN_SEED_SALT, agentId);
    const rng = mulberry32(agentSeed);

    let brain;
    let inheritedFrom: string | null = null;
    if (donor && inheritanceMode === 'full') {
      // Clone the donor's brain via the existing serialise/deserialise path.
      brain = deserializeBrain(donor.brain.serialize() as BrainSerialisedState, rng);
      inheritedFrom = donor.name;
    } else {
      const kind = donor?.brain.type === 'rule_based'
        ? 'rule_based'
        : (this.config.brains.defaultBrainType);
      // Use the donor's brain *type* if we have one; otherwise fall back to
      // the config default. Lets a community of evolved q_learners keep
      // producing q_learners even if the player switched the default.
      const inheritedType =
        (donor?.brain.type as import('@/config').BrainType | undefined) ?? kind;
      brain = createBrain(inheritedType, rng);
    }

    const agent = new Agent({
      id: agentId,
      name,
      communityId: community.id,
      archetype,
      traits,
      brain,
      x: spawn.x,
      y: spawn.y,
      events: this.events,
    });
    agent.generation = (donor?.generation ?? 0) + 1;
    agent.inheritedFrom = inheritedFrom;

    // Seed the new agent's memory with the community knowledge base so the
    // village's accumulated wisdom carries forward.
    for (const e of community.knowledgeBase) {
      agent.memory.append({ ...e, tick: t });
    }
    // Apprenticeship for learning brains — full warmup again so the inherited
    // brain has time to integrate experiences before going solo.
    this.setupApprenticeship(agent, brain.type as import('@/config').BrainType);

    community.addAgent(agent);
    this.agents.set(agent.id, agent);
    community.generationsPassed += 1;

    this.events.emit({
      type: 'agent_spawned',
      tick: t,
      agentId: agent.id,
      communityId: community.id,
      archetype,
      brainType: agent.brain.type,
      x: agent.x,
      y: agent.y,
    });
    // Voice — pretend the population cap is the starter pop so the player
    // can see growth past the original count when scenarios allow it.
    void startingPop;
  }

  /**
   * Union of instrument kinds unlocked by a given community. Used by the
   * satellite-placement subscriber — it picks from this pool when spreading
   * extra copies around the map at T4+.
   */
  private unlockedInstrumentKinds(communityId: string): readonly InstrumentKind[] {
    const community = this.communities.get(communityId);
    if (!community) return [];
    const kinds = new Set<InstrumentKind>();
    for (const node of community.research.unlocked) {
      const list = INSTRUMENTS_BY_NODE[node] ?? [];
      for (const k of list) kinds.add(k);
    }
    return [...kinds];
  }

  private spawnInitialCommunity(): void {
    // Multi-settlement mode — iterate config.settlements.
    if (this.config.settlements && this.config.settlements.length > 0) {
      const takenNames = new Set<string>();
      this.config.settlements.forEach((s, idx) => this.spawnSettlement(s, idx, takenNames));
      return;
    }
    // Single-community fallback.
    const size = this.config.population.startingPopulation;
    if (size <= 0) return;

    const cx = Math.floor(this.world.width / 2);
    const cy = Math.floor(this.world.height / 2);
    const centre = this.findNearestPassable(cx, cy) ?? { x: cx, y: cy };

    const community = new Community({
      id: 'community-0',
      name: 'Willowmere',
      centre,
    });
    this.communities.set(community.id, community);
    this.applyResearchModeDefaults(community);

    this.placeStarterBuildings(centre, community.id);

    if (this.config.brains.defaultBrainType === 'evolutionary') {
      this.evolutionaryPops.set(
        community.id,
        new EvolutionaryPopulation({
          communityId: community.id,
          rng: mulberry32(combineSeeds(this.config.world.seed, 0xe0_10_a1_09)),
          generationTicks: () => 240,
          onEvent: (ev) => this.events.emit(ev),
        }),
      );
    }

    const takenNames = new Set<string>();
    const brainQueue = this.buildBrainQueue(size, this.config.brains.mix);
    for (let i = 0; i < size; i++) {
      const archetype = ARCHETYPE_IDS[i % ARCHETYPE_IDS.length]!;
      const traits =
        this.config.population.traitMode === 'active'
          ? rollTraits(archetype, this.rng)
          : neutralTraits();
      const spawn = this.findNearestPassable(
        centre.x + this.rng.nextInt(-3, 3),
        centre.y + this.rng.nextInt(-3, 3),
      ) ?? centre;
      const name = pickName(this.rng, takenNames);
      takenNames.add(name);
      const brainType = brainQueue[i] ?? this.config.brains.defaultBrainType;
      const agent = this.buildAgent(
        archetype,
        traits,
        spawn.x,
        spawn.y,
        community.id,
        name,
        brainType,
      );
      community.addAgent(agent);
      this.agents.set(agent.id, agent);
      this.events.emit({
        type: 'agent_spawned',
        tick: 0,
        agentId: agent.id,
        communityId: community.id,
        archetype: archetype,
        brainType: agent.brain.type,
        x: agent.x,
        y: agent.y,
      });
    }
  }

  /**
   * Build a deterministic, shuffled list of brain types — one per agent —
   * from a mix map. Slots beyond the allocated sum fall back to
   * config.brains.defaultBrainType.
   */
  private buildBrainQueue(
    size: number,
    mix: Readonly<Partial<Record<import('@/config').BrainType, number>>> = {},
  ): import('@/config').BrainType[] {
    const queue: import('@/config').BrainType[] = [];
    for (const [kind, count] of Object.entries(mix) as [
      import('@/config').BrainType,
      number,
    ][]) {
      for (let i = 0; i < Math.max(0, Math.floor(count)); i++) queue.push(kind);
    }
    while (queue.length < size) queue.push(this.config.brains.defaultBrainType);
    if (queue.length > size) queue.length = size;
    for (let i = queue.length - 1; i > 0; i--) {
      const j = this.rng.nextInt(0, i);
      const tmp = queue[i]!;
      queue[i] = queue[j]!;
      queue[j] = tmp;
    }
    return queue;
  }

  /** Multi-settlement spawn. Each settlement lands in its own region. */
  private spawnSettlement(
    spec: import('@/config').SettlementConfig,
    index: number,
    takenNames: Set<string>,
  ): void {
    const size = spec.populationSize;
    if (size <= 0) return;
    const cx = Math.max(1, Math.min(this.world.width - 2, Math.round(spec.location.x * this.world.width)));
    const cy = Math.max(1, Math.min(this.world.height - 2, Math.round(spec.location.y * this.world.height)));
    const centre = this.findNearestPassable(cx, cy) ?? { x: cx, y: cy };
    const id = spec.id ?? `community-${index}`;
    const name = spec.name ?? `Settlement ${index + 1}`;
    const community = new Community({ id, name, centre });
    this.communities.set(id, community);
    this.applyResearchModeDefaults(community);
    this.placeStarterBuildings(centre, id);

    if (this.config.brains.defaultBrainType === 'evolutionary') {
      this.evolutionaryPops.set(
        id,
        new EvolutionaryPopulation({
          communityId: id,
          rng: mulberry32(combineSeeds(this.config.world.seed, 0xe0_10_a1_09, index)),
          generationTicks: () => 240,
          onEvent: (ev) => this.events.emit(ev),
        }),
      );
    }

    const brainQueue = this.buildBrainQueue(size, spec.brainMix ?? {});
    for (let i = 0; i < size; i++) {
      const archetype = ARCHETYPE_IDS[i % ARCHETYPE_IDS.length]!;
      const traits =
        this.config.population.traitMode === 'active'
          ? rollTraits(archetype, this.rng)
          : neutralTraits();
      const spawn =
        this.findNearestPassable(
          centre.x + this.rng.nextInt(-3, 3),
          centre.y + this.rng.nextInt(-3, 3),
        ) ?? centre;
      const nm = pickName(this.rng, takenNames);
      takenNames.add(nm);
      const brainType = brainQueue[i] ?? this.config.brains.defaultBrainType;
      const agent = this.buildAgent(archetype, traits, spawn.x, spawn.y, id, nm, brainType);
      community.addAgent(agent);
      this.agents.set(agent.id, agent);
      this.events.emit({
        type: 'agent_spawned',
        tick: 0,
        agentId: agent.id,
        communityId: id,
        archetype,
        brainType: agent.brain.type,
        x: agent.x,
        y: agent.y,
      });
    }
  }

  /**
   * Place a starter village so the community begins as a real settlement.
   * Four houses (spec 2.4 + UX feedback: two was too few for 12 agents),
   * one storage, and one well placed near the nearest water.
   *
   * Placement scans outward from each desired offset until a free legal tile
   * is found, so villages still form on irregular terrain — the exact
   * positions vary by map seed but the count is reliable.
   */
  private placeStarterBuildings(
    centre: { x: number; y: number },
    communityId: string,
  ): void {
    const houseOffsets: { dx: number; dy: number }[] = [
      { dx: -1, dy: -1 },
      { dx: 1, dy: -1 },
      { dx: -1, dy: 1 },
      { dx: 1, dy: 1 },
    ];
    const placedTiles = new Set<string>();
    const key = (x: number, y: number): string => `${x},${y}`;
    for (const off of houseOffsets) {
      const spot = this.findFreePassable(
        centre.x + off.dx,
        centre.y + off.dy,
        placedTiles,
      );
      if (spot) {
        this.buildings.place('house', spot.x, spot.y, communityId, 0);
        placedTiles.add(key(spot.x, spot.y));
      }
    }
    const storageSpot = this.findFreePassable(centre.x, centre.y - 2, placedTiles);
    if (storageSpot) {
      this.buildings.place('storage', storageSpot.x, storageSpot.y, communityId, 0);
      placedTiles.add(key(storageSpot.x, storageSpot.y));
    }
    // Research building — enables the tech tree for this community.
    const researchSpot = this.findFreePassable(centre.x + 2, centre.y - 1, placedTiles);
    if (researchSpot) {
      this.buildings.place('research', researchSpot.x, researchSpot.y, communityId, 0);
      placedTiles.add(key(researchSpot.x, researchSpot.y));
    }
    const wellSpot = this.findNearestWaterAdjacent(centre.x, centre.y, 30);
    if (wellSpot && !placedTiles.has(key(wellSpot.x, wellSpot.y))) {
      this.buildings.place('well', wellSpot.x, wellSpot.y, communityId, 0);
    }
  }

  /** Returns the Community an agent belongs to (or undefined if orphaned). */
  communityOf(agentId: number): Community | undefined {
    const agent = this.agents.get(agentId);
    if (!agent) return undefined;
    return this.communities.get(agent.communityId);
  }

  private findFreePassable(
    cx: number,
    cy: number,
    exclude: ReadonlySet<string>,
  ): { x: number; y: number } | null {
    const maxR = 12;
    const key = (x: number, y: number): string => `${x},${y}`;
    for (let r = 0; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (r > 0 && Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= this.world.width || y >= this.world.height) continue;
          const kind = this.world.terrainAt(x, y);
          if (kind === 'water' || kind === 'rock') continue;
          if (this.buildings.at(x, y)) continue;
          if (exclude.has(key(x, y))) continue;
          return { x, y };
        }
      }
    }
    return null;
  }

  private findNearestWaterAdjacent(
    cx: number,
    cy: number,
    maxR: number,
  ): { x: number; y: number } | null {
    for (let r = 1; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= this.world.width || y >= this.world.height) continue;
          const kind = this.world.terrainAt(x, y);
          if (kind === 'water' || kind === 'rock') continue;
          // Check adjacency to water manually (BuildingLayer enforces this too).
          for (let ny = y - 1; ny <= y + 1; ny++) {
            for (let nx = x - 1; nx <= x + 1; nx++) {
              if (nx < 0 || ny < 0 || nx >= this.world.width || ny >= this.world.height) continue;
              if (this.world.terrainAt(nx, ny) === 'water') return { x, y };
            }
          }
        }
      }
    }
    return null;
  }

  private buildAgent(
    archetype: ArchetypeId,
    traits: Traits,
    x: number,
    y: number,
    communityId: string,
    name?: string,
    brainType?: import('@/config').BrainType,
  ): Agent {
    const agentId = this.nextAgentId;
    const agentSeed = combineSeeds(this.config.world.seed, AGENT_BRAIN_SEED_SALT, agentId);
    const kind = brainType ?? this.config.brains.defaultBrainType;
    const brain = createBrain(kind, mulberry32(agentSeed));
    const agent = new Agent({
      id: this.nextAgentId++,
      ...(name !== undefined ? { name } : {}),
      communityId,
      archetype,
      traits,
      brain,
      x,
      y,
      events: this.events,
    });
    // Install an imitation-learning mentor for learning brains.
    this.setupApprenticeship(agent, kind);
    // Keep ARCHETYPES reachable at construction for consumers of the barrel.
    void ARCHETYPES[archetype];
    return agent;
  }

  /** Attach a rule-based mentor to a learning agent and set its warmup window. */
  private setupApprenticeship(agent: Agent, kind: import('@/config').BrainType): void {
    if (kind === 'rule_based') return;
    const trainingCfg = this.config.brains.training;
    // Rework v2 — training harness flag: mentor supervises indefinitely so
    // the learner has zero risk of dying during the training run.
    const indefinite = trainingCfg?.indefiniteMentor === true;
    const warmupDays = trainingCfg?.warmupDays ?? 60;
    let until: number;
    if (kind === 'evolutionary') {
      // Evolutionary needs DEATHS to drive selection — indefinite mentoring
      // would defeat the architecture. Always use the short evolutionary
      // warmup so generations turn over. Training-mode runs pair this with
      // population.respawn enabled to maintain headcount.
      until = EVOLUTIONARY_WARMUP_TICKS;
    } else if (indefinite) {
      // Other learners get a permanent mentor so they never die during the
      // training run. They still observe / predict / learn every tick — the
      // mentor just picks the action so survival is guaranteed.
      until = Number.MAX_SAFE_INTEGER;
    } else {
      if (warmupDays <= 0) return;
      until = warmupDays * this.config.time.ticksPerDay;
    }
    const mentorSeed = combineSeeds(
      this.config.world.seed,
      AGENT_MENTOR_SEED_SALT,
      agent.id,
    );
    agent.mentor = createBrain('rule_based', mulberry32(mentorSeed));
    agent.apprenticeUntilTick = until;
    // Drain taper extends 30 in-game days past the end of the warmup so the
    // training wheels come off gradually.
    agent.drainTaperUntilTick = until + DRAIN_TAPER_DAYS * this.config.time.ticksPerDay;
  }

  private findNearestPassable(cx: number, cy: number): { x: number; y: number } | null {
    const maxR = Math.max(this.world.width, this.world.height);
    for (let r = 0; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue; // ring
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= this.world.width || y >= this.world.height) continue;
          const kind = this.world.terrainAt(x, y);
          if (kind === 'water' || kind === 'rock') continue;
          return { x, y };
        }
      }
    }
    return null;
  }

  // --------------------------------------------------------------------
  // Snapshot

  getFullState(): EngineSnapshot {
    return {
      version: 2,
      tick: this.currentTick,
      gameDay: this.gameDay,
      year: this.year,
      season: this.currentSeason,
      speed: this.speed,
      config: this.config,
      world: this.world.toSnapshot(),
      weather: this.weather.toSnapshot(),
      agents: [...this.agents.values()].map((a) => a.toSnapshot()),
      communities: [...this.communities.values()].map((c) => c.toSnapshot()),
      buildings: this.buildings.toSnapshot(),
      crops: this.crops.toSnapshot(),
      predictions: this.predictions.toSnapshot(),
      instruments: this.instruments.toSnapshot(),
    };
  }

  loadFullState(snapshot: EngineSnapshot): void {
    if (snapshot.version !== 2) {
      throw new Error(`Unknown snapshot version ${snapshot.version}`);
    }
    if (snapshot.world.seed !== this.world.seed) {
      throw new Error(
        `Snapshot world seed ${snapshot.world.seed} does not match current world seed ${this.world.seed}`,
      );
    }
    this.currentTick = snapshot.tick;
    this.currentSeason = snapshot.season;
    this.speed = snapshot.speed;
    this.weather.restoreFromSnapshot(snapshot.weather);
    this.buildings.restoreFromSnapshot(snapshot.buildings);
    this.crops.restoreFromSnapshot(snapshot.crops);
    this.predictions.restoreFromSnapshot(snapshot.predictions);
    if (snapshot.instruments) this.instruments.restoreFromSnapshot(snapshot.instruments);

    // Restore communities and agents via the BrainFactory so every brain
    // type round-trips through its serialized form.
    this.communities.clear();
    this.agents.clear();
    for (const c of snapshot.communities) {
      const community = new Community({
        id: c.id,
        name: c.name,
        centre: { x: c.centre.x, y: c.centre.y },
      });
      community.shared = { ...c.shared };
      if (c.knowledgeBase) {
        community.knowledgeBase = c.knowledgeBase.map((e) => ({ ...e }));
      }
      if (c.generationsPassed !== undefined) {
        community.generationsPassed = c.generationsPassed;
      }
      if (c.firstVisitedTiles) {
        for (const k of c.firstVisitedTiles) community.firstVisitedTiles.add(k);
      }
      if (c.research) community.research.restoreFromSnapshot(c.research);
      this.communities.set(community.id, community);
      this.applyResearchModeDefaults(community);
    }
    for (const snap of snapshot.agents) {
      const rng = mulberry32(combineSeeds(this.world.seed, AGENT_BRAIN_SEED_SALT, snap.id));
      const brain = deserializeBrain(snap.brain as BrainSerialisedState, rng);
      const agent = new Agent({
        id: snap.id,
        name: snap.name,
        communityId: snap.communityId,
        archetype: snap.archetype,
        traits: snap.traits,
        brain,
        x: snap.x,
        y: snap.y,
        events: this.events,
      });
      agent.needs = { ...snap.needs };
      agent.inventory = { ...snap.inventory };
      agent.memory.restoreFromSnapshot(snap.memory);
      if (snap.wintersSurvived !== undefined) agent.wintersSurvived = snap.wintersSurvived;
      if (snap.generation !== undefined) agent.generation = snap.generation;
      if (snap.inheritedFrom !== undefined) agent.inheritedFrom = snap.inheritedFrom;
      // Reinstate apprenticeship if the snapshot still has time on it.
      if (snap.apprenticeUntilTick != null && snap.apprenticeUntilTick > this.currentTick) {
        const mentorSeed = combineSeeds(this.world.seed, AGENT_MENTOR_SEED_SALT, snap.id);
        agent.mentor = createBrain('rule_based', mulberry32(mentorSeed));
        agent.apprenticeUntilTick = snap.apprenticeUntilTick;
        agent.drainTaperUntilTick =
          snap.apprenticeUntilTick + DRAIN_TAPER_DAYS * this.config.time.ticksPerDay;
      }
      this.agents.set(agent.id, agent);
      const community = this.communities.get(snap.communityId);
      if (community) community.addAgent(agent);
    }
    this.nextAgentId =
      snapshot.agents.reduce((m, a) => (a.id > m ? a.id : m), 0) + 1;
  }
}

/**
 * Survival-instinct override. Fires whenever an agent is at meaningful risk
 * of a preventable death OR when conditions strongly favour basic
 * self-care (winter cold, night with idle hands). Applies to every brain
 * type, every tick — these are instincts, not learned behaviour. The
 * override raises action selection above the brain's choice when the brain
 * isn't already doing the right thing.
 *
 * Returns null if the brain's chosen action is acceptable. Otherwise
 * returns a replacement action and a short note for the inspector.
 *
 * The thresholds were raised in sweep4/3 after playtesting showed agents
 * dying at the old health<0.2 / food<0.15 thresholds — by the time those
 * fired the death cascade had already started.
 */
function emergencyOverride(
  agent: Agent,
  available: readonly Action[],
  obs: Observation,
  season: Season,
  stormWarned = false,
): { action: Action; note: string } | null {
  const canShelter = available.some((a) => a.kind === 'seek_shelter');
  const canEat = available.some((a) => a.kind === 'eat');
  const canDrink = available.some((a) => a.kind === 'drink');
  const canRest = available.some((a) => a.kind === 'rest');

  // --- Strong emergencies — force-correct away from death cascade. ---

  // Hunger — eat reserves before starvation closes in.
  if (agent.needs.food < 0.20 && agent.inventory.food > 0 && canEat) {
    return { action: { kind: 'eat' }, note: 'emergency: eating reserves' };
  }
  // Thirst — drink reserves.
  if (agent.needs.water < 0.20 && agent.inventory.water > 0 && canDrink) {
    return { action: { kind: 'drink' }, note: 'emergency: drinking reserves' };
  }
  // Failing health — drag indoors so passive recovery can bite.
  if (agent.needs.health < 0.30 && !obs.inShelter && canShelter) {
    return { action: { kind: 'seek_shelter' }, note: 'emergency: seeking shelter' };
  }
  // Hypothermia threshold raised so the override fires earlier (warmth
  // drops fast in winter wind/rain).
  if (agent.needs.warmth < 0.20 && !obs.inShelter && canShelter) {
    return { action: { kind: 'seek_shelter' }, note: 'emergency: freezing' };
  }

  // v3.x — Storm-warned communities pre-shelter. The agent's own forecast
  // told them this storm was coming; their neighbours act on that warning.
  if (stormWarned && !obs.inShelter && canShelter) {
    return { action: { kind: 'seek_shelter' }, note: 'instinct: heeding storm warning' };
  }

  // --- Seasonal instinct — winter sends agents home long before warmth
  //     hits crisis. Half-warmth on a winter day is already dangerous. ---
  if (season === 'winter' && !obs.inShelter && agent.needs.warmth < 0.50 && canShelter) {
    return { action: { kind: 'seek_shelter' }, note: 'instinct: winter shelter' };
  }

  // --- Night instinct — agents with no urgent needs head indoors when
  //     darkness falls so they can rest properly. Skipped in summer (the
  //     long-day season) to avoid trapping curious explorers all night. ---
  if (
    obs.tier0Sense.isDay === 0 &&
    season !== 'summer' &&
    !obs.inShelter &&
    agent.needs.food > 0.4 &&
    agent.needs.water > 0.4 &&
    agent.needs.health > 0.5 &&
    canShelter
  ) {
    return { action: { kind: 'seek_shelter' }, note: 'instinct: bedding down' };
  }

  // --- Energy instinct — exhausted agents who are already inside should
  //     rest, not wander further. Cheap and prevents thrash deaths. ---
  if (agent.needs.energy < 0.20 && obs.inShelter && canRest) {
    return { action: { kind: 'rest' }, note: 'instinct: resting' };
  }

  return null;
}

