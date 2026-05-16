// EventBus — typed pub/sub for all significant simulation events.
//
// Spec 3.2.4 mandates an event bus so that UI, event log, and exporter can
// subscribe independently without coupling to the simulation engine.
// v2B's timeline, v4A's Python replay, and v3's verification all consume this
// same stream, so every new event type widens the discriminated union below.
//
// Design notes:
// - Typed by a discriminated union keyed by `type`, so `bus.on('tick', ...)`
//   gives the handler the correctly narrowed payload with no casts.
// - `on` returns an unsubscribe function to keep handler lifecycle local.
// - Handler errors are caught and reported to `onHandlerError` so that one
//   broken listener cannot halt the simulation tick.

import type { Season } from './Season';
import type { ExtremeEventKind } from './WeatherTypes';
import type { SharedSighting } from './Community';

/** Core event shape. Every event carries the tick it was emitted on. */
interface BaseEvent {
  tick: number;
}

export interface TickEvent extends BaseEvent {
  type: 'tick';
  gameDay: number;
  year: number;
  season: Season;
}

export interface SeasonChangeEvent extends BaseEvent {
  type: 'season_change';
  from: Season;
  to: Season;
  year: number;
}

export interface WeatherUpdateEvent extends BaseEvent {
  type: 'weather_update';
  regionalMeanTemperature: number;
  regionalMeanPrecipitation: number;
  regionalMeanPressure: number;
  regionalMeanWindSpeed: number;
  regionalMeanHumidity: number;
  regionalMeanCloudCover: number;
  z500Anomaly: number;
}

export interface ExtremeWeatherEvent extends BaseEvent {
  type: 'extreme_weather';
  kind: ExtremeEventKind;
  phase: 'start' | 'end';
  intensity: number;
}

export interface SpeedChangeEvent extends BaseEvent {
  type: 'speed_change';
  from: string;
  to: string;
}

// ---- Phase 1B events ----

export type AgentDeathCause = 'starvation' | 'exposure' | 'dehydration' | 'health';
export type AgentNeedName = 'food' | 'warmth' | 'health' | 'water' | 'energy';
export type CropLossReason = 'frost' | 'drought' | 'storm' | 'out_of_season';
export type BuildingKind = 'house' | 'farm' | 'storage' | 'well' | 'research';

export interface AgentSpawnedEvent extends BaseEvent {
  type: 'agent_spawned';
  agentId: number;
  communityId: string;
  archetype: string;
  brainType: string;
  x: number;
  y: number;
}

export interface AgentActionEvent extends BaseEvent {
  type: 'agent_action';
  agentId: number;
  action: string;
  x: number;
  y: number;
}

export interface AgentNeedCrossedEvent extends BaseEvent {
  type: 'agent_need_crossed';
  agentId: number;
  need: AgentNeedName;
  direction: 'critical' | 'recovered';
}

export interface AgentDiedEvent extends BaseEvent {
  type: 'agent_died';
  agentId: number;
  cause: AgentDeathCause;
}

export interface AgentPredictionScoredEvent extends BaseEvent {
  type: 'agent_prediction_scored';
  agentId: number;
  forTick: number;
  temperatureError: number;
  precipitationError: number;
  brierComponent: number;
}

export interface CropPlantedEvent extends BaseEvent {
  type: 'crop_planted';
  cropId: number;
  x: number;
  y: number;
  plantedBy: number;
}

export interface CropHarvestedEvent extends BaseEvent {
  type: 'crop_harvested';
  cropId: number;
  x: number;
  y: number;
  yield: number;
  harvestedBy: number;
}

export interface CropLostEvent extends BaseEvent {
  type: 'crop_lost';
  cropId: number;
  x: number;
  y: number;
  reason: CropLossReason;
}

export interface BuildingPlacedEvent extends BaseEvent {
  type: 'building_placed';
  buildingId: number;
  kind: BuildingKind;
  x: number;
  y: number;
  communityId: string;
}

export interface BuildingDemolishedEvent extends BaseEvent {
  type: 'building_demolished';
  buildingId: number;
}

export interface GameOverEvent extends BaseEvent {
  type: 'game_over';
  reason: 'extinction' | 'player_ended' | 'victory';
  /** Per-cause death tally across the run — useful for a summary screen. */
  deathsByCause: Readonly<Partial<Record<AgentDeathCause, number>>>;
  totalDeaths: number;
  /** Game days elapsed when extinction hit, for display. */
  gameDay: number;
  year: number;
}

