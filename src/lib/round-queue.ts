// Bedside rounds waiting on this phone to be sent. Browser only.
export type QueuedRound = {
  client_ref: string; admission_id: string; label: string; done_at: string;
  /** Who took the round. Only that person's sign-in sends it. */
  staff_id: string;
  doctor: number; nursing: number; room: number; food: number; billing: number; comment: string;
  /** Set when the server refused it for good (for example the patient has gone home). */
  refused?: string;
};
export type SendResult = { ok: true } | { ok: false; retry: boolean; reason: string };

const KEY = 'h1.rounds.queue';
const EVENT = 'h1-rounds-queue';

export function readQueue(): QueuedRound[] {
  try { const v = JSON.parse(window.localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? (v as QueuedRound[]) : []; } catch { return []; }
}
function writeQueue(items: QueuedRound[]) {
  window.localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(EVENT));
}
export function addToQueue(item: QueuedRound) { writeQueue([...readQueue(), item]); }
export function removeFromQueue(ref: string) { writeQueue(readQueue().filter((i) => i.client_ref !== ref)); }
export function onQueueChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn); window.addEventListener('storage', fn);
  return () => { window.removeEventListener(EVENT, fn); window.removeEventListener('storage', fn); };
}

let sending = false;
/** Sends what is waiting, oldest first. Stops at the first one that cannot reach the server; those stay for the next try. */
export async function sendQueue(send: (item: QueuedRound) => Promise<SendResult>): Promise<{ sent: number; left: number }> {
  if (sending) return { sent: 0, left: readQueue().length };
  sending = true;
  let sent = 0;
  try {
    for (const item of readQueue().filter((i) => !i.refused)) {
      let result: SendResult;
      try { result = await send(item); } catch { break; }
      if (result.ok) { removeFromQueue(item.client_ref); sent += 1; continue; }
      if (result.retry) break;
      writeQueue(readQueue().map((i) => (i.client_ref === item.client_ref ? { ...i, refused: result.reason } : i)));
    }
  } finally { sending = false; }
  return { sent, left: readQueue().length };
}
