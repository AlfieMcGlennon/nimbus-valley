import { describe, it, expect } from 'vitest';

import {
  ProceduralWeatherProvider,
  gameDayAtTick,
  seasonAtTick,
  yearFraction,
} from '@/simulation';

const ticksPerDay = 12;
const daysPerSeason = 30;

function runYear(
  seed: number,
  opts: Partial<{ extremeEventRateScale: number; years: number }> = {},
): {
  provider: ProceduralWeatherProvider;
  seasonalMeanTemp: Record<string, number[]>;
  extremeCounts: Record<string, number>;
  regionalDailyTemps: number[];
} {
  const { extremeEventRateScale = 1, years = 1 } = opts;
  const provider = new ProceduralWeatherProvider({
    width: 32,
    height: 32,
    seed,
    extremeEventRateScale,
    ticksPerDay,
  });
  const seasonalSums: Record<string, { sum: number; count: number }> = {
    spring: { sum: 0, count: 0 },
    summer: { sum: 0, count: 0 },
    autumn: { sum: 0, count: 0 },
    winter: { sum: 0, count: 0 },
  };
  const extremeCounts: Record<string, number> = { storm: 0, heatwave: 0, frost: 0, drought: 0 };
  const regionalDailyTemps: number[] = [];

  const totalTicks = ticksPerDay * daysPerSeason * 4 * years;
  let lastDay = -1;
  for (let t = 0; t < totalTicks; t++) {
    const season = seasonAtTick(t, ticksPerDay, daysPerSeason, 0);
    const yf = yearFraction(t, ticksPerDay, daysPerSeason, 0);
    provider.step(t, season, yf);
    for (const transition of provider.drainExtremeEventTransitions()) {
      if (transition.phase === 'start') extremeCounts[transition.kind]!++;
    }
    const day = gameDayAtTick(t, ticksPerDay);
    if (day !== lastDay) {
      const r = provider.regional();
      seasonalSums[season]!.sum += r.temperatureC;
      seasonalSums[season]!.count += 1;
      regionalDailyTemps.push(r.temperatureC);
      lastDay = day;
    }
  }

  const seasonalMeanTemp: Record<string, number[]> = {
    spring: [seasonalSums.spring!.sum / seasonalSums.spring!.count],
    summer: [seasonalSums.summer!.sum / seasonalSums.summer!.count],
    autumn: [seasonalSums.autumn!.sum / seasonalSums.autumn!.count],
    winter: [seasonalSums.winter!.sum / seasonalSums.winter!.count],
  };

  return { provider, seasonalMeanTemp, extremeCounts, regionalDailyTemps };
}

describe('ProceduralWeatherProvider', () => {
  it('produces warmer summers than winters', () => {
    const { seasonalMeanTemp } = runYear(42, { years: 3 });
    const summerMean = seasonalMeanTemp.summer![0]!;
    const winterMean = seasonalMeanTemp.winter![0]!;
    expect(summerMean - winterMean).toBeGreaterThan(8);
  });

  it('weather exhibits day-to-day autocorrelation (AR(1) signature)', () => {
    const { regionalDailyTemps } = runYear(7, { years: 2 });
    // lag-1 Pearson correlation should be clearly positive.
    const n = regionalDailyTemps.length - 1;
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < n; i++) {
      sumX += regionalDailyTemps[i]!;
      sumY += regionalDailyTemps[i + 1]!;
    }
    const meanX = sumX / n;
    const meanY = sumY / n;
    let num = 0;
    let denX = 0;
    let denY = 0;
    for (let i = 0; i < n; i++) {
      const dx = regionalDailyTemps[i]! - meanX;
      const dy = regionalDailyTemps[i + 1]! - meanY;
      num += dx * dy;
      denX += dx * dx;
      denY += dy * dy;
    }
    const lag1 = num / Math.sqrt(denX * denY);
    expect(lag1).toBeGreaterThan(0.5);
  });

  it('is deterministic for a given seed', () => {
    const a = runYear(123, { years: 1 });
    const b = runYear(123, { years: 1 });
    expect(a.regionalDailyTemps).toEqual(b.regionalDailyTemps);
  });

  it('weather state changes between consecutive ticks (not static)', () => {
    const provider = new ProceduralWeatherProvider({
      width: 16,
      height: 16,
      seed: 1,
      extremeEventRateScale: 1,
      ticksPerDay,
    });
    provider.step(0, 'summer', 0.25);
    const t0 = provider.tileAt(8, 8).temperatureC;
    provider.step(1, 'summer', 0.25 + 1 / (ticksPerDay * daysPerSeason * 4));
    const t1 = provider.tileAt(8, 8).temperatureC;
    expect(t0).not.toBe(t1);
  });

  it('produces at least one extreme event per multi-year run', () => {
    const { extremeCounts } = runYear(2024, { years: 3 });
    const total =
      extremeCounts.storm! +
      extremeCounts.heatwave! +
      extremeCounts.frost! +
      extremeCounts.drought!;
    expect(total).toBeGreaterThan(0);
  });

  it('extremeEventRateScale = 0 disables all extreme events', () => {
    const { extremeCounts } = runYear(2024, { years: 2, extremeEventRateScale: 0 });
    expect(extremeCounts.storm).toBe(0);
    expect(extremeCounts.heatwave).toBe(0);
    expect(extremeCounts.frost).toBe(0);
    expect(extremeCounts.drought).toBe(0);
  });

  it('exposes per-tile views that match tileAt()', () => {
    const provider = new ProceduralWeatherProvider({
      width: 8,
      height: 8,
      seed: 55,
      extremeEventRateScale: 1,
      ticksPerDay,
    });
    provider.step(0, 'spring', 0);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const tile = provider.tileAt(x, y);
        expect(provider.temperatureView.get(x, y)).toBeCloseTo(tile.temperatureC, 6);
        expect(provider.precipitationView.get(x, y)).toBeCloseTo(tile.precipitation, 6);
      }
    }
  });
});
