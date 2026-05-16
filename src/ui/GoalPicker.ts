// GoalPicker — small reusable picker for "what shall the village research next?"
//
// Built once and embedded wherever the player needs to choose. Used by:
//   - TechCelebration (after each unlock, when in player-choice research mode)
//   - ResearchPanel  (as a persistent CTA at game start until the first pick)
//
// The picker shows up to 4 currently-available choices (nodes whose prereqs
// are met but aren't yet unlocked). Clicking a choice calls `setGoal(node)`
// on the community; the optional `onPick` callback fires after that so the
// host can dismiss its own overlay.

import { NODE_COST_TICKS, NODE_META, type Community, type TechNode } from '@/simulation';

import { ensureStyles } from './styles';

export interface GoalPickerOptions {
  /** Optional title above the choices (defaults to "What shall the village pursue next?"). */
  title?: string;
  /** Optional subtitle / hint text in mono caps. */
  subtitle?: string;
  /** Hide the "Defer the choice" button (true for the celebration overlay where deferring would strand the engine paused). */
  hideDefer?: boolean;
  /** Called after a choice is picked. The picker has already called setGoal by then. */
  onPick?: (node: TechNode) => void;
  /** Called when the player clicks "Defer the choice". */
  onDefer?: () => void;
}

export function buildGoalPicker(
  community: Community,
  opts: GoalPickerOptions = {},
): HTMLElement {
  ensureStyles();
  const root = document.createElement('div');
  root.className = 'nv-goal-picker';

  const title = document.createElement('div');
  title.className = 'nv-goal-picker-title';
  title.textContent = opts.title ?? `What shall ${community.name} pursue next?`;
  root.appendChild(title);

  if (opts.subtitle) {
    const sub = document.createElement('div');
    sub.className = 'nv-goal-picker-subtitle';
    sub.textContent = opts.subtitle;
    root.appendChild(sub);
  }

  const choices = community.research.availableChoices();
  if (choices.length === 0) {
    const done = document.createElement('div');
    done.className = 'nv-goal-picker-subtitle';
    done.textContent = 'There is nothing left to research — the tree is complete.';
    root.appendChild(done);
    return root;
  }

  for (const node of choices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nv-goal-choice';
    const meta = NODE_META[node as TechNode];
    const cost = NODE_COST_TICKS[node as TechNode];

    const name = document.createElement('div');
    name.className = 'nv-goal-choice-name';
    name.textContent = meta?.name ?? node;

    const metaRow = document.createElement('div');
    metaRow.className = 'nv-goal-choice-meta';
    metaRow.textContent = `Tier ${meta?.tier ?? '?'} · ${cost.toLocaleString()} RP · ${meta?.instrument ?? ''}`;

    const flavour = document.createElement('div');
    flavour.className = 'nv-goal-choice-flavour';
    flavour.textContent = meta?.grants ?? '';

    btn.appendChild(name);
    btn.appendChild(metaRow);
    btn.appendChild(flavour);

    btn.addEventListener('click', () => {
      community.research.setGoal(node as TechNode);
      opts.onPick?.(node as TechNode);
    });
    root.appendChild(btn);
  }

  if (!opts.hideDefer) {
    const defer = document.createElement('button');
    defer.type = 'button';
    defer.className = 'nv-goal-defer';
    defer.textContent = 'Defer the choice';
    defer.addEventListener('click', () => {
      opts.onDefer?.();
    });
    root.appendChild(defer);
  }

  return root;
}
