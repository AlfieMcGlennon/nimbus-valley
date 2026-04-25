# Nimbus Valley — Tech Tree Design Document

## Overview

The tech tree represents the history of meteorological observation and forecasting, compressed into a branching progression that agents research and unlock during gameplay. Each node represents a real scientific breakthrough, grants new observational capabilities to agents, and includes educational content at three depth levels.

The tree structure is the same regardless of display mode — only the "Learn More" popup content changes.

---

## Display Modes

| Mode | Target | Popup Content | Toggle Label |
|------|--------|--------------|-------------|
| **Simple** | Primary / KS1-2 (ages 5-9) | What it does, why it helps. No dates, no names. 1-2 sentences. | "Young Explorer" |
| **Standard** | Secondary / KS3-4 (ages 11-16) | Inventor, date, one paragraph of context. Why it mattered. | "Student" |
| **Detailed** | KS5 / University | Full historical context, scientific reasoning, connection to modern practice, limitations, follow-on developments. | "Researcher" |

**Important:** Display mode affects ONLY the information popups. Game mechanics, difficulty, and tech tree structure are identical across all modes. A 7-year-old and a university student play the same game — they just read different explanations.

---

## Tree Structure

```
                              [T0: Innate Senses]
                                      |
                              [T1: Thermometer]
                               /              \
                    [T2a: Rain Gauge &       [T2b: Barometer]
                     Anemometer]              
                     /          \              /          \
              [T3a: Wind      [T3b: Soil   [T3c:        [T3d: Pressure
               Patterns]      Moisture]    Hygrometer]   Tendency Charts]
                     \          /              \          /
                    [T4a: Weather           [T4b: Pattern
                     Station]               Analysis]
                           \                    /
                          [T5: Communication
                           Network]
                          /              \
                [T5a: Signal           [T5b: Shared
                 Tower]                Records]
                          \              /
                    [T6: Observation Network]
                          /              \
               [T6a: Upper Air        [T6b: Spatial
                Sensing]               Coverage]
                          \              /
                    [T7: Circulation Maps]
                              |
                    [T8: Numerical Prediction]
                              |
                      [T9: Omniscience]
```

### Branching Rules
- After T1, player/agents choose T2a OR T2b first. Both must be completed before T4.
- T3 nodes are optional specialisations that unlock between T2 and T4. They provide incremental improvements but are not required for the main path.
- T5 has a special requirement in multi-settlement mode: BOTH communities must independently reach T4 before either can research T5.
- After T5, choose T5a OR T5b first. Both needed for T6.
- After T6, choose T6a OR T6b first. Both needed for T7.
- T8 (Numerical Prediction) is the penultimate node — represents the shift from observation to computation.
- T9 (Omniscience) is the endgame.

---

## Node Specifications

### T0: Innate Senses
**Historical basis:** Pre-scientific weather observation. Shepherds, sailors, and farmers reading the sky.

**Observation unlocked:** 
- feelsLike bin (freezing/cold/mild/warm/hot) — 5 integer values
- wet/dry binary
- day/night binary
- rough season estimate

**Actions unlocked:** All basic survival actions (move, gather, eat, drink, shelter, rest, plant, harvest, build)

**Research cost:** 0 (starting state)

**Popup — Simple:**
"Your villagers can feel the weather — hot, cold, wet, dry. But they can't measure it. They're guessing!"

**Popup — Standard:**
"Before scientific instruments, people relied on their senses and experience to read the weather. Sailors watched cloud shapes, farmers felt the wind direction, shepherds observed animal behaviour. These observations were surprisingly useful but impossible to compare or record precisely."

**Popup — Detailed:**
"Pre-instrumental meteorology relied on empirical rules of thumb accumulated over generations. Theophrastus wrote 'On Weather Signs' around 300 BC, cataloguing over 200 prognostic indicators. Many of these — red sky at night, backing winds, dew patterns — encode genuine atmospheric physics. But without quantitative measurement, knowledge remained local, subjective, and impossible to systematise. The fundamental limitation wasn't intelligence but precision: you cannot discover the gas laws if you cannot measure pressure."

---

### T1: Thermometer
**Historical basis:** Fahrenheit's mercury thermometer (1714). Earlier attempts by Galileo (1593, air thermoscope) and others lacked standardised scales.

**Observation unlocked:**
- Continuous temperature value (°C) replaces feelsLike bins
- Temperature history (last 7 days of readings)

**Actions unlocked:** read_instrument (thermometer)

**Research cost:** 500 ticks (~4 in-game months)

**Expected skill impact:** T-MAE drops from 3-5°C to 1.5-2.5°C

**Popup — Simple:**
"A thermometer! Now the villagers know exactly how hot or cold it is — not just 'warm' or 'chilly' but a real number. Knowing today's temperature helps guess tomorrow's."

