'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/**
 * A thin teal bar across the top that starts the moment a link or a form button is pressed and finishes when the new screen
 * arrives, so a tap is always seen even while the server is still answering.
 */
export function NavProgress() {
  const path = usePathname();
  const search = useSearchParams();
  const [width, setWidth] = useState(0);
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setWidth(100);
    setTimeout(() => { setOn(false); setWidth(0); }, 250);
  };
  const start = () => {
    if (timer.current) return;
    setOn(true); setWidth(12);
    timer.current = setInterval(() => setWidth((w) => (w < 85 ? w + (90 - w) * 0.08 : w)), 200);
  };

  useEffect(() => { stop(); }, [path, search]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest('a');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const href = a.getAttribute('href') ?? '';
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      start();
    };
    const onSubmit = () => { start(); setTimeout(() => { if (timer.current) stop(); }, 15000); };
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    return () => { document.removeEventListener('click', onClick, true); document.removeEventListener('submit', onSubmit, true); };
  }, []);

  if (!on) return null;
  return <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]"><div className="h-full bg-teal-600 shadow-[0_0_8px_rgba(13,148,136,0.6)] transition-[width] duration-200 ease-out" style={{ width: `${width}%` }} /></div>;
}
