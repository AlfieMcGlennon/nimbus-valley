import { describe, it, expect } from 'vitest';

import {
  SEASONS,
  gameDayAtTick,
  seasonAtIndex,
  seasonAtTick,
  yearAtTick,
  yearFraction,
} from '@/simulation';

describe('Season calendar', () => {
  const ticksPerDay = 12;
  const daysPerSeason = 30;
  const ticksPerSeason = ticksPerDay * daysPerSeason;
  const ticksPerYear = ticksPerSeason * 4;

  it('seasonAtIndex wraps negatives and overflow', () => {
    expect(seasonAtIndex(0)).toBe('spring');
    expect(seasonAtIndex(1)).toBe('summer');
    expect(seasonAtIndex(-1)).toBe('winter');
    expect(seasonAtIndex(4)).toBe('spring');
    expect(seasonAtIndex(7)).toBe('winter');
  });

  it('seasonAtTick cycles through all four seasons in order', () => {
    const observed = new Set<string>();
    for (let s = 0; s < 4; s++) {
      observed.add(seasonAtTick(s * ticksPerSeason, ticksPerDay, daysPerSeason, 0));
    }
    expect(observed).toEqual(new Set(SEASONS));
  });

  it('seasonAtTick respects startSeasonIndex', () => {
    // startSeasonIndex = 2 (autumn) at tick 0 should read as autumn
    expect(seasonAtTick(0, ticksPerDay, daysPerSeason, 2)).toBe('autumn');
    // One full season later, the season should advance to winter
    expect(seasonAtTick(ticksPerSeason, ticksPerDay, daysPerSeason, 2)).toBe('winter');
  });

  it('yearAtTick ticks over after a full year', () => {
    expect(yearAtTick(0, ticksPerDay, daysPerSeason)).toBe(0);
    expect(yearAtTick(ticksPerYear - 1, ticksPerDay, daysPerSeason)).toBe(0);
    expect(yearAtTick(ticksPerYear, ticksPerDay, daysPerSeason)).toBe(1);
    expect(yearAtTick(ticksPerYear * 3 + 5, ticksPerDay, daysPerSeason)).toBe(3);
  });

  it('yearFraction stays within [0,1) and increases monotonically within a year', () => {
    let previous = -1;
    for (let t = 0; t < ticksPerYear; t += ticksPerSeason / 10) {
      const frac = yearFraction(t, ticksPerDay, daysPerSeason, 0);
      expect(frac).toBeGreaterThanOrEqual(0);
      expect(frac).toBeLessThan(1);
      expect(frac).toBeGreaterThan(previous);
      previous = frac;
    }
  });

  it('gameDayAtTick increments every ticksPerDay', () => {
    expect(gameDayAtTick(0, ticksPerDay)).toBe(0);
    expect(gameDayAtTick(ticksPerDay - 1, ticksPerDay)).toBe(0);
    expect(gameDayAtTick(ticksPerDay, ticksPerDay)).toBe(1);
    expect(gameDayAtTick(ticksPerDay * 7, ticksPerDay)).toBe(7);
  });
});
