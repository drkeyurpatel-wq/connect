'use client';

import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';

/** Narrows a long list: by a few letters, or by one kind. Works on the rows as they are, also after the list refreshes by itself. */
export function ListFilter({ list, label, groups }: { list: string; label: string; groups?: { key: string; label: string; n: number }[] }) {
  const [q, setQ] = useState(''); const [group, setGroup] = useState('');
  const picked = groups?.some((g) => g.key === group) ? group : '';
  useEffect(() => {
    const box = document.getElementById(list);
    if (!box) return;
    const low = q.trim().toLowerCase();
    const run = () => {
      for (const row of Array.from(box.children) as HTMLElement[]) row.style.display = (!low || (row.textContent ?? '').toLowerCase().includes(low)) && (!picked || row.dataset.group === picked) ? '' : 'none';
    };
    run();
    const watch = new MutationObserver(run); watch.observe(box, { childList: true });
    return () => watch.disconnect();
  }, [q, picked, list]);
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <label className="flex h-11 w-full items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 focus-within:border-brand sm:w-72 md:h-8"><Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={label} aria-label={label} className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none md:text-grid" /></label>
      {groups && groups.length > 1 ? groups.map((g) => (
        <button key={g.key} type="button" aria-pressed={picked === g.key} onClick={() => setGroup(picked === g.key ? '' : g.key)}
          className={`inline-flex h-11 items-center gap-1.5 rounded-md border px-2.5 text-grid md:h-8 ${picked === g.key ? 'border-brand bg-brand font-semibold text-white' : 'border-slate-300 bg-white hover:border-brand hover:bg-teal-50'}`}><span>{g.label}</span> <span className="tabular-nums" data-keep-words>{g.n}</span></button>
      )) : null}
    </div>
  );
}
