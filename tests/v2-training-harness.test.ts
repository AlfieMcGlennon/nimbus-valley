// Rework v2 — TRAINING harness. Phase A of the two-phase pretrain → stress
// pattern. Each architecture lives 5 in-game years in a "safe" climate:
//   - Mentor (rule-based) supervises non-evo learners indefinitely so they
//     never die. Q-learning + PPO learn off-mentor via recordExternalAction.
//     NN trains on observations regardless. PPO does behaviour cloning.
//   - Evolutionary keeps its short warmup and pairs with population.respawn
//     (requiresFood=0) so deaths drive selection but population stays at
//     target.
//   - No extreme events, no regime shifts, no forecast market — purely the
//     baseline procedural climate.
// At the end we dump `engine.getFullState()` to research-site/v2-trained-
// state.json so the stress-test harness (Phase B) can load it.
//
// Invocation: RESEARCH_HARNESS=1 npx vitest run tests/v2-training-harness.test.ts

import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  type BrainType,
  type GameConfig,
  type SettlementConfig,
} from '@/config';
import { SimulationEngine, type Season } from '@/simulation';

const shouldRun = process.env.RESEARCH_HARNESS === '1';
const maybeDescribe = shouldRun ? describe : describe.skip;

const ARCHITECTURES: { id: BrainType; settlementId: string; locX: number; locY: number }[] = [
  { id: 'rule_based',   settlementId: 'rule', locX: 0.20, locY: 0.30 },
  { id: 'q_learning',   settlementId: 'q',    locX: 0.80, locY: 0.30 },
  { id: 'neural_net',   settlementId: 'nn',   locX: 0.20, locY: 0.70 },
  { id: 'ppo',          settlementId: 'ppo',  locX: 0.80, locY: 0.70 },
  { id: 'evolutionary', settlementId: 'evo',  locX: 0.50, locY: 0.50 },
];

const POP_PER_VILLAGE = 20;
const YEARS = 5;
const SEED = 7777;

function buildTrainingConfig(): GameConfig {
  const settlements: SettlementConfig[] = ARCHITECTURES.map((arch) => ({
    id: arch.settlementId,
    name: `${arch.id}-village`,
    location: { x: arch.locX, y: arch.locY },
    populationSize: POP_PER_VILLAGE,
    brainMix: { [arch.id]: POP_PER_VILLAGE },
  }));

  return {
    ...DEFAULT_GAME_CONFIG,
    world: { ...WORLD_SIZE_PRESETS.medium, seed: SEED },
    population: {
      ...DEFAULT_GAME_CONFIG.population,
      startingPopulation: POP_PER_VILLAGE * ARCHITECTURES.length,
      // Respawn keeps headcount steady so evolutionary still gets selection
      // pressure while we keep the village functioning for measurement.
      respawn: {
        enabled: true,
        delayTicks: 60,
        requiresFood: 0,
        maxPerCommunity: POP_PER_VILLAGE,
      },
    },
    brains: {
      ...DEFAULT_GAME_CONFIG.brains,
      training: {
        warmupDays: 60,
        // The load-bearing flag — mentor supervises non-evo learners for
        // the entire training run so they never die.
        indefiniteMentor: true,
      },
      inheritance: 'full',
    },
    weather: {
      ...DEFAULT_GAME_CONFIG.weather,
      enableExtremeEvents: false,
      extremeEventRateScale: 0,
    },
    settlements,
  };
}

interface TrainingSample {
  village: string;
  architecture: BrainType;
  year: number;
  season: Season;
  livingAgents: number;
  meanCompositeSkill: number;
  predictorCount: number;
  meanTemperatureMae: number;
  food: number;
  lifetimeResearchPoints: number;
  generationsPassed: number;
}