**Popup — Standard:**
"The Thermometer (1714) — Daniel Gabriel Fahrenheit invented the reliable mercury-in-glass thermometer, solving the problem of inconsistent readings that plagued earlier designs. For the first time, temperature could be measured, recorded, and compared between different places. This seems simple, but it was revolutionary — you can't study weather patterns if every observer's 'warm' means something different."

**Popup — Detailed:**
"Fahrenheit's mercury thermometer succeeded where Galileo's air thermoscope (1593) and alcohol thermometers had failed, primarily because mercury's thermal expansion is nearly linear and it doesn't wet glass, eliminating meniscus reading errors. His three fixed-point calibration (brine equilibrium, water ice point, human body temperature) provided the first reproducible scale. The later adoption of Celsius's centigrade scale (1742, inverted by Linnaeus in 1745) and the Kelvin absolute scale (1848) enabled thermodynamic theory. For meteorology, the key advance was comparability: the Royal Society's standardised instrument protocols (1723) meant London and Paris could finally compare their winters. Thomas Stevenson's louvred screen (1864) later solved the radiation bias problem, ensuring thermometers measured air temperature rather than solar heating of the instrument itself."

---

### T2a: Rain Gauge & Anemometer
**Historical basis:** Sejong the Great's standardised rain gauge network (Korea, 1441). Leon Battista Alberti's mechanical anemometer (1450). Robinson cup anemometer (1846).

**Observation unlocked:**
- Continuous precipitation amount (mm)
- Continuous wind speed (m/s)
- Precipitation history (last 7 days)
- Wind history (last 7 days)

**Actions unlocked:** read_instrument (rain gauge), read_instrument (anemometer)

**Research cost:** 400 ticks

**Prerequisite:** T1

**Expected skill impact:** Precipitation MAE improves significantly, Wind MAE appears as new metric

**Popup — Simple:**
"Rain gauges catch the rain and measure how much fell. Wind vanes show which way the wind blows. Now the villagers can track the wet weather and the wild winds!"

**Popup — Standard:**
"Rain Gauge (1441) & Anemometer (1450) — King Sejong the Great of Korea created the world's first standardised rain gauge network, placing identical instruments across the country to compare rainfall. Meanwhile in Italy, Leon Battista Alberti built the first mechanical wind-speed measurer. Measuring rain and wind let communities plan agriculture and understand storm patterns."

**Popup — Detailed:**
"Sejong's cheugugi network (1441) was remarkably modern in conception: standardised bronze instruments, fixed installation heights, regular reporting intervals, and centralised data collection. This preceded European systematic rainfall measurement by over two centuries. The Robinson four-cup anemometer (1846) solved the calibration problem for wind measurement — earlier pressure-plate designs were orientation-dependent. Wind measurement proved crucial for understanding advection: weather doesn't form in place, it arrives. The combination of wind direction and precipitation patterns enabled the first empirical storm-track models long before dynamical meteorology existed."

---

### T2b: Barometer
**Historical basis:** Evangelista Torricelli (1643). Blaise Pascal's altitude experiments (1648) proving atmospheric pressure decreases with height.

**Observation unlocked:**
- Continuous pressure value (hPa)
- Pressure tendency (rising/falling/steady over last 6 readings)
- Pressure history (last 7 days)

**Actions unlocked:** read_instrument (barometer)

**Research cost:** 400 ticks

**Prerequisite:** T1

**Expected skill impact:** Pressure-MAE appears. T-MAE should improve further because pressure change predicts temperature change. This is the biggest single prediction breakthrough.

**Popup — Simple:**
"A barometer measures something invisible — the weight of the air above us! When the air gets lighter, storms often follow. The villagers can now feel tomorrow's weather coming."

**Popup — Standard:**
"The Barometer (1643) — Evangelista Torricelli, a student of Galileo, discovered that a tube of mercury could measure the pressure of the atmosphere. When pressure drops, bad weather usually follows. This was the first instrument that could genuinely predict the future — not just measure the present. Admiral FitzRoy later placed barometers in every British fishing port, saving countless lives by warning of approaching storms."

**Popup — Detailed:**
"Torricelli's mercury column experiment (1643) proved the atmosphere has weight, overturning Aristotelian natural philosophy. Pascal's complementary altitude experiment on the Puy de Dôme (1648) confirmed pressure decreased with height, establishing the atmosphere as a fluid subject to gravitational stratification. For forecasting, the barometer's predictive value derives from the geostrophic relationship: surface pressure gradients drive winds, and pressure tendency (dp/dt) indicates approaching cyclones or anticyclones before any other surface variable changes. FitzRoy's storm-warning service (1861), using barometric readings telegraphed from coastal stations, was the first operational weather forecasting system. His 'FitzRoy barometers,' distributed to fishing villages across Britain, remain in use today. The subsequent discovery that pressure systems are steered by upper-level flow (Rossby waves) elevated the barometer from a local prognostic tool to a window into hemispheric circulation."

