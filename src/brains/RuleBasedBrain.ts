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
import { feelsLikeCentre } from './tierAwarePredict';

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
    // Tier-aware forecast. Without instruments the brain has only today's
    // weather to go on (persistence + tiny seasonal drift). Each tier the
    // community unlocks gives the brain a new signal, so prediction quality
    // visibly improves as research advances — the player should see the
    // skill curve climb at each unlock.
    const obs = this.lastObs;
    if (!obs) {
      const empty = { forTick, temperatureC: 10, precipitation: 0, confidence: 0 };
      this.lastPrediction = empty;
      return empty;
    }
    const tiers = obs.unlockedTiers;
    const hasTier = (t: number): boolean => tiers.includes(t);

    // Tier 0 — bare-eyes. The agent has only qualitative senses, so the
    // "prediction" is a crude bin guess: today felt cold/cool/warm/hot, so
    // tomorrow probably feels the same. Map feelsLike bins to coarse °C
    // stand-ins; expect errors of several degrees because the real
    // temperature varies continuously within each bin.
    let tempPredict = feelsLikeCentre(obs.tier0Sense.feelsLike);
    let precipPredict = obs.tier0Sense.isWet ? 0.3 : 0.0;
    let confidence = 0.12; // very unsure — no instruments

    // Tier 1 — thermometer. Now the agent has a real number to work with.
    // Persistence-plus-seasonal-regression forecast.
    if (hasTier(1)) {
      const seasonalMean = seasonalMeanTempC(obs.season);
      tempPredict = obs.localWeather.temperatureC * 0.85 + seasonalMean * 0.15;
      confidence = 0.3;
    }

    // Tier 2 — rain gauge + anemometer. Real precipitation number available.
    if (hasTier(2)) {
      precipPredict = obs.localWeather.precipitation * 0.8;
      confidence = 0.4;
    }

    // Tier 3 — BAROMETER. Pressure tendency predicts rain arrival. Falling
    // pressure → precipitation up; rising → precipitation down and clearer.
    // This is the big breakthrough the spec calls out.
    if (hasTier(3)) {
      const pa = obs.localWeather.pressureAnomalyHpa;
      if (pa < -4) {
        precipPredict += 0.25;
        tempPredict -= 0.5;
      } else if (pa > 4) {
        precipPredict *= 0.5;
        tempPredict += 0.3;
      }
      confidence = 0.55;
    }

    // Tier 4 — humidity + hygrometer refines precipitation likelihood.
    if (hasTier(4)) {
      const h = obs.localWeather.humidity;
      if (h > 0.8) precipPredict = Math.max(precipPredict, 0.2);
      if (h < 0.35) precipPredict *= 0.5;
      confidence = 0.68;
    }

    // Tier 5 — z500 circulation. Positive z500 anomaly = ridging (warmer,
    // drier); negative = troughing (cooler, wetter). The Observation exposes
    // z500 at Tier 5 per buildObservation.
    if (hasTier(5)) {
      const z = obs.localWeather.z500Anomaly;
      tempPredict += z * 0.4;
      if (z < 0) precipPredict += 0.1;
      confidence = 0.8;
    }

    // Tier 6 — everything together. Near-perfect forecast signal.
    if (hasTier(6)) confidence = 0.92;

    const prediction: WeatherPrediction = {
      forTick,
      temperatureC: tempPredict,
      precipitation: Math.max(0, precipPredict),
      confidence,
      // Optional per-variable forecasts — only filled where the tier's
      // instrument is unlocked, mirroring the data the brain can observe.
      ...(hasTier(2) ? { windSpeed: obs.localWeather.windSpeed * 0.9 } : {}),
      ...(hasTier(3) ? { pressureAnomalyHpa: obs.localWeather.pressureAnomalyHpa * 0.85 } : {}),
      ...(hasTier(4) ? { humidity: obs.localWeather.humidity } : {}),
    };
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
    const { curiosity, resilience, cooperation, stamina } = obs.self.traits;
    const nearby = obs.nearby;

    // Rule 1 — critical needs with an immediate fix from inventory.
    if (needs.food < CRIT && inv.food > 0) return this.commit({ kind: 'eat' }, available);
    if (needs.water < CRIT && inv.water > 0) return this.commit({ kind: 'drink' }, available);
    if (needs.energy < CRIT) return this.commit({ kind: 'rest' }, available);

    // Rule 1b — spatial-storm pre-empt. If the agent has visibility (via
    // instruments) and can see an approaching storm or heavy rain band, head
    // for shelter ahead of the strike. This is the gameplay payoff for
    // unlocking the tech tree: instrumented communities visibly react to
    // upstream weather, uninstrumented ones get caught.
    //
    // Trigger:
    //   - nearbyBlobs has a 'storm' or high-intensity 'rain_band'
    //   - the blob is moving TOWARD the agent (negative dot of velocity
    //     with the agent→blob vector, equivalently positive dot of velocity
    //     with the blob→agent vector)
    //   - within ~3× blob radius — a "this will hit soon" window
    //   - agent is outside
    if (!obs.inShelter && obs.nearbyBlobs && obs.nearbyBlobs.length > 0) {
      for (const sighting of obs.nearbyBlobs) {
        const threatening =
          sighting.type === 'storm' ||
          (sighting.type === 'rain_band' && sighting.intensity > 0.7);
        if (!threatening) continue;
        // Blob→agent vector is the negation of (sighting.dx, sighting.dy)
        // because sighting.dx/dy points from agent to blob centre. A blob
        // approaching the agent has its velocity aligned with the negation,
        // i.e. velocity · (-dx, -dy) > 0  ↔  velocity · (dx, dy) < 0.
        const approaching = sighting.vx * sighting.dx + sighting.vy * sighting.dy < 0;
        if (!approaching) continue;
        const window = sighting.radius * 3;
        if (sighting.distance > window) continue;
        if (available.some((a) => a.kind === 'seek_shelter')) {
          return this.commit({ kind: 'seek_shelter' }, available);
        }
        const stepToShelter = this.stepToward(nearby.shelter);
        if (stepToShelter) return this.commit(stepToShelter, available);
        break; // skip further sightings — no shelter action found anyway
      }
    }

    // Rule 2 — warmth management. The season sets a baseline threshold;
    // resilience shifts it — resilient agents tolerate more cold before
    // retreating (up to ~0.2 lower threshold), cautious ones panic earlier.
    // v2A/6 — memory bias: every cold-lesson reflection in retrieved memory
    // nudges the threshold up by 0.05 (capped at +0.20). An agent who has
    // reflected on past cold near-misses heads home sooner than a
    // memoryless one, producing year-over-year survival improvement.
    const baseThreshold = (() => {
      if (obs.season === 'winter') return 0.75;
      if (obs.season === 'autumn') return 0.6;
      return LOW;
    })();
    const memoryBias = countColdLessons(obs.retrievedMemories) * 0.05;
    const shelterThreshold = Math.max(
      0.3,
      baseThreshold - (resilience - 0.5) * 0.35 + Math.min(0.2, memoryBias),
    );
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
    // Uses tier0Sense so the check works even without a thermometer — a
    // villager can tell whether today "feels cold" by hand.
    // v2A/6 — even curious agents head home if they carry cold-lesson
    // memories. One bad winter teaches respect for the next.
    if (obs.season === 'winter' && !obs.inShelter) {
      // Mild winter day: feelsLike bin ≥ 2 (mild / warm / hot — not
      // freezing or cold).
      const mildWinter = obs.tier0Sense.feelsLike >= 2;
      const curious = curiosity > 0.7 && memoryBias < 0.05;
      if (!(mildWinter && curious)) {
        if (available.some((a) => a.kind === 'seek_shelter')) {
          return this.commit({ kind: 'seek_shelter' }, available);
        }
      }
    }

    // v3.x Rule 2-pre — repair before research. If the agent is standing
    // on a damaged building AND has wood AND no urgent needs, prioritise
    // repair_building. This is what makes the storm/repair loop self-sustaining.
    if (
      needs.food > LOW && needs.water > LOW && needs.warmth > LOW && needs.energy > CRIT &&
      available.some((a) => a.kind === 'repair_building')
    ) {
      return this.commit({ kind: 'repair_building' }, available);
    }

    // Rule 2c — research when safe. If needs are fine, warmth is OK, and the
    // agent is standing at a research building, spend a tick on research.
    if (
      needs.food > LOW && needs.water > LOW && needs.warmth > LOW && needs.energy > CRIT &&
      available.some((a) => a.kind === 'research')
    ) {
      return this.commit({ kind: 'research' }, available);
    }

    // Rule 2c′ — take an instrument reading if we're on one. Quicker than
    // sitting at the research building (~0.3 research ticks contributed)
    // and still informative.
    if (
      needs.food > LOW && needs.water > LOW && needs.warmth > LOW && needs.energy > CRIT &&
      available.some((a) => a.kind === 'read_instrument')
    ) {
      return this.commit({ kind: 'read_instrument' }, available);
    }

    // Rule 2d — communication. Two trigger modes:
    //
    // 1. URGENT: if the agent has nearbyBlobs containing a threatening
    //    system AND the share_observation action is available, share
    //    NOW. This is the gameplay payoff of the communication tier —
    //    upstream observers warn downstream agents about something they
    //    have not seen themselves. Suppressed during a real crisis
    //    (warmth/food at risk) so the agent prioritises survival.
    //
    // 2. CASUAL: in fair weather with no needs at risk, share a tile
    //    reading at the existing low rate. Keeps the sharedObservations
    //    pool populated even when no spatial threat is visible.
    if (available.some((a) => a.kind === 'share_observation')) {
      const urgent = hasThreateningSighting(obs.nearbyBlobs);
      const safe = needs.food > LOW && needs.water > LOW && needs.warmth > LOW;
      if (urgent && safe) {
        return this.commit({ kind: 'share_observation', targetAgentId: 0 }, available);
      }
      if (!urgent && needs.food > 0.5 && needs.water > 0.5 && this.rng.chance(0.08)) {
        return this.commit({ kind: 'share_observation', targetAgentId: 0 }, available);
      }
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

    // Rule 5 — purposeful drift. The primary destination depends on
    // personality: curious agents explore farther, cooperative agents head
    // toward peers, reclusive agents drift away, and everyone else seeks
    // the nearest useful thing.
    if (cooperation > 0.65 && nearby.peer && nearby.peer.distance > 2) {
      const step = this.stepToward(nearby.peer);
      if (step) return this.commit(step, available);
    }
    if (cooperation < 0.35 && nearby.peer && nearby.peer.distance < 4) {
      // Step away from the peer.
      const awayDx = (-Math.sign(nearby.peer.dx) | 0) as -1 | 0 | 1;
      const awayDy = (-Math.sign(nearby.peer.dy) | 0) as -1 | 0 | 1;
      if (awayDx !== 0 || awayDy !== 0) {
        return this.commit({ kind: 'move', dx: awayDx, dy: awayDy }, available);
      }
    }
    const curiosityBias = this.rng.chance(0.4 + curiosity * 0.3);
    const targetHint = curiosityBias
      ? this.pickFarAway(nearby)
      : this.pickClosest(nearby);
    const driftStep = this.stepToward(targetHint);
    if (driftStep) return this.commit(driftStep, available);

    // Fallback — stamina-sensitive: high stamina keeps moving; low stamina
    // rests sooner.
    const restThreshold = 0.3 + (1 - stamina) * 0.3;
    if (needs.energy < restThreshold) return this.commit({ kind: 'rest' }, available);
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

/** Rough seasonal mean °C — matches the procedural weather climatology. */
function seasonalMeanTempC(season: string): number {
  switch (season) {
    case 'spring': return 12;
    case 'summer': return 22;
    case 'autumn': return 13;
    case 'winter': return 2;
    default: return 10;
  }
}

// feelsLikeCentre is imported from `./tierAwarePredict` so every brain that
// makes a persistence forecast maps the same feelsLike bins to the same
// best-guess °C.

/**
 * Count cold-lesson reflection memories in the retrieved set. The reflection
 * cycle (v2A/2) tags these with a stable note prefix "A bitter cold nearly
 * took me — shelter is worth seeking earlier." Each one nudges the rule
 * brain's shelter threshold up — an agent who learnt to fear the cold once
 * heads home sooner the next winter.
 */
function countColdLessons(
  retrieved: Observation['retrievedMemories'] | undefined,
): number {
  if (!retrieved) return 0;
  let count = 0;
  for (const m of retrieved) {
    if (m.type === 'reflection' && (m.note ?? '').toLowerCase().includes('bitter cold')) {
      count++;
    }
  }
  return count;
}

/**
 * True when the agent has at least one threatening blob in view that is
 * worth telling the village about: a storm at any intensity, a high-
 * intensity rain band, a hot heatwave, or a sustained drought dome.
 *
 * Mirrors `pickThreateningSighting` in simulation/Visibility.ts — kept
 * inline rather than imported so the brain layer stays decoupled from
 * simulation helpers (BrainInterface invariant: brains depend only on
 * observation shape, not on simulation internals).
 */
function hasThreateningSighting(
  nearbyBlobs: Observation['nearbyBlobs'] | undefined,
): boolean {
  if (!nearbyBlobs || nearbyBlobs.length === 0) return false;
  for (const b of nearbyBlobs) {
    if (b.type === 'storm') return true;
    if (b.type === 'rain_band' && b.intensity > 0.7) return true;
    if (b.type === 'heatwave' && b.intensity > 0.6) return true;
    if (b.type === 'drought_dome' && b.intensity > 0.6) return true;
  }
  return false;
}
