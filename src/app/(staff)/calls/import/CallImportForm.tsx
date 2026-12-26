'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Foot, Group, Tick } from '@/components/hq/Office';
import { SheetBox, type SheetLook } from '@/components/hq/SheetBox';
import { Field } from '@/components/hq/step-parts';
import { field, TWO } from '@/components/hq/ui';
import { clock, dayMonth } from '@/lib/due';
import { readCallSheet } from '@/modules/acquire/call-import';
import { uploadCalls, type CallImportState } from './actions';

const STATUS: Record<string, string> = { answered: 'Answered', missed: 'Missed', not_answered: 'Not answered', failed: 'Failed' };
function read(text: string): SheetLook {
  const r = readCallSheet(text); if (!r.ok) return r;
  return { ok: true, rows: r.rows.length, problems: r.problems, left: r.columnsIgnored, head: ['When', 'Number', 'Direction', 'Answer', 'Agent'], first: r.rows.slice(0, 5).map((c) => [`${dayMonth(c.started_at)}, ${clock(c.started_at)}`, c.mobile ?? '', c.direction === 'in' ? 'Incoming' : 'Outgoing', STATUS[c.status], c.agent ?? '']) };
}
/** The day's calls from the phone system. The file is read here first; nothing is sent before the button is pressed. */
export function CallImportForm({ centres, defaultCentre, children }: { centres: { value: string; label: string }[]; defaultCentre: string; children?: React.ReactNode }) {
  const [state, action] = useFormState<CallImportState, FormData>(uploadCalls, {}); const [look, setLook] = useState<SheetLook | null>(null); const [centre, setCentre] = useState(defaultCentre); const n = look?.ok ? look.rows : 0;
  return (
    <form action={action} className={TWO}>
      <div className="min-w-0 space-y-3">
        <SheetBox read={read} note="CSV, up to 20,000 calls." onLook={setLook} />
        <Group title="About this file" cols={2}>
          <Field label="Hospital these calls belong to"><select name="centre_id" value={centre} onChange={(e) => setCentre(e.target.value)} required className={field}>{centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
          <div className="self-end"><Tick name="is_training" note="New callers are marked as practice and left out of every number.">Practice file</Tick></div>
        </Group>
        <Foot save="Upload the calls" saving="Uploading, this can take a minute" error={state.error} off={n === 0}>{n > 0 ? <><b className="font-semibold tabular-nums text-slate-900" data-keep-words>{n.toLocaleString('en-IN')}</b> <span>{n === 1 ? 'call for' : 'calls for'}</span> <b className="font-semibold text-slate-900" data-keep-words>{centres.find((c) => c.value === centre)?.label}</b></> : 'Choose the file first.'}</Foot>
      </div>
      <aside className="space-y-3">{children}</aside>
    </form>
  );
}