---

### T3a: Wind Patterns (Optional Specialisation)
**Historical basis:** George Hadley's trade wind theory (1735). Buys Ballot's Law (1857).

**Observation unlocked:**
- Wind direction (degrees)
- Wind rose (directional frequency over last 30 readings)
- Beaufort scale categorisation

**Research cost:** 300 ticks

**Prerequisite:** T2a

**Expected skill impact:** Incremental improvement to wind prediction and storm warning capability

**Popup — Simple:**
"The villagers have learned that wind has patterns — it often blows from the same direction, and when it changes, the weather changes too!"

**Popup — Standard:**
"Wind Patterns (1735-1857) — George Hadley explained why trade winds blow from the east near the equator, connecting wind to the Earth's rotation. Later, Buys Ballot's Law showed that if you stand with the wind at your back in the Northern Hemisphere, low pressure is always to your left. Suddenly wind direction tells you where storms are."

**Popup — Detailed:**
"Hadley's 1735 circulation theory, though incomplete (it described a single cell per hemisphere), correctly identified the Coriolis deflection of meridional flow as the origin of the trade winds. Buys Ballot's empirical law (1857) — really a consequence of geostrophic balance — gave observers a powerful diagnostic: surface wind direction indicates the bearing of pressure centres. Combined with Beaufort's wind force scale (1805, standardised for the Royal Navy), this enabled the first systematic storm-relative coordinate systems. Galton's 1863 identification of anticyclones as high-pressure counterparts to cyclones completed the conceptual framework for synoptic meteorology."

---

### T3b: Soil Moisture (Optional Specialisation)
**Historical basis:** Agricultural meteorology tradition. Lysimeters and tensiometers developed through the 19th-20th centuries.

**Observation unlocked:**
- Soil moisture level (derived from precipitation and temperature history)
- Drought risk indicator
- Crop stress predictor

**Research cost:** 300 ticks

**Prerequisite:** T2a

**Expected skill impact:** Improves crop survival and drought prediction. Indirect improvement to survival through better farming decisions.

**Popup — Simple:**
"The villagers can now check if the soil is wet or dry. Dry soil means the crops are thirsty — better water them or hope for rain!"

**Popup — Standard:**
"Soil Moisture — Understanding what happens to rain after it falls is as important as measuring the rain itself. Wet soil grows crops; dry soil kills them. By tracking soil moisture, the villagers can predict drought before crops start wilting and make better planting decisions."

**Popup — Detailed:**
"Soil moisture bridges atmospheric and hydrological science. The soil water balance — precipitation minus evapotranspiration minus runoff minus deep drainage — governs agricultural productivity, flood risk, and boundary-layer feedbacks that in turn modify weather. Thornthwaite's evapotranspiration equations (1948) enabled the first rational soil-moisture accounting. Modern understanding recognises soil moisture as a key component of land-atmosphere coupling: dry soils enhance sensible heat flux, deepening the boundary layer and potentially suppressing or triggering convection depending on mesoscale circulations. ERA5 land-surface reanalysis products now assimilate satellite soil moisture retrievals (e.g., SMOS, SMAP) through coupled land-surface models."

---

### T3c: Hygrometer (Optional Specialisation)
**Historical basis:** Horace-Bénédict de Saussure's hair hygrometer (1783). August psychrometer / wet-bulb thermometer.

**Observation unlocked:**
- Continuous humidity value (%)
- Dew point estimate
- Fog/mist prediction capability

**Research cost:** 300 ticks

**Prerequisite:** T2b

**Expected skill impact:** Humidity-MAE appears and improves. Better precipitation probability prediction.

**Popup — Simple:**
"A hygrometer tells the villagers how damp the air is. Really damp air often means rain is on the way!"

**Popup — Standard:**
"The Hygrometer (1783) — Horace-Bénédict de Saussure noticed that human hair stretches when it's humid and shrinks when it's dry. He used this to build the first reliable humidity measurer. Knowing humidity helps predict rain — saturated air is air that's about to drop its water."

**Popup — Detailed:**
"De Saussure's hair hygrometer (1783) exploited keratin's hygroscopic response to relative humidity, providing the first quantitative moisture measurements. The August psychrometer (wet-bulb/dry-bulb pair) later offered higher accuracy through the psychrometric equation, relating evaporative cooling to vapour pressure deficit. Humidity measurement was essential for understanding phase transitions in the atmosphere: cloud formation requires saturation, predicted by comparing temperature to dew point. The Clausius-Clapeyron relation (1834) — establishing that saturation vapour pressure increases ~7% per °C — underpins modern understanding of why precipitation extremes intensify under warming. Compound heat-humidity events (high wet-bulb temperature) represent one of the most direct climate change threats to human health."

