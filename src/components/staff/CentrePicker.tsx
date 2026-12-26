'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Building2 } from 'lucide-react';
import { pickCentre } from '@/components/shared/filter-actions';
import { place } from '@/lib/line';

/** For people who look after several centres: which one every screen shows. The choice is kept while they move around. */
export function CentrePicker({ centres, current, all, label }: { centres: { id: string; name: string }[]; current: string; all: string; label: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <span className="relative flex shrink-0 items-center">
      <Building2 className="pointer-events-none absolute left-2.5 hidden h-4 w-4 text-brand sm:block" aria-hidden />
      <select aria-label={label} key={current} defaultValue={current} disabled={busy} data-keep-words
        onChange={(e) => { const v = e.target.value; start(async () => { await pickCentre(v); router.refresh(); }); }}
        className="h-10 max-w-[8rem] rounded-md border border-slate-300 bg-white py-0 pl-2 pr-6 text-grid font-semibold hover:border-brand disabled:opacity-60 sm:h-9 sm:max-w-none sm:pl-8 sm:pr-8">
        <option value="">{all}</option>
        {centres.map((c) => <option key={c.id} value={c.id}>{place(c.name)}</option>)}
      </select>
    </span>
  );
}
