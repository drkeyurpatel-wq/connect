'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { cx } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { dayName, daysFrom } from '@/lib/due';

/** The days of a list side by side, with how many are on each, and any other day from the calendar. Today has the plain address. */
export function DayStrip({ path, days, current, keep }: { path: string; days: { day: string; n?: number }[]; current: string; keep?: Record<string, string> }) {
  const router = useRouter(); const box = useRef<HTMLElement>(null);
  // On a phone the strip slides: bring the open day into view, without moving the page.
  useEffect(() => { const b = box.current; const on = b?.querySelector<HTMLElement>('[aria-current=date]'); if (b && on) b.scrollLeft = on.offsetLeft - b.offsetLeft - (b.clientWidth - on.offsetWidth) / 2; }, [current]);
  const to = (day: string) => { const q = new URLSearchParams({ ...(daysFrom(day) === 0 ? {} : { date: day }), ...keep }).toString(); return q ? `${path}?${q}` : path; };
  return (
    <nav ref={box} aria-label="Day" className="-mx-3 flex max-w-[calc(100%+1.5rem)] items-center gap-1 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:max-w-full sm:px-0">
      {days.map((d) => { const on = d.day === current; return (
        <Link key={d.day} href={to(d.day)} aria-current={on ? 'date' : undefined} className={cx('flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-grid lg:h-8', on ? 'border-brand bg-teal-50 font-semibold text-teal-900' : 'border-line bg-white text-slate-700 hover:border-brand')}>
          <span>{daysFrom(d.day) === -1 ? 'Yesterday' : dayName(d.day)}</span>{d.n === undefined ? null : <span className="text-xs tabular-nums text-slate-600" data-keep-words>{d.n}</span>}</Link>); })}
      <input type="date" aria-label="Another day" value={current} onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) router.push(to(e.target.value)); }} className="h-11 shrink-0 rounded-md border border-line bg-white px-2 text-base text-slate-700 hover:border-brand lg:h-8 lg:text-grid" />
    </nav>
  );
}
