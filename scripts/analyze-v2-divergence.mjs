// scripts/analyze-v2-divergence.mjs
//
// Reads both v2 harness outputs (training + stress) and answers:
//   - Did each architecture actually develop skill during training?
//   - When stress hit, who adapted? Who collapsed?
//   - Does pretrain → stress produce visible divergence (the v1 framing's
//     unanswered question)?
//
// Verdict gates whether the UI work proceeds.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const trainPath = resolve(process.cwd(), 'research-site', 'v2-training-data.json');
const stressPath = resolve(process.cwd(), 'research-site', 'v2-stress-data.json');

const train = JSON.parse(readFileSync(trainPath, 'utf8'));
const stress = JSON.parse(readFileSync(stressPath, 'utf8'));

const ARCHS = train.meta.architectures;
const POP = train.meta.populationPerVillage;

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

// ── Training arc: skill at end of each year, per architecture ──────────
console.log('=== TRAINING — composite skill over time (end-of-year) ===\n');
console.log('Year | ' + ARCHS.map((a) => a.padEnd(13)).join(' | '));
console.log('-'.repeat(7 + 16 * ARCHS.length));
const trainYears = train.meta.yearsPerRun;
for (let y = 0; y < trainYears; y++) {
  const cells = [];
  for (const arch of ARCHS) {
    const yEnd = train.samples
      .filter((s) => s.architecture === arch && s.year === y && s.season === 'winter')[0];
    cells.push(`${fmt(yEnd?.meanCompositeSkill)}      `.slice(0, 13));
  }
  console.log(`  ${y}  | ${cells.join(' | ')}`);
}

console.log('\n=== TRAINING — survival at end of each year ===\n');
console.log('Year | ' + ARCHS.map((a) => a.padEnd(13)).join(' | '));
console.log('-'.repeat(7 + 16 * ARCHS.length));
for (let y = 0; y < trainYears; y++) {
  const cells = [];
  for (const arch of ARCHS) {
    const yEnd = train.samples
      .filter((s) => s.architecture === arch && s.year === y && s.season === 'winter')[0];
    cells.push(`${yEnd ? `${yEnd.livingAgents}/${POP}` : '?'}          `.slice(0, 13));
  }
  console.log(`  ${y}  | ${cells.join(' | ')}`);
}

console.log('\n=== STRESS — composite skill over time (end-of-year) ===\n');
console.log('Year | ' + ARCHS.map((a) => a.padEnd(13)).join(' | '));
console.log('-'.repeat(7 + 16 * ARCHS.length));
for (let y = 0; y < stress.meta.stressYears; y++) {
  const cells = [];
  for (const arch of ARCHS) {
    const yEnd = stress.samples
      .filter((s) => s.architecture === arch && s.year === y && s.season === 'winter')[0];
    cells.push(`${fmt(yEnd?.meanCompositeSkill)}      `.slice(0, 13));
  }
  console.log(`  ${y}  | ${cells.join(' | ')}`);
}

console.log('\n=== STRESS — survival at end of each year ===\n');
console.log('Year | ' + ARCHS.map((a) => a.padEnd(13)).join(' | '));
console.log('-'.repeat(7 + 16 * ARCHS.length));
for (let y = 0; y < stress.meta.stressYears; y++) {
  const cells = [];
  for (const arch of ARCHS) {
    const yEnd = stress.samples
      .filter((s) => s.architecture === arch && s.year === y && s.season === 'winter')[0];
    cells.push(`${yEnd ? `${yEnd.livingAgents}/${POP}` : '?'}          `.slice(0, 13));
  }
  console.log(`  ${y}  | ${cells.join(' | ')}`);
}

