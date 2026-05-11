// Chronicle — the Valley's running log of narrative moments.
//
// Subscribes to the engine's EventBus and converts a curated subset of
// events into short, Cormorant-italic narrative lines. Surfaces them two
// ways: as a transient toast over the map (so big moments land) and in a
// scrollable "Chronicle" list in the dashboard rail (so the full history is
// readable).
//
// Global throttle: at most one new entry every 20 ticks — prevents the
// log from spamming during a run of frequent events. Each kind has its own
// 60-tick cooldown, so e.g. "a crop is harvested" can't dominate the feed.
//
// Text variants: each kind has several variants; the one picked is chosen
// deterministically from the tick so repeated events read fresh.

import type { SimulationEngine } from '@/simulation';
import { NODE_META, TIER_META, type TechNode } from '@/simulation';

export type ChronicleSeverity = 'info' | 'celebration' | 'warning' | 'dirge';

/** Coarse categories used by the filterable log UI. */
export type ChronicleCategory =
  | 'weather'
  | 'survival'
  | 'research'
  | 'social'
  | 'daily';

export interface ChronicleEntry {
  id: number;
  tick: number;
  day: number;
  text: string;
  severity: ChronicleSeverity;
  kind: string;
  category: ChronicleCategory;
}

type Listener = (entries: readonly ChronicleEntry[], latest: ChronicleEntry) => void;

// v3.x/balance/8 — relaxed from 20/60 to 5/30 so the chronicle reads as a
// living journal rather than a sparse summary. Target density 2-3 entries
// per in-game season (~30 days = 360 ticks).
const THROTTLE_TICKS = 5;
const PER_KIND_COOLDOWN = 30;
const MAX_ENTRIES = 300;

export class ChronicleStore {
  private entries: ChronicleEntry[] = [];
  private nextId = 1;
  private lastTick = -THROTTLE_TICKS;
  private lastKindTick: Map<string, number> = new Map();
  private listeners: Set<Listener> = new Set();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  all(): readonly ChronicleEntry[] {
    return this.entries;
  }

  record(
    kind: string,
    text: string,
    severity: ChronicleSeverity,
    tick: number,
    day: number,
    category: ChronicleCategory = 'daily',
  ): ChronicleEntry | null {
    if (tick - this.lastTick < THROTTLE_TICKS) return null;
    const last = this.lastKindTick.get(kind) ?? -PER_KIND_COOLDOWN;
    if (tick - last < PER_KIND_COOLDOWN) return null;
    const entry: ChronicleEntry = {
      id: this.nextId++,
      tick,
      day,
      text,
      severity,
      kind,
      category,
    };
    this.entries.push(entry);
    while (this.entries.length > MAX_ENTRIES) this.entries.shift();
    this.lastTick = tick;
    this.lastKindTick.set(kind, tick);
    for (const l of [...this.listeners]) l(this.entries, entry);
    return entry;
  }
}

/** Pick one of N variants deterministically from a tick so repeats read fresh. */
function variant(tick: number, kind: string, variants: readonly string[]): string {
  if (variants.length === 0) return '';
  // Simple hash of tick + kind
  let h = tick | 0;
  for (let i = 0; i < kind.length; i++) h = (h * 31 + kind.charCodeAt(i)) | 0;
  const idx = Math.abs(h) % variants.length;
  return variants[idx]!;
}

/**
 * Brain-typed dialogue lines for a sighting share. Each brain has a
 * distinct register so the player gradually recognises *who* is speaking.
 * Returns 3–4 variants so the deterministic variant picker has range.
 */
