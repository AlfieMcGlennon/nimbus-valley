// SelectionStore — tiny observable for which agent (if any) is selected.
//
// Both GameScene (writes on click, reads for highlight) and AgentInspector
// (reads on change, rendered when non-null) hold a reference to the same
// instance. Constructed once in main.ts and passed through Phaser's registry.

export type SelectionListener = (agentId: number | null) => void;

export class SelectionStore {
  private current: number | null = null;
  private readonly listeners: Set<SelectionListener> = new Set();

  get selectedAgentId(): number | null {
    return this.current;
  }

  select(id: number | null): void {
    if (this.current === id) return;
    this.current = id;
    for (const l of [...this.listeners]) l(id);
  }

  subscribe(listener: SelectionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
