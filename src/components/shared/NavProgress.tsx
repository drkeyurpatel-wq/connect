'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { setGoing } from '@/lib/going';

/**
 * A thin teal bar across the top from the moment a screen is asked for, or something is saved, until the answer is on the screen.
 * It watches the requests themselves, so it never runs on after the work is done, and stays away when a list refreshes by itself.
 */
export function NavProgress() {
  const path = usePathname(); const search = useSearchParams();
  const [width, setWidth] = useState(0); const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null); const open = useRef(0);

  const stop = useCallback(() => {
    setGoing(null);
    if (!timer.current) return;
    clearInterval(timer.current); timer.current = null; setWidth(100);
    setTimeout(() => { if (!timer.current) { setOn(false); setWidth(0); } }, 250);
  }, []);
  const start = useCallback(() => {
    if (timer.current) return;
    setOn(true); setWidth(12);
    timer.current = setInterval(() => setWidth((w) => (w < 85 ? w + (90 - w) * 0.08 : w)), 200);
  }, []);

  useEffect(() => { stop(); }, [path, search, stop]);
  useEffect(() => {
    const real = window.fetch;
    const end = (wait: number) => { open.current -= 1; setTimeout(() => { if (open.current === 0) stop(); }, wait); };
    window.fetch = async (input, init) => {
      const head = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const save = head.has('Next-Action'); const screen = head.has('RSC') && !head.has('Next-Router-Prefetch');
      if (!save && !screen) return real(input, init);
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href); url.searchParams.delete('_rsc');
      if (!save && url.pathname === window.location.pathname && url.search === window.location.search) return real(input, init);
      // The router asks for a screen while it draws, so the bar is switched on just after.
      open.current += 1; queueMicrotask(() => { start(); if (!save) setGoing(url.pathname); });
      try {
        const answer = await real(input, init);
        // A new screen ends the bar when it is drawn (the address changes); this is for an answer that stays on the same screen.
        void answer.clone().arrayBuffer().catch(() => undefined).then(() => end(save ? 150 : 1200));
        return answer;
      } catch (e) { end(0); throw e; }
    };
    return () => { window.fetch = real; };
  }, [start, stop]);

  if (!on) return null;
  return <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]"><div className="h-full bg-teal-600 shadow-[0_0_8px_rgba(13,148,136,0.6)] transition-[width] duration-200 ease-out" style={{ width: `${width}%` }} /></div>;
}
