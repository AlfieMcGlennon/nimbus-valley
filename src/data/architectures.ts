// architectures.ts — visual + textual identity for the 5 brain architectures.
//
// Rework v2 — single source of truth for every UI surface that shows
// architecture identity: HiveMindView cards, AnalyticsPanel charts, BrainRadar,
// AgentInspector, configurator UI. Replaces the locally-duplicated colour maps
// in those files.
//
// Per the v2 design decision the architectures keep their TECHNICAL names
// (Rule-based / Q-learning / Neural net / PPO / Evolutionary) — no
// "Traditionalist / Empiricist" rebrand. The sigil + palette IS the
// visual identity that makes the comparison readable.

import type { BrainType } from '@/config';

export interface ArchitecturePalette {
  /** Headline colour — village card backgrounds, brand strip, chart line. */
  primary: string;
  /** Deeper accent — borders, hover states, sigil ink. */
  accent: string;
  /** Subtle background tint — village card fill at low alpha. */
  tintBg: string;
  /** One-character glyph used in compact UI (roster pip, card title). */
  sigil: string;
  /** Short human label used as primary identifier in the UI. */
  shortName: string;
  /** One-line tag that captures the architecture's "spirit" without being twee. */
  tagline: string;
}

export const ARCHITECTURE_PALETTE: Readonly<Record<BrainType, ArchitecturePalette>> = {
  rule_based: {
    primary: '#d4a256',
    accent: '#8a6738',
    tintBg: 'rgba(212, 162, 86, 0.12)',
    sigil: '⛨',
    shortName: 'Rule-based',
    tagline: 'A fixed seasonal prior. Inherited and unchanging.',
  },
  q_learning: {
    primary: '#7db4cd',
    accent: '#456f86',
    tintBg: 'rgba(125, 180, 205, 0.12)',
    sigil: '⊟',
    shortName: 'Q-learning',
    tagline: 'Tabular state→action values. Off-policy updates.',
  },
  neural_net: {
    primary: '#8aa77a',
    accent: '#4d6442',
    tintBg: 'rgba(138, 167, 122, 0.12)',
    sigil: '◌',
    shortName: 'Neural net',
    tagline: 'Supervised MLP forecaster. Learns from observations.',
  },
  ppo: {
    primary: '#e68a4a',
    accent: '#8a4e22',
    tintBg: 'rgba(230, 138, 74, 0.12)',
    sigil: '↻',
    shortName: 'PPO',
    tagline: 'Actor-critic with clipped policy gradient.',
  },
  evolutionary: {
    primary: '#9d7bff',
    accent: '#5e478e',
    tintBg: 'rgba(157, 123, 255, 0.12)',
    sigil: '↟',
    shortName: 'Evolutionary',
    tagline: 'Linear-policy genome. Selection across generations.',
  },
};

export const ARCHITECTURE_IDS: readonly BrainType[] = [
  'rule_based',
  'q_learning',
  'neural_net',
  'ppo',
  'evolutionary',
];

/** Lookup with a safe fallback for unknown brain types. */
export function architecturePalette(type: BrainType): ArchitecturePalette {
  return ARCHITECTURE_PALETTE[type] ?? ARCHITECTURE_PALETTE.rule_based;
}

/**
 * Render a small SVG sigil for a brain type. Uses the palette's sigil glyph
 * inside a circle in the accent colour. Returns an SVG string ready to
 * inline into an HTMLElement.innerHTML.
 */
export function architectureSigilSVG(type: BrainType, sizePx = 24): string {
  const p = architecturePalette(type);
  const half = sizePx / 2;
  const r = half - 1;
  return [
    `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}" aria-label="${p.shortName}">`,
    `<circle cx="${half}" cy="${half}" r="${r}" fill="${p.tintBg}" stroke="${p.accent}" stroke-width="1.2"/>`,
    `<text x="${half}" y="${half + sizePx * 0.32}" text-anchor="middle" font-size="${sizePx * 0.66}" fill="${p.accent}" font-family="serif">${p.sigil}</text>`,
    `</svg>`,
  ].join('');
}
