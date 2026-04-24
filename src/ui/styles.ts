// styles.ts — shared panel styling for the DOM UI overlay.
//
// The DOM UI is built with plain createElement calls so it stays framework-free
// and easy to read. Styles live here as a single string injected once.

const PANEL_STYLES = `
.nv-panel {
  position: absolute;
  background: var(--nv-panel, rgba(20, 24, 44, 0.82));
  color: var(--nv-fg, #e6ecff);
  border: 1px solid var(--nv-border, rgba(120, 140, 200, 0.25));
  border-radius: 8px;
  padding: 10px 12px;
  font-family: ui-sans-serif, system-ui, sans-serif;
  font-size: 12px;
  backdrop-filter: blur(4px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
}

.nv-panel h1,
.nv-panel h2 {
  margin: 0 0 6px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.03em;
  opacity: 0.85;
  text-transform: uppercase;
}

.nv-speed {
  top: 10px;
  right: 10px;
  display: flex;
  gap: 4px;
  align-items: center;
}

.nv-speed button {
  background: rgba(255, 255, 255, 0.05);
  color: inherit;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 4px;
  padding: 4px 9px;
  cursor: pointer;
  font-family: inherit;
  font-size: 12px;
  transition: background 120ms ease, border-color 120ms ease;
}

.nv-speed button:hover {
  background: rgba(255, 255, 255, 0.1);
}

.nv-speed button.active {
  background: rgba(120, 160, 255, 0.25);
  border-color: rgba(150, 190, 255, 0.6);
}

.nv-weather {
  top: 10px;
  left: 10px;
  min-width: 240px;
}

.nv-weather-grid {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 10px;
  row-gap: 2px;
  margin-top: 4px;
}

.nv-weather-grid .label {
  opacity: 0.65;
}

.nv-sparkline {
  margin-top: 6px;
  width: 100%;
  height: 32px;
  display: block;
}

.nv-extreme-list {
  margin-top: 6px;
  color: #ffb35c;
  min-height: 16px;
}

.nv-inspector {
  bottom: 10px;
  right: 10px;
  min-width: 280px;
  max-width: 360px;
  max-height: 60vh;
  overflow-y: auto;
}

.nv-inspector h1 {
  font-size: 14px;
  margin-bottom: 2px;
}

.nv-inspector .subtitle {
  opacity: 0.7;
  font-size: 11px;
  margin-bottom: 6px;
}

.nv-need-row {
  display: grid;
  grid-template-columns: 70px 1fr 44px;
  align-items: center;
  gap: 6px;
  margin: 2px 0;
  font-size: 11px;
}

.nv-need-row .bar {
  height: 8px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 3px;
  overflow: hidden;
}

.nv-need-row .bar-fill {
  height: 100%;
  transition: width 150ms ease;
}

.nv-trait-grid {
  display: grid;
  grid-template-columns: auto auto;
  column-gap: 12px;
  row-gap: 2px;
  font-size: 11px;
  margin-top: 4px;
}

.nv-trait-grid .label {
  opacity: 0.65;
}

.nv-memory-list {
  margin-top: 6px;
  max-height: 120px;
  overflow-y: auto;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10.5px;
  line-height: 1.4;
  background: rgba(0, 0, 0, 0.2);
  padding: 4px 6px;
  border-radius: 4px;
}

.nv-memory-list .entry {
  opacity: 0.85;
}

.nv-skill-row {
  margin-top: 4px;
  font-size: 11px;
  opacity: 0.85;
}

.nv-close {
  position: absolute;
  top: 6px;
  right: 8px;
  cursor: pointer;
  opacity: 0.6;
  font-size: 14px;
  background: none;
  border: none;
  color: inherit;
}
.nv-close:hover { opacity: 1; }

.nv-gameover-scrim {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.nv-gameover-panel {
  position: static;
  min-width: 320px;
  max-width: 480px;
  padding: 20px 24px;
  text-align: center;
}

.nv-gameover-panel h1 {
  font-size: 18px;
  margin-bottom: 6px;
  text-transform: none;
  letter-spacing: 0;
}

.nv-gameover-causes {
  list-style: none;
  padding: 0;
  margin: 14px 0;
  font-size: 12px;
  opacity: 0.9;
  line-height: 1.8;
}

.nv-gameover-buttons {
  display: flex;
  gap: 8px;
  justify-content: center;
  margin-top: 12px;
}

.nv-gameover-buttons button {
  background: rgba(120, 160, 255, 0.25);
  color: inherit;
  border: 1px solid rgba(150, 190, 255, 0.6);
  border-radius: 4px;
  padding: 8px 18px;
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
}

.nv-gameover-buttons button:hover {
  background: rgba(140, 180, 255, 0.4);
}

.nv-gameover-buttons button + button {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.12);
}

.nv-gameover-buttons button + button:hover {
  background: rgba(255, 255, 255, 0.1);
}

.nv-brain-meta {
  font-size: 11px;
  opacity: 0.75;
  margin-top: 3px;
}

.nv-brain-list {
  margin-top: 4px;
}

.nv-brain-row {
  display: grid;
  grid-template-columns: 96px 1fr 44px;
  gap: 6px;
  font-size: 11px;
  margin: 2px 0;
  align-items: center;
}

.nv-brain-row .bar {
  height: 6px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 3px;
  overflow: hidden;
}

.nv-brain-row .bar-fill {
  height: 100%;
  transition: width 150ms ease;
}

.nv-compare {
  position: absolute;
  bottom: 10px;
  left: 10px;
  min-width: 260px;
  font-size: 11px;
}

.nv-compare table {
  border-collapse: collapse;
  width: 100%;
}

.nv-compare th, .nv-compare td {
  padding: 3px 6px;
  text-align: left;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}

.nv-compare th {
  opacity: 0.65;
  font-weight: 500;
  font-size: 10.5px;
}

.nv-compare td.num {
  text-align: right;
  font-family: ui-monospace, Consolas, monospace;
}
`;

let injected = false;

export function ensureStyles(): void {
  if (injected) return;
  const style = document.createElement('style');
  style.id = 'nv-ui-styles';
  style.textContent = PANEL_STYLES;
  document.head.appendChild(style);
  injected = true;
}
