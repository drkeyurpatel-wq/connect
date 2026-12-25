'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** Shows one doctor's patients, or everyone. Keeps the day or tab that is open. */
export function DoctorFilter({ doctors, current }: { doctors: { id: string; name: string; n?: number }[]; current: string }) {
  const router = useRouter(); const path = usePathname() ?? '/'; const search = useSearchParams();
  const pick = (id: string) => { const q = new URLSearchParams(search?.toString()); if (id) q.set('doctor', id); else q.delete('doctor'); router.push(q.size ? `${path}?${q}` : path); };
  return (
    <label className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-base"><span className="font-medium">Doctor</span>
      <select value={current} onChange={(e) => pick(e.target.value)} className="min-h-12 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base sm:max-w-xs">
        <option value="">All doctors</option>{doctors.map((d) => <option key={d.id} value={d.id} data-keep-words>{d.name}{d.n === undefined ? '' : ` (${d.n})`}</option>)}
      </select></label>
  );
}
