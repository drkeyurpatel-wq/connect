'use client';

import { useEffect, useState } from 'react';
import { cx } from '@/components/hq/ui';

/** `also` names the places inside a part, so that a link to one of them (…#family) opens the part it is in. */
export type Panel = { key: string; label: string; n?: number; late?: boolean; also?: string[]; node: React.ReactNode };

/** The parts of one screen, loaded together and switched without waiting. Used where all parts come in one database call. */
export function Panels({ panels, first, label, children }: { panels: Panel[]; first: string; label: string; /** What stands on the same line, for example a filter. */ children?: React.ReactNode }) {
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    const open = () => {
      const place = window.location.hash.slice(1);
      const at = place ? panels.find((p) => p.key === place || p.also?.includes(place)) : undefined;
      if (!at) return;
      setPicked(at.key); setTimeout(() => document.getElementById(place)?.scrollIntoView({ block: 'start' }), 50);
    };
    open(); window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
    // Only the address decides; the parts themselves change with every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const current = panels.some((p) => p.key === picked) ? picked : first;
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label={label} className="-mx-3 max-w-[calc(100%+1.5rem)] overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:max-w-full sm:px-0"><div className="inline-flex min-w-max divide-x divide-line overflow-hidden rounded-md border border-line bg-white">{panels.map((p) => { const on = p.key === current; return (
          <button key={p.key} type="button" role="tab" id={`tab-${p.key}`} aria-selected={on} aria-controls={`panel-${p.key}`} onClick={() => setPicked(p.key)} className={cx('flex h-11 items-center gap-1.5 whitespace-nowrap px-3 text-head md:h-8 md:text-grid', on ? 'bg-teal-50 font-semibold text-teal-900' : 'text-slate-700 hover:bg-slate-50')}>
            <span>{p.label}</span>{p.n === undefined ? null : <span className={cx('tabular-nums', p.late && p.n > 0 ? 'font-semibold text-red-700' : 'text-slate-600')} data-keep-words>{p.n.toLocaleString('en-IN')}</span>}</button>); })}</div></div>
        {children}
      </div>
      {panels.map((p) => <div key={p.key} role="tabpanel" id={`panel-${p.key}`} aria-labelledby={`tab-${p.key}`} hidden={p.key !== current}>{p.node}</div>)}
    </>
  );
}
