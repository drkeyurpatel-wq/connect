'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from '@/components/shared/Link';
import { dayMonth, daysFrom } from '@/lib/due';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const near = (day: string) => { const n = daysFrom(day); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : null; };

/** The days of a list as buttons, with how many are on each, and any other day from the calendar. Today has the plain address. */
export function DayStrip({ path, days, current, keep }: { path: string; days: { day: string; n?: number }[]; current: string; keep?: Record<string, string> }) {
  const router = useRouter(); const box = useRef<HTMLElement>(null);
  // On a phone the strip slides: bring the open day into view, without moving the page.
  useEffect(() => { const b = box.current; const on = b?.querySelector<HTMLElement>('[aria-current=date]'); if (b && on) b.scrollLeft = on.offsetLeft - b.offsetLeft - (b.clientWidth - on.offsetWidth) / 2; }, [current]);
  const to = (day: string) => { const q = new URLSearchParams({ ...(daysFrom(day) === 0 ? {} : { date: day }), ...keep }).toString(); return q ? `${path}?${q}` : path; };
  return (
    <nav ref={box} aria-label="Day" className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
      {days.map((d) => {
        const on = d.day === current; const word = near(d.day);
        return (
          <Link key={d.day} href={to(d.day)} aria-current={on ? 'date' : undefined} className={`flex min-h-14 min-w-[5.5rem] shrink-0 flex-col items-center justify-center rounded-lg border px-3 text-base leading-tight ${on ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white hover:border-teal-700'}`}>
            {word ? <span>{word}</span> : <span data-keep-words>{DAYS[new Date(`${d.day}T00:00:00Z`).getUTCDay()]} {dayMonth(d.day)}</span>}
            {d.n === undefined ? null : <span className="text-sm font-normal" data-keep-words>{d.n}</span>}
          </Link>);
      })}
      <label className="flex min-h-14 shrink-0 flex-col justify-center rounded-lg border border-slate-300 px-3 text-sm leading-tight hover:border-teal-700"><span>Another day</span>
        <input type="date" value={current} onChange={(e) => { if (e.target.value) router.push(to(e.target.value)); }} className="w-[8.5rem] bg-transparent text-base outline-none" /></label>
    </nav>
  );
}
