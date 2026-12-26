'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, WifiOff } from 'lucide-react';
import { askAgain, BOARD_WORDS, callsOf, freshCalls, WALL_WORDS, type Call, type WallAnswer, type WallData } from '@/lib/wall';
import { BedsWall, StaysWall } from './BoardWalls';
import { CommandWall, EventWall } from './CommandWall';
import { OpdWall } from './OpdWall';
import { timeOf, useClock, useScreen } from './parts';

/** Two soft tones, as in a railway station. Browsers allow sound only after somebody has touched the screen once. */
function useChime(): { ring: () => void; silent: boolean; wake: () => void } {
  const box = useRef<AudioContext | null>(null); const [silent, setSilent] = useState(false);
  const get = useCallback(() => { if (!box.current && typeof AudioContext !== 'undefined') { box.current = new AudioContext(); box.current.onstatechange = () => setSilent(box.current?.state !== 'running'); } return box.current; }, []);
  useEffect(() => { const a = get(); setSilent(a !== null && a.state !== 'running'); return () => { void box.current?.close().catch(() => undefined); box.current = null; }; }, [get]);
  const wake = useCallback(() => { void get()?.resume().then(() => setSilent(false)).catch(() => undefined); }, [get]);
  const ring = useCallback(() => {
    const a = get(); if (!a || a.state !== 'running') return;
    ([[659.25, 0], [523.25, 0.42]] as const).forEach(([f, at]) => { const o = a.createOscillator(); const g = a.createGain(); const t = a.currentTime + at; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 1.15); });
  }, [get]);
  return { ring, silent, wake };
}

const RINGS_FOR = 8_000;
/** Shows every new call for a few seconds, one after the other, and then the last one until the next. */
function useCalls(d: WallData | null, ring: () => void): { call: Call | null; fresh: boolean } {
  const seen = useRef<Set<string> | null>(null); const line = useRef<Call[]>([]); const [on, setOn] = useState<Call | null>(null); const [fresh, setFresh] = useState(false); const busy = useRef<ReturnType<typeof setTimeout> | null>(null); const last = useRef<Call | null>(null);
  const step = useCallback(() => { const c = line.current.shift(); if (!c) { busy.current = null; setFresh(false); setOn(null); return; } setOn(c); setFresh(true); ring(); busy.current = setTimeout(step, RINGS_FOR); }, [ring]);
  useEffect(() => {
    if (d?.kind !== 'opd') return; const now = freshCalls(seen.current, d); seen.current = new Set(callsOf(d).map((c) => c.key)); last.current = callsOf(d)[0] ?? null;
    if (now.length > 0) { line.current.push(...now); if (!busy.current) step(); }
  }, [d, step]);
  useEffect(() => () => { if (busy.current) clearTimeout(busy.current); }, []);
  return { call: on ?? (d?.kind === 'opd' ? callsOf(d)[0] ?? null : null), fresh };
}

/** Keeps a TV or tablet awake as long as the page is open. */
function useAwake() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null; const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const on = () => { if (document.visibilityState === 'visible') void nav.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => undefined); };
    on(); document.addEventListener('visibilitychange', on); return () => { document.removeEventListener('visibilitychange', on); void lock?.release().catch(() => undefined); };
  }, []);
}

export type Ask = (have: string | null) => Promise<WallAnswer>;
/**
 * One screen on a wall. It asks for news by itself, keeps the last picture when the connection is lost and says so, turns pages when not everything fits,
 * and rings when a patient is called. `onGone` is told when the screen was switched off in Settings.
 */
