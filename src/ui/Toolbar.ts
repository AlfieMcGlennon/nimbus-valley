// Toolbar — floating panel over the map canvas. Hosts the "End & Summarise"
// button and any other in-map toggles (brain dashboard visibility etc.).
//
// Positioned absolute within the map area so it scales with the canvas
// and never covers the dashboard rail.

import { ensureStyles } from './styles';

export interface ToolbarButtonSpec {
  label: string;
  kind?: 'default' | 'danger';
  initial?: boolean;
  onChange?: (active: boolean) => void;
  onClick?: () => void;
}

export function mountToolbar(
  host: HTMLElement,
  buttons: ToolbarButtonSpec[],
): () => void {
  ensureStyles();
  const container = document.createElement('div');
  container.className = 'nv-toolbar';
  for (const spec of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = spec.label;
    if (spec.kind === 'danger') btn.classList.add('danger');
    if (spec.onChange) {
      let active = spec.initial ?? false;
      btn.classList.toggle('active', active);
      btn.addEventListener('click', () => {
        active = !active;
        btn.classList.toggle('active', active);
        spec.onChange?.(active);
      });
    } else if (spec.onClick) {
      btn.addEventListener('click', spec.onClick);
    }
    container.appendChild(btn);
  }
  host.appendChild(container);
  return () => container.remove();
}
