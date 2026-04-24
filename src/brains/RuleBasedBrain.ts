// RuleBasedBrain — hand-coded heuristic brain, the Phase 1B baseline.
//
// Spec 2.2: this is the "control group" for brain-type comparison. 1C adds
// Q-learning, PPO, NN, and evolutionary brains; all four must beat this
// baseline to earn their keep in the project.
//
// Behaviour — priority list, first match wins:
//   1. If any need is critically low AND inventory can fix it → eat / drink / rest.
//   2. If warmth is low AND we have a shelter action available → seek_shelter.
//   3. If on fertile soil in spring → plant.
//   4. If a mature crop is at my feet in autumn → harvest.
//   5. If energy is OK and food is low → gather food.
//   6. If water is low and we are on water → drink (use inventory) or gather water.
//   7. Wander step biased by curiosity trait, else rest.
//
// Predictions:
//   predict(nextTick) — Markov baseline: tomorrow's temperature and precip
//   equal today's, with a small seasonal drift towards the mean and a
//   confidence boost if the z500 signal would have been visible (tier
//   gating in 1D; ignored in 1B where tier 0 only gives local senses).
//
// This brain does NOT learn. learn() is a no-op. It still records its last
// action and last prediction for the inspector UI.

import type {
  Action,
  BrainInspectionData,
  BrainInterface,
  BrainSerialisedState,
  Observation,
} from './BrainInterface';
import type { WeatherPrediction } from '@/simulation';
import { mulberry32, type Rng } from '@/utils';

const CRIT = 0.25;
const LOW = 0.4;

/** In autumn, start building shelter if this many tiles from the nearest house. */
const SHELTER_GAP_TILES = 6;
/** Wood the brain reserves for a build action before triggering `build:house`. */
const BUILD_WOOD_TARGET = 2;

interface SerialisedRuleBrain {
  // Nothing to persist for a stateless brain, but keep the shape stable so
  // later savefile migrations have a place to put data.
  version: 1;
}

export interface RuleBasedBrainInit {
  /** Optional seeded RNG. Defaults to mulberry32(1) for reproducible tests. */
  rng?: Rng;
}

export class RuleBasedBrain implements BrainInterface {
  readonly type = 'rule_based' as const;

  private readonly rng: Rng;
  private lastObs: Observation | null = null;
  private lastAction: Action = { kind: 'rest' };
  private lastPrediction: WeatherPrediction | null = null;

  constructor(init: RuleBasedBrainInit = {}) {
    this.rng = init.rng ?? mulberry32(1);
  }

  observe(observation: Observation): void {
    this.lastObs = observation;
  }

  predict(forTick: number): WeatherPrediction {
    // Persistence forecast: assume the next tick looks like this one.
    // Confidence is low and constant — we have no sense of uncertainty yet.
    const obs = this.lastObs;
    const prediction: WeatherPrediction = obs
      ? {
          forTick,
          temperatureC: obs.localWeather.temperatureC,
          precipitation: obs.localWeather.precipitation,
          confidence: 0.2,
        }
      : { forTick, temperatureC: 10, precipitation: 0, confidence: 0 };
    this.lastPrediction = prediction;
    return prediction;
  }

