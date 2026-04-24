// encoding.ts — shared Observation → Float32Array encoder for learning brains.
//
// Every PPO / NN / Evolutionary brain uses this so observation length is
// consistent. QLearning uses a separate discretiser but starts from the same
// numeric values. The encoder's length (OBS_DIM) is stable for 1C; 1D
// expands it as tech tiers unlock new senses.
//
// Layout (1C — 22 floats):
//   [0..4]    five needs (food, water, warmth, energy, health)              5
//   [5..9]    five traits (resilience, curiosity, cooperation, stamina, LR) 5
//   [10..14]  carrying (food, wood, stone, water) + inShelter flag          5
//   [15..19]  local weather (temp normalised, precip, wind, humidity, cloud)5
//   [20]      season one-hot summed (spring=0.25, summer=0.5, autumn=0.75, winter=1)  1
//   [21]      day-of-year fraction                                          1
//
// Values are roughly in [0, 1] or [-1, 1] so the MLP's tanh / relu
// activations stay in a useful range without manual scaling.

import type { Observation } from './BrainInterface';

export const OBS_DIM = 22;

const SEASON_ENCODE: Record<string, number> = {
  spring: 0.25,
  summer: 0.5,
  autumn: 0.75,
  winter: 1,
};

/** Normalise temperature from a plausible [-15, 35]°C range to [0, 1]. */
function normTemp(tempC: number): number {
  return Math.max(0, Math.min(1, (tempC + 15) / 50));
}

/** Normalise wind speed from [0, 20] m/s to [0, 1]. */
function normWind(ms: number): number {
  return Math.max(0, Math.min(1, ms / 20));
}

export function encodeObservation(obs: Observation, out?: Float32Array): Float32Array {
  const a = out ?? new Float32Array(OBS_DIM);
  if (a.length !== OBS_DIM) throw new Error(`encodeObservation: expected ${OBS_DIM} floats`);

  a[0] = obs.self.needs.food;
  a[1] = obs.self.needs.water;
  a[2] = obs.self.needs.warmth;
  a[3] = obs.self.needs.energy;
  a[4] = obs.self.needs.health;

  a[5] = obs.self.traits.resilience;
  a[6] = obs.self.traits.curiosity;
  a[7] = obs.self.traits.cooperation;
  a[8] = obs.self.traits.stamina;
  a[9] = obs.self.traits.learningRate;

  a[10] = Math.min(1, obs.self.carrying.food / 5);
  a[11] = Math.min(1, obs.self.carrying.wood / 5);
  a[12] = Math.min(1, obs.self.carrying.stone / 5);
  a[13] = Math.min(1, obs.self.carrying.water / 5);
  a[14] = obs.inShelter ? 1 : 0;

  a[15] = normTemp(obs.localWeather.temperatureC);
  a[16] = obs.localWeather.precipitation;
  a[17] = normWind(obs.localWeather.windSpeed);
  a[18] = obs.localWeather.humidity;
  a[19] = obs.localWeather.cloudCover;

  a[20] = SEASON_ENCODE[obs.season] ?? 0;
  // Day-of-year hint: compact year fraction derived from tick. Stable
  // without needing access to TimeConfig — we use tick mod 100_000 / 100_000
  // as a cyclic signal that brains can pick up.
  a[21] = (obs.tick % 1000) / 1000;
  return a;
}
