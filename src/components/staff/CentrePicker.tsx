'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { pickCentre } from '@/components/shared/filter-actions';

/** For people who look after several centres: which one every screen shows. The choice is kept while they move around. */
export function CentrePicker({ centres, current, all, label }: { centres: { id: string; name: string }[]; current: string; all: string; label: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <select aria-label={label} key={current} defaultValue={current} disabled={busy} data-keep-words
      onChange={(e) => { const v = e.target.value; start(async () => { await pickCentre(v); router.refresh(); }); }}
      className="h-11 max-w-[7.5rem] rounded-lg border border-slate-300 bg-white px-1.5 text-sm font-medium disabled:opacity-60 sm:max-w-none sm:px-2.5 sm:text-base">
      <option value="">{all}</option>
      {centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}
