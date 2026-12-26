'use client';

import { Act, Field, field, Go } from '@/components/hq/step-parts';
import { addCampaign, type MarketingState } from './actions';

type Option = { value: string; label: string };
export const KINDS: [string, string][] = [['online', 'Online ad'], ['hoarding', 'Hoarding or banner'], ['print', 'Newspaper or print'], ['radio', 'Radio'], ['camp', 'Camp'], ['sponsorship', 'Sponsorship'], ['other', 'Other']];

/** A new campaign. After saving it has its own code and link, and everything that comes through them is counted for it. */
export function CampaignForm({ sources, centres, specialities, kind, all }: { sources: Option[]; centres: Option[]; specialities: Option[]; kind?: string; /** Whether the reader may make campaigns for all hospitals. */ all: boolean }) {
  return (
    <Act<MarketingState> action={addCampaign} className="grid gap-3 p-4 sm:grid-cols-2">{(state) => { const v = state.values ?? {}; return <>
      <div className="sm:col-span-2"><Field label="Name"><input name="name" required minLength={3} maxLength={120} defaultValue={v.name ?? ''} placeholder={kind === 'camp' ? 'For example: Bopal society health camp' : 'For example: Knee pain, walk again'} className={field} autoFocus /></Field></div>
      <Field label="Kind"><select name="kind" defaultValue={v.kind ?? kind ?? 'online'} className={field}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Counts as enquiries from"><select name="source_id" required defaultValue={v.source_id ?? ''} className={field}><option value="" disabled>Choose</option>{sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></Field>
      <Field label="Hospital"><select name="centre_id" defaultValue={v.centre_id ?? (all ? '' : centres[0]?.value)} className={field}>{all ? <option value="">All hospitals</option> : null}{centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
      <Field label="About"><select name="speciality_id" defaultValue={v.speciality_id ?? ''} className={field}><option value="">Not one speciality</option>{specialities.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></Field>
      <Field label="Budget in rupees (if there is one)"><input name="budget" inputMode="numeric" defaultValue={v.budget ?? ''} className={field} /></Field>
      <Field label="First day (empty: today)"><input type="date" name="starts_on" defaultValue={v.starts_on ?? ''} className={field} /></Field>
      <Field label="Last day (empty: until you stop it)"><input type="date" name="ends_on" defaultValue={v.ends_on ?? ''} className={field} /></Field>
      <div className="sm:col-span-2"><Field label="Page the code opens (empty: the enquiry form of Health1)"><input name="target_url" maxLength={500} defaultValue={v.target_url ?? ''} placeholder="https://" className={field} /></Field></div>
      <div className="sm:col-span-2"><Field label="Note"><input name="note" maxLength={500} defaultValue={v.note ?? ''} className={field} /></Field></div>
      <div className="sm:col-span-2"><Go>Save and make its code</Go></div></>; }}</Act>
  );
}