// ---- Phase 1C events ----

export interface BrainLearnedEvent extends BaseEvent {
  type: 'brain_learned';
  agentId: number;
  brainType: string;
  /** Optional magnitude of change: loss value, Bellman delta, etc. */
  magnitude: number;
}

export interface BrainGenerationEvent extends BaseEvent {
  type: 'brain_generation';
  communityId: string;
  brainType: string;
  generation: number;
  bestFitness: number;
}

// ---- Phase 1D events ----

export interface TechUnlockedEvent extends BaseEvent {
  type: 'tech_unlocked';
  communityId: string;
  tier: number;
  /** Optional node identifier — present once the branching tech tree landed.
   *  Consumers that need to distinguish `communication` from `circulation`
   *  (both live at numeric tier 5) should read this. */
  node?: string;
}

export interface ObservationSharedEvent extends BaseEvent {
  type: 'observation_shared';
  fromAgentId: number;
  /** Speaker's display name — populated for chronicle dialogue. */
  fromAgentName?: string;
  communityId: string;
  temperatureC: number;
  precipitation: number;
  /**
   * Spatial sighting carried with the share, if the speaker had a
   * threatening blob in their nearbyBlobs at the moment they spoke.
   * Lets the chronicle write the share as proper dialogue:
   *   "Bram saw a storm to the west and warned the village."
   */
  sighting?: SharedSighting;
}

/**
 * Periodic reflection cycle produced a higher-level insight for an agent.
 * Carries the note text and the importance score so Chronicle can decide
 * whether to surface the line as a narrative entry. v2A — emitted by the
 * `reflectAgent` cycle alongside the MemoryStream additions.
 */
export interface AgentReflectedEvent extends BaseEvent {
  type: 'agent_reflected';
  agentId: number;
  note: string;
  importance: number;
}

/**
 * Emergent role specialisation crystallised (v3D). The engine periodically
 * checks each agent's rolling action distribution; when the dominant role
 * changes — e.g. Generalist → Farmer, Farmer → Scholar — it fires this
 * event with both labels. Chronicle surfaces first crystallisations
 * (anything → non-generalist, once per agent) as narrative beats.
 */
export interface AgentRoleAssignedEvent extends BaseEvent {
  type: 'agent_role_assigned';
  agentId: number;
  /** Previous role — 'generalist' if this is the agent's first crystallisation. */
  fromRole: string;
  /** New role assignment. */
  toRole: string;
}

/**
 * v3.x — an agent's forecast accurately predicted an extreme-weather event
 * about to start. The community gets a warning banner and agents start
 * preparing (auto-shelter for storms, etc.). Fired once per
 * (community × extreme kind × event start). Chronicle narrates it.
 */
export interface ExtremeWeatherWarnedEvent extends BaseEvent {
  type: 'extreme_weather_warned';
  kind: ExtremeEventKind;
  communityId: string;
  /** Agent whose prediction we credited. */
  predictedBy: number;
}

/**
 * Rework v1 — forecast market payout at a season boundary. Each village's
 * recent forecast skill is compared; payouts in food are zero-sum across
 * villages (positive = received, negative = surrendered). Fires once per
 * (season-change × community) when market is enabled. Drives divergence
 * by rewarding villages whose strategies beat their neighbours'.
 */
export interface MarketPayoutEvent extends BaseEvent {
  type: 'market_payout';
  communityId: string;
  /** This village's mean composite skill in the season just past, [0,1]. */
  meanSkill: number;
  /** Food gained (>0) or lost (<0). Sums to ~0 across communities each round. */
  payoutFood: number;
  /** Rank within this market round, 1 = best. */
  rank: number;
  /** Number of villages competing this round (informative). */
  participants: number;
}

/**
 * Rework v1 — a climate regime shift has fired. The weather provider's
 * underlying parameters (mean temperature offset, precip multiplier, etc.)
 * just step-changed. Fired once per shift; Chronicle surfaces it as a
 * narrative beat. Drives divergence by exposing each architecture's
 * adaptation speed to unseen conditions.
 */
export interface RegimeShiftEvent extends BaseEvent {
  type: 'regime_shift';
  /** Human-readable label for the shift (e.g. "cold-bias", "storm-surge"). */
  label: string;
  /** Free-form description for chronicle, kept short. */
  description: string;
}

