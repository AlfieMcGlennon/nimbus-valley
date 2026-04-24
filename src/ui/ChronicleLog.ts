// ChronicleLog — the full rolling narrative panel in the dashboard rail.
// Each entry shows its day number and severity-toned text. Newest at the top.

import { ensureStyles } from './styles';
import type { ChronicleStore } from './Chronicle';

export function mountChronicleLog(host: HTMLElement, store: ChronicleStore): () => void {
  ensureStyles();

  const list = document.createElement('div');
  list.className = 'nv-chronicle-log';
  host.appendChild(list);

  const render = (): void => {
    list.innerHTML = '';
    const entries = store.all();
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'nv-chronicle-empty';
      empty.textContent = '—';
      list.appendChild(empty);
      return;
    }
    // Newest first.
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i]!;
      const row = document.createElement('div');
      row.className = 'nv-chronicle-row';
      row.dataset['severity'] = e.severity;
      const day = document.createElement('span');
      day.className = 'nv-chronicle-day';
      day.textContent = `d${e.day}`;
      const text = document.createElement('span');
      text.className = 'nv-chronicle-text';
      text.textContent = e.text;
      row.appendChild(day);
      row.appendChild(text);
      list.appendChild(row);
    }
  };

  const unsub = store.subscribe(() => render());
  render();

  return () => {
    unsub();
    list.remove();
  };
}