function brainSharingLines(
  brainType: string,
  from: string,
  to: string,
  phrase: string,
): readonly string[] {
  switch (brainType) {
    case 'q_learning':
      return [
        `${from} has seen this pattern before — tells ${to} of ${phrase}.`,
        `${from} recognises the signs and warns ${to}: "${phrase}."`,
        `${from} catches ${to} by the well: "I've watched this happen before — ${phrase}."`,
      ];
    case 'neural_net':
      return [
        `${from}, certain of the reading, warns ${to} of ${phrase}.`,
        `${from} translates the figures for ${to}: ${phrase}.`,
        `${from} consults the instruments and tells ${to}: "${phrase}."`,
      ];
    case 'evolutionary':
      return [
        `${from} feels what their parents felt — passes word of ${phrase} to ${to}.`,
        `${from} acts on something older than thought, telling ${to} of ${phrase}.`,
        `${from} obeys the instinct of generations and warns ${to}: "${phrase}."`,
      ];
    case 'ppo':
      return [
        `${from} weighs the warning and tells ${to} — ${phrase}.`,
        `${from} judges the risk and turns to ${to}: "${phrase}."`,
        `${from} balances what they know against what they fear, then warns ${to} of ${phrase}.`,
      ];
    case 'rule_based':
    default:
      return [
        `${from} hurries to ${to}: "${phrase}."`,
        `${from} warns ${to} of ${phrase}.`,
        `${from} tells ${to} what they have seen — ${phrase}.`,
        `${from} catches ${to} by the well: "${phrase}."`,
      ];
  }
}

/**
 * Compose a human-readable sighting phrase for chronicle dialogue.
 * Mirrors `sightingPhrase` in simulation/Visibility.ts but lives in the
 * UI layer because the wording is presentation, not simulation.
 */
function sightingPhraseFor(s: {
  type: string;
  bearing: string;
  approaching: boolean;
}): string {
  const TYPE_WORDS: Record<string, string> = {
    storm: 'a storm',
    rain_band: 'heavy rain',
    warm_front: 'a warm front',
    cold_front: 'a cold front',
    heatwave: 'a heatwave',
    drought_dome: 'a dry high',
    fog: 'thick fog',
    cold_pool: 'a pool of cold air',
  };
  const COMPASS: Record<string, string> = {
    N: 'the north', NE: 'the northeast', E: 'the east', SE: 'the southeast',
    S: 'the south', SW: 'the southwest', W: 'the west', NW: 'the northwest',
  };
  const typeWord = TYPE_WORDS[s.type] ?? s.type;
  const dir = COMPASS[s.bearing] ?? s.bearing;
  return s.approaching ? `${typeWord} approaching from ${dir}` : `${typeWord} sitting to ${dir}`;
}

/**
 * Wire the store to an engine. Returns an unsubscribe function that detaches
 * every event handler.
 */
