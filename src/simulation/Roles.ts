// Roles — emergent role specialisation for agents (v3D).
//
// Agents don't get assigned a role at spawn. Instead, the engine tracks each
// agent's recent action distribution (rolling ROLE_WINDOW_TICKS window). When
// the dominant action category clears the threshold, the agent earns a role
// label — Farmer, Builder, Explorer, Scholar, Weather Watcher, Communicator,
// or Generalist. Roles can change over time as habits shift; they're surfaced
// in the roster and inspector and aggregated into a per-community pie chart.
//
// Design choices:
// - The window is bounded so a brief role-shift settles back to Generalist
//   quickly when the agent returns to mixed activity.
// - Each Action.kind maps to one or more "role tags" — tags are aggregated,
//   then the highest-share tag (if it clears DOMINANCE_FLOOR) becomes the
//   role. Below the floor, the agent is a Generalist.
// - Engine emits `agent_role_assigned` only on transitions, so Chronicle
//   doesn't fire on every tick.

import type { Action } from '@/brains';

export type Role =
  | 'farmer'
  | 'builder'
  | 'explorer'
  | 'scholar'
  | 'weather_watcher'
  | 'communicator'
  | 'generalist';

export const ROLES: readonly Role[] = [
  'farmer',
  'builder',
  'explorer',
  'scholar',
  'weather_watcher',
  'communicator',
  'generalist',
];

export const ROLE_LABELS: Record<Role, string> = {
  farmer: 'Farmer',
  builder: 'Builder',
  explorer: 'Explorer',
  scholar: 'Scholar',
  weather_watcher: 'Weather Watcher',
  communicator: 'Communicator',
  generalist: 'Generalist',
};

/** Short evocative description used in the inspector under the role name. */
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  farmer: 'Tends the fields — plants, harvests, and forages.',
  builder: 'Raises shelters and hauls wood for the village.',
  explorer: 'Walks far from home, mapping the valley.',
  scholar: 'Pores over notes at the research bench.',
  weather_watcher: 'Reads the instruments daily, learning the sky.',
  communicator: 'Carries readings between neighbours.',
  generalist: 'Turns a hand to whatever the day asks.',
};

/** Brass colour swatch for the dashboard pie chart. */
export const ROLE_COLOURS: Record<Role, string> = {
  farmer: '#a4c558',
  builder: '#c89a55',
  explorer: '#7a9bb8',
  scholar: '#b87edb',
  weather_watcher: '#d4a256',
  communicator: '#e8c476',
  generalist: '#8a7d63',
};

/** Pixel-style glyph rendered next to the role label. */
export const ROLE_GLYPHS: Record<Role, string> = {
  farmer: '✦',
  builder: '◫',
  explorer: '↗',
  scholar: '✎',
  weather_watcher: '☼',
  communicator: '✉',
  generalist: '◇',
};

/** How many recent actions the role tracker keeps. ~16 in-game days. */
export const ROLE_WINDOW_TICKS = 200;
/** Minimum samples before a role can be assigned. Prevents day-1 spikes. */
export const ROLE_MIN_SAMPLES = 40;
/** Fraction of the window that must agree before a non-generalist is awarded. */
export const ROLE_DOMINANCE_FLOOR = 0.30;

/**
 * Action-kind → role tag(s). Some actions count toward multiple roles —
 * `gather` of food is farming, `gather` of wood is building. `move` always
 * counts as exploration weight (every brain moves a lot, but the threshold
 * floor stops it from auto-winning).
 */
type TagWeight = Partial<Record<Role, number>>;

function tagAction(action: Action): TagWeight {
  switch (action.kind) {
    case 'plant':
    case 'harvest':
      return { farmer: 1 };
    case 'gather':
      if (action.resource === 'food') return { farmer: 1 };
      if (action.resource === 'wood') return { builder: 1 };
      return {};
    case 'build':
      return { builder: 1 };
    case 'move':
      // Each move counts as a small exploration weight. The dominance
      // floor (30%) means a pure mover only earns Explorer if they're
      // really moving most of the time.
      return { explorer: 0.5 };
    case 'research':
      return { scholar: 1 };
    case 'read_instrument':
      return { weather_watcher: 1 };
    case 'share_observation':
      return { communicator: 1 };
    case 'seek_shelter':
      return { explorer: 0.2 }; // small movement intent
    default:
      return {};
  }
}

