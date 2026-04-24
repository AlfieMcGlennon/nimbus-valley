// Toolbar — top-right toggles for Brain dashboard, Analytics, Roster.
//
// Kept small — just buttons that flip the visibility of each panel.

import { ensureStyles } from './styles';

export interface ToolbarButton {
  label: string;
  initial?: boolean;
  onChange: (active: boolean) => void;
}

export function mountToolbar(
  root: HTMLElement,
  buttons: ToolbarButton[],
): () => void {
  ensureStyles();
  const container = document.createElement('div');
  container.className = 'nv-panel nv-toolbar';
  for (const spec of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = spec.label;
    let active = spec.initial ?? false;
    btn.classList.toggle('active', active);
    btn.addEventListener('click', () => {
      active = !active;
      btn.classList.toggle('active', active);
      spec.onChange(active);
    });
    container.appendChild(btn);
  }
  root.appendChild(container);
  return () => container.remove();
}
