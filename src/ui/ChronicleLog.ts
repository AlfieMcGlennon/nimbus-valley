// ChronicleLog — the full rolling narrative panel in the dashboard rail.
// Each entry shows its day number and severity-toned text. Newest at the top.
// Filter chips at the top let the player narrow by category.

import { ensureStyles } from './styles';
import type { ChronicleCategory, ChronicleStore } from './Chronicle';

const CATEGORIES: readonly { key: ChronicleCategory | 'all'; label: string }[] = [
  { key: 'all',      label: 'All' },
  { key: 'weather',  label: 'Weather' },
  { key: 'survival', label: 'Survival' },
  { key: 'research', label: 'Research' },
  { key: 'social',   label: 'Social' },
  { key: 'daily',    label: 'Daily' },
];

export function mountChronicleLog(host: HTMLElement, store: ChronicleStore): () => void {
  ensureStyles();

  const wrapper = document.createElement('div');
  wrapper.className = 'nv-chronicle-wrap';
  host.appendChild(wrapper);

  // ---- Filter chips ----
  const chips = document.createElement('div');
  chips.className = 'nv-chronicle-chips';
  let activeFilter: ChronicleCategory | 'all' = 'all';
  const chipEls = new Map<string, HTMLButtonElement>();
  for (const cat of CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nv-chronicle-chip';
    btn.textContent = cat.label;
    btn.classList.toggle('active', cat.key === activeFilter);
    btn.addEventListener('click', () => {
      activeFilter = cat.key;
      for (const [k, el] of chipEls) el.classList.toggle('active', k === activeFilter);
      render();
    });
    chipEls.set(cat.key, btn);
    chips.appendChild(btn);
  }
  wrapper.appendChild(chips);

  // ---- Log list ----
  const list = document.createElement('div');
  list.className = 'nv-chronicle-log';
  wrapper.appendChild(list);

  const render = (): void => {
    list.innerHTML = '';
    const entries = store.all();
    const filtered = activeFilter === 'all'
      ? entries
      : entries.filter((e) => e.category === activeFilter);
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'nv-chronicle-empty';
      empty.textContent = activeFilter === 'all' ? '—' : 'No entries of this kind yet.';
      list.appendChild(empty);
      return;
    }
    // Newest first.
    for (let i = filtered.length - 1; i >= 0; i--) {
      const e = filtered[i]!;
      const row = document.createElement('div');
      row.className = 'nv-chronicle-row';
      row.dataset['severity'] = e.severity;
      row.dataset['category'] = e.category;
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
    wrapper.remove();
  };
}
