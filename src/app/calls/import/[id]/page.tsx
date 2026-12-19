import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What one call-log upload did. */
export default async function CallImportResultPage({ params, searchParams }: { params: { id: string }; searchParams: { skipped?: string; first?: string } }) {
  const { profile, role } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('import_batch')
    .select('id, file_name, created_at, rows_total, rows_new, rows_repeat, rows_seen_before, rows_refused, problems, finished_at, is_training, centre:centre_id(name)')
    .eq('id', params.id).eq('is_call_log', true).is('deleted_at', null).maybeSingle();
  if (!data) notFound();
  const b = data as unknown as {
    id: string; file_name: string; created_at: string; rows_total: number; rows_new: number; rows_repeat: number; rows_seen_before: number; rows_refused: number;
    problems: { row: string; why: string }[]; finished_at: string | null; is_training: boolean; centre: { name: string } | null;
  };
  const { data: calls } = await crm.from('call_live').select('match_status, waiting_for_call_back, staff_id').eq('import_batch_id', b.id).limit(20000);
  const rows = (calls ?? []) as { match_status: string; waiting_for_call_back: boolean; staff_id: string | null }[];
  const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  const skippedCount = Number(searchParams.skipped ?? 0) || 0;
  const skipped = (searchParams.first ?? '').split('|').filter(Boolean).slice(0, 50).map((s) => { const i = s.indexOf(':'); return { row: s.slice(0, i), why: s.slice(i + 1).slice(0, 120) }; })
    .filter((s) => /^[0-9]+$/.test(s.row));
  const numbers: [string, number, string][] = [
    ['Calls added', b.rows_new, 'Each is attached to its patient or lead where the number is known.'],
    ['New leads from unknown callers', b.rows_repeat, 'Named "Caller" with the last four digits until an agent adds the name.'],
    ['Missed calls still waiting for a call back', count((r) => r.waiting_for_call_back), 'Each has a task on the call centre list.'],
    ['More than one person on the number', count((r) => r.match_status === 'several'), 'Attached to the most recently active person; worth a look.'],
    ['Calls with no agent matched', count((r) => !r.staff_id), 'Add each agent\'s telephony name under Settings → Staff.'],
    ['Uploaded before', b.rows_seen_before, 'Nothing was added again.'],
  ];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/calls/import" className="text-sm font-medium text-brand">‹ Upload call log</Link>
      <h1 className="mt-2 break-words text-xl font-semibold">{b.file_name}</h1>
      <p className="mt-1 text-sm text-slate-700">
        {formatDateTimeIST(b.created_at)} · {b.centre?.name ?? ''}{b.is_training ? ' · practice' : ''}{b.finished_at ? '' : ' · not finished: upload the same file again to carry on'}
      </p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {numbers.map(([label, n, note]) => (
          <li key={label} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-2xl font-semibold">{n.toLocaleString('en-IN')}</div>
            <div className="text-base font-medium">{label}</div>
            <div className="text-sm text-slate-600">{note}</div>
          </li>
        ))}
      </ul>
      {b.problems.length > 0 || skippedCount > 0 ? (
        <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="text-base font-semibold text-amber-900">Rows that were not used</h2>
          {skippedCount > 0 ? <p className="mt-1 text-sm text-amber-900">{skippedCount} {skippedCount === 1 ? 'row was' : 'rows were'} left out because the direction or the time could not be read, or the call was in the file twice.</p> : null}
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {[...skipped, ...b.problems].slice(0, 100).map((p, i) => <li key={i}>Row {p.row}: {p.why}</li>)}
          </ul>
        </section>
      ) : null}
      <Link href={`/calls?upload=${b.id}`} className="mt-4 flex h-12 items-center justify-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg sm:inline-flex">See these calls</Link>
    </StaffShell>
  );
}
