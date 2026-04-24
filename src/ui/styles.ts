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
