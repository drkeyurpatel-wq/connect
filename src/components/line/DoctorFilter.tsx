'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** Shows one doctor's patients, or everyone. Keeps the day or tab that is open. */
export function DoctorFilter({ doctors, current }: { doctors: { id: string; name: string; n?: number }[]; current: string }) {
  const router = useRouter(); const path = usePathname() ?? '/'; const search = useSearchParams();
  const pick = (id: string) => { const q = new URLSearchParams(search?.toString()); if (id) q.set('doctor', id); else q.delete('doctor'); router.push(q.size ? `${path}?${q}` : path); };
  return (
    <label className="flex w-full items-center sm:w-auto"><span className="sr-only">Doctor</span>
      <select value={current} onChange={(e) => pick(e.target.value)} className="h-11 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 text-base sm:w-60 lg:h-8 lg:text-grid">
        <option value="">All doctors</option>{doctors.map((d) => <option key={d.id} value={d.id} data-keep-words>{d.name}{d.n === undefined ? '' : ` (${d.n})`}</option>)}
      </select></label>
  );
}
