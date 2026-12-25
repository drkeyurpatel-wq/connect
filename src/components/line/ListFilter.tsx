'use client';

import { useEffect, useState } from 'react';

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
    <div className="mt-4 flex flex-wrap gap-2">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={label} aria-label={label} className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base sm:max-w-sm" />
      {groups && groups.length > 1 ? groups.map((g) => (
        <button key={g.key} type="button" aria-pressed={picked === g.key} onClick={() => setGroup(picked === g.key ? '' : g.key)}
          className={`inline-flex min-h-12 items-center gap-2 rounded-lg border px-3.5 text-base ${picked === g.key ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white hover:border-teal-700'}`}><span>{g.label}</span> <span>{g.n}</span></button>
      )) : null}
    </div>
  );
}
