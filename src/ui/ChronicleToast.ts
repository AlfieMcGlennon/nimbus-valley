// ChronicleToast — transient, Cormorant-italic narrative notice that fades
// above the map canvas each time a new Chronicle entry is recorded.

import { ensureStyles } from './styles';
import type { ChronicleStore } from './Chronicle';

export function mountChronicleToast(
  host: HTMLElement,
  store: ChronicleStore,
): () => void {
  ensureStyles();

  const toast = document.createElement('div');
  toast.className = 'nv-chronicle-toast';
  host.appendChild(toast);

  let hideTimer: ReturnType<typeof setTimeout> | null = null;

  const unsub = store.subscribe((_, latest) => {
    toast.textContent = latest.text;
    toast.dataset['severity'] = latest.severity;
    toast.classList.add('visible');
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => toast.classList.remove('visible'), 4200);
  });

  return () => {
    unsub();
    if (hideTimer) clearTimeout(hideTimer);
    toast.remove();
  };
}
