// Rework v2 — STRESS-TEST harness. Phase B of pretrain → stress. Loads the
// engine state saved by v2-training-harness, releases the mentor (so each
// brain takes its own actions for the first time), turns on extreme events
// + regime shifts + the forecast market, and runs 3 more in-game years.
// The whole point: do the pretrained brains diverge in how they handle
// conditions they did not see during training?
//
// Invocation:
//   1. RESEARCH_HARNESS=1 npx vitest run tests/v2-training-harness.test.ts
//   2. RESEARCH_HARNESS=1 npx vitest run tests/v2-stress-harness.test.ts

import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  type BrainType,
  type GameConfig,
  type RegimeShift,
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
const SEED = 7777; // MUST match training harness for loadFullState seed check

function buildStressConfig(trainingEndTick: number): GameConfig {
  const ticksPerYear = DEFAULT_GAME_CONFIG.time.ticksPerDay * DEFAULT_GAME_CONFIG.time.daysPerSeason * 4;

  // Schedule three regime shifts, each marking an unseen condition the
  // trained brains were never exposed to during the calm training phase.
  const regimeShifts: RegimeShift[] = [
    {
      atTick: trainingEndTick + Math.round(ticksPerYear * 0.5),
      label: 'cold-bias',
      description: 'A sudden cooling. Mean temperature drops 5°C.',
      tempBiasC: -5,
    },
    {
      atTick: trainingEndTick + Math.round(ticksPerYear * 1.5),
      label: 'drought',
      description: 'A dry regime begins. Precipitation 40% of normal.',
      precipScale: 0.4,
    },
    {
      atTick: trainingEndTick + Math.round(ticksPerYear * 2.5),
      label: 'storm-surge',
      description: 'Wind base lifted by 4 m/s. Storms multiply.',
      windAddMs: 4,
    },
  ];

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
      extremeEventRateScale: 1,
      regimeShifts,
    },
    competition: {
      forecastMarket: { enabled: true, k: 100 },
    },
    settlements,
  };
}

interface StressSample {
  village: string;
  architecture: BrainType;
  tickInStress: number;
  year: number;
  season: Season;
  livingAgents: number;
  meanCompositeSkill: number;
  predictorCount: number;
  meanTemperatureMae: number;
  meanPrecipitationMae: number;
  food: number;
  lifetimeResearchPoints: number;
  cumulativeMarketPayout: number;
  recentRegimeShift: string | null;
}

maybeDescribe('Rework v2 — stress-test harness (Phase B)', () => {
  it('loads trained brains and runs them under stress', () => {
    const trainedPath = resolve(process.cwd(), 'research-site', 'v2-trained-state.json');
    if (!existsSync(trainedPath)) {
      throw new Error(`No trained state at ${trainedPath}. Run v2-training-harness first.`);
    }
    const trainedSnapshot = JSON.parse(readFileSync(trainedPath, 'utf8'));
    const trainingEndTick = trainedSnapshot.tick as number;

    const config = buildStressConfig(trainingEndTick);
    const engine = new SimulationEngine(config);
    engine.loadFullState(trainedSnapshot);

    // Release the mentor on every learning agent — stress phase wants each
    // brain to take its own actions for the first time. We keep the agents'
    // memories and brain weights but drop the apprenticeship guard rails.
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

    let recentRegimeShift: string | null = null;
    let shiftClearAtTick = 0;
    engine.events.on('regime_shift', (ev) => {
      recentRegimeShift = ev.label;
      // Mark "recent" for 30 days after the shift fires.
      shiftClearAtTick = engine.tick + 30 * config.time.ticksPerDay;
    });

    const ticksPerSeason = config.time.ticksPerDay * config.time.daysPerSeason;
    const samples: StressSample[] = [];

    const start = Date.now();
    for (let year = 0; year < STRESS_YEARS; year++) {
      for (let seasonIdx = 0; seasonIdx < 4; seasonIdx++) {
        const seasonName: Season = (['spring', 'summer', 'autumn', 'winter'] as const)[seasonIdx]!;
        engine.stepTicks(ticksPerSeason);
        if (engine.tick > shiftClearAtTick) recentRegimeShift = null;

        for (const arch of ARCHITECTURES) {
          const community = engine.communities.get(arch.settlementId);
          if (!community) continue;
          let compSum = 0;
          let tMaeSum = 0;
          let pMaeSum = 0;
          let predictorCount = 0;
          let livingCount = 0;
          for (const agent of community.livingAgents()) {
            livingCount += 1;
            const skill = engine.predictions.agentSkill(agent.id);
            if (skill.samples > 0) {
              compSum += skill.composite;
              tMaeSum += skill.meanTemperatureError;
              pMaeSum += skill.meanPrecipitationError;
              predictorCount += 1;
            }
          }
          samples.push({
            village: arch.settlementId,
            architecture: arch.id,
            tickInStress: engine.tick - trainingEndTick,
            year,
            season: seasonName,
            livingAgents: livingCount,
            meanCompositeSkill: predictorCount > 0 ? compSum / predictorCount : 0,
            predictorCount,
            meanTemperatureMae: predictorCount > 0 ? tMaeSum / predictorCount : 0,
            meanPrecipitationMae: predictorCount > 0 ? pMaeSum / predictorCount : 0,
            food: community.shared.food,
            lifetimeResearchPoints: community.research.lifetimeResearchPoints,
            cumulativeMarketPayout: cumulativeMarketPayout.get(arch.settlementId) ?? 0,
            recentRegimeShift,
          });
        }
      }
      console.log(`[stress] end of stress-year ${year} (tick ${engine.tick}):`);
      for (const arch of ARCHITECTURES) {
        const final = [...samples].reverse().find((s) => s.architecture === arch.id);
        if (final) {
          console.log(
            `  ${arch.id.padEnd(12)} → alive ${final.livingAgents}/${POP_PER_VILLAGE} · ` +
            `skill ${final.meanCompositeSkill.toFixed(3)} · ` +
            `food ${final.food.toFixed(1)} · ` +
            `market net ${final.cumulativeMarketPayout.toFixed(1)} · ` +
            `last-shift ${final.recentRegimeShift ?? '—'}`,
          );
        }
      }
    }

    const elapsedSec = (Date.now() - start) / 1000;
    const outDir = resolve(process.cwd(), 'research-site');
    mkdirSync(outDir, { recursive: true });
    const outPath = resolve(outDir, 'v2-stress-data.json');
    writeFileSync(outPath, JSON.stringify({
      meta: {
        generatedAt: new Date().toISOString(),
        elapsedSeconds: elapsedSec,
        architectures: ARCHITECTURES.map((a) => a.id),
        stressYears: STRESS_YEARS,
        populationPerVillage: POP_PER_VILLAGE,
        seed: SEED,
        trainingEndTick,
      },
      samples,
    }, null, 2));
    console.log(`[stress] wrote ${outPath} (${samples.length} samples, ${elapsedSec.toFixed(1)}s)`);
    expect(samples.length).toBeGreaterThan(0);
  }, 900_000);
});