  decideAction(available: readonly Action[]): Action {
    const obs = this.lastObs;
    if (!obs) {
      this.lastAction = this.pickSafe(available, { kind: 'rest' });
      return this.lastAction;
    }

    const needs = obs.self.needs;
    const inv = obs.self.carrying;
    const { curiosity } = obs.self.traits;
    const nearby = obs.nearby;

    // Rule 1 — critical needs with an immediate fix from inventory.
    if (needs.food < CRIT && inv.food > 0) return this.commit({ kind: 'eat' }, available);
    if (needs.water < CRIT && inv.water > 0) return this.commit({ kind: 'drink' }, available);
    if (needs.energy < CRIT) return this.commit({ kind: 'rest' }, available);

    // Rule 2 — warmth management.
    // Thresholds are season-aware: in winter we seek shelter far earlier
    // (0.75) because exposure outruns warmth drain; in autumn we pre-empt
    // trouble by heading home at 0.6; in mild seasons we only react to
    // actual cold.
    const shelterThreshold = (() => {
      if (obs.season === 'winter') return 0.75;
      if (obs.season === 'autumn') return 0.6;
      return LOW;
    })();
    if (needs.warmth < shelterThreshold && !obs.inShelter) {
      if (available.some((a) => a.kind === 'seek_shelter')) {
        return this.commit({ kind: 'seek_shelter' }, available);
      }
      const stepToShelter = this.stepToward(nearby.shelter);
      if (stepToShelter) return this.commit(stepToShelter, available);
    }

    // Rule 2b — in winter, drift home when the day is cold enough to be
    // dangerous. On mild winter days, curious agents (curiosity > 0.7) are
    // allowed to venture out and gather; everyone else still heads home.
    if (obs.season === 'winter' && !obs.inShelter) {
      const mildWinter = obs.localWeather.temperatureC > 4;
      const curious = curiosity > 0.7;
      if (!(mildWinter && curious)) {
        if (available.some((a) => a.kind === 'seek_shelter')) {
          return this.commit({ kind: 'seek_shelter' }, available);
        }
      }
    }

    // Rule 2c — research when safe. If needs are fine, warmth is OK, and the
    // agent is standing at a research building, spend a tick on research.
    if (
      needs.food > LOW && needs.water > LOW && needs.warmth > LOW && needs.energy > CRIT &&
      available.some((a) => a.kind === 'research')
    ) {
      return this.commit({ kind: 'research' }, available);
    }

    // Rule 2d — if the community has tier-4 communication unlocked and we're
    // nowhere near a crisis, contribute an observation to the pool sometimes.
    if (
      available.some((a) => a.kind === 'share_observation') &&
      needs.food > 0.5 && needs.water > 0.5 && this.rng.chance(0.08)
    ) {
      return this.commit({ kind: 'share_observation', targetAgentId: 0 }, available);
    }

    // Rule 3 — seasonal farming.
    if (obs.season === 'spring' && obs.terrain === 'fertile_soil' &&
        available.some((a) => a.kind === 'plant')) {
      return this.commit({ kind: 'plant' }, available);
    }
    if ((obs.season === 'autumn' || obs.season === 'summer') &&
        available.some((a) => a.kind === 'harvest')) {
      return this.commit({ kind: 'harvest' }, available);
    }

    // Rule 3b — autumn shelter prep. Before winter bites, either build a new
    // house where we stand (if we're carrying enough wood and on buildable
    // terrain) or head to the nearest forest to chop wood.
    if (obs.season === 'autumn' || (obs.season === 'summer' && needs.warmth < 0.7)) {
      const farFromShelter =
        !nearby.shelter || nearby.shelter.distance > SHELTER_GAP_TILES;
      if (farFromShelter) {
        if (inv.wood >= BUILD_WOOD_TARGET &&
            available.some((a) => a.kind === 'build' && a.building === 'house')) {
          return this.commit({ kind: 'build', building: 'house' }, available);
        }
        // Not enough wood — head toward woods or chop here.
        if (available.some((a) => a.kind === 'gather' && a.resource === 'wood')) {
          return this.commit({ kind: 'gather', resource: 'wood' }, available);
        }
        const step = this.stepToward(nearby.wood);
        if (step) return this.commit(step, available);
      }
    }

    // Rule 4 — foraging. If the right gather is on this tile, gather. Otherwise
    // step toward the nearest visible source. This is the key goal-seeking
    // behaviour that lets the baseline survive multiple seasons.
    if (this.needsGather('food', needs, inv)) {
      if (available.some((a) => a.kind === 'gather' && a.resource === 'food')) {
        return this.commit({ kind: 'gather', resource: 'food' }, available);
      }
      const step = this.stepToward(nearby.food);
      if (step) return this.commit(step, available);
    }
    if (this.needsGather('water', needs, inv)) {
      if (available.some((a) => a.kind === 'gather' && a.resource === 'water')) {
        return this.commit({ kind: 'gather', resource: 'water' }, available);
      }
      const step = this.stepToward(nearby.water);
      if (step) return this.commit(step, available);
    }

    // Rule 5 — purposeful drift. Even when everything is fine the agent should
    // be moving — exploring, heading to known water/food/shelter, or making
    // their way home. We pick a destination based on a round-robin of
    // visible targets biased by curiosity, then step toward it. Agents are
    // visibly doing something from tick 0.
    const curiosityBias = this.rng.chance(0.4 + curiosity * 0.3);
    const targetHint = curiosityBias
      ? this.pickFarAway(nearby)
      : this.pickClosest(nearby);
    const driftStep = this.stepToward(targetHint);
    if (driftStep) return this.commit(driftStep, available);

    // Fallback — random step so the agent is never frozen. Only rests when
    // energy is below half.
    if (needs.energy < 0.5) return this.commit({ kind: 'rest' }, available);
    const fallbackDir = this.randomDirection();
    return this.commit({ kind: 'move', dx: fallbackDir.dx, dy: fallbackDir.dy }, available);
  }

