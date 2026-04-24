// names.ts — a small pool of readable agent names so UI rosters don't have to
// show "Agent #5" everywhere. Names are picked deterministically by the
// agent-spawn RNG so the same seed + config produces the same community.

import type { Rng } from '@/utils';

const GIVEN_NAMES: readonly string[] = [
  'Aria', 'Bram', 'Cass', 'Dara', 'Eden', 'Fenn', 'Gale', 'Hale',
  'Indi', 'Juno', 'Kai', 'Lore', 'Mira', 'Niko', 'Orla', 'Perla',
  'Quill', 'Rune', 'Sage', 'Taryn', 'Una', 'Vale', 'Wren', 'Xan',
  'Yara', 'Zev', 'Anja', 'Bodhi', 'Cleo', 'Dax', 'Elin', 'Fable',
];

export function pickName(rng: Rng, taken: ReadonlySet<string>): string {
  // Try a few direct picks before falling back to a suffix — avoids long
  // loops when the pool is exhausted.
  for (let attempt = 0; attempt < 8; attempt++) {
    const name = GIVEN_NAMES[rng.nextInt(0, GIVEN_NAMES.length - 1)]!;
    if (!taken.has(name)) return name;
  }
  // Append a numeric suffix until unique.
  const base = GIVEN_NAMES[rng.nextInt(0, GIVEN_NAMES.length - 1)]!;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
