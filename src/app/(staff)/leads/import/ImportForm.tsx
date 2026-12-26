'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Foot, Group, Tick, Whole } from '@/components/hq/Office';
import { SheetBox, type SheetLook } from '@/components/hq/SheetBox';
import { Field } from '@/components/hq/step-parts';
import { field, TWO } from '@/components/hq/ui';
import { dayMonth } from '@/lib/due';
import { readLeadSheet } from '@/modules/acquire/lead-import';
import { uploadLeads, type ImportState } from './actions';

type Option = { value: string; label: string };
function read(text: string): SheetLook {
  const r = readLeadSheet(text); if (!r.ok) return r;
  return { ok: true, rows: r.rows.length, problems: r.problems, left: r.columnsIgnored, head: ['Name', 'Mobile', 'City', 'Hospital', 'Speciality', 'What they need', 'Written on'], first: r.rows.slice(0, 5).map((l) => [l.full_name, l.mobile, l.city ?? '', l.centre ?? '', l.speciality ?? '', l.concern ?? '', l.created_on ? dayMonth(l.created_on) : '']) };
}
/** A sheet of enquiries: an export of LeadSquared, a list from a camp, or any sheet with names and mobile numbers. */
export function ImportForm({ centres, sources, defaultCentre, children }: { centres: Option[]; sources: Option[]; defaultCentre: string; children?: React.ReactNode }) {
  const [state, action] = useFormState<ImportState, FormData>(uploadLeads, {}); const [look, setLook] = useState<SheetLook | null>(null); const [old, setOld] = useState(false); const n = look?.ok ? look.rows : 0;
  return (
    <form action={action} className={TWO}>
      <div className="min-w-0 space-y-3">
        <SheetBox read={read} note="CSV, up to 5,000 people." onLook={setLook} />
        <Group title="About this file" cols={2}>
          <Field label="Hospital, where the file does not say"><select name="centre_id" defaultValue={defaultCentre} required className={field}>{centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
          <Field label="Where they came from"><select name="source_code" defaultValue={sources.some((s) => s.value === 'LEADSQUARED') ? 'LEADSQUARED' : sources[0]?.value} required className={field}>{sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></Field>
          <Whole><label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1.5 text-grid xl:min-h-9"><input type="checkbox" name="is_old_data" checked={old} onChange={(e) => setOld(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700 xl:h-4 xl:w-4" /><span><span className="font-medium">These are old enquiries</span><span className="block text-xs text-slate-600">Each keeps its own date, and nobody has to be called within minutes. Leave it off for people who must be called now.</span></span></label></Whole>
          <Whole><Tick name="is_training" note="Everything in it is marked as practice and left out of every number.">Practice file</Tick></Whole>
        </Group>
        <Foot save="Upload the enquiries" saving="Uploading, this can take a minute" error={state.error} off={n === 0}>{n > 0 ? <><b className="font-semibold tabular-nums text-slate-900" data-keep-words>{n.toLocaleString('en-IN')}</b> <span>{old ? (n === 1 ? 'old enquiry, kept with its date.' : 'old enquiries, kept with their dates.') : n === 1 ? 'enquiry. The call centre is asked to call at once.' : 'enquiries. The call centre is asked to call each of them at once.'}</span></> : 'Choose the file first.'}</Foot>
      </div>
      <aside className="space-y-3">{children}</aside>
    </form>
  );
}
