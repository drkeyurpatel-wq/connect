'use client';

import { useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';
import type { Doctor, Reason } from '@/lib/answers';
import { clock, dayMonth, daysFrom } from '@/lib/due';
import { buttonClass } from './Slip';

type FreeDay = { day: string; free: string[] };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY = 86_400_000; const IST = 330 * 60_000;
export const fieldClass = 'min-h-11 w-full rounded-md border border-slate-300 bg-white px-2.5 text-base xl:min-h-9 xl:text-grid';
const chip = (on: boolean) => `inline-flex min-h-11 items-center justify-center rounded-md border px-3 text-head xl:min-h-8 xl:text-grid ${on ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white text-slate-900 hover:border-teal-700'}`;

const weekday = (day: string) => DAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
const today = () => new Date(Date.now() + IST).toISOString().slice(0, 10);
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** "Today", "Tomorrow", "Sat 27 Dec". */
export function dayName(day: string): string {
  const n = daysFrom(day);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${weekday(day)} ${n > 0 && n < 200 ? dayMonth(day).replace(/ \d{4}$/, '') : dayMonth(day)}`;
}

/** Saves a form: says that it is saving, and cannot be pressed twice. */
export function Save({ children, kind = 'main', name, value, wide }: { children: React.ReactNode; kind?: 'main' | 'plain'; name?: string; value?: string; wide?: boolean }) {
  const { pending, data } = useFormStatus();
  return <button type="submit" name={name} value={value} disabled={pending} className={`${buttonClass(kind)} ${wide ? 'w-full sm:w-auto' : ''}`}>{pending && (!name || data?.get(name) === (value ?? '')) ? 'Saving' : children}</button>;
}

export const bigClass = 'min-h-12 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-left text-head font-semibold hover:border-teal-700 hover:bg-teal-50 disabled:opacity-60 xl:min-h-9 xl:text-grid';
/** A large answer that saves at once. The one that was pressed says that it is saving. */
export function BigSave({ name, value, children }: { name: string; value: string; children: React.ReactNode }) {
  const { pending, data } = useFormStatus();
  return <button type="submit" name={name} value={value} disabled={pending} className={bigClass}>{pending && data?.get(name) === value ? 'Saving' : children}</button>;
}
/** The answer that was picked, with a way back to the others. */
export function Picked({ label, onChange }: { label: string; onChange: () => void }) {
  return <div className="flex min-h-12 items-center justify-between gap-3 rounded-md border-2 border-teal-700 bg-teal-50 pl-3 pr-1 xl:min-h-10"><span className="text-head font-semibold text-teal-900">{label}</span><button type="button" onClick={onChange} className="min-h-11 rounded-md px-3 text-grid font-medium text-teal-800 underline underline-offset-4 xl:min-h-8">Change</button></div>;
}
export const Problem = ({ error }: { error?: string }) => (error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-grid text-red-900">{error}</p> : null);

/** One of a few, as large buttons. */
export function OneOf({ name, label, options, value, onPick }: { name?: string; label: string; options: { value: string; label: string }[]; value: string; onPick: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-head font-semibold xl:text-grid">{label}</legend>
      {name ? <input type="hidden" hidden name={name} value={value} /> : null}
      <div className="flex flex-wrap gap-2">{options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onPick(o.value)} className={chip(value === o.value)}>{o.label}</button>)}</div>
    </fieldset>
  );
}

/** A mark from 0 to 10, or yes or no, as one tap. */
export function Score({ name, label, hint, yesNo }: { name: string; label: string; hint?: string; yesNo?: boolean }) {
  const [v, set] = useState('');
  const options = yesNo ? [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] : Array.from({ length: 11 }, (_, n) => ({ value: String(n), label: String(n) }));
  return (
    <fieldset>
      <legend className="mb-1.5 text-head font-semibold xl:text-grid">{label}{hint ? <span className="block font-normal text-slate-600">{hint}</span> : null}</legend>
      <div className={yesNo ? 'flex gap-2' : 'grid grid-cols-6 gap-2 sm:grid-cols-11'}>{options.map((o) => (
        <label key={o.value} className={`relative cursor-pointer ${chip(v === o.value)} ${yesNo ? 'min-w-24' : '!px-0'} has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-700`}>
          <input type="radio" name={name} value={o.value} required checked={v === o.value} onChange={() => set(o.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />{o.label}</label>))}</div>
    </fieldset>
  );
}

/** A day: the next six as buttons, any other from the calendar. */
export function DayPick({ name = 'on', label, from = 'today', value = '', quick, onPick }: { name?: string; label: string; from?: 'today' | 'tomorrow'; value?: string; quick?: { label: string; days: number }[]; onPick?: (day: string) => void }) {
  const first = plus(today(), from === 'tomorrow' ? 1 : 0);
  const near = quick ? quick.map((q) => ({ day: plus(today(), q.days), label: q.label })) : Array.from({ length: 6 }, (_, i) => plus(first, i)).map((d) => ({ day: d, label: dayName(d) }));
  const [day, set] = useState(value);
  const setDay = (d: string) => { set(d); onPick?.(d); };
  const [other, setOther] = useState(Boolean(value) && !near.some((n) => n.day === value));
  return (
    <fieldset>
      <legend className="mb-1.5 text-head font-semibold xl:text-grid">{label}</legend>
      <input type="hidden" hidden name={name} value={day} />
      <div className="flex flex-wrap gap-2">
        {near.map((n) => <button key={n.label} type="button" aria-pressed={!other && day === n.day} onClick={() => { setDay(n.day); setOther(false); }} className={chip(!other && day === n.day)}>{n.label}</button>)}
        <button type="button" aria-pressed={other} onClick={() => { setOther(true); setDay(''); }} className={chip(other)}>Another day</button>
      </div>
      {other ? <input type="date" aria-label={label} min={first} value={day} onChange={(e) => setDay(e.target.value)} className={`${fieldClass} mt-2 sm:w-56`} /> : quick && day ? <p className="mt-1.5 text-grid text-slate-600" data-keep-words>{dayName(day)}</p> : null}
    </fieldset>
  );
}

/** When to call again. */
export function WhenPick({ name = 'at' }: { name?: string }) {
  const [now] = useState(() => Date.now());
  const t = today(); const hour = new Date(now + IST).getUTCHours();
  const at = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`).toISOString();
  const options = [
    ...(hour < 19 ? [{ label: 'In 1 hour', iso: new Date(now + 3_600_000).toISOString() }] : []), ...(hour < 16 ? [{ label: 'In 3 hours', iso: new Date(now + 3 * 3_600_000).toISOString() }] : []),
    ...(hour < 17 ? [{ label: 'Today, 6 pm', iso: at(t, '18:00') }] : []), { label: 'Tomorrow, 10:30 am', iso: at(plus(t, 1), '10:30') }, { label: 'Tomorrow, 5 pm', iso: at(plus(t, 1), '17:00') },
  ];
  const [value, setValue] = useState(''); const [other, setOther] = useState(false);
  return (
    <fieldset>
      <legend className="mb-1.5 text-head font-semibold xl:text-grid">When should we call again?</legend>
      <input type="hidden" hidden name={name} value={value} />
      <div className="flex flex-wrap gap-2">
        {options.map((o) => <button key={o.label} type="button" aria-pressed={!other && value === o.iso} onClick={() => { setValue(o.iso); setOther(false); }} className={chip(!other && value === o.iso)}>{o.label}</button>)}
        <button type="button" aria-pressed={other} onClick={() => { setOther(true); setValue(''); }} className={chip(other)}>Another time</button>
      </div>
      {other ? <input type="datetime-local" aria-label="When should we call again?" min={`${t}T00:00`} onChange={(e) => setValue(e.target.value ? new Date(`${e.target.value}:00+05:30`).toISOString() : '')} className={`${fieldClass} mt-2 sm:w-72`} /> : null}
    </fieldset>
  );
}