---

### T3d: Pressure Tendency Charts (Optional Specialisation)
**Historical basis:** FitzRoy's storm warnings (1861). Early pressure-change analysis.

**Observation unlocked:**
- 24-hour pressure tendency (hPa/day)
- 3-hour pressure tendency (rapid changes)
- Storm approach warning signal

**Research cost:** 300 ticks

**Prerequisite:** T2b

**Expected skill impact:** Significant improvement to storm prediction lead time. Reduces extreme-event surprise deaths.

**Popup — Simple:**
"By tracking how quickly the pressure changes, the villagers can tell when a storm is rushing towards them — not just that one might come, but that it's coming FAST."

**Popup — Standard:**
"Pressure Tendency Charts (1861) — Admiral Robert FitzRoy, the first head of what became the Met Office, realised that it wasn't just low pressure that meant storms — it was how quickly pressure was falling. A slow drop might mean drizzle; a rapid plunge meant a gale. His storm-warning cones, hoisted at ports across Britain, saved thousands of sailors' lives."

**Popup — Detailed:**
"FitzRoy's operational forecasting system (1861) was arguably the first weather prediction service, using telegraphed barometric readings and their tendencies to issue storm warnings for coastal shipping. The prognostic value of pressure tendency (dp/dt) derives from the pressure tendency equation: local pressure change reflects the integrated effect of mass convergence/divergence through the atmospheric column. Rapid surface pressure falls (≥3 hPa/3hr, 'bomb' cyclogenesis threshold) indicate vigorous upper-level forcing, typically associated with jet-stream dynamics. Modern tendency-based diagnostics (Petterssen development equation, Q-vector convergence) remain fundamental tools in operational synoptic analysis alongside numerical guidance."

---

### T4a: Weather Station
**Historical basis:** Robert FitzRoy establishes the Meteorological Office (1854). Standardised multi-instrument observation sites.

**Observation unlocked:**
- All previously unlocked variables combined in one location
- Standardised observation times (systematic daily readings)
- Quality-controlled data (reduced measurement noise)
- Historical weather database (agents can access last 90 days of all variables)

**Actions unlocked:** Full weather station operation, data recording

**Research cost:** 600 ticks

**Prerequisite:** Both T2a AND T2b completed, plus at least one T3 node

**Expected skill impact:** All metrics improve through data quality and systematic observation. The historical database enables pattern matching.

**Popup — Simple:**
"A proper weather station! All the instruments together, checked every day at the same time. The villagers are becoming real weather watchers now."

**Popup — Standard:**
"The Weather Station (1854) — Captain Robert FitzRoy convinced the British government to establish the Meteorological Office, creating a network of standardised weather stations across the country. Every station measured the same things, at the same times, in the same way. This consistency transformed weather observation from scattered guesswork into systematic science."

**Popup — Detailed:**
"FitzRoy's Meteorological Department of the Board of Trade (1854) institutionalised what individual observers like Luke Howard and James Glaisher had pioneered: systematic, standardised, multi-parameter observation. The key innovation was protocol standardisation — Beaufort's wind scale, Stevenson's instrument shelter, coordinated UTC observation times — enabling spatial analysis across the station network. This infrastructure made synoptic meteorology possible: you cannot draw a pressure chart if stations report at different times with different instruments. The World Meteorological Organization (1950) later globalised these standards. Modern automatic weather stations (AWS) sample at minute-level intervals, but the fundamental principle — comparable, quality-controlled, multi-parameter observation — remains unchanged from FitzRoy's vision."

---

### T4b: Pattern Analysis
**Historical basis:** Francis Galton's weather maps (1863). Cleveland Abbe's daily weather bulletins (1869). Bergen School frontal theory (1920s).

**Observation unlocked:**
- Derived features: temperature anomaly from seasonal mean, pressure anomaly
- Trend detection: warming/cooling, drying/wetting over rolling windows
- Basic pattern matching: current conditions compared against historical outcomes
- Front-like detection: rapid temperature + wind shifts identified

**Research cost:** 600 ticks

**Prerequisite:** Both T2a AND T2b completed, plus at least one T3 node

**Expected skill impact:** Composite skill jump from pattern recognition. Agents start using historical analogues for prediction.

**Popup — Simple:**
"The villagers have learned to spot patterns in the weather — when they see conditions like today, they can remember what happened LAST time and make a better guess about tomorrow!"

