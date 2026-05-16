// scripts/analyze-v1-divergence.mjs
//
// Tropico test for v1 mechanics: does adding the forecast market + regime
// shift produce visible divergence across architectures? Reads
// research-site/v1-divergence-data.json (the harness output) and reports
// per-condition divergence metrics, then a go/no-go verdict on whether to
// proceed with the v1 UI work.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const path = resolve(process.cwd(), 'research-site', 'v1-divergence-data.json');
const artefact = JSON.parse(readFileSync(path, 'utf8'));
const { meta, samples } = artefact;

const ARCHS = meta.architectures;
const CONDITIONS = meta.conditions;
const POP = meta.populationPerVillage;

function cov(values) {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length < 2) return null;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (Math.abs(m) < 1e-6) return null;
  const variance = xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
  return Math.sqrt(variance) / Math.abs(m);
}

function range(values) {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length === 0) return null;
  return Math.max(...xs) - Math.min(...xs);
}

function fmt(v, digits = 3) {
  if (v == null || !Number.isFinite(v)) return '  n/a ';
  return v.toFixed(digits).padStart(6);
}

// Group samples by (condition, architecture) and take the FINAL sample.
function finalSample(condition, arch) {
  const matches = samples.filter((s) => s.condition === condition && s.architecture === arch);
  if (matches.length === 0) return null;
  return matches[matches.length - 1];
}

console.log('=== FINAL-RUN SURVIVAL BY CONDITION × ARCHITECTURE ===\n');
console.log('Condition          | ' + ARCHS.map((a) => a.padEnd(12)).join(' | '));
console.log('-'.repeat(20 + 15 * ARCHS.length));
for (const cond of CONDITIONS) {
  const cells = [];
  for (const a of ARCHS) {
    const s = finalSample(cond, a);
    cells.push((s ? `${s.livingAgents}/${POP}` : '?').padEnd(12));
  }
  console.log(`  ${cond.padEnd(18)}| ${cells.join(' | ')}`);
}

console.log('\n=== FINAL-RUN COMPOSITE SKILL (0–1) ===\n');
console.log('Condition          | ' + ARCHS.map((a) => a.padEnd(12)).join(' | '));
console.log('-'.repeat(20 + 15 * ARCHS.length));
for (const cond of CONDITIONS) {
  const cells = [];
  for (const a of ARCHS) {
    const s = finalSample(cond, a);
    cells.push(`${fmt(s?.meanCompositeSkill)}      `.slice(0, 12));
  }
  console.log(`  ${cond.padEnd(18)}| ${cells.join(' | ')}`);
}

console.log('\n=== FINAL-RUN FOOD STOCK ===\n');
console.log('Condition          | ' + ARCHS.map((a) => a.padEnd(12)).join(' | '));
console.log('-'.repeat(20 + 15 * ARCHS.length));
for (const cond of CONDITIONS) {
  const cells = [];
  for (const a of ARCHS) {
    const s = finalSample(cond, a);
    cells.push(`${fmt(s?.food, 1)}      `.slice(0, 12));
  }
  console.log(`  ${cond.padEnd(18)}| ${cells.join(' | ')}`);
}

console.log('\n=== FINAL-RUN LIFETIME RP ===\n');
console.log('Condition          | ' + ARCHS.map((a) => a.padEnd(12)).join(' | '));
console.log('-'.repeat(20 + 15 * ARCHS.length));
for (const cond of CONDITIONS) {
  const cells = [];
  for (const a of ARCHS) {
    const s = finalSample(cond, a);
    cells.push(`${s?.lifetimeResearchPoints?.toFixed(0).padStart(6) ?? '   n/a'}      `.slice(0, 12));
  }
  console.log(`  ${cond.padEnd(18)}| ${cells.join(' | ')}`);
}

console.log('\n=== DIVERGENCE: CoV across architectures, per condition ===\n');
console.log('Condition          | Survival   | Skill      | Food       | RP         | Combined');
console.log('-'.repeat(95));

