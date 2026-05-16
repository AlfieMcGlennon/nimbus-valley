// TechTree — per-community research graph (v3.x — full 19-node graph).
//
// Implements the branching tree from `docs/TECH_TREE.md`. The shape:
//
//   innate ──→ thermometer
//                ├── precipwind ──→ {wind_patterns, soil_moisture} ─┐
//                └── barometer  ──→ {hygrometer, pressure_tendency}─┤
//                                                                   ▼
//                              {station, pattern_analysis} (need both T2)
//                                          ╲    ╱
//                                       communication (T5)
//                                       ╱     ╲
//                              signal_tower   shared_records
//                                       ╲     ╱
//                                  observation_network
//                                       ╱     ╲
//                                upper_air   spatial_coverage
//                                       ╲     ╱
//                                  circulation_maps
//                                          │
//                                  numerical_prediction
//                                          │
//                                       omniscience
//
// Each node knows its cost in research POINTS (RP — multi-source per
// `docs/TECH_TREE.md` § "Research point system"), prereqs (AND semantics),
// a legacy `tier` number used by the observation gate, an instrument label,
// and three popup-text variants (Simple/Standard/Detailed).

import type { CommunityId } from './Community';
import type { EventBus } from './EventBus';

// ---- Node identifiers ----

export type TechNode =
  | 'innate'
  | 'thermometer'
  | 'precipwind'
  | 'barometer'
  | 'wind_patterns'
  | 'soil_moisture'
  | 'hygrometer'
  | 'pressure_tendency'
  | 'station'
  | 'pattern_analysis'
  | 'communication'
  | 'signal_tower'
  | 'shared_records'
  | 'observation_network'
  | 'upper_air'
  | 'spatial_coverage'
  | 'circulation_maps'
  | 'numerical_prediction'
  | 'omniscience';

export const ALL_NODES: readonly TechNode[] = [
  'innate',
  'thermometer',
  'precipwind',
  'barometer',
  'wind_patterns',
  'soil_moisture',
  'hygrometer',
  'pressure_tendency',
  'station',
  'pattern_analysis',
  'communication',
  'signal_tower',
  'shared_records',
  'observation_network',
  'upper_air',
  'spatial_coverage',
  'circulation_maps',
  'numerical_prediction',
  'omniscience',
];

// ---- Legacy numeric tier mapping ----

export type TechTier = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const NODE_TO_TIER: Readonly<Record<TechNode, TechTier>> = Object.freeze({
  innate: 0,
  thermometer: 1,
  precipwind: 2,
  wind_patterns: 2,
  soil_moisture: 2,
  barometer: 3,
  hygrometer: 3,
  pressure_tendency: 3,
  station: 4,
  pattern_analysis: 4,
  communication: 5,
  signal_tower: 5,
  shared_records: 5,
  observation_network: 5,
  upper_air: 6,
  spatial_coverage: 6,
  circulation_maps: 6,
  numerical_prediction: 6,
  omniscience: 6,
});

// ---- Prerequisites (AND semantics) ----

export const NODE_PREREQS: Readonly<Record<TechNode, readonly TechNode[]>> = Object.freeze({
  innate: [],
  thermometer: ['innate'],
  precipwind: ['thermometer'],
  barometer: ['thermometer'],
  // T3 specialisation paths — optional but they refine specific signals.
  wind_patterns: ['precipwind'],
  soil_moisture: ['precipwind'],
  hygrometer: ['barometer'],
  pressure_tendency: ['barometer'],
  // T4 — needs both T2 paths. T3 is optional (per doc Implementation Notes).
  station: ['precipwind', 'barometer'],
  pattern_analysis: ['precipwind', 'barometer'],
  // T5 — needs both T4 paths.
  communication: ['station', 'pattern_analysis'],
  // T5a/T5b — communication branches.
  signal_tower: ['communication'],
  shared_records: ['communication'],
  // T6 — needs both T5 branches.
  observation_network: ['signal_tower', 'shared_records'],
  // T6a/T6b — observation-network branches.
  upper_air: ['observation_network'],
  spatial_coverage: ['observation_network'],
  // T7 — needs both T6 branches.
  circulation_maps: ['upper_air', 'spatial_coverage'],
  // T8 → T9 — linear endgame.
  numerical_prediction: ['circulation_maps'],
  omniscience: ['numerical_prediction'],
});

// ---- Costs (research POINTS) ----