**Popup — Standard:**
"Pattern Analysis (1863-1920s) — Francis Galton drew the first newspaper weather maps, and suddenly people could see weather patterns moving across the landscape. The Bergen School in Norway later identified 'fronts' — boundaries between warm and cold air that bring rain and wind. Recognising these patterns turned weather watching into weather understanding."

**Popup — Detailed:**
"Galton's 1863 weather maps in The Times represent the birth of synoptic meteorology — the word 'synoptic' itself means 'seen together.' The Norwegian Bergen School (Bjerknes, Solberg, and Bergeron, 1918-1928) provided the conceptual framework that organised these spatial patterns: air masses, fronts, cyclone life-cycles, and occlusion. Their polar front theory, though now understood as a simplification of baroclinic instability, remains the pedagogical and operational foundation of mid-latitude weather analysis. The analogue method — forecasting by matching current conditions to historical cases with known outcomes — was the dominant prediction technique before numerical methods and retains value in statistical post-processing (e.g., the Lorenz analogue for ensemble calibration)."

---

### T5: Communication Network
**Historical basis:** Smithsonian telegraph weather network (1849). International meteorological cooperation.

**Observation unlocked:**
- Access to other agents' observations (within community)
- Shared weather observation database (community-pooled readings)
- In multi-settlement mode: access to other settlement's data (if both settlements have T5)

**Actions unlocked:** share_observation (now with richer data), coordinate research priorities

**Research cost:** 800 ticks

**Prerequisite:** Both T4a AND T4b completed
**Multi-settlement prerequisite:** BOTH communities must independently reach T4 before either can research T5

**Expected skill impact:** Major composite skill jump from pooled observations. Multi-settlement games see dramatic improvement when both villages connect.

**Popup — Simple:**
"The villagers can now share what they've seen with each other! If one person spotted rain to the west, now everyone knows it might be coming."

**Popup — Standard:**
"The Communication Network (1849) — Joseph Henry of the Smithsonian Institution used the new electric telegraph to collect weather observations from across America in real time. For the first time, you could know what the weather was doing in another place RIGHT NOW. This was the breakthrough that made true weather forecasting possible — you could see storms approaching before they arrived."

**Popup — Detailed:**
"Henry's telegraph-based observation network (1849) and the subsequent establishment of the US Army Signal Service weather bureau (1870) solved the fundamental information-velocity problem in meteorology: weather systems travel at ~30-50 km/h, but pre-telegraph information travelled at the same speed or slower (mail coach, ship). The telegraph allowed information to outrun weather for the first time, enabling warnings rather than just post-hoc analysis. International coordination followed: the International Meteorological Organization (1873, precursor to WMO) standardised observation codes (SYNOP, METAR) and exchange protocols. The principle that meteorological data should flow freely across national boundaries — WMO Resolution 40 (1995) — remains a cornerstone of global forecasting, though its application to commercial data products is increasingly contested."

---

### T5a: Signal Tower (branch)
**Historical basis:** Semaphore telegraph systems, coastal storm-warning signals.

**Observation unlocked:**
- Rapid inter-agent communication (instant within settlement)
- Warning system (extreme weather alerts propagate instantly to all agents)

**Research cost:** 400 ticks

**Prerequisite:** T5

**Popup — Simple:**
"A signal tower! Now the village can warn everyone at once when a storm is coming — no one gets caught by surprise."

**Popup — Standard:**
"Signal Towers (1860s) — FitzRoy's storm-warning system used signal cones hoisted on coastal masts to warn sailors of approaching gales. A cone pointing up meant a gale from the north; pointing down, from the south. Simple, visible, life-saving."

**Popup — Detailed:**
"FitzRoy's storm-warning network combined telegraph-delivered forecasts with standardised visual signals at 130+ ports by 1862. The system demonstrated that forecast value is zero without effective dissemination — a principle that remains central to impact-based forecasting. Modern severe weather warnings follow the same architecture: centralised analysis (NWP), standardised alert levels (WMO Common Alerting Protocol), and multi-channel dissemination. The 'last mile' communication problem — ensuring warnings reach vulnerable populations in actionable form — is now recognised as the primary bottleneck in reducing weather-related mortality."

---

### T5b: Shared Records (branch)
**Historical basis:** Systematic climatological record-keeping. Mannheim meteorological society standards (1780).

**Observation unlocked:**
- Full historical database accessible to all agents (complete community weather history)
- Climatological averages and normals computed from records
- Anomaly detection (current conditions vs historical baseline)

**Research cost:** 400 ticks

**Prerequisite:** T5

**Popup — Simple:**
"The villagers have started keeping proper weather records — writing down every measurement. Now they can look back at years of weather and spot the patterns!"

**Popup — Standard:**
"Shared Records (1780) — The Mannheim Meteorological Society created one of the first international networks of standardised weather records. By keeping careful notes over years and decades, meteorologists could identify climate patterns, seasonal averages, and what 'normal' weather actually looked like — making unusual weather easier to spot."

