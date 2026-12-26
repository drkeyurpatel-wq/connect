// Pre-admission checklist ticks waiting on this phone to be sent. Browser only. Same rules as bedside rounds (round-queue.ts).
export type QueuedTick = {
  client_ref: string; item_id: string; case_id: string; label: string;
  status: 'done' | 'waived' | 'blocked' | 'pending'; note: string;
  /** When the tick was made on the phone. A newer change on the server wins. */
  changed_at: string;
  /** Who made it. Only that person's sign-in sends it. */
  staff_id: string;
  refused?: string;
};
export type SendResult = { ok: true } | { ok: false; retry: boolean; reason: string };

const KEY = 'h1.checklist.queue';
const EVENT = 'h1-checklist-queue';

export function readTicks(): QueuedTick[] {
  try { const v = JSON.parse(window.localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? (v as QueuedTick[]) : []; } catch { return []; }
}
function write(items: QueuedTick[]) {
  window.localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(EVENT));
}
/** Adds a tick. A later tick on the same item replaces an earlier one still waiting, so only the last decision is sent. */
export function addTick(item: QueuedTick) { write([...readTicks().filter((i) => i.item_id !== item.item_id || i.refused), item]); }
export function removeTick(ref: string) { write(readTicks().filter((i) => i.client_ref !== ref)); }
export function onTicksChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn); window.addEventListener('storage', fn);
  return () => { window.removeEventListener(EVENT, fn); window.removeEventListener('storage', fn); };
}

let run: Promise<{ sent: number; left: number }> | null = null;
const next = (tried: Set<string>) => readTicks().find((i) => !i.refused && !tried.has(i.client_ref));
/**
 * Sends what is waiting, oldest first. Stops at the first one that cannot reach the server; those stay for the next try. There is only one run at a time: a tick
 * made while it is going goes out with it, and whoever asks again waits for the same run.
 */
export function sendTicks(send: (item: QueuedTick) => Promise<SendResult>): Promise<{ sent: number; left: number }> {
  run ??= (async () => {
    let sent = 0; const tried = new Set<string>();
    for (let item = next(tried); item; item = next(tried)) {
      const ref = item.client_ref; tried.add(ref);
      let result: SendResult;
      try { result = await send(item); } catch { break; }
      if (result.ok) { removeTick(ref); sent += 1; continue; }
      if (result.retry) break;
      const { reason } = result; write(readTicks().map((i) => (i.client_ref === ref ? { ...i, refused: reason } : i)));
    }
    return { sent, left: readTicks().length };
  })().finally(() => { run = null; });
  return run;
}