const covByCondition = new Map();
for (const cond of CONDITIONS) {
  const finals = ARCHS.map((a) => finalSample(cond, a)).filter((s) => s != null);
  const survival = cov(finals.map((s) => s.livingAgents / POP));
  const skill = cov(finals.map((s) => s.meanCompositeSkill));
  const food = cov(finals.map((s) => s.food));
  const rp = cov(finals.map((s) => s.lifetimeResearchPoints));
  const combined = [survival, skill, food, rp].filter((v) => v != null);
  const meanCombined = combined.length > 0
    ? combined.reduce((a, b) => a + b, 0) / combined.length
    : null;
  covByCondition.set(cond, { survival, skill, food, rp, meanCombined });
  console.log(
    `  ${cond.padEnd(18)}| ${fmt(survival)}     | ${fmt(skill)}     | ${fmt(food)}     | ${fmt(rp)}     | ${fmt(meanCombined)}`,
  );
}

console.log('\n=== ADAPTATION TO REGIME SHIFT (skill before/after year 2) ===\n');
console.log('Condition          | ' + ARCHS.map((a) => a.padEnd(12)).join(' | '));
console.log('-'.repeat(20 + 15 * ARCHS.length));
for (const cond of CONDITIONS) {
  const cells = [];
  for (const a of ARCHS) {
    // Before shift: end of year 1 (4 samples per year). After: end of year 3.
    const matches = samples.filter((s) => s.condition === cond && s.architecture === a);
    const before = matches.find((s) => s.year === 1 && s.season === 'winter');
    const after = matches.find((s) => s.year === 3 && s.season === 'winter');
    if (before && after) {
      const delta = after.meanCompositeSkill - before.meanCompositeSkill;
      const sign = delta > 0 ? '+' : '';
      cells.push(`${sign}${fmt(delta, 3)}     `.slice(0, 12));
    } else {
      cells.push('  n/a       ');
    }
  }
  console.log(`  ${cond.padEnd(18)}| ${cells.join(' | ')}`);
}

console.log('\n=== MARKET CONCENTRATION (cumulative payout, market+shift) ===\n');
const marketFinal = ARCHS.map((a) => {
  const s = finalSample('market_and_shift', a);
  return { arch: a, payout: s?.cumulativeMarketPayout ?? 0 };
}).sort((a, b) => b.payout - a.payout);
console.log('Rank | Architecture  | Net food won/lost');
for (let i = 0; i < marketFinal.length; i++) {
  const sign = marketFinal[i].payout > 0 ? '+' : '';
  console.log(`  ${i + 1}  | ${marketFinal[i].arch.padEnd(13)} | ${sign}${marketFinal[i].payout.toFixed(1)}`);
}

console.log('\n=== VERDICT ===\n');
const baselineCov = covByCondition.get('baseline')?.meanCombined ?? 0;
const marketShiftCov = covByCondition.get('market_and_shift')?.meanCombined ?? 0;
const lift = baselineCov > 0 ? (marketShiftCov - baselineCov) / baselineCov : null;

console.log(`Mean CoV across axes:`);
console.log(`  baseline:         ${fmt(baselineCov, 3)}`);
console.log(`  market_and_shift: ${fmt(marketShiftCov, 3)}`);
if (lift != null) {
  console.log(`  Lift:             ${(lift * 100).toFixed(0)}% ${lift > 0 ? '(divergence increased)' : '(no lift)'}`);
}

if (marketShiftCov > 0.6) {
  console.log('\nGO — strong divergence under v1 mechanics. The UI work is worth doing.');
  console.log('Architectures end up in visibly different states across multiple axes.');
} else if (marketShiftCov > 0.35 && lift != null && lift > 0.3) {
  console.log('\nGO with caveat — moderate divergence + clear lift over baseline.');
  console.log('The UI work is worth doing but the framing should emphasise the axes');
  console.log('that actually diverged (survival/food typically beats skill).');
} else if (lift != null && lift > 0) {
  console.log('\nMARGINAL — the v1 mechanics produce some divergence over baseline, but');
  console.log('not enough to land a strong "five societies diverge" framing. Consider');
  console.log('larger population, longer runs, or sharper regime shifts before UI work.');
} else {
  console.log('\nNO-GO — v1 mechanics do not produce more divergence than baseline.');
  console.log('Something is off: market K too low, shift too gentle, or population too');
  console.log('small. Tune parameters before committing to UI work.');
}