/**
 * A physical instrument was placed in the world — usually as a visible
 * consequence of a tech-tree unlock. The Valley Chronicle detector and the
 * renderer both listen for this event. Kinds map to pixel-art sprites.
 */
export type InstrumentKind =
  | 'thermometer'
  | 'rain_gauge'
  | 'anemometer'
  | 'wind_vane'
  | 'barometer'
  | 'hygrometer'
  | 'stevenson_screen'
  | 'signal_tower'
  | 'observatory'
  | 'radar';

export interface InstrumentPlacedEvent extends BaseEvent {
  type: 'instrument_placed';
  instrumentId: number;
  kind: InstrumentKind;
  communityId: string;
  tier: number;
  x: number;
  y: number;
}

/** Discriminated union of every emittable event. Extend as phases land. */
export type SimEvent =
  | TickEvent
  | SeasonChangeEvent
  | WeatherUpdateEvent
  | ExtremeWeatherEvent
  | SpeedChangeEvent
  | AgentSpawnedEvent
  | AgentActionEvent
  | AgentNeedCrossedEvent
  | AgentDiedEvent
  | AgentPredictionScoredEvent
  | CropPlantedEvent
  | CropHarvestedEvent
  | CropLostEvent
  | BuildingPlacedEvent
  | BuildingDemolishedEvent
  | GameOverEvent
  | BrainLearnedEvent
  | BrainGenerationEvent
  | TechUnlockedEvent
  | ObservationSharedEvent
  | InstrumentPlacedEvent
  | AgentReflectedEvent
  | AgentRoleAssignedEvent
  | ExtremeWeatherWarnedEvent
  | MarketPayoutEvent
  | RegimeShiftEvent;

export type SimEventType = SimEvent['type'];

/** Map from event tag to the payload handlers receive. */
type EventByType = {
  [K in SimEventType]: Extract<SimEvent, { type: K }>;
};

export type EventHandler<K extends SimEventType> = (event: EventByType[K]) => void;

/** Shorthand used when subscribing to every event (telemetry, logging, export). */
export type AnyEventHandler = (event: SimEvent) => void;

export type Unsubscribe = () => void;

export class EventBus {
  private readonly handlers: Map<SimEventType, Set<EventHandler<SimEventType>>> = new Map();
  private readonly anyHandlers: Set<AnyEventHandler> = new Set();
  private emitting = 0;

  /** Optional hook for handler errors. Default: log to console. */
  onHandlerError: (error: unknown, event: SimEvent) => void = (error, event) => {
    // eslint-disable-next-line no-console
    console.error('[EventBus] handler threw on event', event, error);
  };

  on<K extends SimEventType>(type: K, handler: EventHandler<K>): Unsubscribe {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    // The cast is safe: handlers are stored keyed by their event type tag,
    // and `emit` only dispatches events whose tag matches the key.
    set.add(handler as EventHandler<SimEventType>);
    return () => {
      this.handlers.get(type)?.delete(handler as EventHandler<SimEventType>);
    };
  }

  onAny(handler: AnyEventHandler): Unsubscribe {
    this.anyHandlers.add(handler);
    return () => {
      this.anyHandlers.delete(handler);
    };
  }

  emit(event: SimEvent): void {
    this.emitting++;
    try {
      const specific = this.handlers.get(event.type);
      if (specific) {
        // Iterate a snapshot so handlers can unsubscribe during dispatch safely.
        for (const handler of [...specific]) {
          try {
            (handler as EventHandler<typeof event.type>)(event as EventByType[typeof event.type]);
          } catch (error) {
            this.onHandlerError(error, event);
          }
        }
      }
      if (this.anyHandlers.size > 0) {
        for (const handler of [...this.anyHandlers]) {
          try {
            handler(event);
          } catch (error) {
            this.onHandlerError(error, event);
          }
        }
      }
    } finally {
      this.emitting--;
    }
  }

  clear(): void {
    if (this.emitting > 0) {
      throw new Error('EventBus.clear() called during emit()');
    }
    this.handlers.clear();
    this.anyHandlers.clear();
  }

  /** Count of registered handlers across all event types — used by tests. */
  get handlerCount(): number {
    let total = this.anyHandlers.size;
    for (const set of this.handlers.values()) total += set.size;
    return total;
  }
}
