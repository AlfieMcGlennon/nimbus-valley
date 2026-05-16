import { describe, it, expect, vi } from 'vitest';

import { EventBus, ResearchLog, TIER_COST_TICKS, unlockedTiersFor } from '@/simulation';

describe('TechTree', () => {
  it('starts at tier 0 with no progress', () => {
    const log = new ResearchLog('c0');
    expect(log.currentTier).toBe(0);
    expect(log.progressTicks).toBe(0);
    expect(unlockedTiersFor(log)).toEqual([0]);
  });

  it('accumulates progress and unlocks tiers on threshold', () => {
    const bus = new EventBus();
    const events = vi.fn();
    bus.on('tech_unlocked', events);
    const log = new ResearchLog('c0');
    log.autoPickOnUnlock = true;
    log.setGoal(log.autoPickGoal());

    log.contribute(TIER_COST_TICKS[1] - 1, bus, 0);
    expect(log.currentTier).toBe(0);

    log.contribute(1, bus, 1);
    expect(log.currentTier).toBe(1);
    expect(events).toHaveBeenCalledOnce();
    expect(events.mock.calls[0]![0]!.tier).toBe(1);
  });

  it('unlocks multiple tiers from a single large contribution', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c0');
    log.autoPickOnUnlock = true;
    log.setGoal(log.autoPickGoal());
    const cost012 = TIER_COST_TICKS[1] + TIER_COST_TICKS[2];
    log.contribute(cost012, bus, 10);
    expect(log.currentTier).toBe(2);
    expect(unlockedTiersFor(log)).toEqual([0, 1, 2]);
  });

  it('stops at tier 6 once every node is unlocked', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c0');
    log.autoPickOnUnlock = true;
    log.setGoal(log.autoPickGoal());
    // v3.x/balance/7 — all 19 nodes summed cost ~273k RP; pump enough to
    // cross every threshold along the autopick path.
    log.contribute(400_000, bus, 0);
    expect(log.currentTier).toBe(6);
  });

  it('snapshot round-trips', () => {
    const bus = new EventBus();
    const log = new ResearchLog('c0');
    log.autoPickOnUnlock = true;
    log.setGoal(log.autoPickGoal());
    log.contribute(TIER_COST_TICKS[1] + TIER_COST_TICKS[2] + 5, bus, 0);
    const snap = log.toSnapshot();
    const revived = new ResearchLog('c0');
    revived.restoreFromSnapshot(snap);
    expect(revived.currentTier).toBe(log.currentTier);
    expect(revived.progressTicks).toBe(log.progressTicks);
  });
});
