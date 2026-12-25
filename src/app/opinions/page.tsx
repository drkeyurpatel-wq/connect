import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { OPINION_STATUS } from '@/lib/opinion';
import { StaffShell } from '@/components/staff/StaffShell';

type Row = { id: string; ref: string; full_name: string; health1_id: string; speciality_name: string | null; consultant_name: string | null; status: string; question: string; created_at: string };
const TABS = [['open', 'Open'], ['shared', 'Patient told'], ['cancelled', 'Cancelled']] as const;

/** Second-opinion requests: those still open first, oldest first, so none waits unseen. */
export default async function OpinionsPage({ searchParams }: { searchParams: { show?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('opinion.view');
  const show = TABS.some(([k]) => k === searchParams.show) ? searchParams.show! : 'open';
  let rows: Row[] = [];
  if (can) {
    let q = createClient().schema('crm').from('second_opinion_live').select('id, ref, full_name, health1_id, speciality_name, consultant_name, status, question, created_at');
    q = show === 'open' ? q.in('status', ['received', 'with_doctor', 'opinion_given']).order('created_at') : q.eq('status', show).order('created_at', { ascending: false });
    const { data } = await q.limit(200);
    rows = (data ?? []) as Row[];
    if (rows.length) await createClient().schema('crm').rpc('log_read', { p_table: 'second_opinion', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">Second opinions</h1>
        {permissions.has('opinion.manage') ? <Link href="/opinions/new" className="ml-auto inline-flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg">New request</Link> : null}
      </div>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include second opinions.</p> : (
        <>
          <nav className="mt-3 flex gap-2">{TABS.map(([k, l]) => <Link key={k} href={`/opinions?show=${k}`} className={`inline-flex h-11 items-center rounded-lg px-4 text-sm font-medium ${show === k ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white'}`}>{l}</Link>)}</nav>
          {rows.length === 0 ? <p className="mt-4 card p-4 text-sm text-slate-600">Nothing here.</p> : (
            <ul className="mt-4 space-y-2">
              {rows.map((r) => {
                const st = OPINION_STATUS[r.status] ?? { label: r.status, tone: '' };
                return (
                  <li key={r.id}><Link href={`/opinions/${r.id}`} className="card block p-4 hover:border-brand">
                    <span className="flex flex-wrap items-baseline gap-x-2"><span className="text-base font-semibold">{r.full_name}</span><span className="text-sm text-slate-600">{r.ref} · {formatDateTimeIST(r.created_at)}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.tone}`}>{st.label}</span></span>
                    <span className="mt-1 block text-sm text-slate-700">{[r.speciality_name, r.consultant_name].filter(Boolean).join(' · ') || 'No doctor yet'}</span>
                    <span className="mt-1 block line-clamp-2 text-sm text-slate-600">{r.question}</span>
                  </Link></li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
