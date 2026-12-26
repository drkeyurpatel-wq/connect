'use client';

import { useFormState } from 'react-dom';
import { Save } from '@/components/line/pick';
import { checkIn, finishVisit, visitStep, type OpdState } from './actions';

/** The patient with an appointment has come: gives the token. */
export function CheckInButton({ appointmentId }: { appointmentId: string }) {
  const [state, action] = useFormState<OpdState, FormData>(checkIn, {});
  return (
    <form action={action}><input type="hidden" hidden name="appointment_id" value={appointmentId} /><Save>Check in</Save>
      {state.error ? <p role="alert" className="mt-1 max-w-[14rem] text-grid font-medium text-red-800">{state.error}</p> : null}</form>
  );
}

/** One tap for the next step of an OPD visit. */
export function VisitButton({ visit, step, children, kind = 'main', then, wide }: { visit: string; step: 'vitals_done' | 'called_in' | 'cancelled' | 'undo'; children: React.ReactNode; kind?: 'main' | 'plain'; then?: 'open' | 'list'; wide?: boolean }) {
  const [state, action] = useFormState<OpdState, FormData>(visitStep, {});
  return (
    <form action={action}>
      <input type="hidden" hidden name="visit_id" value={visit} /><input type="hidden" hidden name="step" value={step} />{then ? <input type="hidden" hidden name="then" value={then} /> : null}
      <Save kind={kind} wide={wide}>{children}</Save>
      {state.error ? <p role="alert" className="mt-1 max-w-[18rem] text-grid font-medium text-red-800">{state.error}</p> : null}
    </form>
  );
}

/** Every test and visit has a plan: the patient can go. */
export function FinishButton({ visit, wide }: { visit: string; wide?: boolean }) {
  const [state, action] = useFormState<OpdState, FormData>(finishVisit, {});
  return (
    <form action={action}><input type="hidden" hidden name="visit_id" value={visit} /><Save wide={wide}>Patient can go</Save>
      {state.error ? <p role="alert" className="mt-1 max-w-[18rem] text-grid font-medium text-red-800">{state.error}</p> : null}</form>
  );
}