/**
 * Cost to unlock each node. v3.x/balance/7 lifted these another 3× over
 * the previous balance (15000 RP for T1 vs 5000) so a full T0→T9 run at
 * 10× speed takes ~30–40 minutes of real wall-clock time. Pacing target:
 * Year 1 = survival only; Year 2-3 = first instruments; Year 4-5 =
 * mid-tree branching; Year 8-10 = advanced tiers; Year 12-15 = omniscience.
 */
export const NODE_COST_TICKS: Readonly<Record<TechNode, number>> = Object.freeze({
  innate: 0,
  thermometer: 15000,
  precipwind: 12000,
  barometer: 12000,
  wind_patterns: 9000,
  soil_moisture: 9000,
  hygrometer: 9000,
  pressure_tendency: 9000,
  station: 18000,
  pattern_analysis: 18000,
  communication: 24000,
  signal_tower: 12000,
  shared_records: 12000,
  observation_network: 30000,
  upper_air: 18000,
  spatial_coverage: 18000,
  circulation_maps: 24000,
  numerical_prediction: 30000,
  omniscience: 36000,
});

/** Legacy alias kept so old tests that index by tier number still work. */
export const TIER_COST_TICKS: Record<TechTier, number> = {
  0: 0,
  1: NODE_COST_TICKS.thermometer,
  2: NODE_COST_TICKS.precipwind,
  3: NODE_COST_TICKS.barometer,
  4: NODE_COST_TICKS.station,
  5: NODE_COST_TICKS.communication,
  6: NODE_COST_TICKS.omniscience,
};

// ---- Metadata ----

export interface TechNodeMeta {
  node: TechNode;
  tier: TechTier;
  name: string;
  instrument: string;
  /** Short flavour line — Cormorant italic, used in chronicle and overlay. */
  grants: string;
  chronicle: string;
  /** Display-mode-gated popup text from `docs/TECH_TREE.md`. */
  popup: {
    simple: string;
    standard: string;
    detailed: string;
  };
}

