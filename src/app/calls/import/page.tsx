import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { CallImportForm } from './CallImportForm';

type Batch = { id: string; file_name: string; created_at: string; rows_total: number; rows_new: number; finished_at: string | null };

/** Upload the day's call log from the telephony system. */
export default async function CallImportPage() {
  const { profile, role, permissions } = await requireStaff();
  const allowed = permissions.has('call.import');
  const crm = createClient().schema('crm');
  const [centres, batches] = allowed
    ? await Promise.all([
        crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
        crm.from('import_batch').select('id, file_name, created_at, rows_total, rows_new, finished_at').eq('is_call_log', true).is('deleted_at', null).order('created_at', { ascending: false }).limit(10),
      ])
    : [{ data: [] }, { data: [] }];
  const centreOptions = ((centres.data ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }));
  const earlier = (batches.data ?? []) as Batch[];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/calls" className="text-sm font-medium text-brand">‹ Calls</Link>
      <h1 className="mt-2 text-xl font-semibold">Upload call log</h1>
      {!allowed ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot upload the call log. Ask the call centre head.</p>
      ) : (
        <>
          <div className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
            <p>Export the day&apos;s calls from the telephony system and save the file as CSV. Three columns are needed: the <span className="font-medium">date and time</span>, the <span className="font-medium">phone number</span> and the <span className="font-medium">direction</span> (inbound or outbound).</p>
            <p className="mt-1">Also read when present: call id, status, agent, campaign or queue, talk time, wait time.</p>
            <p className="mt-1">Each call is attached to its patient or lead. A caller we do not know becomes a new lead. A missed call nobody returned becomes a call-back task. Uploading the same file again adds nothing.</p>
          </div>
          <CallImportForm centres={centreOptions} defaultCentre={centreOptions.find((c) => c.value === (role?.centre_id ?? profile.home_centre_id))?.value ?? centreOptions[0]?.value ?? ''} />
          {earlier.length > 0 ? (
            <>
              <h2 className="mt-6 text-base font-semibold">Earlier uploads</h2>
              <ul className="mt-2 space-y-2">
                {earlier.map((b) => (
                  <li key={b.id}>
                    <Link href={`/calls/import/${b.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 text-sm hover:border-brand">
                      <span className="font-medium">{b.file_name}</span>
                      <span className="text-slate-600"> · {formatDateTimeIST(b.created_at)} · {b.rows_new} new of {b.rows_total}{b.finished_at ? '' : ' · not finished'}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
    </StaffShell>
  );
}
