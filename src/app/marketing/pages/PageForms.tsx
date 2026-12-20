'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { createPage, saveBlock, savePageDetails, setPageStatus, type PageState } from './actions';
import type { FieldSpec } from '@/lib/pages';

type Option = { value: string; label: string };
const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, tone = 'main' }: { label: string; tone?: 'main' | 'plain' }) {
  const { pending } = useFormStatus();
  const look = tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white';
  return <button type="submit" disabled={pending} className={`h-12 w-full rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${look}`}>{pending ? '…' : label}</button>;
}
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}{hint ? <span className="mt-1 block text-sm text-slate-600">{hint}</span> : null}</label>;
}
function Problem({ state }: { state: PageState }) {
  return state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

export function NewPageForm({ centres, events, templates, languages, forEvent }: { centres: Option[]; events: Option[]; templates: (Option & { about: string })[]; languages: Option[]; forEvent?: string }) {
  const [state, action] = useFormState<PageState, FormData>(createPage, {});
  const v = state.values ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <Field label="Title" hint="This is the big heading people see."><input name="title" required minLength={3} maxLength={120} defaultValue={v.title ?? ''} placeholder="For example: Knee replacement at Health1 Shilaj" className={`${control} h-12`} /></Field>
      <Field label="Kind of page">
        <select name="template" defaultValue={v.template ?? (forEvent ? 'event' : 'speciality')} className={`${control} h-12`}>
          {templates.map((t) => <option key={t.value} value={t.value}>{t.label}: {t.about}</option>)}
        </select>
      </Field>
      <Field label="For an event (only for an event registration page)">
        <select name="programme_id" defaultValue={v.programme_id ?? forEvent ?? ''} className={`${control} h-12`}>
          <option value="">Not for an event</option>
          {events.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
        </select>
      </Field>
      <Field label="Centre">
        <select name="centre_id" defaultValue={v.centre_id ?? ''} className={`${control} h-12`}>
          <option value="">Pick a centre</option>
          {centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </Field>
      <Field label="Language of the page">
        <select name="language" defaultValue={v.language ?? 'en'} className={`${control} h-12`}>{languages.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select>
      </Field>
      <Field label="Page address (optional)" hint="Small English letters, numbers and dashes. Left empty, it is made from the title."><input name="slug" maxLength={60} defaultValue={v.slug ?? ''} placeholder="knee-replacement-shilaj" className={`${control} h-12`} /></Field>
      <Go label="Make the page" />
      <Problem state={state} />
    </form>
  );
}

export function PageDetailsForm({ id, title, language, languages }: { id: string; title: string; language: string; languages: Option[] }) {
  const [state, action] = useFormState<PageState, FormData>(savePageDetails, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <Field label="Title"><input name="title" required minLength={3} maxLength={120} defaultValue={title} className={`${control} h-12`} /></Field>
      <Field label="Language of the page"><select name="language" defaultValue={language} className={`${control} h-12`}>{languages.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></Field>
      <Go label="Save" tone="plain" />
      {state.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Saved.</p> : null}
      <Problem state={state} />
    </form>
  );
}

export function StatusForm({ id, live }: { id: string; live: boolean }) {
  const [state, action] = useFormState<PageState, FormData>(setPageStatus, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={live ? 'draft' : 'published'} />
      <Go label={live ? 'Take the page down' : 'Put the page live'} tone={live ? 'plain' : 'main'} />
      <Problem state={state} />
    </form>
  );
}

export function BlockForm({ id, index, type, fields, values, isNew }: { id: string; index: string; type: string; fields: FieldSpec[]; values: Record<string, string>; isNew: boolean }) {
  const [state, action] = useFormState<PageState, FormData>(saveBlock, {});
  const v = state.values ?? values;
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="index" value={index} /><input type="hidden" name="type" value={type} />
      {fields.map((f) => (
        <Field key={f.key} label={`${f.label}${f.required ? '' : ' (optional)'}`} hint={f.hint}>
          {f.kind === 'long' || f.kind === 'lines'
            ? <textarea name={f.key} required={f.required} rows={f.kind === 'lines' ? 6 : 5} defaultValue={v[f.key] ?? ''} className={`${control} py-2`} />
            : <input name={f.key} required={f.required} inputMode={f.kind === 'rupees' ? 'numeric' : f.kind === 'phone' ? 'tel' : undefined} defaultValue={v[f.key] ?? ''} className={`${control} h-12`} />}
        </Field>
      ))}
      <Go label={isNew ? 'Add to the page' : 'Save changes'} />
      <Problem state={state} />
    </form>
  );
}
