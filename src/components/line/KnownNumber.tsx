'use client';

import { useEffect, useState } from 'react';
import Link from '@/components/shared/Link';
import { dayWord } from '@/lib/due';
import { KIND } from '@/lib/work';
import { fieldClass } from './pick';
import { ageSex, buttonClass } from './Slip';

export type Found = { person_id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; ticket: string | null; now: { kind: string; state: string; state_on: string | null; desk: string | null; late: boolean } | null };

/** The mobile number, first on every form for a new person: the moment it is complete, the patients on record with it are shown, so nobody is added twice. */
export function MobileField({ start = '', use, verb, label = 'Mobile number' }: { start?: string; use: string; verb: string; label?: string }) {
  const [mobile, setMobile] = useState(start);
  const [rows, setRows] = useState<Found[] | null>(null);
  const digits = mobile.replace(/\D/g, '').slice(-10);
  useEffect(() => {
    setRows(null);
    if (digits.length !== 10) return;
    const stop = new AbortController();
    fetch(`/api/patients?${new URLSearchParams({ q: digits })}`, { signal: stop.signal }).then((r) => (r.ok ? r.json() : { rows: [] })).then((d: { rows: Found[] }) => setRows(d.rows)).catch(() => undefined);
    return () => stop.abort();
  }, [digits]);
  return (
    <div>
      <label className="block"><span className="mb-1 block text-base font-semibold">{label}</span>
        <input name="mobile" required type="tel" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} autoComplete="off" className={fieldClass} /></label>
      {rows && rows.length > 0 ? (
        <div className="mt-2.5 rounded-lg border-2 border-amber-400 bg-amber-50 p-3" role="status">
          <p className="text-base font-semibold">On record with this number. Is it one of them?</p>
          <ul className="mt-1.5 space-y-2">{rows.map((r) => (
            <li key={r.person_id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5"><span className="min-w-0 flex-1"><span className="text-lg font-semibold" data-keep-words>{r.name}</span> <span className="text-base text-slate-700" data-keep-words>{ageSex(r.age, r.sex)} {r.h1}</span>
              {r.now ? <span className="block text-base text-slate-700"><span>{KIND[r.now.kind] ?? r.now.kind}</span>: <span>{r.now.state}</span> {dayWord(r.now.state_on)}</span> : null}</span>
              <Link href={use.replace('{id}', r.person_id)} className={buttonClass('main')}>{verb}</Link></li>))}</ul>
          <p className="mt-2 text-base text-slate-700">If it is someone else in the family, carry on below.</p>
        </div>
      ) : null}
    </div>
  );
}
