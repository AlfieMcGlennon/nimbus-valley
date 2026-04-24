// Shell — the dock-based grid that owns the whole runtime layout.
//
// Replaces the 1B/1C model of absolute-positioned floating panels with a
// real CSS Grid: HUD top, left rail (roster), right rail (dashboard),
// status bar bottom, map canvas in the middle. Rails collapse to a narrow
// strip; when that happens the map area gets wider and the caller is
// notified so the Phaser canvas can resize.
//
// Design note: this module only provides the skeleton. Individual panels
// (Roster, Dashboard sections, Toolbar) mount themselves into the areas
// returned here.

import { ensureStyles } from './styles';

export interface ShellLayout {
  root: HTMLElement;
  hud: HTMLElement;
  roster: HTMLElement;
  mapHost: HTMLElement;
  dashboard: HTMLElement;
  status: HTMLElement;
  /** Subscribe to map-area size changes (in CSS pixels). Returns unsubscribe. */
  onMapResize(handler: (rect: DOMRectReadOnly) => void): () => void;
  /** Dispose of the shell. */
  destroy(): void;
}

export interface ShellOptions {
  rosterTitle?: string;
  dashboardTitle?: string;
  leftCollapsed?: boolean;
  rightCollapsed?: boolean;
}

export function mountShell(root: HTMLElement, options: ShellOptions = {}): ShellLayout {
  ensureStyles();

  const shell = document.createElement('div');
  shell.className = 'nv-shell';
  if (options.leftCollapsed) shell.classList.add('left-collapsed');
  if (options.rightCollapsed) shell.classList.add('right-collapsed');

  // ------- HUD (top) -------
  const hud = document.createElement('div');
  hud.className = 'nv-hud nv-shell-area-hud';
  const seasonStrip = document.createElement('div');
  seasonStrip.className = 'nv-hud-season-strip';
  hud.appendChild(seasonStrip);

  // ------- Left rail (roster) -------
  const rosterArea = document.createElement('div');
  rosterArea.className = 'nv-shell-area-roster';
  const rosterRail = makeRail(
    options.rosterTitle ?? 'Village',
    'left',
    () => {
      shell.classList.toggle('left-collapsed');
      notifyMapResize();
    },
  );
  rosterArea.appendChild(rosterRail.container);

  // ------- Center (map) -------
  const mapArea = document.createElement('div');
  mapArea.className = 'nv-shell-area-map';
  const mapHost = document.createElement('div');
  mapHost.className = 'nv-map-host';
  mapHost.id = 'game-root';
  mapArea.appendChild(mapHost);

  // ------- Right rail (dashboard) -------
  const dashArea = document.createElement('div');
  dashArea.className = 'nv-shell-area-dashboard';
  const dashRail = makeRail(
    options.dashboardTitle ?? 'Dashboard',
    'right',
    () => {
      shell.classList.toggle('right-collapsed');
      notifyMapResize();
    },
  );
  dashArea.appendChild(dashRail.container);

  // ------- Status bar (bottom) -------
  const status = document.createElement('div');
  status.className = 'nv-status nv-shell-area-status';

  shell.appendChild(hud);
  shell.appendChild(rosterArea);
  shell.appendChild(mapArea);
  shell.appendChild(dashArea);
  shell.appendChild(status);
  root.appendChild(shell);

  // ------- Resize observer bridges Phaser canvas resize -------
  const handlers = new Set<(rect: DOMRectReadOnly) => void>();
  const notifyMapResize = (): void => {
    // Defer a frame so grid layout settles before measuring.
    requestAnimationFrame(() => {
      const rect = mapArea.getBoundingClientRect();
      for (const h of handlers) {
        try {
          h(rect);
        } catch {
          /* swallow */
        }
      }
    });
  };

  const observer = new ResizeObserver(() => notifyMapResize());
  observer.observe(mapArea);

  return {
    root: shell,
    hud,
    roster: rosterRail.body,
    mapHost: mapArea,
    dashboard: dashRail.body,
    status,
    onMapResize(handler) {
      handlers.add(handler);
      // Fire once with the current rect so callers don't need to poll.
      notifyMapResize();
      return () => handlers.delete(handler);
    },
    destroy() {
      observer.disconnect();
      handlers.clear();
      shell.remove();
    },
  };
}

function makeRail(
  title: string,
  side: 'left' | 'right',
  onCollapse: () => void,
): { container: HTMLElement; body: HTMLElement; header: HTMLElement } {
  const container = document.createElement('div');
  container.className = side === 'right' ? 'nv-rail right' : 'nv-rail';

  const header = document.createElement('div');
  header.className = 'nv-rail-header';
  const titleEl = document.createElement('span');
  titleEl.textContent = title;
  header.appendChild(titleEl);

  const collapseBtn = document.createElement('button');
  collapseBtn.className = 'nv-rail-collapse';
  collapseBtn.type = 'button';
  collapseBtn.textContent = side === 'left' ? '‹' : '›';
  collapseBtn.setAttribute('aria-label', 'Collapse panel');
  collapseBtn.addEventListener('click', () => {
    onCollapse();
    collapseBtn.textContent = collapseBtn.textContent === '‹' ? '›' : collapseBtn.textContent === '›' ? '‹' : collapseBtn.textContent;
  });
  header.appendChild(collapseBtn);

  const body = document.createElement('div');
  body.className = 'nv-rail-body';

  container.appendChild(header);
  container.appendChild(body);
  return { container, body, header };
}
