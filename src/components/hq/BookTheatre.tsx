'use client';

import { useRef, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { BrainCircuit, ChevronLeft, Search } from 'lucide-react';
import Link from '@/components/shared/Link';
import { placeCase, type OtState } from '@/app/(staff)/ot/actions';
import { clock, dayMonth, dayName, dayWord, lasts } from '@/lib/due';
import { PAYER, plain, sexAge } from '@/lib/line';
import { startTimes } from '@/lib/ot';
import { poll } from '@/lib/presence';
import { useNow } from './live';
import { Field, field } from './step-parts';
import { hour, hourOf, LOOK, planned, stateOf, type Op, type TheatreData } from './Theatre';
import { btn, Chip, cx, Face, Panel, PanelHead } from './ui';

type Person = { key: string; name: string; what: string | null; doctor: string | null; on: string | null; bed: string | null };
type Room = { id: string; name: string; kind: string; opens: string; closes: string; usual: boolean };
export type Plan = {
  at: string; day: string; today: string; centre: string;
  patient: { key: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; practice: boolean; what: string | null; doctor: string | null; payer_type: string | null; urgency: string | null; room: string | null; comes_on: string | null; bed: string | null; items: string | null; papers: { ok: number; total: number } | null } | null;
  booking: { id: string; theatre_id: string; start: string; minutes: number } | null; minutes: number; /** How many operations of this kind the length comes from. */ known: number; known_own: boolean;
  theatres: Room[] | null; free: { theatre: string; name: string; start: string; usual: boolean }[]; busy: { from: string; to: string; where: string }[]; /** The times of the surgeon's OPD patients that day. */ opd: string[]; team: string[]; people: Person[] | null; board: TheatreData;
};

const LENGTHS = [15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 210, 240, 270, 300, 360, 420, 480, 600];
const IMPLANT = [['no', 'Not needed'], ['waiting', 'Not here yet'], ['ready', 'It is here']] as const;
const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`; const num = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60;
const say = (h: number) => { const m = Math.round((h % 1) * 60); const x = Math.floor(h); return `${((x + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${x % 24 < 12 ? 'am' : 'pm'}`; };

/**
 * Books an operation while the day of every theatre is in view. The app names the first times at which the theatre and the surgeon are both free;
 * pressing an empty place in a row picks another. The block that is being booked stands in the day before anything is saved.
 */
export function BookTheatre({ first }: { first: Plan }) {
  const [d, setD] = useState(first); const [busy, setBusy] = useState(false); const [bad, setBad] = useState<string | null>(null); const asked = useRef(0);
  const had = first.booking ? hourOf(first.booking.start, first.day) : -1; /* The booked time counts only on its own day. */ const start0 = first.booking && had >= 0 && had < 24 ? { room: first.booking.theatre_id, at: had } : null; const f0 = first.free.find((x) => hourOf(x.start, first.day) >= 0 && hourOf(x.start, first.day) < 24);
  const [slot, setSlot] = useState<{ room: string; at: number } | null>(start0 ?? (first.patient && f0 ? { room: f0.theatre, at: hourOf(f0.start, first.day) } : null)); const [minutes, setMinutes] = useState(first.minutes); const [force, setForce] = useState(false); const [implant, setImplant] = useState('');
  const [state, action] = useFormState<OtState, FormData>(placeCase, {}); const pe = d.patient; const now = useNow(d.at); const today = d.day === d.today; const moving = d.booking;

  const load = async (day: string, key: string | null, then?: { room: string; at: number } | 'first') => {
    const me = ++asked.current; setBusy(true); const who = key ? `&${key.startsWith('a') ? 'stay' : 'case'}=${key.slice(2)}` : '';
    try {
      const r = await poll(`/api/board?what=plan&day=${day}&centre=${d.centre}${moving ? `&move=${moving.id}` : who}`); if (me !== asked.current) return; if (!r.ok) { setBad('The theatre day could not be loaded. Try again.'); return; }
      const x = (await r.json()) as Plan; setBad(null); setD(x); const q = new URLSearchParams(moving ? { move: moving.id } : key ? { patient: key } : {}); q.set('date', x.day); window.history.replaceState(window.history.state, '', `/ot/new?${q.toString()}`);
      if (then === 'first') { const f = x.free.find((y) => hourOf(y.start, x.day) >= 0 && hourOf(y.start, x.day) < 24); setMinutes(x.minutes); setSlot(f ? { room: f.theatre, at: hourOf(f.start, x.day) } : null); } else if (then) setSlot(then); else setSlot(null);
    } catch { if (me === asked.current) setBad('No connection. Try again.'); } finally { if (me === asked.current) setBusy(false); }
  };
  const go = (day: string) => { if (day !== d.day) void load(day, pe?.key ?? null); };
  const suggest = (x: Plan['free'][number]) => { const day = new Date(Date.parse(x.start) + 330 * 60_000).toISOString().slice(0, 10); const at = hourOf(x.start, day); if (day === d.day) setSlot({ room: x.theatre, at }); else void load(day, pe?.key ?? null, { room: x.theatre, at }); };

  const theatres = d.theatres ?? []; const room = theatres.find((x) => x.id === slot?.room) ?? null; const end = slot ? slot.at + minutes / 60 : 0; const early = Boolean(pe?.comes_on && d.day < pe.comes_on);
  const rows = d.board.rooms.map((r) => ({ ...r, ops: planned(r.ops.filter((o) => o.id !== moving?.id), today ? now : null) }));
  const hit = (id: string, at: number): Op | null => rows.find((r) => r.id === id)?.ops.find((o) => o.status !== 'out' && hourOf(o.from, d.day) < at + minutes / 60 - 0.01 && hourOf(o.to, d.day) > at + 0.01) ?? null;
  const doc = (at: number) => d.busy.find((b) => hourOf(b.from, d.day) < at + minutes / 60 - 0.01 && hourOf(b.to, d.day) > at + 0.01) ?? null;
  const clash = slot ? hit(slot.room, slot.at) : null; const twice = slot && !clash ? doc(slot.at) : null; const wrong = Boolean((clash || twice) && !force); const meets = slot ? d.opd.filter((o) => hourOf(o, d.day) < end - 0.01 && hourOf(o, d.day) + 0.25 > slot.at + 0.01) : []; const late = room && slot && !force ? end > num(room.closes) + 0.01 : false;
  const lanes = [...rows.flatMap((r) => r.ops.map((o) => [hourOf(o.from, d.day), hourOf(o.to, d.day)])), ...d.busy.map((b) => [hourOf(b.from, d.day), hourOf(b.to, d.day)])]; const from = Math.max(0, Math.floor(Math.min(8, ...lanes.map((x) => x[0]), slot?.at ?? 8))); const to = Math.min(28, Math.ceil(Math.max(20, ...lanes.map((x) => x[1]), end)));
  const x = (h: number) => ((h - from) / (to - from)) * 100; const hours = Array.from({ length: to - from }, (_, i) => from + i); const nowH = today ? hourOf(new Date(now).toISOString(), d.day) : null;
  const press = (id: string) => (e: React.MouseEvent<HTMLDivElement>) => { if ((e.target as HTMLElement).closest('[data-op]')) return; const b = e.currentTarget.getBoundingClientRect(); const h = Math.floor((from + ((e.clientX - b.left) / b.width) * (to - from)) * 4) / 4; setSlot({ room: id, at: Math.max(from, h) }); };
  // The next quarter of an hour, when the day in view is today. Nothing starts before it; an emergency may start at any hour after it, day or night.
  const soon = today ? Math.min(23.75, Math.ceil(hourOf(new Date(now).toISOString(), d.day) * 4) / 4) : null; const times = room ? startTimes({ opens: num(room.opens), closes: num(room.closes), at: slot?.at ?? null, soon, anyHour: force }) : [];
  const nowIn = soon !== null && pe && !early ? [...theatres].sort((a, b) => Number(b.usual) - Number(a.usual)).find((q) => !hit(q.id, soon)) ?? null : null; const urgent = pe?.urgency === 'emergency' || force; const shut = today && !force && soon !== null && theatres.length > 0 && theatres.every((q) => soon >= num(q.closes));
  const takeNow = () => { if (!nowIn || soon === null) return; setForce(true); setSlot({ room: nowIn.id, at: soon }); };
  const word = `${room?.name ?? ''}, ${dayName(d.day)}, ${slot ? say(slot.at) : ''}`;

  return (
    <div>
      <p className="mb-1"><Link href={`/ot?date=${d.day}`} className="inline-flex min-h-8 items-center gap-1 text-grid font-medium text-teal-800 underline-offset-4 hover:underline"><ChevronLeft className="h-4 w-4" aria-hidden /><span>Theatre</span></Link></p>
      <h1 className="text-xl font-semibold tracking-tight">{moving ? 'Another time for this operation' : 'Book an operation'}</h1>
      <div className="mt-3 flex items-center gap-1 overflow-x-auto pb-0.5">{d.board.days.map((q) => { const no = Boolean(pe?.comes_on && q.day < pe.comes_on); return <button key={q.day} type="button" aria-pressed={q.day === d.day} disabled={no} title={no ? 'The patient is not in the hospital yet' : undefined} onClick={() => go(q.day)} className={cx('flex h-10 shrink-0 items-center gap-1.5 rounded-md border px-3 text-grid lg:h-8', q.day === d.day ? 'border-brand bg-teal-50 font-semibold text-teal-900' : no ? 'border-line bg-slate-50 text-slate-500' : 'border-line bg-white text-slate-700 hover:border-brand')}><span>{dayName(q.day)}</span><span className="text-xs tabular-nums text-slate-500">{q.n}</span></button>; })}
        <label className="flex h-10 shrink-0 items-center gap-1.5 pl-2 text-grid text-slate-600 lg:h-8"><span>Another day</span><input type="date" value={d.day} min={pe?.comes_on && pe.comes_on > d.today ? pe.comes_on : d.today} onChange={(e) => { if (e.target.value) go(e.target.value); }} className="h-10 rounded-md border border-slate-300 bg-white px-2 text-grid lg:h-8" /></label></div>
      {bad ? <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-grid text-red-800">{bad}</p> : null}

      <div className={cx('mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_388px]', busy && 'pointer-events-none opacity-60')} aria-busy={busy}>
        <Panel className="max-xl:order-2">
          <PanelHead title={dayName(d.day)} note={<><span data-keep-words>{d.board.numbers.total}</span> <span>{d.board.numbers.total === 1 ? 'operation' : 'operations'}</span></>}>{pe ? <span className="hidden text-xs text-slate-600 md:inline">Press an empty place to pick a time</span> : null}</PanelHead>
          {theatres.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">No theatre is set up here yet. An admin adds them in Settings.</p> : (
            <>
              <div className="hidden overflow-x-auto md:block" tabIndex={pe ? undefined : 0}><div className="min-w-[48rem]">
                <div className="flex border-b border-line text-tiny text-slate-500"><span className="w-[116px] shrink-0" /><div className="relative h-6 flex-1">{hours.map((h) => <span key={h} className="absolute top-1" style={{ left: `${x(h)}%` }}>{hour(h)}</span>)}</div></div>
                {pe?.doctor ? (
                  <div className="flex border-b border-line bg-ai-50"><div className="flex w-[116px] shrink-0 flex-col justify-center border-r border-line px-2.5"><span className="truncate text-xs font-semibold" data-keep-words>{plain(pe.doctor)}</span><span className="text-tiny text-ai-800">{d.opd.length > 0 ? <><span>OPD</span>: <span data-keep-words>{d.opd.length}</span> <span>booked</span></> : 'The surgeon'}</span></div>
                    <div className="relative h-9 flex-1">{d.opd.map((o) => <span key={o} title={clock(o)} className="absolute inset-y-1.5 rounded-sm border border-ai-600 bg-white" style={{ left: `${x(hourOf(o, d.day))}%`, width: `max(${x(0.25) - x(0)}%, 5px)` }} data-keep-words><span className="sr-only">OPD {clock(o)}</span></span>)}
                      {d.busy.map((b) => <span key={b.from} className="absolute inset-y-1 overflow-hidden rounded bg-ai-700 px-1.5 text-tiny leading-7 text-white" style={{ left: `${x(hourOf(b.from, d.day))}%`, width: `calc(${x(hourOf(b.to, d.day)) - x(hourOf(b.from, d.day))}% - 2px)` }} data-keep-words>{b.where}</span>)}
                      {d.opd.length === 0 && d.busy.length === 0 ? <span className="px-2 text-xs leading-9 text-ai-800">Nothing else on this day</span> : null}</div></div>) : null}
                {rows.map((r) => { const t = theatres.find((q) => q.id === r.id); return (
                  <div key={r.id} className={cx('flex border-b border-line last:border-0', slot?.room === r.id && 'bg-teal-50/60')}>
                    <div className="flex w-[116px] shrink-0 flex-col justify-center border-r border-line px-2.5 py-1"><span className="truncate text-grid font-semibold" data-keep-words>{r.name}</span>{t?.usual && pe ? <span className="text-tiny text-ai-800">Usual for this</span> : r.ops.length === 0 ? <span className="text-tiny text-slate-500">Free all day</span> : <span className="text-tiny text-slate-500"><span data-keep-words>{r.ops.length}</span> <span>booked</span></span>}</div>
                    <div onClick={pe ? press(r.id) : undefined} className={cx('relative h-[54px] flex-1', pe && 'cursor-copy')}>
                      {hours.slice(1).map((h) => <span key={h} className="absolute inset-y-0 w-px bg-line" style={{ left: `${x(h)}%` }} aria-hidden />)}
                      {r.ops.map((o) => { const s = stateOf(o); const a = x(hourOf(o.from, d.day)); return <span key={o.id} data-op title={[plain(o.name ?? null), o.what, plain(o.doctor), `${clock(o.from)} - ${clock(o.to)}`].filter(Boolean).join(', ')} className={cx('absolute inset-y-[3px] cursor-default overflow-hidden rounded border-y border-l-[3px] border-r px-1.5 py-px', LOOK[s.look])} style={{ left: `${a}%`, width: `max(calc(${x(hourOf(o.to, d.day)) - a}% - 2px), 34px)` }} data-keep-words><span className="block truncate text-xs font-semibold leading-tight">{o.name ? plain(o.name) : '–'}</span><span className="block truncate text-tiny leading-tight">{o.what}</span><span className="block truncate text-tiny leading-tight">{plain(o.doctor).replace(/^Dr /, '')}</span></span>; })}
                      {slot?.room === r.id ? <span className={cx('pointer-events-none absolute inset-y-[3px] z-10 overflow-hidden rounded border-2 border-dashed px-1.5 py-px', wrong || early ? 'border-red-600 bg-red-100/80 text-red-950' : 'border-brand bg-teal-100/90 text-teal-950')} style={{ left: `${x(slot.at)}%`, width: `max(calc(${x(end) - x(slot.at)}% - 2px), 40px)` }} data-keep-words><span className="block truncate text-xs font-semibold leading-tight">{pe ? plain(pe.name) : ''}</span><span className="block truncate text-tiny leading-tight">{say(slot.at)} - {say(end)}</span></span> : null}
                      {nowH !== null && nowH >= from && nowH <= to ? <span className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-red-600" style={{ left: `${x(nowH)}%` }} aria-hidden /> : null}
                    </div>
                  </div>); })}
              </div></div>
              <div className="md:hidden">{rows.map((r) => <section key={r.id} className="border-b border-line last:border-0"><h2 className="bg-slate-50 px-3 py-1.5 text-grid font-semibold" data-keep-words>{r.name}</h2>{r.ops.length === 0 ? <p className="px-3 py-2 text-head text-slate-600">Free all day</p> : <ul className="px-3 py-1">{r.ops.map((o) => <li key={o.id} className="flex gap-3 py-1 text-head" data-keep-words><span className="w-[9.5rem] shrink-0 tabular-nums">{clock(o.from)} - {clock(o.to)}</span><span className="min-w-0 truncate text-slate-600">{plain(o.doctor)}</span></li>)}</ul>}</section>)}</div>
            </>)}
        </Panel>

        {!pe ? <Patients rows={d.people ?? []} onPick={(key) => void load(d.day, key, 'first')} /> : (
          <form action={action} className="min-w-0 rounded-lg border border-line bg-white max-xl:order-1" onSubmit={(e) => { if (!slot || wrong || early) e.preventDefault(); }}>
            <input type="hidden" hidden name="patient" value={pe.key} />{moving ? <input type="hidden" hidden name="move" value={moving.id} /> : null}<input type="hidden" hidden name="date" value={d.day} /><input type="hidden" hidden name="theatre_id" value={slot?.room ?? ''} /><input type="hidden" hidden name="time" value={slot ? hhmm(slot.at) : ''} /><input type="hidden" hidden name="duration_minutes" value={minutes} />
            <div className="flex items-start gap-3 border-b border-line p-3"><Face name={pe.name} size="lg" />
              <div className="min-w-0 flex-1"><p className="text-name font-semibold leading-tight" data-keep-words>{pe.name}</p><p className="text-xs text-slate-600" data-keep-words>{[sexAge(pe.age, pe.sex), pe.h1, plain(pe.doctor)].filter(Boolean).join(', ')}</p>
                <p className="mt-1 flex flex-wrap gap-1.5">{pe.bed ? <Chip tone="good"><span>In bed</span> <span data-keep-words>{pe.bed}</span></Chip> : pe.comes_on ? <Chip><span>Comes in</span> <span data-keep-words>{dayWord(pe.comes_on)}</span></Chip> : <Chip tone="warn"><span>No admission date</span></Chip>}{pe.payer_type ? <Chip><span>{PAYER[pe.payer_type] ?? pe.payer_type}</span></Chip> : null}{pe.papers ? <Chip tone={pe.papers.ok === pe.papers.total ? 'good' : 'none'}><span>Papers</span> <span data-keep-words>{pe.papers.ok} / {pe.papers.total}</span></Chip> : null}{pe.urgency === 'emergency' || pe.urgency === 'urgent' ? <Chip tone="bad"><span>{pe.urgency === 'emergency' ? 'Emergency' : 'Urgent'}</span></Chip> : null}</p></div>
              {moving ? null : <button type="button" onClick={() => void load(d.day, null)} className={cx(btn('quiet'), '-mr-1 text-xs')}>Other patient</button>}</div>

            {d.free.length > 0 || (urgent && nowIn) ? (
              <div className="border-b border-ai-200 bg-ai-50 p-3"><p className="flex items-center gap-1.5 text-grid font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden /><span>First free for the theatre and the surgeon</span></p>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">{urgent && nowIn && soon !== null ? <button type="button" aria-pressed={slot?.room === nowIn.id && slot.at === soon} onClick={takeNow} className={cx('min-h-11 rounded-md border px-2.5 py-1 text-left text-grid', slot?.room === nowIn.id && slot.at === soon ? 'border-brand bg-brand text-white' : 'border-red-300 bg-white hover:border-red-600')}><b className="block font-semibold"><span>Now</span>, <span data-keep-words>{say(soon)}</span></b><span className={cx('block text-xs', slot?.room === nowIn.id && slot.at === soon ? 'text-teal-50' : 'text-slate-600')}><span data-keep-words>{nowIn.name}</span>, <span>nobody is in it</span></span></button> : null}{d.free.map((q) => { const day = new Date(Date.parse(q.start) + 330 * 60_000).toISOString().slice(0, 10); const on = slot?.room === q.theatre && day === d.day && Math.abs(slot.at - hourOf(q.start, day)) < 0.01; return <button key={q.theatre} type="button" aria-pressed={on} onClick={() => suggest(q)} className={cx('min-h-11 rounded-md border px-2.5 py-1 text-left text-grid', on ? 'border-brand bg-brand text-white' : 'border-ai-200 bg-white hover:border-ai-600')}><b className="block font-semibold" data-keep-words>{dayName(day)}, {clock(q.start)}</b><span className={cx('block text-xs', on ? 'text-teal-50' : 'text-slate-600')}><span data-keep-words>{q.name}</span>{q.usual ? <>, <span>usual for this</span></> : null}</span></button>; })}</div></div>) : null}

            <div className="space-y-3 border-b border-line p-3">
              {moving ? <p className="text-grid"><span className="text-slate-600">Operation</span> <b className="font-semibold" data-keep-words>{pe.what}</b></p> : <Field label="Operation"><input key={pe.key} name="procedure_text" required minLength={2} maxLength={200} defaultValue={pe.what ?? ''} autoComplete="off" className={field} /></Field>}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 max-sm:[&>*:first-child]:col-span-2">
                <Field label="Theatre"><select value={slot?.room ?? ''} onChange={(e) => setSlot({ room: e.target.value, at: slot?.at ?? num(theatres.find((q) => q.id === e.target.value)?.opens ?? '08:00') })} className={field} data-keep-words><option value="" disabled data-words>Pick one</option>{theatres.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></Field>
                <Field label="Start"><select value={slot ? hhmm(slot.at) : ''} disabled={!room} onChange={(e) => slot && setSlot({ ...slot, at: num(e.target.value) })} className={field} data-keep-words><option value="" disabled data-words>Pick a time</option>{times.map((h) => <option key={h} value={hhmm(h)} disabled={!force && h !== slot?.at && Boolean(slot && (hit(slot.room, h) || doc(h)))}>{say(h)}</option>)}</select></Field>
                <Field label="Takes"><select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={field}>{Array.from(new Set([...LENGTHS, minutes])).sort((a, b) => a - b).map((m) => <option key={m} value={m}>{lasts(m)}</option>)}</select></Field>
              </div>
              {d.known > 0 ? <p className="text-xs text-slate-600"><span>{d.known_own ? 'This surgeon usually takes' : 'It usually takes'}</span> <b className="font-semibold text-slate-900">{lasts(d.minutes)}</b> (<span data-keep-words>{d.known}</span> <span>{d.known === 1 ? 'operation' : 'operations'}</span>)</p> : null}
              {shut && !early ? <p className="rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950">The theatres are closed for planned operations today. For an emergency, tick the box below.</p> : null}
              {early ? <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800"><span>The patient comes in on</span> <span data-keep-words>{dayMonth(pe.comes_on as string)}</span>. <span>Pick that day or later.</span></p>
                : clash ? <p role="alert" className={cx('rounded-md px-2.5 py-2 text-grid', force ? 'bg-amber-50 text-amber-950' : 'bg-red-50 text-red-800')}><span data-keep-words>{room?.name}</span> <span>is taken</span>: <span data-keep-words>{clock(clash.from)} - {clock(clash.to)}</span></p>
                : twice ? <p role="alert" className={cx('rounded-md px-2.5 py-2 text-grid', force ? 'bg-amber-50 text-amber-950' : 'bg-red-50 text-red-800')}><span>The surgeon operates then in</span> <span data-keep-words>{twice.where}, {clock(twice.from)} - {clock(twice.to)}</span></p>
                : late ? <p className="rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950"><span>It ends after the theatre closes</span>, <span data-keep-words>{say(num(room!.closes))}</span></p>
                : meets.length > 0 ? <p className="rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950"><span>The surgeon has OPD patients then</span>: <span data-keep-words>{meets.map((o) => clock(o)).join(', ')}</span></p> : null}
              {moving ? null : <>
                <fieldset><legend className="mb-1 text-xs font-medium text-slate-600">Implant or special items</legend>{pe.items ? <p className="mb-1.5 rounded-md bg-amber-50 px-2.5 py-1.5 text-grid text-amber-950"><span>The doctor asked for</span>: <b className="font-semibold" data-keep-words>{pe.items}</b></p> : null}<input type="hidden" hidden name="implant" value={implant} />
                  <div className="grid grid-cols-3 gap-1.5">{IMPLANT.map(([k, l]) => <button key={k} type="button" aria-pressed={implant === k} onClick={() => setImplant(k)} className={cx(btn(implant === k ? 'main' : 'plain', 'md'), 'h-11 px-1 xl:h-9')}>{l}</button>)}</div></fieldset>
                <div className="grid grid-cols-2 gap-2"><Field label="Anaesthetist"><input name="anaesthetist" list="h1-team" maxLength={120} autoComplete="off" className={field} /></Field><Field label="Special equipment"><input name="equipment" maxLength={200} autoComplete="off" className={field} /></Field></div><datalist id="h1-team">{d.team.map((n) => <option key={n} value={n} />)}</datalist></>}
              <label className="flex min-h-9 items-center gap-2 text-grid"><input type="checkbox" name="is_emergency" checked={force} onChange={(e) => { setForce(e.target.checked); if (e.target.checked && !slot) takeNow(); }} className="h-4 w-4 shrink-0 accent-teal-700" /><span>Emergency: at any hour, even if the theatre or the surgeon is taken</span></label>
            </div>
            <div className="p-3">{state.error ? <p role="alert" className="mb-2 rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">{state.error}</p> : null}
              <Send off={!slot || wrong || early}><span>{moving ? 'Move to' : 'Book'}</span>{slot ? <span data-keep-words>{word}</span> : null}</Send></div>
          </form>)}
      </div>
    </div>
  );
}

function Send({ off, children }: { off: boolean; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={off || pending} className={cx(btn('main', 'md'), 'h-auto min-h-11 w-full flex-wrap gap-x-1 py-2 disabled:opacity-50')}>{pending ? 'Saving' : children}</button>;
}

/** Who can be booked: patients with an admission date and no theatre yet, then patients in a bed. */
function Patients({ rows, onPick }: { rows: Person[]; onPick: (key: string) => void }) {
  const [q, setQ] = useState(''); const s = q.trim().toLowerCase(); const hit = rows.filter((r) => !s || r.name.toLowerCase().includes(s) || r.what?.toLowerCase().includes(s) || r.doctor?.toLowerCase().includes(s) || r.bed?.toLowerCase().includes(s));
  const part = (title: string, list: Person[]) => (list.length === 0 ? null : <section><h2 className="border-y border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold first:border-t-0"><span>{title}</span> <span className="font-normal text-slate-600" data-keep-words>{list.length}</span></h2><ul className="divide-y divide-line">{list.slice(0, 60).map((r) => <li key={r.key}><button type="button" onClick={() => onPick(r.key)} className="flex min-h-11 w-full items-start gap-3 px-3 py-2 text-left hover:bg-slate-50"><span className="min-w-0 flex-1"><b className="block truncate text-grid font-semibold" data-keep-words>{plain(r.name)}</b><span className="block truncate text-xs text-slate-600" data-keep-words>{[r.what, plain(r.doctor)].filter(Boolean).join(', ')}</span></span><span className="shrink-0 text-xs font-medium" data-keep-words>{r.bed ?? (r.on ? dayWord(r.on) : '')}</span></button></li>)}</ul></section>);
  return (
    <Panel className="max-xl:order-1"><PanelHead title="Which patient?" />
      <label className="m-3 flex h-11 items-center gap-1.5 rounded-md border border-slate-300 px-2 text-grid focus-within:border-brand xl:h-9"><Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, operation, doctor or bed" aria-label="Find a patient" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none xl:text-grid" /></label>
      {rows.length === 0 ? <p className="px-3 pb-4 text-grid text-slate-600">No patient is in bed or has an admission date here, so there is nobody to book.</p> : hit.length === 0 ? <p className="px-3 pb-4 text-grid text-slate-600">Nobody fits this search.</p> : <div className="max-h-[70vh] overflow-y-auto">{part('Has a date, no theatre yet', hit.filter((r) => r.key.startsWith('c')))}{part('In a bed', hit.filter((r) => r.key.startsWith('a')))}</div>}
    </Panel>
  );
}
