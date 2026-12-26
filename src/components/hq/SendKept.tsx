'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { sendQueuedTick } from '@/app/(staff)/cases/actions';
import { sendQueuedRound } from '@/app/(staff)/inpatients/actions';
import { readTicks, sendTicks } from '@/lib/checklist-queue';
import { readQueue, sendQueue } from '@/lib/round-queue';

/**
 * Papers ticked and bedside rounds taken without a network are kept on the phone. They are sent as soon as there is a network again, from whatever screen the person is on:
 * nobody has to go back to the page and press a button.
 */
export function SendKept() {
  const router = useRouter();
  useEffect(() => {
    const go = async () => {
      if (!navigator.onLine) return; let sent = 0;
      if (readTicks().some((t) => !t.refused)) sent += (await sendTicks(sendQueuedTick)).sent;
      if (readQueue().some((r) => !r.refused)) sent += (await sendQueue(sendQueuedRound)).sent;
      if (sent > 0) { router.refresh(); window.dispatchEvent(new Event('h1:changed')); }
    };
    const again = () => void go(); again(); window.addEventListener('online', again); const t = setInterval(again, 60_000);
    return () => { window.removeEventListener('online', again); clearInterval(t); };
  }, [router]);
  return null;
}
