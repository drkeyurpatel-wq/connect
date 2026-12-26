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

/**
 * On the phone a patient opens over the list. The phone's own Back key closes the patient again and leaves the person on the list, instead of taking
 * them out of it. "depth" is how many things lie over the list: a patient is one, a report opened over the patient two.
 */
export function useBackCloses(depth: number, close: () => void) {
  const pushed = useRef(0); const skip = useRef(false); const shut = useRef(close); shut.current = close;
  useEffect(() => {
    if (window.innerWidth >= 1280 && pushed.current === 0) return;
    while (pushed.current < depth) { window.history.pushState({ ...window.history.state }, '', window.location.href); pushed.current += 1; }
    if (pushed.current > depth) { const n = pushed.current - depth; pushed.current = depth; skip.current = true; window.history.go(-n); }
  }, [depth]);
  useEffect(() => {
    const pop = () => { if (skip.current) { skip.current = false; return; } if (pushed.current > 0) { pushed.current -= 1; shut.current(); } };
    window.addEventListener('popstate', pop); return () => window.removeEventListener('popstate', pop);
  }, []);
}

/** The patient open beside a board, kept in the address so that a reload or a shared link shows the same. */
export function useOpen(start: string | null): [string | null, (id: string | null) => void] {
  const [open, set] = useState(start);
  const show = useCallback((id: string | null) => {
    set(id); const u = new URL(window.location.href); if (id) u.searchParams.set('open', id); else u.searchParams.delete('open'); window.history.replaceState(window.history.state, '', u.pathname + u.search);
  }, []);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('input, select, textarea, [role=dialog]')) show(null); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [show]);
  useBackCloses(open ? 1 : 0, () => show(null));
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
