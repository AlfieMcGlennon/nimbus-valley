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

import type { Observation } from './BrainInterface';
import type { WeatherPrediction } from '@/simulation';

/**
 * Best-guess °C for each Tier-0 feelsLike bin — what a villager would say
 * without a thermometer. Deliberately offset within each bin so continuous
 * real temperatures produce errors of 2–5°C even when the bin is correct.
 */
export function feelsLikeCentre(feelsLike: -1 | 0 | 0.5 | 1): number {
  switch (feelsLike) {
    case -1:  return -3;  // cold
    case 0:   return 8;   // cool (5–15°C range; guess low)
    case 0.5: return 17;  // warm (15–24°C range; guess low)
    case 1:   return 30;  // hot
  }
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
