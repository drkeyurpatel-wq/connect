'use client';

import { useFormState } from 'react-dom';
import { Sure } from '@/components/hq/step-parts';
import { Save } from '@/components/line/pick';
import { buttonClass } from '@/components/line/Slip';
import { checkIn, finishVisit, visitStep, type OpdState, type VisitStepName } from './actions';

/** The patient with an appointment has come: gives the token. */
export function CheckInButton({ appointmentId }: { appointmentId: string }) {
  const [state, action] = useFormState<OpdState, FormData>(checkIn, {});
  return (
    <form action={action}><input type="hidden" hidden name="appointment_id" value={appointmentId} /><Save>Check in</Save>
      {state.error ? <p role="alert" className="mt-1 max-w-[14rem] text-grid font-medium text-red-800">{state.error}</p> : null}</form>
  );
}

/** One tap for the next step of an OPD visit. */
export function VisitButton({ visit, step, children, kind = 'main', then, wide }: { visit: string; step: VisitStepName; children: React.ReactNode; kind?: 'main' | 'plain'; then?: 'open' | 'list'; wide?: boolean }) {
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

/** The patient gave up waiting and has gone, or waited in the video call for nothing. The call centre calls with a new time. */
export const LeftUnseen = ({ visit, video }: { visit: string; video?: boolean }) => <Sure action={visitStep} fields={{ visit_id: visit, step: 'left_unseen' }} ask="The visit is closed, and the call centre calls the patient today with a new time." yes={video ? 'Yes, they did not speak' : 'Yes, the patient has left'} className={buttonClass('plain')}>{video ? 'The doctor was not in the call' : 'Left without seeing the doctor'}</Sure>;