maybeDescribe('Rework v2 — training harness (Phase A)', () => {
  it('runs the 5-village pretrain and dumps trained state', () => {
    const start = Date.now();
    const config = buildTrainingConfig();
    const engine = new SimulationEngine(config);

    // Disable autonomous research goal-pick so behaviour focus stays on the
    // architecture, not tech-tree luck. (Tests-mode default is autonomous
    // which auto-picks; we want flat playing field.)
    for (const c of engine.communities.values()) {
      c.research.autoPickOnUnlock = true;
      c.research.setGoal(c.research.autoPickGoal());
    }

    const ticksPerSeason = config.time.ticksPerDay * config.time.daysPerSeason;
    const samples: TrainingSample[] = [];

    for (let year = 0; year < YEARS; year++) {
      for (let seasonIdx = 0; seasonIdx < 4; seasonIdx++) {
        const seasonName: Season = (['spring', 'summer', 'autumn', 'winter'] as const)[seasonIdx]!;
        engine.stepTicks(ticksPerSeason);

        for (const arch of ARCHITECTURES) {
          const community = engine.communities.get(arch.settlementId);
          if (!community) continue;
          let compSum = 0;
          let tMaeSum = 0;
          let predictorCount = 0;
          let livingCount = 0;
          for (const agent of community.livingAgents()) {
            livingCount += 1;
            const skill = engine.predictions.agentSkill(agent.id);
            if (skill.samples > 0) {
              compSum += skill.composite;
              tMaeSum += skill.meanTemperatureError;
              predictorCount += 1;
            }
          }
          samples.push({
            village: arch.settlementId,
            architecture: arch.id,
            year,
            season: seasonName,
            livingAgents: livingCount,
            meanCompositeSkill: predictorCount > 0 ? compSum / predictorCount : 0,
            predictorCount,
            meanTemperatureMae: predictorCount > 0 ? tMaeSum / predictorCount : 0,
            food: community.shared.food,
            lifetimeResearchPoints: community.research.lifetimeResearchPoints,
            generationsPassed: community.generationsPassed,
          });
        }
      }
      console.log(`[training] end of year ${year}:`);
      for (const arch of ARCHITECTURES) {
        const lastSample = [...samples].reverse().find((s) => s.architecture === arch.id);
        if (lastSample) {
          console.log(
            `  ${arch.id.padEnd(12)} → alive ${lastSample.livingAgents}/${POP_PER_VILLAGE} · ` +
            `skill ${lastSample.meanCompositeSkill.toFixed(3)} · ` +
            `T-MAE ${lastSample.meanTemperatureMae.toFixed(2)}°C · ` +
            `gen ${lastSample.generationsPassed}`,
          );
        }
      }
    }

    const elapsedSec = (Date.now() - start) / 1000;

    // Dump full engine state for Phase B (stress-test harness) to load.
    const fullState = engine.getFullState();
    const outDir = resolve(process.cwd(), 'research-site');
    mkdirSync(outDir, { recursive: true });
    const statePath = resolve(outDir, 'v2-trained-state.json');
    writeFileSync(statePath, JSON.stringify(fullState));
    console.log(`[training] wrote trained state to ${statePath}`);

    // Also dump the per-season samples for analysis.
    const samplesPath = resolve(outDir, 'v2-training-data.json');
    writeFileSync(samplesPath, JSON.stringify({
      meta: {
        generatedAt: new Date().toISOString(),
        elapsedSeconds: elapsedSec,
        architectures: ARCHITECTURES.map((a) => a.id),
        yearsPerRun: YEARS,
        populationPerVillage: POP_PER_VILLAGE,
        seed: SEED,
      },
      samples,
    }, null, 2));
    console.log(`[training] wrote samples to ${samplesPath} (${samples.length} samples, ${elapsedSec.toFixed(1)}s)`);

    expect(samples.length).toBeGreaterThan(0);
    // Each architecture should have at least SOMEONE alive at the end of
    // training. If respawn or mentor is broken, this fires.
    for (const arch of ARCHITECTURES) {
      const finalSample = [...samples].reverse().find((s) => s.architecture === arch.id);
      expect(finalSample, `no final sample for ${arch.id}`).toBeDefined();
      expect(finalSample!.livingAgents, `${arch.id} extinct at end of training`).toBeGreaterThan(0);
    }
  }, 1_800_000);
});
