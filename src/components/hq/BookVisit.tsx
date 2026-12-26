'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BrainCircuit, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { bookAppointment } from '@/app/(staff)/appointments/actions';
import { doctorsFor, offers, partOfDay, PARTS, specialitiesOf, type Offer, type Part, type Week, type WeekDoctor } from '@/lib/booking';
import { clock, dayMonth, daysFrom, dayWord } from '@/lib/due';
import { plain } from '@/lib/line';
import { Act, Field, field, Go, Pick } from './step-parts';
import { btn, cx, Panel, PanelHead } from './ui';

type FreeDay = { day: string; free: string[] };
const WHY: Record<Offer['why'], string> = { seen: 'Seen before', wish: 'On the day asked for', first: 'Free first', next: 'Next day' };
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
const upFirst = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
/** "Tomorrow" is a word to translate, "Wed 30 Dec" is not. */
function DayName({ day }: { day: string }) { const n = daysFrom(day); return n >= 0 && n <= 1 ? <span>{upFirst(dayWord(day))}</span> : <span data-keep-words>{weekday(day)} {dayMonth(day)}</span>; }

/** A refused booking brings the free times up to date: somebody else may have taken the time. */
function AfterError({ state, run }: { state: { error?: string }; run: () => void }) { const now = useRef(run); now.current = run; useEffect(() => { if (state.error) now.current(); }, [state]); return null; }

