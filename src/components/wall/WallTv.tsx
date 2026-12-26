'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import type { Pairing, WallAnswer, WallData } from '@/lib/wall';
import { useScreen } from './parts';
import { Wall, type Ask } from './Wall';

const KEY = 'h1_wall'; const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } }; const write = (v: string | null) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* A browser that keeps nothing asks for a new number after a restart. */ } };
type Reply = WallAnswer & { build?: string };

/** The page a TV opens. New: it shows a number to be typed in Settings. Connected: it shows its picture, also after a power cut. It loads itself again when the app has a new version. */
export function WallTv({ build }: { build: string }) {
  const token = useRef<string | null>(null); const [pair, setPair] = useState<Pairing | null>(null); const [d, setD] = useState<WallData | null>(null); const [off, setOff] = useState(false); const [lost, setLost] = useState(false);
  const send = useCallback(async (body: Record<string, string>): Promise<Reply> => {
    const r = await fetch('/api/public/wall', { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(String(r.status)); const a = (await r.json()) as Reply;
    if (a.build && a.build !== build) { let last = 0; try { last = Number(sessionStorage.getItem('h1_wall_again')) || 0; } catch { /* no storage: at most once an hour below */ } if (Date.now() - last > 3_600_000) { try { sessionStorage.setItem('h1_wall_again', String(Date.now())); window.location.reload(); } catch { /* stay on this version */ } } }
    return a;
  }, [build]);
  useEffect(() => {
    if (d) return; let on = true; let t: ReturnType<typeof setTimeout>; token.current ??= read();
    const look = async () => {
      let wait = 4;
      try {
        const a = await send(token.current ? { token: token.current } : {}); if (!on) return; setLost(false);
        if ('gone' in a) { token.current = null; write(null); setPair(null); wait = 1; }
        else if ('busy' in a) wait = 30;
        else if ('code' in a) { if (a.token) { token.current = a.token; write(a.token); } setPair({ code: a.code, until: a.until }); }
        else if ('kind' in a && a.kind) { setOff(false); setPair(null); setD(a); return; }
      } catch { if (on) setLost(true); wait = 8; }
      if (on) t = setTimeout(look, wait * 1_000);
    };
    void look(); return () => { on = false; clearTimeout(t); };
  }, [d, send]);
  const ask = useCallback<Ask>((have) => send({ token: token.current ?? '', ...(have ? { have } : {}) }), [send]);
  if (d) return <Wall first={d} ask={ask} onGone={() => { token.current = null; write(null); setOff(true); setD(null); }} />;
  return <Pair pair={pair} off={off} lost={lost} />;
}

/** The number a manager types in Settings. */
function Pair({ pair, off, lost }: { pair: Pairing | null; off: boolean; lost: boolean }) {
  const box = useScreen(); const [at, setAt] = useState(''); useEffect(() => { setAt(window.location.host); }, []); if (!box) return <main className="h-screen bg-ink-900" aria-busy="true" />;
  return (
    <main className="flex h-screen flex-col overflow-hidden bg-ink-900 text-white">
      <div className="brand-bar h-[0.35rem] shrink-0" aria-hidden />
      <div className="grid flex-1 place-items-center px-[3rem] text-center"><div>
        <span className="inline-block rounded-[0.8rem] bg-white px-[1.4rem] py-[0.7rem]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/health1-logo.webp" alt="Health1" className="h-[6rem] w-auto" /></span>
        <h1 className="mt-[2.4rem] text-[3rem] font-semibold leading-[3.8rem]">{off ? 'This screen was disconnected' : 'Connect this screen'}</h1>
        {pair ? <p className="mt-[1.6rem] text-[13rem] font-bold leading-none tracking-[0.06em] tabular-nums" role="status">{pair.code.slice(0, 3)}<span className="inline-block w-[2.4rem]" />{pair.code.slice(3)}</p> : lost ? <p className="mt-[2.4rem] flex items-center justify-center text-[2.4rem]"><WifiOff className="mr-[1rem] h-[2.8rem] w-[2.8rem]" aria-hidden />No connection. The number comes as soon as there is one.</p> : <p className="mt-[2.4rem] text-[2.4rem] text-white/80" aria-busy="true">One moment…</p>}
        <p className="mx-auto mt-[2.4rem] max-w-[72rem] text-[2rem] leading-[3rem] text-white/90">On a phone or computer: sign in at <b className="font-semibold">{at}</b>, open <b className="font-semibold">Settings</b>, then <b className="font-semibold">Screens on the wall</b>, and type this number.</p>
        <p className="mt-[1rem] text-[1.5rem] text-white/75">A new number comes every 15 minutes. Nobody signs in on this screen.</p>
      </div></div>
    </main>
  );
}
