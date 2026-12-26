'use client';

import Link from '@/components/shared/Link';
import { useState } from 'react';
import { Check, ChevronRight, Megaphone, Stethoscope, ClipboardCheck, BedDouble, HeartPulse } from 'lucide-react';
import type { Landmark } from '@/lib/journey-road';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';

const ICON = { found: Megaphone, opd: Stethoscope, plan: ClipboardCheck, stay: BedDouble, recovery: HeartPulse } as const;

/** The milestone road: five landmarks on one line, the days between them, and the chosen landmark's steps below. */
export function JourneyRoad({ road }: { road: Landmark[] }) {
  const start = road.findIndex((m) => m.state === 'now');
  const [open, setOpen] = useState<number>(start >= 0 ? start : Math.max(0, road.filter((m) => m.state === 'done').length - 1));
  const [all, setAll] = useState(false);
  const shown = all ? road.map((_, i) => i) : [open];

  return (
    <div className="mt-5">
      <ol className="grid grid-cols-5 gap-0" aria-label="Journey landmarks">
        {road.map((m, i) => {
          const Icon = ICON[m.key];
          const active = i === open && !all;
          return (
            <li key={m.key} className="relative">
              {i > 0 ? (
                <span aria-hidden className={`absolute right-1/2 top-6 h-1 w-full -translate-y-1/2 ${m.state === 'ahead' ? 'bg-slate-200' : 'bg-brand'}`} />
              ) : null}
              {i > 0 && m.gapBefore ? (
                <span className="absolute left-0 top-6 z-30 hidden -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 shadow-sm sm:block">{m.gapBefore}</span>
              ) : null}
              <button type="button" onClick={() => { setOpen(i); setAll(false); }} aria-expanded={active}
                className={`relative z-20 mx-auto flex w-full flex-col items-center gap-2 rounded-xl px-1 pb-3 text-center outline-none focus-visible:ring-2 focus-visible:ring-brand ${active ? '' : 'hover:bg-slate-50'}`}>
                <span className={`relative grid h-12 w-12 place-items-center rounded-full ring-4 ring-white transition ${m.state === 'done' ? 'bg-brand text-white' : m.state === 'now' ? 'bg-white text-brand ring-teal-100 outline outline-2 outline-brand' : 'bg-slate-100 text-slate-400'} ${active ? 'scale-110 shadow-md' : ''}`}>
                  <Icon className="h-5 w-5" aria-hidden />
                  {m.state === 'done' ? <span className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full bg-emerald-600 text-white ring-2 ring-white"><Check className="h-3 w-3" aria-hidden /></span> : null}
                  {m.state === 'now' ? <span className="absolute -right-0.5 -top-0.5 h-3 w-3 animate-pulse rounded-full bg-amber-500 ring-2 ring-white" /> : null}
                </span>
                <span className={`text-xs font-semibold uppercase tracking-wide sm:text-sm sm:normal-case sm:tracking-normal ${m.state === 'ahead' ? 'text-slate-400' : 'text-slate-900'}`}>{m.title}</span>
                <span className={`hidden text-sm font-medium leading-snug sm:block ${m.state === 'ahead' ? 'text-slate-400' : 'text-slate-800'}`}>{m.headline}</span>
                {m.line ? <span className="hidden text-xs leading-snug text-slate-500 sm:block">{m.line}</span> : null}
                {m.anchorAt ? <span className="hidden text-[11px] text-slate-400 sm:block">{formatDateIST(m.anchorAt)}</span> : null}
                {active ? <span aria-hidden className="absolute -bottom-2 h-3 w-3 rotate-45 border-l border-t border-slate-200 bg-white" /> : null}
              </button>
            </li>
          );
        })}
      </ol>

      {shown.map((i) => {
        const m = road[i];
        return (
          <section key={m.key} className="card relative z-10 mt-2 p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">{m.title}: {m.headline}</h2>
                {m.line ? <p className="text-sm text-slate-600">{m.line}</p> : null}
              </div>
              {m.gapBefore ? <span className="text-xs text-slate-500">{m.gapBefore} after the landmark before</span> : null}
            </div>
            <ul className="mt-3 divide-y divide-slate-100">
              {m.steps.map((s) => {
                const row = (
                  <span className="flex items-start gap-3 py-2.5">
                    <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${s.at ? 'bg-brand text-white' : 'border border-slate-300 bg-white'}`}>{s.at ? <Check className="h-3 w-3" aria-hidden /> : null}</span>
                    <span className="min-w-0 flex-1 sm:flex sm:items-start sm:justify-between sm:gap-4">
                      <span className="min-w-0">
                        <span className={`block text-sm font-medium ${s.at ? 'text-slate-900' : 'text-slate-400'}`}>{s.label}</span>
                        {s.detail ? <span className="block text-sm text-slate-600">{s.detail}</span> : null}
                      </span>
                      <span className="block shrink-0 text-xs text-slate-500 sm:text-right">{s.at ? formatDateTimeIST(s.at) : 'Not yet'}</span>
                    </span>
                    {s.href ? <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden /> : null}
                  </span>
                );
                return <li key={s.key}>{s.href ? <Link href={s.href} className="-mx-2 block rounded-lg px-2 hover:bg-teal-50">{row}</Link> : row}</li>;
              })}
            </ul>
          </section>
        );
      })}
      <button type="button" onClick={() => setAll((v) => !v)} className="mt-3 text-sm font-medium text-brand hover:underline">
        {all ? 'Show one landmark at a time' : 'Show every step'}
      </button>
    </div>
  );
}