**Popup — Detailed:**
"The Societas Meteorologica Palatina (Mannheim, 1780-1799) established 39 stations across Europe and North America using standardised instruments and protocols, producing arguably the first homogeneous multi-decadal climate dataset. Systematic record-keeping enables climatological normal computation (WMO standard: 30-year averages), which transforms raw observations into anomalies — departures from expectation that carry genuine predictive information. The Central England Temperature record (CET, from 1659) remains the longest instrumental climate time series. Modern reanalysis products (ERA5, JRA-55) retrospectively apply current best-practice data assimilation to historical observations, creating gridded global reconstructions from sparse station networks."

---

### T6: Observation Network
**Historical basis:** Expansion from single-station to networked spatial observation.

**Observation unlocked:**
- Spatial weather awareness (conditions at multiple points, not just local)
- Weather system tracking (identify features moving across the network)
- Multi-point data assimilation (combine observations for better current-state estimate)

**Research cost:** 1000 ticks

**Prerequisite:** Both T5a AND T5b completed

**Popup — Simple:**
"Weather stations everywhere! The villagers can now see weather from all across the valley, watching storms move from one place to another."

**Popup — Standard:**
"The Observation Network — Expanding from one weather station to many transforms meteorology from a local to a spatial science. When you can see the weather at ten different points simultaneously, you can watch storms moving, track cold fronts sweeping across the landscape, and understand weather as a system, not just a sequence of local events."

**Popup — Detailed:**
"Network densification enabled synoptic analysis — the construction of isobaric, isothermal, and isohyetal charts that reveal the spatial structure of weather systems. Optimal network design (Gandin, 1963) balances information gain against station costs, using spatial correlation functions to identify redundant versus informative locations. Data assimilation theory (Kalman 1960, optimal interpolation, variational methods) formalises how multiple imperfect observations can be combined to produce a best estimate of the atmospheric state — the 'analysis' that initialises numerical forecasts. The observation network concept extends beyond surface stations to include radiosondes, aircraft (AMDAR), ships, buoys, and eventually satellites."

---

### T6a: Upper Air Sensing (branch)
**Historical basis:** Léon Teisserenc de Bort discovers the stratosphere (1902). Radiosonde invented (1930s).

**Observation unlocked:**
- Vertical atmospheric structure (temperature profile hints)
- Stability estimation (inversions, convective potential)
- Jet stream indicator (upper-level wind proxy)

**Research cost:** 600 ticks

**Prerequisite:** T6

**Popup — Simple:**
"The villagers have found a way to measure the weather HIGH up in the sky — and it turns out the air up there controls a lot of what happens down here!"

**Popup — Standard:**
"Upper Air Sensing (1902-1930s) — Léon Teisserenc de Bort launched hundreds of weather balloons and discovered that the atmosphere has layers — it gets colder as you go up, but then suddenly stops cooling. He called the upper layer the 'stratosphere.' Later, radiosondes — weather instruments carried by balloons that radio their measurements back — revealed the winds and temperatures aloft that steer the weather below."

**Popup — Detailed:**
"Teisserenc de Bort's discovery of the tropopause (1902) and the stratosphere fundamentally changed atmospheric science from a surface discipline to a three-dimensional one. Radiosondes (Moltchanoff 1930, Väisälä 1931) operationalised upper-air measurement, revealing the jet stream (formally identified by Rossby, 1939, though Japanese meteorologist Wasaburo Ooishi had observed it in the 1920s using pilot balloons). The thermal wind relationship connects vertical wind shear to horizontal temperature gradients, meaning that upper-air temperature observations constrain the wind field and vice versa. This redundancy is exploited by data assimilation systems. The global radiosonde network (~1,300 stations launching twice daily) remains the backbone of NWP initialisation despite satellite advances, because in-situ soundings provide irreplaceable vertical resolution in the boundary layer and near the tropopause."

---

### T6b: Spatial Coverage (branch)
**Historical basis:** Expansion of surface observation networks. Maritime observation (ship reports, buoys).

**Observation unlocked:**
- Full-grid weather awareness (coarse — all regions of the map)
- Remote observation (conditions far from the settlement)
- Inter-settlement weather comparison (in multi-settlement mode)

**Research cost:** 600 ticks

**Prerequisite:** T6

**Popup — Simple:**
"The villagers can now see weather from the very edges of the valley — even places nobody has visited. The whole world is becoming visible!"

**Popup — Standard:**
"Spatial Coverage — Expanding observations to cover the entire region means no storm can approach undetected. Maritime nations placed weather instruments on ships and later on ocean buoys, filling the vast data gaps over the seas where many storms are born."

