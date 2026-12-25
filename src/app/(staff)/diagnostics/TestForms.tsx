'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { DayPick, Problem, ReasonPick, Save } from '@/components/line/pick';
import { buttonClass } from '@/components/line/Slip';
import type { Reason } from '@/lib/answers';
import { orderStep, planOrder, type OrderState } from './actions';

/** One tap for the next step of a test. */
export function StepButton({ order, step, children, kind = 'main', critical }: { order: string; step: 'taken' | 'reported' | 'undo' | 'cancelled'; children: React.ReactNode; kind?: 'main' | 'plain'; critical?: boolean }) {
  const [state, action] = useFormState<OrderState, FormData>(orderStep, {});
  return (
    <form action={action}><input type="hidden" hidden name="order_id" value={order} /><input type="hidden" hidden name="step" value={step} />{critical ? <input type="hidden" hidden name="critical" value="yes" /> : null}
      <Save kind={kind}>{children}</Save>{state.error ? <p role="alert" className="mt-1 max-w-[16rem] text-base text-red-800">{state.error}</p> : null}</form>
  );
}

/** The report is ready. A critical result asks once more, because the doctor is called straight away. */
export function ReportButtons({ order, label }: { order: string; label: string }) {
  const [sure, setSure] = useState(false);
  if (sure) {
    return (
      <div className="flex flex-wrap items-center gap-2"><p className="w-full text-base font-semibold sm:w-auto">The doctor must know now?</p>
        <StepButton order={order} step="reported" critical>Yes, critical</StepButton><button type="button" onClick={() => setSure(false)} className={buttonClass('plain')}>No</button></div>
    );
  }
  return <div className="flex flex-wrap gap-2"><StepButton order={order} step="reported">{label}</StepButton><button type="button" onClick={() => setSure(true)} className={buttonClass('plain')}>Critical</button></div>;
}

/** A test that was advised and not done yet: the patient is here for it, or something else happened. */
export function NotDone({ order, outside, reasons }: { order: string; outside: boolean; reasons: Reason[] }) {
  const [open, setOpen] = useState(false); const [plan, setPlan] = useState<'' | 'later' | 'declined'>('');
  const [state, action] = useFormState<OrderState, FormData>(planOrder, {});
  if (!open) {
    return (
      <div className="flex flex-wrap gap-2">
        {outside ? <StepButton order={order} step="reported">Report is here</StepButton> : <form action={action}><input type="hidden" hidden name="order_id" value={order} /><Save name="plan" value="now">Patient is here</Save><Problem error={state.error} /></form>}
        <button type="button" onClick={() => setOpen(true)} className={buttonClass('plain')}>Change</button>
      </div>
    );
  }
  return (
    <form action={action} className="w-full basis-full space-y-4 border-t border-slate-200 pt-3">
      <input type="hidden" hidden name="order_id" value={order} />
      {plan === '' ? (
        <fieldset><legend className="mb-2 text-base font-semibold">What will the patient do?</legend>
          <div className="flex flex-wrap gap-2">
            {outside ? <Save name="plan" value="now" kind="plain">Do it here now</Save> : null}<button type="button" onClick={() => setPlan('later')} className={buttonClass('plain')}>Come another day</button>
            {outside ? null : <Save name="plan" value="outside" kind="plain">Do it somewhere else</Save>}<button type="button" onClick={() => setPlan('declined')} className={buttonClass('plain')}>Does not want it</button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-12 px-3 text-base font-medium text-teal-800 underline underline-offset-4">Back</button>
          </div></fieldset>
      ) : (
        <><input type="hidden" hidden name="plan" value={plan} />{plan === 'later' ? <DayPick label="Which day?" from="tomorrow" /> : <ReasonPick reasons={reasons} />}
          <div className="flex flex-wrap gap-2"><Save>Save</Save><button type="button" onClick={() => setPlan('')} className={buttonClass('plain')}>Back</button></div></>
      )}
      <Problem error={state.error} />
    </form>
  );
}
