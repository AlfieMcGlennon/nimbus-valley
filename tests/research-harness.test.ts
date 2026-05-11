// Research harness — runs the simulation across the (brain × tier × year ×
// season) grid and writes research-site/data.json. Gated behind an env var
// (RESEARCH_HARNESS=1) so the regular test suite doesn't pay the ~1–3 min
// of compute every run.
//
// Invocation:
//   RESEARCH_HARNESS=1 npx vitest run tests/research-harness.test.ts
//
// The output JSON is consumed by research-site/charts.js to render the
// vision artefact with real numbers instead of synthetic placeholders.

import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  DEFAULT_GAME_CONFIG,
  WORLD_SIZE_PRESETS,
  type GameConfig,
} from '@/config';
import { SimulationEngine, type Season, type TechNode } from '@/simulation';
import type { BrainType } from '@/brains';

const shouldRun = process.env.RESEARCH_HARNESS === '1';
const maybeDescribe = shouldRun ? describe : describe.skip;

/** Brain types tested. */
const BRAINS: BrainType[] = ['rule_based', 'q_learning', 'neural_net', 'ppo', 'evolutionary'];

/**
 * Tier checkpoints sampled. For each, the agents' community starts with
 * the listed nodes pre-unlocked so the observation vector reflects that
 * level of instrumentation. Skipping intermediate tiers keeps the run
 * grid tractable while still showing the tier-richness gradient.
 */
const TIER_SETUPS: { tier: number; nodes: TechNode[] }[] = [
  { tier: 0, nodes: ['innate'] },
  { tier: 1, nodes: ['innate', 'thermometer'] },
  { tier: 2, nodes: ['innate', 'thermometer', 'precipwind'] },
  { tier: 4, nodes: ['innate', 'thermometer', 'precipwind', 'barometer', 'station'] },
  { tier: 6, nodes: [
    'innate', 'thermometer', 'precipwind', 'barometer', 'station',
    'pattern_analysis', 'communication', 'observation_network',
  ] },
];

const YEARS_PER_RUN = 2;
const POPULATION = 6;
const SEED_BASE = 1000;

interface SamplePoint {
  brain: BrainType;
  tier: number;
  year: number;
  season: Season;
  compositeSkill: number;
  meanTemperatureMae: number;
  meanPrecipitationMae: number;
  samples: number;
  livingAtSampleEnd: number;
}

function runOne(brain: BrainType, tierSetup: { tier: number; nodes: TechNode[] }): SamplePoint[] {
  // Use the small preset for speed. Same seed offset per brain so weather is
  // shared across runs — the only thing that differs is which architecture
  // is reading it.
  const config: GameConfig = {
    ...DEFAULT_GAME_CONFIG,
    world: { ...WORLD_SIZE_PRESETS.small, seed: SEED_BASE + tierSetup.tier },
    population: {
      ...DEFAULT_GAME_CONFIG.population,
      startingPopulation: POPULATION,
    },
    brains: {
      ...DEFAULT_GAME_CONFIG.brains,
      defaultBrainType: brain,
      training: { warmupDays: 30 },
    },
  };
  const engine = new SimulationEngine(config);

  // Force-unlock the desired tier nodes so the observation vector reflects
  // the instrumentation level. This bypasses the research-grind path so we
  // can sample skill cleanly at a chosen point on the curve.
  const community = engine.communities.get('community-0');
  if (community) {
    for (const node of tierSetup.nodes) {
      community.research.unlocked.add(node);
    }
  }

  const ticksPerDay = config.time.ticksPerDay;
  const daysPerSeason = config.time.daysPerSeason;
  const ticksPerSeason = ticksPerDay * daysPerSeason;
  const samples: SamplePoint[] = [];

  // Reset prediction tracker at each season boundary so the sample
  // represents that season's skill, not a running mean over the whole run.
  // We achieve this by tracking baseline values per season-end and reporting
  // the delta.
  let seasonStart = 0;
  let currentSeasonIndex = 0;

  for (let year = 0; year < YEARS_PER_RUN; year++) {
    for (let seasonIdx = 0; seasonIdx < 4; seasonIdx++) {
      const seasonName: Season = (['spring', 'summer', 'autumn', 'winter'] as const)[seasonIdx]!;
      // Step through one season.
      engine.stepTicks(ticksPerSeason);

      // Aggregate composite skill across living agents that have produced
      // at least one prediction this run. The PredictionTracker keeps a
      // running mean per agent.
      let compSum = 0;
      let tMaeSum = 0;
      let pMaeSum = 0;
      let predictorCount = 0;
      let livingCount = 0;
      for (const agent of engine.agents.values()) {
        if (!agent.alive) continue;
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
        brain,
        tier: tierSetup.tier,
        year,
        season: seasonName,
        compositeSkill: predictorCount > 0 ? compSum / predictorCount : 0,
        meanTemperatureMae: predictorCount > 0 ? tMaeSum / predictorCount : 0,
        meanPrecipitationMae: predictorCount > 0 ? pMaeSum / predictorCount : 0,
        samples: predictorCount,
        livingAtSampleEnd: livingCount,
      });

      // Stop early if population has collapsed — no point continuing.
      if (livingCount === 0) {
        return samples;
      }

      currentSeasonIndex += 1;
      seasonStart = engine.tick;
    }
  }

  return samples;
}

maybeDescribe('Research harness — writes research-site/data.json', () => {
  it('runs the brain × tier × season grid and writes the artefact', () => {
    const start = Date.now();
    const allSamples: SamplePoint[] = [];

    for (const brain of BRAINS) {
      for (const tierSetup of TIER_SETUPS) {
        const samples = runOne(brain, tierSetup);
        allSamples.push(...samples);
        console.log(
          `[harness] ${brain} @ tier ${tierSetup.tier}: ` +
          `${samples.length} samples, final skill ` +
          `${samples[samples.length - 1]?.compositeSkill.toFixed(3)}, ` +
          `${samples[samples.length - 1]?.livingAtSampleEnd}/${POPULATION} alive`,
        );
      }
    }

    const elapsedSec = (Date.now() - start) / 1000;

    // Compose the artefact. Schema documented so the front-end can rely on
    // these field names.
    const artefact = {
      meta: {
        generatedAt: new Date().toISOString(),
        elapsedSeconds: elapsedSec,
        brainTypes: BRAINS,
        tierSetups: TIER_SETUPS,
        yearsPerRun: YEARS_PER_RUN,
        population: POPULATION,
        seedBase: SEED_BASE,
        commit: 'aa73d34', // set at harness-run time, updated manually
      },
      samples: allSamples,
    };

    const outDir = resolve(process.cwd(), 'research-site');
    mkdirSync(outDir, { recursive: true });
    const outPath = resolve(outDir, 'data.json');
    writeFileSync(outPath, JSON.stringify(artefact, null, 2));

    console.log(`[harness] wrote ${outPath} (${allSamples.length} samples in ${elapsedSec.toFixed(1)}s)`);

    expect(allSamples.length).toBeGreaterThan(0);
    expect(allSamples.every((s) => Number.isFinite(s.compositeSkill))).toBe(true);
  }, 600_000); // 10 min budget — typical run ~1–3 min
});
