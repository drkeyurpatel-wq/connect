'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { bigClass, BigSave, DayPick, Picked, Problem, ReasonPick, Save, SlotPicker } from '@/components/line/pick';
import type { Doctor, Reason } from '@/lib/answers';
import type { OpdTest, OpdVisitDue } from '@/lib/opd';
import { planTests, planVisit, type OpdState } from '../actions';

/** The advised tests: what will the patient do? One answer for all, or untick some and answer them after. */
export function TestPlan({ visit, tests, reasons }: { visit: string; tests: OpdTest[]; reasons: Reason[] }) {
  const [state, action] = useFormState<OpdState, FormData>(planTests, {});
  const [plan, setPlan] = useState<'' | 'later' | 'declined'>('');
  const [ids, setIds] = useState(tests.map((t) => t.id));
  const chosen = ids.filter((i) => tests.some((t) => t.id === i));
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="visit_id" value={visit} />{chosen.map((i) => <input key={i} type="hidden" name="order_id" value={i} />)}
      <ul>{tests.map((t) => (
        <li key={t.id}><label className="flex min-h-11 items-center gap-2.5 text-head xl:min-h-8 xl:text-grid">{tests.length > 1 ? <input type="checkbox" checked={chosen.includes(t.id)} onChange={() => setIds((l) => (l.includes(t.id) ? l.filter((x) => x !== t.id) : [...l, t.id]))} className="h-5 w-5 shrink-0 accent-teal-700 xl:h-4 xl:w-4" /> : null}
          <span><span className="font-semibold" data-keep-words>{t.name}</span>{t.urgency !== 'routine' ? <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs font-semibold text-amber-950">Urgent</span> : null}{t.fasting ? <span className="block text-xs text-slate-600">Needs an empty stomach</span> : null}</span></label></li>))}</ul>
      {plan === '' ? (
        <fieldset><legend className="mb-1.5 text-head font-semibold xl:text-grid">What will the patient do?</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <BigSave name="plan" value="now">Do it now</BigSave><button type="button" onClick={() => setPlan('later')} className={bigClass}>Come another day</button>
            <BigSave name="plan" value="outside">Do it somewhere else</BigSave><button type="button" onClick={() => setPlan('declined')} className={bigClass}>Does not want it</button>
          </div></fieldset>
      ) : (
        <><input type="hidden" hidden name="plan" value={plan} /><Picked label={plan === 'later' ? 'Come another day' : 'Does not want it'} onChange={() => setPlan('')} />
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
      <input type="hidden" hidden name="visit_id" value={visit} /><input type="hidden" hidden name="followup_id" value={due.id} />
      {plan === '' ? (
        <fieldset><legend className="mb-1.5 text-head font-semibold xl:text-grid">What will the patient do?</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {referral && due.consultant_id && canCheckIn ? <BigSave name="plan" value="today">See the doctor today</BigSave> : null}
            <button type="button" onClick={() => setPlan('book')} className={bigClass}>Book a time now</button>
            <BigSave name="plan" value="later">Not sure yet, call them</BigSave><button type="button" onClick={() => setPlan('declined')} className={bigClass}>Does not want it</button>
          </div></fieldset>
      ) : (
        <><input type="hidden" hidden name="plan" value={plan} /><Picked label={plan === 'book' ? 'Book a time now' : 'Does not want it'} onChange={() => setPlan('')} />
          {plan === 'book' ? <SlotPicker centre={centre} doctors={list} doctor={due.consultant_id} speciality={due.speciality_id} from={referral ? null : due.due_on} /> : <ReasonPick reasons={reasons} />}<Save wide>Save</Save></>
      )}
      <Problem error={state.error} />
    </form>
  );
}
