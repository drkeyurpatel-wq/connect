import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { claude } from '@/connectors/claude';
import { StaffShell } from '@/components/staff/StaffShell';
import { PracticeMessageForm } from '@/app/(staff)/inbox/ChatForms';

type Row = {
  id: string; connector: string; name: string; is_stub: boolean; last_success_at: string | null;
  last_failure_at: string | null; last_error: string | null; items_waiting: number;
};

/** Status of each link to an outside system: last success, last failure, items waiting. */
export default async function ConnectionsPage() {
  const { profile, role, permissions } = await requireStaff();
  const allowed = permissions.has('masters.manage');
  const { data } = allowed
    ? await createClient().schema('crm').from('connector_status').select('*').is('deleted_at', null).order('name')
    : { data: [] };
  const rows = (data ?? []) as Row[]; const model = allowed ? await claude.healthCheck() : null;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/settings" className="text-sm font-medium text-brand">‹ Settings</Link>
      <h1 className="mt-2 page-title">Connections</h1>
      <p className="mt-1 text-sm text-slate-600">Links to other Health1 software and outside services.</p>
      {!allowed ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot see connections.</p>
      ) : rows.length === 0 ? (
        <p className="mt-5 card p-6 text-base text-slate-700">No connections are set up yet.</p>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id} className="card p-4">
              <div className="flex items-baseline gap-2">
                <span className="text-base font-medium">{r.name}</span>
                {r.connector === 'claude' ? <span className={`rounded px-2 py-0.5 text-xs font-medium ${model?.ok ? 'bg-teal-100 text-teal-900' : 'bg-amber-100 text-amber-900'}`}>{model?.ok ? 'Connected' : model?.stub ? 'Not connected yet' : 'Does not work'}</span> : r.is_stub ? <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">Test data only, not connected</span> : null}
              </div>
              {r.connector === 'claude' && model?.detail ? <p className="mt-1 text-sm text-slate-700">{model.detail}</p> : null}
              <dl className="mt-2 space-y-1 text-sm text-slate-700">
                <div>Last worked: {r.last_success_at ? formatDateTimeIST(r.last_success_at) : 'never'}</div>
                <div>Last failed: {r.last_failure_at ? formatDateTimeIST(r.last_failure_at) : 'never'}</div>
                {r.last_error ? <div className="text-red-800">Last error: {r.last_error}</div> : null}
                <div>Waiting to be sent or read: {r.items_waiting}</div>
              </dl>
            </li>
          ))}
        </ul>
      )}
      {allowed ? (
        <section className="mt-5 card p-4">
          <h2 className="text-base font-semibold">Practice WhatsApp message</h2>
          <p className="mb-3 mt-1 text-sm text-slate-600">
            Makes a pretend message from a patient, so staff can practise replying before WhatsApp is connected. It is marked Practice everywhere.
          </p>
          <PracticeMessageForm />
        </section>
      ) : null}
    </StaffShell>
  );
}
