'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { G_CATEGORY, G_CHANNEL, G_RELATION, G_SEVERITY, G_SEVERITY_HELP } from '@/lib/grievance';
import { addGrievance, grievanceStep, type GState } from './actions';

const field = 'mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
const area = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base';

function Submit({ label, tone = 'main' }: { label: string; tone?: 'main' | 'quiet' | 'danger' }) {
  const { pending } = useFormStatus();
  const cls = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'danger' ? 'border border-red-300 bg-white text-red-700' : 'border border-slate-300 bg-white';
  return <button type="submit" disabled={pending} className={`h-12 w-full rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${cls}`}>{pending ? 'Saving…' : label}</button>;
}
function Message({ state }: { state: GState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>;
  if (state.saved) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.saved}</p>;
  return null;
}
const options = (o: Record<string, string>) => Object.entries(o).map(([v, l]) => <option key={v} value={v}>{l}</option>);

/** Record a grievance: for a registered patient, or by name for anyone else. */
export function NewGrievanceForm({ person, centres, nowLocal }: {
  person: { id: string; full_name: string; health1_id: string } | null; centres: { id: string; name: string }[]; nowLocal: string;
}) {
  const [state, action] = useFormState<GState, FormData>(addGrievance, {});
  const [severity, setSeverity] = useState('minor');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="person_id" value={person?.id ?? ''} />
      {person ? (
        <p className="text-base">For <span className="font-semibold">{person.full_name}</span> · {person.health1_id}</p>
      ) : (
        <>
          <label className="block text-sm font-medium">Name of the person complaining<input name="complainant_name" required minLength={2} maxLength={120} className={field} /></label>
          <label className="block text-sm font-medium">Their phone (to call back)<input name="complainant_phone" inputMode="tel" maxLength={20} className={field} /></label>
          <label className="block text-sm font-medium">Centre
            <select name="centre_id" required className={field}>{centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </label>
        </>
      )}
      <label className="block text-sm font-medium">Who is complaining
        <select name="complainant_relation" defaultValue={person ? 'patient' : 'family'} className={field}>{options(G_RELATION)}</select>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">How it came<select name="channel" defaultValue="desk" className={field}>{options(G_CHANNEL)}</select></label>
        <label className="block text-sm font-medium">About<select name="category" defaultValue="other" className={field}>{options(G_CATEGORY)}</select></label>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">How serious</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-3">
          {Object.entries(G_SEVERITY).map(([v, l]) => (
            <label key={v} className={`cursor-pointer rounded-xl border p-3 ${severity === v ? 'border-brand bg-teal-50' : 'border-slate-200 bg-white'}`}>
              <span className="flex items-center gap-2 text-base font-semibold"><input type="radio" name="severity" value={v} checked={severity === v} onChange={() => setSeverity(v)} className="h-5 w-5" />{l}</span>
              <span className="mt-1 block text-sm text-slate-700">{G_SEVERITY_HELP[v]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm font-medium">What happened, in their words<textarea name="detail" required minLength={5} maxLength={2000} rows={4} className={area} /></label>
      <label className="block text-sm font-medium">Received on<input type="datetime-local" name="received_on" defaultValue={nowLocal} max={nowLocal} className={field} /></label>
      <Submit label="Save the grievance" />
      <Message state={state} />
    </form>
  );
}

/** One step on a grievance. Fields shown depend on the step. */
export function StepForm({ id, step, label, tone, people, severity, values }: {
  id: string; step: 'acknowledge' | 'assign' | 'investigate' | 'resolve' | 'close' | 'reopen'; label: string; tone?: 'main' | 'quiet' | 'danger';
  people?: { staff_id: string; full_name: string; role_names: string }[]; severity?: string;
  values?: { root_cause?: string | null; corrective_action?: string | null; preventive_action?: string | null; owner?: string | null };
}) {
  const [state, action] = useFormState<GState, FormData>(grievanceStep, {});
  const needsRca = severity === 'major' || severity === 'critical';
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="id" value={id} />
      <input type="hidden" hidden name="step" value={step} />
      {(step === 'acknowledge' || step === 'assign') && people ? (
        <label className="block text-sm font-medium">{step === 'acknowledge' ? 'Who will resolve it' : 'Give it to'}
          <select name="owner_staff_id" defaultValue={values?.owner ?? ''} required={step === 'assign'} className={field}>
            {step === 'acknowledge' ? <option value="">Me</option> : null}
            {people.map((p) => <option key={p.staff_id} value={p.staff_id}>{p.full_name} · {p.role_names}</option>)}
          </select>
        </label>
      ) : null}
      {step === 'acknowledge' ? (
        <label className="block text-sm font-medium">How serious (change if needed)
          <select name="severity" defaultValue={severity} className={field}>{options(G_SEVERITY)}</select>
        </label>
      ) : null}
      {step === 'investigate' || step === 'resolve' ? (
        <>
          <label className="block text-sm font-medium">Root cause: why did it happen{needsRca ? ' (needed)' : ''}<textarea name="root_cause" defaultValue={values?.root_cause ?? ''} rows={2} maxLength={2000} className={area} /></label>
          <label className="block text-sm font-medium">Corrective action: what was done for this complainant{needsRca ? ' (needed)' : ''}<textarea name="corrective_action" defaultValue={values?.corrective_action ?? ''} rows={2} maxLength={2000} className={area} /></label>
          <label className="block text-sm font-medium">Preventive action: what stops it happening again<textarea name="preventive_action" defaultValue={values?.preventive_action ?? ''} rows={2} maxLength={2000} className={area} /></label>
        </>
      ) : null}
      {step === 'resolve' ? (
        <>
          <label className="block text-sm font-medium">How it was resolved<textarea name="resolution_note" required minLength={5} rows={2} maxLength={2000} className={area} /></label>
          <fieldset>
            <legend className="text-sm font-medium">Was the complainant told the outcome?</legend>
            <div className="mt-1 flex gap-4 text-base">
              <label className="flex min-h-11 items-center gap-2"><input type="radio" name="complainant_informed" value="yes" required className="h-5 w-5" />Yes</label>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" name="complainant_informed" value="no" className="h-5 w-5" />No</label>
            </div>
          </fieldset>
          <label className="block text-sm font-medium">Were they satisfied?
            <select name="complainant_satisfied" defaultValue="not_known" className={field}>
              <option value="yes">Yes</option><option value="no">No</option><option value="not_known">Not known</option>
            </select>
          </label>
        </>
      ) : null}
      {step === 'close' || step === 'reopen' ? (
        <label className="block text-sm font-medium">{step === 'close' ? 'Review note (optional)' : 'Why is it opened again'}
          <textarea name="review_note" required={step === 'reopen'} rows={2} maxLength={2000} className={area} />
        </label>
      ) : null}
      <Submit label={label} tone={tone} />
      <Message state={state} />
    </form>
  );
}
