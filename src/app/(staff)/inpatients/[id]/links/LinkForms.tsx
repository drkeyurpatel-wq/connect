'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { OneOf, Problem, Save } from '@/components/line/pick';
import { ShowOnce } from '@/components/line/ShowOnce';
import { makePatientLink, type LinkState } from '../../actions';

/** Makes a link and shows it once with its QR code. It cannot be shown again, only replaced. */
export function LinkForm({ admissionId, purpose, label, withMoment }: { admissionId: string; purpose: 'bedside' | 'survey'; label: string; withMoment?: boolean }) {
  const [state, action] = useFormState<LinkState, FormData>(makePatientLink, {}); const [moment, setMoment] = useState('discharge');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="admission_id" value={admissionId} /><input type="hidden" hidden name="purpose" value={purpose} />
      {withMoment ? <OneOf name="moment" label="When does the patient answer?" options={[{ value: 'discharge', label: 'Going home' }, { value: 'day30', label: '30 days later' }]} value={moment} onPick={setMoment} /> : null}
      <Problem error={state.error} />
      {state.url && state.qr ? <ShowOnce url={state.url} qr={state.qr}>Print it or send it now. It is shown only once.</ShowOnce> : null}
      <Save kind={state.url ? 'plain' : 'main'}>{state.url ? 'Make another' : label}</Save>
      {state.url ? <p className="text-base text-slate-600">The one above then stops working.</p> : null}
    </form>
  );
}