/** Why not: the hospital's own list of reasons. Some need a date to call again, one needs the other hospital's name. */
export function ReasonPick({ reasons, label = 'Why?' }: { reasons: Reason[]; label?: string }) {
  const [code, setCode] = useState('');
  const picked = reasons.find((r) => r.code === code);
  return (
    <div className="space-y-4">
      <OneOf name="reason" label={label} options={reasons.map((r) => ({ value: r.code, label: r.name }))} value={code} onPick={setCode} />
      {picked?.needs_date ? <DayPick label="When should we call again?" from="tomorrow" quick={[{ label: 'In 2 weeks', days: 14 }, { label: 'In 1 month', days: 30 }, { label: 'In 3 months', days: 90 }]} /> : null}
      {code === 'CASE_OTHER_HOSPITAL' ? <label className="block"><span className="mb-1 block text-head font-semibold xl:text-grid">Which hospital?</span><input name="lost_to" maxLength={120} autoComplete="off" className={fieldClass} /></label> : null}
    </div>
  );
}

export function Note({ label, big }: { label?: string; big?: boolean }) {
  return (
    <label className="block"><span className="mb-1 block text-head font-semibold xl:text-grid">{label ?? <>Note <span className="font-normal text-slate-600">(only if needed)</span></>}</span>
      <textarea name="note" rows={big ? 3 : 2} maxLength={500} className={`${fieldClass} py-2.5`} /></label>
  );
}

