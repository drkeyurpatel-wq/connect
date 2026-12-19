import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What one upload did: how many new leads, how many were already known, and which rows could not be used. */
export default async function ImportResultPage({ params, searchParams }: { params: { id: string }; searchParams: { skipped?: string; first?: string } }) {
  const { profile, role } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').from('import_batch')
    .select('id, file_name, created_at, rows_total, rows_new, rows_repeat, rows_seen_before, rows_refused, problems, finished_at, is_old_data, is_training, source:source_id(name), centre:centre_id(name)')
    .eq('id', params.id).eq('is_call_log', false).is('deleted_at', null).maybeSingle();
  if (!data) notFound();
  const b = data as unknown as {
    file_name: string; created_at: string; rows_total: number; rows_new: number; rows_repeat: number; rows_seen_before: number; rows_refused: number;
    problems: { row: string; why: string }[]; finished_at: string | null; is_old_data: boolean; is_training: boolean; source: { name: string } | null; centre: { name: string } | null;
  };
  const skippedCount = Number(searchParams.skipped ?? 0) || 0;
  const skipped = (searchParams.first ?? '').split('|').filter(Boolean).slice(0, 50).map((s) => { const i = s.indexOf(':'); return { row: s.slice(0, i), why: s.slice(i + 1).slice(0, 120) }; })
    .filter((s) => /^[0-9]+$/.test(s.row));
  const numbers: [string, number, string][] = [
    ['New leads', b.rows_new, 'Added to the lead list.'],
    ['Already had an open lead', b.rows_repeat, 'The enquiry was added to that lead.'],
    ['Uploaded before', b.rows_seen_before, 'Nothing was added again.'],
    ['Refused by the app', b.rows_refused, 'See the rows below.'],
  ];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/leads/import" className="text-sm font-medium text-brand">‹ Upload leads</Link>
      <h1 className="mt-2 break-words text-xl font-semibold">{b.file_name}</h1>
      <p className="mt-1 text-sm text-slate-700">
        {formatDateTimeIST(b.created_at)} · {b.centre?.name ?? ''} · {b.source?.name ?? ''}{b.is_old_data ? ' · old leads' : ''}{b.is_training ? ' · practice' : ''}
        {b.finished_at ? '' : ' · not finished: upload the same file again to carry on'}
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
          {skippedCount > 0 ? <p className="mt-1 text-sm text-amber-900">{skippedCount} {skippedCount === 1 ? 'row was' : 'rows were'} left out before sending, for a missing name or mobile number or a repeat inside the file.</p> : null}
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {[...skipped, ...b.problems].slice(0, 100).map((p, i) => <li key={i}>Row {p.row}: {p.why}</li>)}
          </ul>
          <p className="mt-2 text-sm text-amber-900">Correct these rows in the sheet and upload them as a new file.</p>
        </section>
      ) : null}
      <Link href="/leads?view=open" className="mt-4 flex h-12 items-center justify-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg sm:inline-flex">See the leads</Link>
    </StaffShell>
  );
}
