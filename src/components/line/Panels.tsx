'use client';

import { useState } from 'react';

export type Panel = { key: string; label: string; n: number; late?: boolean; node: React.ReactNode };

/** The parts of one screen, loaded together and switched without waiting. Used where all parts come in one database call. */
export function Panels({ panels, first, label }: { panels: Panel[]; first: string; label: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const current = panels.some((p) => p.key === picked) ? picked : first;
  return (
    <>
      <div role="tablist" aria-label={label} className="-mx-4 mt-5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <div className="flex min-w-max gap-1 border-b border-slate-200">
          {panels.map((p) => {
            const on = p.key === current;
            return (
              <button key={p.key} type="button" role="tab" id={`tab-${p.key}`} aria-selected={on} aria-controls={`panel-${p.key}`} onClick={() => setPicked(p.key)}
                className={`-mb-px flex min-h-12 items-center gap-2 border-b-[3px] px-3 text-base ${on ? 'border-teal-700 font-semibold text-teal-800' : 'border-transparent text-slate-700 hover:border-slate-300'}`}>
                <span>{p.label}</span><span className={`min-w-6 rounded-full px-1.5 text-center text-sm font-semibold ${p.late && p.n > 0 ? 'bg-red-100 text-red-800' : on ? 'bg-teal-100 text-teal-900' : 'bg-slate-100 text-slate-700'}`}>{p.n}</span>
              </button>
            );
          })}
        </div>
      </div>
      {panels.map((p) => <div key={p.key} role="tabpanel" id={`panel-${p.key}`} aria-labelledby={`tab-${p.key}`} hidden={p.key !== current}>{p.node}</div>)}
    </>
  );
}
