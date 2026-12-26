'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, UserRoundPlus, X } from 'lucide-react';
import Link from '@/components/shared/Link';
import type { Found } from '@/lib/check-in';
import { sexAge } from '@/lib/line';
import { btn, cx, Face, Panel, PanelHead } from './ui';

/** Which patient? Known patients appear while the desk types; the whole look-up is done with the keyboard as well. `to` is the page that goes on, with the patient added to it. */
export function FindFirst({ to, add, start = '' }: { to: string; /** Where a new patient is written down, for desks that may do that. */ add: string | null; start?: string }) {
  const router = useRouter(); const [typed, setTyped] = useState(start); const [found, setFound] = useState<Found[] | null>(null); const [looking, setLooking] = useState(false); const [mark, setMark] = useState(0); const box = useRef<HTMLInputElement>(null);
  const q = typed.trim(); const digits = q.replace(/\D/g, ''); const half = digits.length > 4 && digits.length < 10 && !/[a-z]/i.test(q);
  useEffect(() => {
    setFound(null); if (q.length < 3 || half) { setLooking(false); return; }
    const stop = new AbortController(); setLooking(true);
    const t = setTimeout(() => { fetch(`/api/patients?${new URLSearchParams({ q })}`, { signal: stop.signal }).then((r) => (r.ok ? r.json() : { rows: [] })).then((x: { rows: Found[] }) => { setFound(x.rows); setLooking(false); setMark(0); }).catch(() => undefined); }, 200);
    return () => { clearTimeout(t); stop.abort(); };
  }, [q, half]);
  const rows = found ?? []; const go = (id: string) => router.push(`${to}${to.includes('?') ? '&' : '?'}person=${id}`);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setMark((m) => Math.min(m + 1, rows.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setMark((m) => Math.max(m - 1, 0)); }
    else if (e.key === 'Enter' && rows.length > 0) { e.preventDefault(); const o = rows[Math.min(mark, rows.length - 1)]; if (!o.died_on) go(o.person_id); } else if (e.key === 'Escape') setTyped('');
  };
  return (
    <Panel><PanelHead title="Which patient?" />
      <div className="p-3"><label className="flex h-12 items-center gap-2 rounded-lg border-2 border-slate-300 px-3 focus-within:border-brand"><Search className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
        <input ref={box} autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={onKey} placeholder="Mobile number, name or Health1 ID" aria-label="Mobile number, name or Health1 ID" autoComplete="off" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-name shadow-none outline-none focus:!shadow-none focus:outline-none focus:ring-0" />
        {typed ? <button type="button" onClick={() => { setTyped(''); box.current?.focus(); }} aria-label="Clear the search" className="grid h-8 w-8 place-items-center rounded hover:bg-slate-100"><X className="h-4 w-4 text-slate-500" aria-hidden /></button> : null}</label>
        <div className="mt-2 flex min-h-8 flex-wrap items-center gap-2">{add && found !== null && rows.length === 0 ? <Link href={`${add}&q=${encodeURIComponent(q)}`} className={btn('main')}><UserRoundPlus className="h-4 w-4" aria-hidden /><span>Add a new patient</span></Link> : null}
          <span className="text-xs text-slate-600" role="status">{looking ? <span>Looking</span> : half ? <span>Type all 10 digits, or only the last 4.</span> : found !== null && rows.length === 0 ? <span>Nobody on record fits.</span> : found === null ? <span>Type at least 3 letters or digits.</span> : null}</span></div></div>
      {rows.length > 0 ? <ul className="divide-y divide-line border-t border-line">{rows.map((o, i) => <li key={o.person_id}><button type="button" disabled={Boolean(o.died_on)} onClick={() => go(o.person_id)} className={cx('flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-teal-50 disabled:opacity-60 disabled:hover:bg-white', mark === i && 'bg-teal-50')}>
        <Face name={o.name} /><span className="min-w-0 flex-1"><span className="block truncate text-head"><b className="font-semibold" data-keep-words>{o.name}</b> <span className="text-xs text-slate-600" data-keep-words>{sexAge(o.age, o.sex)}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{[o.h1, o.mobile_masked, o.city].filter(Boolean).join(', ')}</span></span>{o.died_on ? <span className="shrink-0 text-xs text-slate-600">Has died</span> : null}</button></li>)}</ul> : null}
    </Panel>
  );
}
