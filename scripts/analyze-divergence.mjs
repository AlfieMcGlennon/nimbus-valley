// scripts/analyze-divergence.mjs
//
// Tropico test: do the five brain architectures actually diverge in
// outcomes under the same weather? Or do they all collapse onto the same
// strategy (= the pivot is dressing balance in a costume)?
//
// Reads research-site/data.json (the harness output) and reports:
//   - Survival spread per tier
//   - Composite-skill spread per tier
//   - Per-variable MAE spread per tier
//   - Coefficient of variation across brains at each tier
//   - "Verdict" lines flagging tiers where divergence is real

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const path = resolve(process.cwd(), 'research-site', 'data.json');
const artefact = JSON.parse(readFileSync(path, 'utf8'));
const { meta, samples } = artefact;

const POP = meta.population;
const BRAINS = meta.brainTypes;
const TIERS = meta.tierSetups.map((t) => t.tier);

// Group samples by (brain, tier). Take the LAST sample for each — that's
// the end-of-2-year state — and also count "all dead" cases.
function finalSampleFor(brain, tier) {
  const matches = samples.filter((s) => s.brain === brain && s.tier === tier);
  if (matches.length === 0) return null;
  // Last-recorded sample is the most recent season for this (brain, tier).
  return matches[matches.length - 1];
}

function cov(values) {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length < 2) return null;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (m === 0) return null;
  const variance = xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
  return Math.sqrt(variance) / Math.abs(m);
}

function fmt(v, digits = 3) {
  if (v == null || !Number.isFinite(v)) return '  n/a ';
  return v.toFixed(digits).padStart(6);
}

// ── Survival table ─────────────────────────────────────────────────────
console.log('\n=== SURVIVAL (final-sample alive / starting pop) ===');
console.log('Tier | ' + BRAINS.map((b) => b.padEnd(12)).join(' | '));
console.log('-'.repeat(6 + (15 * BRAINS.length)));

const survivalByTier = new Map();
for (const tier of TIERS) {
  const row = [];
  const vals = [];
  for (const brain of BRAINS) {
    const s = finalSampleFor(brain, tier);
    const alive = s ? s.livingAtSampleEnd : 0;
    vals.push(alive / POP);
    row.push(`${alive}/${POP}`.padEnd(12));
  }
  survivalByTier.set(tier, vals);
  console.log(`  ${String(tier).padEnd(3)}| ${row.join(' | ')}`);
}

// ── Composite skill table ─────────────────────────────────────────────
console.log('\n=== COMPOSITE SKILL (end of run, 0–1) ===');
console.log('Tier | ' + BRAINS.map((b) => b.padEnd(12)).join(' | '));
console.log('-'.repeat(6 + (15 * BRAINS.length)));

const skillByTier = new Map();
for (const tier of TIERS) {
  const row = [];
  const vals = [];
  for (const brain of BRAINS) {
    const s = finalSampleFor(brain, tier);
    const sk = s && s.samples > 0 ? s.compositeSkill : null;
    vals.push(sk);
    row.push(`${fmt(sk)}      `.slice(0, 12));
  }
  skillByTier.set(tier, vals);
  console.log(`  ${String(tier).padEnd(3)}| ${row.join(' | ')}`);
}

// ── Temperature MAE table ─────────────────────────────────────────────
console.log('\n=== TEMPERATURE MAE (°C, lower is better) ===');
console.log('Tier | ' + BRAINS.map((b) => b.padEnd(12)).join(' | '));
console.log('-'.repeat(6 + (15 * BRAINS.length)));

const tMaeByTier = new Map();
for (const tier of TIERS) {
  const row = [];
  const vals = [];
  for (const brain of BRAINS) {
    const s = finalSampleFor(brain, tier);
    const v = s && s.samples > 0 ? s.meanTemperatureMae : null;
    vals.push(v);
    row.push(`${fmt(v, 2)}      `.slice(0, 12));
  }
  tMaeByTier.set(tier, vals);
  console.log(`  ${String(tier).padEnd(3)}| ${row.join(' | ')}`);
}

