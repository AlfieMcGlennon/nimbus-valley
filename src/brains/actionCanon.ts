// actionCanon.ts — canonical action list for learning brains.
//
// PPO, Q-learning, and Evolutionary brains need a fixed-size action space
// so their policy outputs / Q-tables have a stable shape. The canonical list
// enumerates every action the brain can choose. At decision time the brain
// picks a canonical action by index, then the engine confirms it against the
// `available` set passed into decideAction — canonical actions not in the
// available list fall back to rest.
//
// Moves are represented as the 8 direction indices. Gather picks food (the
// brain cannot distinguish wood/stone/water gathers yet — if needed it picks
// water via `drink` from inventory, or a `move` toward water).
//
// Keep this list stable for the lifetime of a save file — changes invalidate
// Q-tables and PPO policy dimensions.

import type { Action } from './BrainInterface';

export const CANONICAL_ACTIONS: readonly Action[] = [
  { kind: 'rest' },
  { kind: 'eat' },
  { kind: 'drink' },
  { kind: 'seek_shelter' },
  { kind: 'plant' },
  { kind: 'harvest' },
  { kind: 'gather', resource: 'food' },
  { kind: 'gather', resource: 'water' },
  { kind: 'gather', resource: 'wood' },
  { kind: 'move', dx: 1, dy: 0 },
  { kind: 'move', dx: -1, dy: 0 },
  { kind: 'move', dx: 0, dy: 1 },
  { kind: 'move', dx: 0, dy: -1 },
  { kind: 'move', dx: 1, dy: 1 },
  { kind: 'move', dx: -1, dy: -1 },
  { kind: 'move', dx: 1, dy: -1 },
  { kind: 'move', dx: -1, dy: 1 },
];

export const ACTION_DIM = CANONICAL_ACTIONS.length;

/** True if the canonical action at `idx` is present in the provided available list. */
export function isCanonicalAvailable(idx: number, available: readonly Action[]): boolean {
  const a = CANONICAL_ACTIONS[idx];
  if (!a) return false;
  return matches(a, available);
}

/** Return the highest-priority action in `available` when the chosen one is blocked. */
export function fallbackAction(available: readonly Action[]): Action {
  // Ordered by "safe first" preference.
  const preferred: readonly Action['kind'][] = [
    'rest',
    'eat',
    'drink',
    'gather',
    'move',
  ];
  for (const kind of preferred) {
    for (const a of available) if (a.kind === kind) return a;
  }
  return available[0] ?? { kind: 'rest' };
}

function matches(target: Action, available: readonly Action[]): boolean {
  for (const a of available) {
    if (a.kind !== target.kind) continue;
    if (a.kind === 'move' && target.kind === 'move') {
      if (a.dx === target.dx && a.dy === target.dy) return true;
    } else if (a.kind === 'gather' && target.kind === 'gather') {
      if (a.resource === target.resource) return true;
    } else if (a.kind === 'build' && target.kind === 'build') {
      if (a.building === target.building) return true;
    } else if (a.kind === 'use_tool' && target.kind === 'use_tool') {
      if (a.tool === target.tool) return true;
    } else {
      return true;
    }
  }
  return false;
}

/** Pick the best available canonical action given per-index scores. */
export function pickBestAvailable(
  scores: ArrayLike<number>,
  available: readonly Action[],
): Action {
  let bestIdx = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < CANONICAL_ACTIONS.length; i++) {
    if (!isCanonicalAvailable(i, available)) continue;
    const s = scores[i] ?? -Infinity;
    if (s > bestScore) {
      bestScore = s;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return fallbackAction(available);
  return CANONICAL_ACTIONS[bestIdx]!;
}

/** Return the canonical index matching an action, or -1 if none. */
export function indexOfAction(action: Action): number {
  for (let i = 0; i < CANONICAL_ACTIONS.length; i++) {
    const c = CANONICAL_ACTIONS[i]!;
    if (c.kind !== action.kind) continue;
    if (c.kind === 'move' && action.kind === 'move') {
      if (c.dx === action.dx && c.dy === action.dy) return i;
    } else if (c.kind === 'gather' && action.kind === 'gather') {
      if (c.resource === action.resource) return i;
    } else if (c.kind === 'build' && action.kind === 'build') {
      if (c.building === action.building) return i;
    } else if (c.kind === 'use_tool' && action.kind === 'use_tool') {
      if (c.tool === action.tool) return i;
    } else {
      return i;
    }
  }
  return -1;
}
