'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { poll } from '@/lib/presence';

/** Keeps a board fresh: twice a minute while it is in front, at once when the person comes back to it, and after every step. */
export function useLive<T>(url: string, first: T, seconds = 30): { data: T; load: () => Promise<void>; stale: boolean } {
  const [data, setData] = useState(first); const [stale, setStale] = useState(false); const n = useRef(0);
  const load = useCallback(async () => {
    const me = ++n.current;
    try { const r = await poll(url); if (me !== n.current) return; if (r.ok) { setData((await r.json()) as T); setStale(false); } else setStale(true); } catch { if (me === n.current) setStale(true); }
  }, [url]);
  useEffect(() => { setData(first); }, [first]);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') void load(); }; const t = setInterval(tick, seconds * 1000); document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [load, seconds]);
  return { data, load, stale };
}

/** The patient open beside a board, kept in the address so that a reload or a shared link shows the same. */
export function useOpen(start: string | null): [string | null, (id: string | null) => void] {
  const [open, set] = useState(start);
  const show = useCallback((id: string | null) => {
    set(id); const u = new URL(window.location.href); if (id) u.searchParams.set('open', id); else u.searchParams.delete('open'); window.history.replaceState(window.history.state, '', u.pathname + u.search);
  }, []);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('input, select, textarea, [role=dialog]')) show(null); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [show]);
  return [open, show];
}

/**
 * The time for "how long ago" on a list or a board. First the moment it was read, so that the server and the browser draw the same words. Then it
 * runs on, by the server's clock: a hospital computer whose clock is wrong still shows the right waiting times.
 */
export function useNow(at: string, seconds = 20): number {
  const [now, setNow] = useState(() => Date.parse(at));
  useEffect(() => { const ahead = Date.parse(at) - Date.now(); const tick = () => setNow(Date.now() + ahead); tick(); const t = setInterval(tick, seconds * 1000); return () => clearInterval(t); }, [at, seconds]);
  return now;
}
