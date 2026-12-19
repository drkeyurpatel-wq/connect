import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { ImportForm } from './ImportForm';

type Batch = { id: string; file_name: string; created_at: string; rows_total: number; rows_new: number; rows_repeat: number; rows_seen_before: number; rows_refused: number; finished_at: string | null };

/** Upload a spreadsheet of leads: a LeadSquared export, a camp list, or any sheet with a name and a mobile number. */
export default async function ImportPage() {
  const { profile, role, permissions } = await requireStaff();
  const allowed = permissions.has('lead.import');
  const crm = createClient().schema('crm');
  const [centres, sources, batches] = allowed
    ? await Promise.all([
        crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
        crm.from('source').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'),
        crm.from('import_batch').select('id, file_name, created_at, rows_total, rows_new, rows_repeat, rows_seen_before, rows_refused, finished_at').eq('is_call_log', false).is('deleted_at', null).order('created_at', { ascending: false }).limit(10),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const centreOptions = ((centres.data ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }));

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/leads" className="text-sm font-medium text-brand">‹ Leads</Link>
      <h1 className="mt-2 text-xl font-semibold">Upload leads</h1>
      {!allowed ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot upload leads. Ask the call centre head or the marketing head.</p>
      ) : (
        <>
          <div className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
            <p>The first row must be headings. Two are needed: <span className="font-medium">Name</span> (or First Name and Last Name) and <span className="font-medium">Mobile</span> (or Phone).</p>
            <p className="mt-1">Also read when present: City, Centre or Branch, Speciality or Department, Notes, Lead Source, Lead Stage, Owner, Created On. A LeadSquared export works as it is. Other columns are left out.</p>
            <p className="mt-1">A person already on record is not added twice, and uploading the same file again adds nothing.</p>
          </div>
          <ImportForm centres={centreOptions} defaultCentre={centreOptions.find((c) => c.value === (role?.centre_id ?? profile.home_centre_id))?.value ?? centreOptions[0]?.value ?? ''}
            sources={((sources.data ?? []) as { code: string; name: string }[]).map((s) => ({ value: s.code, label: s.name }))} />
          {((batches.data ?? []) as Batch[]).length > 0 ? (
            <>
              <h2 className="mt-6 text-base font-semibold">Earlier uploads</h2>
              <ul className="mt-2 space-y-2">
                {((batches.data ?? []) as Batch[]).map((b) => (
                  <li key={b.id}>
                    <Link href={`/leads/import/${b.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 text-sm hover:border-brand">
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