/** An appointment, booked with the free times of all doctors in view: pick a cell, then the time. What fits best is offered at the top. */
export function BookVisit({ person, lead, centre, centres, first, types, seen, speciality, wish, part, aside }: { person: string; lead: string | null; centre: string; centres: { id: string; name: string }[]; first: Week; types: { code: string; name: string }[]; /** The doctor the patient saw last. */ seen: string | null; speciality: string | null; /** The day and the part of the day the patient asked for. */ wish: string | null; part: string | null; aside?: React.ReactNode }) {
  const router = useRouter(); const [week, setWeek] = useState(first); const [sp, setSp] = useState(() => { const known = specialitiesOf(first).map((s) => s.id); const own = first.doctors.find((d) => d.id === seen)?.speciality_id ?? null; return speciality && known.includes(speciality) ? speciality : own && !speciality ? own : ''; }); const [q, setQ] = useState('');
  const [at, setAt] = useState<{ doc: string; day: string } | null>(() => { const known = speciality && first.doctors.some((d) => d.speciality_id === speciality); const o = offers(first, known ? first.doctors.filter((d) => d.speciality_id === speciality) : [], seen, wish)[0]; return o ? { doc: o.doctor.id, day: o.day } : null; }); const [slot, setSlot] = useState(''); const [times, setTimes] = useState<{ key: string; free: string[] } | null>(null); const [failed, setFailed] = useState(false); const [rev, setRev] = useState(0); const [type, setType] = useState(seen ? 'FOLLOW_UP' : 'NEW'); const save = useRef<HTMLDivElement>(null); const list = useRef<HTMLDivElement>(null);
  const specs = useMemo(() => specialitiesOf(week), [week]); const rows = useMemo(() => doctorsFor(week, sp, q), [week, sp, q]); const best = useMemo(() => offers(week, sp || q ? rows : week.doctors, seen, wish), [week, rows, sp, q, seen, wish]);
  const key = at ? `${at.doc}|${at.day}` : ''; const doc: WeekDoctor | undefined = at ? week.doctors.find((d) => d.id === at.doc) : undefined; const chosen = doc && times?.key === key ? times.free : null;
  const go = (from: string | null) => { fetch(`/api/slots?${new URLSearchParams({ centre, week: '1', ...(from ? { from } : {}) })}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('week')))).then((w: Week) => { setWeek(w); setFailed(false); }).catch(() => setFailed(true)); };
  useEffect(() => {
    if (!key) return; const [d, day] = key.split('|'); const stop = new AbortController(); setFailed(false);
    fetch(`/api/slots?${new URLSearchParams({ doctor: d, centre, from: day, days: '1' })}`, { signal: stop.signal }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('slots')))).then((x: { days: FreeDay[] }) => setTimes({ key, free: x.days.find((y) => y.day === day)?.free ?? [] })).catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, [key, centre, rev]);
  const pick = (d: string, day: string, time = '') => { setAt({ doc: d, day }); setSlot(time); if (window.innerWidth < 1024) setTimeout(() => (time ? save : list).current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
  const later = daysFrom(week.from) > 0; const wished = wish ? week.days.indexOf(wish) : -1;
  return (
    <div className="mt-3 grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-3">
        {best.length > 0 ? (
          <section className="rounded-lg border border-ai-200 bg-ai-50 p-2.5" aria-label="What fits best">
            <h2 className="flex items-center gap-1.5 text-grid font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden /><span>What fits best</span></h2>
            <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">{best.map((o) => { const on = slot === o.at && at?.doc === o.doctor.id; return (
              <button key={o.doctor.id + o.day} type="button" aria-pressed={on} onClick={() => pick(o.doctor.id, o.day, o.at)} className={cx('min-h-11 rounded-md border px-2.5 py-1.5 text-left', on ? 'border-brand bg-brand text-white' : 'border-ai-200 bg-white hover:border-ai-600')}>
                <span className="block truncate text-grid font-semibold" data-keep-words>{plain(o.doctor.name)}</span><span className="block text-xs"><DayName day={o.day} /><span data-keep-words>, {clock(o.at)}</span></span><span className={cx('block text-tiny', on ? 'text-white' : 'text-ai-700')}>{WHY[o.why]}</span></button>); })}</div>
          </section>) : null}
        <Panel>
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-2.5">
            {centres.length > 1 ? <span className="w-full sm:w-36"><select value={centre} aria-label="Hospital" data-keep-words onChange={(e) => router.replace(`/appointments/new?${new URLSearchParams({ ...(lead ? { lead } : { person }), centre: e.target.value })}`)} className={field}>{centres.map((c) => <option key={c.id} value={c.id}>{c.name.replace(/^Health1 /, '')}</option>)}</select></span> : null}
            <span className="w-full sm:w-52"><select value={sp} onChange={(e) => setSp(e.target.value)} aria-label="Speciality" className={field}><option value="">All specialities</option>{specs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></span>
            <label className="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 focus-within:border-brand sm:max-w-56 xl:h-9"><Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Doctor's name" aria-label="Doctor's name" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none xl:text-grid" /></label>
            <span className="ml-auto flex items-center gap-1.5"><button type="button" disabled={!later} onClick={() => go(plus(week.from, -week.days.length))} className={btn()}><ChevronLeft className="h-4 w-4" aria-hidden /><span>Earlier</span></button><button type="button" onClick={() => go(plus(week.days[week.days.length - 1], 1))} className={btn()}><span>Later</span><ChevronRight className="h-4 w-4" aria-hidden /></button></span>
          </div>
          {failed ? <p role="alert" className="px-3 py-2 text-grid text-red-800">The free times could not be loaded. Try again.</p> : null}
          {rows.length === 0 ? <p className="px-4 py-10 text-center text-head font-semibold">{week.doctors.length === 0 ? 'No doctor has OPD timings at this hospital yet. An admin adds them in Settings, under OPD timings.' : 'No doctor fits.'}</p> : (
            <div className="relative overflow-x-auto" tabIndex={0} role="group" aria-label="Free times by doctor and day">
              <table className="w-full min-w-[40rem] border-collapse text-grid">
                <thead><tr className="border-b border-line bg-slate-50 text-xs text-slate-600"><th scope="col" className="sticky left-0 z-10 w-[11.5rem] bg-slate-50 px-3 py-1.5 text-left font-medium">Doctor</th>
                  {week.days.map((d, i) => <th key={d} scope="col" className={cx('px-1 py-1.5 text-center font-medium', i === wished && 'bg-ai-50 text-ai-800')}><DayName day={d} />{i === wished ? <span className="block text-tiny">asked for</span> : null}</th>)}</tr></thead>
                <tbody>{rows.map((d) => (
                  <tr key={d.id} className="border-b border-line last:border-0">
                    <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-1 text-left font-normal"><span className="block truncate font-medium leading-tight" data-keep-words>{plain(d.name)}</span><span className="block truncate text-xs leading-tight text-slate-600"><span>{d.speciality}</span>{d.id === seen ? <>, <b className="font-semibold text-teal-800">seen before</b></> : null}</span></th>
                    {d.free.map((n, i) => { const day = week.days[i]; const on = at?.doc === d.id && at.day === day; return (
                      <td key={day} className={cx('p-0.5', i === wished && 'bg-ai-50')}>{n === null ? <span className="block text-center text-slate-300" title="No OPD on this day"><span aria-hidden>·</span><span className="sr-only">No OPD</span></span> : n === 0 ? <span className="block text-center text-xs text-slate-500">Full</span> : (
                        <button type="button" aria-pressed={on} aria-label={`${plain(d.name)}, ${dayWord(day)}, ${n} free`} onClick={() => pick(d.id, day)} className={cx('block h-10 w-full rounded font-semibold tabular-nums md:h-8', on ? 'bg-brand text-white' : n <= 3 ? 'bg-amber-50 text-amber-900 hover:bg-amber-100' : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100')}><span data-keep-words>{n}</span></button>)}</td>); })}
                  </tr>))}</tbody>
              </table></div>)}
          <p className="border-t border-line px-3 py-1.5 text-xs text-slate-600">The numbers are free times. Tap one to see the times of that day.</p>
        </Panel>
        <div ref={list} className="scroll-mt-20">{at && doc ? (
          <Panel><PanelHead title={plain(doc.name)} note={<DayName day={at.day} />} />
            <div className="p-3">{!chosen ? <p className="text-grid text-slate-600">Looking for free times</p> : chosen.length === 0 ? <p className="text-grid">No time is left on this day. Pick another one.</p> : (
              <div className="space-y-2.5">{PARTS.map(([k, label]) => { const some = chosen.filter((x) => partOfDay(x) === (k as Part)); return some.length === 0 ? null : (
                <fieldset key={k}><legend className="mb-1 text-xs font-medium text-slate-600"><span>{label}</span>{part === k && at.day === wish ? <> <span className="font-semibold text-ai-800">asked for</span></> : null}</legend>
                  <div className="flex flex-wrap gap-1">{some.map((x) => <button key={x} type="button" aria-pressed={slot === x} onClick={() => pick(at.doc, at.day, x)} className={cx('h-11 min-w-[4.75rem] rounded-md border px-2 text-grid tabular-nums md:h-8', slot === x ? 'border-brand bg-brand font-semibold text-white' : 'border-slate-300 bg-white hover:border-brand hover:bg-teal-50')}><span data-keep-words>{clock(x)}</span></button>)}</div></fieldset>); })}</div>)}</div></Panel>) : null}</div>
      </div>
      <div ref={save} className="scroll-mt-20 space-y-3">
        <Panel><PanelHead title="The appointment" />
          <Act action={bookAppointment} fields={{ ...(lead ? { lead_id: lead } : { person_id: person }), centre_id: centre, consultant_id: at?.doc ?? '', slot, needs_slot: 'yes' }} className="space-y-3 p-3">{(state) => (<>
            <AfterError state={state} run={() => { setSlot(''); setTimes(null); setRev((n) => n + 1); go(week.from); }} />
            <div className={cx('rounded-md border px-3 py-2.5', slot ? 'border-brand bg-teal-50' : 'border-dashed border-slate-300')} aria-live="polite">{slot && doc ? <><p className="text-name font-semibold"><DayName day={at!.day} /><span data-keep-words>, {clock(slot)}</span></p><p className="text-grid"><span data-keep-words>{plain(doc.name)}</span>{doc.speciality ? <>, <span>{doc.speciality}</span></> : null}</p></> : <p className="text-grid text-slate-600">{at ? 'Now pick the time.' : 'Pick a day beside a doctor, then the time.'}</p>}</div>
            <Pick name="type_code" label="What for?" options={types.map((t) => [t.code, t.name])} value={type} onPick={setType} small />
            <Field label="Note for the doctor or the front desk"><input name="note" maxLength={500} className={field} /></Field>
            {slot ? <Go>Book the appointment</Go> : <button type="button" disabled className={cx(btn('main', 'md'), 'w-full max-lg:h-11')}>Book the appointment</button>}</>)}
          </Act></Panel>
        {aside}
      </div>
    </div>
  );
}
