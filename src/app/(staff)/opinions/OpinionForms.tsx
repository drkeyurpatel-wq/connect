'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { OPINION_ADVICE, OPINION_SOURCE, SHARED_HOW } from '@/lib/opinion';
import { addOpinion, opinionStep, type OpinionState } from './actions';

const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
type Option = { id: string; name: string };
function Go({ label, tone = 'main' }: { label: string; tone?: 'main' | 'danger' }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={`h-12 w-full rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-red-300 bg-white text-red-700'}`}>{pending ? '…' : label}</button>;
}
function Msg({ state }: { state: OpinionState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>;
  return null;
}

export function NewOpinionForm({ personId, centreId, doctors, specialities }: { personId: string; centreId: string; doctors: Option[]; specialities: Option[] }) {
  const [state, action] = useFormState<OpinionState, FormData>(addOpinion, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="person_id" value={personId} /><input type="hidden" hidden name="centre_id" value={centreId} />
      <label className="block text-sm font-medium">The patient&apos;s question<textarea name="question" required minLength={10} maxLength={2000} rows={3} placeholder="For example: another hospital advised a knee replacement. Is surgery needed now?" className={`${field} py-2`} /></label>
      <label className="block text-sm font-medium">What they were told elsewhere (optional)<textarea name="current_advice" maxLength={1000} rows={2} className={`${field} py-2`} /></label>
      <label className="block text-sm font-medium">Speciality
        <select name="speciality_id" defaultValue="" className={`${field} h-12`}><option value="">Not sure</option>{specialities.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </label>
      <label className="block text-sm font-medium">Doctor (optional; leave empty for the coordinator to choose)
        <select name="consultant_id" defaultValue="" className={`${field} h-12`}><option value="">Choose later</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      </label>
      <label className="block text-sm font-medium">How it came in
        <select name="source" defaultValue="desk" className={`${field} h-12`}>{Object.entries(OPINION_SOURCE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      <p className="text-xs text-slate-600">Add the patient&apos;s reports under Documents on their page, so the doctor can read them.</p>
      <Go label="Save the request" /><Msg state={state} />
    </form>
  );
}

export function AssignForm({ id, doctors, label }: { id: string; doctors: Option[]; label: string }) {
  const [state, action] = useFormState<OpinionState, FormData>(opinionStep, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="id" value={id} /><input type="hidden" hidden name="step" value="assign" />
      <select name="consultant" required defaultValue="" className={`${field} h-12`}><option value="" disabled>Choose a doctor…</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <Go label={label} /><Msg state={state} />
    </form>
  );
}

export function WriteOpinionForm({ id }: { id: string }) {
  const [state, action] = useFormState<OpinionState, FormData>(opinionStep, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="id" value={id} /><input type="hidden" hidden name="step" value="opinion" />
      <label className="block text-sm font-medium">The opinion<textarea name="text" required minLength={10} maxLength={4000} rows={5} className={`${field} py-2`} /></label>
      <fieldset className="space-y-1"><legend className="text-sm font-medium">Advice</legend>
        {Object.entries(OPINION_ADVICE).map(([v, l]) => <label key={v} className="flex min-h-11 items-center gap-3 text-base"><input type="radio" name="advice" value={v} required className="h-5 w-5" /> {l}</label>)}
      </fieldset>
      <Go label="Save the opinion" /><Msg state={state} />
    </form>
  );
}

export function ShareForm({ id }: { id: string }) {
  const [state, action] = useFormState<OpinionState, FormData>(opinionStep, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="id" value={id} /><input type="hidden" hidden name="step" value="share" />
      <label className="block text-sm font-medium">How the patient was told
        <select name="how" required defaultValue="" className={`${field} h-12`}><option value="" disabled>Choose…</option>{Object.entries(SHARED_HOW).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      <Go label="The patient has been told" /><Msg state={state} />
    </form>
  );
}

export function CancelOpinionForm({ id }: { id: string }) {
  const [state, action] = useFormState<OpinionState, FormData>(opinionStep, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="id" value={id} /><input type="hidden" hidden name="step" value="cancel" />
      <label className="block text-sm font-medium">Why is it cancelled?<input name="text" required maxLength={300} className={`${field} h-12`} /></label>
      <Go label="Cancel the request" tone="danger" /><Msg state={state} />
    </form>
  );
}