// ── Precip MAE table ──────────────────────────────────────────────────
console.log('\n=== PRECIPITATION MAE (0-1, lower is better) ===');
console.log('Tier | ' + BRAINS.map((b) => b.padEnd(12)).join(' | '));
console.log('-'.repeat(6 + (15 * BRAINS.length)));

const pMaeByTier = new Map();
for (const tier of TIERS) {
  const row = [];
  const vals = [];
  for (const brain of BRAINS) {
    const s = finalSampleFor(brain, tier);
    const v = s && s.samples > 0 ? s.meanPrecipitationMae : null;
    vals.push(v);
    row.push(`${fmt(v, 3)}      `.slice(0, 12));
  }
  pMaeByTier.set(tier, vals);
  console.log(`  ${String(tier).padEnd(3)}| ${row.join(' | ')}`);
}

// ── Divergence verdict (coefficient of variation across brains) ───────
console.log('\n=== DIVERGENCE (coefficient of variation across brains, per tier) ===');
console.log('Tier | Survival   | Skill      | T-MAE      | P-MAE');
console.log('-'.repeat(58));

const verdicts = [];
for (const tier of TIERS) {
  const sCov = cov(survivalByTier.get(tier));
  const skCov = cov(skillByTier.get(tier));
  const tCov = cov(tMaeByTier.get(tier));
  const pCov = cov(pMaeByTier.get(tier));
  console.log(`  ${String(tier).padEnd(3)}| ${fmt(sCov)}     | ${fmt(skCov)}     | ${fmt(tCov)}     | ${fmt(pCov)}`);

  // Verdict: a CoV > 0.30 across 5 brains at one tier means at least one
  // brain is clearly different from the others on that axis.
  const flags = [];
  if (sCov != null && sCov > 0.30) flags.push('survival');
  if (skCov != null && skCov > 0.30) flags.push('skill');
  if (tCov != null && tCov > 0.30) flags.push('T-MAE');
  if (pCov != null && pCov > 0.30) flags.push('P-MAE');
  verdicts.push({ tier, flags });
}

// ── Synthesis ─────────────────────────────────────────────────────────
console.log('\n=== SYNTHESIS ===\n');

// Count tiers where each axis showed divergence.
const axes = { survival: 0, skill: 0, 'T-MAE': 0, 'P-MAE': 0 };
for (const v of verdicts) for (const f of v.flags) axes[f]++;

console.log('Axes that diverged at >30% CoV at how many tiers (out of ' + TIERS.length + '):');
for (const [axis, count] of Object.entries(axes)) {
  const bar = '█'.repeat(count) + '░'.repeat(TIERS.length - count);
  console.log(`  ${axis.padEnd(10)} ${bar}  ${count}/${TIERS.length}`);
}

// Final read.
const totalFlags = Object.values(axes).reduce((a, b) => a + b, 0);
const maxPossible = TIERS.length * 4;
console.log(`\nTotal divergence signal: ${totalFlags}/${maxPossible} (${(100 * totalFlags / maxPossible).toFixed(0)}%)`);

if (totalFlags >= maxPossible * 0.5) {
  console.log('\nVERDICT — DIVERGENCE EXISTS. The architectures produce visibly different');
  console.log('outcomes under the same weather. The five-society pivot has empirical legs.');
  console.log('Next step: pick the most divergent axis and design the UI around that contrast.');
} else if (totalFlags >= maxPossible * 0.25) {
  console.log('\nVERDICT — PARTIAL DIVERGENCE. Some axes diverge but not all. The pivot is');
  console.log('viable but the showcase needs to lean on the divergent axes (likely survival)');
  console.log('rather than skill, which may be too noisy / similar across architectures.');
} else {
  console.log('\nVERDICT — CONVERGENCE. The architectures end up at similar outcomes under');
  console.log('the same weather. The five-society pivot would be costume-on-balance.');
  console.log('Before pivoting, the brains need genuinely different priors or observation');
  console.log('slices — or the simulation pressure needs to be sharper.');
}
