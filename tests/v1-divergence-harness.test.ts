// Rework v1 divergence harness — does adding the forecast market and a
// scripted regime shift produce visible divergence across architectures?
//
// Five villages share a small map and a procedural climate. Each village
// runs one architecture. The harness runs four conditions:
//   - BASELINE        — no market, no shift (control)
//   - MARKET_ONLY     — forecast market on, climate stationary
//   - SHIFT_ONLY      — market off, regime shifts to cold/dry at year 2
//   - MARKET_AND_SHIFT — both on (the v1 framing)
//
// Per-village samples are captured at every season boundary so we can read
// off survival, skill, food trajectory, and lifetime RP. Output goes to
// research-site/v1-divergence-data.json. Gated behind RESEARCH_HARNESS=1.

import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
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
  { id: 'rule_based',   settlementId: 'rule',  locX: 0.20, locY: 0.30 },
  { id: 'q_learning',   settlementId: 'q',     locX: 0.80, locY: 0.30 },
  { id: 'neural_net',   settlementId: 'nn',    locX: 0.20, locY: 0.70 },
  { id: 'ppo',          settlementId: 'ppo',   locX: 0.80, locY: 0.70 },
  { id: 'evolutionary', settlementId: 'evo',   locX: 0.50, locY: 0.50 },
];

const POP_PER_VILLAGE = 10;
const YEARS_PER_RUN = 4;
const SEED = 4242;

function buildRegimeShifts(ticksPerYear: number): RegimeShift[] {
  return [
    {
      atTick: Math.round(ticksPerYear * 2),
      label: 'cold-dry-bias',
      description: 'A sudden cold and drier regime begins. Mean temperature down 5°C, rain down 40%.',
      tempBiasC: -5,
      precipScale: 0.6,
    },
  ];
}

interface VillageSample {
  condition: string;
  village: string;
  architecture: BrainType;
  year: number;
  season: Season;
  livingAgents: number;
  meanCompositeSkill: number;
  meanTemperatureMae: number;
  meanPrecipitationMae: number;
  food: number;
  lifetimeResearchPoints: number;
  cumulativeMarketPayout: number;
  predictorCount: number;
}

function buildConfig(
  conditionName: 'baseline' | 'market_only' | 'shift_only' | 'market_and_shift',
): GameConfig {
  const settlements: SettlementConfig[] = ARCHITECTURES.map((arch) => ({
    id: arch.settlementId,
    name: `${arch.id}-village`,
    location: { x: arch.locX, y: arch.locY },
    populationSize: POP_PER_VILLAGE,
    brainMix: { [arch.id]: POP_PER_VILLAGE },
  }));

  const ticksPerYear =
    DEFAULT_GAME_CONFIG.time.ticksPerDay *
    DEFAULT_GAME_CONFIG.time.daysPerSeason *
    4;

  const useMarket = conditionName === 'market_only' || conditionName === 'market_and_shift';
  const useShift = conditionName === 'shift_only' || conditionName === 'market_and_shift';

  const config: GameConfig = {
    ...DEFAULT_GAME_CONFIG,
    world: { ...WORLD_SIZE_PRESETS.medium, seed: SEED },
    population: {
      ...DEFAULT_GAME_CONFIG.population,
      startingPopulation: POP_PER_VILLAGE * ARCHITECTURES.length,
    },
    brains: {
      ...DEFAULT_GAME_CONFIG.brains,
      training: { warmupDays: 60 },
    },
    settlements,
    weather: {
      ...DEFAULT_GAME_CONFIG.weather,
      ...(useShift ? { regimeShifts: buildRegimeShifts(ticksPerYear) } : {}),
    },
    ...(useMarket
      ? { competition: { forecastMarket: { enabled: true, k: 100 } } }
      : {}),
  };
  return config;
}

function runOneCondition(
  conditionName: 'baseline' | 'market_only' | 'shift_only' | 'market_and_shift',
): VillageSample[] {
  const config = buildConfig(conditionName);
  const engine = new SimulationEngine(config);

  const cumulativeMarketPayout = new Map<string, number>();
  for (const arch of ARCHITECTURES) cumulativeMarketPayout.set(arch.settlementId, 0);

  engine.events.on('market_payout', (ev) => {
    const prev = cumulativeMarketPayout.get(ev.communityId) ?? 0;
    cumulativeMarketPayout.set(ev.communityId, prev + ev.payoutFood);
  });

  const ticksPerSeason = config.time.ticksPerDay * config.time.daysPerSeason;
  const samples: VillageSample[] = [];

  for (let year = 0; year < YEARS_PER_RUN; year++) {
    for (let seasonIdx = 0; seasonIdx < 4; seasonIdx++) {
      const seasonName: Season = (['spring', 'summer', 'autumn', 'winter'] as const)[seasonIdx]!;
      engine.stepTicks(ticksPerSeason);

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
          condition: conditionName,
          village: arch.settlementId,
          architecture: arch.id,
          year,
          season: seasonName,
          livingAgents: livingCount,
          meanCompositeSkill: predictorCount > 0 ? compSum / predictorCount : 0,
          meanTemperatureMae: predictorCount > 0 ? tMaeSum / predictorCount : 0,
          meanPrecipitationMae: predictorCount > 0 ? pMaeSum / predictorCount : 0,
          food: community.shared.food,
          lifetimeResearchPoints: community.research.lifetimeResearchPoints,
          cumulativeMarketPayout: cumulativeMarketPayout.get(arch.settlementId) ?? 0,
          predictorCount,
        });
      }
    }
  }
  return samples;
}

maybeDescribe('Rework v1 — divergence under market + regime shift', () => {
  it('runs 5 villages × 4 conditions and writes v1-divergence-data.json', () => {
    const start = Date.now();
    const allSamples: VillageSample[] = [];

    const conditions = ['baseline', 'market_only', 'shift_only', 'market_and_shift'] as const;
    for (const condition of conditions) {
      console.log(`[harness] condition: ${condition}`);
      const samples = runOneCondition(condition);
      allSamples.push(...samples);
      for (const arch of ARCHITECTURES) {
        const final = [...samples].reverse().find((s) => s.architecture === arch.id);
        if (final) {
          console.log(
            `  ${arch.id.padEnd(12)} → alive ${final.livingAgents}/${POP_PER_VILLAGE} · ` +
            `skill ${final.meanCompositeSkill.toFixed(3)} · ` +
            `food ${final.food.toFixed(1)} · ` +
            `RP ${Math.floor(final.lifetimeResearchPoints)} · ` +
            `market net ${final.cumulativeMarketPayout.toFixed(1)}`,
          );
        }
      }
    }

    const elapsedSec = (Date.now() - start) / 1000;
    const artefact = {
      meta: {
        generatedAt: new Date().toISOString(),
        elapsedSeconds: elapsedSec,
        architectures: ARCHITECTURES.map((a) => a.id),
        conditions,
        yearsPerRun: YEARS_PER_RUN,
        populationPerVillage: POP_PER_VILLAGE,
        seed: SEED,
      },
      samples: allSamples,
    };
    const outDir = resolve(process.cwd(), 'research-site');
    mkdirSync(outDir, { recursive: true });
    const outPath = resolve(outDir, 'v1-divergence-data.json');
    writeFileSync(outPath, JSON.stringify(artefact, null, 2));
    console.log(`[harness] wrote ${outPath} (${allSamples.length} samples, ${elapsedSec.toFixed(1)}s)`);

    expect(allSamples.length).toBeGreaterThan(0);
  }, 1_200_000);
});
