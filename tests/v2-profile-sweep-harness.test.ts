// Rework v2 — perturbation-profile SWEEP. Runs every named profile against
// the same pretrained brains and dumps per-profile, per-architecture
// adaptation curves. The headline question: do different KINDS of stress
// produce different KINDS of divergence?
//
// Without this sweep we only know one stress pattern works. With it we
// know whether "slow drift" reveals a different architectural strength
// than "chained triple" or "storm cascade" — which is the spine of the
// research artefact's procedural-rhetoric argument.
//
// Invocation:
//   1. RESEARCH_HARNESS=1 npx vitest run tests/v2-training-harness.test.ts
//   2. RESEARCH_HARNESS=1 npx vitest run tests/v2-profile-sweep-harness.test.ts

import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  buildPerturbationProfile,
  PERTURBATION_PROFILE_IDS,
  type BrainType,
  type GameConfig,
  type PerturbationProfileId,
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
const STRESS_YEARS = 3;
const SEED = 7777; // MUST match training harness

function buildStressConfigForProfile(
  profileId: PerturbationProfileId,
  trainingEndTick: number,
  ticksPerYear: number,
): GameConfig {
  const profile = buildPerturbationProfile(profileId, trainingEndTick, ticksPerYear);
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
      respawn: {
        enabled: true,
        delayTicks: 60,
        requiresFood: 0,
        maxPerCommunity: POP_PER_VILLAGE,
      },
    },
    brains: {
      ...DEFAULT_GAME_CONFIG.brains,
      training: { warmupDays: 0, indefiniteMentor: false },
      inheritance: 'full',
    },
    weather: {
      ...DEFAULT_GAME_CONFIG.weather,
      enableExtremeEvents: true,
      extremeEventRateScale: profile.extremeEventRateScale ?? 1,
      regimeShifts: profile.regimeShifts,
    },
    competition: {
      forecastMarket: { enabled: true, k: 100 },
    },
    settlements,
  };
}

interface SweepSample {
  profile: PerturbationProfileId;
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
  cumulativeMarketPayout: number;
}

function runOneProfile(
  profileId: PerturbationProfileId,
  trainedSnapshot: unknown,
  trainingEndTick: number,
  ticksPerYear: number,
): SweepSample[] {
  const config = buildStressConfigForProfile(profileId, trainingEndTick, ticksPerYear);
  const engine = new SimulationEngine(config);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  engine.loadFullState(trainedSnapshot as any);
  // Release the mentor everywhere.
  for (const agent of engine.agents.values()) {
    agent.apprenticeUntilTick = null;
    agent.drainTaperUntilTick = null;
    agent.mentor = null;
  }
  const cumulativeMarketPayout = new Map<string, number>();
  for (const arch of ARCHITECTURES) cumulativeMarketPayout.set(arch.settlementId, 0);
  engine.events.on('market_payout', (ev) => {
    const prev = cumulativeMarketPayout.get(ev.communityId) ?? 0;
    cumulativeMarketPayout.set(ev.communityId, prev + ev.payoutFood);
  });

  const ticksPerSeason = config.time.ticksPerDay * config.time.daysPerSeason;
  const samples: SweepSample[] = [];

  for (let year = 0; year < STRESS_YEARS; year++) {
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
          profile: profileId,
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
          cumulativeMarketPayout: cumulativeMarketPayout.get(arch.settlementId) ?? 0,
        });
      }
    }
  }
  console.log(`[sweep] ${profileId} — end of stress:`);
  for (const arch of ARCHITECTURES) {
    const final = [...samples].reverse().find((s) => s.architecture === arch.id);
    if (final) {
      console.log(
        `  ${arch.id.padEnd(12)} → alive ${final.livingAgents}/${POP_PER_VILLAGE} · ` +
        `skill ${final.meanCompositeSkill.toFixed(3)} · ` +
        `food ${final.food.toFixed(1)} · ` +
        `market net ${final.cumulativeMarketPayout.toFixed(1)}`,
      );
    }
  }
  return samples;
}

maybeDescribe('Rework v2 — perturbation profile sweep', () => {
  it('runs every named profile against the same trained brains', () => {
    const trainedPath = resolve(process.cwd(), 'research-site', 'v2-trained-state.json');
    if (!existsSync(trainedPath)) {
      throw new Error(`No trained state at ${trainedPath}. Run v2-training-harness first.`);
    }
    const trainedSnapshot = JSON.parse(readFileSync(trainedPath, 'utf8'));
    const trainingEndTick = trainedSnapshot.tick as number;
    const ticksPerYear =
      DEFAULT_GAME_CONFIG.time.ticksPerDay * DEFAULT_GAME_CONFIG.time.daysPerSeason * 4;

    const start = Date.now();
    const allSamples: SweepSample[] = [];

    for (const profileId of PERTURBATION_PROFILE_IDS) {
      console.log(`\n[sweep] === running profile: ${profileId} ===`);
      const samples = runOneProfile(profileId, trainedSnapshot, trainingEndTick, ticksPerYear);
      allSamples.push(...samples);
    }
    const elapsedSec = (Date.now() - start) / 1000;

    const outDir = resolve(process.cwd(), 'research-site');
    mkdirSync(outDir, { recursive: true });
    const outPath = resolve(outDir, 'v2-profile-sweep.json');
    writeFileSync(outPath, JSON.stringify({
      meta: {
        generatedAt: new Date().toISOString(),
        elapsedSeconds: elapsedSec,
        architectures: ARCHITECTURES.map((a) => a.id),
        profiles: PERTURBATION_PROFILE_IDS,
        stressYears: STRESS_YEARS,
        populationPerVillage: POP_PER_VILLAGE,
        seed: SEED,
        trainingEndTick,
      },
      samples: allSamples,
    }, null, 2));
    console.log(`\n[sweep] wrote ${outPath} (${allSamples.length} samples, ${elapsedSec.toFixed(1)}s)`);
    expect(allSamples.length).toBeGreaterThan(0);
  }, 3_600_000);
});