export const NODE_META: Readonly<Record<TechNode, TechNodeMeta>> = Object.freeze({
  innate: {
    node: 'innate',
    tier: 0,
    name: 'Innate senses',
    instrument: 'Unaided observation',
    grants: 'Villagers feel hot and cold, wet and dry. No numbers, just weather.',
    chronicle: 'The valley is watched with bare eyes — a world of sense and memory.',
    popup: {
      simple: 'Your villagers can feel the weather — hot, cold, wet, dry. But they can\'t measure it. They\'re guessing!',
      standard: 'Before scientific instruments, people relied on their senses and experience to read the weather. Sailors watched cloud shapes, farmers felt the wind direction, shepherds observed animal behaviour. These observations were surprisingly useful but impossible to compare or record precisely.',
      detailed: 'Pre-instrumental meteorology relied on empirical rules of thumb accumulated over generations. Theophrastus wrote "On Weather Signs" around 300 BC, cataloguing over 200 prognostic indicators. Many of these — red sky at night, backing winds, dew patterns — encode genuine atmospheric physics. But without quantitative measurement, knowledge remained local, subjective, and impossible to systematise.',
    },
  },
  thermometer: {
    node: 'thermometer',
    tier: 1,
    name: 'Thermometer',
    instrument: 'Glass tube, mercury, brass ring',
    grants: 'Temperature can be measured. The air has a number now.',
    chronicle: 'A thermometer is fashioned from glass and mercury — the air has a number now.',
    popup: {
      simple: 'A thermometer! Now the villagers know exactly how hot or cold it is — not just "warm" or "chilly" but a real number. Knowing today\'s temperature helps guess tomorrow\'s.',
      standard: 'The Thermometer (1714) — Daniel Gabriel Fahrenheit invented the reliable mercury-in-glass thermometer, solving the problem of inconsistent readings that plagued earlier designs. For the first time, temperature could be measured, recorded, and compared between different places.',
      detailed: 'Fahrenheit\'s mercury thermometer succeeded where Galileo\'s air thermoscope (1593) and alcohol thermometers had failed, primarily because mercury\'s thermal expansion is nearly linear and it doesn\'t wet glass, eliminating meniscus reading errors. The Royal Society\'s standardised instrument protocols (1723) meant London and Paris could finally compare their winters. Stevenson\'s louvred screen (1864) later solved the radiation bias problem.',
    },
  },
  precipwind: {
    node: 'precipwind',
    tier: 2,
    name: 'Rain gauge & anemometer',
    instrument: 'Calibrated vessel, cupped vane',
    grants: 'Rain is measured in inches, wind in strides-per-breath. Records begin to mean something.',
    chronicle: 'A rain gauge and wind vane are set up in the square — the sky begins to keep tallies.',
    popup: {
      simple: 'Rain gauges catch the rain and measure how much fell. Wind vanes show which way the wind blows. Now the villagers can track the wet weather and the wild winds!',
      standard: 'Rain Gauge (1441) & Anemometer (1450) — King Sejong the Great of Korea created the world\'s first standardised rain gauge network. Meanwhile in Italy, Leon Battista Alberti built the first mechanical wind-speed measurer. Measuring rain and wind let communities plan agriculture and understand storm patterns.',
      detailed: 'Sejong\'s cheugugi network (1441) was remarkably modern: standardised bronze instruments, fixed installation heights, regular reporting intervals. The Robinson four-cup anemometer (1846) solved the calibration problem for wind measurement — earlier pressure-plate designs were orientation-dependent. Wind direction combined with precipitation enabled the first empirical storm-track models long before dynamical meteorology existed.',
    },
  },
  barometer: {
    node: 'barometer',
    tier: 3,
    name: 'Barometer',
    instrument: 'Mercury column, wood housing',
    grants: 'Pressure — rising, falling — predicts tomorrow. Forecasts sharpen.',
    chronicle: 'A barometer is built. The villagers discover that weather can be foretold.',
    popup: {
      simple: 'A barometer measures something invisible — the weight of the air above us! When the air gets lighter, storms often follow. The villagers can now feel tomorrow\'s weather coming.',
      standard: 'The Barometer (1643) — Evangelista Torricelli, a student of Galileo, discovered that a tube of mercury could measure the pressure of the atmosphere. When pressure drops, bad weather usually follows. This was the first instrument that could genuinely predict the future — not just measure the present.',
      detailed: 'Torricelli\'s mercury column experiment (1643) proved the atmosphere has weight, overturning Aristotelian natural philosophy. For forecasting, the barometer\'s predictive value derives from the geostrophic relationship: surface pressure gradients drive winds, and pressure tendency (dp/dt) indicates approaching cyclones before any other surface variable changes. FitzRoy\'s storm-warning service (1861), using barometric readings telegraphed from coastal stations, was the first operational weather forecasting system.',
    },
  },
  wind_patterns: {
    node: 'wind_patterns',
    tier: 2,
    name: 'Wind patterns',
    instrument: 'Compass rose, wind log',
    grants: 'Direction has meaning. A turning wind warns of changing weather.',
    chronicle: 'The villagers track the wind\'s habits — a turning wind warns of changing weather.',
    popup: {
      simple: 'The villagers have learned that wind has patterns — it often blows from the same direction, and when it changes, the weather changes too!',
      standard: 'Wind Patterns (1735–1857) — George Hadley explained why trade winds blow from the east near the equator. Later, Buys Ballot\'s Law showed that if you stand with the wind at your back in the Northern Hemisphere, low pressure is always to your left. Suddenly wind direction tells you where storms are.',
      detailed: 'Hadley\'s 1735 circulation theory correctly identified the Coriolis deflection of meridional flow as the origin of the trade winds. Buys Ballot\'s empirical law (1857) — really a consequence of geostrophic balance — gave observers a powerful diagnostic: surface wind direction indicates the bearing of pressure centres. Combined with Beaufort\'s wind force scale (1805), this enabled the first systematic storm-relative coordinate systems.',
    },
  },
  soil_moisture: {
    node: 'soil_moisture',
    tier: 2,
    name: 'Soil moisture',
    instrument: 'Lysimeter pit, marked rod',
    grants: 'Wet soil grows crops; dry soil kills them. Drought becomes visible.',
    chronicle: 'A lysimeter pit is dug — soil moisture becomes a number, drought becomes visible.',
    popup: {
      simple: 'The villagers can now check if the soil is wet or dry. Dry soil means the crops are thirsty — better water them or hope for rain!',
      standard: 'Soil Moisture — Understanding what happens to rain after it falls is as important as measuring the rain itself. Wet soil grows crops; dry soil kills them. By tracking soil moisture, the villagers can predict drought before crops start wilting.',
      detailed: 'Soil moisture bridges atmospheric and hydrological science. The soil water balance — precipitation minus evapotranspiration minus runoff minus deep drainage — governs agricultural productivity, flood risk, and boundary-layer feedbacks. Thornthwaite\'s evapotranspiration equations (1948) enabled the first rational soil-moisture accounting. Modern satellite retrievals (SMOS, SMAP) feed coupled land-surface models in operational forecasting.',
    },
  },
  hygrometer: {
    node: 'hygrometer',
    tier: 3,
    name: 'Hygrometer',
    instrument: 'Hair gauge, brass calibration',
    grants: 'Humidity becomes a number. Saturated air tells of rain to come.',
    chronicle: 'A hygrometer joins the instruments — humidity becomes a number.',
    popup: {
      simple: 'A hygrometer tells the villagers how damp the air is. Really damp air often means rain is on the way!',
      standard: 'The Hygrometer (1783) — Horace-Bénédict de Saussure noticed that human hair stretches when it\'s humid and shrinks when it\'s dry. He used this to build the first reliable humidity measurer. Knowing humidity helps predict rain — saturated air is air that\'s about to drop its water.',
      detailed: 'De Saussure\'s hair hygrometer (1783) exploited keratin\'s hygroscopic response to relative humidity. The August psychrometer (wet-bulb/dry-bulb pair) later offered higher accuracy through the psychrometric equation. The Clausius-Clapeyron relation (1834) — saturation vapour pressure increases ~7% per °C — underpins modern understanding of why precipitation extremes intensify under warming.',
    },
  },
  pressure_tendency: {
    node: 'pressure_tendency',
    tier: 3,
    name: 'Pressure tendency charts',
    instrument: 'Recording barograph',
    grants: 'How fast the pressure falls tells of how fast the storm comes.',
    chronicle: 'A recording barograph traces pressure over hours — a falling line warns of storm.',
    popup: {
      simple: 'By tracking how quickly the pressure changes, the villagers can tell when a storm is rushing towards them — not just that one might come, but that it\'s coming FAST.',
      standard: 'Pressure Tendency Charts (1861) — Admiral Robert FitzRoy, the first head of what became the Met Office, realised that it wasn\'t just low pressure that meant storms — it was how quickly pressure was falling. A slow drop might mean drizzle; a rapid plunge meant a gale. His storm-warning cones, hoisted at ports across Britain, saved thousands of sailors\' lives.',
      detailed: 'The prognostic value of pressure tendency (dp/dt) derives from the pressure tendency equation: local pressure change reflects the integrated effect of mass convergence/divergence through the atmospheric column. Rapid surface pressure falls (≥3 hPa/3hr, the "bomb" cyclogenesis threshold) indicate vigorous upper-level forcing. Modern tendency-based diagnostics remain fundamental in operational synoptic analysis.',
    },
  },
  station: {
    node: 'station',
    tier: 4,
    name: 'Weather station',
    instrument: 'Stevenson screen, multi-instrument shelter',
    grants: 'Every instrument together, sheltered, read at the same hour each day.',
    chronicle: 'A weather station rises — the village\'s instruments gather under one roof.',
    popup: {
      simple: 'A proper weather station! All the instruments together, checked every day at the same time. The villagers are becoming real weather watchers now.',
      standard: 'The Weather Station (1854) — Captain Robert FitzRoy convinced the British government to establish the Meteorological Office, creating a network of standardised weather stations. Every station measured the same things, at the same times, in the same way. This consistency transformed weather observation from scattered guesswork into systematic science.',
      detailed: 'FitzRoy\'s Meteorological Department of the Board of Trade (1854) institutionalised systematic, standardised, multi-parameter observation. The key innovation was protocol standardisation — Beaufort\'s wind scale, Stevenson\'s instrument shelter, coordinated UTC observation times — enabling spatial analysis across the network. The WMO (1950) later globalised these standards. Every modern AWS traces to that wooden box.',
    },
  },
  pattern_analysis: {
    node: 'pattern_analysis',
    tier: 4,
    name: 'Pattern analysis',
    instrument: 'Bound ledgers, almanacs',
    grants: 'Records of past years cover the study walls. Yesterday\'s data becomes tomorrow\'s forecast.',
    chronicle: 'The village\'s records bind into ledgers — patterns of past years guide the next.',
    popup: {
      simple: 'The villagers have learned to spot patterns in the weather — when they see conditions like today, they can remember what happened LAST time and make a better guess about tomorrow!',
      standard: 'Pattern Analysis (1863–1920s) — Francis Galton drew the first newspaper weather maps, and suddenly people could see weather patterns moving across the landscape. The Bergen School in Norway later identified "fronts" — boundaries between warm and cold air that bring rain and wind. Recognising these patterns turned weather watching into weather understanding.',
      detailed: 'Galton\'s 1863 weather maps in The Times represent the birth of synoptic meteorology — "synoptic" meaning "seen together." The Norwegian Bergen School (Bjerknes, Solberg, Bergeron, 1918–1928) provided the conceptual framework: air masses, fronts, cyclone life-cycles, occlusion. The analogue method — forecasting by matching current conditions to historical cases — was the dominant technique before numerical methods and retains value in statistical post-processing.',
    },
  },
  communication: {
    node: 'communication',
    tier: 5,
    name: 'Communication networks',
    instrument: 'Bells, flags, runner posts',
    grants: 'The valley begins to talk to itself — readings travel, observations pool.',
    chronicle: 'Signals pass between neighbours — the village\'s weather is everyone\'s weather.',
    popup: {
      simple: 'The villagers can now share what they\'ve seen with each other! If one person spotted rain to the west, now everyone knows it might be coming.',
      standard: 'The Communication Network (1849) — Joseph Henry of the Smithsonian Institution used the new electric telegraph to collect weather observations from across America in real time. For the first time, you could know what the weather was doing in another place RIGHT NOW.',
      detailed: 'Henry\'s telegraph-based observation network (1849) and the US Army Signal Service (1870) solved the fundamental information-velocity problem in meteorology: weather systems travel at ~30–50 km/h, but pre-telegraph information travelled at the same speed or slower. The telegraph allowed information to outrun weather for the first time. International coordination followed: the IMO (1873) standardised SYNOP/METAR codes.',
    },
  },
  signal_tower: {
    node: 'signal_tower',
    tier: 5,
    name: 'Signal tower',
    instrument: 'Wooden tower, lantern, mirror',
    grants: 'Storm warnings cross the valley faster than the storm itself.',
    chronicle: 'A signal tower rises — neighbouring villages glimpse each other through weather.',
    popup: {
      simple: 'A signal tower! Now the village can warn everyone at once when a storm is coming — no one gets caught by surprise.',
      standard: 'Signal Towers (1860s) — FitzRoy\'s storm-warning system used signal cones hoisted on coastal masts to warn sailors of approaching gales. A cone pointing up meant a gale from the north; pointing down, from the south. Simple, visible, life-saving.',
      detailed: 'FitzRoy\'s storm-warning network combined telegraph-delivered forecasts with standardised visual signals at 130+ ports by 1862. Forecast value is zero without effective dissemination — a principle that remains central to impact-based forecasting. Modern severe weather warnings follow the same architecture: centralised analysis, standardised alert levels (WMO Common Alerting Protocol), and multi-channel dissemination.',
    },
  },
  shared_records: {
    node: 'shared_records',
    tier: 5,
    name: 'Shared records',
    instrument: 'Bound community ledger',
    grants: 'The village ledger sealed — wisdom outlasts any one mind.',
    chronicle: 'The community ledger is bound — wisdom outlasts any one mind.',
    popup: {
      simple: 'The villagers have started keeping proper weather records — writing down every measurement. Now they can look back at years of weather and spot the patterns!',
      standard: 'Shared Records (1780) — The Mannheim Meteorological Society created one of the first international networks of standardised weather records. By keeping careful notes over years and decades, meteorologists could identify climate patterns, seasonal averages, and what "normal" weather actually looked like.',
      detailed: 'The Societas Meteorologica Palatina (Mannheim, 1780–1799) established 39 stations across Europe and North America using standardised instruments and protocols, producing arguably the first homogeneous multi-decadal climate dataset. Climatological normals (WMO standard: 30-year averages) transform raw observations into anomalies — departures from expectation that carry genuine predictive information. The CET record (from 1659) remains the longest instrumental climate time series.',
    },
  },
  observation_network: {
    node: 'observation_network',
    tier: 5,
    name: 'Observation network',
    instrument: 'Network ledger',
    grants: 'The valley\'s many eyes converge on a single ledger — the first network of the village\'s making.',
    chronicle: 'The valley\'s many eyes converge on a single ledger — every reading reaches every reader.',
    popup: {
      simple: 'Weather stations everywhere! The villagers can now see weather from all across the valley, watching storms move from one place to another.',
      standard: 'The Observation Network — Expanding from one weather station to many transforms meteorology from a local to a spatial science. When you can see the weather at ten different points simultaneously, you can watch storms moving, track cold fronts, and understand weather as a system.',
      detailed: 'Network densification enabled synoptic analysis — the construction of isobaric, isothermal, and isohyetal charts that reveal the spatial structure of weather systems. Optimal network design (Gandin, 1963) balances information gain against station costs. Data assimilation theory (Kalman 1960, optimal interpolation, variational methods) formalises how multiple imperfect observations combine to estimate the atmospheric state — the "analysis" that initialises numerical forecasts.',
    },
  },
  upper_air: {
    node: 'upper_air',
    tier: 6,
    name: 'Upper-air sensing',
    instrument: 'Kite, captive balloon, theodolite',
    grants: 'Kites and balloons reach the upper air — winds aloft become readable.',
    chronicle: 'Kites reach the upper air — the wind aloft becomes part of the valley\'s reckoning.',
    popup: {
      simple: 'The villagers have found a way to measure the weather HIGH up in the sky — and it turns out the air up there controls a lot of what happens down here!',
      standard: 'Upper Air Sensing (1902–1930s) — Léon Teisserenc de Bort launched hundreds of weather balloons and discovered that the atmosphere has layers. Later, radiosondes — weather instruments carried by balloons that radio their measurements back — revealed the winds and temperatures aloft that steer the weather below.',
      detailed: 'Teisserenc de Bort\'s discovery of the tropopause (1902) and the stratosphere fundamentally changed atmospheric science from a surface discipline to a three-dimensional one. Radiosondes (Moltchanoff 1930, Väisälä 1931) operationalised upper-air measurement, revealing the jet stream (Rossby, 1939). The thermal wind relationship connects vertical wind shear to horizontal temperature gradients. The global radiosonde network (~1,300 stations launching twice daily) remains the backbone of NWP initialisation.',
    },
  },
  spatial_coverage: {
    node: 'spatial_coverage',
    tier: 6,
    name: 'Spatial coverage',
    instrument: 'Distributed weather posts',
    grants: 'Posts ring the valley — every ridge has its own ledger now.',
    chronicle: 'Weather posts ring the valley — every ridge has its own ledger now.',
    popup: {
      simple: 'The villagers can now see weather from the very edges of the valley — even places nobody has visited. The whole world is becoming visible!',
      standard: 'Spatial Coverage — Expanding observations to cover the entire region means no storm can approach undetected. Maritime nations placed weather instruments on ships and later on ocean buoys, filling the vast data gaps over the seas where many storms are born.',
      detailed: 'Ocean coverage was the critical gap in the observation network — mid-latitude cyclones intensify over warm ocean surfaces (Gulf Stream, Kuroshio), and tropical cyclones form entirely over water. The VOS programme (1850s+) provided opportunistic maritime observations. Argo (~4,000 profiling floats) measures temperature and salinity profiles to 2000m depth, transforming ocean state estimation and coupled ocean-atmosphere initialisation.',
    },
  },
  circulation_maps: {
    node: 'circulation_maps',
    tier: 6,
    name: 'Circulation maps',
    instrument: 'Drafted maps, isobar overlays',
    grants: 'The great patterns of the air become visible — Rossby waves steering everything.',
    chronicle: 'Circulation maps are drafted — the great patterns of the air become visible.',
    popup: {
      simple: 'The villagers have discovered the BIG patterns — enormous waves of air that flow around the whole world, steering the storms and the sunshine. Understanding these patterns lets them see days into the future!',
      standard: 'Circulation Maps (1940s) — Carl-Gustaf Rossby discovered that the upper atmosphere flows in enormous waves around the planet. These "Rossby waves" steer weather systems below them — a ridge means clear skies, a trough means storms. The 500 hPa (z500) chart became the most important tool in weather forecasting.',
      detailed: 'Rossby\'s identification of planetary-scale waves (1939–1940) provided the theoretical framework for medium-range forecasting. The 500 hPa geopotential height field became the canonical diagnostic because at this level (~5.5 km), the flow is approximately non-divergent and geostrophic. Rossby wave dynamics — phase speed dependent on wavelength, group velocity directing energy, and wave breaking driving regime transitions — remain the conceptual foundation of synoptic-dynamic analysis. Teleconnection patterns (NAO, PNA, ENSO) represent preferred modes of Rossby wave variability.',
    },
  },
  numerical_prediction: {
    node: 'numerical_prediction',
    tier: 6,
    name: 'Numerical prediction',
    instrument: 'Drafted equations, hand-cranked calculators',
    grants: 'Equations begin to replace intuition — the first computed forecast.',
    chronicle: 'The first numerical forecast is computed — equations begin to replace intuition.',
    popup: {
      simple: 'The villagers have learned to use maths to predict the weather! Instead of just remembering patterns, they can calculate what will happen next. It\'s not always right, but it\'s the best method yet.',
      standard: 'Numerical Weather Prediction (1922–1950) — Lewis Fry Richardson imagined a "forecast factory" — a huge room full of people doing calculations to predict the weather using physics equations. His dream came true in 1950 when the ENIAC computer ran the first ever computed weather forecast.',
      detailed: 'Richardson\'s "Weather Prediction by Numerical Process" (1922) attempted a manual forecast that infamously predicted a 145 hPa surface pressure change. The failure stemmed from unbalanced initial conditions, later solved by filtered equations (Charney, 1948). The ENIAC forecast (Charney, Fjørtoft, von Neumann, 1950) using filtered barotropic vorticity equations produced skillful 24-hour forecasts. Lorenz\'s discovery of sensitive dependence on initial conditions (1963) established fundamental predictability limits (~2 weeks for mid-latitudes) and motivated ensemble forecasting (Epstein 1969, Leith 1974).',
    },
  },
  omniscience: {
    node: 'omniscience',
    tier: 6,
    name: 'Omniscience',
    instrument: 'Every instrument, every record, every voice',
    grants: 'The weather is no longer a stranger.',
    chronicle: 'Omniscience. The sky holds no more secrets from the valley.',
    popup: {
      simple: 'The villagers know the sky completely. Every cloud, every breeze, every raindrop — understood. The weather is no longer a stranger. It\'s a friend.',
      standard: 'Omniscience — The end of the journey. Your village has walked the same path as humanity — from feeling rain on their faces to understanding the entire atmosphere. In the real world, we\'re still on this journey. Weather forecasts today are remarkably good, but never perfect.',
      detailed: 'True atmospheric omniscience remains unachievable: Lorenz\'s predictability limit, observational gaps (ocean subsurface, polar regions, mesoscale convection), and model structural uncertainty ensure that probabilistic, imperfect prediction is the permanent state of the art. Yet 5-day forecasts today are as accurate as 1-day forecasts were in 1980. The remaining frontiers — sub-seasonal to seasonal prediction, convection-permitting ensembles, AI/ML post-processing — represent the cutting edge of a science that your village has just recapitulated from first principles.',
    },
  },
});