  private pickClosest(nearby: Observation['nearby']): Observation['nearby']['food'] | null {
    const candidates: Observation['nearby']['food'][] = [
      nearby.water,
      nearby.food,
      nearby.shelter,
    ];
    let best: Observation['nearby']['food'] | null = null;
    for (const c of candidates) {
      if (!c) continue;
      if (!best || c.distance < best.distance) best = c;
    }
    return best;
  }

  private pickFarAway(nearby: Observation['nearby']): Observation['nearby']['food'] | null {
    const candidates: Observation['nearby']['food'][] = [
      nearby.wood,
      nearby.fertileSoil,
      nearby.food,
    ];
    let best: Observation['nearby']['food'] | null = null;
    for (const c of candidates) {
      if (!c) continue;
      if (!best || c.distance > best.distance) best = c;
    }
    return best;
  }

  private randomDirection(): { dx: -1 | 0 | 1; dy: -1 | 0 | 1 } {
    const directions: { dx: -1 | 0 | 1; dy: -1 | 0 | 1 }[] = [
      { dx: 1, dy: 0 }, { dx: -1, dy: 0 },
      { dx: 0, dy: 1 }, { dx: 0, dy: -1 },
      { dx: 1, dy: 1 }, { dx: -1, dy: -1 },
      { dx: 1, dy: -1 }, { dx: -1, dy: 1 },
    ];
    return directions[this.rng.nextInt(0, directions.length - 1)]!;
  }

  /**
   * Consume an inventory resource now, or gather to refill it if the need is
   * approaching low. Triggers gather when either the need is low OR the
   * inventory is nearly empty (so we top up before the next crisis).
   */
  private needsGather(
    resource: 'food' | 'water',
    needs: Observation['self']['needs'],
    inv: Observation['self']['carrying'],
  ): boolean {
    return needs[resource] < LOW || inv[resource] < 0.5;
  }

  /**
   * Turn a directional resource hint into a 1-step move in the best diagonal
   * direction. Returns null if there is no visible resource.
   */
  private stepToward(hint: Observation['nearby']['food']): Action | null {
    if (!hint) return null;
    const dx = (Math.sign(hint.dx) | 0) as -1 | 0 | 1;
    const dy = (Math.sign(hint.dy) | 0) as -1 | 0 | 1;
    if (dx === 0 && dy === 0) return null;
    return { kind: 'move', dx, dy };
  }

  learn(_reward: number, _next: Observation): void {
    // No-op — rule-based brain does not adapt.
  }

  getInspectionData(): BrainInspectionData {
    const data: BrainInspectionData = { brainType: this.type };
    if (this.lastAction) data.lastAction = this.lastAction;
    if (this.lastPrediction) data.lastPrediction = this.lastPrediction;
    return data;
  }

  serialize(): BrainSerialisedState {
    const data: SerialisedRuleBrain = { version: 1 };
    return { kind: this.type, data };
  }

  // --------------------------------------------------------------------
  // Helpers

  private commit(preferred: Action, available: readonly Action[]): Action {
    const chosen = this.matchAvailable(preferred, available) ?? this.pickSafe(available, preferred);
    this.lastAction = chosen;
    return chosen;
  }

  /** If `preferred` is present in `available`, return it; otherwise null. */
  private matchAvailable(preferred: Action, available: readonly Action[]): Action | null {
    for (const a of available) {
      if (a.kind !== preferred.kind) continue;
      if (a.kind === 'move' && preferred.kind === 'move') {
        if (a.dx === preferred.dx && a.dy === preferred.dy) return a;
      } else if (a.kind === 'gather' && preferred.kind === 'gather') {
        if (a.resource === preferred.resource) return a;
      } else if (a.kind === 'build' && preferred.kind === 'build') {
        if (a.building === preferred.building) return a;
      } else if (a.kind === 'use_tool' && preferred.kind === 'use_tool') {
        if (a.tool === preferred.tool) return a;
      } else {
        return a;
      }
    }
    return null;
  }

  private pickSafe(available: readonly Action[], fallback: Action): Action {
    if (available.length > 0) return available[0]!;
    return fallback;
  }
}