export function Wall({ first, ask, onGone, hint }: { first: WallData; ask: Ask; onGone?: () => void; /** A line for a colleague who looks at it on a computer. */ hint?: React.ReactNode }) {
  const [d, setD] = useState<WallData>(first); const [lost, setLost] = useState(false); const ok = useRef(0); const mark = useRef(first.mark ?? null); const box = useScreen(); const now = useClock(d.at); const { ring, silent, wake } = useChime(); const { call, fresh } = useCalls(d, ring); const [full, setFull] = useState(false); const [hand, setHand] = useState(true); useAwake();
  const latest = useRef(d); latest.current = d; const gone = useRef(onGone); gone.current = onGone;
  useEffect(() => {
    let on = true; let t: ReturnType<typeof setTimeout>; ok.current = performance.now();
    const look = async () => {
      try { const a = await ask(mark.current); if (!on) return; if ('gone' in a) { gone.current?.(); return; } if ('kind' in a && a.kind) { mark.current = a.mark ?? null; setD(a); } ok.current = performance.now(); setLost(false); } catch { if (on && performance.now() - ok.current > 40_000) setLost(true); }
      if (on) t = setTimeout(look, askAgain(latest.current) * 1_000);
    };
    t = setTimeout(look, askAgain(latest.current) * 1_000); const back = () => { clearTimeout(t); void look(); }; window.addEventListener('online', back);
    return () => { on = false; clearTimeout(t); window.removeEventListener('online', back); };
  }, [ask]);
  useEffect(() => { const f = () => setFull(Boolean(document.fullscreenElement)); f(); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  // The buttons stand over the picture for the first minute and after somebody has moved the mouse or touched the screen.
  useEffect(() => {
    let t = setTimeout(() => setHand(false), 60_000); const on = () => { setHand(true); clearTimeout(t); t = setTimeout(() => setHand(false), 8_000); };
    window.addEventListener('pointermove', on); window.addEventListener('pointerdown', on); window.addEventListener('keydown', on); return () => { clearTimeout(t); window.removeEventListener('pointermove', on); window.removeEventListener('pointerdown', on); window.removeEventListener('keydown', on); };
  }, []);
  const start = () => { wake(); void document.documentElement.requestFullscreen?.().catch(() => undefined); };
  if (!box) return <main className="h-screen bg-ink-900" aria-busy="true" />;
  const lang = d.languages[0] ?? 'en';
  return (
    <main lang={lang} className="relative flex h-screen flex-col overflow-hidden bg-ink-900 text-white" onClick={wake}>
      <div className="brand-bar h-[0.35rem] shrink-0" aria-hidden />
      {d.kind === 'opd' ? <OpdWall d={d} box={box} now={now} call={call} ring={fresh} /> : d.kind === 'beds' ? <BedsWall d={d} box={box} now={now} /> : d.kind === 'stays' ? <StaysWall d={d} box={box} now={now} /> : d.kind === 'command' ? <CommandWall d={d} box={box} now={now} /> : <EventWall d={d} now={now} />}
      {lost ? <p role="alert" className="absolute bottom-0 left-0 right-0 flex items-center bg-red-700 px-[2rem] py-[0.9rem] text-[1.7rem] font-semibold"><WifiOff className="mr-[1rem] h-[2.2rem] w-[2.2rem] shrink-0" aria-hidden />{d.kind === 'opd' ? <span>{d.languages.map((l) => WALL_WORDS[l].lost).join('   ')}</span> : <span>{BOARD_WORDS[lang].lost} {timeOf(Date.parse(d.at))}</span>}</p> : null}
      {hand && (!full || (d.kind === 'opd' && silent)) ? <button type="button" onClick={start} className="absolute bottom-[0.6rem] right-[2rem] flex items-center rounded-[0.5rem] bg-white px-[1rem] py-[0.55rem] text-[1.2rem] font-semibold text-ink-950 shadow-lg hover:bg-teal-50"><Maximize2 className="mr-[0.6rem] h-[1.3rem] w-[1.3rem]" aria-hidden />{d.kind === 'opd' ? 'Full screen, with sound' : 'Full screen'}</button> : null}
      {hint && hand && !full ? <div className="absolute bottom-[0.6rem] left-[2rem] max-w-[80rem] rounded-[0.5rem] bg-white px-[1rem] py-[0.55rem] text-[1.2rem] text-ink-950 shadow-lg">{hint}</div> : null}
    </main>
  );
}
