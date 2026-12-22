import { beforeEach, describe, expect, it } from 'vitest';

// A minimal browser for the queue: localStorage and events.
const store = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } },
  addEventListener: (n: string, f: () => void) => { if (!listeners.has(n)) listeners.set(n, new Set()); listeners.get(n)!.add(f); },
  removeEventListener: (n: string, f: () => void) => { listeners.get(n)?.delete(f); },
  dispatchEvent: (e: { type: string }) => { listeners.get(e.type)?.forEach((f) => f()); return true; },
};

const { addTick, readTicks, sendTicks } = await import('@/lib/checklist-queue');
const tick = (item: string, status: 'done' | 'waived' | 'blocked' | 'pending', ref: string) => ({
  client_ref: ref, item_id: item, case_id: 'c', label: `Item ${item}`, status, note: status === 'done' || status === 'pending' ? '' : 'reason', changed_at: new Date().toISOString(), staff_id: 's',
});

describe('checklist ticks saved on the phone', () => {
  beforeEach(() => store.clear());

  it('keeps only the last decision for an item while it waits', () => {
    addTick(tick('a', 'done', '1'));
    addTick(tick('a', 'pending', '2'));
    addTick(tick('b', 'done', '3'));
    expect(readTicks().map((t) => t.client_ref)).toEqual(['2', '3']);
  });

  it('stops at the first one the network cannot carry, and keeps the rest', async () => {
    addTick(tick('a', 'done', '1')); addTick(tick('b', 'done', '2'));
    const r = await sendTicks(async () => ({ ok: false, retry: true, reason: 'no network' }));
    expect(r).toEqual({ sent: 0, left: 2 });
  });

  it('sends in order and marks a refused one so the person can see it', async () => {
    addTick(tick('a', 'done', '1')); addTick(tick('b', 'done', '2'));
    const r = await sendTicks(async (t) => (t.client_ref === '1' ? { ok: true } : { ok: false, retry: false, reason: 'newer change' }));
    expect(r).toEqual({ sent: 1, left: 1 });
    expect(readTicks()[0]).toMatchObject({ client_ref: '2', refused: 'newer change' });
  });
});
