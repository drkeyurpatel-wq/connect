'use client';

import { useEffect, useRef, useState } from 'react';
import { unitOf, type WallData, type WallLang } from '@/lib/wall';

const IST = 330 * 60_000;
/** Everything on a wall screen is written in units of the screen (1rem = one unit), so it looks the same on every TV. Gives the screen's size in units, null until it is known. */
export function useScreen(): { w: number; h: number } | null {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const on = () => { const u = unitOf(window.innerWidth, window.innerHeight); document.documentElement.style.fontSize = `${u}px`; setBox({ w: window.innerWidth / u, h: window.innerHeight / u }); };
    on(); window.addEventListener('resize', on); return () => { window.removeEventListener('resize', on); document.documentElement.style.fontSize = ''; };
  }, []);
  return box;
}

/** The time of the server, counted on by the screen: the clock inside a TV is often wrong. */
export function useClock(at: string): number {
  const base = useRef({ at: '', off: 0 }); if (base.current.at !== at) base.current = { at, off: Date.parse(at) - Date.now() };
  const [now, setNow] = useState(() => Date.parse(at)); useEffect(() => { const t = setInterval(() => setNow(Date.now() + base.current.off), 1_000); return () => clearInterval(t); }, []);
  return now;
}
export const timeOf = (t: number) => { const d = new Date(t + IST); const h = d.getUTCHours(); return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
const dateOf = (t: number, lang: WallLang) => { try { return new Intl.DateTimeFormat(`${lang}-IN-u-nu-latn`, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(t); } catch { return ''; } };

/** Turns the pages of a screen that has more than one, by itself. */
export function usePages(n: number, seconds = 12): number {
  const [at, setAt] = useState(0); useEffect(() => { if (n < 2) return; const t = setInterval(() => setAt((x) => x + 1), seconds * 1_000); return () => clearInterval(t); }, [n, seconds]);
  return n < 2 ? 0 : at % n;
}
export const Dots = ({ n, at }: { n: number; at: number }) => (n < 2 ? null : <span className="flex items-center" role="img" aria-label={`${at + 1} / ${n}`}>{Array.from({ length: n }, (_, i) => <span key={i} className={`ml-[0.6rem] h-[0.8rem] rounded-full ${i === at ? 'w-[2.2rem] bg-white' : 'w-[0.8rem] bg-white/35'}`} aria-hidden />)}</span>);

/** The hospital, what the screen shows, the time and the date. */
export function WallHead({ d, title, now }: { d: WallData; title: string; now: number }) {
  const first = d.languages[0] ?? 'en'; const second = d.languages[1]; const name = d.place[first] ?? d.place.en ?? ''; const other = second ? d.place[second] ?? '' : '';
  return (
    <header className="flex h-[6rem] shrink-0 items-center px-[2rem]">
      <span className="rounded-[0.6rem] bg-white px-[0.9rem] py-[0.35rem]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/health1-logo.webp" alt="Health1" className="h-[3.4rem] w-auto" /></span>
      <div className="ml-[1.4rem] min-w-0"><h1 className="truncate text-[2.1rem] font-semibold leading-[2.6rem]">{name.replace(/^Health1\s+/, '')}{other && other !== name ? <span className="ml-[1rem] text-[1.6rem] font-normal text-white/75">{other}</span> : null}</h1><p className="truncate text-[1.3rem] leading-[1.8rem] text-white/80">{title}</p></div>
      <div className="ml-auto shrink-0 pl-[1rem] text-right"><p className="text-[2.7rem] font-semibold leading-[3rem] tabular-nums" suppressHydrationWarning>{timeOf(now)}</p><p className="text-[1.2rem] leading-[1.7rem] text-white/80" suppressHydrationWarning>{dateOf(now, first)}</p></div>
    </header>
  );
}

/** The row of numbers under the head; two rows on an upright screen. */
export function Nums({ upright, children }: { upright: boolean; children: React.ReactNode }) {
  return upright ? <ul className="wall-nums grid h-[10.8rem] shrink-0 grid-cols-4 px-[2rem]" style={{ gridAutoRows: '5.1rem', gap: '0.6rem' }}>{children}</ul> : <ul className="flex h-[5.2rem] shrink-0 px-[2rem]">{children}</ul>;
}
/** One number of the row on top. Its colour is the colour of the tiles below. */
export function Num({ n, label, mark, loud }: { n: number; label: string; mark?: string; loud?: boolean }) {
  return <li className={`flex min-w-0 flex-1 items-center rounded-[0.6rem] px-[1rem] ${loud ? 'bg-red-600' : 'bg-white/10'} mr-[0.6rem] last:mr-0`}>{mark ? <span className={`mr-[0.8rem] h-[2.6rem] w-[0.7rem] shrink-0 rounded-[0.2rem] ${mark}`} aria-hidden /> : null}<span className="min-w-0"><b className="block text-[2.7rem] font-semibold leading-[3rem] tabular-nums">{n.toLocaleString('en-IN')}</b><span className={`block truncate text-[1.15rem] leading-[1.5rem] ${loud ? 'text-white' : 'text-white/90'}`}>{label}</span></span></li>;
}