interface RoleHistogram {
  /** Total weight summed across all categories. */
  total: number;
  /** Weight by role (no generalist key — that's the fallback). */
  byRole: Partial<Record<Role, number>>;
}

/**
 * Bounded ring buffer of recent action tags. Used by Agent to track its own
 * role over time. `record(action)` is called from `applyAction`; the engine
 * polls `currentRole()` periodically to detect transitions.
 */
export class RoleTracker {
  private readonly window: TagWeight[] = [];
  private readonly capacity: number;

  constructor(capacity: number = ROLE_WINDOW_TICKS) {
    this.capacity = capacity;
  }

  record(action: Action): void {
    const tag = tagAction(action);
    if (Object.keys(tag).length === 0) {
      // Still push an empty tag so the window still ages — keeps the
      // denominator honest (an agent who only rests is a Generalist).
      this.window.push({});
    } else {
      this.window.push(tag);
    }
    if (this.window.length > this.capacity) this.window.shift();
  }

  histogram(): RoleHistogram {
    let total = 0;
    const byRole: Partial<Record<Role, number>> = {};
    for (const tag of this.window) {
      for (const [role, weight] of Object.entries(tag) as [Role, number][]) {
        byRole[role] = (byRole[role] ?? 0) + weight;
        total += weight;
      }
    }
    return { total, byRole };
  }

  /**
   * Sum of every weight in the window — used as the denominator when we
   * want shares to include "untagged life" as the generalist remainder.
   * Different from `histogram().total` because the latter only counts
   * categorised weights (which already happens to be the same in the
   * current ruleset, but stays a separate concept for clarity).
   */
  private windowMass(): number {
    return this.window.length;
  }

  /** How many tags have been recorded so far (capped at capacity). */
  get sampleCount(): number {
    return this.window.length;
  }

  /**
   * Compute the current role. Returns 'generalist' if the highest-share
   * tag (computed against the full window mass, including untagged life)
   * doesn't clear the dominance floor, or if there aren't enough samples
   * to make a confident call yet.
   */
  currentRole(): Role {
    if (this.window.length < ROLE_MIN_SAMPLES) return 'generalist';
    const mass = this.windowMass();
    if (mass === 0) return 'generalist';
    const { byRole } = this.histogram();
    let bestRole: Role = 'generalist';
    let bestShare = 0;
    for (const [role, weight] of Object.entries(byRole) as [Role, number][]) {
      const share = weight / mass;
      if (share > bestShare) {
        bestShare = share;
        bestRole = role;
      }
    }
    return bestShare >= ROLE_DOMINANCE_FLOOR ? bestRole : 'generalist';
  }

  /**
   * Distribution as fractions in [0, 1]. Each share is `roleWeight / windowSize`
   * so untagged actions (rest, eat, drink) contribute to the generalist
   * remainder rather than being silently dropped from the denominator.
   * Used by the dashboard pie.
   */
  shares(): Record<Role, number> {
    const out: Record<Role, number> = {
      farmer: 0,
      builder: 0,
      explorer: 0,
      scholar: 0,
      weather_watcher: 0,
      communicator: 0,
      generalist: 0,
    };
    if (this.window.length === 0) {
      out.generalist = 1;
      return out;
    }
    const mass = this.windowMass();
    const { byRole } = this.histogram();
    let assigned = 0;
    for (const [role, weight] of Object.entries(byRole) as [Role, number][]) {
      const share = weight / mass;
      out[role] = share;
      assigned += share;
    }
    out.generalist = Math.max(0, 1 - assigned);
    return out;
  }

  clear(): void {
    this.window.length = 0;
  }
}

/**
 * Aggregate the per-agent shares into a community-level role distribution.
 * Used by the Dashboard pie chart. Returns a vector summing to 1.0 (or 0.0
 * for an empty community).
 */
export function aggregateRoleShares(
  trackers: readonly RoleTracker[],
): Record<Role, number> {
  const out: Record<Role, number> = {
    farmer: 0,
    builder: 0,
    explorer: 0,
    scholar: 0,
    weather_watcher: 0,
    communicator: 0,
    generalist: 0,
  };
  if (trackers.length === 0) return out;
  for (const t of trackers) {
    const s = t.shares();
    for (const role of ROLES) out[role] += s[role];
  }
  for (const role of ROLES) out[role] /= trackers.length;
  return out;
}
