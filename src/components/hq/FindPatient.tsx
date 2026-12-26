'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, BedDouble, CalendarPlus, DoorOpen, PhoneIncoming, Search, UserRoundPlus, X } from 'lucide-react';
import Link from '@/components/shared/Link';
import { State } from '@/components/hq/State';
import { phoneText } from '@/lib/answers';
import type { Aside } from '@/lib/aside';
import { onlyDigits, type FoundPatient, type Look } from '@/lib/caller';
import { dayMonth } from '@/lib/due';
import { plain, sexAge } from '@/lib/line';
import { poll } from '@/lib/presence';
import { KIND } from '@/lib/work';
import { AlsoOpen } from './AlsoOpen';
import { useFind } from './Finder';
import { HereBar } from './Here';
import { btn, Chip, cx, Face, Panel, PanelHead } from './ui';

type May = { add: boolean; checkIn: boolean; book: boolean; enquiry: boolean; admit: boolean; /** A doctor finds only his own patients. */ own: boolean };
const LANG: Record<string, string> = { gu: 'Gujarati', hi: 'Hindi', en: 'English' };

/** One box to find anyone: the list follows the typing, the marked patient stands beside it with what is open and what this desk can do. */
export function FindPatient({ first, start, centre, may }: { first: Look; start: string; centre: string | null; may: May }) {
  const router = useRouter(); const [typed, setTyped] = useState(start); const { look, busy, failed } = useFind(typed, 30); const [last, setLast] = useState(first); const [mark, setMark] = useState(0); const box = useRef<HTMLInputElement>(null); const list = useRef<HTMLTableSectionElement>(null);
  const blank = typed.trim() === ''; const [lately, setLately] = useState<Look | null>(start === '' ? first : null); useEffect(() => { if (look) setLast(look); }, [look]);
  // The page was opened with a search: the patients opened lately are fetched when the box is emptied.
  useEffect(() => { if (!blank || lately) return; let on = true; fetch('/api/patients?recent=1&n=30').then((r) => (r.ok ? r.json() : { rows: [], total: 0 })).then((x: Look) => { if (on) setLately(x); }).catch(() => undefined); return () => { on = false; }; }, [blank, lately]); useEffect(() => setMark(0), [last, blank]);
  // What was typed stays in the address, so that "back" from a chart comes back to the same list.
  useEffect(() => { const q = new URLSearchParams(window.location.search).get('q'); if (q) setTyped((t) => (t === start ? q : t)); }, [start]);
  useEffect(() => { const t = setTimeout(() => { const q = typed.trim(); const url = q ? `/people?${new URLSearchParams({ q })}` : '/people'; if (window.location.pathname === '/people' && `${window.location.pathname}${window.location.search}` !== url) window.history.replaceState(window.history.state, '', url); }, 400); return () => clearTimeout(t); }, [typed]);
  const shown: Look = blank ? lately ?? { rows: [], total: 0 } : last; const rows = shown.rows; const at = rows[Math.min(mark, rows.length - 1)] ?? null; const none = !blank && look !== null && look.rows.length === 0; const digits = typed.replace(/\D/g, ''); const short = onlyDigits(typed) && digits.length > 4 && digits.length < 10;
  const move = useCallback((n: number) => setMark((m) => { const x = Math.max(0, Math.min(m + n, rows.length - 1)); list.current?.children[x]?.scrollIntoView({ block: 'nearest' }); return x; }), [rows.length]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } else if (e.key === 'Enter') { e.preventDefault(); if (at && !busy) router.push(`/people/${at.person_id}`); } else if (e.key === 'Escape' && typed) { e.stopPropagation(); setTyped(''); }
  };
  const start_ = typed.trim() ? `?${new URLSearchParams({ q: typed.trim() })}` : ''; const by = !blank ? shown.by : undefined; const read = [by?.age !== undefined ? `about ${by.age} years` : null, by?.sex === 'male' ? 'a man' : by?.sex === 'female' ? 'a woman' : null, by?.end ? `number ends with ${by.end}` : null].filter(Boolean) as string[];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">{may.add ? 'Find or add a patient' : 'Find a patient'}</h1>{may.own ? <p className="text-grid text-slate-600">You find your own patients here.</p> : null}
        {may.add ? <Link href={`/people/new${start_}`} className={cx(btn(none ? 'main' : 'plain'), 'ml-auto max-lg:h-11')}><UserRoundPlus className="h-4 w-4" aria-hidden /><span>Add a patient</span></Link> : null}</div>
      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <Panel className="min-w-0 overflow-hidden">
          <div className="border-b border-line p-3">
            <label className="flex h-12 items-center gap-2 rounded-lg border-2 border-slate-300 bg-white px-3 focus-within:border-brand xl:h-[42px]"><Search className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
              <input ref={box} autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={onKey} placeholder="Name, mobile number or Health1 ID" aria-label="Name, mobile number or Health1 ID" autoComplete="off" role="searchbox" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-name shadow-none outline-none focus:!shadow-none" />
              {typed ? <button type="button" onClick={() => { setTyped(''); box.current?.focus(); }} aria-label="Clear the search" className="grid h-8 w-8 place-items-center rounded hover:bg-slate-100"><X className="h-4 w-4 text-slate-500" aria-hidden /></button> : null}</label>
            <p className="mt-1.5 text-xs text-slate-600" role="status">{failed ? <span className="font-medium text-red-700">The patients could not be looked up. Try again.</span> : busy ? <span>Looking</span> : short ? <span>Type all 10 digits, or only the last 4.</span> : none ? <span>Nobody on record fits. Check the spelling, or try the mobile number.</span>
              : read.length > 0 ? <><span>Looked for</span>: <span data-keep-words>{read.join(', ')}</span></> : <span>A name can be narrowed with the age, the town or the last 4 digits of the number: ramesh patel 45 bopal</span>}</p>
          </div>
          {none ? <Nobody typed={typed} may={may} /> : rows.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">Type a name or a number to begin</p> : (
            <>
              <p className="border-b border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">{blank ? <span>Opened lately</span> : shown.total > rows.length ? <><span data-keep-words>{rows.length}</span> <span>of</span> <span data-keep-words>{shown.total.toLocaleString('en-IN')}</span> <span>patients. Add the age, the town or the last 4 digits.</span></> : <><span data-keep-words>{rows.length}</span> <span>{rows.length === 1 ? 'patient' : 'patients'}</span></>}</p>
              <div className="relative overflow-x-auto xl:max-h-[calc(100dvh-15.5rem)] xl:overflow-y-auto"><table className={cx('w-full text-grid lg:table-fixed', busy && 'opacity-60')}><colgroup className="max-lg:hidden"><col className="w-[25%]" /><col className="w-[13%]" /><col className="w-[12%]" /><col /><col className="w-[19%]" /></colgroup>
                <thead className="sticky top-0 z-10 bg-white max-lg:sr-only"><tr className="border-b border-line text-left text-xs text-slate-600"><th scope="col" className="px-3 py-1.5 font-medium">Patient</th><th scope="col" className="px-2 py-1.5 font-medium">Mobile</th><th scope="col" className="px-2 py-1.5 font-medium">Town</th><th scope="col" className="px-2 py-1.5 font-medium">Where the patient is now</th><th scope="col" className="px-2 py-1.5 font-medium">With</th></tr></thead>
                <tbody ref={list}>{rows.map((o, i) => <Row key={o.person_id} o={o} on={at?.person_id === o.person_id} onMark={() => setMark(i)} />)}</tbody></table></div>
            </>)}
        </Panel>
        <div className="hidden xl:sticky xl:top-[calc(68px+var(--alerts,0px))] xl:block">{at && !none ? <Preview key={at.person_id} o={at} centre={centre} may={may} /> : null}</div>
      </div>
    </div>
  );
}