// ── Skill drop on regime shift — find season-windows where recentRegimeShift was set
console.log('\n=== STRESS — skill change in the season following each regime shift ===\n');
const shiftWindows = new Map(); // label -> samples where recentRegimeShift==label
for (const s of stress.samples) {
  if (s.recentRegimeShift) {
    if (!shiftWindows.has(s.recentRegimeShift)) shiftWindows.set(s.recentRegimeShift, []);
    shiftWindows.get(s.recentRegimeShift).push(s);
  }
}
for (const [label, samples] of shiftWindows.entries()) {
  console.log(`  After "${label}":`);
  for (const arch of ARCHS) {
    const archSamples = samples.filter((s) => s.architecture === arch);
    if (archSamples.length === 0) continue;
    const meanSkill = archSamples.reduce((a, s) => a + s.meanCompositeSkill, 0) / archSamples.length;
    const meanAlive = archSamples.reduce((a, s) => a + s.livingAgents, 0) / archSamples.length;
    console.log(`    ${arch.padEnd(13)} → mean skill ${meanSkill.toFixed(3)} · mean alive ${meanAlive.toFixed(1)}/${POP}`);
  }
}

// ── Divergence on end-of-stress state ───────────────────────────────────
console.log('\n=== END-OF-STRESS DIVERGENCE (CoV across architectures) ===\n');
const stressFinal = ARCHS.map((a) => {
  const matches = stress.samples.filter((s) => s.architecture === a);
  return matches[matches.length - 1];
}).filter((s) => s != null);

const stressDivergence = {
  survival: cov(stressFinal.map((s) => s.livingAgents / POP)),
  skill: cov(stressFinal.map((s) => s.meanCompositeSkill)),
  food: cov(stressFinal.map((s) => s.food)),
  marketNet: cov(stressFinal.map((s) => s.cumulativeMarketPayout)),
};
console.log(`  Survival   CoV: ${fmt(stressDivergence.survival)}`);
console.log(`  Skill      CoV: ${fmt(stressDivergence.skill)}`);
console.log(`  Food       CoV: ${fmt(stressDivergence.food)}`);
console.log(`  Market net CoV: ${fmt(stressDivergence.marketNet)}`);

// ── Trained-vs-stressed skill delta per architecture ───────────────────
console.log('\n=== ADAPTATION — skill change from end of training to end of stress ===\n');
for (const arch of ARCHS) {
  const lastTrain = [...train.samples]
    .reverse()
    .find((s) => s.architecture === arch);
  const lastStress = [...stress.samples]
    .reverse()
    .find((s) => s.architecture === arch);
  if (!lastTrain || !lastStress) continue;
  const delta = lastStress.meanCompositeSkill - lastTrain.meanCompositeSkill;
  const sign = delta >= 0 ? '+' : '';
  console.log(
    `  ${arch.padEnd(13)} : training ${lastTrain.meanCompositeSkill.toFixed(3)} → ` +
    `stress ${lastStress.meanCompositeSkill.toFixed(3)} (Δ ${sign}${delta.toFixed(3)})  ` +
    `survival ${lastTrain.livingAgents}/${POP} → ${lastStress.livingAgents}/${POP}`,
  );
}

// ── Verdict ─────────────────────────────────────────────────────────────
console.log('\n=== VERDICT ===\n');

const survivalCoV = stressDivergence.survival ?? 0;
const skillCoV = stressDivergence.skill ?? 0;
const meanCoV = [stressDivergence.survival, stressDivergence.skill, stressDivergence.food]
  .filter((v) => v != null)
  .reduce((a, b) => a + b, 0) / 3;

console.log(`Mean CoV across (survival, skill, food) at end of stress: ${fmt(meanCoV, 3)}`);

if (meanCoV > 0.4 && skillCoV > 0.15) {
  console.log('\nGO — pretrain + stress produced visible divergence across architectures.');
  console.log('Skill specifically diverges (CoV > 0.15), meaning the architectures didn\'t');
  console.log('all collapse to the same policy under stress. UI work is worth doing.');
} else if (meanCoV > 0.3) {
  console.log('\nGO with caveat — moderate divergence, mostly on survival/food rather than skill.');
  console.log('Each architecture fails differently but their forecasts converge. Frame the');
  console.log('UI around HOW they fail under stress, not their forecast accuracy.');
} else {
  console.log('\nNO-GO — pretrain + stress did not produce meaningful divergence.');
  console.log('Architectures end up in similar states despite the perturbations. The');
  console.log('underlying convergence problem persists. Consider a different question.');
}
