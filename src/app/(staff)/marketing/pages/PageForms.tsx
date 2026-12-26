'use client';

import { useState } from 'react';
import { Act, Field, field, Go } from '@/components/hq/step-parts';
import { cx } from '@/components/hq/ui';
import type { FieldSpec } from '@/lib/pages';
import { createPage, saveBlock, savePageDetails, setPageStatus, type PageState } from './actions';

type Option = { value: string; label: string };
const Hint = ({ children }: { children: React.ReactNode }) => <span className="mt-1 block text-xs text-slate-600">{children}</span>;

export function NewPageForm({ centres, events, templates, languages, forEvent, campaign, all }: { centres: Option[]; events: Option[]; templates: (Option & { about: string })[]; languages: Option[]; forEvent?: string; campaign: { id: string; name: string; centre_id: string | null } | null; /** Whether the reader may make pages for all hospitals. */ all: boolean }) {
  const [kind, setKind] = useState(forEvent ? 'event' : 'speciality'); const about = templates.find((t) => t.value === kind)?.about;
  return (
    <Act<PageState> action={createPage} fields={campaign ? { campaign_id: campaign.id } : {}} className="grid gap-3 p-4 sm:grid-cols-2">{(state) => { const v = state.values ?? {}; return <>
      <div className="sm:col-span-2"><Field label="Title: the large heading people see"><input name="title" required minLength={3} maxLength={120} defaultValue={v.title ?? campaign?.name ?? ''} placeholder="For example: Knee replacement at Health1 Shilaj" className={field} autoFocus /></Field></div>
      <div><Field label="Kind of page"><select name="template" value={kind} onChange={(e) => setKind(e.target.value)} className={field}>{templates.filter((t) => !campaign || t.value !== 'event').map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></Field>{about ? <Hint>{about}</Hint> : null}</div>
      <Field label="Language of the page"><select name="language" defaultValue={v.language ?? 'gu'} className={field}>{languages.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></Field>
      {kind === 'event' ? <Field label="The event"><select name="programme_id" required defaultValue={v.programme_id ?? forEvent ?? ''} className={field}><option value="" disabled>Choose</option>{events.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}</select></Field>
        : campaign ? null : <div><Field label="Hospital"><select name="centre_id" defaultValue={v.centre_id ?? (all ? '' : centres[0]?.value)} className={field}>{all ? <option value="">All hospitals</option> : null}{centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>{all ? <Hint>For all hospitals the form asks the patient which one is nearest.</Hint> : null}</div>}
      <div><Field label="Address of the page (empty: made from the title)"><input name="slug" maxLength={60} defaultValue={v.slug ?? ''} placeholder="knee-replacement-shilaj" className={field} /></Field><Hint>Small English letters, numbers and dashes.</Hint></div>
      <div className="sm:col-span-2"><Go>Make the page</Go></div></>; }}</Act>
  );
}

export function PageDetailsForm({ id, title, language, languages }: { id: string; title: string; language: string; languages: Option[] }) {
  return (
    <Act<PageState> action={savePageDetails} fields={{ id }} className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-end">{(state) => <>
      <Field label="Title"><input name="title" required minLength={3} maxLength={120} defaultValue={title} className={field} /></Field>
      <Field label="Language"><select name="language" defaultValue={language} className={field}>{languages.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></Field>
      <Go wide={false} kind="plain">Save</Go>{state.saved ? <p role="status" className="text-xs font-medium text-emerald-800 sm:col-span-3">Saved.</p> : null}</>}</Act>
  );
}

export function StatusForm({ id, live }: { id: string; live: boolean }) {
  return <Act<PageState> action={setPageStatus} fields={{ id, status: live ? 'draft' : 'published' }}><Go kind={live ? 'plain' : 'main'} wide={false}>{live ? 'Take it down' : 'Put it live'}</Go></Act>;
}

export function BlockForm({ id, index, type, fields, values, isNew }: { id: string; index: string; type: string; fields: FieldSpec[]; values: Record<string, string>; isNew: boolean }) {
  return (
    <Act<PageState> action={saveBlock} fields={{ id, index, type }} className="space-y-3 p-4">{(state) => { const v = state.values ?? values; return <>
      {fields.map((f) => (
        <div key={f.key}><Field label={f.required ? f.label : `${f.label} (if you want)`}>
          {f.kind === 'long' || f.kind === 'lines' ? <textarea name={f.key} required={f.required} rows={f.kind === 'lines' ? 7 : 5} defaultValue={v[f.key] ?? ''} className={cx(field, '!h-auto py-2')} />
            : <input name={f.key} required={f.required} inputMode={f.kind === 'rupees' ? 'numeric' : f.kind === 'phone' ? 'tel' : undefined} defaultValue={v[f.key] ?? ''} className={field} />}</Field>{f.hint ? <Hint>{f.hint}</Hint> : null}</div>))}
      <Go>{isNew ? 'Add to the page' : 'Save the changes'}</Go></>; }}</Act>
  );
}
