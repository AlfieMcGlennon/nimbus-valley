// Toolbar — floating panel over the map canvas. Hosts the "End & Summarise"
// button and any other in-map toggles (brain dashboard visibility etc.).
//
// Positioned absolute within the map area so it scales with the canvas
// and never covers the dashboard rail.

import { ensureStyles } from './styles';

export interface ToolbarButtonSpec {
  /** Label when inactive. Also used as the single label if no `labelActive`. */
  label: string;
  /** If set with `onChange`, label swaps when the button becomes active. */
  labelActive?: string;
  kind?: 'default' | 'danger';
  initial?: boolean;
  /** Called when the user toggles. */
  onChange?: (active: boolean) => void;
  /** Called on simple clicks. */
  onClick?: () => void;
  /** Hotkey shown as a tooltip / dim hint after the label (e.g. "Tab"). */
  hint?: string;
}

export interface ToolbarHandle {
  /** Teardown the toolbar. */
  dispose(): void;
  /** Programmatically set a toggle button's state by label (sync with hotkeys). */
  setActive(label: string, active: boolean): void;
}

export function mountToolbar(
  host: HTMLElement,
  buttons: ToolbarButtonSpec[],
): ToolbarHandle {
  ensureStyles();
  const container = document.createElement('div');
  container.className = 'nv-toolbar';
  const byLabel = new Map<string, { btn: HTMLButtonElement; spec: ToolbarButtonSpec; active: boolean }>();

  for (const spec of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = spec.label;
    if (spec.kind === 'danger') btn.classList.add('danger');
    if (spec.hint) btn.title = `${spec.label} (${spec.hint})`;

    if (spec.onChange) {
      let active = spec.initial ?? false;
      btn.classList.toggle('active', active);
      btn.textContent = active && spec.labelActive ? spec.labelActive : spec.label;
      btn.addEventListener('click', () => {
        active = !active;
        btn.classList.toggle('active', active);
        btn.textContent = active && spec.labelActive ? spec.labelActive : spec.label;
        spec.onChange?.(active);
      });
      byLabel.set(spec.label, { btn, spec, active });
    } else if (spec.onClick) {
      btn.addEventListener('click', spec.onClick);
    }
    container.appendChild(btn);
  }
  host.appendChild(container);

  return {
    dispose: () => container.remove(),
    setActive: (label: string, active: boolean) => {
      const entry = byLabel.get(label);
      if (!entry) return;
      if (entry.active === active) return;
      entry.active = active;
      entry.btn.classList.toggle('active', active);
      entry.btn.textContent = active && entry.spec.labelActive
        ? entry.spec.labelActive
        : entry.spec.label;
      entry.spec.onChange?.(active);
    },
  };
}
