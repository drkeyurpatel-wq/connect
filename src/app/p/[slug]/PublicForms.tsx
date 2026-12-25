'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { sendEnquiry, type EnquiryState } from '@/app/enquire/[code]/actions';
import { formatRupees } from '@/lib/format';
import { registerForEvent, type RegisterState } from './actions';

type Words = Record<string, string>;
const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-14 w-full rounded-lg bg-brand px-4 text-lg font-semibold text-brand-fg disabled:opacity-60">{pending ? busy : label}</button>;
}
function Trap() {
  return <div aria-hidden className="hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-base font-medium">{label}</span>{children}</label>;
}

/** The enquiry form on a landing page, in the page's language. */
export function PageEnquiryForm({ code, w }: { code: string; w: Words }) {
  const [state, action] = useFormState<EnquiryState, FormData>(sendEnquiry, {});
  if (state.done) return <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-lg text-emerald-900">{w.thanks}</p>;
  const v = state.values ?? {};
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="code" value={code} />
      <Trap />
      <Field label={w.name}><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} autoComplete="name" className={`${control} h-14`} /></Field>
      <Field label={w.mobile}><input name="mobile" required inputMode="numeric" defaultValue={v.mobile ?? ''} autoComplete="tel" className={`${control} h-14`} /></Field>
      <Field label={w.help}><textarea name="concern" maxLength={500} rows={3} defaultValue={v.concern ?? ''} className={`${control} py-2`} /></Field>
      <label className="flex items-start gap-3 text-base"><input type="checkbox" name="consent" required className="mt-1 h-6 w-6 shrink-0" /><span>{w.consent}</span></label>
      <Go label={w.send} busy={w.sending} />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-base text-red-800">{state.error}</p> : null}
    </form>
  );
}

export type PublicCategory = { id: string; name: string; fee_paise: number };

/** The registration form on an event's page. */
export function PageRegisterForm({ slug, categories, w }: { slug: string; categories: PublicCategory[]; w: Words }) {
  const [state, action] = useFormState<RegisterState, FormData>(registerForEvent, {});
  if (state.done) return <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-lg text-emerald-900">{state.already ? w.already : w.regThanks}</p>;
  const v = state.values ?? {};
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="slug" value={slug} />
      <Trap />
      <Field label={w.name}><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} autoComplete="name" className={`${control} h-14`} /></Field>
      <Field label={w.mobile}><input name="mobile" required inputMode="numeric" defaultValue={v.mobile ?? ''} autoComplete="tel" className={`${control} h-14`} /></Field>
      {categories.length > 0 ? (
        <Field label={w.kind}>
          <select name="category_id" required defaultValue={v.category_id ?? (categories.length === 1 ? categories[0].id : '')} className={`${control} h-14`}>
            {categories.length > 1 ? <option value="" disabled>—</option> : null}
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.fee_paise > 0 ? formatRupees(c.fee_paise) : w.free}</option>)}
          </select>
        </Field>
      ) : null}
      <Field label={w.org}><input name="organisation" maxLength={200} defaultValue={v.organisation ?? ''} className={`${control} h-14`} /></Field>
      <Field label={w.city}><input name="city" maxLength={80} defaultValue={v.city ?? ''} className={`${control} h-14`} /></Field>
      <label className="flex items-start gap-3 text-base"><input type="checkbox" name="consent" required className="mt-1 h-6 w-6 shrink-0" /><span>{w.consent}</span></label>
      <Go label={w.register} busy={w.sending} />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-base text-red-800">{state.error}</p> : null}
    </form>
  );
}
