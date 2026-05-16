// scripts/analyze-profile-sweep.mjs
//
// Reads v2-profile-sweep.json and answers the user's question:
//   "Do different stress scenarios produce different divergences?"
//
// For each profile, compute per-architecture adaptation, survival, market
// outcome. Across profiles, compare which axis (skill / survival / market)
// is the most divergent — and whether different profiles surface different
// architectural strengths.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sweepPath = resolve(process.cwd(), 'research-site', 'v2-profile-sweep.json');
const trainPath = resolve(process.cwd(), 'research-site', 'v2-training-data.json');

const sweep = JSON.parse(readFileSync(sweepPath, 'utf8'));
const train = JSON.parse(readFileSync(trainPath, 'utf8'));
const ARCHS = sweep.meta.architectures;
const PROFILES = sweep.meta.profiles;
const POP = sweep.meta.populationPerVillage;

function cov(values) {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length < 2) return null;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (Math.abs(m) < 1e-6) return null;
  const variance = xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
  return Math.sqrt(variance) / Math.abs(m);
}

function fmt(v, digits = 3) {
  if (v == null || !Number.isFinite(v)) return '  n/a ';
  return v.toFixed(digits).padStart(7);
}

// Training-end baseline (the same across all profiles).
const trainEnd = {};
for (const arch of ARCHS) {
  const last = [...train.samples].reverse().find((s) => s.architecture === arch);
  trainEnd[arch] = last?.meanCompositeSkill ?? 0;
}

console.log('=== TRAINING-END BASELINE (skill at start of stress) ===\n');
for (const arch of ARCHS) {
  console.log(`  ${arch.padEnd(13)} : ${trainEnd[arch].toFixed(3)}`);
}

// Final-state per profile per architecture.
const finalByProfile = new Map();
for (const profile of PROFILES) {
  const map = {};
  for (const arch of ARCHS) {
    const matches = sweep.samples.filter((s) => s.profile === profile && s.architecture === arch);
    map[arch] = matches[matches.length - 1] ?? null;
  }
  finalByProfile.set(profile, map);
}

// ── Survival across profiles ────────────────────────────────────────────
console.log('\n=== SURVIVAL AT END OF STRESS (per profile × architecture) ===\n');
console.log('Profile         | ' + ARCHS.map((a) => a.padEnd(13)).join(' | '));
console.log('-'.repeat(18 + 16 * ARCHS.length));
for (const profile of PROFILES) {
  const finals = finalByProfile.get(profile);
  const cells = ARCHS.map((a) => {
    const f = finals[a];
    return (f ? `${f.livingAgents}/${POP}` : '?').padEnd(13);
  });
  console.log(`  ${profile.padEnd(16)}| ${cells.join(' | ')}`);
}

// ── Skill across profiles ───────────────────────────────────────────────
console.log('\n=== END-OF-STRESS SKILL (per profile × architecture) ===\n');
console.log('Profile         | ' + ARCHS.map((a) => a.padEnd(13)).join(' | '));
console.log('-'.repeat(18 + 16 * ARCHS.length));
for (const profile of PROFILES) {
  const finals = finalByProfile.get(profile);
  const cells = ARCHS.map((a) => {
    const f = finals[a];
    return `${fmt(f?.meanCompositeSkill)}      `.slice(0, 13);
  });
  console.log(`  ${profile.padEnd(16)}| ${cells.join(' | ')}`);
}

// ── Adaptation Δ (the headline metric) ──────────────────────────────────
console.log('\n=== ADAPTATION Δ (stress-end skill − training-end skill) ===\n');
console.log('Profile         | ' + ARCHS.map((a) => a.padEnd(13)).join(' | '));
console.log('-'.repeat(18 + 16 * ARCHS.length));
for (const profile of PROFILES) {
  const finals = finalByProfile.get(profile);
  const cells = ARCHS.map((a) => {
    const f = finals[a];
    if (!f) return '  n/a       ';
    const delta = f.meanCompositeSkill - trainEnd[a];
    const sign = delta >= 0 ? '+' : '';
    return `${sign}${fmt(delta, 3)}     `.slice(0, 13);
  });
  console.log(`  ${profile.padEnd(16)}| ${cells.join(' | ')}`);
}

// ── Market concentration per profile ────────────────────────────────────
console.log('\n=== MARKET NET (per profile × architecture) ===\n');
console.log('Profile         | ' + ARCHS.map((a) => a.padEnd(13)).join(' | '));
console.log('-'.repeat(18 + 16 * ARCHS.length));
for (const profile of PROFILES) {
  const finals = finalByProfile.get(profile);
  const cells = ARCHS.map((a) => {
    const f = finals[a];
    if (!f) return '  n/a       ';
    const v = f.cumulativeMarketPayout;
    const sign = v >= 0 ? '+' : '';
    return `${sign}${v.toFixed(1)}      `.slice(0, 13);
  });
  console.log(`  ${profile.padEnd(16)}| ${cells.join(' | ')}`);
}

