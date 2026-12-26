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

  it('sends what was tapped while another one was on its way, and whoever asks again waits for the same run', async () => {
    addTick(tick('a', 'done', '1')); const sent: string[] = []; let free: () => void = () => undefined; const gate = new Promise<void>((r) => { free = r; });
    const send = async (t: { client_ref: string }) => { sent.push(t.client_ref); if (t.client_ref === '1') await gate; return { ok: true } as const; };
    const first = sendTicks(send); addTick(tick('b', 'done', '2')); const second = sendTicks(send); free();
    expect(await second).toEqual({ sent: 2, left: 0 }); expect(await first).toEqual({ sent: 2, left: 0 }); expect(sent).toEqual(['1', '2']); expect(readTicks()).toEqual([]);
  });

  it('a changed mind while the first tap is on its way is sent after it', async () => {
    addTick(tick('a', 'done', '1')); const sent: string[] = [];
    const run = sendTicks(async (t) => { sent.push(t.status); if (t.client_ref === '1') addTick(tick('a', 'pending', '2')); return { ok: true }; });
    expect(await run).toEqual({ sent: 2, left: 0 }); expect(sent).toEqual(['done', 'pending']);
  });
});

const { addToQueue, readQueue, sendQueue } = await import('@/lib/round-queue');
describe('bedside rounds saved on the phone', () => {
  beforeEach(() => store.clear());
  const round = (ref: string) => ({ client_ref: ref, admission_id: 'x', label: ref, done_at: new Date().toISOString(), staff_id: 's', doctor: 5, nursing: 5, room: 5, food: 5, billing: 5, comment: '' });
  it('a round finished while another is on its way goes out with it', async () => {
    addToQueue(round('1')); const sent: string[] = [];
    const r = await sendQueue(async (x) => { sent.push(x.client_ref); if (x.client_ref === '1') addToQueue(round('2')); return { ok: true }; });
    expect(r).toEqual({ sent: 2, left: 0 }); expect(sent).toEqual(['1', '2']); expect(readQueue()).toEqual([]);
  });
});