export function attachChronicleDetectors(
  store: ChronicleStore,
  engine: SimulationEngine,
): () => void {
  const day = (tick: number): number =>
    Math.floor(tick / Math.max(1, engine.config.time.ticksPerDay));

  const unsubs: Array<() => void> = [];

  // ---- First-of-its-kind flags ----
  let firstCrop = false;
  let firstComm = false;
  let firstBarometerLine = false;

  // ---- Exploration tracking ----
  // We log a new record when an agent reaches a new furthest Manhattan
  // distance from its community centre.
  const explorationBest: Map<string, { distance: number; agentId: number }> = new Map();

  // ---- Winter harshness tracking (for "coldest winter" chronicle) ----
  let currentWinterMinTemp: number | null = null;
  let currentWinterPopStart: number | null = null;
  let coldestWinterSoFar = Infinity;

  // ---- Per-agent prediction-skill thresholds (weather discovery) ----
  // Each agent fires at most once per threshold crossed so the log keeps
  // fresh moments instead of chirping every tick.
  const discoveryFired: Map<number, Set<string>> = new Map();

  unsubs.push(engine.events.on('crop_planted', (ev) => {
    if (!firstCrop) {
      firstCrop = true;
      store.record(
        'first_crop',
        'The first seed takes to the soil — a year unfolds.',
        'celebration',
        ev.tick,
        day(ev.tick),
        'survival',
      );
    }
  }));

  unsubs.push(engine.events.on('crop_harvested', (ev) => {
    const lines = [
      'A harvest comes in — hands full, stores heavier.',
      'Mature crops are cut and carried home.',
      'The fields give up their yield to the valley.',
      'A basket of grain is brought in from the plot.',
    ];
    store.record(
      'harvest',
      variant(ev.tick, 'harvest', lines),
      'info',
      ev.tick,
      day(ev.tick),
      'survival',
    );
  }));

  unsubs.push(engine.events.on('crop_lost', (ev) => {
    const lines: Record<string, string[]> = {
      frost: [
        'A bitter frost grips the valley — crops wither in the fields.',
        'Frost claims a field of crops overnight.',
        'The morning reveals a field blackened by cold.',
      ],
      drought: [
        'Crops wither under a long dry spell.',
        'The fields dry and yellow beneath the heat.',
        'A drought-struck plot fails before harvest.',
      ],
      storm: [
        'The storm flattens a mature crop.',
        'Wind and rain batter a field to the ground.',
        'A sudden squall lays a plot flat.',
      ],
      out_of_season: [
        'A crop fails out of its proper season.',
        'A late planting yields nothing but wilt.',
      ],
    };
    const pool = lines[ev.reason] ?? ['Crops falter.'];
    store.record(
      `crop_lost_${ev.reason}`,
      variant(ev.tick, `crop_lost_${ev.reason}`, pool),
      'warning',
      ev.tick,
      day(ev.tick),
      'weather',
    );
  }));

  // Tech unlocks — evocative, instrument-named flavour per tier.
  unsubs.push(engine.events.on('tech_unlocked', (ev) => {
    // Prefer the node-specific meta (sweep4/4) so the two Tier-5 branches
    // — communication and circulation — produce DIFFERENT chronicle lines
    // and unique kind keys. Fall back to the legacy tier-keyed meta only
    // for events that didn't carry a node.
    const nodeMeta = ev.node ? NODE_META[ev.node as TechNode] : undefined;
    const meta = nodeMeta ?? TIER_META[ev.tier as 0 | 1 | 2 | 3 | 4 | 5 | 6];
    const kind = ev.node ? `tech_${ev.node}` : `tech_${ev.tier}`;
    store.record(
      kind,
      meta ? meta.chronicle : `Tier ${ev.tier} research complete.`,
      'celebration',
      ev.tick,
      day(ev.tick),
      'research',
    );
  }));

  // Instruments placed in the world — shorter line per individual build.
  unsubs.push(engine.events.on('instrument_placed', (ev) => {
    const lines: Record<string, string> = {
      thermometer: 'A thermometer post is raised at the village edge.',
      rain_gauge: 'A rain gauge is set on level ground — drops counted henceforth.',
      anemometer: 'The anemometer\'s cups begin to spin; the valley listens to the wind.',
      wind_vane: 'A wind vane turns on its post — direction, at last, is known.',
      barometer: 'A barometer is hung at the research station — pressure can be read.',
      hygrometer: 'A hygrometer joins the instruments — humidity becomes a number.',
      stevenson_screen: 'A Stevenson screen is erected; readings now come from sheltered air.',
      signal_tower: 'A signal tower rises — villages glimpse each other through weather.',
      observatory: 'An observatory opens its dome — the upper air enters the valley\'s study.',
      radar: 'A radar dish turns on the hill — storms can be seen before they arrive.',
    };
    store.record(
      `instrument_${ev.kind}`,
      lines[ev.kind] ?? `A ${ev.kind.replace(/_/g, ' ')} is placed.`,
      'celebration',
      ev.tick,
      day(ev.tick),
      'research',
    );
  }));

  unsubs.push(engine.events.on('observation_shared', (ev) => {
    const fromName = engine.agents.get(ev.fromAgentId)?.name ?? 'A villager';
    if (!firstComm) {
      firstComm = true;
      store.record(
        'first_share',
        `${fromName} offers the day's observation — knowledge begins to spread.`,
        'celebration',
        ev.tick,
        day(ev.tick),
        'social',
      );
      return;
    }
    // Pick a random peer from the community for flavour — deterministic from tick.
    const community = engine.communities.get(ev.communityId);
    let toName = 'a neighbour';
    if (community) {
      const others = community.livingAgents().filter((a) => a.id !== ev.fromAgentId);
      if (others.length > 0) {
        const peer = others[Math.abs(ev.tick) % others.length]!;
        toName = peer.name;
      }
    }

    // v3.x/spatial — when the share carries a spatial sighting the
    // chronicle reads as proper dialogue, voiced by brain type. Each
    // brain has a distinct register so the player gradually recognises
    // who is talking:
    //   rule_based  — plain, direct, hurried
    //   q_learning  — pattern-aware, "I have seen this before"
    //   neural_net  — confidence-laden, "the reading is clear"
    //   evolutionary — lineage-aware, "instinct says"
    //   ppo         — weighed, "I judge it"
    // This is the moment the communication tier earns its keep, and the
    // moment the player starts caring about which brain a particular
    // villager is running.
    if (ev.sighting) {
      const phrase = sightingPhraseFor(ev.sighting);
      const fromAgent = engine.agents.get(ev.fromAgentId);
      const brainType = fromAgent?.brain.type ?? 'rule_based';
      const sightingLines = brainSharingLines(brainType, fromName, toName, phrase);
      store.record(
        `warn_${ev.fromAgentId}_${ev.sighting.type}`,
        variant(ev.tick, 'warn', sightingLines),
        'celebration',
        ev.tick,
        day(ev.tick),
        'social',
      );
      return;
    }

    const lines = [
      `${fromName} shares a reading with ${toName} — knowledge travels.`,
      `${fromName} passes a sky-note to ${toName} in the square.`,
      `${fromName} offers figures to ${toName} — the valley's ledger grows.`,
      `${fromName} and ${toName} compare observations of the day.`,
    ];
    store.record(
      `share_${ev.fromAgentId}`,
      variant(ev.tick, 'share', lines),
      'info',
      ev.tick,
      day(ev.tick),
      'social',
    );
  }));

  // Building construction (agent-built, not engine-seeded).
  unsubs.push(engine.events.on('building_placed', (ev) => {
    if (ev.tick === 0) return; // engine-seeded starter buildings
    const labels: Record<string, string[]> = {
      house: [
        'The village raised a new house — shelter for two more.',
        'Fresh timbers become a home at the edge of the settlement.',
        'A roof goes up against the coming season.',
      ],
      farm: [
        'A fresh plot is fenced and turned for planting.',
        'Rows are drawn in the fertile soil — a new farm opens.',
      ],
      storage: [
        'A storehouse is raised against the coming season.',
        'A storage shed is completed at the village centre.',
      ],
      well: [
        'A well is sunk — water close at hand.',
        'Fresh water is drawn from a newly-dug well.',
      ],
      research: [
        'An observatory is founded. The sky is watched.',
        'A study rises in the village — the weather has a reader now.',
      ],
    };
    const pool = labels[ev.kind] ?? [`A ${ev.kind} is completed.`];
    store.record(
      `built_${ev.kind}`,
      variant(ev.tick, `built_${ev.kind}`, pool),
      'info',
      ev.tick,
      day(ev.tick),
      'daily',
    );
  }));

  // Critical need warnings — fire when an agent crosses into critical.
  unsubs.push(engine.events.on('agent_need_crossed', (ev) => {
    if (ev.direction !== 'critical') return;
    const name = engine.agents.get(ev.agentId)?.name ?? `Agent #${ev.agentId}`;
    const phrases: Record<string, string[]> = {
      food: [
        `${name} hungers without recourse.`,
        `${name}'s stores are gone — hunger sets in.`,
        `${name} is dangerously thin; food is scarce.`,
      ],
      water: [
        `${name}'s water stores are dangerously low.`,
        `${name} has gone too long without water.`,
        `${name} cannot find enough water.`,
      ],
      warmth: [
        `${name} is shivering without shelter.`,
        `${name} cannot keep warm out in the weather.`,
        `${name}'s fingers ache — the cold is deep.`,
      ],
      energy: [
        `${name} cannot stand for fatigue.`,
        `${name} is near to collapse from exhaustion.`,
      ],
      health: [
        `${name} is gravely ill.`,
        `${name} takes to their bed — health is failing.`,
      ],
    };
    const pool = phrases[ev.need] ?? [`${name} is in crisis.`];
    store.record(
      `crit_${ev.need}_${ev.agentId}`,
      variant(ev.tick, `crit_${ev.need}`, pool),
      'warning',
      ev.tick,
      day(ev.tick),
      'survival',
    );
  }));

  // Deaths — short biography using prediction skill if enough samples.
  unsubs.push(engine.events.on('agent_died', (ev) => {
    const agent = engine.agents.get(ev.agentId);
    const skill = agent ? engine.predictions.agentSkill(ev.agentId) : null;
    const name = agent?.name ?? `Agent #${ev.agentId}`;
    const daysLived = day(ev.tick);
    const causes: Record<string, string[]> = {
      starvation: [`${name} was lost to hunger on Day ${daysLived}.`],
      exposure: [`${name} was lost to the cold on Day ${daysLived}.`],
      dehydration: [`${name} was lost to thirst on Day ${daysLived}.`],
      health: [`${name} succumbed to illness on Day ${daysLived}.`],
    };
    const lineBase = (causes[ev.cause] ?? [`${name} was lost on Day ${daysLived}.`])[0]!;
    const tail = skill && skill.samples > 8
      ? ` Their forecasts carried a composite skill of ${Math.round(skill.composite * 100)}% over ${skill.samples} readings.`
      : '';
    store.record(
      `death_${ev.agentId}`,
      lineBase + tail + ' They will be remembered.',
      'dirge',
      ev.tick,
      day(ev.tick),
      'survival',
    );
  }));

  // Extreme weather arrivals.
  unsubs.push(engine.events.on('extreme_weather', (ev) => {
    if (ev.phase !== 'start') return;
    const lines: Record<string, string[]> = {
      storm: [
        'The sky darkens. A storm breaks over the valley.',
        'Rain and wind arrive together — the storm has come.',
        'Thunder rolls across the ridge; a storm is on the valley.',
      ],
      heatwave: [
        'An oppressive heat settles on the fields.',
        'A hot, dry spell grips the valley — shade grows precious.',
        'The sun climbs and does not yield — a heatwave.',
      ],
      frost: [
        'Frost claims the dawn — the ground hardens in a night.',
        'A bitter frost grips the valley — crops wither in the fields.',
        'The morning is white and cruel — frost has come.',
      ],
      drought: [
        'The rains do not return. The valley dries.',
        'A long dry spell sets in — streams thin, soils crack.',
      ],
    };
    const pool = lines[ev.kind] ?? [`${ev.kind} arrives.`];
    store.record(
      `weather_${ev.kind}`,
      variant(ev.tick, `weather_${ev.kind}`, pool),
      'warning',
      ev.tick,
      day(ev.tick),
      'weather',
    );
  }));

  // Season transitions — richer copy, with winter-survival milestone on spring.
  unsubs.push(engine.events.on('season_change', (ev) => {
    if (ev.to === 'winter') {
      currentWinterMinTemp = null;
      currentWinterPopStart = engine.livingAgents().length;
    }
    if (ev.from === 'winter' && ev.to === 'spring') {
      const survived = engine.livingAgents().length;
      const started = currentWinterPopStart ?? survived;
      const isColdest = currentWinterMinTemp !== null && currentWinterMinTemp < coldestWinterSoFar;
      if (isColdest && currentWinterMinTemp !== null) {
        coldestWinterSoFar = currentWinterMinTemp;
        store.record(
          'coldest_winter',
          `The village endured its coldest winter yet (${currentWinterMinTemp.toFixed(1)}°C) — ${survived} souls remain of ${started}.`,
          'celebration',
          ev.tick,
          day(ev.tick),
          'survival',
        );
      } else if (survived < started) {
        store.record(
          'winter_toll',
          `Spring returns to Nimbus Valley — ${survived} of ${started} walked out of winter.`,
          'info',
          ev.tick,
          day(ev.tick),
          'survival',
        );
      }
    }
    const arrivals: Record<string, string[]> = {
      spring: [
        'Spring returns to Nimbus Valley — the soil thaws.',
        'Green pushes up through the thaw — spring has come.',
        'The first soft days: spring settles on the valley.',
      ],
      summer: [
        'Summer settles — long days, bright fields.',
        'The valley warms into summer; the sun is high.',
      ],
      autumn: [
        'Autumn. The valley tilts warm and red.',
        'The air cools and the leaves turn — autumn is here.',
      ],
      winter: [
        'Winter descends. The villagers draw close to shelter.',
        'The first snow drifts in — winter has arrived.',
      ],
    };
    const pool = arrivals[ev.to] ?? [`${ev.to} arrives.`];
    store.record(
      `season_${ev.to}`,
      variant(ev.tick, `season_${ev.to}`, pool),
      'info',
      ev.tick,
      day(ev.tick),
      'weather',
    );
  }));

  // Track winter lows by sampling weather_update during winter.
  unsubs.push(engine.events.on('weather_update', (ev) => {
    if (engine.season === 'winter') {
      if (currentWinterMinTemp === null || ev.regionalMeanTemperature < currentWinterMinTemp) {
        currentWinterMinTemp = ev.regionalMeanTemperature;
      }
    }
  }));

  // ---- Exploration records ----
  unsubs.push(engine.events.on('agent_action', (ev) => {
    const agent = engine.agents.get(ev.agentId);
    if (!agent) return;
    const community = engine.communities.get(agent.communityId);
    if (!community) return;
    const dx = agent.x - community.centre.x;
    const dy = agent.y - community.centre.y;
    const distance = Math.abs(dx) + Math.abs(dy); // Manhattan feels right for a grid
    const best = explorationBest.get(community.id);
    // Only log on a clear new record — otherwise a wanderer trickles records every tick.
    if (!best || distance > best.distance + 2) {
      explorationBest.set(community.id, { distance, agentId: ev.agentId });
      if (best && distance >= 8) {
        const lines = [
          `${agent.name} ventures further from the village than any before — ${distance} tiles out.`,
          `${agent.name} sets a new record: ${distance} tiles from home.`,
          `${agent.name} pushes past the valley's known edge — ${distance} tiles abroad.`,
        ];
        store.record(
          `explore_${community.id}`,
          variant(ev.tick, 'explore', lines),
          'info',
          ev.tick,
          day(ev.tick),
          'social',
        );
      }
    }
  }));

  // ---- Weather discoveries ----
  // When an agent's rolling prediction skill crosses a named threshold for
  // temperature accuracy, log a single celebratory line. One-shot per agent
  // per threshold (we track via discoveryFired).
  unsubs.push(engine.events.on('agent_prediction_scored', (ev) => {
    const agent = engine.agents.get(ev.agentId);
    if (!agent) return;
    const skill = engine.predictions.agentSkill(ev.agentId);
    if (skill.samples < 10) return; // v3.x/balance/8 — was 20, lowered for earlier discovery beats.
    // v3.x/2 — Composite-skill thresholds replace T-MAE thresholds. Keeps
    // the chronicle consistent with the player-facing primary metric.
    let threshold: string | null = null;
    if (skill.composite >= 0.85) threshold = 'skill_excellent';
    else if (skill.composite >= 0.70) threshold = 'skill_good';
    if (!threshold) return;
    const fired = discoveryFired.get(agent.id) ?? new Set<string>();
    if (fired.has(threshold)) return;
    fired.add(threshold);
    discoveryFired.set(agent.id, fired);
    if (!firstBarometerLine && threshold === 'skill_good') {
      firstBarometerLine = true;
      store.record(
        'discovery_skill_first',
        `${agent.name} finds a pattern: the sky's signs precede the weather. Forecasts sharpen.`,
        'celebration',
        ev.tick,
        day(ev.tick),
        'research',
      );
      return;
    }
    const lines: Record<string, string[]> = {
      skill_excellent: [
        `${agent.name}'s forecasts cross 85% — the weather has met its match.`,
        `${agent.name} reads the sky with uncanny precision.`,
      ],
      skill_good: [
        `${agent.name}'s forecasts are now reliably above 70%.`,
        `${agent.name} holds a steady thread on the weather.`,
      ],
    };
    store.record(
      `discovery_${threshold}_${agent.id}`,
      variant(ev.tick, `discovery_${threshold}`, lines[threshold]!),
      'celebration',
      ev.tick,
      day(ev.tick),
      'research',
    );
  }));

  // ---- Village forecast skill milestones (v3.x/balance/8) ----
  // One-shot beats when the village's mean composite skill first crosses
  // 50%, 75%, and 90%. Computed lazily on prediction-scored events to
  // avoid per-tick polling cost. Each band fires at most once per run.
  const villageSkillFired = new Set<number>();
  unsubs.push(engine.events.on('agent_prediction_scored', (ev) => {
    let compSum = 0;
    let compN = 0;
    for (const a of engine.livingAgents()) {
      const skill = engine.predictions.agentSkill(a.id);
      if (skill.samples >= 5) {
        compSum += skill.composite;
        compN++;
      }
    }
    if (compN < 3) return;
    const meanSkill = compSum / compN;
    const bands: [number, string][] = [
      [0.50, 'Village forecast skill exceeded 50% for the first time — the sky begins to feel known.'],
      [0.75, 'Village forecast skill crossed 75% — the valley reads tomorrow with confidence.'],
      [0.90, 'Village forecast skill broke 90% — the weather has met its match.'],
    ];
    for (const [threshold, line] of bands) {
      if (meanSkill >= threshold && !villageSkillFired.has(threshold)) {
        villageSkillFired.add(threshold);
        store.record(
          `village_skill_${Math.round(threshold * 100)}`,
          line,
          'celebration',
          ev.tick,
          day(ev.tick),
          'research',
        );
      }
    }
  }));

  // ---- Extreme-weather warnings (v3.x) ----
  // When an agent's forecast accurately predicted an oncoming storm /
  // heatwave / frost / drought, the engine fires `extreme_weather_warned`
  // so Chronicle can credit them by name and tell the player the village
  // had time to prepare.
  unsubs.push(engine.events.on('extreme_weather_warned', (ev) => {
    const agent = engine.agents.get(ev.predictedBy);
    const name = agent?.name ?? `Agent #${ev.predictedBy}`;
    const lines: Record<string, string[]> = {
      storm: [
        `${name}'s forecast warned of the coming storm — the village had time to prepare.`,
        `${name} read the falling pressure right; the storm finds the valley already sheltered.`,
      ],
      heatwave: [
        `${name} foresaw the heat — wells topped up, water set aside.`,
        `${name}'s forecast caught the heatwave — the valley readies.`,
      ],
      frost: [
        `${name} predicted the frost — crops are gathered before the white morning.`,
        `${name} warned of the cold — the village pulls in early.`,
      ],
      drought: [
        `${name} read the long dry spell ahead — the valley begins rationing.`,
        `${name}'s forecast called the drought — wells and ditches are checked.`,
      ],
    };
    const pool = lines[ev.kind] ?? [`${name}'s forecast warned of the coming ${ev.kind}.`];
    store.record(
      `warning_${ev.kind}`,
      variant(ev.tick, `warning_${ev.kind}`, pool),
      'celebration',
      ev.tick,
      day(ev.tick),
      'weather',
    );
  }));

  // ---- Births (v3C respawns) ----
  // Initial spawns at tick 0 are part of "the village exists" backdrop and
  // not interesting for the chronicle. Later spawns are generational
  // replacements — surface them as a beat tying ancestor to descendant.
  unsubs.push(engine.events.on('agent_spawned', (ev) => {
    if (ev.tick === 0) return;
    const agent = engine.agents.get(ev.agentId);
    if (!agent) return;
    const ancestor = agent.inheritedFrom;
    const lines = ancestor
      ? [
          `${agent.name} arrives in the valley — they carry ${ancestor}'s lessons forward.`,
          `${agent.name} joins the village, schooled by ${ancestor}'s memory.`,
          `${agent.name} is born into the village; the lessons of ${ancestor} survive.`,
        ]
      : [
          `${agent.name} arrives in the valley — a fresh pair of hands.`,
          `${agent.name} joins the village, untrained but willing.`,
        ];
    store.record(
      `birth_${ev.agentId}`,
      variant(ev.tick, `birth_${ev.agentId}`, lines),
      'celebration',
      ev.tick,
      day(ev.tick),
      'social',
    );
  }));

  // ---- Role crystallisations ----
  // First time an agent transitions out of Generalist into a named role,
  // surface it as a Chronicle beat. Subsequent shifts (e.g. Farmer → Builder)
  // are quieter — they still emit, but only when a non-trivial enough
  // change has occurred. A per-agent latch keeps repeats off the feed.
  const roleAnnounced = new Set<number>();
  unsubs.push(engine.events.on('agent_role_assigned', (ev) => {
    if (ev.toRole === 'generalist') return;
    const agent = engine.agents.get(ev.agentId);
    if (!agent) return;
    const name = agent.name;
    const firstTime = !roleAnnounced.has(ev.agentId);
    if (firstTime) roleAnnounced.add(ev.agentId);
    const lines: Record<string, string[]> = {
      farmer: [
        `${name} has settled into the rhythm of the fields — a Farmer, by habit.`,
        `${name}'s hands are most often in soil now — a Farmer of the valley.`,
      ],
      builder: [
        `${name} has taken to raising shelters — a Builder, plainly.`,
        `${name} is most often hauling timber — a Builder by inclination.`,
      ],
      explorer: [
        `${name} ranges further than most — an Explorer of the valley.`,
        `${name}'s feet are seldom still — an Explorer, by habit.`,
      ],
      scholar: [
        `${name} pores over notes more days than not — a Scholar of the village.`,
        `${name} keeps to the research bench — a Scholar, settled.`,
      ],
      weather_watcher: [
        `${name} is most often at the instruments — a Weather Watcher of the valley.`,
        `${name} reads the sky daily — a Weather Watcher, plainly.`,
      ],
      communicator: [
        `${name} runs readings between neighbours — a Communicator of the village.`,
        `${name} carries the village's observations from hand to hand — a Communicator.`,
      ],
    };
    const pool = lines[ev.toRole] ?? [`${name} settles into the role of ${ev.toRole}.`];
    store.record(
      firstTime ? `role_first_${ev.agentId}` : `role_shift_${ev.agentId}`,
      variant(ev.tick, `role_${ev.toRole}`, pool),
      'celebration',
      ev.tick,
      day(ev.tick),
      'social',
    );
  }));

  // ---- Reflections ----
  // The reflection cycle (v2A) emits these when an agent's pattern detector
  // produces a high-importance insight. Surface them as evocative narrative
  // beats — the per-kind cooldown keeps the feed from filling up when many
  // agents converge on the same realisation.
  unsubs.push(engine.events.on('agent_reflected', (ev) => {
    const agent = engine.agents.get(ev.agentId);
    const name = agent?.name ?? `Agent #${ev.agentId}`;
    // Map the canonical detector notes to flavoured Chronicle lines so the
    // log reads like a journal rather than a debug stream. Unknown notes
    // fall through to a generic line with the original phrasing.
    const note = ev.note;
    const flavoured: { kind: string; text: string } = (() => {
      if (note.startsWith('Pressure drops')) {
        return {
          kind: 'reflection_pressure_rain',
          text: `${name} has noticed a pattern — falling pressure tends to bring rain.`,
        };
      }
      if (note.includes('bitter cold')) {
        return {
          kind: 'reflection_cold_lesson',
          text: `${name} carries a hard lesson from the cold — to seek shelter sooner.`,
        };
      }
      if (note.includes('improving')) {
        return {
          kind: 'reflection_forecast_improving',
          text: `${name} senses their forecasts sharpening — the sky reads truer than before.`,
        };
      }
      if (note.includes('slipping')) {
        return {
          kind: 'reflection_forecast_slipping',
          text: `${name} suspects their forecasts have slipped — the weather is harder to read of late.`,
        };
      }
      return {
        kind: 'reflection_other',
        text: `${name} reflects: ${note}`,
      };
    })();
    store.record(
      flavoured.kind,
      flavoured.text,
      'celebration',
      ev.tick,
      day(ev.tick),
      'research',
    );
  }));

  return () => {
    for (const u of unsubs) u();
  };
}