**Popup — Detailed:**
"Ocean coverage was the critical gap in the observation network — mid-latitude cyclones intensify over warm ocean surfaces (Gulf Stream, Kuroshio), and tropical cyclones form entirely over water. The Voluntary Observing Ship (VOS) programme, formalised by WMO, provided opportunistic maritime observations from the 1850s onward, though with severe spatial and temporal biases. Moored (TAO/TRITON, PIRATA) and drifting (Argo, ~4,000 profiling floats) buoy networks have progressively filled oceanic data voids since the 1980s. Argo in particular — measuring temperature and salinity profiles to 2000m depth — has transformed ocean state estimation and coupled ocean-atmosphere initialisation for seasonal prediction."

---

### T7: Circulation Maps
**Historical basis:** Rossby's planetary waves (1940s). Development of synoptic-scale analysis. z500 geopotential height charts.

**Observation unlocked:**
- z500 geopotential height analogue (large-scale circulation pattern)
- Planetary wave detection (ridges and troughs)
- Weather regime identification (blocking, zonal flow, etc.)
- Multi-day forecast capability (circulation patterns are predictable 3-5 days ahead)

**Research cost:** 800 ticks

**Prerequisite:** Both T6a AND T6b completed

**Expected skill impact:** Major composite skill jump. z500 provides the strongest predictive signal for multi-day weather evolution.

**Popup — Simple:**
"The villagers have discovered the BIG patterns — enormous waves of air that flow around the whole world, steering the storms and the sunshine. Understanding these patterns lets them see days into the future!"

**Popup — Standard:**
"Circulation Maps (1940s) — Carl-Gustaf Rossby discovered that the upper atmosphere flows in enormous waves around the planet. These 'Rossby waves' steer weather systems below them — a ridge means clear skies, a trough means storms. By mapping these waves, meteorologists could forecast several days ahead for the first time. The 500 hPa (z500) chart became the most important tool in weather forecasting."

**Popup — Detailed:**
"Rossby's identification of planetary-scale waves in the mid-tropospheric flow (1939-1940) provided the theoretical framework for medium-range forecasting. The 500 hPa geopotential height field became the canonical diagnostic because at this level (~5.5 km), the flow is approximately non-divergent and geostrophic, making it the best single-level representation of the 'steering flow' for surface weather systems. Rossby wave dynamics — phase speed dependent on wavelength, group velocity directing energy, and wave breaking driving weather-regime transitions — remain the conceptual foundation of synoptic-dynamic analysis. Teleconnection patterns (NAO, PNA, ENSO) represent preferred modes of Rossby wave variability on seasonal timescales. Your dissertation's copula-based compound event framework connects to this directly: the dependence structure between surface heat and humidity extremes is strongly modulated by the z500 circulation pattern."

---

### T8: Numerical Prediction
**Historical basis:** Lewis Fry Richardson's forecast factory (1922). ENIAC first computed forecast (1950). Edward Lorenz and chaos theory (1963).

**Observation unlocked:**
- Computational weather prediction (agents can run simple numerical models)
- Ensemble approach (multiple prediction scenarios)
- Uncertainty quantification (confidence intervals on forecasts)
- Skill assessment against persistence and climatology baselines

**Research cost:** 1000 ticks

**Prerequisite:** T7

**Expected skill impact:** Step-change improvement. Agents shift from pattern-matching to model-based prediction.

**Popup — Simple:**
"The villagers have learned to use maths to predict the weather! Instead of just remembering patterns, they can calculate what will happen next. It's not always right, but it's the best method yet."

**Popup — Standard:**
"Numerical Weather Prediction (1922-1950) — Lewis Fry Richardson imagined a 'forecast factory' — a huge room full of people doing calculations to predict the weather using physics equations. His dream came true in 1950 when the ENIAC computer ran the first ever computed weather forecast. It took 24 hours to compute a 24-hour forecast — barely worth it! But computers got faster, and today numerical models are the foundation of every weather forecast you see."

**Popup — Detailed:**
"Richardson's 'Weather Prediction by Numerical Process' (1922) derived the first discretised primitive equations and attempted a manual forecast — which infamously predicted a 145 hPa surface pressure change (the atmosphere contains ~1013 hPa total). The failure stemmed from unbalanced initial conditions exciting spurious gravity waves, a problem later solved by filtered equations (Charney, 1948) and initialisation procedures. The ENIAC forecast (Charney, Fjørtoft, and von Neumann, 1950) using filtered barotropic vorticity equations produced skillful 24-hour forecasts, vindicating Richardson's concept. Lorenz's discovery of sensitive dependence on initial conditions (1963) — the 'butterfly effect' — established fundamental predictability limits (~2 weeks for mid-latitudes) and motivated ensemble forecasting (Epstein 1969, Leith 1974). Modern NWP systems (IFS at ECMWF, GFS at NCEP, UKV at Met Office) solve the full non-hydrostatic primitive equations on grids of 1-10 km resolution, assimilating ~500 million observations daily. Ensemble prediction systems (51 members at ECMWF) sample initial-condition and model uncertainty, providing probabilistic forecasts essential for decision-making under uncertainty."

