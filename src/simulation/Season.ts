// Season — shared type plus calendar helpers.
//
// The game year has four seasons in a fixed order. Everything that reasons about
// climate (weather generator, crop growth later, agent brains later) reads the
// current season from here so that season arithmetic lives in one place.

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'] as const;

export type SeasonIndex = 0 | 1 | 2 | 3;

export function seasonAtIndex(index: number): Season {
  // Wrap so that -1 === 'winter', 4 === 'spring', etc.
  const wrapped = ((index % 4) + 4) % 4;
  // Non-null: wrapped is always 0..3.
  return SEASONS[wrapped]!;
}

export function indexOfSeason(season: Season): SeasonIndex {
  return SEASONS.indexOf(season) as SeasonIndex;
}

/**
 * Continuous position within the year as a fraction of [0, 1), where 0 is the
 * start of spring. Useful for smooth climatological signals (sinusoids) that
 * should not snap at season boundaries.
 */
export function yearFraction(
  tick: number,
  ticksPerDay: number,
  daysPerSeason: number,
  startSeasonIndex: SeasonIndex,
): number {
  const ticksPerSeason = ticksPerDay * daysPerSeason;
  const ticksPerYear = ticksPerSeason * 4;
  if (ticksPerYear <= 0) return 0;
  const offset = startSeasonIndex * ticksPerSeason;
  const t = (((tick + offset) % ticksPerYear) + ticksPerYear) % ticksPerYear;
  return t / ticksPerYear;
}

/** Integer count of full in-game years elapsed since tick 0. */
export function yearAtTick(
  tick: number,
  ticksPerDay: number,
  daysPerSeason: number,
): number {
  const ticksPerYear = ticksPerDay * daysPerSeason * 4;
  if (ticksPerYear <= 0) return 0;
  return Math.floor(tick / ticksPerYear);
}

export function seasonAtTick(
  tick: number,
  ticksPerDay: number,
  daysPerSeason: number,
  startSeasonIndex: SeasonIndex,
): Season {
  const ticksPerSeason = ticksPerDay * daysPerSeason;
  if (ticksPerSeason <= 0) return SEASONS[startSeasonIndex]!;
  const seasonsElapsed = Math.floor(tick / ticksPerSeason);
  return seasonAtIndex(startSeasonIndex + seasonsElapsed);
}

export function gameDayAtTick(tick: number, ticksPerDay: number): number {
  if (ticksPerDay <= 0) return 0;
  return Math.floor(tick / ticksPerDay);
}