/**
 * A doctor, a day and a time, on one screen. Days without a free time say so. Times stand in rows by the hour, so "11 o'clock" is found
 * at a glance. The picked time is said in full, to read out to the patient.
 */
export function SlotPicker({ centre, doctors, doctor, speciality, from = null }: { centre: string; doctors: Doctor[]; doctor?: string | null; speciality?: string | null; from?: string | null }) {
  const known = doctor && doctors.some((d) => d.id === doctor) ? doctor : null;
  const same = speciality ? doctors.filter((d) => d.speciality === speciality || d.speciality_id === speciality) : [];
  const [doc, setDoc] = useState(known ?? (same.length === 1 ? same[0].id : doctors.length === 1 ? doctors[0].id : ''));
  const [start, setStart] = useState<string | null>(from && daysFrom(from) > 0 ? from : null);
  const [days, setDays] = useState<FreeDay[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [day, setDay] = useState(''); const [slot, setSlot] = useState('');

  useEffect(() => {
    setDays(null); setSlot(''); setFailed(false);
    if (!doc) return;
    const stop = new AbortController();
    fetch(`/api/slots?${new URLSearchParams({ doctor: doc, centre, ...(start ? { from: start } : {}) })}`, { signal: stop.signal })
      .then(async (r) => { if (!r.ok) throw new Error('slots'); const { days: d } = (await r.json()) as { days: FreeDay[] }; setDays(d); setDay((d.find((x) => x.free.length > 0) ?? d[0])?.day ?? ''); })
      .catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, [doc, centre, start]);

  const free = days?.find((d) => d.day === day)?.free ?? [];
  const hours = new Map<number, string[]>();
  for (const iso of free) { const h = new Date(Date.parse(iso) + IST).getUTCHours(); hours.set(h, [...(hours.get(h) ?? []), iso]); }
  const others = doctors.filter((d) => !same.includes(d));
  const option = (d: Doctor) => <option key={d.id} value={d.id}>{d.name}{d.speciality ? `, ${d.speciality}` : ''}</option>;
  const name = doctors.find((d) => d.id === doc)?.name;

  return (
    <div className="space-y-4">
      <input type="hidden" hidden name="needs_slot" value="yes" /><input type="hidden" hidden name="slot" value={slot} /><input type="hidden" hidden name="consultant_id" value={doc} />
      <label className="block"><span className="mb-1 block text-head font-semibold xl:text-grid">Doctor</span>
        <select value={doc} onChange={(e) => setDoc(e.target.value)} className={fieldClass} data-keep-words>
          <option value="">Pick the doctor</option>
          {same.length > 0 && others.length > 0 ? <><optgroup label="This speciality">{same.map(option)}</optgroup><optgroup label="Other doctors">{others.map(option)}</optgroup></> : doctors.map(option)}
        </select></label>
      {!doc ? null : failed ? <p role="alert" className="text-grid text-red-900">The free times could not be loaded. Pick the doctor again.</p> : !days ? <p className="text-grid text-slate-600">Looking for free times</p> : (
        <>
          <fieldset>
            <legend className="mb-1.5 text-head font-semibold xl:text-grid">Day</legend>
            <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] sm:gap-1.5 sm:px-0">
              {start ? <button type="button" onClick={() => setStart(daysFrom(plus(start, -8)) > 0 ? plus(start, -8) : null)} className={`${chip(false)} shrink-0`}>Earlier</button> : null}
              {days.map((d) => (
                <button key={d.day} type="button" aria-pressed={d.day === day} disabled={d.free.length === 0} onClick={() => { setDay(d.day); setSlot(''); }}
                  className={`${chip(d.day === day)} min-w-[5.5rem] shrink-0 flex-col !px-1 py-1.5 leading-tight disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 sm:min-w-0`}>
                  <span>{dayName(d.day)}</span><span className="text-xs font-normal">{d.free.length === 0 ? 'No time' : <>{d.free.length} free</>}</span>
                </button>
              ))}
              <button type="button" onClick={() => setStart(plus(days[days.length - 1]?.day ?? today(), 1))} className={`${chip(false)} shrink-0`}>Later</button>
            </div>
          </fieldset>
          {from && start === from && days[0]?.day === from && days[0].free.length === 0 && days.some((d) => d.free.length > 0) ? <p className="rounded-md bg-amber-50 px-3 py-2 text-grid text-amber-950"><span>No free time on the day the patient asked for</span>: <span data-keep-words>{dayName(from)}</span>. <span>The next free day is open.</span></p> : null}
          {free.length === 0 ? <p className="text-grid text-slate-600">{days.some((d) => d.free.length > 0) ? 'Pick a day.' : 'This doctor has no free time in these days. Look later, or pick another doctor.'}</p> : (
            <fieldset>
              <legend className="mb-1.5 text-head font-semibold xl:text-grid">Time</legend>
              <div className="divide-y divide-slate-100">
                {Array.from(hours.entries()).map(([h, list]) => (
                  <div key={h} className="flex items-start gap-3 py-1.5">
                    <span className="w-14 shrink-0 whitespace-nowrap pt-3 text-grid text-slate-600 xl:pt-1.5">{h % 12 || 12} {h < 12 ? 'am' : 'pm'}</span>
                    <div className="grid flex-1 grid-cols-4 gap-1.5 sm:flex sm:flex-wrap">{list.map((iso) => <button key={iso} type="button" aria-pressed={slot === iso} aria-label={clock(iso)} onClick={() => setSlot(iso)} className={`${chip(slot === iso)} !px-0 sm:min-w-[4.25rem]`}>{clock(iso).split(' ')[0]}</button>)}</div>
                  </div>
                ))}
              </div>
            </fieldset>
          )}
          {slot ? <div className="rounded-md bg-teal-50 px-3 py-2 text-teal-900"><p className="text-head font-semibold" data-keep-words>{dayName(day)}, {clock(slot)}, {name}</p><p className="text-xs">{daysFrom(day) <= 1 ? 'This counts as confirmed: the patient has just agreed.' : 'The call to confirm comes up the day before.'}</p></div> : null}
        </>
      )}
    </div>
  );
}
