// Chronicle — the Valley's running log of narrative moments.
//
// Subscribes to the engine's EventBus and converts a curated subset of
// events into short, Cormorant-italic narrative lines. Surfaces them two
// ways: as a transient toast over the map (so big moments land) and in a
// scrollable "Chronicle" list in the dashboard rail (so the full history is
// readable).
//
// Global throttle: at most one new entry every 20 ticks — prevents the
// log from spamming during a run of frequent events.

import type { SimulationEngine } from '@/simulation';

export type ChronicleSeverity = 'info' | 'celebration' | 'warning' | 'dirge';

export interface ChronicleEntry {
  id: number;
  tick: number;
  day: number;
  text: string;
  severity: ChronicleSeverity;
  kind: string;
}

type Listener = (entries: readonly ChronicleEntry[], latest: ChronicleEntry) => void;

const THROTTLE_TICKS = 20;
const PER_KIND_COOLDOWN = 60; // each kind of event can fire at most once per 60 ticks
const MAX_ENTRIES = 200;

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
    };
    this.entries.push(entry);
    while (this.entries.length > MAX_ENTRIES) this.entries.shift();
    this.lastTick = tick;
    this.lastKindTick.set(kind, tick);
    for (const l of [...this.listeners]) l(this.entries, entry);
    return entry;
  }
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

  // First crop planted in the whole run.
  let firstCrop = false;
  unsubs.push(engine.events.on('crop_planted', (ev) => {
    if (!firstCrop) {
      firstCrop = true;
      store.record(
        'first_crop',
        'The first seed takes to the soil — a year unfolds.',
        'celebration',
        ev.tick,
        day(ev.tick),
      );
    }
  }));

  unsubs.push(engine.events.on('crop_harvested', (ev) => {
    store.record(
      'harvest',
      'A crop is harvested — hands full, stores heavier.',
      'info',
      ev.tick,
      day(ev.tick),
    );
  }));

  unsubs.push(engine.events.on('crop_lost', (ev) => {
    const reasons: Record<string, string> = {
      frost: 'frost claims a field of crops — the ground hardens.',
      drought: 'crops wither under a long dry spell.',
      storm: 'the storm flattens a mature crop.',
      out_of_season: 'a crop fails out of season.',
    };
    store.record(
      `crop_lost_${ev.reason}`,
      `The valley’s ${reasons[ev.reason] ?? 'crops falter.'}`,
      'warning',
      ev.tick,
      day(ev.tick),
    );
  }));

  // Tech unlocks — flavour per tier.
  const TECH_FLAVOUR: Record<number, string> = {
    1: 'The first instruments are built — the sky begins to speak in numbers.',
    2: 'Barometer and hygrometer in hand, the villagers read pressure and air.',
    3: 'Charts and records accumulate — memory of weather becomes communal.',
    4: 'Word passes between villagers — a network of eyes upon the sky.',
    5: 'A hilltop observatory opens — the great patterns unveil.',
    6: 'Omniscience. The weather is no longer a stranger.',
  };
  unsubs.push(engine.events.on('tech_unlocked', (ev) => {
    store.record(
      `tech_${ev.tier}`,
      TECH_FLAVOUR[ev.tier] ?? `Tier ${ev.tier} research complete.`,
      'celebration',
      ev.tick,
      day(ev.tick),
    );
  }));

  // First observation shared between villagers.
  let firstComm = false;
  unsubs.push(engine.events.on('observation_shared', (ev) => {
    if (!firstComm) {
      firstComm = true;
      const name = engine.agents.get(ev.fromAgentId)?.name ?? 'A villager';
      store.record(
        'first_share',
        `${name} offers the day's observation — knowledge begins to spread.`,
        'celebration',
        ev.tick,
        day(ev.tick),
      );
    }
  }));

  // Building construction (agent-built, not engine-seeded).
  unsubs.push(engine.events.on('building_placed', (ev) => {
    if (ev.tick === 0) return; // engine-seeded starter buildings
    const labels: Record<string, string> = {
      house: 'A new home rises from the timberline.',
      farm: 'A fresh plot is fenced and turned for planting.',
      storage: 'A storehouse is raised against the coming season.',
      well: 'A well is sunk — water close at hand.',
      research: 'An observatory is founded. The sky is watched.',
    };
    store.record(
      `built_${ev.kind}`,
      labels[ev.kind] ?? `A ${ev.kind} is completed.`,
      'info',
      ev.tick,
      day(ev.tick),
    );
  }));

  // Critical need warnings — fire when an agent crosses into critical.
  unsubs.push(engine.events.on('agent_need_crossed', (ev) => {
    if (ev.direction !== 'critical') return;
    const name = engine.agents.get(ev.agentId)?.name ?? `Agent #${ev.agentId}`;
    const verbs: Record<string, string> = {
      food: 'hungers without recourse',
      water: 'cannot find enough water',
      warmth: 'is shivering without shelter',
      energy: 'cannot stand for fatigue',
      health: 'is gravely ill',
    };
    store.record(
      `crit_${ev.need}`,
      `${name} ${verbs[ev.need] ?? 'is in crisis'}.`,
      'warning',
      ev.tick,
      day(ev.tick),
    );
  }));

  // Deaths — short biography.
  unsubs.push(engine.events.on('agent_died', (ev) => {
    const agent = engine.agents.get(ev.agentId);
    const skill = agent ? engine.predictions.agentSkill(ev.agentId) : null;
    const name = agent?.name ?? `Agent #${ev.agentId}`;
    const causes: Record<string, string> = {
      starvation: 'was lost to hunger',
      exposure: 'was lost to the cold',
      dehydration: 'was lost to thirst',
      health: 'succumbed to illness',
    };
    const lineBase = `${name} ${causes[ev.cause] ?? 'was lost'}`;
    const tail = skill && skill.samples > 8
      ? ` — their last forecasts carried a T-MAE of ${skill.meanTemperatureError.toFixed(1)}°C.`
      : '.';
    store.record(
      `death_${ev.agentId}`,
      lineBase + tail + ' They will be remembered.',
      'dirge',
      ev.tick,
      day(ev.tick),
    );
  }));

  // Extreme weather arrivals and ends.
  unsubs.push(engine.events.on('extreme_weather', (ev) => {
    if (ev.phase !== 'start') return;
    const lines: Record<string, string> = {
      storm: 'The sky darkens. A storm breaks over the valley.',
      heatwave: 'An oppressive heat settles on the fields.',
      frost: 'Frost claims the dawn — the ground hardens in a night.',
      drought: 'The rains do not return. The valley dries.',
    };
    store.record(
      `weather_${ev.kind}`,
      lines[ev.kind] ?? `${ev.kind} arrives.`,
      'warning',
      ev.tick,
      day(ev.tick),
    );
  }));

  // Season change — flavour note once per transition.
  unsubs.push(engine.events.on('season_change', (ev) => {
    const arrivals: Record<string, string> = {
      spring: 'Spring arrives. Green pushes up through the thaw.',
      summer: 'Summer settles — long days, bright fields.',
      autumn: 'Autumn. The valley tilts warm and red.',
      winter: 'Winter descends. The villagers draw close to shelter.',
    };
    store.record(
      `season_${ev.to}`,
      arrivals[ev.to] ?? `${ev.to} arrives.`,
      'info',
      ev.tick,
      day(ev.tick),
    );
  }));

  return () => {
    for (const u of unsubs) u();
  };
}