/** Legacy accessor — kept so existing consumers that index by number still work. */
export const TIER_META: Readonly<Record<TechTier, TechNodeMeta>> = Object.freeze({
  0: NODE_META.innate,
  1: NODE_META.thermometer,
  2: NODE_META.precipwind,
  3: NODE_META.barometer,
  4: NODE_META.station,
  5: NODE_META.communication,
  6: NODE_META.omniscience,
});

// ---- ResearchLog ----

export interface TechTreeSnapshot {
  communityId: CommunityId;
  unlocked: TechNode[];
  currentGoal: TechNode | null;
  progressTicks: number;
  /** Optional — present in v3.x+ saves so lifetime stats survive reload. */
  lifetimeResearchPoints?: number;
}

export class ResearchLog {
  readonly communityId: CommunityId;
  /** Set of nodes the community has fully unlocked. `innate` is always in. */
  readonly unlocked: Set<TechNode> = new Set(['innate']);
  /**
   * The node currently being researched — one of the available choices.
   * Starts null so the player picks the village's first focus at game start.
   * Unlocks also clear this back to null so the player chooses each branch.
   */
  currentGoal: TechNode | null = null;
  /**
   * Accumulated research points toward `currentGoal`. v3.x — RP, not ticks.
   * Field name kept as `progressTicks` for backward-compat with save files.
   */
  progressTicks = 0;
  /**
   * Lifetime research points earned by this community across all goals.
   */
  lifetimeResearchPoints = 0;
  /**
   * When true, `contribute` cascades through unlocks, picking the first
   * available choice automatically. The engine sets this in autonomous
   * research mode (tests, legacy gameplay); in player-choice mode it stays
   * false so each unlock halts at a player prompt.
   */
  autoPickOnUnlock = false;