function Row({ o, on, onMark }: { o: FoundPatient; on: boolean; onMark: () => void }) {
  const n = o.now; const href = `/people/${o.person_id}`;
  return (
    <tr onClick={onMark} onFocus={onMark} aria-selected={on} className={cx('cursor-pointer border-b border-line last:border-0 hover:bg-teal-50', on && 'xl:bg-teal-50')}>
      <th scope="row" className="px-3 py-1.5 text-left font-normal"><Link href={href} onClick={(e) => { if (window.innerWidth >= 1280 && !on && e.detail === 1 && !e.metaKey && !e.ctrlKey) e.preventDefault(); }} className="flex items-center gap-2.5"><Face name={o.name} />
        <span className="min-w-0"><span className="block truncate text-head xl:text-grid"><b className="font-semibold" data-keep-words>{o.name}</b> <span className="text-xs text-slate-600" data-keep-words>{sexAge(o.age, o.sex)}</span>{o.practice ? <span className="ml-1.5"><Chip>Practice</Chip></span> : null}</span>
          <span className="block truncate text-xs text-slate-600" data-keep-words>{o.h1}<span className="lg:hidden">{[o.mobile_masked, o.city].filter(Boolean).map((x) => `, ${x}`).join('')}</span></span>
          <span className="block truncate text-xs lg:hidden">{o.died_on ? <span>Has died</span> : n ? <span className={n.late ? 'font-medium text-red-700' : 'text-slate-800'}><span>{KIND[n.kind] ?? n.stop}</span>{n.desk ? <>, <span>{n.desk}</span></> : null}</span> : null}</span></span></Link></th>
      <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-slate-700 max-lg:hidden" data-keep-words>{o.mobile_masked}</td><td className="max-w-[9rem] truncate px-2 py-1.5 text-slate-700 max-lg:hidden" data-keep-words>{o.city}</td>
      <td className="px-2 py-1.5 max-lg:hidden">{o.died_on ? <span><span>Died on</span> <span data-keep-words>{dayMonth(o.died_on)}</span></span> : n ? <span className="flex items-start gap-2"><span className={cx('mt-0.5 h-4 w-1 shrink-0 rounded-full', n.late ? 'bg-red-600' : 'bg-slate-300')} aria-hidden /><span className="min-w-0"><span className="block font-medium">{KIND[n.kind] ?? n.stop}{n.late ? <span className="ml-1.5 text-xs font-semibold text-red-700">late</span> : null}</span><span className="block truncate text-xs text-slate-600"><State state={n.state} on={n.state_on} /></span></span></span> : <span className="text-slate-600">Nothing is open</span>}</td>
      <td className="px-2 py-1.5 max-lg:hidden"><span className="block">{n?.desk}</span>{n?.doctor ? <span className="block truncate text-xs text-slate-600" data-keep-words>{plain(n.doctor)}</span> : null}{o.ticket ? <Chip tone="good"><span data-keep-words>{o.ticket}</span></Chip> : null}</td>
    </tr>
  );
}

