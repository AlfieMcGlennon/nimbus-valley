// SpeedControls — pause / 1x / 5x / 20x / max buttons.
//
// Writes to SimulationEngine via setSpeed(). Reads nothing directly — it listens
// to the speed_change event so external callers (keyboard shortcuts, menu
// actions) that change the speed still update the button highlight.

import type { SimulationEngine } from '@/simulation';
import type { SimulationSpeed } from '@/config';

import { ensureStyles } from './styles';

const SPEED_BUTTONS: { label: string; value: SimulationSpeed }[] = [
  { label: 'Pause', value: 'paused' },
  { label: '1×', value: '1x' },
  { label: '2×', value: '2x' },
  { label: '3×', value: '3x' },
  { label: '5×', value: '5x' },
  { label: '10×', value: '10x' },
  { label: '20×', value: '20x' },
  { label: '50×', value: '50x' },
];

export function mountSpeedControls(root: HTMLElement, engine: SimulationEngine): () => void {
  ensureStyles();

  const container = document.createElement('div');
  container.className = 'nv-panel nv-speed';

  const buttons = new Map<SimulationSpeed, HTMLButtonElement>();

  for (const spec of SPEED_BUTTONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = spec.label;
    btn.addEventListener('click', () => engine.setSpeed(spec.value));
    buttons.set(spec.value, btn);
    container.appendChild(btn);
  }

  const syncActive = (speed: SimulationSpeed): void => {
    for (const [value, btn] of buttons) {
      btn.classList.toggle('active', value === speed);
    }
  };
  syncActive(engine.getSpeed());

  const unsubscribe = engine.events.on('speed_change', (ev) => syncActive(ev.to as SimulationSpeed));

  root.appendChild(container);

  return () => {
    unsubscribe();
    container.remove();
  };
}