  constructor(communityId: CommunityId) {
    this.communityId = communityId;
  }

  /** Cost of the current goal in RP, or 0 if the tree is complete. */
  get currentGoalCost(): number {
    if (this.currentGoal === null) return 0;
    return NODE_COST_TICKS[this.currentGoal];
  }

  /** Fraction in [0,1] toward unlocking the current goal. */
  get progressFraction(): number {
    const cost = this.currentGoalCost;
    if (cost <= 0) return 1;
    return Math.min(1, this.progressTicks / cost);
  }

  /** Legacy getter — "highest contiguous numeric tier reached". */
  get currentTier(): TechTier {
    let t: TechTier = 0;
    for (let i = 1; i <= 6; i++) {
      if (this.hasAnyAtTier(i as TechTier)) t = i as TechTier;
      else break;
    }
    return t;
  }

  /** Returns true if at least one unlocked node lives at the given tier. */
  hasAnyAtTier(tier: TechTier): boolean {
    for (const node of this.unlocked) if (NODE_TO_TIER[node] === tier) return true;
    return false;
  }

  /** Every node that has prereqs met but isn't unlocked yet. */
  availableChoices(): readonly TechNode[] {
    const out: TechNode[] = [];
    for (const node of ALL_NODES) {
      if (this.unlocked.has(node)) continue;
      const prereqs = NODE_PREREQS[node];
      if (prereqs.every((p) => this.unlocked.has(p))) out.push(node);
    }
    return out;
  }

