'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { btn, cx } from '@/components/hq/ui';
import { HOME_SERVICES } from '@/lib/homecare';
import { addHomeCare, stepHomeCare, stepVisit, type HomeState } from './actions';

const field = 'mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
function Go({ label, tone = 'main', name, value }: { label: string; tone?: 'main' | 'quiet' | 'danger'; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  const cls = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'danger' ? 'border border-red-300 bg-white text-red-700' : 'border border-slate-300 bg-white';
  return <button type="submit" name={name} value={value} disabled={pending} className={`min-h-11 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${cls}`}>{pending ? '…' : label}</button>;
}
function Msg({ s }: { s: HomeState }) {
  if (s.error) return <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p>;
  return s.saved ? <p role="status" className="mt-2 text-sm text-emerald-700">{s.saved}</p> : null;
}

export function AddHomeCareForm({ personId, stayId, today, address, mobile }: { personId: string; stayId: string; today: string; address: string; mobile: string }) {
  const [s, action] = useFormState<HomeState, FormData>(addHomeCare, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="person_id" value={personId} /><input type="hidden" hidden name="admission_id" value={stayId} />
      <fieldset><legend className="text-sm font-medium">What care is needed at home?</legend>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">{HOME_SERVICES.map(([k, l]) => <label key={k} className="flex min-h-11 items-center gap-3 text-base"><input type="checkbox" name="services" value={k} className="h-5 w-5" /> {l}</label>)}</div>
      </fieldset>
      <label className="block text-sm font-medium">Home address<textarea name="address" required minLength={5} maxLength={300} rows={2} defaultValue={address} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base" /></label>
      <label className="block text-sm font-medium">Mobile to call before the visit<input name="contact_mobile" inputMode="numeric" maxLength={14} defaultValue={mobile} className={field} /></label>
      <div className="grid grid-cols-3 gap-3">
        <label className="block text-sm font-medium">Start<input name="start_on" type="date" required min={today} defaultValue={today} className={field} /></label>
        <label className="block text-sm font-medium">Visits<input name="visits_planned" type="number" required min={1} max={60} defaultValue={5} className={field} /></label>
        <label className="block text-sm font-medium">Every (days)<input name="every_days" type="number" required min={1} max={14} defaultValue={1} className={field} /></label>
      </div>
      <label className="block text-sm font-medium">Note for the home-care team (optional)<input name="note" maxLength={500} className={field} /></label>
      <Go label="Send to the home-care team" /><Msg s={s} />
    </form>
  );
}

export function HomeStepForm({ id, step, label, needNote, noteLabel, tone }: { id: string; step: 'accept' | 'cancel' | 'call'; label: string; needNote?: boolean; noteLabel?: string; tone?: 'main' | 'danger' }) {
  const [s, action] = useFormState<HomeState, FormData>(stepHomeCare, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" hidden name="id" value={id} /><input type="hidden" hidden name="step" value={step} />
      {needNote ? <label className="block text-sm font-medium">{noteLabel}<input name="note" required maxLength={300} className={field} /></label> : null}
      <Go label={label} tone={tone ?? 'main'} /><Msg s={s} />
    </form>
  );
}

function VisitGo({ value, label }: { value: 'done' | 'missed'; label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" name="step" value={value} disabled={pending} className={cx(btn(value === 'done' ? 'main' : 'plain'), 'h-11 md:h-8')}>{pending ? 'Saving' : label}</button>;
}

/** One visit at the patient's home: done, or missed with the reason. */
export function VisitButtons({ id }: { id: string }) {
  const [s, action] = useFormState<HomeState, FormData>(stepVisit, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" hidden name="id" value={id} />
      <input name="note" maxLength={300} aria-label="Short note" placeholder="Note, needed if missed" className="h-11 min-w-0 flex-1 basis-40 rounded-md border border-slate-300 bg-white px-2 text-base md:h-8 md:text-grid" />
      <VisitGo value="done" label="Visit done" /><VisitGo value="missed" label="Missed" />
      {s.error ? <p role="alert" className="basis-full text-grid text-red-700">{s.error}</p> : s.saved ? <p role="status" className="basis-full text-grid text-emerald-700">{s.saved}</p> : null}
    </form>
  );
}
