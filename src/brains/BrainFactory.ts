// BrainFactory — the only brain constructor used by the simulation.
//
// Provides a single point of dispatch for both fresh construction (from a
// BrainType) and deserialisation (from a BrainSerialisedState). This
// unblocks SimulationEngine.loadFullState for agents — save files carry a
// tagged BrainSerialisedState per agent, and restore goes through this
// factory.
//
// Tests and internal callers are allowed to construct brains directly —
// the point of the factory is to centralise switch-over-BrainType, not to
// forbid direct use.

import type { BrainType } from '@/config';
import type { Rng } from '@/utils';

import type { BrainInterface, BrainSerialisedState } from './BrainInterface';
import { RuleBasedBrain } from './RuleBasedBrain';
import { QLearningBrain } from './QLearningBrain';
import { NeuralNetBrain } from './NeuralNetBrain';
import { EvolutionaryBrain } from './EvolutionaryBrain';
import { PPOBrain } from './PPOBrain';

export function createBrain(type: BrainType, rng: Rng): BrainInterface {
  switch (type) {
    case 'rule_based':
      return new RuleBasedBrain({ rng });
    case 'q_learning':
      return new QLearningBrain({ rng });
    case 'neural_net':
      return new NeuralNetBrain({ rng });
    case 'evolutionary':
      return new EvolutionaryBrain({ rng });
    case 'ppo':
      return new PPOBrain({ rng });
    default: {
      const _exhaustive: never = type;
      throw new Error(`Unknown brain type ${_exhaustive}`);
    }
  }
}

/**
 * Restore a brain from its serialised state. The wire format is tagged with
 * the brain `kind`; this function dispatches to the right constructor and
 * then asks the instance to load its payload.
 */
export function deserializeBrain(
  snapshot: BrainSerialisedState,
  rng: Rng,
): BrainInterface {
  switch (snapshot.kind) {
    case 'rule_based': {
      return new RuleBasedBrain({ rng });
    }
    case 'q_learning': {
      const brain = new QLearningBrain({ rng });
      brain.restoreFromSerialised(snapshot.data as Parameters<QLearningBrain['restoreFromSerialised']>[0]);
      return brain;
    }
    case 'neural_net': {
      const brain = new NeuralNetBrain({ rng });
      brain.restoreFromSerialised(snapshot.data as Parameters<NeuralNetBrain['restoreFromSerialised']>[0]);
      return brain;
    }
    case 'evolutionary': {
      const brain = new EvolutionaryBrain({ rng });
      brain.restoreFromSerialised(snapshot.data as Parameters<EvolutionaryBrain['restoreFromSerialised']>[0]);
      return brain;
    }
    case 'ppo': {
      const brain = new PPOBrain({ rng });
      brain.restoreFromSerialised(snapshot.data as Parameters<PPOBrain['restoreFromSerialised']>[0]);
      return brain;
    }
    default:
      throw new Error(`Unknown brain kind ${snapshot.kind}`);
  }
}
