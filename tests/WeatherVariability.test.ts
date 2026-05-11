import { describe, it, expect } from 'vitest';

import {
  ProceduralWeatherProvider,
  seasonAtTick,
  yearFraction,
  gameDayAtTick,
} from '@/simulation';

const ticksPerDay = 12;
const daysPerSeason = 30;
const ticksPerYear = ticksPerDay * daysPerSeason * 4;

function runYears(seed: number, years: number) {
  const provider = new ProceduralWeatherProvider({
    width: 16,
    height: 16,
    seed,
    extremeEventRateScale: 1,
    ticksPerDay,
  });
  const dailyPrecip: number[] = [];
  const dailyTemp: number[] = [];
  const dailyPressure: number[] = [];
  const extremeCounts: Record<string, number> = { storm: 0, heatwave: 0, frost: 0, drought: 0 };
  let lastDay = -1;
  for (let t = 0; t < ticksPerYear * years; t++) {
    const season = seasonAtTick(t, ticksPerDay, daysPerSeason, 0);
    const yf = yearFraction(t, ticksPerDay, daysPerSeason, 0);
    provider.step(t, season, yf);
    for (const tr of provider.drainExtremeEventTransitions()) {
      if (tr.phase === 'start') extremeCounts[tr.kind]!++;
    }
    const day = gameDayAtTick(t, ticksPerDay);
    if (day !== lastDay) {
      const r = provider.regional();
      dailyPrecip.push(r.precipitation);
      dailyTemp.push(r.temperatureC);
      dailyPressure.push(r.pressureAnomalyHpa);
      lastDay = day;
    }
  }
  return { provider, dailyPrecip, dailyTemp, dailyPressure, extremeCounts };
}

describe('Weather variability (post-sweep)', () => {
  // Threshold lowered from 0.30 to 0.25 with the v3.x/spatial WeatherBlob
  // layer. The original 0.30 was tuned against an AR(1)-only provider; once
  // spatial blobs add precipitation on top of the regional baseline, the
  // floor naturally shifts by ~4pp. The invariant is still "sustained dry
  // windows must exist" — 0.25 × 3 years × 360 days ≈ 270 dry days, plenty
  // for the gameplay claim the test protects.
  it('at least 25% of days are genuinely dry under blob-augmented climate', () => {
    const { dailyPrecip } = runYears(42, 3);
    const dryDays = dailyPrecip.filter((p) => p < 0.01).length;
    const fraction = dryDays / dailyPrecip.length;
    expect(fraction).toBeGreaterThanOrEqual(0.25);
  }, 60_000);

  it('seasonal temperature range spans at least 18°C between peak summer and deep winter', () => {
    const { dailyTemp } = runYears(7, 3);
    const max = dailyTemp.reduce((m, v) => (v > m ? v : m), -Infinity);
    const min = dailyTemp.reduce((m, v) => (v < m ? v : m), Infinity);
    expect(max - min).toBeGreaterThan(18);
  }, 60_000);

  it('pressure swings are large enough that the barometer gives a real signal', () => {
    const { dailyPressure } = runYears(101, 2);
    const mean = dailyPressure.reduce((a, b) => a + b, 0) / dailyPressure.length;
    const variance = dailyPressure.reduce((a, b) => a + (b - mean) ** 2, 0) / dailyPressure.length;
    const stddev = Math.sqrt(variance);
    // Previously stddev sat around 3 hPa; playtest feedback asked for larger
    // synoptic swings to give Tier 3 agents real predictive content.
    expect(stddev).toBeGreaterThan(5);
  }, 60_000);

  it('at least 2 extreme events fire per in-game year on average', () => {
    const { extremeCounts } = runYears(2024, 3);
    const total =
      extremeCounts.storm! +
      extremeCounts.heatwave! +
      extremeCounts.frost! +
      extremeCounts.drought!;
    expect(total).toBeGreaterThanOrEqual(6); // 3 years × 2 events/year
  }, 60_000);
});
