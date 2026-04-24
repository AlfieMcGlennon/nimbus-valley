import { describe, it, expect, vi } from 'vitest';

import { EventBus, type SimEvent, type TickEvent } from '@/simulation';

describe('EventBus', () => {
  it('delivers typed events to matching handlers only', () => {
    const bus = new EventBus();
    const onTick = vi.fn();
    const onSeason = vi.fn();
    bus.on('tick', onTick);
    bus.on('season_change', onSeason);

    const tickEvent: TickEvent = {
      type: 'tick',
      tick: 10,
      gameDay: 1,
      year: 0,
      season: 'spring',
    };
    bus.emit(tickEvent);

    expect(onTick).toHaveBeenCalledWith(tickEvent);
    expect(onSeason).not.toHaveBeenCalled();
  });

  it('unsubscribe returned from on() stops delivery', () => {
    const bus = new EventBus();
    const handler = vi.fn();
    const off = bus.on('tick', handler);
    off();
    bus.emit({ type: 'tick', tick: 0, gameDay: 0, year: 0, season: 'spring' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('onAny receives every event type', () => {
    const bus = new EventBus();
    const received: SimEvent['type'][] = [];
    bus.onAny((e) => received.push(e.type));
    bus.emit({ type: 'tick', tick: 0, gameDay: 0, year: 0, season: 'spring' });
    bus.emit({
      type: 'season_change',
      tick: 1,
      from: 'spring',
      to: 'summer',
      year: 0,
    });
    expect(received).toEqual(['tick', 'season_change']);
  });

  it('does not halt dispatch if one handler throws', () => {
    const bus = new EventBus();
    const errors: unknown[] = [];
    bus.onHandlerError = (error) => errors.push(error);
    const first = vi.fn(() => {
      throw new Error('boom');
    });
    const second = vi.fn();
    bus.on('tick', first);
    bus.on('tick', second);

    bus.emit({ type: 'tick', tick: 0, gameDay: 0, year: 0, season: 'spring' });

    expect(first).toHaveBeenCalled();
    expect(second).toHaveBeenCalled();
    expect(errors).toHaveLength(1);
  });

  it('allows a handler to unsubscribe mid-dispatch without skipping peers', () => {
    const bus = new EventBus();
    const hits: string[] = [];
    const offA = bus.on('tick', () => {
      hits.push('a');
      offA();
    });
    bus.on('tick', () => hits.push('b'));

    bus.emit({ type: 'tick', tick: 0, gameDay: 0, year: 0, season: 'spring' });
    bus.emit({ type: 'tick', tick: 1, gameDay: 0, year: 0, season: 'spring' });

    expect(hits).toEqual(['a', 'b', 'b']);
  });
});