// ── Per-profile divergence metric ───────────────────────────────────────
console.log('\n=== DIVERGENCE PER PROFILE (CoV across architectures) ===\n');
console.log('Profile          | Adaptation Δ CoV | Survival CoV | Market CoV');
console.log('-'.repeat(70));
const divergenceByProfile = {};
for (const profile of PROFILES) {
  const finals = finalByProfile.get(profile);
  const deltas = ARCHS.map((a) => finals[a] ? finals[a].meanCompositeSkill - trainEnd[a] : null);
  const survival = ARCHS.map((a) => finals[a] ? finals[a].livingAgents / POP : null);
  const market = ARCHS.map((a) => finals[a]?.cumulativeMarketPayout ?? null);
  const adaptCoV = cov(deltas);
  const survCoV = cov(survival);
  const marketCoV = cov(market);
  divergenceByProfile[profile] = { adaptCoV, survCoV, marketCoV };
  console.log(`  ${profile.padEnd(17)}|   ${fmt(adaptCoV)}        |  ${fmt(survCoV)}     | ${fmt(marketCoV)}`);
}

// ── Winner / loser per profile ──────────────────────────────────────────
console.log('\n=== BEST + WORST ADAPTER PER PROFILE ===\n');
for (const profile of PROFILES) {
  const finals = finalByProfile.get(profile);
  const ranked = ARCHS
    .map((a) => ({ arch: a, delta: finals[a] ? finals[a].meanCompositeSkill - trainEnd[a] : null }))
    .filter((r) => r.delta != null)
    .sort((a, b) => b.delta - a.delta);
  if (ranked.length === 0) continue;
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  console.log(`  ${profile.padEnd(17)} best: ${best.arch.padEnd(13)} (+${best.delta.toFixed(3)}), worst: ${worst.arch.padEnd(13)} (${worst.delta.toFixed(3)})`);
}

// ── Profile differentiation — does WHO wins change across profiles? ─────
console.log('\n=== DOES THE WINNER CHANGE ACROSS PROFILES? ===\n');
const winners = {};
for (const profile of PROFILES) {
  const finals = finalByProfile.get(profile);
  const ranked = ARCHS
    .map((a) => ({ arch: a, delta: finals[a] ? finals[a].meanCompositeSkill - trainEnd[a] : null }))
    .filter((r) => r.delta != null)
    .sort((a, b) => b.delta - a.delta);
  winners[profile] = ranked[0]?.arch ?? null;
  console.log(`  ${profile.padEnd(17)} → ${ranked[0]?.arch ?? 'n/a'}`);
}
const uniqueWinners = new Set(Object.values(winners).filter((w) => w != null));
console.log(`\nUnique winners across ${PROFILES.length} profiles: ${uniqueWinners.size}`);
if (uniqueWinners.size >= 3) {
  console.log('STRONG — different profiles favour different architectures. Each stress');
  console.log('pattern is a distinct experiment, not a re-run of the same comparison.');
} else if (uniqueWinners.size === 2) {
  console.log('MODERATE — two architectures dominate across profiles. Some differentiation');
  console.log('but the comparison narrows to two camps.');
} else {
  console.log('WEAK — one architecture wins everywhere. Profiles surface the same divergence');
  console.log('shape, just at different magnitudes. Re-evaluate whether the framing is sharp.');
}

// ── Overall verdict ─────────────────────────────────────────────────────
console.log('\n=== VERDICT ===\n');
const meanAdaptCoV = Object.values(divergenceByProfile)
  .map((d) => d.adaptCoV)
  .filter((v) => v != null)
  .reduce((a, b) => a + b, 0) / PROFILES.length;
console.log(`Mean adaptation-Δ CoV across profiles: ${meanAdaptCoV.toFixed(3)}`);
console.log(`Profiles tested: ${PROFILES.length}`);
console.log(`Unique winning architectures: ${uniqueWinners.size}`);

if (meanAdaptCoV > 0.5 && uniqueWinners.size >= 3) {
  console.log('\nSTRONG GO — every UI assumption is justified. Different profiles produce');
  console.log('genuinely different comparisons. The configurator becomes a real lab tool.');
} else if (meanAdaptCoV > 0.3) {
  console.log('\nGO — divergence is real and varies across profiles. The UI work is justified.');
} else {
  console.log('\nMARGINAL — divergence exists but is similar across profiles. Consider whether');
  console.log('the profiles are too similar in intensity, or if more extreme settings are needed.');
}