  contribute(ticks: number, events: EventBus, engineTick: number): void {
    if (this.currentGoal === null) return;
    if (ticks <= 0) return;
    this.progressTicks += ticks;
    this.lifetimeResearchPoints += ticks;
    while (this.currentGoal !== null) {
      const cost = NODE_COST_TICKS[this.currentGoal];
      if (this.progressTicks < cost) break;
      this.progressTicks -= cost;
      const unlocked = this.currentGoal;
      this.unlocked.add(unlocked);
      events.emit({
        type: 'tech_unlocked',
        tick: engineTick,
        communityId: this.communityId,
        tier: NODE_TO_TIER[unlocked],
        node: unlocked,
      });
      if (this.autoPickOnUnlock) {
        this.currentGoal = this.autoPickGoal();
      } else {
        // Player-choice: surplus RP carries into the next pick, but the
        // village waits for the player to decide what to pursue next.
        this.currentGoal = null;
      }
    }
  }

  autoPickGoal(): TechNode | null {
    const choices = this.availableChoices();
    return choices.length > 0 ? choices[0]! : null;
  }

  setGoal(node: TechNode | null): void {
    if (node === null) {
      // Pause research — keep accumulated RP so the player's banked progress
      // applies when they next pick a focus.
      this.currentGoal = null;
      return;
    }
    if (this.unlocked.has(node)) return;
    const prereqs = NODE_PREREQS[node];
    if (!prereqs.every((p) => this.unlocked.has(p))) return;
    // Switching between non-null goals discards in-flight progress. Picking
    // from null → node preserves banked RP (so unlock surplus carries).
    if (this.currentGoal !== null && this.currentGoal !== node) {
      this.progressTicks = 0;
    }
    this.currentGoal = node;
  }

