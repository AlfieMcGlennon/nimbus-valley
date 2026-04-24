// EvolutionaryPopulation — runs generation steps over all evolutionary
// brains in a community.
//
// On a generation boundary:
//   1. Collect (agent, fitness) tuples for every EvolutionaryBrain.
//   2. Sort by fitness descending.
//   3. Keep the top half unchanged (elitism).
//   4. For each bottom-half agent, pick a parent from the top half via
//      tournament (k=2), copy the parent's genome into the child's brain,
//      then apply Gaussian mutation to weights and bias.
//   5. Reset all fitnesses and bump the generation counter.
//
// This is the community-level "evolution". The brain itself stays per-agent,
// which keeps the BrainInterface + Agent ownership clean.

import type { Community, SimEvent } from '@/simulation';
import { type Rng } from '@/utils';

import { EvolutionaryBrain } from './EvolutionaryBrain';

const MUTATION_SIGMA = 0.15;
const MUTATION_RATE = 0.5; // fraction of params perturbed

export class EvolutionaryPopulation {
  readonly communityId: string;
  private readonly rng: Rng;
  private readonly getGenerationTicks: () => number;
  private readonly onEvent: (event: SimEvent) => void;

  private lastRunAtTick = -1;

  constructor(params: {
    communityId: string;
    rng: Rng;
    generationTicks: () => number;
    onEvent: (event: SimEvent) => void;
  }) {
    this.communityId = params.communityId;
    this.rng = params.rng;
    this.getGenerationTicks = params.generationTicks;
    this.onEvent = params.onEvent;
  }

  /** Invoked every tick by the engine for communities with evolutionary brains. */
  tick(currentTick: number, community: Community): void {
    const step = this.getGenerationTicks();
    if (step <= 0) return;
    if (this.lastRunAtTick < 0) {
      // Defer the first step one full interval so genomes have time to breathe.
      this.lastRunAtTick = currentTick;
      return;
    }
    if (currentTick - this.lastRunAtTick < step) return;
    this.lastRunAtTick = currentTick;
    this.runGeneration(currentTick, community);
  }

  private runGeneration(tick: number, community: Community): void {
    const brains: { agentId: number; brain: EvolutionaryBrain; fitness: number }[] = [];
    for (const agent of community.livingAgents()) {
      const b = agent.brain;
      if (b instanceof EvolutionaryBrain) {
        brains.push({ agentId: agent.id, brain: b, fitness: b.fitness });
      }
    }
    if (brains.length < 2) return;
    brains.sort((a, b) => b.fitness - a.fitness);

    const half = Math.max(1, Math.floor(brains.length / 2));
    const winners = brains.slice(0, half);
    const losers = brains.slice(half);

    for (const loser of losers) {
      const parentA = winners[this.rng.nextInt(0, winners.length - 1)]!;
      const parentB = winners[this.rng.nextInt(0, winners.length - 1)]!;
      const parent = parentA.fitness >= parentB.fitness ? parentA : parentB;
      const newWeights = this.mutate(parent.brain.getWeights());
      const newBias = this.mutate(parent.brain.getBias());
      loser.brain.replaceGenome(newWeights, newBias);
    }

    for (const entry of brains) {
      entry.brain.resetFitness();
      entry.brain.advanceGeneration();
    }

    const bestFitness = brains[0]?.fitness ?? 0;
    this.onEvent({
      type: 'brain_generation',
      tick,
      communityId: this.communityId,
      brainType: 'evolutionary',
      generation: (brains[0]?.brain.generation ?? 0),
      bestFitness,
    });
  }

  private mutate(source: Float32Array): Float32Array {
    const out = new Float32Array(source.length);
    for (let i = 0; i < source.length; i++) {
      out[i] = source[i]!;
      if (this.rng.chance(MUTATION_RATE)) {
        out[i]! += this.rng.nextGaussian() * MUTATION_SIGMA;
      }
    }
    return out;
  }
}
