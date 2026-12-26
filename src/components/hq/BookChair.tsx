'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { BrainCircuit, ChevronLeft } from 'lucide-react';
import Link from '@/components/shared/Link';
import { bookDaycare, moveDaycare, type DaycareState } from '@/app/(staff)/daycare/actions';
import { between, clashDays, clashOn, courseDays, freeForCourse, shift, type Busy, type ChairLane } from '@/lib/chairs';
import { CHAIR_KIND } from '@/lib/daycare';
import { clock, dayMonth, dayName, dayWord, lasts } from '@/lib/due';
import { plain, sexAge, type Here } from '@/lib/line';
import { poll } from '@/lib/presence';
import { calledFor, drawn, seat, turn, type ChairDay } from './Chairs';
import { FindFirst } from './FindFirst';
import { HereChip } from './Here';
import { DayLanes, DayStrip, hourOf, type Block, type Lane } from './Lanes';
import { useNow } from './live';
import { Field, field, Pick } from './step-parts';
import { btn, Chip, cx, Face, Panel, PanelHead } from './ui';

type Usual = { what: string; kind: string; minutes: number; sessions: number; every: number | null; doctor: string | null; n: number };
type One = { id: string; what: string; n: number; of: number; minutes: number; chair_id: string; kind: string | null; doctor_id: string | null };
export type ChairPlan = {
  at: string; day: string; today: string; centre: string;
  patient: { id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; practice: boolean; here: Here | null } | null;
  /** The session that was missed or cancelled and is booked again: it keeps its place in the course. */ again: (One & { was: string; missed: boolean; next: string | null }) | null;
  /** The session that gets another day, with the sessions after it. */ moving?: (One & { series: string; at: string; before: string | null; rest: string[] }) | null;
  /** What this patient has booked already. */ ahead: { id: string; at: string; what: string; n: number; of: number }[]; /** What is given here, most often first, with its usual length and course. */ usual: Usual[];
  doctors: { id: string; name: string; speciality: string | null }[]; board: ChairDay;
};
type Slot = { chair: string; at: number };
const LENGTHS = [15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 180, 210, 240, 270, 300, 360, 420, 480, 600, 720];
const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`; const num = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60;
const say = (h: number) => { const m = Math.round((h % 1) * 60); const x = Math.floor(h); return `${((x + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${x % 24 < 12 ? 'am' : 'pm'}`; };
const dayOf = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10); const quarter = (iso: string, day: string) => Math.round(hourOf(iso, day) * 4) / 4;
/** What stands on each chair on this day, in hours. A session that is done gives the chair free; the one that is moved does not stand in its own way. */
const takenOn = (b: ChairDay, day: string, but?: string): ChairLane[] => b.chairs.map((c) => ({ id: c.id, name: c.name, kind: c.kind, taken: drawn(c.list).filter((s) => s.status !== 'no_show' && s.id !== but).map((s) => ({ from: hourOf(s.from < s.slot ? s.from : s.slot, day), to: hourOf(s.to, day) })) }));

/**
 * Books a day-care session or a whole course, or puts a booked session on another day, while the day of every chair is in view. What is given fills in
 * the chair, the length and the course. Only chairs that are free on all days of the course are offered.
 */
export function BookChair({ first, add }: { first: ChairPlan; add: string | null }) {
  const [d, setD] = useState(first); const [busy, setBusy] = useState(false); const [bad, setBad] = useState<string | null>(null); const asked = useRef(0); const now = useNow(d.at); const pe = d.patient; const ag = first.again; const mv = first.moving ?? null; const one = mv ?? ag;
  const [state, action] = useFormState<DaycareState, FormData>(mv ? moveDaycare : bookDaycare, {}); const [what, setWhat] = useState(one?.what ?? ''); const [kind, setKind] = useState<string | null>(one?.kind ?? null); const [minutes, setMinutes] = useState(one ? Math.max(15, Math.round(one.minutes / 5) * 5) : 120);
  const [sessions, setSessions] = useState('1'); const [every, setEvery] = useState('21'); const [doctor, setDoctor] = useState(one?.doctor_id ?? ''); const [rest, setRest] = useState(false); const [hand, setHand] = useState<Slot | null>(null); const [far, setFar] = useState<{ key: string; busy: Busy } | null>(null);
  const today = d.day === d.today; const nowH = hourOf(new Date(now).toISOString(), d.day); const hours = minutes / 60; const n = one ? 1 : Number(sessions) || 1; const gap = Number(every) || 0;

  // The days that have to be free: the day in view, and the other days of the course.
  const course = n > 1 && gap > 0 ? courseDays(d.day, n, gap) : []; const by = mv ? between(dayOf(mv.at), d.day) : 0; const moved = mv && rest ? mv.rest.map((x) => shift(dayOf(x), by)) : [];
  const others = Array.from(new Set([...course.slice(1).map((c) => c.day), ...moved])); const key = others.length > 0 ? `${others.join(',')}|${rest && mv ? mv.series : ''}` : ''; const known = !key || far?.key === key;
  useEffect(() => {
    if (!key) return; const stop = new AbortController(); const [days, series] = key.split('|');
    const t = setTimeout(() => { fetch(`/api/board?${new URLSearchParams({ what: 'chair-days', centre: d.centre, days, ...(series ? { series } : {}) })}`, { signal: stop.signal }).then((r) => (r.ok ? r.json() : {})).then((x: Busy) => setFar({ key, busy: x })).catch(() => { if (!stop.signal.aborted) setFar({ key, busy: {} }); }); }, 250); // without an answer the database still checks every day when it saves
    return () => { clearTimeout(t); stop.abort(); };
  }, [key, d.centre]);

  const chairs = takenOn(d.board, d.day, mv?.id); const all: Busy = Object.fromEntries(chairs.map((c) => [c.id, [...c.taken.map((t) => ({ d: d.day, f: t.from, t: t.to })), ...(known && key ? far?.busy[c.id] ?? [] : [])]])); const days = [d.day, ...(known ? others : [])];
  const ready = Boolean(one) || what.trim().length > 2; const offers = ready ? freeForCourse(chairs, all, days, kind, minutes, today ? Math.max(8, nowH) : 8) : []; const whole = offers.length > 0 && offers[0].clash.length === 0;
  // A session that is moved keeps its chair and its hour where that is free; otherwise the first free chair is taken, until the desk picks one.
  const same: Slot | null = mv ? { chair: mv.chair_id, at: quarter(mv.at, dayOf(mv.at)) } : null; const keeps = same && clashDays(all, same.chair, days, same.at, hours).length === 0 && !(today && same.at < nowH) ? same : null;
  const slot = hand ?? keeps ?? (whole ? { chair: offers[0].chair, at: offers[0].at } : null); const chair = chairs.find((c) => c.id === slot?.chair) ?? null;
  const clash = slot && chair ? clashOn(chair.taken, slot.at, hours) : null; const later = slot && known ? clashDays(all, slot.chair, others, slot.at, hours) : []; const past = Boolean(slot && today && slot.at < nowH - 1);
  const early = Boolean(mv?.before && d.day <= dayOf(mv.before)); const over = Boolean(mv && !rest && mv.rest[0] && d.day >= dayOf(mv.rest[0])); const still = Boolean(mv && slot && d.day === dayOf(mv.at) && slot.chair === mv.chair_id && Math.abs(slot.at - quarter(mv.at, d.day)) < 0.01);
  const off = !slot || !known || Boolean(clash) || later.length > 0 || past || early || over || still || what.trim().length < 3 || (n > 1 && gap < 1);

  const link = (day: string) => new URLSearchParams({ ...(mv ? { move: mv.id } : pe ? { person: pe.id } : {}), ...(ag ? { again: ag.id } : {}), date: day }).toString();
  const load = async (day: string) => {
    const me = ++asked.current; setBusy(true); const q = new URLSearchParams({ what: 'chair-plan', day, centre: d.centre, ...(mv ? { move: mv.id } : pe ? { person: pe.id } : {}), ...(ag ? { again: ag.id } : {}) });
    try { const r = await poll(`/api/board?${q}`); if (me !== asked.current) return; if (!r.ok) { setBad('The day could not be loaded. Try again.'); return; } const x = (await r.json()) as ChairPlan; setBad(null); setD(x); setHand(null); window.history.replaceState(window.history.state, '', `/daycare/new?${link(x.day)}`); }
    catch { if (me === asked.current) setBad('No connection. Try again.'); } finally { if (me === asked.current) setBusy(false); }
  };
  const nextDay = () => { const x = new Date(Date.parse(`${d.day}T00:00:00Z`) + 86_400_000); if (x.getUTCDay() === 0) x.setUTCDate(x.getUTCDate() + 1); void load(x.toISOString().slice(0, 10)); };
  const give = (u: Usual) => { setWhat(u.what); setKind(u.kind); setMinutes(u.minutes); setSessions(String(u.sessions)); if (u.every) setEvery(String(u.every)); if (!doctor && u.doctor && d.doctors.some((x) => x.id === u.doctor)) setDoctor(u.doctor); setHand(null); };
  const usual = d.usual.find((u) => u.what.toLowerCase() === what.trim().toLowerCase()) ?? null; const near = d.usual.filter((u) => !what.trim() || usual || u.what.toLowerCase().includes(what.trim().toLowerCase())).slice(0, 8); const twice = d.ahead.find((a) => dayOf(a.at) === d.day);
  const lanes: Lane[] = d.board.chairs.map((c) => ({ id: c.id, name: c.name, centre_id: c.centre_id, centre: c.centre, tag: kind && c.kind === kind ? 'Right for this' : undefined, blocks: drawn(c.list).filter((s) => s.id !== mv?.id).map((s): Block => { const t = seat(s, calledFor(d.day, d.today)); return { id: s.id, from: s.from, to: s.to, at: s.slot, look: t.look, name: s.hidden ? null : s.name ?? null, what: [turn(s.n, s.of), s.what].filter(Boolean).join(', '), doctor: s.doctor, note: t.note, open: null }; }) }))
    .sort((a, b) => Number(Boolean(b.tag)) - Number(Boolean(a.tag)));
  const wrong = Boolean(clash) || later.length > 0 || past || early || over; const ghost = slot && pe ? { lane: slot.chair, from: slot.at, to: slot.at + hours, bad: wrong, name: plain(pe.name), time: `${say(slot.at)} - ${say(slot.at + hours)}` } : null; const back = `/daycare?date=${d.day}`;

  return (
    <div>
      <p className="mb-1"><Link href={mv ? `/daycare?date=${dayOf(mv.at)}&open=daycare:${mv.id}` : back} className="inline-flex min-h-8 items-center gap-1 text-grid font-medium text-teal-800 underline-offset-4 hover:underline"><ChevronLeft className="h-4 w-4" aria-hidden /><span>Day-care</span></Link></p>
      <h1 className="text-xl font-semibold tracking-tight">{mv ? 'Another day for this session' : ag ? 'Book this session again' : 'Book day-care'}</h1>
      <DayStrip days={d.board.days.filter((x) => x.day >= d.today)} day={d.day} from={d.today} onGo={(day) => { if (day !== d.day) void load(day); }} />
      {bad ? <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-grid text-red-800">{bad}</p> : null}

      <div className={cx('mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_388px]', busy && 'pointer-events-none opacity-60')} aria-busy={busy}>
        <Panel className="max-xl:order-2"><PanelHead title={dayName(d.day)} note={<><span data-keep-words>{d.board.numbers.total}</span> <span>{d.board.numbers.total === 1 ? 'session' : 'sessions'}</span></>}>{pe ? <span className="hidden text-xs text-slate-600 md:inline">Press an empty place to pick a time</span> : null}</PanelHead>
          {lanes.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">No day-care chair is set up here yet. An admin adds them in Settings.</p>
            : <DayLanes day={d.day} now={today ? now : null} lanes={lanes} open={null} onOpen={() => undefined} network={false} last={19} none="No session is booked on this day." ghost={ghost} onPress={pe ? (id, at) => setHand({ chair: id, at }) : undefined} />}</Panel>

        {!pe ? <div className="max-xl:order-1"><FindFirst to={`/daycare/new?date=${d.day}`} add={add} /></div> : (
          <form action={action} className="min-w-0 rounded-lg border border-line bg-white max-xl:order-1" onSubmit={(e) => { if (off) e.preventDefault(); }}>
            {mv ? <><input type="hidden" hidden name="session" value={mv.id} /><input type="hidden" hidden name="rest" value={rest ? 'yes' : ''} /></> : <><input type="hidden" hidden name="person_id" value={pe.id} /><input type="hidden" hidden name="again" value={ag?.id ?? ''} /></>}
            <input type="hidden" hidden name="day" value={d.day} /><input type="hidden" hidden name="chair_id" value={slot?.chair ?? ''} /><input type="hidden" hidden name="start" value={slot ? hhmm(slot.at) : ''} /><input type="hidden" hidden name="minutes" value={minutes} />
            <div className="flex items-start gap-3 border-b border-line p-3"><Face name={pe.name} size="lg" />
              <div className="min-w-0 flex-1"><p className="text-name font-semibold leading-tight" data-keep-words>{pe.name}</p><p className="text-xs text-slate-600" data-keep-words>{[sexAge(pe.age, pe.sex), pe.h1, pe.city].filter(Boolean).join(', ')}</p>
                <p className="mt-1 flex flex-wrap gap-1.5 empty:hidden">{pe.here ? <HereChip h={pe.here} /> : null}{pe.practice ? <Chip><span>Practice</span></Chip> : null}</p></div>
              {one ? null : <Link href={`/daycare/new?date=${d.day}`} className={cx(btn('quiet'), '-mr-1 text-xs')}>Other patient</Link>}</div>

            {one ? (
              <div className="space-y-2 border-b border-line p-3 text-grid"><div><p className="font-semibold" data-keep-words>{[one.what, turn(one.n, one.of)].filter(Boolean).join(', ')}</p>
                {ag ? <p className="text-slate-600"><span>{ag.missed ? 'Missed' : 'Cancelled'}</span> <span data-keep-words>{dayWord(ag.was)}</span>{ag.next ? <>. <span>The next session is on</span> <span data-keep-words>{dayMonth(ag.next)}</span></> : null}</p> : null}
                {mv ? <p className="text-slate-600"><span>Booked for</span> <span data-keep-words>{dayWord(mv.at)}, {clock(mv.at)}</span>, <span>{lasts(minutes)}</span></p> : null}</div>
                {mv && mv.rest.length > 0 ? <><Pick name="how" label="What is moved?" options={[['one', 'Only this session'], ['all', `This and the ${mv.rest.length} after it`]]} value={rest ? 'all' : 'one'} onPick={(v) => { setRest(v === 'all'); setHand(null); }} />
                  {rest && by !== 0 ? <p className="flex flex-wrap gap-1 text-xs">{moved.map((x, i) => <span key={x} className={cx('rounded border px-1.5 py-0.5 tabular-nums', later.includes(x) ? 'border-red-300 bg-red-50 text-red-800' : 'border-line')} data-keep-words>{mv.n + i + 1}. {dayMonth(x)}</span>)}</p> : null}</> : null}
                {mv ? null : <input type="hidden" hidden name="purpose" value={one.what} />}</div>) : (
              <div className="border-b border-line p-3"><Field label="What is given?"><input name="purpose" value={what} onChange={(e) => { setWhat(e.target.value); const u = d.usual.find((x) => x.what.toLowerCase() === e.target.value.trim().toLowerCase()); if (u) give(u); }} required minLength={3} maxLength={120} autoComplete="off" className={field} /></Field>
                {near.length > 0 ? <div className="mt-1.5 flex flex-wrap gap-1.5">{near.map((u) => <button key={u.what} type="button" aria-pressed={usual?.what === u.what} onClick={() => give(u)} className={cx('h-9 rounded-full border px-3 text-xs xl:h-7 xl:px-2.5', usual?.what === u.what ? 'border-brand bg-teal-50 font-medium text-teal-900' : 'border-line bg-white hover:border-brand')} data-keep-words>{u.what}</button>)}</div> : null}
                {usual ? <p className="mt-2 text-xs text-slate-600"><span>It usually takes</span> <b className="font-semibold text-slate-900">{lasts(usual.minutes)}</b> <span>on a chair for</span> <span className="lowercase">{CHAIR_KIND[usual.kind] ?? 'Other'}</span>{usual.sessions > 1 ? <>, <span data-keep-words>{usual.sessions}</span> <span>sessions</span></> : null} (<span data-keep-words>{usual.n}</span> <span>in the last year</span>)</p> : null}</div>)}

            {ready ? (
              <div className="border-b border-ai-200 bg-ai-50 p-3"><p className="flex items-center gap-1.5 text-grid font-semibold text-ai-800"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden />{!known ? <span>Checking the other days of the course</span> : whole ? <span>{others.length > 0 ? 'Free on every day of the course' : 'First free chairs'}</span> : <span>{others.length > 0 ? 'No chair is free on every day of the course' : 'No chair is free long enough on this day'}</span>}</p>
                {known && offers.length > 0 ? <div className="mt-1.5 grid grid-cols-2 gap-1.5">{offers.map((f) => { const on = slot?.chair === f.chair && Math.abs(slot.at - f.at) < 0.01; return <button key={f.chair} type="button" aria-pressed={on} onClick={() => setHand({ chair: f.chair, at: f.at })} className={cx('min-h-11 rounded-md border bg-white px-2.5 py-1 text-left', on ? 'border-ai-700 ring-1 ring-ai-700' : 'border-ai-200 hover:border-ai-600')}><span className="block text-grid font-semibold tabular-nums" data-keep-words>{say(f.at)}</span><span className="block truncate text-xs text-slate-600" data-keep-words>{f.name}</span>{f.clash.length > 0 ? <span className="block text-xs text-red-700"><span>taken on</span> <span data-keep-words>{f.clash.slice(0, 2).map((x) => dayMonth(x)).join(', ')}{f.clash.length > 2 ? ` +${f.clash.length - 2}` : ''}</span></span> : null}</button>; })}</div> : null}
                {known && !whole ? <button type="button" onClick={nextDay} className={cx(btn('ai', 'md'), 'mt-1.5')}>{others.length > 0 ? 'Begin a day later' : 'Look at the next day'}</button> : null}</div>) : null}

            <div className="space-y-3 border-b border-line p-3">
              <div className="grid grid-cols-2 gap-2 [&>*:first-child]:col-span-2">
                <Field label="Chair"><select value={slot?.chair ?? ''} onChange={(e) => setHand({ chair: e.target.value, at: slot?.at ?? Math.max(8, today ? Math.ceil(nowH * 4) / 4 : 8) })} className={field} data-keep-words><option value="" disabled data-words>Pick one</option>{chairs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
                <Field label="Start"><select value={slot ? hhmm(slot.at) : ''} disabled={!slot} onChange={(e) => slot && setHand({ ...slot, at: num(e.target.value) })} className={field} data-keep-words><option value="" disabled data-words>Pick a time</option>{Array.from(new Set([...Array.from({ length: 56 }, (_, i) => 7 + i / 4), ...(slot ? [slot.at] : [])])).sort((a, b) => a - b).map((h) => <option key={h} value={hhmm(h)} disabled={today && h < nowH - 1}>{say(h)}</option>)}</select></Field>
                {mv ? <div className="self-end pb-2 text-grid text-slate-600"><span>until</span> <span className="font-medium text-slate-900" data-keep-words>{slot ? say(slot.at + hours) : ''}</span></div> : <Field label="Takes"><select value={minutes} onChange={(e) => { setMinutes(Number(e.target.value)); if (hand && !clash) setHand(null); }} className={field}>{Array.from(new Set([...LENGTHS, minutes])).sort((a, b) => a - b).map((m) => <option key={m} value={m}>{lasts(m)}</option>)}</select></Field>}</div>
              {early ? <Bad><span>The session before this one is on</span> <span data-keep-words>{dayMonth(mv!.before as string)}</span>. <span>Pick a later day.</span></Bad> : over ? <Bad><span>The next session is on</span> <span data-keep-words>{dayMonth(mv!.rest[0])}</span>. <span>Move the ones after it too.</span></Bad>
                : clash ? <Bad><span data-keep-words>{chair?.name}</span> <span>is taken</span>: <span data-keep-words>{say(clash.from)} - {say(clash.to)}</span></Bad> : later.length > 0 ? <Bad><span data-keep-words>{chair?.name}</span> <span>is taken at that time on</span> <span data-keep-words>{later.map((x) => dayMonth(x)).join(', ')}</span></Bad> : past ? <Bad><span>That time has passed.</span></Bad>
                : twice ? <p className="rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950"><span>This patient already has a session on this day</span>: <span data-keep-words>{clock(twice.at)}, {twice.what}</span></p> : null}
              {mv ? null : <Field label="Doctor"><select name="consultant_id" value={doctor} onChange={(e) => setDoctor(e.target.value)} className={field} data-keep-words><option value="" data-words>No doctor named</option>{d.doctors.map((x) => <option key={x.id} value={x.id}>{plain(x.name)}{x.speciality ? `, ${x.speciality}` : ''}</option>)}</select></Field>}
              {one ? mv ? null : <><input type="hidden" hidden name="cycles" value="1" /><input type="hidden" hidden name="every_days" value="0" /></> : (
                <><div className="grid grid-cols-2 gap-2"><Field label="How many sessions?"><input name="cycles" type="number" inputMode="numeric" min={1} max={24} required value={sessions} onChange={(e) => { setSessions(e.target.value); setHand(null); }} className={field} /></Field>
                  <Field label="Days between them"><input name="every_days" type="number" inputMode="numeric" min={n > 1 ? 1 : 0} max={90} value={n > 1 ? every : '0'} disabled={n < 2} onChange={(e) => { setEvery(e.target.value); setHand(null); }} className={cx(field, 'disabled:bg-slate-50 disabled:text-slate-500')} /></Field></div>
                {course.length > 0 ? <div className="text-xs"><p className="text-slate-600">The course, to tell the patient:</p><p className="mt-1 flex flex-wrap gap-1">{course.map((c, i) => <span key={c.day} className={cx('rounded border px-1.5 py-0.5 tabular-nums', later.includes(c.day) || (i === 0 && clash) ? 'border-red-300 bg-red-50 text-red-800' : c.sunday ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-line')}><span data-keep-words>{i + 1}. {dayMonth(c.day)}</span>{c.sunday ? <> <span>Sunday</span></> : null}</span>)}</p></div> : null}</>)}
            </div>
            <div className="p-3">{state.error ? <p role="alert" className="mb-2 rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">{state.error}</p> : null}
              <Send off={off}>{!known ? <span>Checking the other days</span> : still ? <span>Pick another day or time</span> : <><span>{mv ? 'Move to' : 'Book'}</span>{slot && chair ? <span data-keep-words>{chair.name},</span> : null}{slot ? <><span>{dayName(d.day)}</span><span data-keep-words>{say(slot.at)}</span></> : null}</>}</Send></div>
          </form>)}
      </div>
    </div>
  );
}

const Bad = ({ children }: { children: React.ReactNode }) => <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">{children}</p>;
export function Send({ off, children }: { off: boolean; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={off || pending} className={cx(btn('main', 'md'), 'h-auto min-h-11 w-full flex-wrap gap-x-1 py-2 disabled:opacity-50')}>{pending ? 'Saving' : children}</button>;
}