  toSnapshot(): TechTreeSnapshot {
    return {
      communityId: this.communityId,
      unlocked: [...this.unlocked],
      currentGoal: this.currentGoal,
      progressTicks: this.progressTicks,
      lifetimeResearchPoints: this.lifetimeResearchPoints,
    };
  }

  restoreFromSnapshot(snap: TechTreeSnapshot): void {
    this.unlocked.clear();
    for (const node of snap.unlocked) {
      // Tolerate old save files that referenced the renamed `circulation`
      // node — it now lives at `upper_air` (T6a).
      const n = (node as string) === 'circulation' ? 'upper_air' : node;
      if ((ALL_NODES as readonly string[]).includes(n)) {
        this.unlocked.add(n as TechNode);
      }
    }
    if (!this.unlocked.has('innate')) this.unlocked.add('innate');
    this.currentGoal = snap.currentGoal;
    if (this.currentGoal && !(ALL_NODES as readonly string[]).includes(this.currentGoal)) {
      this.currentGoal = this.autoPickGoal();
    }
    this.progressTicks = snap.progressTicks;
    if (snap.lifetimeResearchPoints !== undefined) {
      this.lifetimeResearchPoints = snap.lifetimeResearchPoints;
    }
  }
}

/** Back-compat: list of legacy tier numbers unlocked so far. */
export function unlockedTiersFor(log: ResearchLog): readonly number[] {
  const tiers = new Set<number>();
  for (const node of log.unlocked) tiers.add(NODE_TO_TIER[node]);
  return [...tiers].sort((a, b) => a - b);
}
