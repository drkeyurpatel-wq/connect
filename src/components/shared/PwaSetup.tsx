'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { sendQueuedRound } from '@/app/inpatients/actions';
import { readQueue, sendQueue } from '@/lib/round-queue';

/**
 * Runs on every screen: switches on the service worker (so the app can be installed and Rounds opens with no network),
 * and sends any bedside rounds that were saved on this phone while the network was down.
 */
export function PwaSetup() {
  const pathname = usePathname();
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    navigator.serviceWorker.ready.then((reg) => {
      // On the sign-in screen nobody is signed in, so the kept copy of the Rounds screen is thrown away.
      if (pathname === '/login') { reg.active?.postMessage({ type: 'forget-pages' }); return; }
      const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.includes('/_next/static/'));
      reg.active?.postMessage({ type: 'keep-code', urls });
    }).catch(() => undefined);
  }, [pathname]);
  useEffect(() => {
    const flush = () => { if (navigator.onLine && pathname !== '/login' && readQueue().some((i) => !i.refused)) void sendQueue(sendQueuedRound); };
    flush();
    window.addEventListener('online', flush);
    const timer = setInterval(flush, 60_000);
    return () => { window.removeEventListener('online', flush); clearInterval(timer); };
  }, [pathname]);
  return null;
}
