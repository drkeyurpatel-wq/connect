'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { DayPick, Problem, ReasonPick, Save, SlotPicker } from '@/components/line/pick';
import type { Doctor, Reason } from '@/lib/answers';
import type { OpdTest, OpdVisitDue } from '@/lib/opd';
import { planTests, planVisit, type OpdState } from '../actions';

const big = 'min-h-14 w-full rounded-lg border border-slate-300 bg-white px-4 text-left text-lg font-semibold hover:border-teal-700 hover:bg-teal-50 disabled:opacity-60';
function Picked({ label, onChange }: { label: string; onChange: () => void }) {
  return <div className="flex min-h-14 items-center justify-between gap-3 rounded-lg border-2 border-teal-700 bg-teal-50 pl-4 pr-1.5"><span className="text-lg font-semibold text-teal-900">{label}</span><button type="button" onClick={onChange} className="min-h-12 rounded-lg px-3 text-base font-medium text-teal-800 underline underline-offset-4">Change</button></div>;
}

/** The advised tests: what will the patient do? One answer for all, or untick some and answer them after. */
export function TestPlan({ visit, tests, reasons }: { visit: string; tests: OpdTest[]; reasons: Reason[] }) {
  const [state, action] = useFormState<OpdState, FormData>(planTests, {});
  const [plan, setPlan] = useState<'' | 'later' | 'declined'>('');
  const [ids, setIds] = useState(tests.map((t) => t.id));
  const chosen = ids.filter((i) => tests.some((t) => t.id === i));
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="visit_id" value={visit} />{chosen.map((i) => <input key={i} type="hidden" name="order_id" value={i} />)}
      <ul>{tests.map((t) => (
        <li key={t.id}><label className="flex min-h-12 items-center gap-3 text-lg">{tests.length > 1 ? <input type="checkbox" checked={chosen.includes(t.id)} onChange={() => setIds((l) => (l.includes(t.id) ? l.filter((x) => x !== t.id) : [...l, t.id]))} className="h-6 w-6 shrink-0 accent-teal-700" /> : null}
          <span><span className="font-semibold" data-keep-words>{t.name}</span>{t.urgency !== 'routine' ? <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-900">Urgent</span> : null}{t.fasting ? <span className="block text-base text-slate-600">Needs an empty stomach</span> : null}</span></label></li>))}</ul>
      {plan === '' ? (
        <fieldset><legend className="mb-2 text-base font-semibold">What will the patient do?</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button type="submit" name="plan" value="now" className={big}>Do it now</button><button type="button" onClick={() => setPlan('later')} className={big}>Come another day</button>
            <button type="submit" name="plan" value="outside" className={big}>Do it somewhere else</button><button type="button" onClick={() => setPlan('declined')} className={big}>Does not want it</button>
          </div></fieldset>
      ) : (
        <><input type="hidden" name="plan" value={plan} /><Picked label={plan === 'later' ? 'Come another day' : 'Does not want it'} onChange={() => setPlan('')} />
          {plan === 'later' ? <DayPick label="Which day?" from="tomorrow" /> : <ReasonPick reasons={reasons} />}<Save wide>Save</Save></>
      )}
      <Problem error={state.error} />
    </form>
  );
}

/** A return visit, or a visit to another doctor. */
export function VisitPlan({ visit, due, centre, doctors, reasons, canCheckIn }: { visit: string; due: OpdVisitDue; centre: string; doctors: Doctor[]; reasons: Reason[]; canCheckIn: boolean }) {
  const [state, action] = useFormState<OpdState, FormData>(planVisit, {});
  const [plan, setPlan] = useState<'' | 'book' | 'declined'>('');
  const referral = due.step === 'REFERRAL';
  const list = due.speciality_id && !due.consultant_id ? doctors.filter((d) => d.speciality_id === due.speciality_id) : doctors;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="visit_id" value={visit} /><input type="hidden" name="followup_id" value={due.id} />
      {plan === '' ? (
        <fieldset><legend className="mb-2 text-base font-semibold">What will the patient do?</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {referral && due.consultant_id && canCheckIn ? <button type="submit" name="plan" value="today" className={big}>See the doctor today</button> : null}
            <button type="button" onClick={() => setPlan('book')} className={big}>Book a time now</button>
            <button type="submit" name="plan" value="later" className={big}>Not sure yet, call them</button><button type="button" onClick={() => setPlan('declined')} className={big}>Does not want it</button>
          </div></fieldset>
      ) : (
        <><input type="hidden" name="plan" value={plan} /><Picked label={plan === 'book' ? 'Book a time now' : 'Does not want it'} onChange={() => setPlan('')} />
          {plan === 'book' ? <SlotPicker centre={centre} doctors={list} doctor={due.consultant_id} speciality={due.speciality_id} from={referral ? null : due.due_on} /> : <ReasonPick reasons={reasons} />}<Save wide>Save</Save></>
      )}
      <Problem error={state.error} />
    </form>
  );
}