---

### T9: Omniscience
**Historical basis:** The asymptotic limit. Perfect knowledge as a theoretical endpoint.

**Observation unlocked:**
- Full weather state visible across entire grid
- All variables, all locations, all history
- Near-perfect prediction capability

**Research cost:** 1200 ticks

**Prerequisite:** T8

**Victory condition:** Composite forecast skill ≥ 90% with all previous nodes completed

**Popup — Simple:**
"The villagers know the sky completely. Every cloud, every breeze, every raindrop — understood. The weather is no longer a stranger. It's a friend."

**Popup — Standard:**
"Omniscience — The end of the journey. Your village has walked the same path as humanity — from feeling rain on their faces to understanding the entire atmosphere. In the real world, we're still on this journey. Weather forecasts today are remarkably good, but never perfect. The atmosphere is chaotic — there will always be surprises. But the tools your village built? They're the same tools real meteorologists use every day."

**Popup — Detailed:**
"True atmospheric omniscience remains unachievable: Lorenz's predictability limit, observational gaps (ocean subsurface, polar regions, mesoscale convection), and model structural uncertainty ensure that probabilistic, imperfect prediction is the permanent state of the art. Yet the progress is extraordinary: 5-day forecasts today are as accurate as 1-day forecasts were in 1980 (ECMWF verification statistics). This improvement stems from the synergistic advancement of everything in your tech tree — better observations (satellites, radar, Argo), better data assimilation (4D-Var, ensemble Kalman filters), better models (higher resolution, improved physics parametrizations), and better communication (internet-distributed probabilistic products). The remaining frontiers — sub-seasonal to seasonal prediction, convection-permitting ensemble forecasting, and AI/ML post-processing — represent the cutting edge of a science that your village has just recapitulated from first principles. The journey from Torricelli's mercury tube to ECMWF's supercomputers is, at its heart, the story of learning to read the sky — which is exactly what your agents have done."

---

## Research Cost Summary

| Node | Cost (ticks) | Cumulative (shortest path) | Approximate in-game years |
|------|-------------|---------------------------|--------------------------|
| T0 | 0 | 0 | 0 |
| T1 | 500 | 500 | ~4 |
| T2a or T2b | 400 | 900 | ~7 |
| T2b or T2a | 400 | 1300 | ~10 |
| T3 (optional, any) | 300 | 1600 | ~12 |
| T4a or T4b | 600 | 2200 | ~17 |
| T4b or T4a | 600 | 2800 | ~22 |
| T5 | 800 | 3600 | ~28 |
| T5a or T5b | 400 | 4000 | ~31 |
| T5b or T5a | 400 | 4400 | ~34 |
| T6 | 1000 | 5400 | ~42 |
| T6a or T6b | 600 | 6000 | ~47 |
| T6b or T6a | 600 | 6600 | ~51 |
| T7 | 800 | 7400 | ~57 |
| T8 | 1000 | 8400 | ~65 |
| T9 | 1200 | 9600 | ~74 |

**Note:** These costs assume single-agent research. With multiple agents contributing, a community of 6-8 active researchers could complete the tree in roughly 20-30 in-game years — the target pacing from the original spec. Costs should be tuned through playtesting.

---

## Implementation Notes for Claude Code

1. Each node is a data object with: id, name, prerequisites (array of node ids), cost, observationUnlocks, actionUnlocks, popupSimple, popupStandard, popupDetailed.

2. The display mode (Simple/Standard/Detailed) is a GameConfig option set on the start screen. It ONLY affects popup text content, nothing else.

3. The tech tree panel must render the branching structure visually — not a linear list. Use a graph layout showing branches, completed/in-progress/locked states, and connection lines.

4. Each node unlock fires a celebration pause with the instrument illustration, selected-depth popup text, skill impact, and "Resume" button.

5. Branch choices in autonomous mode: agents vote for the branch that addresses their most pressing need (e.g. if recent deaths were from drought → soil moisture path; if from storms → barometer path). In nudge mode: player chooses.

6. Multi-settlement T5 prerequisite: track per-community tech state independently. T5 becomes researchable only when ALL communities have completed both T4a and T4b.

7. The T3 optional nodes are genuinely optional — skipping them makes the path faster but the village less capable in specific areas. This creates a speed vs depth tradeoff.

8. T9 (Omniscience) victory condition: composite forecast skill ≥ 90% AND all nodes from T0-T8 completed.