/** The marked patient: how to reach them, where they are, what is open at which desk, and what this desk can start. */
function Preview({ o, centre, may }: { o: FoundPatient; centre: string | null; may: May }) {
  const [a, setA] = useState<Aside | null>(null); const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true; const t = setTimeout(() => { void poll(`/api/board?${new URLSearchParams({ what: 'aside', id: o.person_id, ...(centre ? { centre } : {}) })}`).then(async (r) => { const x = await r.json(); if (!on) return; if (r.ok) setA(x as Aside); else setFailed(true); }).catch(() => { if (on) setFailed(true); }); }, 160);
    return () => { on = false; clearTimeout(t); };
  }, [o.person_id, centre]);
  const p = a?.person; const go = 'w-full justify-start'; const dead = Boolean(o.died_on); const id = o.person_id;
  return (
    <Panel>
      <div className="flex items-start gap-3 p-3"><Face name={o.name} size="lg" /><div className="min-w-0"><h2 className="text-name font-semibold leading-tight" data-keep-words>{o.name}</h2><p className="text-xs text-slate-600" data-keep-words>{[sexAge(o.age, o.sex), o.h1].filter(Boolean).join(', ')}</p>
        <p className="mt-0.5 text-xs text-slate-600">{p?.lang ? <span>{LANG[p.lang]}</span> : null}{p?.city ? <span data-keep-words>{p.lang ? ', ' : ''}{p.city}</span> : null}</p>{p?.card ? <p className="mt-1"><Chip tone="info"><span data-keep-words>{p.card}</span></Chip></p> : null}</div></div>
      {p?.here ? <HereBar h={p.here} talk={false} /> : null}
      <div className="space-y-1.5 border-t border-line p-3">
        <Link href={`/people/${id}`} className={cx(btn('main', 'md'), 'w-full')}><span>Open the chart</span><ArrowRight className="h-4 w-4" aria-hidden /></Link>
        {p?.phones.map((n) => <a key={n} href={`tel:${n}`} className={cx(btn('plain', 'md'), 'w-full')}><span className="tabular-nums" data-keep-words>{phoneText(n)}</span></a>)}
        {dead ? null : <div className="grid grid-cols-2 gap-1.5">{may.checkIn ? <Link href={`/opd/walk-in?person=${id}`} className={cx(btn(), go)}><DoorOpen className="h-4 w-4" aria-hidden /><span>Check in</span></Link> : null}{may.book ? <Link href={`/appointments/new?person=${id}`} className={cx(btn(), go)}><CalendarPlus className="h-4 w-4" aria-hidden /><span>Book a visit</span></Link> : null}{may.enquiry ? <Link href={`/leads/new?person=${id}`} className={cx(btn(), go)}><PhoneIncoming className="h-4 w-4" aria-hidden /><span>Is calling</span></Link> : null}{may.admit && p && p.here?.place !== 'bed' ? <Link href={`/admissions/direct?person=${id}`} className={cx(btn(), go)}><BedDouble className="h-4 w-4" aria-hidden /><span>Admit now</span></Link> : null}</div>}
      </div>
      <PanelHead title="Open for this patient" /><div className="px-2 pb-2">{failed ? <p className="px-1 py-3 text-grid text-red-800">This patient could not be loaded. Try again.</p> : !a ? <div className="space-y-2 p-2" aria-busy="true">{[80, 60, 70].map((w) => <div key={w} className="h-4 animate-pulse rounded bg-slate-100" style={{ width: `${w}%` }} />)}</div> : a.open.length > 0 ? <AlsoOpen rows={a.open} person={id} /> : <p className="px-1 py-3 text-grid text-slate-600">Nothing is open for this patient.</p>}</div>
    </Panel>
  );
}

function Nobody({ typed, may }: { typed: string; may: May }) {
  const q = `?${new URLSearchParams({ q: typed.trim() })}`;
  return (
    <div className="px-4 py-10 text-center"><p className="text-head font-semibold">Nobody found</p>
      {may.own ? null : <div className="mt-3 flex flex-wrap justify-center gap-2">{may.checkIn ? <Link href={`/opd/walk-in${q}`} className={btn('main', 'md')}><DoorOpen className="h-4 w-4" aria-hidden /><span>Check in as a new patient</span></Link> : null}{may.enquiry ? <Link href={`/leads/new${q}`} className={btn(may.checkIn ? 'plain' : 'main', 'md')}><PhoneIncoming className="h-4 w-4" aria-hidden /><span>A new patient is calling</span></Link> : null}{may.add ? <Link href={`/people/new${q}`} className={btn(may.checkIn || may.enquiry ? 'plain' : 'main', 'md')}><UserRoundPlus className="h-4 w-4" aria-hidden /><span>Add a patient</span></Link> : null}</div>}</div>
  );
}
