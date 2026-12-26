'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Act, Field, field, Go } from '@/components/hq/step-parts';
import { btn, cx } from '@/components/hq/ui';
import { dayMonth } from '@/lib/due';
import { HOME_SERVICES, visitDays } from '@/lib/homecare';
import { addHomeCare, stepVisit } from './actions';

/** Which care, where, and how often. The days of the visits are shown before anything is saved. */
export function AddHomeCareForm({ personId, stayId, today, address, mobile }: { personId: string; stayId: string; today: string; address: string; mobile: string }) {
  const [care, setCare] = useState<string[]>([]); const [start, setStart] = useState(today); const [visits, setVisits] = useState('5'); const [every, setEvery] = useState('1');
  const n = Math.max(0, Math.min(60, Math.floor(Number(visits) || 0))); const e = Math.max(1, Math.min(14, Math.floor(Number(every) || 1))); const days = /^\d{4}-\d{2}-\d{2}$/.test(start) ? visitDays(start, n, e) : [];
  return (
    <Act action={addHomeCare} fields={{ person_id: personId, admission_id: stayId }} className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="space-y-4 rounded-lg border border-line bg-white p-3">
        <fieldset><legend className="mb-1.5 text-grid font-semibold">Which care?</legend>{care.map((k) => <input key={k} type="hidden" hidden name="services" value={k} />)}
          <div className="flex flex-wrap gap-1.5">{HOME_SERVICES.map(([k, l]) => <button key={k} type="button" aria-pressed={care.includes(k)} onClick={() => setCare((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]))} className={cx(btn('plain', 'md'), 'max-lg:h-11 lg:h-9', care.includes(k) && '!border-brand !bg-brand !text-white')}>{l}</button>)}</div></fieldset>
        <Field label="Address where the care is given"><textarea name="address" required minLength={5} maxLength={300} rows={2} defaultValue={address} className={cx(field, 'h-auto py-2 xl:h-auto')} /></Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[14rem_minmax(0,1fr)]"><Field label="Mobile to call before a visit"><input name="contact_mobile" inputMode="numeric" maxLength={14} defaultValue={mobile} className={cx(field, 'tabular-nums')} /></Field>
          <Field label="Note for whoever goes there"><input name="note" maxLength={500} placeholder="For example: second floor, no lift" className={field} /></Field></div>
      </div>
      <div className="space-y-3 rounded-lg border border-line bg-white p-3">
        <Field label="First visit"><input name="start_on" type="date" required min={today} value={start} onChange={(x) => setStart(x.target.value)} className={field} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="How many visits"><input name="visits_planned" type="number" required min={1} max={60} value={visits} onChange={(x) => setVisits(x.target.value)} className={cx(field, 'tabular-nums')} /></Field>
          <Field label="Every how many days"><input name="every_days" type="number" required min={1} max={14} value={every} onChange={(x) => setEvery(x.target.value)} className={cx(field, 'tabular-nums')} /></Field></div>
        {days.length > 0 ? <p className="text-xs text-slate-600"><span>Visits on</span> <span data-keep-words>{days.slice(0, 4).map((d) => dayMonth(d)).join(', ')}{days.length > 4 ? ` … ${dayMonth(days[days.length - 1])}` : ''}</span></p> : null}
        <Go>Send to the home-care team</Go>
      </div>
    </Act>
  );
}

/** One visit at the patient's home, in the list of today: done, or missed with the reason and the day it is made up for. */
export function VisitButtons({ id }: { id: string }) {
  const router = useRouter(); const [missed, setMissed] = useState(false); const again = () => { setMissed(false); router.refresh(); window.dispatchEvent(new Event('h1:changed')); }; const low = 'h-11 w-auto min-w-0 md:h-8';
  return missed ? (
    <Act action={stepVisit} fields={{ id, step: 'missed' }} onDone={again} className="flex flex-wrap items-center gap-1.5">
      <input name="note" required maxLength={300} aria-label="Why was it missed?" placeholder="Why was it missed?" className={cx(field, low, 'flex-1 basis-40 xl:h-8')} />
      <label className="flex items-center gap-1.5 text-xs text-slate-600"><span>New day</span><input name="on" type="date" min={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })} className={cx(field, low, 'xl:h-8')} /></label>
      <Go wide={false} small>Save</Go><button type="button" onClick={() => setMissed(false)} className={btn()}>Back</button>
    </Act>
  ) : (
    <Act action={stepVisit} fields={{ id, step: 'done' }} onDone={again} className="flex flex-wrap items-center gap-1.5">
      <input name="note" maxLength={300} aria-label="What was found" placeholder="What was found" className={cx(field, low, 'flex-1 basis-40 xl:h-8')} />
      <Go wide={false} small>Visit done</Go><button type="button" onClick={() => setMissed(true)} className={btn()}>Missed</button>
    </Act>
  );
}
