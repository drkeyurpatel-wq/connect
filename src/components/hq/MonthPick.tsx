'use client';

import { usePathname, useRouter } from 'next/navigation';

/** Another month for the same page. Changes at once; no extra button. */
export function MonthPick({ value, months, keep, label = 'Month' }: { value: string; months: { value: string; label: string }[]; keep?: Record<string, string>; label?: string }) {
  const router = useRouter(); const path = usePathname() ?? '/';
  return (
    <label className="flex items-center gap-2 text-grid text-slate-600"><span>{label}</span>
      <select value={value} onChange={(e) => router.push(`${path}?${new URLSearchParams({ ...keep, month: e.target.value })}`)} className="h-11 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-grid text-slate-900 md:h-8" data-keep-words>
        {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
      </select></label>
  );
}
