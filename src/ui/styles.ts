// styles.ts — the whole visual system for Nimbus Valley.
//
// Aesthetic: a 19th-century meteorological observatory at night. Midnight
// ink backgrounds, warm brass accents, hairline borders, square panels,
// Cormorant Garamond italic for display, Manrope for UI, IBM Plex Mono for
// data. Subtle grain, slow atmospheric motion, no fake-3D drop shadows.
//
// Everything lives in one injected <style> element so the UI is themeable
// by editing this file; no build-pipeline CSS for now.

const STYLES = `
:root {
  /* Colour tokens. */
  --nv-bg-deep:    #080a13;
  --nv-bg-panel:   #0f1320;
  --nv-bg-raised:  #151a2a;
  --nv-bg-overlay: rgba(8, 10, 19, 0.82);

  --nv-ink:       #e8ddc7;
  --nv-ink-soft:  #c8bda5;
  --nv-ink-dim:   #8a8072;
  --nv-ink-mute:  #575247;

  --nv-brass:     #d4a256;
  --nv-brass-bright: #f0c266;
  --nv-copper:    #b87145;
  --nv-frost:     #7db4cd;
  --nv-leaf:      #8aa77a;
  --nv-storm:     #d84f4f;
  --nv-heat:      #e68a4a;

  --nv-hair:      rgba(232, 221, 199, 0.08);
  --nv-hair-warm: rgba(212, 162, 86, 0.18);

  /* Type. */
  --nv-font-display: 'Cormorant Garamond', Georgia, serif;
  --nv-font-body:    'Manrope', ui-sans-serif, system-ui, sans-serif;
  --nv-font-mono:    'IBM Plex Mono', ui-monospace, Consolas, monospace;

  /* Spacing / density. */
  --nv-rail-width: 280px;
  --nv-dashboard-width: 340px;
  --nv-hud-height: 52px;
  --nv-status-height: 26px;
  --nv-rail-collapsed: 36px;
}

* { box-sizing: border-box; }

html, body {
  font-family: var(--nv-font-body);
  font-size: 13px;
  line-height: 1.4;
  color: var(--nv-ink);
  background: var(--nv-bg-deep);
}

/* =====================================================================
   Shell — dock-based grid layout. Game canvas is the center cell; panels
   are docked regions that the shell resizes into the layout.
   ===================================================================== */

.nv-shell {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns:
    var(--nv-rail-width-current, var(--nv-rail-width))
    1fr
    var(--nv-dashboard-width-current, var(--nv-dashboard-width));
  grid-template-rows: var(--nv-hud-height) 1fr var(--nv-status-height);
  grid-template-areas:
    "hud        hud        hud"
    "roster     map        dashboard"
    "status     status     status";
}

.nv-shell.left-collapsed {
  --nv-rail-width-current: var(--nv-rail-collapsed);
}
.nv-shell.right-collapsed {
  --nv-dashboard-width-current: var(--nv-rail-collapsed);
}

.nv-shell-area-hud       { grid-area: hud; overflow: hidden; }
.nv-shell-area-roster    { grid-area: roster; position: relative; overflow: hidden; }
.nv-shell-area-map       { grid-area: map; position: relative; overflow: hidden; background: var(--nv-bg-deep); display: flex; flex-direction: column; }
.nv-shell-area-dashboard { grid-area: dashboard; position: relative; overflow: hidden; }
.nv-shell-area-status    { grid-area: status; overflow: hidden; }

/* v2 — village strip at the top of the map area. Hosts HiveMindView's
 * per-village comparison cards in primary view. Fixed-ish height, scrolls
 * horizontally on narrow viewports rather than stacking. */
.nv-village-strip {
  flex: 0 0 auto;
  max-height: 156px;
  overflow-x: auto;
  overflow-y: hidden;
  border-bottom: 1px solid var(--nv-hair);
  background: rgba(11, 14, 22, 0.85);
}
.nv-village-strip .nv-hivemind {
  padding: 8px 12px;
}
.nv-village-strip .nv-hivemind-header {
  display: none; /* "Village comparison" header is redundant in primary view. */
}
.nv-village-strip .nv-hivemind-grid {
  display: flex;
  gap: 8px;
  flex-wrap: nowrap;
}
.nv-village-strip .nv-hivemind-card {
  flex: 0 0 200px;
  min-width: 200px;
  padding: 8px 10px;
}
.nv-village-strip .nv-hivemind-card-arch {
  font-size: 10.5px;
}
.nv-village-strip .nv-hivemind-adapt {
  font-size: 18px;
}

/* Explicitly prevent scrollbars from appearing on the Phaser canvas host. */
.nv-map-host { overflow: hidden; }
.nv-map-host canvas { display: block; }

/* The map host fills the remaining space below the village strip. */
.nv-map-host {
  flex: 1 1 0;
  position: relative;
  min-height: 0;
}
.nv-weather-effects {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 10;
}

/* Floating Phaser-root inner container used by Phaser for its canvas. */
.nv-shell-area-map > #game-root {
  position: absolute;
  inset: 0;
}

/* =====================================================================
   HUD — top bar. Daylight/seasonal accent bar underneath.
   ===================================================================== */

.nv-hud {
  grid-area: hud;
  position: relative;
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 0 24px;
  border-bottom: 1px solid var(--nv-hair);
  background:
    linear-gradient(180deg, var(--nv-bg-panel) 0%, var(--nv-bg-deep) 100%);
  font-family: var(--nv-font-body);
  font-size: 12px;
  letter-spacing: 0.02em;
}
.nv-hud-brand {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 20px;
  font-weight: 500;
  color: var(--nv-ink);
  letter-spacing: 0.01em;
  padding-right: 8px;
  border-right: 1px solid var(--nv-hair);
}
.nv-hud-clock {
  font-family: var(--nv-font-mono);
  font-size: 12px;
  letter-spacing: 0.04em;
  color: var(--nv-brass-bright);
}
.nv-hud-season-pip {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 6px;
  border-radius: 50%;
  vertical-align: middle;
  background: var(--nv-leaf);
}
.nv-hud-pop {
  color: var(--nv-ink-soft);
  font-variant-numeric: tabular-nums;
}
.nv-hud-pop strong { color: var(--nv-ink); font-weight: 600; }
.nv-hud-weather {
  font-family: var(--nv-font-mono);
  font-size: 11.5px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.03em;
}
.nv-hud-extreme {
  color: var(--nv-storm);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  font-size: 10.5px;
  padding: 3px 8px;
  border: 1px solid var(--nv-storm);
  border-radius: 2px;
  animation: nv-pulse 1.8s ease-in-out infinite;
}
/* v3.x — colour-coded extreme banners. */
.nv-hud-extreme[data-kind="storm"]    { color: var(--nv-storm); border-color: var(--nv-storm); background: rgba(216, 79, 79, 0.08); }
.nv-hud-extreme[data-kind="heatwave"] { color: var(--nv-heat);  border-color: var(--nv-heat);  background: rgba(230, 138, 74, 0.08); }
.nv-hud-extreme[data-kind="frost"]    { color: var(--nv-frost); border-color: var(--nv-frost); background: rgba(125, 180, 205, 0.10); }
.nv-hud-extreme[data-kind="drought"]  { color: #b4843c; border-color: #b4843c; background: rgba(180, 132, 60, 0.10); }
/* "info" kind is the calm post-event "forecast value" banner. */
.nv-hud-extreme[data-kind="info"] {
  color: var(--nv-brass-bright);
  border-color: var(--nv-brass);
  background: rgba(212, 162, 86, 0.08);
  animation: none;
  text-transform: none;
}
@keyframes nv-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}
.nv-hud-tally {
  margin-left: auto;
  color: var(--nv-ink-dim);
  font-size: 11px;
  font-family: var(--nv-font-mono);
}
.nv-hud-end {
  background: transparent;
  color: var(--nv-storm);
  border: 1px solid rgba(216, 79, 79, 0.4);
  padding: 5px 12px;
  font-family: var(--nv-font-body);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.06em;
  border-radius: 2px;
  cursor: pointer;
  transition: background 150ms ease, color 150ms ease;
  margin-left: 8px;
}
.nv-hud-end:hover {
  background: rgba(216, 79, 79, 0.14);
  color: #f0a8a8;
}

/* Seasonal accent strip under the HUD. */
.nv-hud-season-strip {
  position: absolute;
  left: 0; right: 0; bottom: -1px;
  height: 1px;
  background: var(--nv-leaf);
  opacity: 0.6;
  transition: background 600ms ease;
}
.nv-hud[data-season="spring"]  .nv-hud-season-strip { background: var(--nv-leaf); }
.nv-hud[data-season="summer"]  .nv-hud-season-strip { background: var(--nv-sun, #e68a4a); background: var(--nv-heat); }
.nv-hud[data-season="autumn"]  .nv-hud-season-strip { background: var(--nv-copper); }
.nv-hud[data-season="winter"]  .nv-hud-season-strip { background: var(--nv-frost); }

/* =====================================================================
   Rails (roster + dashboard). Collapsible.
   ===================================================================== */

.nv-rail {
  /* Absolute-fill the grid area so the inner flex column has a bounded
     height for .nv-rail-body's flex:1 + overflow-y:auto to kick in.
     Without this the rail collapsed to content height and the scroll
     never activated. */
  position: absolute;
  inset: 0;
  background: var(--nv-bg-panel);
  border-right: 1px solid var(--nv-hair);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.nv-rail.right {
  border-right: none;
  border-left: 1px solid var(--nv-hair);
}

.nv-rail-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--nv-hair);
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 16px;
  color: var(--nv-ink);
  letter-spacing: 0.02em;
}

.nv-rail-collapse {
  margin-left: auto;
  background: transparent;
  border: 1px solid var(--nv-hair);
  color: var(--nv-ink-dim);
  width: 22px;
  height: 22px;
  cursor: pointer;
  font-family: var(--nv-font-mono);
  font-size: 12px;
  line-height: 1;
  padding: 0;
  border-radius: 2px;
  transition: color 150ms ease, border-color 150ms ease;
}
.nv-rail-collapse:hover {
  color: var(--nv-brass);
  border-color: var(--nv-hair-warm);
}

.nv-shell.left-collapsed .nv-shell-area-roster .nv-rail-body { display: none; }
.nv-shell.left-collapsed .nv-shell-area-roster .nv-rail-header {
  padding: 12px 0;
  justify-content: center;
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  border-bottom: none;
}
.nv-shell.left-collapsed .nv-shell-area-roster .nv-rail-collapse {
  margin: 0;
  writing-mode: horizontal-tb;
  transform: rotate(0);
}

.nv-shell.right-collapsed .nv-shell-area-dashboard .nv-rail-body { display: none; }
.nv-shell.right-collapsed .nv-shell-area-dashboard .nv-rail-header {
  padding: 12px 0;
  justify-content: center;
  writing-mode: vertical-rl;
  border-bottom: none;
}
.nv-shell.right-collapsed .nv-shell-area-dashboard .nv-rail-collapse {
  margin: 0;
  writing-mode: horizontal-tb;
}

.nv-rail-body {
  flex: 1;
  overflow-y: auto;
  padding: 0;
}

/* Brass scrollbar styling — applied broadly so no panel falls back to
   the system chrome. Firefox uses scrollbar-width/scrollbar-color;
   Webkit uses ::-webkit-scrollbar. Both are supported here. */
.nv-shell, .nv-shell *, .nv-gameover-scrim, .nv-gameover-scrim *,
.nv-hub-scrim, .nv-hub-scrim *, .nv-start-scrim, .nv-start-scrim * {
  scrollbar-width: thin;
  scrollbar-color: rgba(212, 162, 86, 0.4) transparent;
}
.nv-shell ::-webkit-scrollbar,
.nv-gameover-scrim ::-webkit-scrollbar,
.nv-hub-scrim ::-webkit-scrollbar,
.nv-start-scrim ::-webkit-scrollbar { width: 8px; height: 8px; }
.nv-shell ::-webkit-scrollbar-track,
.nv-gameover-scrim ::-webkit-scrollbar-track,
.nv-hub-scrim ::-webkit-scrollbar-track,
.nv-start-scrim ::-webkit-scrollbar-track { background: transparent; }
.nv-shell ::-webkit-scrollbar-thumb,
.nv-gameover-scrim ::-webkit-scrollbar-thumb,
.nv-hub-scrim ::-webkit-scrollbar-thumb,
.nv-start-scrim ::-webkit-scrollbar-thumb {
  background: rgba(212, 162, 86, 0.35);
  border-radius: 2px;
}
.nv-shell ::-webkit-scrollbar-thumb:hover,
.nv-gameover-scrim ::-webkit-scrollbar-thumb:hover,
.nv-hub-scrim ::-webkit-scrollbar-thumb:hover,
.nv-start-scrim ::-webkit-scrollbar-thumb:hover {
  background: rgba(212, 162, 86, 0.6);
}

/* =====================================================================
   Roster (left rail).
   ===================================================================== */

.nv-roster-controls {
  padding: 8px 12px;
  border-bottom: 1px solid var(--nv-hair);
  display: flex;
  gap: 6px;
  font-size: 11px;
}
.nv-roster-sort {
  background: transparent;
  border: 1px solid var(--nv-hair);
  color: var(--nv-ink-dim);
  padding: 3px 7px;
  font-family: var(--nv-font-body);
  font-size: 10.5px;
  cursor: pointer;
  border-radius: 2px;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}
.nv-roster-sort:hover { color: var(--nv-ink); border-color: var(--nv-hair-warm); }
.nv-roster-sort.active { color: var(--nv-brass); border-color: var(--nv-brass); }

.nv-roster-tabs {
  display: flex;
  gap: 0;
  border-bottom: 1px solid var(--nv-hair);
}
.nv-roster-tabs button {
  flex: 1;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--nv-ink-dim);
  padding: 10px 8px;
  font-family: var(--nv-font-body);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  cursor: pointer;
  transition: color 150ms ease, border-color 150ms ease;
}
.nv-roster-tabs button:hover { color: var(--nv-ink); }
.nv-roster-tabs button.active {
  color: var(--nv-brass-bright);
  border-bottom-color: var(--nv-brass);
}

.nv-roster-list { padding: 6px 0; }

.nv-roster-row {
  display: grid;
  grid-template-columns: 28px 1fr auto;
  gap: 10px;
  align-items: center;
  padding: 8px 14px;
  cursor: pointer;
  border-left: 2px solid transparent;
  transition: background 120ms ease, border-color 120ms ease;
}
.nv-roster-row:hover { background: rgba(212, 162, 86, 0.05); }
.nv-roster-row.selected {
  background: rgba(212, 162, 86, 0.1);
  border-left-color: var(--nv-brass);
}
.nv-roster-row.dead { opacity: 0.45; }
.nv-roster-row.dead .nv-roster-icon { color: var(--nv-ink-mute); }

.nv-roster-icon {
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--nv-hair-warm);
  border-radius: 2px;
  color: var(--nv-ink);
  background: var(--nv-bg-raised);
}
.nv-roster-icon svg { display: block; }
.nv-roster-icon.alive { border-color: rgba(138, 167, 122, 0.5); }
.nv-roster-body { min-width: 0; }
.nv-roster-title {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--nv-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nv-roster-sub {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.02em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nv-roster-meta {
  font-family: var(--nv-font-mono);
  font-size: 10px;
  color: var(--nv-ink-dim);
  text-align: right;
  white-space: nowrap;
}

.nv-roster-empty {
  padding: 32px 18px;
  text-align: center;
  color: var(--nv-ink-dim);
  font-style: italic;
  font-family: var(--nv-font-display);
  font-size: 13px;
}

.nv-building-condition {
  font-family: var(--nv-font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
  padding: 1px 6px;
  border-radius: 8px;
  border: 1px solid currentColor;
}
.nv-cond-good { color: var(--nv-leaf); }
.nv-cond-fair { color: var(--nv-brass); }
.nv-cond-bad { color: var(--nv-storm); }

.nv-roster-role {
  font-family: var(--nv-font-mono);
  font-size: 9.5px;
  letter-spacing: 0.04em;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Inspector role block — sits under the personality blurb. */
.nv-role-block {
  margin: 10px 0 6px;
  padding: 10px 12px;
  border: 1px solid rgba(212, 162, 86, 0.18);
  border-radius: 4px;
  background: rgba(212, 162, 86, 0.05);
}
.nv-role-badge {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-family: var(--nv-font-display);
  font-size: 16px;
  font-style: italic;
  letter-spacing: 0.01em;
}
.nv-role-glyph {
  font-size: 18px;
  font-style: normal;
}
.nv-role-name { font-weight: 500; }
.nv-role-desc {
  margin-top: 2px;
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 12px;
  color: var(--nv-ink-dim);
}
.nv-role-bar {
  display: flex;
  height: 6px;
  margin-top: 8px;
  border-radius: 2px;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.25);
}
.nv-role-bar > span { display: block; min-width: 1px; }

/* Tech-celebration overlay (v3.x — global, three depths, observatory). */
.nv-tech-celebration-scrim {
  position: fixed;
  inset: 0;
  background: var(--nv-bg-overlay);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1100;
  animation: nv-celeb-fade 220ms ease;
}
@keyframes nv-celeb-fade {
  from { opacity: 0; }
  to   { opacity: 1; }
}
.nv-tech-celebration-panel {
  width: min(560px, 92vw);
  max-height: 88vh;
  overflow-y: auto;
  background: var(--nv-bg-panel);
  border: 1px solid var(--nv-brass);
  border-radius: 3px;
  padding: 30px 36px 26px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  box-shadow: 0 10px 50px rgba(0, 0, 0, 0.6);
  /* Brass-themed scrollbar (overrides system chrome). */
  scrollbar-width: thin;
  scrollbar-color: rgba(212, 162, 86, 0.4) transparent;
}
.nv-tech-celebration-panel::-webkit-scrollbar { width: 6px; }
.nv-tech-celebration-panel::-webkit-scrollbar-track { background: transparent; }
.nv-tech-celebration-panel::-webkit-scrollbar-thumb {
  background: rgba(212, 162, 86, 0.4);
  border-radius: 3px;
}
.nv-tech-celebration-eyebrow {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--nv-brass);
  text-align: center;
}
.nv-tech-celebration-illustration {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 18px;
  margin: 4px 0;
  filter: drop-shadow(0 2px 6px rgba(212, 162, 86, 0.25));
}
.nv-tech-celebration-illustration-img {
  width: 96px;
  height: 96px;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}
.nv-tech-celebration-title {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 32px;
  font-weight: 500;
  letter-spacing: 0.01em;
  color: var(--nv-ink);
  text-align: center;
  margin: 0;
}
.nv-tech-celebration-flavour {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 15px;
  text-align: center;
  color: var(--nv-ink-soft);
  line-height: 1.5;
}
.nv-tech-celebration-body {
  font-family: var(--nv-font-body);
  font-size: 13px;
  line-height: 1.6;
  color: var(--nv-ink);
  background: rgba(212, 162, 86, 0.05);
  border-left: 2px solid var(--nv-brass);
  padding: 12px 16px;
  margin-top: 4px;
}
.nv-tech-celebration-skill {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-family: var(--nv-font-mono);
  font-size: 11px;
  color: var(--nv-ink-soft);
  margin-top: 4px;
}
.nv-tech-celebration-skill .lbl {
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--nv-ink-dim);
  font-size: 10px;
}
.nv-tech-celebration-skill .from {
  color: var(--nv-ink-soft);
}
.nv-tech-celebration-skill .arr {
  color: var(--nv-brass);
  font-size: 14px;
  font-weight: 700;
}
.nv-tech-celebration-skill .to {
  color: var(--nv-brass-bright);
  font-weight: 600;
}
.nv-tech-celebration-learnmore {
  margin-top: 4px;
  border-top: 1px solid var(--nv-hair);
  padding-top: 10px;
}
.nv-tech-celebration-learnmore summary {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 13px;
  color: var(--nv-brass);
  cursor: pointer;
  letter-spacing: 0.01em;
  padding: 4px 0;
  list-style: none;
}
.nv-tech-celebration-learnmore summary::before {
  content: '✦ ';
}
.nv-tech-celebration-learnmore[open] summary::before {
  content: '✦ ';
}
.nv-tech-celebration-learnmore-body {
  font-family: var(--nv-font-body);
  font-size: 12px;
  line-height: 1.6;
  color: var(--nv-ink-soft);
  padding: 8px 0;
}
.nv-tech-celebration-resume {
  align-self: center;
  margin-top: 10px;
  background: transparent;
  border: 1px solid var(--nv-brass);
  color: var(--nv-brass-bright);
  padding: 9px 28px;
  font-family: var(--nv-font-body);
  font-size: 12px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  cursor: pointer;
  border-radius: 2px;
  transition: color 150ms ease, background 150ms ease;
}
.nv-tech-celebration-resume:hover {
  background: var(--nv-brass);
  color: #0a0d17;
}

/* ─────────────────────────────────────────────────────────────────────
 * Scenario summary overlay — end-of-run narrative + per-village stats.
 * ───────────────────────────────────────────────────────────────────── */
.nv-summary-scrim {
  position: fixed;
  inset: 0;
  z-index: 1800;
  background: rgba(8, 10, 19, 0.85);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 60px 24px;
  overflow-y: auto;
  backdrop-filter: blur(6px);
}
.nv-summary-panel {
  width: 100%;
  max-width: 720px;
  background: #11141f;
  border: 1px solid var(--nv-brass);
  border-radius: 3px;
  padding: 28px 32px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.nv-summary-eyebrow {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--nv-brass);
}
.nv-summary-title {
  font-family: var(--nv-font-display);
  font-size: 26px;
  color: var(--nv-brass-bright);
  margin: 0;
  font-style: italic;
}
.nv-summary-narrative {
  font-family: var(--nv-font-display);
  font-size: 15px;
  line-height: 1.6;
  color: var(--nv-ink);
  margin: 0;
  padding: 14px 16px;
  background: rgba(170, 132, 64, 0.06);
  border-left: 3px solid var(--nv-brass);
  border-radius: 2px;
}
.nv-summary-stats-header {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--nv-ink-dim);
  text-transform: uppercase;
  margin-top: 6px;
}
.nv-summary-stats {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--nv-font-body);
  font-size: 12px;
}
.nv-summary-stats th {
  text-align: left;
  font-family: var(--nv-font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--nv-ink-dim);
  padding: 4px 8px;
  border-bottom: 1px solid rgba(170, 132, 64, 0.18);
  font-weight: 400;
}
.nv-summary-stats td {
  padding: 6px 8px;
  border-bottom: 1px solid rgba(170, 132, 64, 0.08);
  color: var(--nv-ink);
}
.nv-summary-stat-sigil {
  width: 26px;
  vertical-align: middle;
}
.nv-summary-stat-arch {
  font-family: var(--nv-font-display);
  font-style: italic;
  color: var(--nv-brass-bright);
}
.nv-summary-delta-up    { color: #9bc27a; font-family: var(--nv-font-mono); }
.nv-summary-delta-flat  { color: var(--nv-ink-dim); font-family: var(--nv-font-mono); }
.nv-summary-delta-down  { color: #d96a6a; font-family: var(--nv-font-mono); }
.nv-summary-actions {
  display: flex;
  gap: 10px;
  margin-top: 12px;
  flex-wrap: wrap;
}
.nv-summary-btn {
  background: transparent;
  border: 1px solid var(--nv-brass);
  color: var(--nv-brass-bright);
  padding: 7px 16px;
  font-family: var(--nv-font-body);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  cursor: pointer;
  border-radius: 2px;
  text-decoration: none;
  transition: color 150ms ease, background 150ms ease;
}
.nv-summary-btn:hover {
  background: var(--nv-brass);
  color: #0a0d17;
}
.nv-summary-btn-primary {
  background: rgba(170, 132, 64, 0.16);
}
.nv-summary-btn-quiet {
  border-color: rgba(170, 132, 64, 0.35);
  color: var(--nv-ink-soft);
  margin-left: auto;
}

/* "Fast-forwarding…" overlay during Skip-to-end. */
.nv-ff-scrim {
  position: fixed;
  inset: 0;
  z-index: 1700;
  background: rgba(8, 10, 19, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 14px;
}
.nv-ff-title {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 22px;
  color: var(--nv-brass-bright);
}
.nv-ff-progress {
  font-family: var(--nv-font-mono);
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--nv-ink-soft);
}

/* ─────────────────────────────────────────────────────────────────────
 * Lab tab — v2 experimental configurator on the start screen. Architecture
 * toggle cards + stress profile cards + run controls.
 * ───────────────────────────────────────────────────────────────────── */
.nv-lab {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 10px 4px 20px;
  max-width: 760px;
  margin: 0 auto;
}
.nv-lab-intro {
  text-align: center;
  margin-bottom: 4px;
}
.nv-lab-eyebrow {
  font-family: var(--nv-font-mono);
  font-size: 10px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--nv-ink-dim);
  margin-bottom: 4px;
}
.nv-lab-lede {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 16px;
  color: var(--nv-ink-soft);
  line-height: 1.45;
}
.nv-lab-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.nv-lab-section-header {
  font-family: var(--nv-font-display);
  font-size: 15px;
  color: var(--nv-brass-bright);
  margin: 0;
  font-weight: 500;
  font-style: italic;
}
.nv-lab-section-sub {
  font-family: var(--nv-font-body);
  font-size: 11.5px;
  color: var(--nv-ink-dim);
  margin: 0 0 4px;
}
.nv-lab-arch-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 8px;
}
.nv-lab-arch-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid rgba(170, 132, 64, 0.25);
  border-radius: 2px;
  cursor: pointer;
  text-align: left;
  font-family: var(--nv-font-body);
  transition: border-color 120ms ease, opacity 120ms ease;
}
.nv-lab-arch-card[data-enabled="false"] {
  opacity: 0.32;
  filter: grayscale(0.6);
}
.nv-lab-arch-card:hover {
  border-color: var(--nv-brass-bright);
}
.nv-lab-arch-sigil {
  flex-shrink: 0;
}
.nv-lab-arch-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.nv-lab-arch-name {
  font-family: var(--nv-font-display);
  font-size: 13px;
  color: var(--nv-brass-bright);
}
.nv-lab-arch-tag {
  font-family: var(--nv-font-body);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
  line-height: 1.3;
}
.nv-lab-pop-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.nv-lab-pop-slider {
  flex: 1;
  accent-color: var(--nv-brass);
}
.nv-lab-pop-label {
  font-family: var(--nv-font-mono);
  font-size: 11px;
  color: var(--nv-brass-bright);
  letter-spacing: 0.04em;
  min-width: 110px;
  text-align: right;
}
.nv-lab-profile-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 8px;
}
.nv-lab-profile-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid rgba(170, 132, 64, 0.25);
  border-radius: 2px;
  background: rgba(170, 132, 64, 0.04);
  cursor: pointer;
  text-align: left;
  font-family: var(--nv-font-body);
  transition: border-color 120ms ease, background 120ms ease;
}
.nv-lab-profile-card:hover {
  border-color: var(--nv-brass);
  background: rgba(170, 132, 64, 0.10);
}
.nv-lab-profile-card.active {
  border-color: var(--nv-brass-bright);
  background: rgba(170, 132, 64, 0.18);
}
.nv-lab-profile-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.nv-lab-profile-name {
  font-family: var(--nv-font-display);
  font-size: 13px;
  color: var(--nv-brass-bright);
  font-style: italic;
}
.nv-lab-profile-intensity {
  font-family: var(--nv-font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
  color: var(--nv-brass);
}
.nv-lab-profile-blurb {
  font-family: var(--nv-font-body);
  font-size: 11.5px;
  color: var(--nv-ink-soft);
  line-height: 1.4;
}
.nv-lab-profile-highlights {
  list-style: none;
  padding: 0;
  margin: 4px 0 0;
  font-family: var(--nv-font-mono);
  font-size: 10px;
  color: var(--nv-ink-dim);
  line-height: 1.5;
}
.nv-lab-profile-highlights li::before {
  content: '· ';
  color: var(--nv-brass);
}
.nv-lab-run-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px solid rgba(170, 132, 64, 0.15);
}
.nv-lab-seed-note {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
}
.nv-lab-reseed-btn {
  background: transparent;
  border: 1px solid rgba(170, 132, 64, 0.30);
  color: var(--nv-ink-soft);
  padding: 3px 8px;
  font-family: var(--nv-font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
  cursor: pointer;
  border-radius: 2px;
}
.nv-lab-reseed-btn:hover {
  border-color: var(--nv-brass);
  color: var(--nv-brass);
}
.nv-lab-run-btn {
  margin-left: auto;
  background: transparent;
  border: 1px solid var(--nv-brass);
  color: var(--nv-brass-bright);
  padding: 9px 22px;
  font-family: var(--nv-font-body);
  font-size: 12px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  cursor: pointer;
  border-radius: 2px;
  transition: color 150ms ease, background 150ms ease;
}
.nv-lab-run-btn:hover {
  background: var(--nv-brass);
  color: #0a0d17;
}
.nv-lab-world-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}
.nv-lab-world-label {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  letter-spacing: 0.06em;
  color: var(--nv-ink-dim);
  text-transform: uppercase;
  margin-right: 6px;
}
.nv-lab-world-btn {
  background: transparent;
  border: 1px solid rgba(170, 132, 64, 0.25);
  color: var(--nv-ink-soft);
  padding: 3px 10px;
  font-family: var(--nv-font-body);
  font-size: 11px;
  cursor: pointer;
  border-radius: 2px;
}
.nv-lab-world-btn.active {
  border-color: var(--nv-brass);
  color: var(--nv-brass-bright);
  background: rgba(170, 132, 64, 0.10);
}

/* Researcher-view toggle — top-of-dashboard switch that hides power-user
 * panels by default. R3a sandbox simplification. */
.nv-researcher-toggle-row {
  display: flex;
  justify-content: flex-end;
  padding: 4px 8px 8px;
  border-bottom: 1px solid rgba(170, 132, 64, 0.15);
  margin-bottom: 6px;
}
.nv-researcher-toggle {
  background: transparent;
  border: 1px solid rgba(170, 132, 64, 0.4);
  color: var(--nv-ink-soft);
  padding: 4px 10px;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
  border-radius: 2px;
  transition: color 120ms ease, border-color 120ms ease, background 120ms ease;
}
.nv-researcher-toggle:hover {
  border-color: var(--nv-brass-bright);
  color: var(--nv-brass-bright);
}
.nv-researcher-toggle[data-state="on"] {
  background: rgba(170, 132, 64, 0.12);
  border-color: var(--nv-brass);
  color: var(--nv-brass-bright);
}
.nv-researcher-divider {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 12px;
  color: var(--nv-ink-dim);
  text-align: center;
  padding: 12px 0 6px;
  border-top: 1px dashed rgba(170, 132, 64, 0.25);
  margin-top: 6px;
  letter-spacing: 0.06em;
}
/* Hide researcher-only sections by default; reveal when the toggle is on. */
.nv-dashboard:not(.nv-researcher-on) .nv-researcher-only {
  display: none !important;
}

/* Goal picker — shown after the celebration in player-choice mode, and on
 * its own as the persistent "Pick the village's focus" prompt at game
 * start (driven by ResearchPanel). */
.nv-goal-picker {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid rgba(170, 132, 64, 0.25);
}
.nv-goal-picker-title {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 15px;
  color: var(--nv-brass-bright);
  text-align: center;
  margin-bottom: 4px;
}
.nv-goal-picker-subtitle {
  font-family: var(--nv-font-body);
  font-size: 11px;
  color: var(--nv-ink-dim);
  text-align: center;
  margin-bottom: 8px;
  letter-spacing: 0.04em;
}
.nv-goal-choice {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 12px;
  background: rgba(170, 132, 64, 0.06);
  border: 1px solid rgba(170, 132, 64, 0.35);
  border-radius: 2px;
  cursor: pointer;
  text-align: left;
  font-family: var(--nv-font-body);
  color: var(--nv-ink);
  transition: background 120ms ease, border-color 120ms ease;
}
.nv-goal-choice:hover {
  background: rgba(170, 132, 64, 0.15);
  border-color: var(--nv-brass-bright);
}
.nv-goal-choice-name {
  font-family: var(--nv-font-display);
  font-size: 14px;
  color: var(--nv-brass-bright);
  letter-spacing: 0.01em;
}
.nv-goal-choice-meta {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.04em;
}
.nv-goal-choice-flavour {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 11.5px;
  color: var(--nv-ink-soft);
  margin-top: 1px;
}
.nv-goal-defer {
  align-self: center;
  background: transparent;
  border: 1px dashed rgba(170, 132, 64, 0.4);
  color: var(--nv-ink-dim);
  padding: 5px 14px;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  letter-spacing: 0.06em;
  cursor: pointer;
  border-radius: 2px;
  margin-top: 4px;
}
.nv-goal-defer:hover {
  color: var(--nv-brass);
  border-color: var(--nv-brass);
}

/* Dashboard seasonal skill panel — historical per-season summary. */
.nv-seasonal-panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0 6px;
}
.nv-seasonal-intro {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 11.5px;
  color: var(--nv-ink-dim);
}
.nv-seasonal-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
}
.nv-seasonal-table th {
  text-align: left;
  color: var(--nv-ink-dim);
  text-transform: uppercase;
  font-size: 9px;
  letter-spacing: 0.08em;
  border-bottom: 1px solid var(--nv-hair);
  padding: 4px 6px;
}
.nv-seasonal-table td {
  padding: 4px 6px;
  border-bottom: 1px solid rgba(212, 162, 86, 0.08);
  color: var(--nv-ink-soft);
}
.nv-seasonal-table td.num {
  color: var(--nv-brass-bright);
  font-weight: 600;
  text-align: right;
}
.nv-seasonal-table td.empty {
  color: var(--nv-ink-dim);
  font-style: italic;
}

/* Dashboard brain radar — pentagon SVG comparing brain types. */
.nv-brain-radar {
  display: flex;
  gap: 14px;
  align-items: center;
  margin-bottom: 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--nv-hair);
}
.nv-radar-svg {
  flex: 0 0 auto;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.4));
}
.nv-radar-polygon {
  transition: fill-opacity 240ms ease;
}
.nv-radar-polygon:hover { fill-opacity: 0.32 !important; }
.nv-radar-legend {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-soft);
}
.nv-radar-legend-row {
  display: grid;
  grid-template-columns: 12px 1fr auto;
  gap: 8px;
  align-items: center;
  white-space: nowrap;
}
.nv-radar-legend-row .swatch {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  border: 1px solid rgba(0, 0, 0, 0.4);
}
.nv-radar-legend-row .label { color: var(--nv-ink); }
.nv-radar-legend-row .meta { color: var(--nv-ink-dim); }

/* Dashboard "Forecast skill" panel — composite as the headline number. */
.nv-forecast-panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0 6px;
}
.nv-forecast-headline {
  display: flex;
  align-items: baseline;
  gap: 12px;
  border: 1px solid rgba(212, 162, 86, 0.20);
  border-radius: 3px;
  background: rgba(212, 162, 86, 0.05);
  padding: 12px 14px;
}
.nv-forecast-composite {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 38px;
  line-height: 1;
  color: var(--nv-brass-bright);
  text-shadow: 0 1px 4px rgba(212, 162, 86, 0.3);
  letter-spacing: 0.01em;
}
.nv-forecast-support {
  font-family: var(--nv-font-mono);
  font-size: 11px;
  color: var(--nv-ink-soft);
  letter-spacing: 0.04em;
}
.nv-forecast-breakdown {
  font-family: var(--nv-font-display);
  font-style: italic;
}
.nv-forecast-breakdown summary {
  cursor: pointer;
  font-size: 12px;
  color: var(--nv-brass);
  padding: 4px 0;
  list-style: none;
}
.nv-forecast-breakdown summary::before { content: '✦ '; }
.nv-forecast-breakdown-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 4px 0;
}
.nv-forecast-row {
  display: flex;
  justify-content: space-between;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  font-style: normal;
  color: var(--nv-ink-soft);
  letter-spacing: 0.03em;
}
.nv-forecast-row .lbl { color: var(--nv-ink-dim); }
.nv-forecast-row .val { color: var(--nv-ink); }

/* Dashboard "Research progress" panel. */
.nv-research-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 0 6px;
}
.nv-research-block {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 12px;
  border: 1px solid rgba(212, 162, 86, 0.2);
  border-radius: 3px;
  background: rgba(212, 162, 86, 0.04);
}
.nv-research-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-family: var(--nv-font-display);
  font-style: italic;
  letter-spacing: 0.01em;
}
.nv-research-name {
  font-size: 14px;
  color: var(--nv-ink);
}
.nv-research-total {
  font-family: var(--nv-font-mono);
  font-style: normal;
  font-size: 10.5px;
  color: var(--nv-brass);
  letter-spacing: 0.04em;
}
.nv-research-goal {
  font-family: var(--nv-font-body);
  font-size: 11.5px;
  color: var(--nv-ink-soft);
}
.nv-research-bar {
  height: 6px;
  background: rgba(0, 0, 0, 0.35);
  border-radius: 2px;
  overflow: hidden;
  border: 1px solid rgba(212, 162, 86, 0.18);
}
.nv-research-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--nv-brass) 0%, var(--nv-brass-bright) 100%);
  transition: width 240ms ease;
}
.nv-research-num {
  font-family: var(--nv-font-mono);
  font-size: 10px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.03em;
  text-align: right;
}

/* Dashboard "Village roles" pie panel. */
.nv-roles-panel { padding: 6px 0; }
.nv-roles-note {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 12px;
  color: var(--nv-ink-dim);
  margin-bottom: 8px;
}
.nv-roles-layout {
  display: flex;
  align-items: center;
  gap: 14px;
}
.nv-roles-pie {
  flex: 0 0 auto;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.4));
}
.nv-roles-legend {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr;
  gap: 4px;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
}
.nv-roles-legend-row {
  display: grid;
  grid-template-columns: 12px 1fr auto;
  gap: 8px;
  align-items: center;
  white-space: nowrap;
}
.nv-roles-legend-row .swatch {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  border: 1px solid rgba(0, 0, 0, 0.4);
}
.nv-roles-legend-row .label {
  color: var(--nv-ink);
  letter-spacing: 0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nv-roles-legend-row .pct { color: var(--nv-brass); }

/* =====================================================================
   Dashboard (right rail). Contains analytics, brain inspector, brain
   comparison — all stacked.
   ===================================================================== */

.nv-dashboard {
  display: flex;
  flex-direction: column;
}

.nv-dashboard-section {
  border-bottom: 1px solid var(--nv-hair);
  padding: 12px 16px;
}
.nv-dashboard-section:last-child { border-bottom: none; }
.nv-dashboard-section h2 {
  font-family: var(--nv-font-body);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--nv-ink-dim);
  margin: 0 0 8px;
}

/* =====================================================================
   Speed controls — docked into the HUD.
   ===================================================================== */

.nv-speed {
  display: flex;
  gap: 4px;
  align-items: center;
  padding: 4px 0;
}
.nv-speed button {
  background: transparent;
  color: var(--nv-ink-dim);
  border: 1px solid var(--nv-hair);
  border-radius: 2px;
  padding: 5px 10px;
  cursor: pointer;
  font-family: var(--nv-font-mono);
  font-size: 11px;
  letter-spacing: 0.04em;
  transition: color 150ms ease, border-color 150ms ease;
}
.nv-speed button:hover {
  color: var(--nv-ink);
  border-color: var(--nv-hair-warm);
}
.nv-speed button.active {
  color: var(--nv-bg-deep);
  background: var(--nv-brass);
  border-color: var(--nv-brass);
}

/* =====================================================================
   Status bar (bottom).
   ===================================================================== */

.nv-status {
  grid-area: status;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 16px;
  background: var(--nv-bg-panel);
  border-top: 1px solid var(--nv-hair);
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.03em;
}
.nv-status-divider {
  color: var(--nv-ink-mute);
}

/* =====================================================================
   Toolbar (map corner).
   ===================================================================== */

.nv-toolbar {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  gap: 4px;
  padding: 4px;
  background: var(--nv-bg-overlay);
  border: 1px solid var(--nv-hair);
  backdrop-filter: blur(6px);
  z-index: 20;
  border-radius: 2px;
}
.nv-toolbar button {
  background: transparent;
  color: var(--nv-ink-soft);
  border: 1px solid transparent;
  padding: 6px 12px;
  font-family: var(--nv-font-body);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.05em;
  cursor: pointer;
  border-radius: 2px;
  transition: color 150ms ease, background 150ms ease, border-color 150ms ease;
}
.nv-toolbar button:hover {
  color: var(--nv-ink);
  background: rgba(212, 162, 86, 0.08);
}
.nv-toolbar button.active {
  color: var(--nv-brass-bright);
  border-color: var(--nv-hair-warm);
  background: rgba(212, 162, 86, 0.12);
}
.nv-toolbar button.danger {
  color: var(--nv-storm);
  border-color: rgba(216, 79, 79, 0.35);
}
.nv-toolbar button.danger:hover {
  background: rgba(216, 79, 79, 0.12);
}

/* =====================================================================
   Agent inspector — inside dashboard rail now.
   ===================================================================== */

.nv-inspector {
  position: relative; /* anchors the absolutely-positioned close button */
  padding-top: 6px;    /* avoid the close button overlapping the h1 */
}
.nv-personality {
  margin-top: 8px;
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 13px;
  color: var(--nv-brass-bright);
  line-height: 1.4;
  border-left: 2px solid var(--nv-hair-warm);
  padding: 4px 8px;
}

.nv-inspector .subtitle {
  opacity: 0.7;
  font-size: 11px;
  margin-bottom: 8px;
  font-style: italic;
  font-family: var(--nv-font-display);
  color: var(--nv-ink-soft);
}
.nv-inspector h1 {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 20px;
  font-weight: 500;
  margin: 0;
  color: var(--nv-ink);
  letter-spacing: 0.01em;
}

.nv-need-row {
  display: grid;
  grid-template-columns: 64px 1fr 44px;
  align-items: center;
  gap: 8px;
  margin: 4px 0;
  font-size: 11px;
}
.nv-need-row .bar {
  height: 6px;
  background: rgba(232, 221, 199, 0.06);
  border-radius: 1px;
  overflow: hidden;
}
.nv-need-row .bar-fill {
  height: 100%;
  transition: width 200ms ease;
}
.nv-need-row span:last-child {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
  text-align: right;
}

.nv-trait-grid {
  display: grid;
  grid-template-columns: auto auto;
  column-gap: 16px;
  row-gap: 3px;
  font-size: 11px;
  margin-top: 6px;
  font-family: var(--nv-font-mono);
}
.nv-trait-grid .label { color: var(--nv-ink-dim); letter-spacing: 0.03em; }

.nv-brain-meta {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
  margin-top: 4px;
  letter-spacing: 0.02em;
}

/* v3.x/spatial/7 — three-layer brain inspector.
   Vibe layer: the one-line brain-voiced summary at the top of the brain
   panel. Cormorant italic, brass accent for the confidence percentage,
   plus a thin confidence bar below. */
.nv-brain-vibe {
  font-family: var(--nv-font-display);
  font-size: 14px;
  line-height: 1.35;
  color: var(--nv-ink);
  margin-top: 4px;
  margin-bottom: 4px;
}
.nv-brain-vibe em {
  font-style: italic;
}
.nv-brain-conf {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-brass);
  letter-spacing: 0.05em;
  margin-left: 4px;
}
.nv-brain-confbar {
  height: 3px;
  background: rgba(232, 221, 199, 0.08);
  border-radius: 1px;
  overflow: hidden;
  margin-bottom: 6px;
}
.nv-brain-confbar-fill {
  height: 100%;
  background: linear-gradient(to right, rgba(200, 162, 102, 0.4), var(--nv-brass));
  transition: width 240ms ease;
}

/* Internals layer: collapsible disclosure wrapping the raw Q-table / MLP /
   policy probability views. Closed by default so non-ML viewers don't
   meet a wall of weights on first inspection. */
.nv-brain-internals {
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px solid rgba(232, 221, 199, 0.08);
}
.nv-brain-internals > summary {
  cursor: pointer;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.05em;
  user-select: none;
  margin-bottom: 4px;
}
.nv-brain-internals[open] > summary {
  color: var(--nv-brass);
}
.nv-brain-internals-body {
  padding-left: 4px;
}

/* HiveMind petri-dish view — one card per community in a stacked grid.
   The headline visual for the cross-village comparison. */
.nv-hivemind { margin-top: 6px; }
.nv-hivemind-header {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 13px;
  color: var(--nv-ink);
  margin-bottom: 6px;
  letter-spacing: 0.02em;
}
.nv-hivemind-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 8px;
}
.nv-hivemind-card {
  padding: 8px 10px;
  background: rgba(232, 221, 199, 0.04);
  border: 1px solid var(--nv-hair);
  border-left: 2px solid var(--nv-brass);
  border-radius: 2px;
}
.nv-hivemind-card-header {
  display: flex;
  justify-content: flex-start;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.nv-hivemind-card-sigil {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}
.nv-hivemind-card-pop {
  margin-left: auto;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
}
.nv-hivemind-card-arch {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 11px;
  color: var(--nv-ink-soft);
  margin-bottom: 8px;
  line-height: 1.4;
}
.nv-hivemind-adaptline {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 6px 0 2px;
}
.nv-hivemind-adapt {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 20px;
  font-weight: 500;
}
.nv-hivemind-adapt.up    { color: #9bc27a; }
.nv-hivemind-adapt.flat  { color: var(--nv-ink-dim); }
.nv-hivemind-adapt.down  { color: #d96a6a; }
.nv-hivemind-adapt-sub {
  font-family: var(--nv-font-mono);
  font-size: 9.5px;
  letter-spacing: 0.06em;
  color: var(--nv-ink-dim);
  text-transform: uppercase;
}
.nv-hivemind-skill-secondary {
  font-family: var(--nv-font-body);
  font-size: 12px;
  color: var(--nv-ink-soft);
}

/* Behaviour bars — v2 thought card layer showing what an agent is
 * actually doing recently. Drift between similarly-trained agents is
 * the readable signal under stress. */
.nv-brain-behaviour {
  margin: 10px 0;
  padding: 8px 10px;
  background: rgba(170, 132, 64, 0.04);
  border: 1px solid rgba(170, 132, 64, 0.15);
  border-radius: 2px;
}
.nv-brain-behaviour-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 12px;
  color: var(--nv-brass-bright);
  margin-bottom: 4px;
}
.nv-brain-behaviour-meta {
  font-family: var(--nv-font-mono);
  font-size: 9.5px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.04em;
  font-style: normal;
}
.nv-brain-behaviour-bars {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.nv-brain-behaviour-row {
  display: grid;
  grid-template-columns: 130px 1fr 36px;
  align-items: center;
  gap: 8px;
}
.nv-brain-behaviour-label {
  font-family: var(--nv-font-body);
  font-size: 10.5px;
  color: var(--nv-ink-soft);
}
.nv-brain-behaviour-bar {
  height: 6px;
  background: rgba(170, 132, 64, 0.10);
  border-radius: 3px;
  overflow: hidden;
}
.nv-brain-behaviour-fill {
  height: 100%;
  background: var(--nv-brass);
  transition: width 200ms ease;
}
.nv-brain-behaviour-pct {
  font-family: var(--nv-font-mono);
  font-size: 10px;
  color: var(--nv-ink-dim);
  text-align: right;
}
.nv-hivemind-card-name {
  font-family: var(--nv-font-display);
  font-size: 13px;
  font-style: italic;
  color: var(--nv-ink);
  letter-spacing: 0.02em;
}
.nv-hivemind-card-pop {
  font-family: var(--nv-font-mono);
  font-size: 10px;
  color: var(--nv-ink-dim);
}
.nv-hivemind-tier {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--nv-font-mono);
  font-size: 10px;
  color: var(--nv-ink-soft);
  margin-bottom: 4px;
}
.nv-hivemind-tier-bar {
  flex: 1;
  height: 3px;
  background: rgba(232, 221, 199, 0.08);
  border-radius: 1px;
  overflow: hidden;
}
.nv-hivemind-tier-bar-fill {
  height: 100%;
  background: var(--nv-brass);
  transition: width 240ms ease;
}
.nv-hivemind-skill {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 6px;
}
.nv-hivemind-skill-headline {
  font-family: var(--nv-font-display);
  font-size: 18px;
  color: var(--nv-brass);
  font-style: italic;
  letter-spacing: 0.02em;
}
.nv-hivemind-skill-sub {
  font-family: var(--nv-font-mono);
  font-size: 10px;
  color: var(--nv-ink-dim);
}
.nv-hivemind-spark {
  display: block;
  width: 100%;
  height: 24px;
  margin-top: 2px;
  margin-bottom: 4px;
}
.nv-hivemind-brains {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}
.nv-hivemind-brain-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.3);
}

.nv-brain-list { margin-top: 6px; }
.nv-brain-row {
  display: grid;
  grid-template-columns: 110px 1fr 48px;
  gap: 8px;
  font-size: 10.5px;
  align-items: center;
  margin: 2px 0;
  font-family: var(--nv-font-mono);
}
.nv-brain-row .bar {
  height: 4px;
  background: rgba(232, 221, 199, 0.06);
  overflow: hidden;
  border-radius: 1px;
}
.nv-brain-row .bar-fill { height: 100%; transition: width 150ms ease; }
.nv-brain-row span:last-child {
  text-align: right;
  color: var(--nv-ink-dim);
}

.nv-memory-list {
  margin-top: 8px;
  max-height: 220px;
  overflow-y: auto;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--nv-ink-dim);
  background: rgba(8, 10, 19, 0.6);
  padding: 8px 10px;
  border-left: 1px solid var(--nv-hair-warm);
}
.nv-memory-list .entry { font-variant-numeric: tabular-nums; }
.nv-memory-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-bottom: 6px;
}
.nv-memory-chip {
  background: transparent;
  border: 1px solid var(--nv-hair);
  color: var(--nv-ink-dim);
  font-family: var(--nv-font-body);
  font-size: 9px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 2px;
  cursor: pointer;
  transition: color 140ms ease, border-color 140ms ease, background 140ms ease;
}
.nv-memory-chip:hover {
  color: var(--nv-ink);
  border-color: var(--nv-hair-warm);
}
.nv-memory-chip.active {
  color: var(--nv-bg-deep);
  background: var(--nv-brass);
  border-color: var(--nv-brass);
}
.nv-memory-chip.nv-memory-sort {
  margin-left: auto;
  font-family: var(--nv-font-mono);
}
.nv-memory-entry {
  display: grid;
  grid-template-columns: 10px 1fr;
  gap: 6px;
  align-items: baseline;
  padding: 1px 0;
}
.nv-memory-entry[data-type='reflection'] { color: var(--nv-brass-bright); }
.nv-memory-entry[data-type='summary'] { color: var(--nv-ink-mute); font-style: italic; }
.nv-memory-entry[data-type='prediction'] { color: var(--nv-ink-soft); }
.nv-memory-pip {
  width: 6px;
  height: 6px;
  background: var(--nv-brass);
  border-radius: 50%;
  margin-top: 4px;
}

.nv-skill-row {
  margin-top: 6px;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-soft);
}
/* v3.x/2 — Forecast detail disclosure under composite skill headline. */
.nv-skill-detail {
  margin-top: 4px;
  font-family: var(--nv-font-display);
  font-style: italic;
}
.nv-skill-detail summary {
  cursor: pointer;
  font-size: 11px;
  color: var(--nv-brass);
  padding: 2px 0;
  list-style: none;
}
.nv-skill-detail summary::before { content: '✦ '; }
.nv-skill-detail-body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 4px 0 0 14px;
  font-family: var(--nv-font-mono);
  font-style: normal;
  font-size: 10px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.03em;
}

.nv-close {
  position: absolute;
  top: 8px;
  right: 10px;
  background: none;
  border: none;
  color: var(--nv-ink-dim);
  cursor: pointer;
  font-size: 18px;
  line-height: 1;
  padding: 2px 6px;
}
.nv-close:hover { color: var(--nv-ink); }

/* =====================================================================
   Brain comparison table.
   ===================================================================== */

.nv-compare { }
.nv-compare table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
}
.nv-compare th, .nv-compare td {
  padding: 4px 6px;
  text-align: left;
  border-bottom: 1px solid var(--nv-hair);
  letter-spacing: 0.03em;
}
.nv-compare th {
  color: var(--nv-ink-dim);
  font-weight: 500;
  text-transform: uppercase;
  font-size: 9.5px;
  letter-spacing: 0.08em;
}
.nv-compare td.num { text-align: right; color: var(--nv-ink-soft); font-variant-numeric: tabular-nums; }

/* =====================================================================
   Analytics (dashboard section).
   ===================================================================== */

.nv-analytics-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 6px;
}
.nv-analytics-label {
  font-family: var(--nv-font-body);
  font-size: 10px;
  letter-spacing: 0.08em;
  color: var(--nv-ink-dim);
  text-transform: uppercase;
  flex: 0 0 auto;
}
.nv-analytics-row svg {
  flex: 1;
  height: 28px;
  display: block;
  opacity: 0.9;
}
.nv-sparkline { overflow: visible; }

/* Active spatial weather systems line. A single mono-font readable strip
   under the sparkline that summarises what blob systems are currently in
   play — players don't need to scan the map to know if a storm is around. */
.nv-active-systems {
  margin-top: 6px;
  font-family: var(--nv-font-mono);
  font-size: 11px;
  letter-spacing: 0.02em;
  color: rgba(220, 210, 188, 0.62);
  min-height: 14px;
}
.nv-active-systems:empty { min-height: 0; margin-top: 0; }

/* =====================================================================
   Start screen — atmospheric landing page.
   ===================================================================== */

/* v3.x — fixed-viewport background container. Sits OUTSIDE the scrolling
   scrim so the panel can scroll without revealing black behind. Two
   stacked canvases inside: a parallax ground strip and a cloud layer
   drifting in the opposite direction. */
.nv-start-bg-root {
  position: fixed;
  inset: 0;
  z-index: 1499;
  pointer-events: none;
  background: radial-gradient(
      ellipse at 50% 30%,
      #2a3358 0%,
      #131826 60%,
      #0a0d17 100%
    );
  overflow: hidden;
}
.nv-start-bg-root::after {
  content: "";
  position: absolute;
  inset: 0;
  /* Slightly lighter vignette so the scene reads brighter under the panel. */
  background: radial-gradient(ellipse at center, transparent 35%, rgba(8, 10, 19, 0.42) 100%);
  pointer-events: none;
}

.nv-start-scrim {
  position: fixed;
  inset: 0;
  z-index: 1500;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 40px 20px;
  background: transparent;
  overflow-y: auto;
  overflow-x: hidden;
}

.nv-start-panel {
  position: relative;
  z-index: 2;
  width: 760px;
  max-width: calc(100vw - 40px);
  background: rgba(10, 13, 23, 0.88);
  border: 1px solid var(--nv-hair-warm);
  padding: 36px 44px 28px;
  backdrop-filter: blur(12px);
  box-shadow: 0 40px 80px rgba(0, 0, 0, 0.6);
  margin: auto 0;
}

/* Parallax ground strip — a real canvas redrawn each frame at viewport
   size. Tiles the 4-season strip horizontally so the seasons blend into
   each other as the camera pans. */
.nv-start-ground {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  opacity: 0.92;
  pointer-events: none;
}

/* Drifting cloud layer — opposite-direction motion to the ground at a
   slightly faster rate. Refreshed at ~8 fps. */
.nv-start-clouds {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  opacity: 0.7;
  pointer-events: none;
  mix-blend-mode: screen;
}

/* ---- Three-mode tabs ---- */
.nv-start-tabs {
  display: flex;
  gap: 2px;
  margin-top: 20px;
  margin-bottom: 18px;
  border-bottom: 1px solid var(--nv-hair);
}
.nv-start-tabs button {
  flex: 1;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--nv-ink-dim);
  padding: 10px 14px;
  font-family: var(--nv-font-body);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  cursor: pointer;
  transition: color 150ms ease, border-color 150ms ease;
}
.nv-start-tabs button:hover { color: var(--nv-ink); }
.nv-start-tabs button.active {
  color: var(--nv-brass-bright);
  border-bottom-color: var(--nv-brass);
}

/* ---- Quick Play body ---- */
.nv-start-quick {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  padding: 24px 0 4px;
  text-align: center;
}
.nv-start-quick-pitch {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 15px;
  color: var(--nv-ink-soft);
  max-width: 420px;
  line-height: 1.5;
}
.nv-start-quick-btn {
  background: linear-gradient(180deg, #d4a256, #b88240);
  border: 1px solid var(--nv-brass-bright);
  color: #0a0d17;
  padding: 20px 56px;
  border-radius: 3px;
  cursor: pointer;
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 22px;
  letter-spacing: 0.02em;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4), 0 0 40px rgba(240, 194, 102, 0.18);
  transition: transform 150ms ease, box-shadow 200ms ease;
  position: relative;
}
.nv-start-quick-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5), 0 0 60px rgba(240, 194, 102, 0.32);
}
.nv-start-quick-btn-label { display: block; }
.nv-start-quick-btn-sub {
  display: block;
  font-family: var(--nv-font-body);
  font-style: normal;
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  opacity: 0.55;
  margin-top: 4px;
}

/* ---- Scenario cards ---- */
.nv-start-scenarios {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-top: 8px;
}
@media (max-width: 680px) {
  .nv-start-scenarios { grid-template-columns: 1fr; }
}
.nv-scenario-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 18px;
  border: 1px solid var(--nv-hair);
  border-radius: 2px;
  background: rgba(21, 26, 42, 0.6);
  transition: border-color 150ms ease, background 150ms ease;
}
.nv-scenario-card:hover {
  border-color: var(--nv-hair-warm);
  background: rgba(21, 26, 42, 0.85);
}
.nv-scenario-name {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 17px;
  color: var(--nv-ink);
  letter-spacing: 0.01em;
}
.nv-scenario-desc {
  font-family: var(--nv-font-body);
  font-size: 12px;
  color: var(--nv-ink-soft);
  line-height: 1.5;
}
.nv-scenario-highlights {
  list-style: none;
  margin: 0;
  padding: 6px 0 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.02em;
}
.nv-scenario-highlights li {
  position: relative;
  padding-left: 14px;
}
.nv-scenario-highlights li::before {
  content: '✦';
  position: absolute;
  left: 0;
  top: 0;
  color: var(--nv-brass);
  font-size: 9px;
}
.nv-scenario-watch {
  font-family: var(--nv-font-body);
  font-size: 11.5px;
  color: var(--nv-ink-soft);
  margin-top: 6px;
  padding: 8px 10px;
  background: rgba(170, 132, 64, 0.06);
  border-left: 2px solid rgba(170, 132, 64, 0.4);
  border-radius: 2px;
  line-height: 1.5;
}
.nv-scenario-watch-label {
  font-family: var(--nv-font-mono);
  font-size: 9.5px;
  letter-spacing: 0.12em;
  color: var(--nv-brass);
  text-transform: uppercase;
  margin-right: 6px;
}
.nv-scenario-watch-text {
  font-style: italic;
}
.nv-scenario-btn-row {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 6px;
}
.nv-scenario-btn {
  background: transparent;
  border: 1px solid var(--nv-brass);
  color: var(--nv-brass-bright);
  padding: 6px 16px;
  font-family: var(--nv-font-body);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  cursor: pointer;
  border-radius: 2px;
  transition: color 150ms ease, background 150ms ease;
}
.nv-scenario-btn:hover {
  background: var(--nv-brass);
  color: #0a0d17;
}
.nv-scenario-btn-skip {
  border-color: rgba(170, 132, 64, 0.45);
  color: var(--nv-ink-soft);
}
.nv-scenario-btn-skip:hover {
  background: rgba(170, 132, 64, 0.55);
  color: #0a0d17;
}

/* Two-column config grid so everything fits without scrolling on normal
   viewports; sections flow single-column if the viewport is narrow. */
.nv-start-form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 36px;
  row-gap: 0;
  margin-top: 4px;
}
@media (max-width: 680px) {
  .nv-start-form-grid { grid-template-columns: 1fr; }
  .nv-start-panel { padding: 28px 24px 20px; }
}

/* Decorative compass marks at panel corners. */
.nv-start-panel::before,
.nv-start-panel::after {
  content: "";
  position: absolute;
  width: 18px;
  height: 18px;
  border: 1px solid var(--nv-brass);
}
.nv-start-panel::before {
  top: -1px; left: -1px;
  border-right: none; border-bottom: none;
}
.nv-start-panel::after {
  bottom: -1px; right: -1px;
  border-left: none; border-top: none;
}

.nv-start-eyebrow {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  letter-spacing: 0.3em;
  text-transform: uppercase;
  color: var(--nv-brass);
  margin-bottom: 10px;
}
.nv-start-title {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-weight: 500;
  font-size: 44px;
  line-height: 0.95;
  color: var(--nv-ink);
  margin: 0 0 6px;
  letter-spacing: -0.005em;
}
.nv-start-lede {
  font-family: var(--nv-font-display);
  font-size: 14px;
  line-height: 1.5;
  color: var(--nv-ink-soft);
  margin-bottom: 18px;
  font-style: italic;
  max-width: 540px;
}

.nv-start-section {
  margin-top: 14px;
  border-top: 1px solid var(--nv-hair);
  padding-top: 12px;
}
.nv-start-form-grid .nv-start-section:first-child,
.nv-start-form-grid .nv-start-section:nth-child(2) {
  border-top: none;
  padding-top: 0;
  margin-top: 0;
}
.nv-start-section-title {
  font-family: var(--nv-font-body);
  font-size: 10px;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--nv-ink-dim);
  margin-bottom: 8px;
}

.nv-choice-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.nv-choice-row button {
  background: transparent;
  color: var(--nv-ink-soft);
  border: 1px solid var(--nv-hair);
  padding: 7px 12px;
  font-family: var(--nv-font-body);
  font-size: 12px;
  letter-spacing: 0.02em;
  cursor: pointer;
  border-radius: 2px;
  transition: color 140ms ease, border-color 140ms ease, background 140ms ease;
}
.nv-choice-row button:hover {
  color: var(--nv-ink);
  border-color: var(--nv-hair-warm);
}
.nv-choice-row button.active {
  color: var(--nv-brass-bright);
  border-color: var(--nv-brass);
  background: rgba(212, 162, 86, 0.08);
}

.nv-mix-grid {
  display: grid;
  grid-template-columns: 1fr auto 80px;
  gap: 4px 12px;
  align-items: center;
}
.nv-mix-row {
  display: contents;
}
.nv-mix-label {
  font-family: var(--nv-font-body);
  font-size: 12px;
  color: var(--nv-ink-soft);
}
.nv-mix-sub {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-ink-dim);
}
.nv-mix-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  background: rgba(212, 162, 86, 0.18);
  border-radius: 2px;
  cursor: pointer;
}
.nv-mix-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  background: var(--nv-brass-bright);
  border: 1px solid var(--nv-bg-deep);
  border-radius: 50%;
  cursor: pointer;
}
.nv-mix-range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  background: var(--nv-brass-bright);
  border: 1px solid var(--nv-bg-deep);
  border-radius: 50%;
  cursor: pointer;
}
.nv-mix-count {
  text-align: right;
  font-family: var(--nv-font-mono);
  font-size: 12px;
  color: var(--nv-brass-bright);
  font-variant-numeric: tabular-nums;
}

.nv-start-seed {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
  align-items: center;
}
.nv-start-seed input {
  background: transparent;
  border: 1px solid var(--nv-hair);
  color: var(--nv-ink);
  font-family: var(--nv-font-mono);
  font-size: 12px;
  padding: 7px 10px;
  border-radius: 2px;
  letter-spacing: 0.04em;
}
.nv-start-seed input:focus {
  outline: none;
  border-color: var(--nv-brass);
}

.nv-start-footer {
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid var(--nv-hair);
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: flex-end;
}
.nv-start-footer button {
  background: transparent;
  color: var(--nv-ink-soft);
  border: 1px solid var(--nv-hair-warm);
  padding: 10px 20px;
  font-family: var(--nv-font-body);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
  border-radius: 2px;
  transition: all 160ms ease;
}
.nv-start-footer button:hover {
  color: var(--nv-ink);
  border-color: var(--nv-brass);
}
.nv-start-footer button.primary {
  color: var(--nv-bg-deep);
  background: var(--nv-brass);
  border-color: var(--nv-brass);
  padding-right: 28px;
  padding-left: 28px;
}
.nv-start-footer button.primary:hover {
  background: var(--nv-brass-bright);
  border-color: var(--nv-brass-bright);
}

/* =====================================================================
   Game over overlay — rich end report.
   ===================================================================== */

.nv-gameover-scrim {
  position: fixed;
  inset: 0;
  z-index: 1400;
  display: none;
  align-items: center;
  justify-content: center;
  background: rgba(5, 6, 13, 0.88);
  overflow: auto;
}
.nv-gameover-scrim.visible { display: flex; }

.nv-gameover-panel {
  width: min(920px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  background: var(--nv-bg-panel);
  border: 1px solid var(--nv-hair-warm);
  padding: 40px 48px 32px;
  position: relative;
}
.nv-gameover-panel::before,
.nv-gameover-panel::after {
  content: "";
  position: absolute;
  width: 22px;
  height: 22px;
  border: 1px solid var(--nv-brass);
}
.nv-gameover-panel::before {
  top: -1px; left: -1px;
  border-right: none; border-bottom: none;
}
.nv-gameover-panel::after {
  bottom: -1px; right: -1px;
  border-left: none; border-top: none;
}

.nv-gameover-eyebrow {
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  letter-spacing: 0.3em;
  color: var(--nv-brass);
  text-transform: uppercase;
}
.nv-gameover-title {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 40px;
  font-weight: 500;
  color: var(--nv-ink);
  margin: 6px 0 4px;
  line-height: 1;
}
.nv-gameover-sub {
  font-family: var(--nv-font-display);
  font-size: 14px;
  color: var(--nv-ink-soft);
  font-style: italic;
}

.nv-gameover-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 28px 36px;
  margin-top: 30px;
}

.nv-gameover-grid h2 {
  font-family: var(--nv-font-body);
  font-size: 10.5px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--nv-ink-dim);
  margin: 0 0 10px;
  font-weight: 600;
}

.nv-gameover-causes {
  list-style: none;
  padding: 0;
  margin: 0;
  font-family: var(--nv-font-mono);
  font-size: 12px;
  line-height: 1.9;
  color: var(--nv-ink-soft);
}
.nv-gameover-causes li { font-variant-numeric: tabular-nums; }

.nv-gameover-bio {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 16px;
  font-family: var(--nv-font-mono);
  font-size: 11px;
  color: var(--nv-ink-soft);
  line-height: 1.7;
}
.nv-gameover-bio-heading {
  grid-column: span 2;
  font-family: var(--nv-font-body);
  font-size: 10px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--nv-brass);
  margin-top: 8px;
  padding-top: 4px;
  border-top: 1px solid var(--nv-hair);
}
.nv-gameover-bio-heading:first-child {
  margin-top: 0;
  padding-top: 0;
  border-top: none;
}
.nv-gameover-bio .name { color: var(--nv-ink); }
.nv-gameover-bio .meta {
  text-align: right;
  color: var(--nv-ink-dim);
}

.nv-gameover-full {
  grid-column: span 2;
}

.nv-gameover-spark {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 60px;
  padding: 6px 0;
}
.nv-gameover-bar {
  background: linear-gradient(180deg, var(--nv-storm), rgba(216, 79, 79, 0.4));
  width: 5px;
  min-height: 2px;
  flex: 0 0 auto;
}

.nv-gameover-chart {
  width: 100%;
  height: 120px;
  margin-top: 8px;
}

.nv-gameover-milestone {
  list-style: none;
  padding: 0;
  margin: 0;
  font-family: var(--nv-font-mono);
  font-size: 11px;
  color: var(--nv-ink-soft);
  line-height: 1.8;
}
.nv-gameover-milestone li::before {
  content: "◆ ";
  color: var(--nv-brass);
}

.nv-gameover-buttons {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  margin-top: 32px;
  padding-top: 20px;
  border-top: 1px solid var(--nv-hair);
}
.nv-gameover-buttons button {
  background: transparent;
  color: var(--nv-ink-soft);
  border: 1px solid var(--nv-hair-warm);
  padding: 10px 20px;
  font-family: var(--nv-font-body);
  font-size: 11.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
  border-radius: 2px;
  transition: all 160ms ease;
}
.nv-gameover-buttons button:hover {
  color: var(--nv-ink);
  border-color: var(--nv-brass);
}
.nv-gameover-buttons button.primary {
  background: var(--nv-brass);
  color: var(--nv-bg-deep);
  border-color: var(--nv-brass);
}
.nv-gameover-buttons button.primary:hover {
  background: var(--nv-brass-bright);
  border-color: var(--nv-brass-bright);
}

/* =====================================================================
   Weather effects overlay.
   ===================================================================== */

.nv-weather-effects { overflow: hidden; }
.nv-weather-effects::before,
.nv-weather-effects::after {
  content: "";
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 900ms ease;
}

/* Heatwave — amber wash. */
.nv-weather-effects.heatwave::before {
  opacity: 0.4;
  background: radial-gradient(ellipse at center, rgba(230, 138, 74, 0.35) 0%, transparent 70%);
  mix-blend-mode: screen;
}

/* Frost — cold vignette. */
.nv-weather-effects.frost::after {
  opacity: 0.6;
  background: radial-gradient(ellipse at center, transparent 45%, rgba(125, 180, 205, 0.35) 100%);
  mix-blend-mode: screen;
}

/* Storm — subtle diagonal rain streaks + vignette. */
.nv-weather-effects.storm {
  background:
    repeating-linear-gradient(
      100deg,
      transparent 0,
      transparent 8px,
      rgba(125, 180, 205, 0.08) 8px,
      rgba(125, 180, 205, 0.08) 9px
    );
  animation: nv-rain 220ms linear infinite;
}
@keyframes nv-rain {
  from { background-position: 0 0; }
  to   { background-position: 40px 60px; }
}
.nv-weather-effects.storm::before {
  opacity: 0.5;
  background: radial-gradient(ellipse at center, transparent 55%, rgba(8, 10, 19, 0.8) 100%);
}
/* v3.x — Lightning flash. The ::after layer runs an opacity keyframe at a
   slow rhythm so flashes feel sparse; mix-blend-mode: screen keeps the
   colour clean above the rain streaks. */
.nv-weather-effects.storm::after {
  opacity: 1;
  background: rgba(255, 255, 255, 0);
  animation: nv-lightning 6.7s steps(1, end) infinite;
  mix-blend-mode: screen;
}
@keyframes nv-lightning {
  0%, 96%, 100% { background: rgba(255, 255, 255, 0); }
  97% { background: rgba(255, 255, 255, 0.85); }
  98% { background: rgba(255, 255, 255, 0); }
  99% { background: rgba(255, 255, 255, 0.55); }
}

/* Drought — desaturated and slightly yellowed. */
.nv-weather-effects.drought::before {
  opacity: 0.25;
  background: rgba(216, 162, 56, 0.15);
  mix-blend-mode: multiply;
}

/* Banner announcing the current event. */
.nv-weather-banner {
  position: absolute;
  top: 24px;
  left: 50%;
  transform: translateX(-50%);
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 22px;
  letter-spacing: 0.02em;
  color: var(--nv-ink);
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);
  opacity: 0;
  transition: opacity 600ms ease;
  pointer-events: none;
  z-index: 25;
}
.nv-weather-banner.visible { opacity: 1; }

/* =====================================================================
   Misc helpers.
   ===================================================================== */

/* =====================================================================
   Chronicle
   ===================================================================== */

.nv-chronicle-toast {
  position: absolute;
  top: 72px;
  left: 50%;
  transform: translate(-50%, -8px);
  max-width: 560px;
  padding: 10px 18px;
  background: rgba(10, 13, 23, 0.88);
  border: 1px solid var(--nv-hair-warm);
  border-left: 2px solid var(--nv-brass);
  border-radius: 2px;
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 15px;
  color: var(--nv-ink);
  letter-spacing: 0.01em;
  backdrop-filter: blur(6px);
  opacity: 0;
  transition: opacity 500ms ease, transform 500ms ease;
  pointer-events: none;
  z-index: 30;
  text-align: center;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}

.nv-chronicle-toast.visible {
  opacity: 1;
  transform: translate(-50%, 0);
}

.nv-chronicle-toast[data-severity='warning'] { border-left-color: var(--nv-heat); color: #f0d4a8; }
.nv-chronicle-toast[data-severity='celebration'] { border-left-color: var(--nv-brass-bright); }
.nv-chronicle-toast[data-severity='dirge'] { border-left-color: var(--nv-storm); color: #e8c0c0; }

.nv-chronicle-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.nv-chronicle-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-bottom: 4px;
}
.nv-chronicle-chip {
  background: transparent;
  border: 1px solid var(--nv-hair);
  color: var(--nv-ink-dim);
  font-family: var(--nv-font-body);
  font-size: 9.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 3px 7px;
  border-radius: 2px;
  cursor: pointer;
  transition: color 140ms ease, border-color 140ms ease, background 140ms ease;
}
.nv-chronicle-chip:hover {
  color: var(--nv-ink);
  border-color: var(--nv-hair-warm);
}
.nv-chronicle-chip.active {
  color: var(--nv-bg-deep);
  background: var(--nv-brass);
  border-color: var(--nv-brass);
}

.nv-chronicle-log {
  max-height: 260px;
  overflow-y: auto;
  padding: 4px 0;
  font-family: var(--nv-font-display);
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--nv-ink-soft);
}

.nv-chronicle-row {
  display: grid;
  grid-template-columns: 36px 1fr;
  gap: 8px;
  padding: 6px 2px;
  border-bottom: 1px dashed var(--nv-hair);
}

.nv-chronicle-row:last-child { border-bottom: none; }

.nv-chronicle-day {
  font-family: var(--nv-font-mono);
  font-size: 10px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.04em;
  padding-top: 2px;
}

.nv-chronicle-text {
  font-style: italic;
  color: var(--nv-ink);
}

.nv-chronicle-row[data-severity='warning'] .nv-chronicle-text { color: var(--nv-heat); }
.nv-chronicle-row[data-severity='celebration'] .nv-chronicle-text { color: var(--nv-brass-bright); }
.nv-chronicle-row[data-severity='dirge'] .nv-chronicle-text { color: #d8a8a8; }

.nv-chronicle-empty {
  padding: 24px 12px;
  text-align: center;
  font-family: var(--nv-font-display);
  font-style: italic;
  color: var(--nv-ink-dim);
}

.nv-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border: 1px solid var(--nv-hair);
  border-radius: 2px;
  font-family: var(--nv-font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  color: var(--nv-ink-dim);
}

/* =====================================================================
   Indoor Hub — station info panels + tier-unlock celebration.
   ===================================================================== */

.nv-hub-scrim {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(6, 7, 13, 0.72);
  backdrop-filter: blur(3px);
  animation: nv-hub-fade 180ms ease-out;
}
@keyframes nv-hub-fade {
  from { opacity: 0; }
  to   { opacity: 1; }
}
.nv-hub-panel {
  position: relative;
  width: min(460px, calc(100% - 40px));
  max-height: calc(100% - 40px);
  overflow-y: auto;
  padding: 22px 28px 20px;
  background: var(--nv-bg-panel);
  border: 1px solid var(--nv-hair-warm);
  border-radius: 2px;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45);
  scrollbar-width: thin;
  scrollbar-color: rgba(212, 162, 86, 0.4) transparent;
}
.nv-hub-panel::-webkit-scrollbar { width: 8px; }
.nv-hub-panel::-webkit-scrollbar-track { background: transparent; }
.nv-hub-panel::-webkit-scrollbar-thumb {
  background: rgba(212, 162, 86, 0.35);
  border-radius: 2px;
}
.nv-hub-panel::-webkit-scrollbar-thumb:hover {
  background: rgba(212, 162, 86, 0.6);
}
.nv-hub-panel::before,
.nv-hub-panel::after {
  content: "";
  position: absolute;
  width: 16px;
  height: 16px;
  border: 1px solid var(--nv-brass);
}
.nv-hub-panel::before {
  top: -1px; left: -1px;
  border-right: none; border-bottom: none;
}
.nv-hub-panel::after {
  bottom: -1px; right: -1px;
  border-left: none; border-top: none;
}
.nv-hub-close {
  position: absolute;
  top: 6px;
  right: 10px;
  background: none;
  border: none;
  color: var(--nv-ink-dim);
  cursor: pointer;
  font-size: 20px;
  line-height: 1;
  padding: 2px 8px;
}
.nv-hub-close:hover { color: var(--nv-ink); }

.nv-hub-eyebrow {
  font-family: var(--nv-font-mono);
  font-size: 10px;
  letter-spacing: 0.26em;
  text-transform: uppercase;
  color: var(--nv-brass);
  margin-bottom: 6px;
}
.nv-hub-title {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-weight: 500;
  font-size: 24px;
  margin: 0 0 10px;
  color: var(--nv-ink);
  letter-spacing: 0.01em;
}
.nv-hub-lede {
  font-family: var(--nv-font-display);
  font-size: 14px;
  color: var(--nv-ink-soft);
  line-height: 1.55;
  margin-bottom: 10px;
}
.nv-hub-next {
  font-family: var(--nv-font-body);
  font-size: 12px;
  color: var(--nv-ink-dim);
  border-left: 2px solid var(--nv-hair-warm);
  padding: 4px 10px;
  margin: 10px 0 14px;
}
.nv-hub-muted {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 12px;
  color: var(--nv-ink-dim);
}
.nv-hub-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.nv-hub-row {
  display: grid;
  grid-template-columns: 120px 1fr 40px;
  gap: 8px;
  align-items: center;
  font-size: 12px;
}
.nv-hub-row-label {
  font-family: var(--nv-font-body);
  color: var(--nv-ink-soft);
  font-size: 11.5px;
  letter-spacing: 0.02em;
}
.nv-hub-row-bar {
  height: 5px;
  background: rgba(232, 221, 199, 0.08);
  border-radius: 1px;
  overflow: hidden;
}
.nv-hub-row-bar-fill {
  height: 100%;
  background: var(--nv-brass);
  transition: width 240ms ease;
}
.nv-hub-row-value {
  text-align: right;
  font-family: var(--nv-font-mono);
  font-size: 11px;
  color: var(--nv-ink-dim);
  font-variant-numeric: tabular-nums;
}
.nv-hub-list {
  list-style: none;
  margin: 0;
  padding: 0;
  font-family: var(--nv-font-mono);
  font-size: 11px;
  color: var(--nv-ink-soft);
  line-height: 1.7;
}
.nv-hub-list li { border-bottom: 1px dashed var(--nv-hair); padding: 2px 0; }
.nv-hub-list li:last-child { border-bottom: none; }

.nv-hub-section-label {
  font-family: var(--nv-font-body);
  font-size: 9.5px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--nv-brass);
  margin: 12px 0 4px;
}
.nv-hub-section-label:first-of-type { margin-top: 4px; }
.nv-hub-chronicle-list li {
  display: grid;
  grid-template-columns: 28px 1fr;
  gap: 6px;
  align-items: baseline;
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 12px;
  color: var(--nv-ink);
  line-height: 1.45;
  padding: 4px 0;
}
.nv-hub-chronicle-day {
  font-family: var(--nv-font-mono);
  font-style: normal;
  font-size: 10px;
  color: var(--nv-ink-dim);
  letter-spacing: 0.04em;
}
.nv-hub-chronicle-text { color: var(--nv-ink-soft); }
.nv-hub-foot {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--nv-hair);
  font-family: var(--nv-font-mono);
  font-size: 10.5px;
  color: var(--nv-brass);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

/* Tier-unlock celebration — larger, brass-trimmed, glow. */
.nv-hub-celebration {
  /* Cover the FULL viewport, not just the map area, so nothing bleeds
     through the celebration. */
  position: fixed;
  z-index: 1500;
}
.nv-hub-celebration .nv-hub-celebrate-panel {
  width: min(560px, calc(100% - 40px));
  padding: 32px 40px 28px;
  text-align: center;
  background:
    radial-gradient(ellipse at top, rgba(240, 194, 102, 0.18) 0%, transparent 70%),
    var(--nv-bg-panel);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6), 0 0 48px rgba(240, 194, 102, 0.15);
}
.nv-hub-illustration {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  margin: 0 0 18px;
  padding: 16px 8px;
  background: rgba(8, 10, 19, 0.4);
  border-top: 1px solid var(--nv-hair-warm);
  border-bottom: 1px solid var(--nv-hair-warm);
}
.nv-hub-illustration-img {
  width: 96px;
  height: 96px;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  filter: drop-shadow(0 0 8px rgba(240, 194, 102, 0.35));
}
.nv-hub-skill-row {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 8px;
  margin: 16px 0 4px;
  font-family: var(--nv-font-mono);
  font-size: 12.5px;
}
.nv-hub-skill-label {
  color: var(--nv-ink-dim);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-size: 10.5px;
}
.nv-hub-skill-from {
  color: var(--nv-ink-soft);
  font-variant-numeric: tabular-nums;
}
.nv-hub-skill-arrow {
  color: var(--nv-brass);
  margin: 0 4px;
}
.nv-hub-skill-to {
  color: var(--nv-brass-bright);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.nv-hub-history {
  margin-top: 18px;
  text-align: left;
  border-top: 1px solid var(--nv-hair);
  padding-top: 14px;
}
.nv-hub-history > summary {
  cursor: pointer;
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 13px;
  color: var(--nv-brass);
  letter-spacing: 0.02em;
  list-style: none;
  outline: none;
  user-select: none;
}
.nv-hub-history > summary::-webkit-details-marker { display: none; }
.nv-hub-history > summary::before {
  content: "▸ ";
  color: var(--nv-brass);
  display: inline-block;
  width: 1em;
  transition: transform 160ms ease;
}
.nv-hub-history[open] > summary::before { content: "▾ "; }
.nv-hub-history-body {
  margin-top: 10px;
  padding: 10px 14px;
  background: rgba(8, 10, 19, 0.5);
  border-left: 2px solid var(--nv-brass);
  font-family: var(--nv-font-display);
  font-size: 13px;
  line-height: 1.55;
  color: var(--nv-ink-soft);
}
.nv-hub-celebrate-title {
  font-size: 38px;
  text-align: center;
  margin: 8px 0 14px;
  animation: nv-hub-title-in 700ms ease-out;
}
@keyframes nv-hub-title-in {
  from { transform: translateY(8px); opacity: 0; }
  to   { transform: translateY(0); opacity: 1; }
}
.nv-hub-resume {
  display: inline-block;
  margin-top: 20px;
  background: var(--nv-brass);
  color: var(--nv-bg-deep);
  border: 1px solid var(--nv-brass-bright);
  padding: 10px 28px;
  font-family: var(--nv-font-body);
  font-size: 12px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  cursor: pointer;
  border-radius: 2px;
  transition: background 160ms ease;
}
.nv-hub-resume:hover { background: var(--nv-brass-bright); }

.nv-instrument-tip {
  position: absolute;
  transform: translate(-50%, -100%);
  padding: 6px 10px;
  background: rgba(10, 13, 23, 0.92);
  border: 1px solid var(--nv-hair-warm);
  border-left: 2px solid var(--nv-brass);
  border-radius: 2px;
  font-family: var(--nv-font-body);
  font-size: 11px;
  color: var(--nv-ink);
  letter-spacing: 0.02em;
  white-space: nowrap;
  pointer-events: none;
  z-index: 50;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.55);
}
.nv-instrument-tip strong {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-weight: 500;
  color: var(--nv-brass-bright);
  font-size: 13px;
}

/* =====================================================================
   AnalyticsPanel — long-running charts + survival timeline.
   ===================================================================== */

.nv-analytics-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.nv-analytics-panel-title {
  font-family: var(--nv-font-body);
  font-size: 10px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--nv-ink-dim);
  margin: 8px 0 2px;
  font-weight: 600;
}
.nv-analytics-panel-title:first-child { margin-top: 0; }
.nv-analytics-empty {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 12px;
  color: var(--nv-ink-dim);
  padding: 12px 4px;
}
.nv-analytics-chart {
  width: 100%;
  height: auto;
  display: block;
  background: rgba(8, 10, 19, 0.55);
  border: 1px solid var(--nv-hair);
}
.nv-analytics-timeline {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: var(--nv-font-mono);
  font-size: 10px;
}
.nv-analytics-timeline-row {
  display: grid;
  grid-template-columns: 90px 1fr 100px;
  gap: 6px;
  align-items: center;
}
.nv-analytics-timeline-name {
  color: var(--nv-ink-soft);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nv-analytics-timeline-bar {
  height: 8px;
  background: rgba(232, 221, 199, 0.06);
  position: relative;
  border-radius: 1px;
}
.nv-analytics-timeline-fill {
  height: 100%;
  border-radius: 1px;
}
.nv-analytics-timeline-cause {
  position: absolute;
  top: -3px;
  transform: translateX(-50%);
  font-size: 8px;
  pointer-events: auto;
}
.nv-analytics-timeline-meta {
  color: var(--nv-ink-dim);
  font-size: 9.5px;
  text-align: right;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nv-apprentice-badge {
  margin-top: 4px;
  padding: 3px 8px;
  display: inline-block;
  border-left: 2px solid var(--nv-brass);
  background: rgba(212, 162, 86, 0.08);
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 11.5px;
  color: var(--nv-brass-bright);
  letter-spacing: 0.01em;
}

/* =====================================================================
   Tech Tree panel — vertical ladder of six tiers.
   ===================================================================== */

.nv-techtree {
  display: flex;
  flex-direction: column;
  gap: 8px;
  position: relative;
}
.nv-techtree-linear-row { position: relative; }
.nv-techtree-branch-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  position: relative;
}
/* Connecting vertical rail down the left for linear rows. */
.nv-techtree-linear-row::before {
  content: "";
  position: absolute;
  left: 7px;
  top: -6px;
  width: 1px;
  height: 10px;
  background: var(--nv-hair);
}
/* Branch indicator — a faint Y above branch rows. */
.nv-techtree-branch-row::before {
  content: "";
  position: absolute;
  left: 25%;
  right: 25%;
  top: -6px;
  height: 6px;
  border-top: 1px solid var(--nv-hair-warm);
  border-left: 1px solid var(--nv-hair-warm);
  border-right: 1px solid var(--nv-hair-warm);
  border-radius: 4px 4px 0 0;
}
.nv-techtree-ladder {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  position: relative;
}
/* Vertical line connecting pips */
.nv-techtree-ladder::before {
  content: "";
  position: absolute;
  left: 7px;
  top: 8px;
  bottom: 8px;
  width: 1px;
  background: var(--nv-hair);
  z-index: 0;
}
.nv-techtree-row {
  display: grid;
  grid-template-columns: 16px 1fr;
  gap: 10px;
  align-items: start;
  position: relative;
  z-index: 1;
}
.nv-techtree-pip {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1px solid var(--nv-hair-warm);
  background: var(--nv-bg-deep);
  display: block;
  margin-top: 2px;
  transition: background 160ms ease, box-shadow 160ms ease, border-color 160ms ease;
}
.nv-techtree-row.unlocked .nv-techtree-pip {
  background: var(--nv-brass-bright);
  border-color: var(--nv-brass-bright);
  box-shadow: 0 0 8px rgba(240, 194, 102, 0.55);
}
.nv-techtree-row.current .nv-techtree-pip {
  background: rgba(212, 162, 86, 0.3);
  border-color: var(--nv-brass);
  animation: nv-techtree-breathe 2.2s ease-in-out infinite;
}
@keyframes nv-techtree-breathe {
  0%, 100% { box-shadow: 0 0 4px rgba(212, 162, 86, 0.4); }
  50%      { box-shadow: 0 0 12px rgba(212, 162, 86, 0.7); }
}
.nv-techtree-row.locked .nv-techtree-pip { opacity: 0.4; }

.nv-techtree-body { min-width: 0; }
.nv-techtree-name-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.nv-techtree-name {
  font-family: var(--nv-font-display);
  font-style: italic;
  font-size: 14px;
  color: var(--nv-ink);
  letter-spacing: 0.01em;
}
.nv-techtree-row.locked .nv-techtree-name { color: var(--nv-ink-dim); }
.nv-techtree-tag {
  font-family: var(--nv-font-mono);
  font-size: 9.5px;
  color: var(--nv-brass);
  letter-spacing: 0.12em;
  border: 1px solid var(--nv-hair-warm);
  padding: 1px 5px;
  border-radius: 2px;
  text-transform: uppercase;
}
.nv-techtree-row.unlocked .nv-techtree-tag {
  color: var(--nv-bg-deep);
  background: var(--nv-brass);
  border-color: var(--nv-brass);
}
.nv-techtree-desc {
  font-family: var(--nv-font-display);
  font-size: 11.5px;
  font-style: italic;
  color: var(--nv-ink-soft);
  line-height: 1.4;
  margin-top: 2px;
}
.nv-techtree-row.locked .nv-techtree-desc { color: var(--nv-ink-mute); }
.nv-techtree-bar {
  margin-top: 5px;
  height: 3px;
  background: rgba(232, 221, 199, 0.08);
  border-radius: 1px;
  overflow: hidden;
}
.nv-techtree-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--nv-brass), var(--nv-brass-bright));
  transition: width 260ms ease;
}
.nv-techtree-pct {
  margin-top: 3px;
  font-family: var(--nv-font-mono);
  font-size: 10px;
  color: var(--nv-brass);
  letter-spacing: 0.04em;
}
`;

let injected = false;

export function ensureStyles(): void {
  if (injected) return;
  const style = document.createElement('style');
  style.id = 'nv-ui-styles';
  style.textContent = STYLES;
  document.head.appendChild(style);
  injected = true;
}
