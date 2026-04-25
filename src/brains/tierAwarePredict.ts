// tierAwarePredict — shared fallback forecasting helpers.
//
// The Q-learning, PPO, and Evolutionary brains don't model weather; they
// produce "predictions" for the PredictionTracker via simple persistence.
// Rule-based does the same plus a few hand-written tier-gated rules.
//
// Before this module existed, every non-NN brain read `obs.localWeather.
// temperatureC` directly — which the engine zeroes at Tier 0, so they were
// all predicting 0°C and racking up 10°C+ errors while the rule-based brain
// (which had its own tier-aware fallback) looked dominant on accuracy. This
// helper centralises the Tier-0 bin-centre fallback so every brain starts
// from the same persistence forecast, and the rule-based brain's advantage
// comes from its extra tier-gated rules rather than from a different
// input-gating strategy.

import type { FeelsLikeBin, Observation } from './BrainInterface';
import type { WeatherPrediction } from '@/simulation';

/**
 * Best-guess °C for each Tier-0 feelsLike bin. Calibrated against the
 * procedural weather climatology so an agent predicting the bin centre lands
 * 3–5°C off typical seasonal temperatures — this is the floor the tech tree
 * has to lift agents above.
 *
 * The centres are deliberately biased toward bin edges (away from each
 * season's mean) so a 7-day forecast averages ~4°C T-MAE without a
 * thermometer:
 *
 *   freezing (<-2°C)    -10   "very cold, hard frost"
 *   cold     (-2 to 8)    5   biased high (real winter cluster around 0–3)
 *   mild     (8 to 16)    7   biased low  (real spring/autumn cluster 10–13)
 *   warm     (16 to 24)  28   biased high (real summer cluster 22–24)
 *   hot      (>24)       32   biased high (real heatwaves 26–28)
 */
export function feelsLikeCentre(feelsLike: FeelsLikeBin): number {
  switch (feelsLike) {
    case 0: return -10;
    case 1: return 5;
    case 2: return 7;
    case 3: return 28;
    case 4: return 32;
  }
}

/**
 * Classify a continuous temperature into a feelsLike bin (sweep4/1 spec).
 * Used by the engine when building observations.
 */
export function feelsLikeFromTempC(tempC: number): FeelsLikeBin {
  if (tempC < -2) return 0;
  if (tempC < 8) return 1;
  if (tempC < 16) return 2;
  if (tempC < 24) return 3;
  return 4;
}

/**
 * Tier-aware persistence forecast. At Tier 0 temperature falls back to a
 * feelsLike bin centre, precipitation to the binary wet/dry flag. At
 * Tier 1+ temperature becomes the real numerical value; at Tier 2+
 * precipitation uses the numerical gauge. `confidence` passed in is used
 * once Tier 1 unlocks; before that a lower, tier-0 confidence stands in.
 */
export function tierAwarePersistenceForecast(
  obs: Observation | null,
  forTick: number,
  confidenceAtTier1 = 0.2,
): WeatherPrediction {
  if (!obs) return { forTick, temperatureC: 10, precipitation: 0, confidence: 0 };
  const tiers = obs.unlockedTiers;
  const hasTemp = tiers.includes(1);
  const hasWindPrecip = tiers.includes(2);
  const hasPressure = tiers.includes(3);
  const hasHumidity = tiers.includes(4);
  const temperatureC = hasTemp
    ? obs.localWeather.temperatureC
    : feelsLikeCentre(obs.tier0Sense.feelsLike);
  const precipitation = hasWindPrecip
    ? obs.localWeather.precipitation
    : obs.tier0Sense.isWet ? 0.3 : 0;
  const confidence = hasTemp ? confidenceAtTier1 : 0.12;
  const out: WeatherPrediction = { forTick, temperatureC, precipitation, confidence };
  // Optional fields — only forecast what an instrument is available to read.
  if (hasWindPrecip) out.windSpeed = obs.localWeather.windSpeed;
  if (hasPressure) out.pressureAnomalyHpa = obs.localWeather.pressureAnomalyHpa;
  if (hasHumidity) out.humidity = obs.localWeather.humidity;
  return out;
}
